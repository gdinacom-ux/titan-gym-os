import React, { useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';

interface AcceptTermsModalProps {
  onAccepted: () => void;
}

export const AcceptTermsModal: React.FC<AcceptTermsModalProps> = ({ onAccepted }) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const tenant = useTitanStore((s) => s.tenant);
  const waiverEnabled = Boolean(tenant?.config?.waiverEnabled);

  const [checked, setChecked] = useState(false);
  const [waiverChecked, setWaiverChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleAccept = async () => {
    if (!checked) {
      setError('Debes marcar la casilla para aceptar los Términos y Condiciones y la Política de Privacidad.');
      return;
    }
    if (waiverEnabled && !waiverChecked) {
      setError('Debes aceptar también el Acta de Exoneración de Responsabilidad y Riesgo Físico.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await apiFetch('/api/auth/accept-terms', {
        method: 'POST',
        body: JSON.stringify({
          acceptTerms: true,
          acceptWaiver: waiverEnabled ? waiverChecked : undefined,
        }),
      });

      onAccepted();
    } catch (err: any) {
      setError(err?.message || 'No se pudo registrar tu aceptación. Intenta nuevamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-zinc-900 p-6 shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="rounded-xl bg-amber-500/10 p-2.5 text-amber-400">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Actualización legal requerida</h2>
            <p className="text-xs text-zinc-400 mt-1">
              Para continuar usando {tenant?.brandName || 'Titan Gym OS'}, revisa y acepta los documentos vigentes.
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
            y la{' '}
            <a href="/privacidad" target="_blank" rel="noopener noreferrer" className="text-amber-400 hover:underline font-medium">
              Política de Privacidad
            </a>.
          </span>
        </label>

        {waiverEnabled && (
          <label className="flex items-start gap-2.5 text-xs text-amber-100 cursor-pointer select-none rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5">
            <input
              type="checkbox"
              checked={waiverChecked}
              onChange={(e) => {
                setWaiverChecked(e.target.checked);
                if (error) setError('');
              }}
              className="mt-0.5 rounded border-amber-500/50 bg-zinc-900 accent-amber-400"
            />
            <span className="leading-relaxed">
              He leído y acepto el{' '}
              <a href="/exoneracion" target="_blank" rel="noopener noreferrer" className="text-amber-400 hover:underline font-medium">
                {tenant?.config?.waiverTitle || 'Acta de Exoneración de Responsabilidad y Riesgo Físico'}
              </a>
              , declarando que conozco los riesgos del ejercicio físico.
            </span>
          </label>
        )}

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