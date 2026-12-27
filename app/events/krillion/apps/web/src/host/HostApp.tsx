"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import ControlPanel from "./ControlPanel";
import LoginScreen from "./LoginScreen";
import { createHostClient, type HostClient } from "./hostClient";
import { createLiveHostSocket } from "./liveHostSocket";
import { createMockHostSocket, type MockHostSocket } from "./mockHostSocket";
import { getToken, isMockMode, logOut, serverUrl, subscribeToSession } from "./session";
import styles from "./host.module.css";

export default function HostApp() {
  // undefined while the server-rendered page has not read the browser's session yet.
  const token = useSyncExternalStore<string | null | undefined>(subscribeToSession, getToken, () => undefined);
  const [expired, setExpired] = useState(false);

  if (token === undefined) return <main className={styles.page} />;
  if (token === null) return <LoginScreen expired={expired} onLogin={() => setExpired(false)} />;
  return (
    <HostSession
      key={token}
      token={token}
      onEnd={(reason) => {
        setExpired(reason === "expired");
        logOut();
      }}
    />
  );
}

function HostSession({ token, onEnd }: { token: string; onEnd: (reason: "expired" | "logout") => void }) {
  const [session, setSession] = useState<{ client: HostClient; practice?: MockHostSocket } | null>(null);

  useEffect(() => {
    const practice = isMockMode ? createMockHostSocket() : undefined;
    const client = createHostClient(practice ?? createLiveHostSocket(serverUrl ?? "", token));
    const start = setTimeout(() => setSession({ client, practice }), 0);
    return () => {
      clearTimeout(start);
      client.close();
    };
  }, [token]);

  if (!session) return <main className={styles.page} />;
  return <ControlPanel client={session.client} practice={session.practice} onEnd={onEnd} />;
}
