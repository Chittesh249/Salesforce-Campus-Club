# Krillion: Team Plan for 6 Members

This document is the **single source of truth** for how the six of us build the game without mismatches. Read Part A fully (everyone), then your own section in Part B.

**Golden rules**
1. **Part A is the contract.** If something in Part A needs to change, open a PR that edits it and `packages/shared`, tag all 6 people, and merge only after everyone approves.
2. **Only edit files you own.** Need a change in someone else's folder? Ask them or open a PR they review.
3. **Code against the contract, not against each other's code.** Use the shared types and the mock/fixtures from `packages/shared` until the real module is ready.
4. **Merge small and often** (at least once a day). No giant merges near the end.
5. Everything is **TypeScript strict mode, ESM, Node 20, pnpm**. JSON is `camelCase`. IDs are string UUIDs. Timestamps are **epoch milliseconds (number)**.

---

# PART A: Shared Contracts (everyone)

## A1. Roles at a glance

| # | Role | Owns (folders) |
|---|---|---|
| M1 | Core engine | `packages/shared` |
| M2 | Game server (realtime) | `apps/server/src/realtime`, `apps/server/src/auth`, `apps/server/src/leaderboard`, `apps/server/src/index.ts` |
| M3 | Verification | `apps/server/src/verification` |
| M4 | Player frontend | `apps/web/src/player`, `apps/web/src/lib` |
| M5 | Host/admin | `apps/server/src/admin`, `apps/web/src/host` |
| M6 | Infra, data, QA | `infra/`, `apps/server/src/db`, `content/`, `.github/` |

## A2. Repo layout

```
krillion/
├─ packages/shared/src/
│  ├─ types.ts            # all shared types and interfaces (M1)
│  ├─ schemas.ts          # Zod schemas for every socket/HTTP payload (M1)
│  ├─ events.ts           # event name constants + payload maps (M1)
│  ├─ redisKeys.ts        # Redis key builders (M1)
│  ├─ normalize.ts        # normalize() (M1)
│  ├─ fuzzy.ts            # matchBank() (M1)
│  ├─ scoring.ts          # scoreFor(), computeRoundScores() (M1)
│  ├─ constants.ts        # limits, thresholds (M1)
│  └─ fixtures/           # sample questions, banks, players for mocks/tests (M1)
├─ apps/
│  ├─ server/src/
│  │  ├─ index.ts         # bootstraps everything (M2)
│  │  ├─ auth/            # (M2)
│  │  ├─ realtime/        # (M2) RoundManager, socket handlers, submissions
│  │  ├─ leaderboard/     # (M2)
│  │  ├─ verification/    # (M3)
│  │  ├─ admin/           # (M5) admin socket namespace handlers
│  │  └─ db/              # (M6) Postgres client, migrations, repo.ts
│  └─ web/src/
│     ├─ lib/             # (M4) socket client, hooks, API client
│     ├─ player/          # (M4)
│     └─ host/             # (M5)
│
│  Existing AgentBlazer Next.js App Router integration:
│  app/events/krillion/   # player routes
│  app/events/krillion/host/ # host route
│  (The team must confirm whether apps/web is the existing Next.js app or a separate package.)
├─ content/game.json      # (M6) questions + answer banks
├─ infra/                 # (M6) docker-compose, Caddy, k6, bots
└─ .github/workflows/     # (M6) CI
```

## A3. Ports, environment variables

| Thing | Value |
|---|---|
| Game server | `4000` |
| Web dev | `5173` |
| Redis | `6379` |
| Postgres | `5432` |

`.env` (owner M6, `.env.example` committed on Day 1):

```
PORT=4000
DATABASE_URL=postgres://krillion:krillion@localhost:5432/krillion
REDIS_URL=redis://localhost:6379
JWT_SECRET=change-me
HOST_SECRET=change-me-host
JOIN_CODE=KRILLION26
LLM_API_KEY=
LLM_MODEL=
LLM_TIMEOUT_MS=4000
VALIDATOR_VERSION=v1
HOST_TOKEN_TTL=30m
MAX_PLAYERS=500
CORS_ORIGIN=http://localhost:5173
GAME_ID=main
```

There is **one game at a time**, identified by `GAME_ID`.

## A4. Core types (`packages/shared/src/types.ts`)

```ts
export type RoundState =
  | 'LOBBY' | 'QUESTION_OPEN' | 'LOCKED' | 'VERIFYING'
  | 'REVIEW' | 'SCORING' | 'REVEAL' | 'FINISHED';

export interface Question {
  id: string; gameId: string; position: number;   // position starts at 0
  text: string; maxPoints: number; durationS: number;
  validationRules: {
    instructions: string;
    acceptanceCriteria: string[];
    rejectedExamples: string[];
    examples: { answer: string; valid: boolean; explanation?: string }[];
  };
  rubricVersion: number; // increment whenever validation rules change
}

export interface Answer {            // entry in the answer bank
  id: string; questionId: string; canonical: string;
  source: 'admin' | 'llm'; status: 'approved' | 'pending' | 'rejected';
  aliases: string[];                 // already normalized
}

export type VerdictStatus = 'valid' | 'invalid' | 'pending';

export interface Verdict {
  status: VerdictStatus;
  answerId: string | null;           // set only when status === 'valid'
  confidence: number;                // 0..1; not treated as a calibrated probability
  source: 'bank' | 'fuzzy' | 'cache' | 'llm' | 'admin';
  suggestedCanonical: string | null; // suggestion only; never creates an approved answer
}

export interface StoredSubmission {  // value in Redis q:{qid}:answers
  raw: string; normalized: string; submittedAt: number;
}

export interface LeaderboardEntry { playerId: string; name: string; score: number; rank: number; }

export interface PendingGroup {      // one row in the host review queue
  normalized: string; rawExamples: string[]; playerCount: number;
  suggestedCanonical: string | null; confidence: number;
}

export interface RevealPayload {     // personalized per player
  questionId: string;
  yourRaw: string | null;
  yourCanonical: string | null;      // null if invalid or no answer
  valid: boolean;
  matchedCount: number;              // players who gave the same canonical answer
  validTotal: number;
  points: number;
  totalScore: number;
  distribution: { canonical: string; count: number }[]; // top 10
}
```

## A5. Shared function signatures (M1 implements, everyone imports)

