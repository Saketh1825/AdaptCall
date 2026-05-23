import { useCallback, useRef, useState } from 'react';
import { socket } from '../lib/socket';

/**
 * useOfflineSync — owns online/offline state transitions.
 * Detects connectivity loss from 3 sources (window events, socket events, polling)
 * and coordinates track-mute and queue-flush on recovery.
 *
 * Keeping this isolated makes the offline logic testable and readable.
 */
export function useOfflineSync({ localStreamRef, modeRef, setMode, flushQueue, showToast, refreshQueueCount }) {
  const [isOnline,   setIsOnline]   = useState(navigator.onLine);
  const isOnlineRef  = useRef(navigator.onLine);

  const goOffline = useCallback(() => {
    if (modeRef.current === 'OFFLINE') return;
    isOnlineRef.current = false;
    setIsOnline(false);
    setMode('OFFLINE');
    modeRef.current = 'OFFLINE';
    // Mute (not stop) — track.enabled=false preserves the stream object
    // so we can re-enable without renegotiating ICE
    localStreamRef.current?.getTracks().forEach(t => { t.enabled = false; });
    showToast('You are offline — messages will be queued locally', 'warn');
    refreshQueueCount();
  }, [modeRef, setMode, localStreamRef, showToast, refreshQueueCount]);

  const goOnline = useCallback(async () => {
    if (isOnlineRef.current) return;
    isOnlineRef.current = true;
    setIsOnline(true);
    setMode('HD_VIDEO');
    modeRef.current = 'HD_VIDEO';

    // Re-enable ALL tracks — fixes the black screen after offline
    localStreamRef.current?.getTracks().forEach(t => { t.enabled = true; });

    // Reconnect socket if it dropped
    if (!socket.connected) {
      socket.connect();
      await new Promise(r => setTimeout(r, 1200));
    }

    // Flush store-and-forward queue
    const sent = await flushQueue();
    if (sent > 0) {
      showToast(`✅ ${sent} queued message${sent > 1 ? 's' : ''} delivered!`, 'success');
    }
  }, [modeRef, setMode, localStreamRef, flushQueue, showToast]);

  return { isOnline, isOnlineRef, goOffline, goOnline };
}
