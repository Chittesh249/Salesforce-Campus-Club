"use client";

import type { ReactNode } from "react";
import { getOceanDepthZone } from "../../lib/gameStore";
import styles from "./OceanStage.module.css";

export type OceanMood = "surface" | "calm" | "active" | "scanning" | "reveal" | "finished";

interface OceanStageProps {
  depth?: number;
  mood?: OceanMood;
  children: ReactNode;
  className?: string;
}

const BUBBLE_SEEDS = [
  { left: 6, size: 6, delay: 0, dur: 11 },
  { left: 14, size: 4, delay: -3.2, dur: 9 },
  { left: 22, size: 8, delay: -6.1, dur: 14 },
  { left: 31, size: 4, delay: -1.7, dur: 10 },
  { left: 40, size: 6, delay: -8.4, dur: 13 },
  { left: 48, size: 4, delay: -4.9, dur: 9.5 },
  { left: 57, size: 10, delay: -2.5, dur: 15 },
  { left: 66, size: 4, delay: -7.2, dur: 10.5 },
  { left: 74, size: 6, delay: -5.1, dur: 12 },
  { left: 82, size: 8, delay: -9.3, dur: 13.5 },
  { left: 89, size: 4, delay: -0.8, dur: 8.5 },
  { left: 95, size: 6, delay: -4.2, dur: 11.5 },
  { left: 18, size: 4, delay: -10.5, dur: 12.5 },
  { left: 62, size: 6, delay: -6.8, dur: 10 },
  { left: 78, size: 4, delay: -11.4, dur: 14 },
];

const PARTICLE_SEEDS = [
  { left: 9, top: 18, color: "cyan", delay: 0 },
  { left: 21, top: 42, color: "purple", delay: -2.1 },
  { left: 34, top: 27, color: "teal", delay: -4.5 },
  { left: 47, top: 61, color: "cyan", delay: -1.2 },
  { left: 58, top: 22, color: "pink", delay: -3.8 },
  { left: 69, top: 53, color: "teal", delay: -5.4 },
  { left: 81, top: 34, color: "purple", delay: -2.8 },
  { left: 92, top: 66, color: "cyan", delay: -0.6 },
  { left: 15, top: 72, color: "teal", delay: -4.1 },
  { left: 28, top: 82, color: "cyan", delay: -1.9 },
  { left: 73, top: 78, color: "purple", delay: -3.3 },
  { left: 86, top: 15, color: "pink", delay: -5.0 },
];

function PixelFishSvg({
  body,
  fin,
  glow,
}: {
  body: string;
  fin: string;
  glow: string;
}) {
  return (
    <svg
      width="32"
      height="16"
      viewBox="0 0 16 8"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="0" y="1" width="2" height="2" fill={fin} />
      <rect x="1" y="3" width="2" height="2" fill={fin} />
      <rect x="0" y="5" width="2" height="2" fill={fin} />
      <rect x="3" y="2" width="9" height="4" fill={body} />
      <rect x="5" y="1" width="6" height="6" fill={body} />
      <rect x="12" y="3" width="2" height="2" fill={body} />
      <rect x="6" y="5" width="5" height="1" fill={glow} opacity="0.7" />
      <rect x="7" y="0" width="3" height="1" fill={fin} />
      <rect x="11" y="2" width="1" height="1" fill="#e6fbff" />
      <rect x="12" y="2" width="1" height="1" fill="#051326" />
      <rect x="5" y="3" width="4" height="1" fill={glow} />
    </svg>
  );
}

function PixelJellyfishSvg({ color }: { color: string }) {
  return (
    <svg
      width="28"
      height="40"
      viewBox="0 0 14 20"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      <rect x="4" y="1" width="6" height="2" fill={color} opacity="0.9" />
      <rect x="2" y="3" width="10" height="4" fill={color} opacity="0.75" />
      <rect x="1" y="7" width="12" height="2" fill={color} opacity="0.9" />
      <rect x="4" y="3" width="4" height="2" fill="#ffffff" opacity="0.55" />
      <rect x="2" y="9" width="1" height="7" fill={color} opacity="0.65" />
      <rect x="5" y="9" width="1" height="9" fill={color} opacity="0.8" />
      <rect x="8" y="9" width="1" height="8" fill={color} opacity="0.65" />
      <rect x="11" y="9" width="1" height="6" fill={color} opacity="0.75" />
    </svg>
  );
}

