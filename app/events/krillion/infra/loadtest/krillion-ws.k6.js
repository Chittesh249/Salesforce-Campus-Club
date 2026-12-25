/**
 * Krillion k6 WebSocket load test (Contract M6 step 8).
 *
 * Tests 500 concurrent players connecting via Socket.IO (Engine.IO v4 framing)
 * and submitting answers within 3 seconds of question:open.
 *
 * Scenarios (SCENARIO env var):
 *   - exact           : exact approved bank answers
 *   - fuzzy           : small 1-character typos against the bank
 *   - cached_unknown  : repeated unknown answer (exercises Redis cache + in-flight dedup)
 *   - unique_unknown  : 500 distinct unknown answers (exercises LLM queue drain)
 *
 * Usage:
 *   k6 run -e BASE_URL=https://staging.example.edu -e JOIN_CODE=KRILLION26 -e SCENARIO=exact infra/loadtest/krillion-ws.k6.js
 *
 * Pass criteria (from plan):
 *   - answer:ack p95 < 300ms
 *   - zero lost durable submissions (compare Postgres count vs answer_ack_accepted)
 *   - no duplicate scores, bounded queue depth, stable server memory, no unhandled errors
 */

import http from "k6/http";
import ws from "k6/ws";
import { check, sleep } from "k6";
import { Counter, Trend } from "k6/metrics";

const BASE_URL = (__ENV.BASE_URL || "http://localhost:4000").replace(/\/+$/, "");
const WS_URL = BASE_URL.replace(/^http/, "ws") + "/socket.io/?EIO=4&transport=websocket";
const JOIN_CODE = __ENV.JOIN_CODE || "KRILLION26";
const SCENARIO = __ENV.SCENARIO || "exact";
const VUS = Number(__ENV.VUS || 500);
const SUBMIT_SPREAD_MS = Number(__ENV.SUBMIT_SPREAD_MS || 3000);
const MAX_WAIT_S = Number(__ENV.MAX_WAIT_S || 120);

const EXACT_ANSWERS = JSON.parse(__ENV.EXACT_ANSWERS || '["Apple","Strawberry"]');
const FUZZY_ANSWERS = JSON.parse(__ENV.FUZZY_ANSWERS || '["Aple","Strawbery"]');

const ackLatency = new Trend("answer_ack_latency_ms", true);
const ackAccepted = new Counter("answer_ack_accepted");
const ackRejected = new Counter("answer_ack_rejected");
const joinErrors = new Counter("join_errors");
const wsErrors = new Counter("ws_errors");

export const options = {
  scenarios: {
    krillion_burst: {
      executor: "per-vu-iterations",
      vus: VUS,
      iterations: 1,
      maxDuration: `${MAX_WAIT_S + 30}s`,
    },
  },
  thresholds: {
    answer_ack_latency_ms: ["p(95)<300"],
    join_errors: ["count==0"],
    ws_errors: ["count==0"],
  },
};

function pickPayloadText(vuId) {
  switch (SCENARIO) {
    case "exact":
      return EXACT_ANSWERS[vuId % EXACT_ANSWERS.length];
    case "fuzzy":
      return FUZZY_ANSWERS[vuId % FUZZY_ANSWERS.length];
    case "cached_unknown":
      return "Dragonfruit";
    case "unique_unknown":
      return `UniqueTestAnswer_${vuId}_${Date.now() % 100000}`;
    default:
      return EXACT_ANSWERS[0];
  }
}

export default function () {
  const name = `Load_${String(__VU).padStart(4, "0")}`.slice(0, 20);
  const joinRes = http.post(
    `${BASE_URL}/api/join`,
    JSON.stringify({ code: JOIN_CODE, name }),
    { headers: { "Content-Type": "application/json" } }
  );

  const joined = check(joinRes, {
    "join returned 200": (r) => r.status === 200,
    "join returned token": (r) => {
      try {
        return Boolean(JSON.parse(r.body).token);
      } catch {
        return false;
      }
    },
  });

  if (!joined) {
    joinErrors.add(1);
    return;
  }

  const { token } = JSON.parse(joinRes.body);
  let submitted = false;
  let sentAt = 0;

  const res = ws.connect(WS_URL, {}, function (socket) {
    const deadline = socket.setTimeout(() => {
      socket.close();
    }, MAX_WAIT_S * 1000);

    function scheduleSubmit(questionId) {
      if (submitted || !questionId) return;
      submitted = true;
      const delay = Math.floor(Math.random() * SUBMIT_SPREAD_MS);
      socket.setTimeout(() => {
        const text = pickPayloadText(__VU);
        sentAt = Date.now();
        socket.send(`42["answer:submit",${JSON.stringify({ questionId, text })}]`);
      }, delay);
    }

    socket.on("message", (msg) => {
      // Engine.IO ping -> pong
      if (msg === "2") {
        socket.send("3");
        return;
      }

      // Engine.IO open -> Socket.IO connect to `/` with auth token
      if (msg.startsWith("0")) {
        socket.send(`40${JSON.stringify({ token })}`);
        return;
      }

      // Socket.IO event packet
      if (msg.startsWith("42")) {
        try {
          const [eventName, payload] = JSON.parse(msg.slice(2));
          if (eventName === "question:open" && payload && payload.questionId) {
            scheduleSubmit(payload.questionId);
          } else if (
            eventName === "state:snapshot" &&
            payload &&
            payload.state === "QUESTION_OPEN" &&
            !payload.paused &&
            !payload.answered &&
            payload.question &&
            payload.question.id
          ) {
            scheduleSubmit(payload.question.id);
          } else if (eventName === "answer:ack") {
            if (sentAt > 0) {
              ackLatency.add(Date.now() - sentAt);
            }
            if (payload && payload.accepted) {
              ackAccepted.add(1);
            } else {
              ackRejected.add(1);
            }
            // Wait briefly for server flush before closing
            socket.setTimeout(() => {
              socket.clearTimeout(deadline);
              socket.close();
            }, 500);
          }
        } catch {
          wsErrors.add(1);
        }
      }
    });

    socket.on("error", () => {
      wsErrors.add(1);
    });
  });

  check(res, { "ws upgrade status 101": (r) => r && r.status === 101 });
  sleep(0.1);
}
