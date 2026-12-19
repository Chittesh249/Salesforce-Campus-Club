/**
 * TEMPORARY CONTRACT COPY — DELETE ME WHEN REAL IMPORTS EXIST
 * ------------------------------------------------------------
 * packages/shared (owned by M1) and apps/server/src/db/repo.ts (owned by M6)
 * are still empty stubs. Everything in this file is copied from the team
 * plan (sections A4, A5, A6, A7, A12) so the verification module can be
 * built and tested against the exact contract now.
 *
 * Once M1 publishes @krillion/shared and M6 publishes the real IRepo:
 *   1. Replace every `import { X } from './_contract'` in this folder
 *      with `import { X } from '@krillion/shared'` (types/constants) or
 *      the real repo wiring (IRepo).
 *   2. Delete this file.
 *   3. Delete the temporary normalize()/matchBank()/verdictCacheKey below
 *      — use the real ones from @krillion/shared instead.
 *
 * Do not add anything to this file that isn't already in the team plan.
 */
import { createHash } from 'node:crypto';

// ---------- A4: core types (subset M3 needs) ----------

export interface Question {
  id: string;
  gameId: string;
  position: number; // starts at 0
  text: string;
  maxPoints: number;
  durationS: number;
  validationRules: {
    instructions: string;
    acceptanceCriteria: string[];
    rejectedExamples: string[];
    examples: { answer: string; valid: boolean; explanation?: string }[];
  };
  rubricVersion: number; // increment whenever validation rules change
}

export interface Answer {
  // entry in the answer bank
  id: string;
  questionId: string;
  canonical: string;
  source: 'admin' | 'llm';
  status: 'approved' | 'pending' | 'rejected';
  aliases: string[]; // already normalized
}

export type VerdictStatus = 'valid' | 'invalid' | 'pending';

export interface Verdict {
  status: VerdictStatus;
  answerId: string | null; // set only when status === 'valid'
  confidence: number; // 0..1; not a calibrated probability
  source: 'bank' | 'fuzzy' | 'cache' | 'llm' | 'admin';
  suggestedCanonical: string | null; // suggestion only; never creates an approved answer
}

export interface PendingGroup {
  // one row in the host review queue
  normalized: string;
  rawExamples: string[];
  playerCount: number;
  suggestedCanonical: string | null;
  confidence: number;
}

// ---------- A6: IVerification (M3 implements this EXACTLY) ----------

export interface IVerification {
  enqueue(job: {
    submissionId: string;
    roundId: string;
    questionId: string;
    playerId: string;
    raw: string;
    normalized: string;
  }): Promise<void>; // durable enqueue; resolves only after the job is persisted
  drain(questionId: string): Promise<void>; // resolves when no jobs left in flight for that question
  pendingCount(questionId: string): Promise<number>;
  getPendingGroups(questionId: string): Promise<PendingGroup[]>;
  approve(
    questionId: string,
    normalized: string,
    target: { answerId: string } | { newCanonical: string },
  ): Promise<void>;
  reject(questionId: string, normalized: string): Promise<void>;
  onPendingChange(cb: (questionId: string, count: number) => void): void;
}

// ---------- A6: IRepo (M6 implements this; M3 only calls it) ----------

