"use client";

import { useState } from "react";
import { Anchor, ArrowDown, KeyRound, Play, User } from "lucide-react";
import {
  GAME_LIMITS,
  type ConnectionStatus,
} from "../lib/contracts";
import {
  getServerUrl,
  isMockModeEnabled,
  validateJoinInput,
} from "../lib/api";
import { ConnectionBanner } from "./components/ConnectionBanner";
import OceanStage from "./components/OceanStage";
import { GameFooter, GameHeader } from "./components/PixelLogo";
import PixelSubmarine from "./components/PixelSubmarine";
import LobbyScreen from "./LobbyScreen";
import styles from "./JoinScreen.module.css";

interface JoinScreenProps {
  onSubmitJoin?: (name: string, code: string) => Promise<string | null> | string | null | void;
  onStartDemo?: (name: string, code: string) => void;
  submitting?: boolean;
  externalError?: string | null;
  connectionStatus?: ConnectionStatus;
}

export default function JoinScreen({
  onSubmitJoin,
  onStartDemo,
  submitting = false,
  externalError = null,
  connectionStatus,
}: JoinScreenProps) {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [localJoined, setLocalJoined] = useState(false);

  const serverConfigured = Boolean(getServerUrl());
  const mockEnabled = isMockModeEnabled();

  const resolvedStatus: ConnectionStatus =
    connectionStatus ??
    (mockEnabled ? "mock" : serverConfigured ? "connecting" : "unconfigured");

  async function handleJoin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    const validated = validateJoinInput(name, code);
    if (!validated.ok) {
      setError(validated.error);
      return;
    }

    if (onSubmitJoin) {
      const result = await onSubmitJoin(validated.name, validated.code);
      if (typeof result === "string" && result) {
        setError(result);
      }
      return;
    }

    // Standalone fallback if JoinScreen is rendered directly without KrillionGame.
    setLocalJoined(true);
  }

  function handleDemoClick() {
    setError("");
    const safeName =
      name.trim().length >= GAME_LIMITS.JOIN_NAME_MIN &&
      name.trim().length <= GAME_LIMITS.JOIN_NAME_MAX
        ? name.trim()
        : "Explorer";
    const safeCode = code.trim() ? code.trim().toUpperCase() : "KRILLION26";
    if (onStartDemo) {
      onStartDemo(safeName, safeCode);
    }
  }

  if (localJoined && !onSubmitJoin) {
    return (
      <LobbyScreen
        playerName={name.trim()}
        gameCode={code.trim().toUpperCase()}
        connectionStatus={resolvedStatus}
      />
    );
  }

  const shownError = externalError || error;

  return (
    <OceanStage depth={0} mood="surface">
      <GameHeader
        connectionStatus={resolvedStatus}
        badgeText={mockEnabled ? "DEMO MODE" : serverConfigured ? "PORTAL OPEN" : "UI PREVIEW"}
      />

      {resolvedStatus === "unconfigured" && (
        <ConnectionBanner status="unconfigured" />
      )}
      {resolvedStatus === "mock" && <ConnectionBanner status="mock" />}

      <main className={styles.main}>
        <section className={styles.hero}>
          <div className={styles.eyebrow}>
            <Anchor size={14} />
            <span>DEEP-SEA MULTIPLAYER EXPEDITION</span>
          </div>

          <h1 className={styles.title}>
            <span className={styles.titleMain}>KRILLION</span>
            <span className={styles.titleSub}>HOW DEEP CAN YOU GO?</span>
          </h1>

          <div className={styles.subStage}>
            <PixelSubmarine mode="surface" size="lg" />
          </div>

          <p className={styles.lore}>
            Board your bathyscaphe. Answer with originality.
            <br />
            The rarer your answer, the deeper you dive.
          </p>
        </section>

        <section className={styles.console} aria-label="Join Expedition Console">
          <div className={styles.consoleBar}>
            <span>DIVE HATCH</span>
            <span className={styles.consoleLights} aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>

          <form onSubmit={handleJoin} className={styles.form} noValidate>
            <label htmlFor="playerName" className={styles.label}>
              <User size={13} />
              <span>DIVER CALLSIGN</span>
              <span className={styles.counter}>
                {name.trim().length}/{GAME_LIMITS.JOIN_NAME_MAX}
              </span>
            </label>
            <input
              id="playerName"
              type="text"
              className={styles.input}
              placeholder="e.g. CoralFox"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError("");
              }}
              minLength={GAME_LIMITS.JOIN_NAME_MIN}
              maxLength={GAME_LIMITS.JOIN_NAME_MAX}
              autoComplete="nickname"
              disabled={submitting}
              required
            />

            <label htmlFor="gameCode" className={styles.label}>
              <KeyRound size={13} />
              <span>EXPEDITION CODE</span>
            </label>
            <input
              id="gameCode"
              type="text"
              className={`${styles.input} ${styles.codeInput}`}
              placeholder="Enter game code"
              value={code}
              onChange={(e) => {
                setCode(e.target.value.toUpperCase());
                if (error) setError("");
              }}
              autoCapitalize="characters"
              autoComplete="off"
              disabled={submitting}
              required
            />

            <button
              type="submit"
              className={styles.diveButton}
              disabled={submitting}
            >
              <span>{submitting ? "DOCKING..." : "BEGIN YOUR DIVE"}</span>
              <ArrowDown size={18} />
            </button>

            {onStartDemo && !serverConfigured && (
              <button
                type="button"
                className={styles.demoButton}
                onClick={handleDemoClick}
                disabled={submitting}
              >
                <Play size={14} />
                <span>TRY OFFLINE DEMO DIVE</span>
              </button>
            )}

            <p
              className={styles.message}
              role={shownError ? "alert" : "status"}
              aria-live="polite"
            >
              {shownError}
            </p>
          </form>

          <div className={styles.consoleFoot}>
            <span>DEPTH: 0M</span>
            <span>HULL: READY</span>
          </div>
        </section>
      </main>

      <GameFooter />
    </OceanStage>
  );
}
