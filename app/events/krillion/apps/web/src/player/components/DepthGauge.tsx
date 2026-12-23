"use client";

import { getOceanDepthZone } from "../../lib/gameStore";
import styles from "./DepthGauge.module.css";

interface DepthGaugeProps {
  depth: number;
  delta?: number;
  compact?: boolean;
}

const MAX_DISPLAY_DEPTH = 1600;

export default function DepthGauge({
  depth,
  delta,
  compact = false,
}: DepthGaugeProps) {
  const zone = getOceanDepthZone(depth);
  const progressPct = Math.min(100, Math.max(4, (depth / MAX_DISPLAY_DEPTH) * 100));

  return (
    <div className={`${styles.gauge} ${compact ? styles.compact : ""}`}>
      <div className={styles.topRow}>
        <div className={styles.labelBlock}>
          <span className={styles.kicker}>SONAR DEPTH</span>
          <div className={styles.valueRow}>
            <strong className={styles.value}>{depth} m</strong>
            {typeof delta === "number" && delta > 0 && (
              <span className={styles.delta}>▼ +{delta}m</span>
            )}
            {typeof delta === "number" && delta === 0 && (
              <span className={styles.deltaFlat}>— 0m</span>
            )}
          </div>
        </div>
        <span className={styles.zoneBadge} style={{ borderColor: zone.accent, color: zone.accent }}>
          {zone.label}
        </span>
      </div>

      <div
        className={styles.track}
        role="progressbar"
        aria-valuenow={depth}
        aria-valuemin={0}
        aria-valuemax={MAX_DISPLAY_DEPTH}
        aria-label={`Ocean depth ${depth} meters`}
      >
        <div
          className={styles.fill}
          style={{
            width: `${progressPct}%`,
            background: `linear-gradient(90deg, #3de8f5, ${zone.accent}, ${zone.coralGlow})`,
          }}
        />
        <span className={styles.tick} style={{ left: "12.5%" }} />
        <span className={styles.tick} style={{ left: "31.25%" }} />
        <span className={styles.tick} style={{ left: "56.25%" }} />
        <span className={styles.tick} style={{ left: "87.5%" }} />
      </div>
    </div>
  );
}
