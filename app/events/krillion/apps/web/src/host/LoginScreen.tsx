import { useState, type FormEvent } from "react";
import { isMockMode, logIn, serverUrl } from "./session";
import styles from "./host.module.css";

const canLogIn = isMockMode || serverUrl !== null;

export default function LoginScreen({ expired, onLogin }: { expired: boolean; onLogin: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const secret = String(new FormData(event.currentTarget).get("secret") ?? "").trim();
    if (!secret) return setError("Enter the host secret");
    setBusy(true);
    const problem = await logIn(secret);
    setBusy(false);
    setError(problem);
    if (!problem) onLogin();
  }

  return (
    <main className={`${styles.page} ${styles.login}`}>
      <form className={styles.loginForm} onSubmit={submit} noValidate>
        <h1>Host a Krillion game</h1>
        {expired && (
          <p className={styles.notice} role="status">
            Your host session ended. Log in again. The game keeps running.
          </p>
        )}
        {isMockMode && <p>This is a practice game with made-up players. Any secret works.</p>}
        {!canLogIn && (
          <p className={styles.notice}>
            This page is not connected to a game server. Set <code>NEXT_PUBLIC_SERVER_URL</code>, or practise with{" "}
            <code>NEXT_PUBLIC_GAME_MOCK=1</code>.
          </p>
        )}
        <label htmlFor="secret">Host secret</label>
        <input
          id="secret"
          name="secret"
          type="password"
          autoComplete="off"
          disabled={!canLogIn}
          aria-invalid={error !== null}
          aria-describedby={error ? "secret-error" : undefined}
          onChange={() => setError(null)}
        />
        {error && (
          <p id="secret-error" className={styles.fieldError} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className={styles.primary} disabled={!canLogIn || busy}>
          {busy ? "Logging in…" : "Log in"}
        </button>
      </form>
    </main>
  );
}