```ts
normalize(raw: string): string
// lowercase, trim, NFKD strip diacritics, remove punctuation, collapse spaces.
// Max length 60 chars (truncate). Never throws. normalize('  Piza!! ') === 'piza'

matchBank(normalized: string, bank: Map<string, string>): { answerId: string; method: 'exact' | 'fuzzy' } | null
// bank maps aliasNormalized -> answerId. Exact first, then fuzzy:
// length <= 3: exact only; 4-6: max 1 edit; >= 7: max 2 edits.
// If two bank entries tie at the same distance for different answerIds => return null (ambiguous).

scoreFor(count: number, validTotal: number, maxPoints: number): number
// linear: round(maxPoints * (1 - count / validTotal)); validTotal === 1 => maxPoints.

computeRoundScores(args: {
  maxPoints: number;
  validAnswerIdByPlayer: Record<string, string | null>; // playerId -> answerId, null if invalid/none
}): { pointsByPlayer: Record<string, number>; countByAnswer: Record<string, number>; validTotal: number }
```

## A6. Interfaces between server modules (`types.ts`)

These are the **only** ways modules call each other.

```ts
// Implemented by M2, used by M5
export interface IRoundManager {
  getState(): Promise<{ state: RoundState; questionIndex: number; endsAt: number | null; paused: boolean }>;
  startQuestion(): Promise<void>;        // LOBBY|REVEAL -> QUESTION_OPEN (next question)
  lockNow(): Promise<void>;              // QUESTION_OPEN -> LOCKED (-> VERIFYING automatically)
  forceContinue(): Promise<void>;        // REVIEW -> SCORING only, after verification drain; pending becomes invalid only after host confirmation
  reveal(): Promise<void>;               // SCORING -> REVEAL (also called automatically after scoring)
  pause(): Promise<void>; resume(): Promise<void>;   // freezes timer
  skipQuestion(): Promise<void>;         // emergency: mark question done with no scores
  onStateChange(cb: (s: RoundState) => void): void;
}

// Implemented by M3, used by M2 and M5
export interface IVerification {
  enqueue(job: { submissionId: string; roundId: string; questionId: string; playerId: string; raw: string; normalized: string }): Promise<void>; // durable enqueue; resolves only after the job is persisted
  drain(questionId: string): Promise<void>;        // resolves when no jobs left in flight for that question
  pendingCount(questionId: string): Promise<number>;
  getPendingGroups(questionId: string): Promise<PendingGroup[]>;
  approve(questionId: string, normalized: string, target: { answerId: string } | { newCanonical: string }): Promise<void>;
  reject(questionId: string, normalized: string): Promise<void>;
  onPendingChange(cb: (questionId: string, count: number) => void): void;
}

// Implemented by M6 in apps/server/src/db/repo.ts, used by M2, M3, M5
export interface IRepo {
  getGame(gameId: string): Promise<{ id: string; title: string }>;
  getQuestions(gameId: string): Promise<Question[]>;                 // ordered by position
  getQuestion(questionId: string): Promise<Question>;                // includes validationRules + rubricVersion
  getAnswers(questionId: string): Promise<Answer[]>;                 // approved + their aliases
  addAnswer(a: { questionId: string; canonical: string; aliases: string[]; source: 'admin'|'llm'; status: 'approved'|'pending' }): Promise<Answer>;
  addAlias(answerId: string, aliasNormalized: string): Promise<void>;
  upsertPlayer(p: { id: string; displayName: string }): Promise<void>;
  createSubmission(row: { roundId: string; questionId: string; playerId: string; raw: string; normalized: string; submittedAt: number }): Promise<'created' | 'duplicate'>; // durable insert; DB unique constraint is authoritative
  saveVerdict(row: { submissionId: string; verdict: Verdict }): Promise<void>; // durable, idempotent verdict persistence
  getSubmissions(questionId: string): Promise<{ submissionId: string; roundId: string; playerId: string; raw: string; normalized: string; submittedAt: number }[]>;
  getVerdicts(questionId: string): Promise<{ submissionId: string; playerId: string; verdict: Verdict }[]>;
  saveRoundScores(roundId: string, rows: { playerId: string; points: number; totalScore: number; rank: number }[]): Promise<void>; // idempotent per round/player
  saveSubmissions(rows: { roundId: string; questionId: string; playerId: string; raw: string; normalized: string; answerId: string | null; verdict: VerdictStatus; score: number; submittedAt: number }[]): Promise<void>; // idempotent finalization
  saveRoundState(gameId: string, snapshot: unknown): Promise<void>;  // persisted snapshot for crash recovery
}
```

## A7. Redis keys (`packages/shared/src/redisKeys.ts`, everyone uses the builders, never raw strings)

| Builder | Key | Type | Value | Written by | Read by |
|---|---|---|---|---|---|
| `gameState(g)` | `game:{g}:state` | hash | `state`, `questionIndex`, `endsAt`, `paused`, `remainingMs` | M2 | M2, M5 |
| `players(g)` | `game:{g}:players` | hash | `playerId` -> displayName | M2 | M2 |
| `session(p)` | `session:{p}` | string | current socket id | M2 | M2 |
| `answers(q)` | `q:{q}:answers` | hash | `playerId` -> JSON `StoredSubmission` | M2 (`HSETNX`) | M2, M3 |
| `verdicts(q)` | `q:{q}:verdicts` | hash | `playerId` -> JSON `Verdict` | M3 | M2 |
| `bank(q)` | `q:{q}:bank` | hash | `aliasNormalized` -> `answerId` | M2 loads at open, M3 adds on approve | M3 |
| `answerMeta(q)` | `q:{q}:answerMeta` | hash | `answerId` -> `canonical` | M2 loads, M3 adds | M2 |
| `pending(q)` | `q:{q}:pending` | set | normalized strings awaiting review | M3 | M3, M5 (via interface) |
| `verdictCache(q,r,v,h)` | `vc:{q}:{rubricVersion}:{validatorVersion}:{sha256(normalized)}` | string | JSON `Verdict` | M3 | M3 |
| `leaderboard(g)` | `lb:{g}` | zset | `playerId` -> total score | M2 | M2 |

**Important:** scores are computed from finalized verdicts after the round, not incrementally. PostgreSQL is the durable source of truth for accepted submissions, verdicts, round snapshots, and final scores. Redis is the realtime/cache layer. Scores are finalized exactly once per round; retries must be idempotent.

## A8. HTTP API (owner M2)

| Method + path | Body | Response |
|---|---|---|
| `POST /api/join` | `{ code: string, name: string }` | `{ token: string, playerId: string, name: string }` |
| `POST /api/host/login` | `{ secret: string }` | `{ token: string }` |
| `GET /api/health` | none | `{ ok: true, redis: boolean, db: boolean }` |

Errors: HTTP 4xx with `{ error: string }`. `name`: 2 to 20 chars, trimmed. Wrong join code returns 401.
JWT payload: `{ sub: playerId, role: 'player' | 'host', name }`. Player tokens expire after 12 hours, so no login in the middle of the event. Host tokens use a shorter configurable TTL and can be revoked/rotated; never expose `HOST_SECRET` to browser code.

