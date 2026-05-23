import { io } from 'socket.io-client';
import { SERVER_URL } from '../constants';

export const socket = io(SERVER_URL, {
  autoConnect: false,
  reconnection: true,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  reconnectionAttempts: 10,
  timeout: 20000,
});

socket.on('connect', () => console.log('🟢 Socket connected:', socket.id));
socket.on('disconnect', (reason) => console.log('🔴 Socket disconnected:', reason));
socket.on('connect_error', (err) => console.warn('⚠️ Socket error:', err.message));
