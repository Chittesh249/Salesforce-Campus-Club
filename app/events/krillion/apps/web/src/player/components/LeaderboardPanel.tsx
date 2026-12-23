"use client";

import { ArrowDown, ArrowUp, Crown, Minus, Trophy } from "lucide-react";
import type { LeaderboardEntry } from "../../lib/contracts";
import styles from "./LeaderboardPanel.module.css";

interface LeaderboardPanelProps {
  top: LeaderboardEntry[];
  me: LeaderboardEntry | null;
  currentPlayerId?: string;
  previousRanks?: Record<string, number>;
  title?: string;
}

function RankDelta({
  playerId,
  rank,
  previousRanks,
}: {
  playerId: string;
  rank: number;
  previousRanks?: Record<string, number>;
}) {
  const prev = previousRanks?.[playerId];
  if (typeof prev !== "number" || prev === rank) {
    return (
      <span className={`${styles.delta} ${styles.deltaFlat}`} aria-hidden="true">
        <Minus size={10} />
      </span>
    );
  }
  const diff = prev - rank;
  if (diff > 0) {
    return (
      <span className={`${styles.delta} ${styles.deltaUp}`} title={`Up ${diff} rank`}>
        <ArrowUp size={10} />
        {diff}
      </span>
    );
  }
  return (
    <span className={`${styles.delta} ${styles.deltaDown}`} title={`Down ${Math.abs(diff)} rank`}>
      <ArrowDown size={10} />
      {Math.abs(diff)}
    </span>
  );
}

export default function LeaderboardPanel({
  top,
  me,
  currentPlayerId,
  previousRanks,
  title = "DEEP-SEA LEADERBOARD",
}: LeaderboardPanelProps) {
  const visibleTop = top.slice(0, 10);
  const meId = currentPlayerId ?? me?.playerId;
  const meInTop = Boolean(me && visibleTop.some((entry) => entry.playerId === me.playerId));

  return (
    <section className={styles.panel} aria-label={title}>
      <div className={styles.header}>
        <div className={styles.titleRow}>
          <Trophy size={15} />
          <h2>{title}</h2>
        </div>
        <span className={styles.badge}>TOP {Math.min(10, Math.max(visibleTop.length, 10))}</span>
      </div>

      {visibleTop.length === 0 ? (
        <p className={styles.empty}>No diver standings reported yet.</p>
      ) : (
        <ol className={styles.list}>
          {visibleTop.map((entry) => {
            const isMe = Boolean(meId && entry.playerId === meId);
            const isTopThree = entry.rank <= 3;

            return (
              <li
                key={entry.playerId}
                className={`${styles.row} ${isMe ? styles.rowMe : ""} ${isTopThree ? styles[`rank_${entry.rank}`] : ""}`}
              >
                <div className={styles.rankCol}>
                  <span className={styles.rankNum}>
                    {entry.rank === 1 ? <Crown size={13} /> : `#${entry.rank}`}
                  </span>
                  <RankDelta
                    playerId={entry.playerId}
                    rank={entry.rank}
                    previousRanks={previousRanks}
                  />
                </div>

                <div className={styles.nameCol}>
                  <strong>{entry.name}</strong>
                  {isMe && <span className={styles.youTag}>YOU</span>}
                </div>

                <div className={styles.statsCol}>
                  {typeof entry.depth === "number" && (
                    <span className={styles.depth}>{entry.depth}m</span>
                  )}
                  <span className={styles.score}>{entry.score} pts</span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {/* Always show player's own rank even when outside top 10 */}
      {me && !meInTop && (
        <div className={styles.pinnedMeWrap}>
          <span className={styles.pinnedLabel}>YOUR POSITION</span>
          <div className={`${styles.row} ${styles.rowMe}`}>
            <div className={styles.rankCol}>
              <span className={styles.rankNum}>#{me.rank}</span>
              <RankDelta
                playerId={me.playerId}
                rank={me.rank}
                previousRanks={previousRanks}
              />
            </div>

            <div className={styles.nameCol}>
              <strong>{me.name}</strong>
              <span className={styles.youTag}>YOU</span>
            </div>

            <div className={styles.statsCol}>
              {typeof me.depth === "number" && (
                <span className={styles.depth}>{me.depth}m</span>
              )}
              <span className={styles.score}>{me.score} pts</span>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
