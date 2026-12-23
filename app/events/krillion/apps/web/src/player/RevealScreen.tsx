"use client";

import { useEffect, useState } from "react";
import { ArrowDown, BarChart3, CheckCircle2, Sparkles, Target, XCircle } from "lucide-react";
import type {
  ConnectionStatus,
  LeaderboardEntry,
  RarityTier,
} from "../lib/contracts";
import { getOceanDepthZone } from "../lib/gameStore";
import { ConnectionBanner } from "./components/ConnectionBanner";
import DepthGauge from "./components/DepthGauge";
import LeaderboardPanel from "./components/LeaderboardPanel";
import OceanStage from "./components/OceanStage";
import { GameFooter, GameHeader } from "./components/PixelLogo";
import PixelSubmarine, { type SubmarineMode } from "./components/PixelSubmarine";
import styles from "./RevealScreen.module.css";

interface DistributionItem {
  label: string;
  count: number;
}

interface RevealScreenProps {
  /** Server-provided validity flag. */
  isValid: boolean;
  /** Server-provided matched count for the same canonical answer. */
  matchedCount: number;
  /** Server-provided total valid answers. */
  validTotal: number;
  /** Server-provided points earned this round. */
  pointsEarned: number;
  /** Server-provided updated total score. */
  totalScore: number;
  /** Server-provided distribution (top 10 canonical answers). */
  distribution: DistributionItem[];
  /** Optional server-provided player answer & canonical match. */
  yourAnswer?: string | null;
  yourCanonical?: string | null;
  /** Optional server-provided rarity tier (never calculated client-side!). */
  rarityTier?: RarityTier;
  /** Optional server-provided previous depth & new depth in meters. */
  previousDepth?: number;
  depth?: number;
  depthDelta?: number;
  /** Optional server-provided leaderboard data. */
  leaderboard?: LeaderboardEntry[];
  myLeaderboardEntry?: LeaderboardEntry | null;
  previousRanks?: Record<string, number>;
  currentPlayerId?: string;
  connectionStatus?: ConnectionStatus;
}

const RARITY_PRESENTATION: Record<
  RarityTier,
  { badge: string; headline: string; caption: string; subMode: SubmarineMode }
> = {
  legendary: {
    badge: "ABYSSAL DISCOVERY",
    headline: "Legendary Dive!",
    caption: "Almost nobody found this — massive descent granted!",
    subMode: "legendary",
  },
  epic: {
    badge: "EPIC SIGNAL",
    headline: "Incredible Pick!",
    caption: "Deep-trench rarity — plunging far below the reef!",
    subMode: "epic",
  },
  rare: {
    badge: "RARE FIND",
    headline: "Deep Descent!",
    caption: "A scarce answer — your submarine dives deeper!",
    subMode: "rare",
  },
  uncommon: {
    badge: "UNCOMMON",
    headline: "Clean Dive!",
    caption: "Nice originality — steady descent unlocked.",
    subMode: "uncommon",
  },
  common: {
    badge: "COMMON",
    headline: "Safe Passage",
    caption: "Valid answer, shared by many — modest descent.",
    subMode: "common",
  },
  invalid: {
    badge: "INVALID SIGNAL",
    headline: "No Descent",
    caption: "Answer was not accepted — holding current depth.",
    subMode: "invalid",
  },
  none: {
    badge: "NO TRANSMISSION",
    headline: "Held Position",
    caption: "No answer received — submarine stays put.",
    subMode: "none",
  },
};

