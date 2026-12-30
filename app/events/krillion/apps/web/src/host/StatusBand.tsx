import { useEffect, useState } from "react";
import type { HostView } from "./hostClient";
import type { AdminState } from "./contracts";
import styles from "./host.module.css";

type Tone = "calm" | "open" | "paused" | "attention";

function describe(game: AdminState, view: HostView): { title: string; hint: string; tone: Tone } {
  const stage = game.stage ?? 1;
  const stageEnd = stage === 1 && game.stage1Count ? Math.min(game.stage1Count, game.totalQuestions) : game.totalQuestions;
  const last = game.questionIndex + 1 >= stageEnd;
  const hasRound2 = stage === 1 && (game.stage1Count ?? game.totalQuestions) < game.totalQuestions;
  switch (game.state) {
    case "LOBBY":
      return stage === 2
        ? {
            title: "Round 2 lobby",
            hint: `${game.qualifiedCount ?? 0} finalists advance. Scores reset to 0.`,
            tone: "calm",
          }
        : { title: "Round 1 lobby", hint: "Start when everyone has joined.", tone: "calm" };
    case "QUESTION_OPEN":
      return game.paused
        ? { title: "Paused", hint: "Players cannot answer until you resume.", tone: "paused" }
        : { title: `Round ${stage} · Taking answers`, hint: "Answers lock when the time runs out.", tone: "open" };
    case "LOCKED":
    case "VERIFYING":
      return { title: "Checking answers", hint: "This takes a few seconds.", tone: "calm" };
    case "REVIEW":
      return {
        title: "Your review is needed",
        hint: `${view.pendingCount} ${view.pendingCount === 1 ? "answer is" : "answers are"} holding up the results.`,
        tone: "attention",
      };
    case "SCORING":
      return { title: "Scoring", hint: "Results appear in a moment.", tone: "calm" };
    case "REVEAL":
      return {
        title: "Showing results",
        hint: last
          ? hasRound2
            ? "That was the last question of Round 1."
            : "That was the last question."
          : "Start the next question when players are ready.",
        tone: "calm",
      };
    case "FINISHED":
      return hasRound2
        ? { title: "Round 1 finished", hint: "Choose Top N to advance finalists to Round 2, or start a new game.", tone: "calm" }
        : { title: "Game finished", hint: "Players see the final leaderboard. You can start a new game.", tone: "calm" };
  }
}

export default function StatusBand({ view, game }: { view: HostView; game: AdminState }) {
  const { title, hint, tone } = describe(game, view);
  const inQuestion = game.state !== "LOBBY" && game.state !== "FINISHED";

  return (
    <header className={styles.band} data-tone={tone}>
      <div className={styles.bandState} role="status">
        <h1>{title}</h1>
        <p>{hint}</p>
      </div>
      {game.state === "QUESTION_OPEN" && <Countdown game={game} clockOffset={view.clockOffset} />}
      <dl className={styles.facts}>
        <div>
          <dt>{inQuestion ? "Question" : "Questions"}</dt>
          <dd>{inQuestion ? `${game.questionIndex + 1} of ${game.totalQuestions}` : game.totalQuestions}</dd>
        </div>
        {inQuestion && (
          <div>
            <dt>Answered</dt>
            <dd>{view.counts?.questionId === game.question?.id ? view.counts?.answered : 0}</dd>
          </div>
        )}
        <div>
          <dt>Connected</dt>
          <dd>{view.counts?.connected ?? "–"}</dd>
        </div>
      </dl>
    </header>
  );
}

function Countdown({ game, clockOffset }: { game: AdminState; clockOffset: number }) {
  const [now, setNow] = useState(game.serverNow);

  useEffect(() => {
    if (game.paused) return;
    const timer = setInterval(() => setNow(Date.now() + clockOffset), 200);
    return () => clearInterval(timer);
  }, [game.paused, clockOffset]);

  // Never earlier than the last message, so a new question does not flash the old time.
  const left = game.paused ? game.remainingMs : (game.endsAt ?? 0) - Math.max(now, game.serverNow);
  const seconds = Math.max(0, Math.ceil((left ?? 0) / 1000));
  return (
    <p className={styles.countdown} role="timer" aria-label={`${seconds} seconds left`}>
      {seconds}
    </p>
  );
}
