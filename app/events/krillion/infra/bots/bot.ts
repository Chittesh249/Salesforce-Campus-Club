/**
 * Krillion load/dev bot runner (Contract M6 step 7).
 *
 * Usage:
 *   pnpm bots -- --players 50 --delay-ms 2500 --url http://localhost:4000 --code KRILLION26
 *
 * Behavior:
 *   - Joins N players via POST /api/join with bounded concurrency
 *   - Connects each player to default Socket.IO namespace `/` with auth: { token }
 *   - Answers randomly from content/game.json (default 20% typos, 5% nonsense)
 *   - Reports answer:ack breakdown and p50/p95/p99 latency stats
 */

import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { io, type Socket } from "socket.io-client";

interface BotConfig {
  serverUrl: string;
  joinCode: string;
  playerCount: number;
  delayMs: number;
  typoRate: number;
  nonsenseRate: number;
  contentPath: string;
  namePrefix: string;
  joinConcurrency: number;
}

interface ContentFile {
  questions?: {
    position: number;
    text: string;
    answers?: { canonical: string; aliases?: string[] }[];
  }[];
}

interface JoinResponse {
  token: string;
  playerId: string;
  name: string;
}

interface QuestionOpenPayload {
  questionId: string;
  text: string;
  maxPoints: number;
  endsAt: number;
  serverNow: number;
  index: number;
  total: number;
}

interface StateSnapshotPayload {
  state: string;
  questionIndex: number;
  question: {
    id: string;
    text: string;
    maxPoints: number;
    endsAt: number;
  } | null;
  paused: boolean;
  answered: boolean;
}

interface AnswerAckPayload {
  questionId: string;
  accepted: boolean;
  reason?: "late" | "duplicate" | "invalid" | "closed";
}

interface Stats {
  joined: number;
  joinFailed: number;
  submitted: number;
  accepted: number;
  rejected: Record<string, number>;
  latenciesMs: number[];
}

const NONSENSE_POOL = [
  "zxqvplm",
  "blorptastic",
  "qwerty1234",
  "notananswer99",
  "flibblewobble",
  "asdfghjkl",
  "unobtaniumx",
  "krillbot",
];

const DEFAULT_CONTENT_PATH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../content/game.json"
);

function parseArgs(argv: string[]): BotConfig {
  const map = new Map<string, string>();
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token || !token.startsWith("--")) continue;
    const eqIdx = token.indexOf("=");
    if (eqIdx !== -1) {
      map.set(token.slice(2, eqIdx), token.slice(eqIdx + 1));
    } else {
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        map.set(token.slice(2), next);
        i += 1;
      }
    }
  }

  const num = (key: string, envKey: string, fallback: number): number => {
    const raw = map.get(key) ?? process.env[envKey];
    if (raw === undefined) return fallback;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      throw new Error(`Invalid numeric value for --${key} (${envKey}): ${raw}`);
    }
    return parsed;
  };

  return {
    serverUrl: (
      map.get("url") ??
      process.env.SERVER_URL ??
      "http://localhost:4000"
    ).replace(/\/+$/, ""),
    joinCode: map.get("code") ?? process.env.JOIN_CODE ?? "KRILLION26",
    playerCount: Math.max(1, Math.floor(num("players", "BOT_COUNT", 20))),
    delayMs: Math.floor(num("delay-ms", "BOT_DELAY_MS", 2500)),
    typoRate: Math.min(1, num("typo-rate", "BOT_TYPO_RATE", 0.2)),
    nonsenseRate: Math.min(1, num("nonsense-rate", "BOT_NONSENSE_RATE", 0.05)),
    contentPath: path.resolve(
      map.get("content") ?? process.env.GAME_CONTENT_PATH ?? DEFAULT_CONTENT_PATH
    ),
    namePrefix: (
      map.get("name-prefix") ??
      process.env.BOT_NAME_PREFIX ??
      "Bot"
    ).slice(0, 12),
    joinConcurrency: Math.max(
      1,
      Math.floor(num("join-concurrency", "BOT_JOIN_CONCURRENCY", 25))
    ),
  };
}

