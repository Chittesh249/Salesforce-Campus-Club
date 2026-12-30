"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import ControlPanel from "./ControlPanel";
import LoginScreen from "./LoginScreen";
import { createHostClient, type HostClient } from "./hostClient";
import { createLiveHostSocket } from "./liveHostSocket";
import { getToken, logOut, serverUrl, subscribeToSession } from "./session";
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
  const [client, setClient] = useState<HostClient | null>(null);

  useEffect(() => {
    if (!serverUrl) return;
    const nextClient = createHostClient(createLiveHostSocket(serverUrl, token));
    const start = setTimeout(() => setClient(nextClient), 0);
    return () => {
      clearTimeout(start);
      nextClient.close();
    };
  }, [token]);

  if (!client) return <main className={styles.page} />;
  return <ControlPanel client={client} onEnd={onEnd} />;
}
