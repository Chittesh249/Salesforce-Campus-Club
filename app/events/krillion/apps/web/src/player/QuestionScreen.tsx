"use client";

import { useEffect, useRef, useState } from "react";
import { Clock3, Lock, Pause, Send, Zap } from "lucide-react";
import {
  GAME_LIMITS,
  type AnswerRejectReason,
  type ConnectionStatus,
} from "../lib/contracts";
import { ConnectionBanner } from "./components/ConnectionBanner";
import DepthGauge from "./components/DepthGauge";
import OceanStage from "./components/OceanStage";
import { GameFooter, GameHeader } from "./components/PixelLogo";
import PixelSubmarine from "./components/PixelSubmarine";
import styles from "./QuestionScreen.module.css";

interface QuestionScreenProps {
  /** Server-supplied question text. Never hardcode questions inside this component. */
  question: string;
  /** Informational countdown in seconds (driven by server offset in KrillionGame). */
  remainingSeconds: number;
  /** Optional round index (0-based) and total rounds from server. */
  questionIndex?: number;
  totalQuestions?: number;
  /** Optional max duration in seconds for animating the countdown bar fill. */
  maxSeconds?: number;
  /** Server-provided current depth in meters. */
  depth?: number;
  submitted?: boolean;
  submitting?: boolean;
  paused?: boolean;
  savedAnswer?: string | null;
  submitError?: AnswerRejectReason | null;
  connectionStatus?: ConnectionStatus;
  onSubmit: (answer: string) => void;
}

const REJECT_MESSAGES: Record<AnswerRejectReason, string> = {
  late: "Too late — the sonar window just closed.",
  duplicate: "Your answer was already locked in for this round.",
  invalid: "Please enter a valid non-empty answer.",
  closed: "This round is no longer accepting answers.",
};

export default function QuestionScreen({
  question,
  remainingSeconds,
  questionIndex,
  totalQuestions,
  maxSeconds = 30,
  depth = 0,
  submitted = false,
  submitting = false,
  paused = false,
  savedAnswer = null,
  submitError = null,
  connectionStatus = "connected",
  onSubmit,
}: QuestionScreenProps) {
  const [answer, setAnswer] = useState(savedAnswer ?? "");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!submitted && !paused && remainingSeconds > 0) {
      inputRef.current?.focus();
    }
  }, [question, submitted, paused]);

  const timeExpired = remainingSeconds <= 0;
  const locked = submitted || submitting || paused || timeExpired;
  const urgent = remainingSeconds > 0 && remainingSeconds <= 5 && !submitted;
  const barPercent =
    maxSeconds > 0
      ? Math.min(100, Math.max(0, (remainingSeconds / maxSeconds) * 100))
      : 0;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = answer.trim();
    if (!cleaned || locked) return;
    onSubmit(cleaned);
  }

  return (
    <OceanStage depth={depth} mood="active">
      <GameHeader
        connectionStatus={connectionStatus}
        depth={depth}
        showDepth
      />

      <ConnectionBanner status={connectionStatus} />

      <main className={styles.main}>
        {/* Top HUD Strip: Depth + Round + Countdown */}
        <div className={styles.hudRow}>
          <div className={styles.depthWrap}>
            <DepthGauge depth={depth} compact />
          </div>

          <div
            className={`${styles.timerBox} ${urgent ? styles.timerUrgent : ""} ${paused ? styles.timerPaused : ""}`}
            aria-live="off"
          >
            <span className={styles.timerLabel}>
              {paused ? <Pause size={11} /> : <Clock3 size={11} />}
              {paused ? "PAUSED" : "TIME LEFT"}
            </span>
            <strong>{remainingSeconds}s</strong>
          </div>
        </div>

        {/* Countdown progress strip */}
        <div className={styles.timerTrack} aria-hidden="true">
          <div
            className={`${styles.timerFill} ${urgent ? styles.timerFillUrgent : ""}`}
            style={{ width: `${barPercent}%` }}
          />
        </div>

        {/* Persistent Submarine Cruising Above the Sonar Deck */}
        <div className={styles.subBay}>
          <PixelSubmarine
            mode={submitted ? "scanning" : urgent ? "diving" : "idle"}
            size="md"
          />
        </div>

        {/* Question Sonar Terminal */}
        <section className={styles.terminal}>
          <div className={styles.terminalHeader}>
            <span className={styles.signalTag}>
              <Zap size={13} />
              {typeof questionIndex === "number" &&
              typeof totalQuestions === "number" &&
              totalQuestions > 0
                ? `ROUND ${questionIndex + 1} OF ${totalQuestions}`
                : "SONAR TRANSMISSION"}
            </span>
            <span className={styles.maxTag}>MAX {GAME_LIMITS.MAX_ANSWER_LEN} CHARS</span>
          </div>

          <h1 className={styles.questionText}>{question}</h1>

          <form onSubmit={handleSubmit} className={styles.form} noValidate>
            <label htmlFor="krillion-answer" className={styles.label}>
              <span>YOUR RESPONSE</span>
              <span className={styles.charCount}>
                {answer.length}/{GAME_LIMITS.MAX_ANSWER_LEN}
              </span>
            </label>

            <input
              ref={inputRef}
              id="krillion-answer"
              type="text"
              className={styles.answerInput}
              placeholder={
                submitted
                  ? savedAnswer ?? "Answer locked"
                  : paused
                    ? "Round paused by host..."
                    : "Type your rarest answer..."
              }
              value={submitted && savedAnswer ? savedAnswer : answer}
              onChange={(e) => setAnswer(e.target.value)}
              maxLength={GAME_LIMITS.MAX_ANSWER_LEN}
              disabled={locked}
              autoComplete="off"
              autoCorrect="off"
              enterKeyHint="send"
            />

            <button
              type="submit"
              className={`${styles.submitButton} ${submitted ? styles.lockedBtn : ""}`}
              disabled={locked || !answer.trim()}
            >
              {submitted ? (
                <>
                  <Lock size={17} />
                  <span>ANSWER LOCKED IN</span>
                </>
              ) : submitting ? (
                <span>TRANSMITTING...</span>
              ) : paused ? (
                <>
                  <Pause size={17} />
                  <span>ROUND PAUSED</span>
                </>
              ) : timeExpired ? (
                <span>TIME UP — LOCKING</span>
              ) : (
                <>
                  <span>SUBMIT ANSWER</span>
                  <Send size={17} />
                </>
              )}
            </button>

            {submitted && (
              <p className={styles.feedbackOk} role="status">
                Signal received. Hold position while all divers lock in.
              </p>
            )}

            {submitError && (
              <p className={styles.feedbackErr} role="alert">
                {REJECT_MESSAGES[submitError]}
              </p>
            )}

            {!submitted && timeExpired && !paused && (
              <p className={styles.feedbackWarn} role="status">
                Countdown reached zero. Waiting for the server to lock the round.
              </p>
            )}
          </form>
        </section>
      </main>

      <GameFooter rightText="RARITY DRIVES YOUR DESCENT" />
    </OceanStage>
  );
}