function introduceTypo(word: string): string {
  if (word.length < 3) {
    return `${word}x`;
  }
  const idx = Math.floor(Math.random() * (word.length - 1));
  const mode = Math.random();
  if (mode < 0.34) {
    // Delete a character
    return word.slice(0, idx) + word.slice(idx + 1);
  }
  if (mode < 0.67) {
    // Swap two adjacent characters
    return (
      word.slice(0, idx) +
      word.charAt(idx + 1) +
      word.charAt(idx) +
      word.slice(idx + 2)
    );
  }
  // Substitute with a nearby letter
  const letters = "abcdefghijklmnopqrstuvwxyz";
  const replacement = letters.charAt(Math.floor(Math.random() * letters.length));
  return word.slice(0, idx) + replacement + word.slice(idx + 1);
}

function pickAnswer(
  bank: string[],
  typoRate: number,
  nonsenseRate: number
): string {
  const roll = Math.random();
  if (roll < nonsenseRate || bank.length === 0) {
    const base =
      NONSENSE_POOL[Math.floor(Math.random() * NONSENSE_POOL.length)] ?? "xyz";
    return `${base}${Math.floor(Math.random() * 1000)}`;
  }

  const chosen = bank[Math.floor(Math.random() * bank.length)] ?? "unknown";
  if (roll < nonsenseRate + typoRate) {
    return introduceTypo(chosen).slice(0, 60);
  }
  return chosen.slice(0, 60);
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)
  );
  return Math.round(sorted[idx] ?? 0);
}

function printSummary(stats: Stats, label: string): void {
  const rejectedEntries = Object.entries(stats.rejected)
    .map(([reason, count]) => `${reason}=${count}`)
    .join(", ");

  console.log(
    `[bots] ${label} | joined=${stats.joined} joinFailed=${stats.joinFailed} ` +
      `submitted=${stats.submitted} accepted=${stats.accepted} ` +
      `rejected={${rejectedEntries || "none"}} ` +
      `latencyMs={p50=${percentile(stats.latenciesMs, 50)}, ` +
      `p95=${percentile(stats.latenciesMs, 95)}, ` +
      `p99=${percentile(stats.latenciesMs, 99)}, ` +
      `max=${percentile(stats.latenciesMs, 100)}}`
  );
}

async function loadBanksByPosition(
  contentPath: string
): Promise<Map<number, string[]>> {
  const raw = await readFile(contentPath, "utf8");
  const parsed = JSON.parse(raw) as ContentFile;
  const map = new Map<number, string[]>();

  for (const q of parsed.questions ?? []) {
    const entries: string[] = [];
    for (const a of q.answers ?? []) {
      entries.push(a.canonical);
      for (const alias of a.aliases ?? []) {
        entries.push(alias);
      }
    }
    map.set(q.position, entries);
  }

  return map;
}

async function joinPlayer(
  config: BotConfig,
  index: number
): Promise<JoinResponse> {
  const suffix = String(index + 1).padStart(3, "0");
  const name = `${config.namePrefix}_${suffix}`.slice(0, 20);

  const res = await fetch(`${config.serverUrl}/api/join`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code: config.joinCode, name }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`HTTP ${res.status}: ${body}`);
  }

  return (await res.json()) as JoinResponse;
}

async function runWithConcurrency<T>(
  count: number,
  concurrency: number,
  worker: (index: number) => Promise<T>
): Promise<PromiseSettledResult<T>[]> {
  const results = new Array<PromiseSettledResult<T>>(count);
  let cursor = 0;

  const runners = Array.from(
    { length: Math.min(concurrency, count) },
    async () => {
      while (cursor < count) {
        const i = cursor;
        cursor += 1;
        try {
          const value = await worker(i);
          results[i] = { status: "fulfilled", value };
        } catch (reason) {
          results[i] = { status: "rejected", reason };
        }
      }
    }
  );

  await Promise.all(runners);
  return results;
}

