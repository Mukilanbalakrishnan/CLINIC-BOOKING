import { io, Socket } from 'socket.io-client';
import { getStoredTokens } from './api';

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || window.location.origin;

let socketInstance: Socket | null = null;

export function connectClinicSocket(): Socket | null {
  const { accessToken } = getStoredTokens();
  if (!accessToken) return null;

  if (socketInstance && socketInstance.connected) {
    return socketInstance;
  }

  if (socketInstance) {
    socketInstance.auth = { token: accessToken };
    socketInstance.connect();
    return socketInstance;
  }

  socketInstance = io(SOCKET_URL, {
    auth: { token: accessToken },
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionDelay: 1500,
  });

  return socketInstance;
}

export function disconnectClinicSocket() {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
}

export function getClinicSocket(): Socket | null {
  return socketInstance;
}
