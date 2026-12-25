-- Up Migration
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Games (one active game at a time, identified by GAME_ID)
CREATE TABLE games (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT
);

-- 2. Questions (including validation rules JSONB and rubric version for cache invalidation)
CREATE TABLE questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  position INTEGER NOT NULL CHECK (position >= 0),
  text TEXT NOT NULL,
  max_points INTEGER NOT NULL CHECK (max_points > 0),
  duration_s INTEGER NOT NULL CHECK (duration_s > 0),
  validation_rules JSONB NOT NULL,
  rubric_version INTEGER NOT NULL DEFAULT 1 CHECK (rubric_version >= 1),
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  CONSTRAINT questions_game_position_unique UNIQUE (game_id, position)
);

CREATE INDEX questions_game_position_idx ON questions (game_id, position);

-- 3. Canonical answers
CREATE TABLE answers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  canonical TEXT NOT NULL,
  canonical_normalized TEXT NOT NULL CHECK (char_length(canonical_normalized) BETWEEN 1 AND 60),
  source TEXT NOT NULL CHECK (source IN ('admin', 'llm')),
  status TEXT NOT NULL CHECK (status IN ('approved', 'pending', 'rejected')),
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  CONSTRAINT answers_id_question_unique UNIQUE (id, question_id),
  CONSTRAINT answers_question_canonical_norm_unique UNIQUE (question_id, canonical_normalized)
);

CREATE INDEX answers_question_status_idx ON answers (question_id, status);

-- 4. Normalized aliases (one normalized alias maps to ONLY one canonical answer per question)
CREATE TABLE answer_aliases (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  answer_id UUID NOT NULL,
  alias_normalized TEXT NOT NULL CHECK (char_length(alias_normalized) BETWEEN 1 AND 60),
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  CONSTRAINT answer_aliases_answer_question_fk
    FOREIGN KEY (answer_id, question_id)
    REFERENCES answers(id, question_id)
    ON DELETE CASCADE,
  CONSTRAINT answer_aliases_answer_alias_unique UNIQUE (answer_id, alias_normalized),
  CONSTRAINT answer_aliases_question_alias_unique UNIQUE (question_id, alias_normalized)
);

CREATE INDEX answer_aliases_question_idx ON answer_aliases (question_id);

-- 5. Players
CREATE TABLE players (
  id UUID PRIMARY KEY,
  display_name TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 20),
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT
);

-- 6. Rounds
CREATE TABLE rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (
    state IN (
      'LOBBY',
      'QUESTION_OPEN',
      'LOCKED',
      'VERIFYING',
      'REVIEW',
      'SCORING',
      'REVEAL',
      'FINISHED'
    )
  ),
  started_at BIGINT,
  ends_at BIGINT,
  locked_at BIGINT,
  finalized_at BIGINT,
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  CONSTRAINT rounds_game_question_unique UNIQUE (game_id, question_id)
);

CREATE INDEX rounds_game_state_idx ON rounds (game_id, state);
CREATE INDEX rounds_question_idx ON rounds (question_id);

-- 7. Submissions (authoritative one-answer-per-player-per-round constraint)
CREATE TABLE submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  round_id UUID NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  raw TEXT NOT NULL CHECK (char_length(raw) BETWEEN 1 AND 60),
  normalized TEXT NOT NULL CHECK (char_length(normalized) <= 60),
  answer_id UUID REFERENCES answers(id) ON DELETE SET NULL,
  verdict TEXT CHECK (verdict IN ('valid', 'invalid', 'pending')),
  score INTEGER CHECK (score IS NULL OR score >= 0),
  submitted_at BIGINT NOT NULL,
  finalized_at BIGINT,
  CONSTRAINT submissions_round_player_unique UNIQUE (round_id, player_id)
);

CREATE INDEX submissions_question_player_idx ON submissions (question_id, player_id);
CREATE INDEX submissions_question_normalized_idx ON submissions (question_id, normalized);
CREATE INDEX submissions_round_submitted_idx ON submissions (round_id, submitted_at);
CREATE INDEX submissions_pending_finalization_idx
  ON submissions (question_id)
  WHERE finalized_at IS NULL;

-- 8. Durable idempotent verdicts (written by verification worker / host review)
CREATE TABLE verdicts (
  submission_id UUID PRIMARY KEY REFERENCES submissions(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('valid', 'invalid', 'pending')),
  answer_id UUID REFERENCES answers(id) ON DELETE SET NULL,
  confidence DOUBLE PRECISION NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  source TEXT NOT NULL CHECK (source IN ('bank', 'fuzzy', 'cache', 'llm', 'admin')),
  suggested_canonical TEXT,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  CONSTRAINT verdicts_valid_requires_answer CHECK (
    (status = 'valid' AND answer_id IS NOT NULL)
    OR (status <> 'valid' AND answer_id IS NULL)
  )
);

CREATE INDEX verdicts_pending_idx ON verdicts (submission_id) WHERE status = 'pending';

-- 9. Durable verification job metadata (supports recovery sweep alongside pg-boss)
CREATE TABLE verification_jobs (
  id TEXT PRIMARY KEY,
  submission_id UUID NOT NULL UNIQUE REFERENCES submissions(id) ON DELETE CASCADE,
  question_id UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_error TEXT,
  enqueued_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT
);

CREATE INDEX verification_jobs_pending_idx
  ON verification_jobs (question_id, status)
  WHERE status IN ('queued', 'running');

-- 10. Idempotent finalized round scores
CREATE TABLE round_scores (
  round_id UUID NOT NULL REFERENCES rounds(id) ON DELETE CASCADE,
  player_id UUID NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  points INTEGER NOT NULL CHECK (points >= 0),
  total_score INTEGER NOT NULL CHECK (total_score >= 0),
  rank INTEGER NOT NULL CHECK (rank >= 1),
  updated_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT,
  PRIMARY KEY (round_id, player_id)
);

CREATE INDEX round_scores_leaderboard_idx
  ON round_scores (round_id, total_score DESC, rank ASC);

-- 11. Persisted game state snapshots for crash recovery
CREATE TABLE game_state_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
  snapshot JSONB NOT NULL,
  created_at BIGINT NOT NULL DEFAULT (EXTRACT(EPOCH FROM NOW()) * 1000)::BIGINT
);

CREATE INDEX game_state_snapshots_game_created_idx
  ON game_state_snapshots (game_id, created_at DESC);

-- Down Migration
DROP TABLE IF EXISTS game_state_snapshots;
DROP TABLE IF EXISTS round_scores;
DROP TABLE IF EXISTS verification_jobs;
DROP TABLE IF EXISTS verdicts;
DROP TABLE IF EXISTS submissions;
DROP TABLE IF EXISTS rounds;
DROP TABLE IF EXISTS players;
DROP TABLE IF EXISTS answer_aliases;
DROP TABLE IF EXISTS answers;
DROP TABLE IF EXISTS questions;
DROP TABLE IF EXISTS games;
