"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import {
  EV,
  type PlayerSession,
  type RarityTier,
} from "../lib/contracts";
import {
  clearPlayerSession,
  getServerUrl,
  isMockModeEnabled,
  joinGame,
  loadPlayerSession,
  savePlayerSession,
} from "../lib/api";
import {
  computeRemainingSeconds,
  gameReducer,
  INITIAL_GAME_STATE,
} from "../lib/gameStore";
import {
  createMockSocket,
  type MockSocketController,
} from "../lib/mockSocket";
import { createSocket, type KrillionSocket } from "../lib/socket";
import { KickedScreen } from "./components/ConnectionBanner";
import FinishedScreen from "./FinishedScreen";
import JoinScreen from "./JoinScreen";
import LobbyScreen from "./LobbyScreen";
import QuestionScreen from "./QuestionScreen";
import RevealScreen from "./RevealScreen";
import VerifyingScreen from "./VerifyingScreen";
import styles from "./KrillionGame.module.css";

export default function KrillionGame() {
  const [session, setSession] = useState<PlayerSession | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [joinLoading, setJoinLoading] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);

  const [state, dispatch] = useReducer(gameReducer, INITIAL_GAME_STATE);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const socketRef = useRef<KrillionSocket | null>(null);
  const mockRef = useRef<MockSocketController | null>(null);

  // Restore persisted player session after mount (avoids SSR mismatch)
  useEffect(() => {
    const existing = loadPlayerSession();
    if (existing) {
      // Only auto-restore mock sessions when mock mode is still enabled or live sessions when server URL is set
      if ((existing.isMock && isMockModeEnabled()) || (!existing.isMock && getServerUrl())) {
        setSession(existing);
      } else {
        clearPlayerSession();
      }
    }
    setHydrated(true);
  }, []);

  // Connect transport when session becomes active
  useEffect(() => {
    if (!session) return;

    let controller: MockSocketController | null = null;
    let socket: KrillionSocket;

    if (session.isMock) {
      controller = createMockSocket(session.name);
      mockRef.current = controller;
      socket = controller.socket;
      dispatch({ type: "CONNECTION", status: "mock" });
    } else {
      mockRef.current = null;
      socket = createSocket(session.token, "/");
      dispatch({
        type: "CONNECTION",
        status: getServerUrl() ? "connecting" : "unconfigured",
      });
    }

    socketRef.current = socket;

    const handleSnapshot = (payload: Parameters<typeof gameReducer>[1] extends never ? never : import("../lib/contracts").StateSnapshotPayload) => {
      dispatch({ type: "SNAPSHOT", payload });
    };
    const handleQuestionOpen = (payload: import("../lib/contracts").QuestionOpenPayload) => {
      dispatch({ type: "QUESTION_OPEN", payload });
    };
    const handleAnswerAck = (payload: import("../lib/contracts").AnswerAckPayload) => {
      dispatch({ type: "ANSWER_ACK", payload });
    };
    const handleLocked = () => {
      dispatch({ type: "ROUND_LOCKED" });
    };
    const handleVerifying = () => {
      dispatch({ type: "ROUND_VERIFYING" });
    };
    const handleReveal = (payload: import("../lib/contracts").RevealPayload) => {
      dispatch({ type: "ROUND_REVEAL", payload });
    };
    const handleLeaderboard = (payload: import("../lib/contracts").LeaderboardPayload) => {
      dispatch({ type: "LEADERBOARD_UPDATE", payload });
    };
    const handleFinished = (payload: import("../lib/contracts").LeaderboardPayload) => {
      dispatch({ type: "GAME_FINISHED", payload });
    };
    const handleFatal = (payload: import("../lib/contracts").ErrorFatalPayload) => {
      dispatch({ type: "FATAL_ERROR", payload });
      socket.disconnect();
    };

    socket.on(EV.STATE_SNAPSHOT, handleSnapshot);
    socket.on(EV.QUESTION_OPEN, handleQuestionOpen);
    socket.on(EV.ANSWER_ACK, handleAnswerAck);
    socket.on(EV.ROUND_LOCKED, handleLocked);
    socket.on(EV.ROUND_VERIFYING, handleVerifying);
    socket.on(EV.ROUND_REVEAL, handleReveal);
    socket.on(EV.LEADERBOARD_UPDATE, handleLeaderboard);
    socket.on(EV.GAME_FINISHED, handleFinished);
    socket.on(EV.ERROR_FATAL, handleFatal);

    socket.onConnect(() => {
      dispatch({ type: "CONNECTION", status: session.isMock ? "mock" : "connected" });
    });
    socket.onDisconnect(() => {
      if (!session.isMock) {
        dispatch({ type: "CONNECTION", status: getServerUrl() ? "disconnected" : "unconfigured" });
      }
    });
    socket.onReconnectAttempt(() => {
      dispatch({ type: "CONNECTION", status: "reconnecting" });
    });

    socket.connect();

    return () => {
      socket.off(EV.STATE_SNAPSHOT, handleSnapshot);
      socket.off(EV.QUESTION_OPEN, handleQuestionOpen);
      socket.off(EV.ANSWER_ACK, handleAnswerAck);
      socket.off(EV.ROUND_LOCKED, handleLocked);
      socket.off(EV.ROUND_VERIFYING, handleVerifying);
      socket.off(EV.ROUND_REVEAL, handleReveal);
      socket.off(EV.LEADERBOARD_UPDATE, handleLeaderboard);
      socket.off(EV.GAME_FINISHED, handleFinished);
      socket.off(EV.ERROR_FATAL, handleFatal);
      socket.disconnect();
      controller?.dispose();
      socketRef.current = null;
      mockRef.current = null;
    };
  }, [session]);

  // Informational countdown timer synced against serverOffsetMs (per Part A10)
  useEffect(() => {
    if (state.roundState !== "QUESTION_OPEN" || !state.activeQuestion) {
      setRemainingSeconds(0);
      return;
    }

    const updateTick = () => {
      setRemainingSeconds(
        computeRemainingSeconds(
          state.activeQuestion?.endsAt ?? null,
          state.serverOffsetMs,
          state.paused,
          state.remainingMs
        )
      );
    };

    updateTick();
    if (state.paused) return;

    const timer = window.setInterval(updateTick, 100);
    return () => window.clearInterval(timer);
  }, [state.roundState, state.activeQuestion, state.serverOffsetMs, state.paused, state.remainingMs]);

  const handleJoinSubmit = useCallback(async (name: string, code: string) => {
    setJoinLoading(true);
    setJoinError(null);
    const result = await joinGame(code, name);
    setJoinLoading(false);

    if (!result.ok) {
      setJoinError(result.error);
      return result.error;
    }

    setSession(result.session);
    return null;
  }, []);

  const handleStartDemo = useCallback((name: string, code: string) => {
    setJoinError(null);
    const demoSession: PlayerSession = {
      token: "mock-preview-token",
      playerId: "preview-player-me",
      name,
      gameCode: code.toUpperCase(),
      isMock: true,
    };
    savePlayerSession(demoSession);
    setSession(demoSession);
  }, []);

  const handleReturnToSurface = useCallback(() => {
    clearPlayerSession();
    setSession(null);
    setJoinError(null);
  }, []);

  const handleAnswerSubmit = useCallback(
    (text: string) => {
      if (!state.activeQuestion || !socketRef.current) return;
      dispatch({ type: "ANSWER_PENDING", text });
      socketRef.current.emit(EV.ANSWER_SUBMIT, {
        questionId: state.activeQuestion.id,
        text,
      });
    },
    [state.activeQuestion]
  );

  // Clean hydration shell avoids flashing wrong screen on refresh
  if (!hydrated || !session) {
    return (
      <JoinScreen
        onSubmitJoin={handleJoinSubmit}
        onStartDemo={handleStartDemo}
        submitting={joinLoading}
        externalError={joinError}
      />
    );
  }

  if (state.fatalError) {
    return (
      <KickedScreen
        reason={state.fatalError}
        onReturnToSurface={handleReturnToSurface}
      />
    );
  }

  const showMockControls = Boolean(session.isMock && mockRef.current);

  const renderScreen = () => {
    switch (state.roundState) {
      case "LOBBY":
        return (
          <LobbyScreen
            playerName={session.name}
            gameCode={session.gameCode}
            playerCount={state.playerCount}
            connectionStatus={state.connectionStatus}
            depth={state.currentDepth}
          />
        );

      case "QUESTION_OPEN":
        return (
          <QuestionScreen
            question={state.activeQuestion?.text ?? "Waiting for question signal..."}
            remainingSeconds={remainingSeconds}
            questionIndex={state.questionIndex}
            totalQuestions={state.totalQuestions}
            maxSeconds={30}
            depth={state.currentDepth}
            submitted={state.answered}
            submitting={state.submitting}
            paused={state.paused}
            savedAnswer={state.myAnswer}
            submitError={state.submitError}
            connectionStatus={state.connectionStatus}
            onSubmit={handleAnswerSubmit}
          />
        );

      case "LOCKED":
      case "VERIFYING":
      case "REVIEW":
      case "SCORING":
        return (
          <VerifyingScreen
            playerName={session.name}
            submittedAnswer={state.myAnswer}
            depth={state.currentDepth}
            connectionStatus={state.connectionStatus}
            statusLabel={
              state.roundState === "LOCKED"
                ? "ROUND LOCKED"
                : state.roundState === "SCORING"
                  ? "CALCULATING DEPTH"
                  : state.roundState === "REVIEW"
                    ? "HOST REVIEW IN PROGRESS"
                    : "SCANNING THE DEPTHS"
            }
          />
        );

      case "REVEAL": {
        const reveal = state.reveal;
        if (!reveal) {
          return (
            <VerifyingScreen
              playerName={session.name}
              submittedAnswer={state.myAnswer}
              depth={state.currentDepth}
              connectionStatus={state.connectionStatus}
              statusLabel="RECEIVING REVEAL DATA"
            />
          );
        }
        return (
          <RevealScreen
            isValid={reveal.valid}
            matchedCount={reveal.matchedCount}
            validTotal={reveal.validTotal}
            pointsEarned={reveal.points}
            totalScore={reveal.totalScore}
            yourAnswer={reveal.yourRaw}
            yourCanonical={reveal.yourCanonical}
            rarityTier={reveal.rarityTier}
            previousDepth={state.previousDepth}
            depth={typeof reveal.depth === "number" ? reveal.depth : state.currentDepth}
            depthDelta={reveal.depthDelta}
            distribution={reveal.distribution.map((d) => ({
              label: d.canonical,
              count: d.count,
            }))}
            leaderboard={state.leaderboardTop}
            myLeaderboardEntry={state.leaderboardMe}
            previousRanks={state.previousRanks}
            currentPlayerId={session.playerId}
            connectionStatus={state.connectionStatus}
          />
        );
      }

      case "FINISHED":
        return (
          <FinishedScreen
            playerName={session.name}
            finalScore={state.myTotalScore}
            finalDepth={state.currentDepth}
            leaderboard={state.leaderboardTop}
            me={state.leaderboardMe}
            currentPlayerId={session.playerId}
            connectionStatus={state.connectionStatus}
            onReturnToSurface={handleReturnToSurface}
          />
        );
    }
  };

  const triggerMockRarity = (tier: RarityTier) => {
    mockRef.current?.triggerReveal(tier);
  };

  return (
    <div className={styles.shell}>
      {renderScreen()}

      {/* Preview-only control bar (only visible in offline Demo Preview mode) */}
      {showMockControls && (
        <aside className={styles.mockDock} aria-label="Demo Preview Controls">
          <span className={styles.mockLabel}>DEMO CONTROLS</span>
          <div className={styles.mockButtons}>
            <button type="button" onClick={() => mockRef.current?.advanceNext()}>
              Next Phase
            </button>
            <button type="button" onClick={() => triggerMockRarity("common")}>
              Common
            </button>
            <button type="button" onClick={() => triggerMockRarity("rare")}>
              Rare
            </button>
            <button type="button" onClick={() => triggerMockRarity("legendary")}>
              Legendary
            </button>
            <button type="button" onClick={() => triggerMockRarity("invalid")}>
              Invalid
            </button>
            <button type="button" onClick={() => mockRef.current?.triggerFinish()}>
              Finish
            </button>
            <button type="button" onClick={() => mockRef.current?.triggerReconnect()}>
              Reconnect FX
            </button>
            <button type="button" onClick={() => mockRef.current?.triggerKicked()}>
              Kicked FX
            </button>
            <button type="button" onClick={handleReturnToSurface}>
              Exit Demo
            </button>
          </div>
        </aside>
      )}
    </div>
  );
}