export default function RevealScreen({
  isValid,
  matchedCount,
  validTotal,
  pointsEarned,
  totalScore,
  distribution,
  yourAnswer,
  yourCanonical,
  rarityTier,
  previousDepth = 0,
  depth = 0,
  depthDelta,
  leaderboard,
  myLeaderboardEntry = null,
  previousRanks,
  currentPlayerId,
  connectionStatus = "connected",
}: RevealScreenProps) {
  const effectiveTier: RarityTier | null = rarityTier ?? (!isValid ? "invalid" : null);
  const meta = effectiveTier
    ? RARITY_PRESENTATION[effectiveTier]
    : {
        badge: isValid ? "VALID SIGNAL" : "INVALID SIGNAL",
        headline: isValid ? "Answer Verified!" : "No Descent",
        caption: isValid
          ? "Official depth and score updated by server."
          : "Answer was not accepted — holding current depth.",
        subMode: (isValid ? "common" : "invalid") as SubmarineMode,
      };

  const serverDelta =
    typeof depthDelta === "number" ? depthDelta : Math.max(0, depth - previousDepth);

  // Trigger smooth descent animation from previousDepth -> depth right after mount / prop change
  const [animDepth, setAnimDepth] = useState(previousDepth);
  const [descended, setDescended] = useState(false);
  const [shownPoints, setShownPoints] = useState(0);

  useEffect(() => {
    setDescended(false);
    setAnimDepth(previousDepth);
    setShownPoints(0);

    const startTimer = window.setTimeout(() => {
      setDescended(true);
      setAnimDepth(depth);
    }, 180);

    const duration = 850;
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setShownPoints(Math.round(pointsEarned * eased));
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.clearTimeout(startTimer);
      window.cancelAnimationFrame(rafId);
    };
  }, [previousDepth, depth, pointsEarned, rarityTier]);

  const highestCount = Math.max(...distribution.map((item) => item.count), 1);
  const zone = getOceanDepthZone(animDepth);

  // Purely visual vertical travel inside the animation shaft based on server-provided delta
  const startShaftPct = 14;
  const descentRatio = Math.min(1, serverDelta / 520);
  const endShaftPct = Math.round(startShaftPct + descentRatio * 56);
  const currentShaftPct = descended ? endShaftPct : startShaftPct;

  return (
    <OceanStage depth={animDepth} mood="reveal">
      <GameHeader
        connectionStatus={connectionStatus}
        depth={animDepth}
        showDepth
        badgeText="REVEAL"
      />

      <ConnectionBanner status={connectionStatus} />

      <main className={styles.main}>
        {/* Rarity Banner */}
        <div
          className={`${styles.rarityBanner} ${styles[`tier_${effectiveTier ?? (isValid ? "valid" : "invalid")}`]}`}
        >
          <span className={styles.rarityPill}>
            {isValid ? <Sparkles size={13} /> : <XCircle size={13} />}
            {meta.badge}
          </span>
          <h1 className={styles.headline}>{meta.headline}</h1>
          <p className={styles.caption}>{meta.caption}</p>
        </div>

        {/* Core Descent Animation Chamber */}
        <section
          className={`${styles.diveChamber} ${styles[`chamber_${effectiveTier ?? (isValid ? "valid" : "invalid")}`]}`}
          aria-label={`Submarine descent from ${previousDepth}m to ${depth}m`}
        >
          <div className={styles.chamberAxis} aria-hidden="true">
            <span>{previousDepth}m</span>
            <span className={styles.axisLine} />
            <span>{depth}m</span>
          </div>

          <div
            className={styles.subElevator}
            style={{ top: `${currentShaftPct}%` }}
          >
            <PixelSubmarine
              mode={descended ? meta.subMode : "idle"}
              size="md"
              showBeam
              showTrail
            />
          </div>

          <div className={styles.chamberReadout}>
            <div className={styles.readoutItem}>
              <span>POINTS</span>
              <strong>+{shownPoints}</strong>
            </div>
            <div className={styles.readoutItem}>
              <span>DESCENT</span>
              <strong className={serverDelta > 0 ? styles.deltaUp : styles.deltaZero}>
                {serverDelta > 0 ? (
                  <>
                    <ArrowDown size={16} /> {serverDelta}m
                  </>
                ) : (
                  "0m"
                )}
              </strong>
            </div>
            <div className={styles.readoutItem}>
              <span>ZONE</span>
              <strong style={{ color: zone.accent }}>{zone.label.replace(" ZONE", "")}</strong>
            </div>
          </div>
        </section>

        {/* Server Depth Gauge */}
        <DepthGauge depth={animDepth} delta={serverDelta} />

        {/* Answer & Stats Deck */}
        <section className={styles.statsDeck}>
          <div className={styles.statTile}>
            <span className={styles.statLabel}>
              {isValid ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
              VERDICT
            </span>
            <strong className={isValid ? styles.validText : styles.invalidText}>
              {isValid ? "VALID" : effectiveTier === "none" ? "NO ANSWER" : "INVALID"}
            </strong>
            {(yourCanonical || yourAnswer) && (
              <span className={styles.answerEcho}>
                {yourCanonical ?? yourAnswer}
              </span>
            )}
          </div>

          <div className={styles.statTile}>
            <span className={styles.statLabel}>
              <Target size={13} />
              MATCHED
            </span>
            <strong>
              {matchedCount} / {validTotal}
            </strong>
            <span className={styles.answerEcho}>same answer</span>
          </div>

          <div className={styles.statTile}>
            <span className={styles.statLabel}>
              <Sparkles size={13} />
              TOTAL SCORE
            </span>
            <strong className={styles.scoreText}>{totalScore}</strong>
            <span className={styles.answerEcho}>pts</span>
          </div>
        </section>

        {/* Distribution Chart + Optional Leaderboard */}
        <div className={leaderboard ? styles.splitGrid : styles.singleGrid}>
          <section className={styles.distPanel} aria-label="Answer Distribution">
            <div className={styles.distHeader}>
              <div className={styles.distTitle}>
                <BarChart3 size={15} />
                <h2>SONAR DISTRIBUTION</h2>
              </div>
              <span>{validTotal} VALID</span>
            </div>

            {distribution.length === 0 ? (
              <p className={styles.emptyDist}>No distribution data for this round.</p>
            ) : (
              <div className={styles.bars}>
                {distribution.map((item) => {
                  const isMine =
                    Boolean(yourCanonical) &&
                    item.label.toLowerCase() === yourCanonical?.toLowerCase();
                  return (
                    <div
                      key={item.label}
                      className={`${styles.barRow} ${isMine ? styles.barRowMine : ""}`}
                    >
                      <div className={styles.barMeta}>
                        <span>
                          {item.label}
                          {isMine ? " ★" : ""}
                        </span>
                        <strong>{item.count}</strong>
                      </div>
                      <div className={styles.barTrack}>
                        <div
                          className={`${styles.barFill} ${isMine ? styles.barFillMine : ""}`}
                          style={{
                            width: descended
                              ? `${Math.max(4, (item.count / highestCount) * 100)}%`
                              : "0%",
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {leaderboard && (
            <LeaderboardPanel
              top={leaderboard}
              me={myLeaderboardEntry}
              currentPlayerId={currentPlayerId}
              previousRanks={previousRanks}
            />
          )}
        </div>
      </main>

      <GameFooter rightText="WAITING FOR NEXT DIVE ORDER" />
    </OceanStage>
  );
}
