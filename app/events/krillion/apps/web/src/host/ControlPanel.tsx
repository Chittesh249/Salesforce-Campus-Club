import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { REVIEWABLE, type Ack, type AdminState, type LeaderboardEntry, type RoundCommand } from "./contracts";
import type { HostClient, HostView } from "./hostClient";
import ReviewQueue from "./ReviewQueue";
import StatusBand from "./StatusBand";
import styles from "./host.module.css";

const TOAST_MS = 7000;

interface Props {
  client: HostClient;
  onEnd: (reason: "expired" | "logout") => void;
}

export default function ControlPanel({ client, onEnd }: Props) {
  const view = useSyncExternalStore(client.subscribe, client.getView, client.getView);
  const { game, connection } = view;
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);

  const showResult = useCallback((ack: Ack) => {
    setToast(ack.ok ? null : { id: Date.now(), text: ack.error ?? "Something went wrong. Please try again" });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (connection === "unauthorized") onEnd("expired");
  }, [connection, onEnd]);

  return (
    <main className={styles.page}>
      {connection === "disconnected" && (
        <p className={styles.offline} role="alert">
          Disconnected. Reconnecting… The game keeps running, but your buttons are off until you are back.
        </p>
      )}

      {game ? (
        <>
          <div className={styles.top}>
            <StatusBand view={view} game={game} />
            <RoundControls view={view} game={game} client={client} onResult={showResult} />
          </div>
          <div className={styles.columns}>
            <ReviewQueue view={view} client={client} onResult={showResult} />
            <Leaderboard entries={view.leaderboard} />
          </div>
        </>
      ) : (
        <p className={styles.empty}>Connecting to the game…</p>
      )}

      <footer className={styles.footer}>
        <button type="button" className={styles.link} onClick={() => onEnd("logout")}>
          Log out
        </button>
      </footer>

      {toast && (
        <div key={toast.id} className={styles.toast} role="alert">
          <p>{toast.text}</p>
          <button type="button" onClick={() => setToast(null)}>
            Dismiss
          </button>
        </div>
      )}
    </main>
  );
}

function startLabel(game: AdminState): string {
  const stage = game.stage ?? 1;
  const stageEnd = stage === 1 && game.stage1Count ? Math.min(game.stage1Count, game.totalQuestions) : game.totalQuestions;
  if (game.state === "LOBBY") {
    return stage === 2 ? `Start Round 2 · Q${game.questionIndex + 1}` : "Start game";
  }
  if (game.questionIndex + 1 >= stageEnd) {
    return stage === 1 && stageEnd < game.totalQuestions ? "Finish Round 1" : "Finish game";
  }
  return `Start question ${game.questionIndex + (game.state === "FINISHED" ? 1 : 2)}`;
}

