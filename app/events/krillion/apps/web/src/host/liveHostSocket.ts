import { io } from "socket.io-client";
import type { Ack, AdminServerEvents } from "./contracts";
import type { Connection, HostSocket } from "./hostSocket";

const ACK_TIMEOUT_MS = 8000;

/** The real game. It reconnects by itself until the server refuses the token. */
export function createLiveHostSocket(serverUrl: string, token: string): HostSocket {
  const socket = io(`${serverUrl}/admin`, { auth: { token }, forceNew: true });
  const listeners: ((connection: Connection) => void)[] = [];
  let closed = false;
  const setConnection = (connection: Connection) => listeners.forEach((listener) => listener(connection));

  socket.on("connect", () => setConnection("connected"));
  socket.on("disconnect", (reason) => {
    setConnection("disconnected");
    // Socket.IO does not reconnect by itself when the server closed the socket on purpose.
    if (reason === "io server disconnect") socket.connect();
  });
  socket.on("connect_error", (error: Error & { data?: { code?: string } }) => {
    if (error.data?.code === "unauthorized") setConnection("unauthorized");
    else {
      setConnection("disconnected");
      if (!socket.active) setTimeout(() => !closed && socket.connect(), 2000);
    }
  });

  return {
    on<E extends keyof AdminServerEvents>(event: E, listener: (payload: AdminServerEvents[E]) => void) {
      (socket.on as (event: string, listener: (payload: AdminServerEvents[E]) => void) => unknown).call(socket, event, listener);
    },
    onConnection: (listener) => void listeners.push(listener),
    async send<T>(command: string, payload: unknown): Promise<Ack<T>> {
      // Without this check Socket.IO would keep the command and run it after a reconnect, when the round may have moved on.
      if (!socket.connected) return { ok: false, error: "You are not connected. Try again in a moment" };
      try {
        return await socket.timeout(ACK_TIMEOUT_MS).emitWithAck(command, ...(payload === undefined ? [] : [payload]));
      } catch {
        return { ok: false, error: "The server did not confirm this. Check the game state before you try again" };
      }
    },
    close() {
      closed = true;
      socket.close();
    },
  };
}
