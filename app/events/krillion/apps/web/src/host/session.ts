import { getServerUrl } from "../lib/api";

const KEY = "krillion_host_token_v1";
const LOGIN_TIMEOUT_MS = 10_000;
const listeners = new Set<() => void>();

export const serverUrl = getServerUrl();

export function subscribeToSession(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getToken(): string | null {
  if (!serverUrl) return null;
  try {
    return window.sessionStorage.getItem(KEY) || null;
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
  if (!serverUrl) return "This page is not connected to a game server";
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
