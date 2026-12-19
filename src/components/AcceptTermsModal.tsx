import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';

interface AcceptTermsModalProps {
  onAccepted: () => void;
}

export const AcceptTermsModal: React.FC<AcceptTermsModalProps> = ({ onAccepted }) => {
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleAccept = async () => {
    if (!checked) {
      setError('Debes marcar la casilla para aceptar los Términos y Condiciones y la Política de Privacidad.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const token =
        localStorage.getItem('titan_token') ||
        localStorage.getItem('token') ||
        localStorage.getItem('accessToken') ||
        '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;

      const res = await fetch('/api/auth/accept-terms', {
        method: 'POST',
        headers,
        credentials: 'include',
        body: JSON.stringify({ acceptTerms: true }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || 'No se pudo registrar tu aceptación. Intenta nuevamente.');
      }

      onAccepted();
    } catch (err: any) {
      setError(err?.message || 'Error de conexión al guardar tu aceptación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl space-y-5">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Actualización legal requerida</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Para continuar usando Titan Gym OS, por favor revisa y acepta nuestros Términos y Condiciones y la Política de Privacidad.
            </p>
          </div>
        </div>

        <label className="flex items-start gap-2.5 text-xs text-zinc-200 cursor-pointer select-none rounded-xl border border-zinc-800 bg-zinc-950/60 p-3.5">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => {
              setChecked(e.target.checked);
              if (error) setError('');
            }}
            className="mt-0.5 rounded border-zinc-600 bg-zinc-900 accent-amber-400"
          />
          <span className="leading-relaxed">
            He leído y acepto los{' '}
            <a href="/terminos" target="_blank" rel="noopener noreferrer" className="text-amber-400 hover:underline font-medium">
              Términos y Condiciones
            </a>{' '}
            (incluye descargo médico/físico) y la{' '}
            <a href="/privacidad" target="_blank" rel="noopener noreferrer" className="text-amber-400 hover:underline font-medium">
              Política de Privacidad
            </a>.
          </span>
        </label>

        {error && (
          <p className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <button
          type="button"
          onClick={handleAccept}
          disabled={submitting}
          className="w-full min-h-[44px] rounded-xl font-semibold text-sm text-zinc-950 transition-opacity disabled:opacity-50"
          style={{ backgroundColor: 'var(--titan-primary, #f59e0b)' }}
        >
          {submitting ? 'Guardando...' : 'Aceptar y continuar'}
        </button>
      </div>
    </div>
  );
};