export interface IRepo {
  getGame(gameId: string): Promise<{ id: string; title: string }>;
  getQuestions(gameId: string): Promise<Question[]>; // ordered by position
  getQuestion(questionId: string): Promise<Question>; // includes validationRules + rubricVersion
  getAnswers(questionId: string): Promise<Answer[]>; // approved + their aliases
  addAnswer(a: {
    questionId: string;
    canonical: string;
    aliases: string[];
    source: 'admin' | 'llm';
    status: 'approved' | 'pending';
  }): Promise<Answer>;
  addAlias(answerId: string, aliasNormalized: string): Promise<void>;
  upsertPlayer(p: { id: string; displayName: string }): Promise<void>;
  createSubmission(row: {
    roundId: string;
    questionId: string;
    playerId: string;
    raw: string;
    normalized: string;
    submittedAt: number;
  }): Promise<'created' | 'duplicate'>; // durable insert; DB unique constraint is authoritative
  saveVerdict(row: { submissionId: string; verdict: Verdict }): Promise<void>; // durable, idempotent
  getSubmissions(questionId: string): Promise<
    {
      submissionId: string;
      roundId: string;
      playerId: string;
      raw: string;
      normalized: string;
      submittedAt: number;
    }[]
  >;
  getVerdicts(questionId: string): Promise<{ submissionId: string; playerId: string; verdict: Verdict }[]>;
  saveRoundScores(
    roundId: string,
    rows: { playerId: string; points: number; totalScore: number; rank: number }[],
  ): Promise<void>; // idempotent per round/player
  saveSubmissions(
    rows: {
      roundId: string;
      questionId: string;
      playerId: string;
      raw: string;
      normalized: string;
      answerId: string | null;
      verdict: VerdictStatus;
      score: number;
      submittedAt: number;
    }[],
  ): Promise<void>; // idempotent finalization
  saveRoundState(gameId: string, snapshot: unknown): Promise<void>; // persisted snapshot for crash recovery
}

// ---------- A12: constants M3 needs ----------

export const LLM_AUTO_ACCEPT = 0.85;
export const LLM_AUTO_REJECT = 0.95;
export const LLM_TIMEOUT_MS = 4000;
export const LLM_CONCURRENCY = 8;
export const MAX_ANSWER_LEN = 60;

// ---------- A5: temporary normalize() and matchBank() ----------
// Real versions live in @krillion/shared (owned by M1). These are simple
// stand-ins that follow the same rules so M3's code and tests don't block
// on M1's package.

/**
 * lowercase, trim, NFKD strip diacritics, remove punctuation, collapse
 * spaces. Max length MAX_ANSWER_LEN (truncate). Never throws.
 */
export function normalize(raw: string): string {
  if (typeof raw !== 'string') return '';
  const stripped = raw
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // remove combining diacritical marks
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ') // non letter/number -> space
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.slice(0, MAX_ANSWER_LEN);
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Uint32Array(n + 1);
  const curr = new Uint32Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j]!;
  }
  return prev[n]!;
}

/**
 * bank maps aliasNormalized -> answerId. Exact match first, then fuzzy:
 * length <= 3: exact only; 4-6: max 1 edit; >= 7: max 2 edits.
 * If two bank entries tie at the same distance for different answerIds,
 * return null (ambiguous).
 */
export function matchBank(
  normalized: string,
  bank: Map<string, string>,
): { answerId: string; method: 'exact' | 'fuzzy' } | null {
  const exact = bank.get(normalized);
  if (exact !== undefined) return { answerId: exact, method: 'exact' };

  const len = normalized.length;
  const maxDist = len <= 3 ? 0 : len <= 6 ? 1 : 2;
  if (maxDist === 0) return null;

  let bestDist = Infinity;
  let bestAnswerId: string | null = null;
  let ambiguous = false;

  for (const [alias, answerId] of bank) {
    const dist = levenshtein(normalized, alias);
    if (dist > maxDist) continue;
    if (dist < bestDist) {
      bestDist = dist;
      bestAnswerId = answerId;
      ambiguous = false;
    } else if (dist === bestDist && answerId !== bestAnswerId) {
      ambiguous = true;
    }
  }

  if (bestAnswerId === null) return null;
  if (ambiguous) return null;
  return { answerId: bestAnswerId, method: 'fuzzy' };
}

// ---------- A7: temporary verdict cache key builder ----------
// Real version lives in @krillion/shared/src/redisKeys.ts (owned by M1).

/**
 * vc:{questionId}:{rubricVersion}:{validatorVersion}:{sha256(normalized)}
 * Bump rubricVersion when question rules change, validatorVersion when
 * the model/prompt/schema/validation logic changes (A13 #6).
 */
export function verdictCacheKey(args: {
  questionId: string;
  rubricVersion: number;
  validatorVersion: string;
  normalized: string;
}): string {
  const hash = createHash('sha256').update(args.normalized).digest('hex');
  return `vc:${args.questionId}:${args.rubricVersion}:${args.validatorVersion}:${hash}`;
}
