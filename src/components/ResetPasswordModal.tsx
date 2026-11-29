import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';

export interface ResetPasswordTarget {
  id: string;
  name: string;
  email: string;
  role?: string;
}

interface ResetPasswordModalProps {
  targetUser: ResetPasswordTarget | null;
  onClose: () => void;
  onSuccess?: (message: string) => void;
}

interface ResetPasswordApiResponse {
  success: boolean;
  message: string;
  data: {
    userId: string;
    userName: string;
    userEmail: string;
    temporaryPassword: string;
    mustChangePassword: boolean;
    emailDelivery: {
      delivered: boolean;
      mocked: boolean;
      provider: 'resend' | 'mock';
    };
  };
}

export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({
  targetUser,
  onClose,
  onSuccess,
}) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);

  const [mode, setMode] = useState<'random' | 'manual'>('random');
  const [manualPassword, setManualPassword] = useState('');
  const [showManualPassword, setShowManualPassword] = useState(false);
  const [mustChangePassword, setMustChangePassword] = useState(true);
  const [sendEmail, setSendEmail] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ResetPasswordApiResponse['data'] | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (targetUser) {
      setMode('random');
      setManualPassword('');
      setShowManualPassword(false);
      setMustChangePassword(true);
      setSendEmail(true);
      setSubmitting(false);
      setError('');
      setResult(null);
      setCopied(false);
    }
  }, [targetUser]);

  if (!targetUser) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'manual' && manualPassword.trim().length < 8) {
      setError('La contraseña manual debe tener al menos 8 caracteres.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await apiFetch<ResetPasswordApiResponse>(
        `/api/admin/users/${targetUser.id}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({
            mode,
            ...(mode === 'manual' ? { manualPassword: manualPassword.trim() } : {}),
            mustChangePassword,
            sendEmail,
          }),
        },
      );
      setResult(response.data);
      onSuccess?.(response.message || `Contraseña restablecida para ${targetUser.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo restablecer la contraseña.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyPassword = async () => {
    if (!result?.temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(result.temporaryPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      setError('No se pudo copiar automáticamente. Selecciona y copia la contraseña manualmente.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-password-modal-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#12141A] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/10 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h3 id="reset-password-modal-title" className="text-base font-bold text-white">
                Restablecer Contraseña
              </h3>
              <p className="text-xs text-zinc-400">
                {targetUser.name} · <span className="font-mono-tabular">{targetUser.email}</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar modal"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {!result ? (
          <form onSubmit={handleConfirm} className="space-y-5 p-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-300">Método de generación</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('random');
                    setError('');
                  }}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    mode === 'random'
                      ? 'border-amber-500 bg-amber-500/10 text-white'
                      : 'border-white/10 bg-black/30 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <RefreshCw className="h-3.5 w-3.5 text-amber-400" />
                    <span>Temporal aleatoria</span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    Genera una clave segura alfanumérica de 10 caracteres.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('manual');
                    setError('');
                  }}
                  className={`rounded-xl border p-3.5 text-left transition-colors ${
                    mode === 'manual'
                      ? 'border-amber-500 bg-amber-500/10 text-white'
                      : 'border-white/10 bg-black/30 text-zinc-400 hover:border-white/20 hover:text-zinc-200'
                  }`}
                >
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                    <span>Contraseña manual</span>
                  </div>
                  <p className="mt-1 text-[11px] text-zinc-400">
                    Define manualmente la nueva clave provisional.
                  </p>
                </button>
              </div>
            </div>

            {mode === 'manual' && (
              <div className="space-y-1.5">
                <label htmlFor="admin-manual-pass" className="block text-xs font-medium text-zinc-300">
                  Nueva contraseña manual (mínimo 8 caracteres)
                </label>
                <div className="relative">
                  <input
                    id="admin-manual-pass"
                    type={showManualPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    maxLength={128}
                    value={manualPassword}
                    onChange={(e) => setManualPassword(e.target.value)}
                    placeholder="Ingresa la contraseña provisional"
                    className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 pl-3.5 pr-11 font-mono-tabular text-sm text-white placeholder:text-zinc-500 focus:border-amber-500/60 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowManualPassword((v) => !v)}
                    aria-label={showManualPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                  >
                    {showManualPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-3 rounded-xl border border-white/10 bg-black/30 p-3.5">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mustChangePassword}
                  onChange={(e) => setMustChangePassword(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-amber-500"
                />
                <span className="text-xs text-zinc-200 leading-relaxed">
                  <strong className="block text-white">
                    Requerir cambio de contraseña en el próximo inicio de sesión
                  </strong>
                  <span className="text-zinc-400">
                    El usuario deberá definir su propia clave segura apenas inicie sesión.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer border-t border-white/10 pt-3">
                <input
                  type="checkbox"
                  checked={sendEmail}
                  onChange={(e) => setSendEmail(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-amber-500"
                />
                <span className="text-xs text-zinc-200 leading-relaxed">
                  <strong className="block text-white">Notificar por correo electrónico</strong>
                  <span className="text-zinc-400">
                    Envía un correo transaccional con la contraseña provisional y el enlace de acceso.
                  </span>
                </span>
              </label>
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                <span>{error}</span>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="min-h-[42px] rounded-xl border border-white/10 px-4 text-xs font-medium text-zinc-300 hover:bg-white/5 disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[42px] rounded-xl bg-amber-500 px-5 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {submitting ? 'Restableciendo...' : 'Confirmar restablecimiento'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-5 p-5">
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-200">
              Contraseña actualizada correctamente y registrada en la auditoría de seguridad (
              <span className="font-mono-tabular">ADMIN_PASSWORD_RESET</span>).
            </div>

            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-black/50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Nueva contraseña temporal para {result.userName}
              </p>
              <div className="flex items-center justify-between gap-3">
                <code className="select-all font-mono-tabular text-xl font-bold tracking-wider text-amber-400">
                  {result.temporaryPassword}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyPassword()}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                    copied
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'bg-white/10 text-white hover:bg-white/15'
                  }`}
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
              <p className="text-[11px] text-zinc-400">
                Esta contraseña se muestra una única vez. Compártela por un canal seguro con el usuario.
              </p>
            </div>

            <div className="space-y-2 text-xs text-zinc-300">
              {result.mustChangePassword && (
                <div className="flex items-center gap-2 text-amber-200">
                  <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>Cambio obligatorio activo en el próximo inicio de sesión.</span>
                </div>
              )}
              <div className="flex items-center gap-2 text-zinc-400">
                <Mail className="h-4 w-4 shrink-0" />
                <span>
                  {result.emailDelivery.delivered
                    ? `Correo de notificación enviado a ${result.userEmail}.`
                    : result.emailDelivery.mocked
                      ? `Modo sin proveedor de correo activo (registrado en logs del servidor).`
                      : `No se envió correo automático; entrega la contraseña manualmente.`}
                </span>
              </div>
            </div>

            <div className="flex justify-end border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[42px] rounded-xl bg-amber-500 px-5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
              >
                Listo, cerrar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
