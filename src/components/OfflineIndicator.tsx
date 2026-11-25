import React, { useEffect } from 'react';
import { WifiOff, RefreshCw } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useTitanStore } from '../store/useTitanStore';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const pendingCount = useTitanStore((s) => s.pendingOfflineLogs.length);
  const syncOfflineQueue = useTitanStore((s) => s.syncOfflineQueue);

  useEffect(() => {
    if (isOnline && pendingCount > 0) {
      void syncOfflineQueue();
    }
  }, [isOnline, pendingCount, syncOfflineQueue]);

  if (isOnline && pendingCount === 0) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-xl border border-amber-500/30 bg-[#12141A]/95 px-3.5 py-2 text-xs font-medium text-amber-200 shadow-lg backdrop-blur-md">
      {!isOnline ? (
        <>
          <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
          <span>Modo sin conexión — Rutina en caché local</span>
        </>
      ) : (
        <>
          <RefreshCw className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
          <span>Sincronizando {pendingCount} registro(s)...</span>
        </>
      )}
    </div>
  );
};