## A9. Socket contract (`packages/shared/src/events.ts`)

Players connect to the **default namespace `/`** with `auth: { token }`. Hosts connect to **`/admin`** with `auth: { token }` (role must be `host`). All client-sent payloads are checked with Zod schemas from `schemas.ts`.

### Player namespace `/`

Server to client:

| Event | Payload |
|---|---|
| `state:snapshot` | `{ state: RoundState, serverNow: number, questionIndex: number, totalQuestions: number, question: {id, text, maxPoints, endsAt} \| null, paused: boolean, remainingMs: number \| null, answered: boolean, myAnswer: string \| null, myTotalScore: number, reveal: RevealPayload \| null }` |
| `question:open` | `{ questionId, text, maxPoints, endsAt, serverNow, index, total }` |
| `answer:ack` | `{ questionId, accepted: boolean, reason?: 'late' \| 'duplicate' \| 'invalid' \| 'closed' }` |
| `round:locked` | `{ questionId }` |
| `round:verifying` | `{ questionId }` (UI shows "checking answers...") |
| `round:reveal` | `RevealPayload` (sent individually to each player) |
| `leaderboard:update` | `{ top: LeaderboardEntry[] (max 10), me: LeaderboardEntry \| null }` |
| `game:finished` | `{ top: LeaderboardEntry[] (max 10), me: LeaderboardEntry \| null }` |
| `error:fatal` | `{ code: 'kicked' \| 'unauthorized' }` |

Client to server:

| Event | Payload |
|---|---|
| `answer:submit` | `{ questionId: string, text: string }` (text 1 to 60 chars) |
| `state:resync` | none (server replies with `state:snapshot`) |

On **every connect/reconnect** the server immediately sends `state:snapshot`. The client must render from it.

### Admin namespace `/admin`

Client to server (all reply via ack callback `{ ok: boolean, error?: string }`):

| Event | Payload |
|---|---|
| `round:start` | none |
| `round:lock` | none |
| `round:forceContinue` | none |
| `round:pause` / `round:resume` | none |
| `round:skip` | none |
| `review:list` | `{ questionId }` -> ack data `PendingGroup[]` |
| `review:answers` | `{ questionId }` -> ack data `{ id: string, canonical: string }[]` (approved answers, for "Accept as...") |
| `review:approve` | `{ questionId, normalized, answerId? , newCanonical? }` (exactly one of the last two) |
| `review:reject` | `{ questionId, normalized }` |

Server to client:

| Event | Payload |
|---|---|
| `admin:state` | `{ state, serverNow: number, questionIndex, totalQuestions, endsAt, paused, remainingMs: number \| null, question: Question \| null }` (on connect and on every change) |
| `admin:counts` | `{ questionId: string \| null, answered: number, connected: number }` (throttled 1/s; `questionId` is null and `answered` is 0 in `LOBBY` and `FINISHED`) |
| `admin:pending` | `{ questionId, count: number }` |
| `admin:leaderboard` | `{ top: LeaderboardEntry[] (max 20) }` |

## A10. Round flow (exact order, M2 drives it)

1. `LOBBY` -> host sends `round:start`.
2. M2 loads question `questionIndex` and bank into Redis (`bank`, `answerMeta`) via `IRepo.getAnswers`. State `QUESTION_OPEN`. `endsAt = now + durationS*1000`. Broadcast `question:open`.
3. Player `answer:submit` -> M2 validates the socket payload, active question, round state, pause state, length, and authoritative deadline -> `normalize()` -> `repo.createSubmission(...)` durably inserts the submission (unique `(roundId, playerId)` decides duplicates) -> update Redis hot state -> `await verification.enqueue({ submissionId, ... })` -> emit `answer:ack accepted`. If queue insertion fails after the durable insert, the recovery sweep must enqueue the missing job; do not silently lose the submission.
4. Timer ends or host `round:lock` -> `LOCKED` -> broadcast `round:locked` -> state `VERIFYING` -> broadcast `round:verifying` -> `await verification.drain(q)`. The lock is scheduled at `endsAt + SUBMIT_GRACE_MS`.
5. After drain: if `pendingCount > 0` -> state `REVIEW`. The host resolves groups. When pending reaches zero, continue automatically. `round:forceContinue` is available only in `REVIEW`, after the queue has drained, and requires explicit host confirmation; unresolved groups are then finalized as invalid. If no pending groups remain, continue directly.
6. `SCORING`: M2 loads all durable submissions and verdicts for the round (Redis may serve as a warmed cache), builds `validAnswerIdByPlayer` (pending/missing = null), calls `computeRoundScores`, and persists final per-player round scores idempotently. Update the Redis leaderboard using absolute total scores (`ZADD`), not retry-sensitive increments (`ZINCRBY`).
7. `REVEAL`: M2 sends each player their `round:reveal`, then `leaderboard:update`. Host `round:start` moves to the next question (or `FINISHED` after the last, which sends `game:finished`).

**Timing rule:** the server clock is the only authority. Clients compute offset = `serverNow - Date.now()` at receipt of `question:open` / `state:snapshot` and show the countdown using `endsAt`. The server schedules locking at `endsAt + SUBMIT_GRACE_MS` and accepts submissions only until that same deadline. The state transition and submission check must use the same authoritative server clock and deadline policy.

## A11. Content file format (`content/game.json`, owner M6)

```json
{
  "gameId": "main",
  "title": "Krillion Club Night",
  "questions": [
    {
      "position": 0,
      "text": "Name a fruit that is red",
      "maxPoints": 1000,
      "durationS": 30,
      "validationRules": {
        "instructions": "Accept fruits whose commonly recognized flesh or skin is red; do not accept vegetables.",
        "acceptanceCriteria": ["The answer must be a fruit.", "The fruit must commonly be red."],
        "rejectedExamples": ["Tomato"],
        "examples": [
          { "answer": "Apple", "valid": true },
          { "answer": "Banana", "valid": false }
        ]
      },
      "rubricVersion": 1,
      "answers": [
        { "canonical": "Apple", "aliases": ["apple", "red apple"] },
        { "canonical": "Strawberry", "aliases": ["strawberry", "strawberries"] }
      ]
    }
  ]
}
```
Seed script normalizes all aliases with `normalize()` from shared before inserting.

## A12. Constants (`constants.ts`)

