"use client";

import { AlertTriangle, Radio, ShieldAlert, WifiOff } from "lucide-react";
import type { ConnectionStatus } from "../../lib/contracts";
import OceanStage from "./OceanStage";
import { GameFooter, GameHeader } from "./PixelLogo";
import styles from "./ConnectionBanner.module.css";

interface ConnectionBannerProps {
  status: ConnectionStatus;
}

export function ConnectionBanner({ status }: ConnectionBannerProps) {
  if (status === "connected") return null;

  if (status === "reconnecting") {
    return (
      <div className={`${styles.banner} ${styles.warn}`} role="status" aria-live="polite">
        <Radio size={15} />
        <span>SIGNAL LOST — RECONNECTING TO SURFACE RELAY...</span>
      </div>
    );
  }

  if (status === "disconnected") {
    return (
      <div className={`${styles.banner} ${styles.err}`} role="alert">
        <WifiOff size={15} />
        <span>DISCONNECTED FROM GAME SERVER. WAITING FOR SIGNAL...</span>
      </div>
    );
  }

  if (status === "connecting") {
    return (
      <div className={`${styles.banner} ${styles.info}`} role="status">
        <Radio size={15} />
        <span>ESTABLISHING SONAR LINK...</span>
      </div>
    );
  }

  if (status === "mock") {
    return (
      <div className={`${styles.banner} ${styles.mock}`} role="status">
        <AlertTriangle size={14} />
        <span>OFFLINE DEMO PREVIEW — SIMULATED SERVER FIXTURES</span>
      </div>
    );
  }

  if (status === "unconfigured") {
    return (
      <div className={`${styles.banner} ${styles.mock}`} role="status">
        <AlertTriangle size={14} />
        <span>BACKEND NOT CONNECTED — SET NEXT_PUBLIC_SERVER_URL FOR LIVE PLAY</span>
      </div>
    );
  }

  return null;
}

interface KickedScreenProps {
  reason: "kicked" | "unauthorized";
  onReturnToSurface?: () => void;
}

export function KickedScreen({ reason, onReturnToSurface }: KickedScreenProps) {
  const isKicked = reason === "kicked";

  return (
    <OceanStage depth={120} mood="calm">
      <GameHeader connectionStatus={reason} badgeText="SIGNAL TERMINATED" />
      <main className={styles.kickedMain}>
        <section className={styles.kickedPanel}>
          <div className={styles.kickedIcon}>
            <ShieldAlert size={36} />
          </div>
          <span className={styles.kickedTag}>
            {isKicked ? "DUPLICATE SESSION DETECTED" : "ACCESS DENIED"}
          </span>
          <h1>{isKicked ? "Submarine Hijacked!" : "Sonar Clearance Lost"}</h1>
          <p>
            {isKicked
              ? "You joined this expedition from another device or tab. Only one active submarine link is allowed per diver."
              : "Your session token is no longer valid. Return to the surface and rejoin with the expedition code."}
          </p>
          {onReturnToSurface && (
            <button
              type="button"
              className={styles.surfaceButton}
              onClick={onReturnToSurface}
            >
              RETURN TO SURFACE
            </button>
          )}
        </section>
      </main>
      <GameFooter />
    </OceanStage>
  );
}