export default function OceanStage({
  depth = 0,
  mood = "active",
  children,
  className,
}: OceanStageProps) {
  const zone = getOceanDepthZone(depth);
  const clampedDepthRatio = Math.min(1, Math.max(0, depth / 1600));

  return (
    <div
      className={`${styles.stage} ${styles[`zone_${zone.id}`]} ${styles[`mood_${mood}`]} ${className ?? ""}`}
      data-depth-zone={zone.id}
      style={
        {
          "--depth-ratio": clampedDepthRatio.toFixed(3),
          "--zone-accent": zone.accent,
          "--coral-glow": zone.coralGlow,
        } as React.CSSProperties
      }
    >
      <div className={styles.oceanBackdrop} aria-hidden="true" />

      <div className={styles.surfaceLayer} aria-hidden="true">
        <div className={styles.waveBand} />
        <div className={styles.lightRay} style={{ left: "12%", width: "90px" }} />
        <div className={styles.lightRay} style={{ left: "35%", width: "130px" }} />
        <div className={styles.lightRay} style={{ left: "63%", width: "110px" }} />
        <div className={styles.lightRay} style={{ left: "82%", width: "80px" }} />
      </div>

      <svg
        className={styles.farRocks}
        viewBox="0 0 320 120"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <path
          d="M0 120V30h16V20h20v12h18v18h20v14h24v18h28V66h20V54h18v14h26v16h24V60h22V42h24V28h22V14h22V24h24v96z"
          fill="currentColor"
        />
      </svg>

      <svg
        className={`${styles.caveWall} ${styles.caveLeft}`}
        viewBox="0 0 48 160"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <path
          d="M0 0h38v10h-8v14h-6v16h-6v18h8v14h-10v20h14v16h-6v18h12v14h12v20H0z"
          fill="currentColor"
        />
      </svg>
      <svg
        className={`${styles.caveWall} ${styles.caveRight}`}
        viewBox="0 0 48 160"
        preserveAspectRatio="none"
        shapeRendering="crispEdges"
        aria-hidden="true"
      >
        <path
          d="M48 0H12v12h10v16h8v18h-6v16h10v22H20v16h8v18H16v14H6v28h42z"
          fill="currentColor"
        />
      </svg>

      <div className={styles.particles} aria-hidden="true">
        {PARTICLE_SEEDS.map((p, idx) => (
          <span
            key={idx}
            className={`${styles.particle} ${styles[`p_${p.color}`]}`}
            style={{
              left: `${p.left}%`,
              top: `${p.top}%`,
              animationDelay: `${p.delay}s`,
            }}
          />
        ))}
      </div>

      <div className={styles.wildlife} aria-hidden="true">
        <div className={`${styles.fish} ${styles.fishOne}`}>
          <PixelFishSvg body="#1d6f8a" fin="#36dcff" glow="#67f7e2" />
        </div>
        <div className={`${styles.fish} ${styles.fishTwo}`}>
          <PixelFishSvg body="#43308a" fin="#a855f7" glow="#38bdf8" />
        </div>
        <div className={`${styles.fish} ${styles.fishThree}`}>
          <PixelFishSvg body="#0f766e" fin="#2dd4bf" glow="#a7f3d0" />
        </div>
        <div className={`${styles.fish} ${styles.fishFour}`}>
          <PixelFishSvg body="#312e81" fin="#818cf8" glow="#f0abfc" />
        </div>

        <div className={`${styles.jelly} ${styles.jellyLeft}`}>
          <PixelJellyfishSvg color="#c084fc" />
        </div>
        <div className={`${styles.jelly} ${styles.jellyRight}`}>
          <PixelJellyfishSvg color="#22d3ee" />
        </div>
      </div>

      <div className={styles.bubbles} aria-hidden="true">
        {BUBBLE_SEEDS.map((b, idx) => (
          <span
            key={idx}
            className={styles.bubble}
            style={{
              left: `${b.left}%`,
              width: `${b.size}px`,
              height: `${b.size}px`,
              animationDelay: `${b.delay}s`,
              animationDuration: `${b.dur}s`,
            }}
          />
        ))}
      </div>

      <div className={styles.seabed} aria-hidden="true">
        <svg
          className={styles.seabedRocks}
          viewBox="0 0 320 56"
          preserveAspectRatio="none"
          shapeRendering="crispEdges"
        >
          <path
            d="M0 56V26h14v-6h18v8h16v10h22v-6h16v-8h18v6h20v12h26v-6h18v-8h14v-4h16v10h24v8h20v-10h18v-8h20v6h16v-8h22v36z"
            fill="#040914"
          />
          <path
            d="M14 20h18v2H14zm72 4h18v2H86zm82-2h14v2h-14zm96 0h18v2h-18z"
            fill="#143252"
          />
        </svg>

        <svg
          className={`${styles.coralCluster} ${styles.coralLeft}`}
          viewBox="0 0 96 64"
          shapeRendering="crispEdges"
        >
          <g className={styles.kelpSway}>
            <rect x="6" y="16" width="4" height="48" fill="#0d5e63" />
            <rect x="10" y="24" width="4" height="6" fill="#14b8a6" />
            <rect x="2" y="34" width="4" height="8" fill="#14b8a6" />
            <rect x="10" y="44" width="4" height="6" fill="#0f766e" />
            <rect x="6" y="12" width="4" height="4" fill="#2dd4bf" />
          </g>
          <rect x="22" y="40" width="6" height="24" fill="#0891b2" />
          <rect x="16" y="32" width="6" height="12" fill="#22d3ee" />
          <rect x="28" y="28" width="6" height="18" fill="#06b6d4" />
          <rect x="34" y="22" width="4" height="10" fill="#67f7e2" />
          <rect x="14" y="26" width="4" height="6" fill="#67f7e2" />
          <rect x="46" y="42" width="6" height="22" fill="#6b21a8" />
          <rect x="46" y="38" width="6" height="4" fill="#e879f9" />
          <rect x="54" y="32" width="6" height="32" fill="#7e22ce" />
          <rect x="54" y="28" width="6" height="4" fill="#d946ef" />
          <rect x="62" y="46" width="6" height="18" fill="#581c87" />
          <rect x="62" y="42" width="6" height="4" fill="#c084fc" />
          <rect x="74" y="52" width="16" height="12" fill="#115e59" />
          <rect x="74" y="48" width="2" height="4" fill="#5eead4" />
          <rect x="78" y="46" width="2" height="6" fill="#67f7e2" />
          <rect x="82" y="48" width="2" height="4" fill="#5eead4" />
          <rect x="86" y="46" width="2" height="6" fill="#22d3ee" />
        </svg>

        <svg
          className={`${styles.coralCluster} ${styles.coralRight}`}
          viewBox="0 0 96 64"
          shapeRendering="crispEdges"
        >
          <rect x="6" y="50" width="20" height="14" fill="#0f766e" />
          <rect x="10" y="44" width="12" height="6" fill="#14b8a6" />
          <rect x="12" y="46" width="2" height="2" fill="#99f6e4" />
          <rect x="18" y="52" width="2" height="2" fill="#67f7e2" />
          <rect x="10" y="56" width="2" height="2" fill="#67f7e2" />
          <rect x="34" y="34" width="6" height="30" fill="#7c3aed" />
          <rect x="28" y="24" width="6" height="18" fill="#a855f7" />
          <rect x="40" y="20" width="6" height="20" fill="#9333ea" />
          <rect x="46" y="28" width="6" height="14" fill="#c084fc" />
          <rect x="28" y="20" width="4" height="4" fill="#f0abfc" />
          <rect x="42" y="16" width="4" height="4" fill="#f0abfc" />
          <rect x="58" y="38" width="6" height="26" fill="#0284c7" />
          <rect x="54" y="30" width="4" height="12" fill="#38bdf8" />
          <rect x="64" y="26" width="6" height="16" fill="#22d3ee" />
          <rect x="66" y="20" width="4" height="6" fill="#a5f3fc" />
          <g className={styles.kelpSwaySlow}>
            <rect x="80" y="10" width="4" height="54" fill="#0e7490" />
            <rect x="84" y="18" width="4" height="8" fill="#22d3ee" />
            <rect x="76" y="28" width="4" height="8" fill="#14b8a6" />
            <rect x="84" y="40" width="4" height="6" fill="#06b6d4" />
            <rect x="80" y="6" width="4" height="4" fill="#67f7e2" />
          </g>
        </svg>
      </div>

      <div className={styles.scanlines} aria-hidden="true" />
      <div className={styles.content}>{children}</div>
    </div>
  );
}