async function main(): Promise<void> {
  const config = parseArgs(process.argv.slice(2));
  const banks = await loadBanksByPosition(config.contentPath);
  const allFallbackAnswers = [...banks.values()].flat();

  console.log(
    `[bots] Starting ${config.playerCount} bots -> ${config.serverUrl} ` +
      `(delayMs=${config.delayMs}, typoRate=${config.typoRate}, nonsenseRate=${config.nonsenseRate})`
  );

  const stats: Stats = {
    joined: 0,
    joinFailed: 0,
    submitted: 0,
    accepted: 0,
    rejected: {},
    latenciesMs: [],
  };

  const sockets: Socket[] = [];
  const timers: NodeJS.Timeout[] = [];
  let shuttingDown = false;

  const shutdown = (reason: string): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    for (const timer of timers) clearTimeout(timer);
    for (const socket of sockets) socket.disconnect();
    printSummary(stats, `DONE (${reason})`);
  };

  process.on("SIGINT", () => {
    shutdown("SIGINT");
    process.exit(0);
  });
  process.on("SIGTERM", () => {
    shutdown("SIGTERM");
    process.exit(0);
  });

  const joinResults = await runWithConcurrency(
    config.playerCount,
    config.joinConcurrency,
    (idx) => joinPlayer(config, idx)
  );

  for (const result of joinResults) {
    if (result.status === "rejected") {
      stats.joinFailed += 1;
      console.error("[bots] Join failed:", result.reason);
      continue;
    }

    stats.joined += 1;
    const { token } = result.value;
    const answeredQuestions = new Set<string>();
    const pendingSentAt = new Map<string, number>();

    const socket = io(config.serverUrl, {
      auth: { token },
      transports: ["websocket"],
      reconnection: true,
    });
    sockets.push(socket);

    const scheduleSubmit = (questionId: string, qIndex: number): void => {
      if (shuttingDown || answeredQuestions.has(questionId)) return;
      answeredQuestions.add(questionId);

      const bank = banks.get(qIndex) ?? allFallbackAnswers;
      const text = pickAnswer(bank, config.typoRate, config.nonsenseRate);
      const delay = Math.floor(Math.random() * Math.max(1, config.delayMs));

      const timer = setTimeout(() => {
        if (shuttingDown || !socket.connected) return;
        pendingSentAt.set(questionId, Date.now());
        stats.submitted += 1;
        socket.emit("answer:submit", { questionId, text });
      }, delay);
      timers.push(timer);
    };

    socket.on("state:snapshot", (snap: StateSnapshotPayload) => {
      if (
        snap.state === "QUESTION_OPEN" &&
        !snap.paused &&
        !snap.answered &&
        snap.question
      ) {
        scheduleSubmit(snap.question.id, snap.questionIndex);
      }
    });

    socket.on("question:open", (payload: QuestionOpenPayload) => {
      scheduleSubmit(payload.questionId, payload.index);
    });

    socket.on("answer:ack", (ack: AnswerAckPayload) => {
      const sentAt = pendingSentAt.get(ack.questionId);
      if (sentAt !== undefined) {
        stats.latenciesMs.push(Date.now() - sentAt);
        pendingSentAt.delete(ack.questionId);
      }
      if (ack.accepted) {
        stats.accepted += 1;
      } else {
        const key = ack.reason ?? "unknown";
        stats.rejected[key] = (stats.rejected[key] ?? 0) + 1;
      }
    });

    socket.on("round:locked", () => {
      // Only log periodically from the first bot to keep output readable.
      if (socket === sockets[0]) {
        printSummary(stats, "ROUND_LOCKED");
      }
    });

    socket.on("game:finished", () => {
      if (socket === sockets[0]) {
        shutdown("GAME_FINISHED");
      }
    });

    socket.on("connect_error", (err) => {
      if (socket === sockets[0]) {
        console.error("[bots] Socket connect_error:", err.message);
      }
    });
  }

  console.log(
    `[bots] Connected ${stats.joined}/${config.playerCount} bots. Waiting for host to open questions...`
  );
}

main().catch((err: unknown) => {
  console.error("[bots] Fatal error:", err);
  process.exitCode = 1;
});