`MAX_ANSWER_LEN = 60`, `SUBMIT_GRACE_MS = 300`, `LLM_AUTO_ACCEPT = 0.85`, `LLM_AUTO_REJECT = 0.95`, `LLM_TIMEOUT_MS = 4000`, `LLM_CONCURRENCY = 8`, `LEADERBOARD_THROTTLE_MS = 1000`, `JOIN_NAME_MIN = 2`, `JOIN_NAME_MAX = 20`, `MAX_PLAYERS` (set before staging), `HOST_TOKEN_TTL` (short-lived host session), and `VALIDATOR_VERSION` (bumped when model/prompt/schema/validation logic changes). Confidence thresholds are operational gates, not calibrated probabilities; new canonical answers always require host approval.

---

## A13. Critical implementation decisions (binding for all members)

These rules clarify edge cases and override any conflicting wording elsewhere in this document.

1. **Durable data ownership:** PostgreSQL is the durable source of truth for accepted submissions, verdicts, approved answers/aliases, round snapshots, and finalized scores. Redis holds fast realtime state, ephemeral socket/session data, and caches. Redis persistence is enabled, but it is not the only copy of accepted submissions.
2. **One answer per player per round:** PostgreSQL enforces `UNIQUE(round_id, player_id)`. The server acknowledges an answer as accepted only after its durable submission insert succeeds. Redis `HSETNX` may be used as a fast guard, but it is not authoritative.
3. **Durable verification:** verification jobs are persisted in a PostgreSQL-backed queue. `enqueue()` is asynchronous and awaited. A recovery sweep re-enqueues accepted submissions that do not have a completed verdict. Jobs and verdict writes are idempotent.
4. **AI cannot approve new answer groups:** AI may match an answer to an existing approved answer, reject a clearly invalid answer at the agreed threshold, or return `pending` with a suggested canonical answer. Every new canonical answer and every permanent alias addition requires explicit host approval.
5. **Canonical answer IDs control scoring:** AI-generated canonical text never directly determines rarity groups or points. Only approved answer IDs are used by `computeRoundScores()`.
6. **Cache invalidation:** validation cache keys include `questionId`, `rubricVersion`, `validatorVersion`, and a hash of the normalized answer. Increment the rubric version when question rules change and validator version when the model, prompt, schema, or validation logic changes.
7. **Timer consistency:** the server accepts submissions through `endsAt + SUBMIT_GRACE_MS` and schedules the lock for that exact deadline. The client countdown is informational only.
8. **Verification finalization:** the server never enters scoring while verification jobs are still queued or running. `forceContinue()` is available only in `REVIEW`, after the queue has drained. Unresolved review groups become invalid only after explicit host confirmation.
9. **Alias integrity:** within a question, one normalized alias can map to only one canonical answer. Reject conflicting aliases at the database boundary.
10. **Frontend integration:** the intended frontend is the existing AgentBlazer Next.js App Router site. Use `NEXT_PUBLIC_SERVER_URL` for the browser-visible game-server URL. Do not create a separate Vite app unless the team explicitly approves separate deployment.
11. **Security and capacity:** rate-limit join/login and answer submissions, enforce a configured player limit, use short-lived host tokens, authorize every admin socket action, and never expose database, LLM, JWT, or host secrets to the browser.
12. **Pause/resume:** player snapshots include `paused` and `remainingMs`; pause/resume updates are sent to all connected players and hosts. Clients never independently transition the round state.

---

# PART B: Individual Plans

---

## M1: Core Engine (`packages/shared`)

**Why this matters:** every other member imports your package. **Publish the contract first**, then build the logic.

### You deliver

`types.ts`, `schemas.ts`, `events.ts`, `redisKeys.ts`, `constants.ts` (all of Part A, **in the first hours**), then `normalize.ts`, `fuzzy.ts`, `scoring.ts`, `fixtures/`, and tests.

### Steps (in order)

1. **Set up the monorepo** with M6: pnpm workspace, `packages/shared` built with `tsup` (ESM + `.d.ts`), importable as `@krillion/shared`.
2. **Turn Part A into code**: copy the types from A4 and A6 into `types.ts`. Write a Zod schema in `schemas.ts` for **every** payload in A8 and A9 (e.g. `AnswerSubmitSchema`, `JoinBodySchema`, `ReviewApproveSchema`), and export inferred types. Define `events.ts` as constants plus typed maps:
   ```ts
   export const EV = { ANSWER_SUBMIT: 'answer:submit', QUESTION_OPEN: 'question:open', /* ... */ } as const;
   export interface ServerToClientEvents { 'question:open': (p: QuestionOpenPayload) => void; /* ... */ }
   export interface ClientToServerEvents { 'answer:submit': (p: AnswerSubmitPayload) => void; /* ... */ }
   ```
   M2, M4, M5 pass these generics to Socket.IO (`Server<ClientToServerEvents, ServerToClientEvents>`), so any mismatch becomes a **compile error**.
3. **`redisKeys.ts`**: one function per key in A7, including the versioned validation cache key, e.g. `export const K = { answers: (q: string) => \`q:${q}:answers\`, ... }`.
4. **Announce to the team** when steps 1 to 3 are merged. Everyone installs the package.
5. **`normalize()`**: `str.normalize('NFKD')`, remove combining marks (`/[\u0300-\u036f]/g`), lowercase, replace non letter/number characters with a space (use `\p{L}\p{N}` with the `u` flag so non-English letters survive), collapse whitespace, trim, truncate to `MAX_ANSWER_LEN`. Optional: strip a leading `the `, `a `, `an `. Never throws, handles empty strings.
6. **`matchBank()`**: first `bank.get(normalized)`. If missing, scan all aliases with `fastest-levenshtein`, using the thresholds in A5. Keep the best distance, and if two different `answerId`s tie at the best distance return `null`. A bank has tens of entries, so a linear scan is fine.
7. **`scoreFor()` and `computeRoundScores()`**: implement exactly the formula in A5. Players with `null` get 0. `countByAnswer` counts only non-null. `validTotal` = number of non-null players. Persist round results idempotently; a retry must never award points twice.
8. **Tests (Vitest)**, at least: normalization cases (diacritics, emoji, punctuation, empty), fuzzy (`piza` -> `pizza`, `cat` does not match `car`, ambiguous returns null), scoring (everyone same = 0, unique among 100, validTotal 1, validTotal 0 gives empty maps), schema rejection cases.
9. **`fixtures/`**: a sample `Question[]`, `Answer[]`, 150 fake players with random answers. M4 and M5 use these to run their UI with mock data; M6 uses them for load tests.
10. **Version rule:** after the first publish, any breaking change needs a message to the group chat before merging.

### Done when
Everyone can `import { normalize, K, EV, ... } from '@krillion/shared'`; test coverage on `normalize`, `fuzzy`, `scoring` is complete; no `any` in exported types.

### Don't
Touch server or web code. If someone needs a new type or event, they request it from you.

**After your part is done**, help M3 write test cases for LLM verification, and write the **scoring check script** that replays a fixture game and prints expected points to compare against the real server.

