import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CloudUpload, DatabaseBackup, Download, History, RefreshCw, ShieldCheck, Upload } from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';

interface BackupAuditItem {
  id: string;
  action: string;
  entityId: string;
  userEmail: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

export const BackupRestoreTab: React.FC<{ onNotice?: (msg: string) => void }> = ({ onNotice }) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const tenant = useTitanStore((s) => s.tenant);

  const [history, setHistory] = useState<BackupAuditItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<'local' | 'cloud' | 'restore' | null>(null);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [pendingPayload, setPendingPayload] = useState<Record<string, unknown> | null>(null);
  const [pendingFileName, setPendingFileName] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/gym/backup/history');
      const data = await res.json();
      if (data.success) setHistory(data.history || []);
    } catch {
      // silencioso
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const handleDownloadLocal = async () => {
    setBusyAction('local');
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/gym/backup/export');
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'No se pudo generar el respaldo.');

      const blob = new Blob([JSON.stringify(data.snapshot, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = tenant?.slug || 'titan-gym';
      a.href = url;
      a.download = `titan-gym-backup-${slug}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      const msg = 'Respaldo descargado en formato JSON.';
      setStatusMsg(msg);
      onNotice?.(msg);
      await loadHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error descargando respaldo.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCloudBackup = async () => {
    setBusyAction('cloud');
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/gym/backup/cloud', { method: 'POST' });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'No se pudo guardar en Supabase Storage.');

      const msg = `Copia guardada en la nube (${data.storagePath}).`;
      setStatusMsg(msg);
      onNotice?.(msg);
      await loadHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error guardando respaldo en la nube.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    setStatusMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Record<string, unknown>;
      if (parsed.app !== 'TITAN_GYM_OS' || !parsed.tenantId) {
        throw new Error('El archivo seleccionado no es un respaldo válido de TITAN GYM OS.');
      }
      setPendingPayload(parsed);
      setPendingFileName(file.name);
    } catch (err) {
      setPendingPayload(null);
      setPendingFileName('');
      setErrorMsg(err instanceof Error ? err.message : 'Archivo JSON inválido.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmRestore = async () => {
    if (!pendingPayload) return;
    setBusyAction('restore');
    setErrorMsg('');
    setStatusMsg('');
    try {
      const res = await apiFetch('/api/gym/backup/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(pendingPayload),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || 'Error al restaurar el respaldo.');

      const s = data.summary || {};
      const msg = `Restauración exitosa: ${s.restoredPlans || 0} planes, ${s.restoredPrograms || 0} programas, ${s.restoredExercises || 0} ejercicios, ${s.restoredPayments || 0} pagos.`;
      setStatusMsg(msg);
      setPendingPayload(null);
      setPendingFileName('');
      onNotice?.(msg);
      await loadHistory();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo completar la restauración.');
    } finally {
      setBusyAction(null);
    }
  };

  const actionLabel: Record<string, string> = {
    BACKUP_EXPORT_LOCAL: 'Descarga JSON Local',
    BACKUP_CLOUD_SAVED: 'Respaldo en Nube (Supabase)',
    BACKUP_RESTORED: 'Restauración Ejecutada',
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <DatabaseBackup className="w-5 h-5" style={{ color: 'var(--titan-primary)' }} />
            Respaldo y Recuperación de Datos
          </h2>
          <p className="text-sm text-zinc-400">
            Exporta, almacena en la nube o restaura los datos aislados de <strong className="text-zinc-200">{tenant?.brandName}</strong>.
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs text-emerald-300">
          <ShieldCheck className="w-4 h-4" />
          Aislamiento Multi-Tenant Verificado
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Card 1: Descarga local */}
        <div className="rounded-2xl border border-white/10 p-5 flex flex-col justify-between gap-4" style={{ backgroundColor: 'var(--titan-surface)' }}>
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-amber-400">
              <Download className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-white">Descargar Copia Local (.JSON)</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Genera un snapshot completo con planes, programas, ejercicios propios, suscripciones, pagos, registros e historial de asistencia.
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownloadLocal()}
            className="w-full min-h-[42px] rounded-xl font-semibold text-sm text-zinc-950 transition-opacity disabled:opacity-50"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            {busyAction === 'local' ? 'Generando archivo...' : 'Descargar Respaldo JSON'}
          </button>
        </div>

        {/* Card 2: Nube Supabase */}
        <div className="rounded-2xl border border-white/10 p-5 flex flex-col justify-between gap-4" style={{ backgroundColor: 'var(--titan-surface)' }}>
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-sky-400">
              <CloudUpload className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-white">Guardar Copia en la Nube</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Almacena el respaldo cifrado en el bucket privado de Supabase Storage vinculado exclusivamente a tu gimnasio.
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleCloudBackup()}
            className="w-full min-h-[42px] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 font-semibold text-sm text-white transition-colors disabled:opacity-50"
          >
            {busyAction === 'cloud' ? 'Subiendo a Supabase...' : 'Guardar en Supabase Storage'}
          </button>
        </div>

        {/* Card 3: Restaurar */}
        <div className="rounded-2xl border border-white/10 p-5 flex flex-col justify-between gap-4" style={{ backgroundColor: 'var(--titan-surface)' }}>
          <div className="space-y-2">
            <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-emerald-400">
              <Upload className="w-5 h-5" />
            </div>
            <h3 className="font-semibold text-white">Restaurar desde Archivo</h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Recupera planes, programas, ejercicios y pagos desde un respaldo previo. Verifica automáticamente que pertenezca a este gimnasio.
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleSelectRestoreFile(e)}
            className="hidden"
          />

          {!pendingPayload ? (
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => fileInputRef.current?.click()}
              className="w-full min-h-[42px] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 font-semibold text-sm text-white transition-colors disabled:opacity-50"
            >
              Seleccionar Archivo .JSON
            </button>
          ) : (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3">
              <p className="text-xs text-amber-200 truncate">Archivo: {pendingFileName}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleConfirmRestore()}
                  className="flex-1 min-h-[36px] rounded-lg bg-amber-500 text-zinc-950 font-semibold text-xs"
                >
                  {busyAction === 'restore' ? 'Restaurando...' : 'Confirmar'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingPayload(null);
                    setPendingFileName('');
                  }}
                  className="px-3 min-h-[36px] rounded-lg bg-white/10 text-zinc-200 text-xs"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Historial de Respaldos */}
      <div className="rounded-2xl border border-white/10 overflow-hidden" style={{ backgroundColor: 'var(--titan-surface)' }}>
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <History className="w-4 h-4 text-zinc-400" />
            Historial de Respaldos y Restauraciones
          </div>
          <button
            type="button"
            onClick={() => void loadHistory()}
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-white/5 text-xs uppercase text-zinc-400">
              <tr>
                <th className="px-4 py-3">Fecha y Hora</th>
                <th className="px-4 py-3">Operación</th>
                <th className="px-4 py-3">Ejecutado por</th>
                <th className="px-4 py-3">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-zinc-300">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-4 py-6 text-center text-zinc-500">
                    Aún no se han registrado respaldos para este gimnasio.
                  </td>
                </tr>
              ) : (
                history.map((item) => (
                  <tr key={item.id} className="hover:bg-white/[0.02]">
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-zinc-400">
                      {new Date(item.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 font-medium text-white">
                      {actionLabel[item.action] || item.action}
                    </td>
                    <td className="px-4 py-3 text-xs">{item.userEmail}</td>
                    <td className="px-4 py-3 text-xs text-zinc-400 font-mono">
                      {item.entityId}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
