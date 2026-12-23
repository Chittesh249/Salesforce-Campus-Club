"use client";

import { Lock, Radar } from "lucide-react";
import type { ConnectionStatus } from "../lib/contracts";
import { ConnectionBanner } from "./components/ConnectionBanner";
import OceanStage from "./components/OceanStage";
import { GameFooter, GameHeader } from "./components/PixelLogo";
import PixelSubmarine from "./components/PixelSubmarine";
import styles from "./VerifyingScreen.module.css";

interface VerifyingScreenProps {
  playerName: string;
  submittedAnswer: string | null;
  statusLabel?: string;
  depth?: number;
  connectionStatus?: ConnectionStatus;
}

export default function VerifyingScreen({
  playerName,
  submittedAnswer,
  statusLabel = "SCANNING THE DEPTHS",
  depth = 0,
  connectionStatus = "connected",
}: VerifyingScreenProps) {
  return (
    <OceanStage depth={depth} mood="scanning">
      <GameHeader
        connectionStatus={connectionStatus}
        depth={depth}
        showDepth
        badgeText="SIGNAL LOCKED"
      />

      <ConnectionBanner status={connectionStatus} />

      <main className={styles.main}>
        <div className={styles.lockTag}>
          <Lock size={13} />
          <span>SUBMISSION LOCKED</span>
        </div>

        <h1 className={styles.title}>SONAR VERIFYING</h1>
        <p className={styles.subtitle}>
          Hold steady, <strong>{playerName}</strong>. Server verification is checking your signal.
        </p>

        {/* Animated Sonar Scanner Stage */}
        <div className={styles.sonarStage}>
          <div className={styles.radarGrid} aria-hidden="true">
            <div className={styles.radarCircleOuter} />
            <div className={styles.radarCircleMid} />
            <div className={styles.radarSweep} />
            <div className={styles.blipOne} />
            <div className={styles.blipTwo} />
          </div>
          <div className={styles.subCenter}>
            <PixelSubmarine mode="scanning" size="md" showTrail={false} />
          </div>
        </div>

        {/* Locked Answer Deck */}
        <section className={styles.console} aria-live="polite">
          <div className={styles.consoleHead}>
            <Radar size={14} />
            <span>{statusLabel}</span>
          </div>

          <div className={styles.consoleBody}>
            <span className={styles.answerLabel}>TRANSMITTED ANSWER</span>
            <p className={styles.answerValue}>
              {submittedAnswer && submittedAnswer.trim().length > 0
                ? submittedAnswer
                : "No answer submitted this round"}
            </p>

            <div className={styles.scanBar} aria-hidden="true">
              <div className={styles.scanBarFill} />
            </div>

            <p className={styles.waitNote}>
              Awaiting official rarity & depth telemetry from server...
            </p>
          </div>
        </section>
      </main>

      <GameFooter rightText="DO NOT CLOSE SONAR LINK" />
    </OceanStage>
  );
}
