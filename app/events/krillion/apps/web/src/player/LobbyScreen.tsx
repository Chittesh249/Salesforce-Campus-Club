"use client";

import { Radio, Users } from "lucide-react";
import type { ConnectionStatus } from "../lib/contracts";
import { ConnectionBanner } from "./components/ConnectionBanner";
import OceanStage from "./components/OceanStage";
import { GameFooter, GameHeader } from "./components/PixelLogo";
import PixelSubmarine from "./components/PixelSubmarine";
import styles from "./LobbyScreen.module.css";

interface LobbyScreenProps {
  playerName: string;
  gameCode: string;
  playerCount?: number | null;
  connectionStatus?: ConnectionStatus;
  depth?: number;
}

export default function LobbyScreen({
  playerName,
  gameCode,
  playerCount = null,
  connectionStatus = "connected",
  depth = 0,
}: LobbyScreenProps) {
  return (
    <OceanStage depth={depth} mood="surface">
      <GameHeader
        connectionStatus={connectionStatus}
        depth={depth}
        showDepth
      />

      <ConnectionBanner status={connectionStatus} />

      <main className={styles.main}>
        <div className={styles.surfaceTag}>
          <Radio size={14} />
          <span>ROOM {gameCode}</span>
        </div>

        <h1 className={styles.heading}>HOLDING AT SURFACE</h1>
        <p className={styles.sub}>
          Welcome aboard, <strong>{playerName}</strong>. Your vessel is docked and ready to descend.
        </p>

        <div className={styles.harbor}>
          <PixelSubmarine mode="surface" size="lg" />
          <div className={styles.buoyLine} aria-hidden="true" />
        </div>

        <section className={styles.statusConsole} aria-live="polite">
          <div className={styles.consoleTop}>
            <span>MISSION STATUS</span>
            <span className={styles.pulseBars} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>

          <div className={styles.consoleBody}>
            <h2>Waiting for Host to Launch Dive</h2>
            <p>
              Keep this tab open. When the captain starts the round, your sonar challenge will appear automatically.
            </p>

            <div className={styles.crewRow}>
              <div className={styles.crewStat}>
                <span className={styles.statLabel}>DIVER</span>
                <strong>{playerName}</strong>
              </div>
              <div className={styles.crewStat}>
                <span className={styles.statLabel}>ROOM CODE</span>
                <strong className={styles.codeVal}>{gameCode}</strong>
              </div>
              {typeof playerCount === "number" && (
                <div className={styles.crewStat}>
                  <span className={styles.statLabel}>
                    <Users size={12} /> CREW
                  </span>
                  <strong className={styles.countVal}>{playerCount}</strong>
                </div>
              )}
            </div>
          </div>
        </section>
      </main>

      <GameFooter rightText="AWAITING LAUNCH ORDER" />
    </OceanStage>
  );
}
