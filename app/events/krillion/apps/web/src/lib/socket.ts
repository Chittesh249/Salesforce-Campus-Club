/**
 * Generic typed socket client helper for KRILLION.
 *
 * Shared by Player (M4, namespace `/`) and reusable for other namespaces (e.g. `/admin`).
 * Uses `socket.io-client` when `NEXT_PUBLIC_SERVER_URL` (or `options.serverUrl`) is set.
 * Pass `options.transportFactory` to override the transport (e.g. in tests); if no server
 * URL is configured, returns a clearly disconnected stub so the UI never fakes a live game.
 */

import { io } from "socket.io-client";
import type {
  ClientToServerEvents,
  ServerToClientEvents,
} from "./contracts";

export type EventMap = { [event: string]: (...args: never[]) => void };

export interface KrillionSocket<
  TServerEvents extends object = ServerToClientEvents,
  TClientEvents extends object = ClientToServerEvents,
> {
  readonly connected: boolean;
  readonly isMock: boolean;
  readonly namespace: string;
  connect(): void;
  disconnect(): void;
  on<K extends keyof TServerEvents & string>(
    event: K,
    listener: TServerEvents[K]
  ): void;
  off<K extends keyof TServerEvents & string>(
    event: K,
    listener: TServerEvents[K]
  ): void;
  onConnect(listener: () => void): void;
  onDisconnect(listener: (reason: string) => void): void;
  onReconnectAttempt(listener: () => void): void;
  emit<K extends keyof TClientEvents & string>(
    event: K,
    ...args: TClientEvents[K] extends (...params: infer P) => unknown ? P : never
  ): void;
}

export type SocketTransportFactory<
  TServerEvents extends object,
  TClientEvents extends object,
> = (
  url: string,
  options: { auth: { token: string }; reconnection: boolean }
) => KrillionSocket<TServerEvents, TClientEvents>;

/**
 * Creates a typed socket for a given namespace (`/` for players, `/admin` for hosts).
 */
export function createSocket<
  TServerEvents extends object = ServerToClientEvents,
  TClientEvents extends object = ClientToServerEvents,
>(
  token: string,
  namespace: string = "/",
  options?: {
    serverUrl?: string | null;
    transportFactory?: SocketTransportFactory<TServerEvents, TClientEvents>;
  }
): KrillionSocket<TServerEvents, TClientEvents> {
  const normalizedNs = namespace.startsWith("/") ? namespace : `/${namespace}`;
  const baseUrl = (
    options?.serverUrl ??
    process.env.NEXT_PUBLIC_SERVER_URL ??
    ""
  )
    .trim()
    .replace(/\/+$/, "");

  if (baseUrl && options?.transportFactory) {
    return options.transportFactory(`${baseUrl}${normalizedNs}`, {
      auth: { token },
      reconnection: true,
    });
  }

  if (baseUrl) {
    return createSocketIoTransport<TServerEvents, TClientEvents>(
      `${baseUrl}${normalizedNs}`,
      normalizedNs,
      { auth: { token }, reconnection: true }
    );
  }

  return createOfflineSocketStub<TServerEvents, TClientEvents>(normalizedNs);
}

function createSocketIoTransport<
  TServerEvents extends object,
  TClientEvents extends object,
>(
  url: string,
  namespace: string,
  options: { auth: { token: string }; reconnection: boolean }
): KrillionSocket<TServerEvents, TClientEvents> {
  const socket = io(url, {
    auth: options.auth,
    reconnection: options.reconnection,
    autoConnect: false,
  });
  const untyped = socket as unknown as {
    on(event: string, listener: (...args: unknown[]) => void): void;
    off(event: string, listener: (...args: unknown[]) => void): void;
  };

  const fatalListeners = new Set<
    (payload: { code: "kicked" | "unauthorized" }) => void
  >();

  socket.on("connect_error", (error: Error & { data?: { code?: string } }) => {
    if (error.data?.code === "unauthorized") {
      fatalListeners.forEach((listener) => listener({ code: "unauthorized" }));
      socket.disconnect();
    }
  });

  return {
    get connected() {
      return socket.connected;
    },
    isMock: false,
    namespace,
    connect() {
      socket.connect();
    },
    disconnect() {
      socket.disconnect();
    },
    on(event, listener) {
      if (event === "error:fatal") {
        fatalListeners.add(
          listener as unknown as (payload: {
            code: "kicked" | "unauthorized";
          }) => void
        );
      }
      untyped.on(event, listener as (...args: unknown[]) => void);
    },
    off(event, listener) {
      if (event === "error:fatal") {
        fatalListeners.delete(
          listener as unknown as (payload: {
            code: "kicked" | "unauthorized";
          }) => void
        );
      }
      untyped.off(event, listener as (...args: unknown[]) => void);
    },
    onConnect(listener) {
      socket.on("connect", listener);
    },
    onDisconnect(listener) {
      socket.on("disconnect", listener);
    },
    onReconnectAttempt(listener) {
      socket.io.on("reconnect_attempt", listener);
    },
    emit(event, ...args) {
      socket.emit(event, ...args);
    },
  };
}

function createOfflineSocketStub<
  TServerEvents extends object,
  TClientEvents extends object,
>(namespace: string): KrillionSocket<TServerEvents, TClientEvents> {
  const disconnectListeners = new Set<(reason: string) => void>();

  return {
    connected: false,
    isMock: false,
    namespace,
    connect() {
      disconnectListeners.forEach((cb) => cb("backend-not-configured"));
    },
    disconnect() {
      disconnectListeners.forEach((cb) => cb("client-disconnect"));
    },
    on() {
      // No live transport wired yet.
    },
    off() {
      // No live transport wired yet.
    },
    onConnect() {
      // No live transport wired yet.
    },
    onDisconnect(listener) {
      disconnectListeners.add(listener);
    },
    onReconnectAttempt() {
      // No live transport wired yet.
    },
    emit() {
      // No live transport wired yet.
    },
  };
}
