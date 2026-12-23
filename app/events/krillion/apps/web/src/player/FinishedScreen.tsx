"use client";

import { Award, Compass, RotateCcw, Trophy } from "lucide-react";
import type { ConnectionStatus, LeaderboardEntry } from "../lib/contracts";
import { getOceanDepthZone } from "../lib/gameStore";
import { ConnectionBanner } from "./components/ConnectionBanner";
import DepthGauge from "./components/DepthGauge";
import LeaderboardPanel from "./components/LeaderboardPanel";
import OceanStage from "./components/OceanStage";
import { GameFooter, GameHeader } from "./components/PixelLogo";
import PixelSubmarine from "./components/PixelSubmarine";
import styles from "./FinishedScreen.module.css";

interface FinishedScreenProps {
  playerName: string;
  finalScore: number;
  finalDepth: number;
  leaderboard: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  currentPlayerId?: string;
  connectionStatus?: ConnectionStatus;
  onReturnToSurface?: () => void;
}

export default function FinishedScreen({
  playerName,
  finalScore,
  finalDepth,
  leaderboard,
  me,
  currentPlayerId,
  connectionStatus = "connected",
  onReturnToSurface,
}: FinishedScreenProps) {
  const zone = getOceanDepthZone(finalDepth);

  return (
    <OceanStage depth={finalDepth} mood="finished">
      <GameHeader
        connectionStatus={connectionStatus}
        depth={finalDepth}
        showDepth
        badgeText="EXPEDITION COMPLETE"
      />

      <ConnectionBanner status={connectionStatus} />

      <main className={styles.main}>
        <div className={styles.crest}>
          <Trophy size={16} />
          <span>DIVE LOG FINALIZED</span>
        </div>

        <h1 className={styles.title}>EXPEDITION COMPLETE</h1>
        <p className={styles.subtitle}>
          Well dived, <strong>{playerName}</strong>! Your vessel has reached the final depth reading.
        </p>

        <div className={styles.subBay}>
          <PixelSubmarine mode="finished" size="lg" />
        </div>

        {/* Final Telemetry Deck */}
        <section className={styles.summaryGrid}>
          <div className={styles.summaryTile}>
            <span className={styles.tileLabel}>
              <Award size={13} />
              FINAL RANK
            </span>
            <strong className={styles.rankColor}>
              {me ? `#${me.rank}` : "—"}
            </strong>
          </div>

          <div className={styles.summaryTile}>
            <span className={styles.tileLabel}>
              <Trophy size={13} />
              FINAL SCORE
            </span>
            <strong className={styles.scoreColor}>{finalScore} pts</strong>
          </div>

          <div className={styles.summaryTile}>
            <span className={styles.tileLabel}>
              <Compass size={13} />
              FINAL DEPTH
            </span>
            <strong style={{ color: zone.accent }}>{finalDepth} m</strong>
            <span className={styles.zoneNote}>{zone.label}</span>
          </div>
        </section>

        <DepthGauge depth={finalDepth} />

        <LeaderboardPanel
          top={leaderboard}
          me={me}
          currentPlayerId={currentPlayerId}
          title="FINAL TOP 10 STANDINGS"
        />

        {onReturnToSurface && (
          <button
            type="button"
            className={styles.returnBtn}
            onClick={onReturnToSurface}
          >
            <RotateCcw size={16} />
            <span>RETURN TO SURFACE</span>
          </button>
        )}
      </main>

      <GameFooter rightText="THANKS FOR DIVING WITH KRILLION" />
    </OceanStage>
  );
}
