import { io, type Socket } from 'socket.io-client';
import { getAccessToken, getConfiguredBaseUrl, refreshAccessToken } from './api.client';

let socket: Socket | null = null;
let _refreshingForSocket = false;

export function getSocket(): Socket {
  if (!socket) {
    socket = io(`${getConfiguredBaseUrl()}/chat`, {
      path: '/socket.io',
      // WebSocket-only: prevents transport mismatch with cluster-mode servers
      // that reject HTTP long-polling (requires sticky sessions). WebSocket
      // connections are persistent and always routed to the same worker.
      transports: ['websocket'],
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
      randomizationFactor: 0.5,
      auth: (cb: (data: { token: string | null }) => void) => {
        cb({ token: getAccessToken() });
      },
    });

    // When socket auth fails (expired token), proactively refresh the access
    // token so the next reconnection attempt uses a valid one.
    socket.on('connect_error', async (err) => {
      if (
        (err.message === 'SESSION_EXPIRED' || err.message === 'INVALID_TOKEN') &&
        !_refreshingForSocket
      ) {
        _refreshingForSocket = true;
        try {
          const newToken = await refreshAccessToken();
          if (newToken) {
            // Token refreshed — socket.io will retry automatically with the
            // updated token via the auth callback.
          }
        } catch {
          // refreshAccessToken already dispatches anonchat:session-expired
        } finally {
          _refreshingForSocket = false;
        }
      }
    });
  }
  return socket;
}

export function connectSocket(): void {
  const s = getSocket();
  if (!s.connected) {
    s.connect();
  }
}

export function disconnectSocket(): void {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function isSocketConnected(): boolean {
  return socket?.connected ?? false;
}
