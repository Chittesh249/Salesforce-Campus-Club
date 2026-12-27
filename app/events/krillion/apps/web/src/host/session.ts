import { getServerUrl } from "../lib/api";

const KEY = "krillion_host_token_v1";
const MOCK_TOKEN = "mock-host";
const LOGIN_TIMEOUT_MS = 10_000;
const listeners = new Set<() => void>();

export const isMockMode = process.env.NEXT_PUBLIC_GAME_MOCK === "1";
export const serverUrl = getServerUrl();

export function subscribeToSession(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getToken(): string | null {
  try {
    const token = window.sessionStorage.getItem(KEY);
    // A practice token must never open the live panel, or the other way round.
    return token && (token === MOCK_TOKEN) === isMockMode ? token : null;
  } catch {
    return null;
  }
}

function setToken(token: string | null) {
  try {
    if (token) window.sessionStorage.setItem(KEY, token);
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage can be blocked. The host then has to log in again.
  }
  listeners.forEach((listener) => listener());
}

export const logOut = () => setToken(null);

/** Returns what went wrong, or null after a login. */
export async function logIn(secret: string): Promise<string | null> {
  if (isMockMode) {
    setToken(MOCK_TOKEN);
    return null;
  }
  try {
    const response = await fetch(`${serverUrl}/api/host/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret }),
      signal: AbortSignal.timeout(LOGIN_TIMEOUT_MS),
    });
    if (response.status === 401) return "That secret is not correct";
    if (response.status === 429) return "Too many attempts. Wait a minute, then try again";
    const { token } = (await response.json()) as { token?: unknown };
    if (!response.ok || typeof token !== "string") return "The game server could not log you in. Try again";
    setToken(token);
    return null;
  } catch {
    return "The game server did not answer. Check that it is running, then try again";
  }
}
