"use client";

import type { ConnectionStatus } from "../../lib/contracts";
import styles from "./PixelLogo.module.css";

export function PixelLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={`${styles.logo} ${compact ? styles.compact : ""}`}>
      <svg
        width="30"
        height="30"
        viewBox="0 0 16 16"
        shapeRendering="crispEdges"
        className={styles.crest}
        aria-hidden="true"
      >
        <rect x="3" y="2" width="10" height="12" fill="#0e2a4a" />
        <rect x="2" y="3" width="12" height="10" fill="#1b4372" />
        <rect x="4" y="4" width="8" height="8" fill="#061428" />
        <rect x="6" y="3" width="4" height="2" fill="#3de8f5" />
        <rect x="5" y="6" width="6" height="4" fill="#22d3ee" />
        <rect x="6" y="7" width="2" height="2" fill="#ecfeff" />
        <rect x="7" y="10" width="2" height="2" fill="#c084fc" />
        <rect x="1" y="7" width="2" height="2" fill="#67f7e2" />
        <rect x="13" y="7" width="2" height="2" fill="#67f7e2" />
      </svg>
      <span className={styles.wordmark}>KRILLION</span>
    </div>
  );
}

interface GameHeaderProps {
  connectionStatus?: ConnectionStatus;
  badgeText?: string;
  depth?: number;
  showDepth?: boolean;
}

const STATUS_META: Record<ConnectionStatus, { label: string; tone: string }> = {
  connected: { label: "CONNECTED", tone: "ok" },
  mock: { label: "DEMO PREVIEW", tone: "mock" },
  connecting: { label: "CONNECTING", tone: "warn" },
  reconnecting: { label: "RECONNECTING", tone: "warn" },
  disconnected: { label: "OFFLINE", tone: "err" },
  unconfigured: { label: "UI PREVIEW", tone: "mock" },
  kicked: { label: "DISCONNECTED", tone: "err" },
  unauthorized: { label: "AUTH ERROR", tone: "err" },
};

export function GameHeader({
  connectionStatus = "connected",
  badgeText,
  depth,
  showDepth = false,
}: GameHeaderProps) {
  const status = STATUS_META[connectionStatus];
  const label = badgeText ?? status.label;

  return (
    <header className={styles.header}>
      <PixelLogo compact />
      <div className={styles.rightCluster}>
        {showDepth && typeof depth === "number" && (
          <div className={styles.depthChip} aria-label={`Current depth ${depth} meters`}>
            <span className={styles.depthLabel}>DEPTH</span>
            <strong>{depth}m</strong>
          </div>
        )}
        <div className={`${styles.statusPill} ${styles[`tone_${status.tone}`]}`}>
          <span className={styles.dot} aria-hidden="true" />
          <span>{label}</span>
        </div>
      </div>
    </header>
  );
}

export function GameFooter({ rightText = "SALESFORCE CAMPUS CLUB" }: { rightText?: string }) {
  return (
    <footer className={styles.footer}>
      <span>KRILLION EXPEDITION</span>
      <span>{rightText}</span>
    </footer>
  );
}
