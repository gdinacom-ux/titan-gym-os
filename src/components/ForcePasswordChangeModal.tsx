import React, { useState } from 'react';
import { AlertCircle, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { validateStrongPassword } from '../lib/passwordPolicy';
import { useTitanStore } from '../store/useTitanStore';
import type { User } from '../types/titan';
import { PasswordRequirements } from './PasswordRequirements';

export const ForcePasswordChangeModal: React.FC = () => {
  const user = useTitanStore((s) => s.user);
  const impersonatedBy = useTitanStore((s) => s.impersonatedBy);
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const setUser = useTitanStore((s) => s.setUser);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!user || !user.mustChangePassword || impersonatedBy) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const pwError = validateStrongPassword(newPassword);
    if (pwError) {
      setError(pwError);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Las contraseñas no coinciden.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ newPassword }),
      });
      setUser(res.user);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar tu contraseña.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="force-password-change-title"
    >
      <div className="w-full max-w-md rounded-2xl border border-amber-500/35 bg-[#12141A] p-6 shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-400">
            <KeyRound className="h-5 w-5" />
          </div>
          <div>
            <h2 id="force-password-change-title" className="text-base font-bold text-white">
              Actualiza tu contraseña
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Un administrador restableció tu acceso. Define una nueva contraseña personal para continuar.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="force-new-pass" className="block text-xs font-medium text-zinc-300">
              Nueva contraseña segura
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="force-new-pass"
                type="password"
                required
                minLength={10}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Mínimo 10 caracteres (Aa1!)"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white focus:border-amber-500/60 focus:outline-none"
              />
            </div>
            <PasswordRequirements password={newPassword} />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="force-confirm-pass" className="block text-xs font-medium text-zinc-300">
              Confirmar nueva contraseña
            </label>
            <div className="relative">
              <ShieldCheck className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="force-confirm-pass"
                type="password"
                required
                minLength={10}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repite tu nueva contraseña"
                className="w-full min-h-[44px] rounded-xl border border-white/10 bg-black/40 pl-10 pr-3.5 text-sm text-white focus:border-amber-500/60 focus:outline-none"
              />
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-950/30 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] rounded-xl bg-amber-500 text-sm font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-50"
          >
            {submitting ? 'Guardando nueva contraseña...' : 'Guardar contraseña y continuar'}
          </button>
        </form>
      </div>
    </div>
  );
};