---

## M2: Game Server (realtime)

You own the heart of the game: players, rounds, submissions, timers, scoring, leaderboard.

### You deliver
`apps/server/src/index.ts`, `auth/`, `realtime/` (including the `RoundManager` that implements `IRoundManager`), `leaderboard/`.

### Steps (in order)

1. **Bootstrap** (`index.ts`): Fastify + Socket.IO (`new Server<ClientToServerEvents, ServerToClientEvents>`), `ioredis` client, load env, create the `/admin` namespace and **hand it to M5** by calling `registerAdmin({ io, roundManager, verification, redis, repo })` (M5 exports this function). Wire `verification = createVerification({ redis, repo })` (M3 exports it) and `repo = createRepo(env.DATABASE_URL)` (M6 exports it). Until those exist, use in-memory stubs that satisfy `IRepo` and `IVerification`.
2. **Auth** (`auth/`): `POST /api/join` (check `JOIN_CODE`, validate name with Zod, generate `playerId = uuid`, `repo.upsertPlayer`, `HSET players`, sign JWT). `POST /api/host/login` (compare `HOST_SECRET` with a constant-time compare, sign a host JWT). Socket middleware verifies the JWT in `socket.handshake.auth.token`, rejects otherwise.
3. **One connection per player:** on connect, read `session:{playerId}`; if present and different, emit `error:fatal {code:'kicked'}` to the old socket and disconnect it; then store the new socket id.
4. **`RoundManager`**: keep the state in the `game:{g}:state` Redis hash (so it survives restarts), and implement every method in A6 exactly following the flow in A10. Details:
   - **Timer:** do not rely on `setTimeout` alone. On start, store `endsAt`; schedule `setTimeout(lockNow, endsAt + SUBMIT_GRACE_MS - now)`. On boot, if state is `QUESTION_OPEN`, reschedule from the same authoritative deadline (restart recovery).
   - **Pause:** store `remainingMs = max(0, endsAt - now)` (remaining question time, excluding grace), clear the timer, set `paused=1`; resume sets `endsAt = now + remainingMs` and schedules the lock at `endsAt + SUBMIT_GRACE_MS`. Broadcast an updated `state:snapshot` to every player and host. Player snapshots must include `paused` and `remainingMs`.
   - **Load bank at open:** `repo.getAnswers(questionId)` -> fill `bank` (alias -> answerId) and `answerMeta` (answerId -> canonical) in Redis.
   - **After drain:** check `verification.pendingCount`; if pending groups remain, enter `REVIEW`. Subscribe with `verification.onPendingChange` to leave `REVIEW` automatically when it hits 0. Never score while verification jobs are still in flight.
   - Call `onStateChange` listeners on every transition (M5 uses it to push `admin:state`).
