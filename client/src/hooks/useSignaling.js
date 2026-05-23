import { useCallback, useEffect } from 'react';
import { socket } from '../lib/socket';

/**
 * useSignaling — owns the Socket.IO event layer.
 * Registers all signaling listeners and returns an emit helper.
 * Keeping this separate means Call.jsx never touches socket directly.
 */
export function useSignaling({
  roomId,
  name,
  onRoomPeers,
  onPeerJoined,
  onOffer,
  onAnswer,
  onIceCandidate,
  onFallbackMessage,
  onPeerLeft,
  onDisconnect,
  onReconnect,
}) {
  useEffect(() => {
    socket.connect();
    socket.emit('join-room', { roomId, name });

    socket.on('room-peers',       onRoomPeers);
    socket.on('peer-joined',      onPeerJoined);
    socket.on('offer',            onOffer);
    socket.on('answer',           onAnswer);
    socket.on('ice-candidate',    onIceCandidate);
    socket.on('fallback-message', onFallbackMessage);
    socket.on('peer-left',        onPeerLeft);
    socket.on('disconnect',       onDisconnect);
    socket.on('connect',          onReconnect);

    return () => {
      socket.off('room-peers',       onRoomPeers);
      socket.off('peer-joined',      onPeerJoined);
      socket.off('offer',            onOffer);
      socket.off('answer',           onAnswer);
      socket.off('ice-candidate',    onIceCandidate);
      socket.off('fallback-message', onFallbackMessage);
      socket.off('peer-left',        onPeerLeft);
      socket.off('disconnect',       onDisconnect);
      socket.off('connect',          onReconnect);
    };
  // Handlers are stable callbacks — deps array intentionally omits them
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, name]);

  const emitFallback = useCallback((packet) => {
    socket.emit('fallback-message', { roomId, packet });
  }, [roomId]);

  const disconnectSocket = useCallback(() => {
    socket.disconnect();
  }, []);

  return { emitFallback, disconnectSocket, socketConnected: () => socket.connected };
}