function RoundControls({ view, game, client, onResult }: { view: HostView; game: AdminState; client: HostClient; onResult: (ack: Ack) => void }) {
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<"round:skip" | "round:forceContinue" | "stage:advance" | "game:reset" | null>(null);
  const defaultStage1 = game.totalQuestions >= 2 ? Math.floor(game.totalQuestions / 2) : game.totalQuestions;
  const [stage1Input, setStage1Input] = useState<string>("");
  const [topNInput, setTopNInput] = useState<string>("20");
  const { state, paused } = game;
  const stage = game.stage ?? 1;
  const hasRound2 = stage === 1 && (game.stage1Count ?? game.totalQuestions) < game.totalQuestions;
  const off = busy || view.connection !== "connected";

  const parsedStage1 = stage1Input.trim() ? Number(stage1Input) : defaultStage1;
  const stage1Valid = Number.isInteger(parsedStage1) && parsedStage1 >= 1 && parsedStage1 <= Math.max(1, game.totalQuestions);
  const parsedTopN = Number(topNInput);
  const topNValid = Number.isInteger(parsedTopN) && parsedTopN >= 1;

  async function run(command: RoundCommand) {
    setBusy(true);
    const ack =
      command === "round:start" && state === "LOBBY" && stage === 1 && game.totalQuestions >= 2
        ? await client.start(parsedStage1)
        : await client.run(command);
    onResult(ack);
    setBusy(false);
  }

  async function advance() {
    setBusy(true);
    const ack = await client.advanceToStage2(parsedTopN);
    onResult({ ok: ack.ok, error: ack.error });
    setBusy(false);
  }

  async function reset() {
    setBusy(true);
    onResult(await client.resetGame());
    setBusy(false);
  }

  const button = (label: string, enabled: boolean, onClick: () => void, className?: string) => (
    <button type="button" className={className} disabled={off || !enabled} onClick={onClick}>
      {label}
    </button>
  );
  const canStart = (state === "LOBBY" && (stage === 2 || game.totalQuestions < 2 || stage1Valid)) || state === "REVEAL";
  const isOpen = state === "QUESTION_OPEN";

  // Every button keeps its place in every state, so the host can find it without looking.
  return (
    <div className={styles.controls}>
      <p className={styles.question}>
        {game.question?.text ??
          (state === "LOBBY"
            ? stage === 2
              ? `Round 2 ready — ${game.qualifiedCount ?? 0} finalists advance with scores reset to 0.`
              : "The first question is hidden until you start."
            : hasRound2
              ? `Round 1 complete (${game.stage1Count} of ${game.totalQuestions} questions played).`
              : "Thanks for hosting.")}
      </p>
      <div className={styles.buttons} role="group" aria-label="Round controls">
        {state === "LOBBY" && stage === 1 && game.totalQuestions >= 2 && (
          <label className={styles.inlineField}>
            <span>Round 1 Qs</span>
            <input
              type="number"
              min={1}
              max={game.totalQuestions}
              value={stage1Input === "" ? String(defaultStage1) : stage1Input}
              disabled={off}
              onChange={(e) => setStage1Input(e.target.value)}
            />
          </label>
        )}
        {button(startLabel(game), canStart, () => void run("round:start"), canStart ? styles.primary : undefined)}
        {button("Lock now", isOpen, () => void run("round:lock"), isOpen && !paused ? styles.primary : undefined)}
        {paused ? button("Resume", isOpen, () => void run("round:resume"), styles.primary) : button("Pause", isOpen, () => void run("round:pause"))}
        {button("Continue anyway", state === "REVIEW", () => setConfirming("round:forceContinue"))}
        {button("Skip question", REVIEWABLE.includes(state), () => setConfirming("round:skip"), styles.danger)}
      </div>

      {state === "FINISHED" && (
        <div className={styles.stageBar} role="group" aria-label="Next game controls">
          {hasRound2 && (
            <>
              <label className={styles.inlineField}>
                <span>Top N</span>
                <input
                  type="number"
                  min={1}
                  value={topNInput}
                  disabled={off}
                  onChange={(e) => setTopNInput(e.target.value)}
                />
              </label>
              {button("Start Round 2", topNValid, () => setConfirming("stage:advance"), styles.primary)}
            </>
          )}
          {button("Start new game", true, () => setConfirming("game:reset"), hasRound2 ? undefined : styles.primary)}
        </div>
      )}

      {confirming === "round:skip" && (
        <Confirm title="Skip this question?" action="Skip question" onCancel={() => setConfirming(null)} onConfirm={() => void run("round:skip")}>
          Nobody gets points for it, and you cannot bring it back.
        </Confirm>
      )}
      {confirming === "round:forceContinue" && (
        <Confirm title="Continue without reviewing?" action="Continue anyway" onCancel={() => setConfirming(null)} onConfirm={() => void run("round:forceContinue")}>
          {`${view.pendingCount} unreviewed ${view.pendingCount === 1 ? "answer counts" : "answers count"} as wrong and get no points.`}
        </Confirm>
      )}
      {confirming === "stage:advance" && (
        <Confirm title={`Advance Top ${parsedTopN} to Round 2?`} action="Start Round 2" onCancel={() => setConfirming(null)} onConfirm={() => void advance()}>
          {`Players ranked in the Top ${parsedTopN} (including ties at the cutoff score) move to Round 2 with scores reset to 0. Everyone else stays connected as a spectator.`}
        </Confirm>
      )}
      {confirming === "game:reset" && (
        <Confirm title="Start a new game?" action="Start new game" onCancel={() => setConfirming(null)} onConfirm={() => void reset()}>
          This clears saved round answers and scores for this game and returns everyone to Round 1 Question 1.
        </Confirm>
      )}
    </div>
  );
}

function Confirm({ title, action, children, onCancel, onConfirm }: { title: string; action: string; children: string; onCancel: () => void; onConfirm: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);

  return (
    <dialog ref={dialog} className={styles.dialog} aria-labelledby="confirm-title" onClose={onCancel}>
      <h2 id="confirm-title">{title}</h2>
      <p>{children}</p>
      <div className={styles.buttons}>
        <button type="button" onClick={() => dialog.current?.close()}>
          Go back
        </button>
        <button
          type="button"
          className={styles.dangerSolid}
          onClick={() => {
            onConfirm();
            dialog.current?.close();
          }}
        >
          {action}
        </button>
      </div>
    </dialog>
  );
}

function Leaderboard({ entries }: { entries: LeaderboardEntry[] }) {
  return (
    <section className={styles.leaderboard} aria-labelledby="leaderboard-heading">
      <h2 id="leaderboard-heading">Leaderboard</h2>
      {entries.length === 0 ? (
        <p className={styles.empty}>Scores appear after the next results.</p>
      ) : (
        <ol>
          {entries.map((entry) => (
            <li key={entry.playerId}>
              <span>{entry.rank}</span>
              <span>{entry.name}</span>
              <span>{entry.score.toLocaleString("en-IN")}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