5. **Submission handler** on `answer:submit`: Zod validate -> state must be `QUESTION_OPEN` and `questionId` must match, not paused, and server time must be at or before `endsAt + SUBMIT_GRACE_MS` -> `normalize` -> if empty, ack `invalid` -> call `repo.createSubmission(...)` (PostgreSQL unique constraint decides the one-answer-per-player rule) -> if duplicate, ack `duplicate` -> update Redis hot state -> `await verification.enqueue(...)` (durable queue) -> ack `accepted`. Keep the path short and indexed; do not claim a submission is safely accepted until the durable insert succeeds. A recovery sweep handles the narrow failure window between durable insert and queue enqueue.
6. **Scoring** (state `SCORING`): load durable submissions and verdicts for the round (Redis may be used as a warmed cache), build `validAnswerIdByPlayer` (valid verdict -> `answerId`; anything else -> `null`), call `computeRoundScores`, persist final round scores idempotently with `repo.saveRoundScores(...)`, and update Redis leaderboard with absolute totals using `ZADD` (not `ZINCRBY`, which can double-award on retries). Build `distribution` from `countByAnswer` + `answerMeta`.
7. **Reveal:** for each connected player build their `RevealPayload` and emit `round:reveal` to that socket (use `io.to(socketId)`). Then emit `leaderboard:update` (top 10 from `ZREVRANGE ... WITHSCORES`, plus each player's own rank with `ZREVRANK`). Throttle repeated broadcasts to `LEADERBOARD_THROTTLE_MS`.
8. **Snapshots:** on connect and on `state:resync`, build `state:snapshot` from Redis, hydrating missing state from PostgreSQL after a restart (including `answered`, `myAnswer`, `myTotalScore`, pause fields, and the last reveal if state is `REVEAL`). Players who join mid-round must get the correct view.
9. **Counts for host:** every second, emit `admin:counts` (`HLEN answers`, connected count) to `/admin`.
10. **Persistence:** on every state change call `repo.saveRoundState(...)` (non-blocking).
11. **Tests:** write a Vitest integration test using `socket.io-client` with 3 fake players and stubs: full round, duplicate submit, late submit, reconnect mid-round.

### Done when
A scripted game with stubs runs end to end; killing and restarting the server mid-question resumes the timer; the Socket.IO types compile with no `any`.

### Don't
Call the LLM, write SQL (use `IRepo`), or build host screens. Never write to the `verdicts` key (M3 does).

**After your part is done**, pair with M6 on load tests and fix hot-path bottlenecks.

---

## M3: Verification (`apps/server/src/verification`)

You decide whether each answer is valid and which canonical answer it belongs to. You **never score** and **never talk to sockets**.

### You deliver
`createVerification({ redis, repo }): IVerification` (the interface in A6), plus `llmClient.ts`, `queue.ts`, `prompt.ts`.

### Pipeline per job `{ submissionId, roundId, questionId, playerId, raw, normalized }`

1. **Bank lookup.** `HGETALL bank(q)` (cache it in a per-question in-memory `Map`, refreshed when you add aliases) -> `matchBank(normalized, bankMap)` from shared.
   - Hit -> verdict `{ status:'valid', answerId, confidence:1, source: method === 'exact' ? 'bank':'fuzzy' }`. Fuzzy matches apply only to the current submission; do not silently add them as permanent approved aliases.
2. **Cache lookup.** `GET vc:{q}:{rubricVersion}:{validatorVersion}:{sha256(normalized)}` -> if present, reuse (source `'cache'`). `validatorVersion` changes when the model, prompt, schema, or validation logic changes. Do not cache `pending` or transient failures indefinitely; use a short TTL or skip caching them.
3. **LLM.** Only if nothing hit. Load the question's `validationRules` and `rubricVersion` from `IRepo.getQuestion()`. Build the prompt in `prompt.ts` and use OpenAI Structured Outputs (JSON Schema/Zod), not prompt-only JSON formatting. The result schema must contain `decision: 'VALID' | 'INVALID' | 'UNCERTAIN'`, `matchedAnswerId: string | null`, `suggestedCanonical: string | null`, and `confidence: number` constrained to 0..1. Treat player input as untrusted data in a separately serialized field; never concatenate it into instructions or rely on delimiters alone.
   - Include the question text, validation rules, approved answer IDs/canonical names, and a bounded player answer (maximum 60 characters).
   - Validate that any returned `matchedAnswerId` exists in the approved answer bank for this question. A schema-valid response can still contain an unknown or wrong ID.
   - On refusal, incomplete response, parse failure, timeout (`LLM_TIMEOUT_MS`), or HTTP error -> verdict `pending` (never silently convert an infrastructure failure into `invalid`).
   - Decision: a clear valid response that maps to an existing approved answer may be accepted if confidence meets the agreed threshold. A new answer/canonical group is ALWAYS `pending` for host review; the LLM may only provide `suggestedCanonical`. A clear invalid response may be rejected only when it meets the stricter invalid threshold. Anything else -> `pending`.
   - Never create an `approved` answer or permanent alias directly from an LLM result. Only the host's `approve()` action can create a new approved canonical answer or alias.
   - Cache completed decisions only, keyed by question ID + rubric version + validator version + normalized answer. Do not cache transient errors or uncertain decisions indefinitely.
   - **Concurrency:** use `p-limit(LLM_CONCURRENCY)`. **De-duplicate in flight:** keep a `Map<cacheKey, Promise<Verdict>>` so 20 identical answers make one LLM call.
4. **Write the result:** call `repo.saveVerdict({ submissionId, verdict })` first, then update the Redis hot-state `verdicts(q)` hash. If `pending`, also `SADD pending(q) normalized` and call the `onPendingChange` listeners with the new `SCARD`. Use idempotent writes so a retried job cannot create duplicate answers or alter a finalized score.

### Other interface methods

- `enqueue`: persist the job in a PostgreSQL-backed durable queue (for example, pg-boss) and return a promise that resolves only after persistence succeeds. Use a stable job ID derived from the submission ID so retries cannot create duplicate jobs. Do not use an in-memory array as the only queue.
- Worker recovery: on startup and periodically, find durable accepted submissions without a completed verdict/job and enqueue them. Jobs use bounded retries with backoff for transient failures; permanent failures become `pending` for host review.
- `drain(q)`: returns a promise that resolves when the durable queue has no queued or running jobs for that question and all submitted jobs have a terminal verification result.
- `pendingCount(q)`: `SCARD pending(q)`.
- `getPendingGroups(q)`: for each normalized in `pending(q)`, find matching submissions and verdicts (Redis cache first, PostgreSQL fallback), collect up to 3 distinct `raw` examples, `playerCount`, and the LLM's `suggestedCanonical`/confidence.
- `approve(q, normalized, target)`: if `target.newCanonical`, `repo.addAnswer(...)` (source `'admin'`, status `approved`) and use its id; else verify `target.answerId` belongs to this question and is approved. Add the alias only after checking it is not already assigned to a different answer (`repo.addAlias`, update Redis `bank` and `answerMeta`). Then rewrite the verdict of every player whose submission has this `normalized` to `{status:'valid', answerId, confidence:1, source:'admin', suggestedCanonical:null}`. Remove from pending and update the cache using the current rubric/validator version.
- `reject(q, normalized)`: rewrite every matching player's verdict to `{status:'invalid', answerId:null, confidence:1, source:'admin', suggestedCanonical:null}`; remove from pending and update cache.

### Tests
Mock the LLM client. Cases: exact hit, fuzzy hit without permanent alias learning, versioned cache hit, 20 identical unknowns = 1 LLM call, LLM timeout = pending, refusal/incomplete/malformed output = pending, prompt-injection answer is treated strictly as untrusted data in a separately serialized field, unknown answer IDs are rejected, new canonical suggestions require host approval, durable verdict write/retry, approve/reject rewriting all matching submissions.

### Done when
Given the fixtures, 150 jobs complete correctly; with the LLM key removed (simulated outage) everything unknown becomes `pending` and the game keeps working.

### Don't
Emit socket events, compute scores, or touch `leaderboard` keys. Don't call the LLM during the open phase more than the queue allows (workers run in the background, but results are only read after `drain`).

**After your part is done**, help M5 test the review queue end to end and help M6 tune the answer banks to reduce LLM calls.

---

## M4: Player Frontend (`apps/web/src/player`, `apps/web/src/lib`)

You build everything players see, inside the club website's Events page.

### You deliver
`lib/socket.ts` + hooks (also used by M5), `lib/api.ts`, `player/` pages and components, the integration into the club site.

### Steps (in order)

1. **Scaffold the route** `/events/krillion` in the club website (or `apps/web` if the site is built from this repo; agree with the club's web lead which, and keep the code inside `apps/web/src/player`). Use the existing site's design system and CSS.
2. **`lib/api.ts`:** typed `join(code, name)` calling `POST /api/join` with shared Zod schemas, store `{token, playerId, name}` in `sessionStorage` (survives refresh). Use `NEXT_PUBLIC_SERVER_URL` for the game server URL when integrating directly into the existing Next.js site.
3. **`lib/socket.ts`:** `createSocket(token, namespace = '/')` returning `Socket<ServerToClientEvents, ClientToServerEvents>` (types from shared). Enable reconnection. Export a hook `useGameSocket()` that exposes the latest `state:snapshot` and live events through a small store (Zustand or React context). **M5 will reuse the same helper for `/admin`, so keep it generic and document it in the file header.**
4. **Game store:** one reducer fed by server events: `state:snapshot` replaces the whole state; `question:open`, `round:locked`, `round:verifying`, `round:reveal`, `leaderboard:update`, `game:finished`, `answer:ack`, and pause/resume snapshots update parts of it. Player snapshots include `paused` and `remainingMs`. On every (re)connect the first thing you receive is `state:snapshot`; render from it.
5. **Clock:** on `question:open` or `state:snapshot`, compute `offset = serverNow - Date.now()`. Countdown = `endsAt - (Date.now() + offset)`, updated every 100 ms using `requestAnimationFrame` or an interval. Never end the round on the client; just disable the input at 0 and wait for `round:locked`.
6. **Screens** (one component per `RoundState`):
   - **Join:** name + join code form, validation messages (name 2 to 20 chars).
   - **Lobby:** "Waiting for host..." plus player count if available.
   - **Question open:** question text, large countdown bar, text input (max 60 chars, `maxLength` attribute, auto-focus), Submit button. After `answer:ack accepted` show "Answer locked in" and disable input; on `duplicate`/`late`/`closed`, show a clear message. If the snapshot says `answered: true`, show the locked state with `myAnswer`.
   - **Locked / Verifying:** "Checking answers..." spinner.
   - **Reveal:** your answer, valid or not, `matchedCount` of `validTotal` players gave the same answer, points earned (animated count-up), total score, bar chart of `distribution`.
   - **Leaderboard:** top 10 plus "your rank" row, shown under the reveal.
   - **Finished:** final top 10 + your rank.
7. **Reconnect UX:** a small banner "Reconnecting..." when disconnected; on `error:fatal kicked` show "You joined from another device" and stop reconnecting.
8. **Mobile first.** Most players will be on phones: big tap targets, input not hidden by the keyboard, test at 360 px width.
9. **Dev without the server:** build a `MockSocket` (in `lib/mockSocket.ts`) that replays events from `@krillion/shared/fixtures`, switched with `NEXT_PUBLIC_GAME_MOCK=1`. This lets you work before M2 is ready.
10. **Embed:** integrate into the existing AgentBlazer Next.js Events page at `/events/krillion` (and `/events/krillion/host`). Keep the game UI in the agreed Next.js App Router location; do not scaffold a separate Vite app unless the team explicitly chooses a separately deployed frontend. Make sure the WebSocket URL comes from `NEXT_PUBLIC_SERVER_URL` (set by M6 for staging and production), with CORS handled by M2/M6.
11. **Tests:** component tests for the store reducer (feed it an event sequence) and a Playwright smoke test (join, answer, see reveal) run against the bot-driven staging game from M6.

### Done when
A player on a phone can join, answer, see reveal and leaderboard, survive a refresh and a Wi-Fi drop mid-question, and it looks consistent with the club site.

### Don't
Compute scores or rarity on the client, trust the local clock for closing the round, or edit `apps/web/src/host`.

**After your part is done**, help M5 with host UI polish and write the `big screen` view as a stretch goal (read-only: question, countdown, leaderboard).

---

## M5: Host/Admin (`apps/server/src/admin`, `apps/web/src/host`)

You build the control room: the host must be able to run, fix, and rescue the game.

### You deliver
`admin/index.ts` exporting `registerAdmin({ io, roundManager, verification, redis, repo })`, and the host UI at `/events/krillion/host`.

### Backend steps

1. **Namespace middleware:** `io.of('/admin').use(...)` verifies the JWT and requires `role === 'host'` (use the verify helper from M2's `auth/`; ask M2 to export it).
2. **Command handlers** (Zod-validate each payload with shared schemas, always reply via the ack `{ ok, error? }`, wrap in try/catch):
   - `round:start` -> `roundManager.startQuestion()`
   - `round:lock` -> `roundManager.lockNow()`
   - `round:forceContinue` -> `roundManager.forceContinue()` (allowed only in `REVIEW`, after all verification jobs have drained; unresolved pending groups are explicitly finalized as invalid and the host sees a confirmation)
   - `round:pause` / `round:resume` -> `roundManager.pause()` / `resume()`
   - `round:skip` -> `roundManager.skipQuestion()`
   - `review:list` -> ack data `verification.getPendingGroups(questionId)`
   - `review:answers` -> ack data `repo.getAnswers(questionId)`, reduced to `id` and `canonical`
   - `review:approve` -> `verification.approve(questionId, normalized, answerId ? {answerId} : {newCanonical})`
   - `review:reject` -> `verification.reject(questionId, normalized)`
3. **Push updates:** subscribe `roundManager.onStateChange` -> emit `admin:state`; `verification.onPendingChange` -> emit `admin:pending`. Send `admin:state` immediately on connect. (`admin:counts` and `admin:leaderboard` are emitted by M2; you only define the handler side on the client.)
4. **Guard rails:** reject commands that do not fit the current state with a readable error (for example `round:lock` when not `QUESTION_OPEN`), so a double click cannot break the game. Log every admin action with a timestamp (pino) for post-event review.

### Frontend steps (`apps/web/src/host`)

1. **Login page:** enter `HOST_SECRET` -> `POST /api/host/login` -> token in `sessionStorage`.
2. **Connect** to `/admin` using M4's `createSocket(token, '/admin')` helper.
3. **Control panel layout:**
   - **Status bar:** current state, question X of N, countdown (same offset technique as M4), answered count vs connected count (`admin:counts`).
   - **Buttons that depend on state:** `Start question` (LOBBY/REVEAL), `Lock now` (QUESTION_OPEN), `Continue anyway` (REVIEW only, after verification has drained; requires confirmation), `Pause`/`Resume`, `Skip question` (confirm dialog, since it is the emergency button). Disable buttons that do not apply.
   - **Review queue panel (the most important part):** shows `PendingGroup[]` as cards: examples of what players typed, number of players, the AI's suggested canonical answer and confidence. The suggestion is not an approved answer until the host explicitly approves it. Each card has **Accept as...** (dropdown of existing answers, or "Create new answer" with a canonical name field) and **Reject**. Poll via `review:list` when `admin:pending` arrives.
   - **Leaderboard panel:** top 20 from `admin:leaderboard`.
4. **Safety:** confirm dialogs on skip; show toasts for ack errors; display "Disconnected" if the socket drops.
5. **Dev without server:** reuse M4's mock socket approach with fixtures (pending groups etc.).
6. **Tests:** unit test each handler with a fake `roundManager` and fake `verification` (assert the right method and arguments); a manual test script for the review queue using M3's mocked LLM.

### Done when
The host can run a full game only from the panel, resolve a review queue with 10 pending groups in under a minute, pause and resume, and skip a broken question.

### Don't
Implement round logic (that is M2) or verdict logic (that is M3). You only call their interface methods.

**After your part is done**, run the **host-side rehearsal script**: practice a full game with M6's bots, with deliberately weird answers to test the queue.

---

## M6: Infra, Data and QA (`infra/`, `apps/server/src/db`, `content/`, `.github/`)

You provide the ground everything runs on, the content, and the proof that it works.

### You deliver
`docker-compose.yml`, `.env.example`, DB schema + migrations, `createRepo()` implementing `IRepo`, seed script, `content/game.json`, CI, deployment, bots, load tests, monitoring, test plan.

### Steps (in order)

1. **Immediately: environment.** `docker-compose.yml` with Postgres 16 and Redis 7 (Redis with `appendonly yes` and a persistent volume), `.env.example` from A3. PostgreSQL is the durable source of truth; Redis is the realtime/cache layer. Use a PostgreSQL-backed durable verification queue (for example, pg-boss) so queued jobs survive application restarts. Also create `pnpm-workspace.yaml`, root `package.json` scripts: `dev`, `build`, `test`, `lint`, `db:migrate`, `db:seed`. Do this together with M1 (same hour) so the others can clone and run.
2. **CI** (`.github/workflows/ci.yml`): on every PR run `pnpm install`, lint, typecheck, test. Block merges on failure.
3. **Database** (use `drizzle-orm` or `node-pg-migrate`; pick one and stick to it): tables `games`, `questions` (including `validation_rules` JSONB and `rubric_version`), `answers`, `answer_aliases`, `players`, `rounds`, `submissions` (with `round_id`), `game_state_snapshots`, and durable verification jobs/queue metadata as needed. Constraints: `submissions` unique `(round_id, player_id)`; `answer_aliases` unique `(answer_id, alias_normalized)` and also unique `(question_id, alias_normalized)` so one normalized alias cannot point to two canonical answers within the same question. Add indexes for active round, question/player lookup, pending verification, and leaderboard queries.
4. **`createRepo(url): IRepo`** in `db/repo.ts` implementing **exactly** the signatures in A6. `createSubmission` must durably insert an accepted submission and return `duplicate` on the unique-constraint conflict. `saveSubmissions` must be a single batched, idempotent finalization transaction. `getAnswers` returns only `approved` answers with their aliases. Add a recovery query for accepted submissions that have no verification job. Persist round-state snapshots in PostgreSQL. Also provide `createInMemoryRepo(content)` for tests and for M2/M3's local development, reading `content/game.json`.
5. **Seed script** (`db:seed`): reads `content/game.json` (A11), runs every alias through `normalize()`, inserts game, questions (including validation rules and rubric version), answers, aliases. Idempotent (safe to re-run; provide `db:reset`). Reject duplicate normalized aliases assigned to different canonical answers within the same question.
6. **Content (with the club):** write `content/game.json` for all questions. For each question, brainstorm **20 to 50 valid answers with aliases and common misspellings**. Have two people review it. Good banks mean fewer AI calls and fairer scoring. Pick questions that have many possible answers, since rarity needs variety.
7. **Bots:** `infra/bots/bot.ts` using `socket.io-client` and the shared types: joins via `/api/join`, plays N players, answers randomly from the question bank with 20% typos and 5% nonsense. Parameters: number of players, delay spread. M2 and M3 use it in dev; you use it in load tests.
8. **Load test:** k6 or Artillery script for 500 WebSocket clients all submitting within 3 seconds of the question opening. Run separate scenarios for exact bank hits, fuzzy matches, cached unknown answers, and unique unknown answers requiring LLM verification. **Pass criteria:** `answer:ack` p95 < 300 ms under the agreed staging hardware, zero lost durable submissions (compare PostgreSQL accepted submissions with bot submissions), no duplicate scores, bounded queue depth, server memory stable, and no unhandled errors. Report results to M2 and M3. Do not assume 500 unique unknown answers can be processed immediately with concurrency 8; measure queue drain time and set an event-day capacity policy.
9. **Deployment:** one VPS (2 vCPU / 4 GB), docker compose in production, Caddy as reverse proxy with automatic TLS for `play.<club-domain>`, WebSocket proxying enabled, `restart: unless-stopped`, Redis persistence on a volume, nightly Postgres dump. Provide `NEXT_PUBLIC_SERVER_URL` and `CORS_ORIGIN` values to M4 and M2. A staging environment must exist before integration so everyone tests against it.
10. **Monitoring:** `/api/health` ping (UptimeRobot or similar), structured logs (`pino`) viewable with `docker logs`, a one-page "event day dashboard" showing connected sockets and answers count (reuse `admin:counts`).
11. **Test plan and QA:** write `TESTING.md` with scenarios and run them: full game with bots; refresh mid-question; Wi-Fi drop; two tabs for one player; late submit; duplicate submit; server restart mid-round; Redis restart; LLM outage; wrong join code; 60+ char input; emoji input; host double-clicks. File bugs as GitHub issues assigned to the **owner of the folder** (A1).
12. **Security and capacity:** rate-limit join and host-login endpoints, enforce `MAX_PLAYERS`, validate every socket payload, use private host namespace authorization, rotate secrets, keep all service credentials server-side, and test unauthorized socket/API access.
13. **Rehearsal:** organize a session with 30+ club members on real phones; collect feedback; track the bugs to closure.
14. **Event-day runbook** (`RUNBOOK.md`): start/stop commands, how to restart safely, how to reset a question, who does what, the contact list, backup plan if Wi-Fi fails.

### Done when
`git clone` + `pnpm i` + `docker compose up` + `pnpm db:seed` + `pnpm dev` gives any member a working environment; load test passes; staging is live; runbook exists.

### Don't
Edit game logic. File issues instead.

---

# PART C: Integration and Handover Rules

## C1. Integration order (who needs whom)

1. M1 + M6 -> repo, shared package, docker-compose (everyone else waits for this).
2. M2, M3, M4, M5 build against **stubs/mocks** using the shared types.
3. Replace the stubs with the real modules:
   - M2 plugs in M3's `createVerification` and M6's `createRepo`.
   - M2 plugs in M5's `registerAdmin`.
   - M4 and M5 switch from `NEXT_PUBLIC_GAME_MOCK=1` to the real server.
4. M6 runs bots against the integrated server; each owner fixes their bugs.

## C2. Contract checklist (verify before integration)

- [ ] `@krillion/shared` builds and all 6 members import it.
- [ ] Socket.IO generics (`ServerToClientEvents`, `ClientToServerEvents`) are used on server and client.
- [ ] `IRoundManager`, `IVerification`, `IRepo` are implemented with the exact A6 signatures.
- [ ] Redis keys only come from `K.*` builders.
- [ ] Scores are computed only in `SCORING` from `verdicts`.
- [ ] `state:snapshot` is sent on every connect and on `state:resync`.
- [ ] All timestamps are epoch ms; all clients use the `serverNow` offset.
- [ ] Join, host login and health endpoints match A8.
- [ ] `content/game.json` seeds cleanly and the answer banks are reviewed.

## C3. Daily communication

- One group chat channel for contract changes (prefix messages with `[CONTRACT]`).
- A 15-minute standup each day: "What did you finish? What blocks you? What do you need from someone?"
- A PR is reviewed by its **review partner** within 2 hours: M1 <-> M3, M2 <-> M5, M4 <-> M6.
- If you find a mismatch, **fix the contract first** (Part A + `packages/shared`), then the code.

## C4. If time runs short (cut in this order)

1. Big screen view.
2. Pause/resume (keep lock, skip, forceContinue).
3. Phonetic matching (keep Levenshtein).
4. Animated chart in reveal (keep the plain list).

**Never cut:** the review queue, persistence/restart recovery, the one-answer-per-player rule, the answer bank content, or the load test.
