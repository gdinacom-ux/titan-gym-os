import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, KeyRound, Lock, Shield, UserPlus } from 'lucide-react';
import { AuthUser, useAuthStore } from '../store/authStore';

export const LoginScreen: React.FC = () => {
  const setSession = useAuthStore((s) => s.setSession);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [company, setCompany] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      if (mode === 'login') {
        const resp = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password }),
        });
        const data = (await resp.json()) as { token?: string; user?: AuthUser; error?: string };
        if (!resp.ok || !data.token || !data.user) {
          setErrorMsg(data.error || 'No se pudo iniciar sesión.');
          return;
        }
        setSession(data.token, data.user);
      } else {
        const resp = await fetch('/api/auth/register-request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username, password, displayName, company }),
        });
        const data = (await resp.json()) as { message?: string; error?: string };
        if (!resp.ok) {
          setErrorMsg(data.error || 'No se pudo registrar la solicitud.');
          return;
        }
        setSuccessMsg(
          data.message ||
            'Solicitud enviada. Un administrador debe autorizar tu cuenta antes de ingresar.',
        );
        setMode('login');
      }
    } catch {
      setErrorMsg('Error de conexión con el servidor.');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (u: string, p: string) => {
    setMode('login');
    setUsername(u);
    setPassword(p);
    setErrorMsg(null);
    setSuccessMsg(null);
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#0B0D10] px-4 py-10 text-zinc-100">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-zinc-800 bg-[#13161C] p-7 shadow-2xl">
        <div className="space-y-1.5 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/10">
            <Lock className="h-5 w-5 text-amber-400" />
          </div>
          <h1 className="font-display text-xl font-bold tracking-tight text-white">
            Premium Calendar Studio
          </h1>
          <p className="text-xs text-zinc-400">
            Acceso exclusivo para administradores y clientes autorizados
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-zinc-950 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
            className={`rounded-md py-2 text-xs font-medium transition-colors ${
              mode === 'login' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Iniciar Sesión
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
            className={`rounded-md py-2 text-xs font-medium transition-colors ${
              mode === 'register' ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Solicitar Acceso Cliente
          </button>
        </div>

        {errorMsg && (
          <div className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-950/40 px-3.5 py-2.5 text-xs text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>{successMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <>
              <div>
                <label className="block text-xs font-medium text-zinc-300">Nombre completo</label>
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Ej. Carlos Mendoza"
                  className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-300">Empresa / Marca</label>
                <input
                  type="text"
                  required
                  value={company}
                  onChange={(e) => setCompany(e.target.value)}
                  placeholder="Ej. Origen Bistró"
                  className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-zinc-300">Usuario</label>
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin o cliente"
              autoComplete="username"
              className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-zinc-300">Contraseña</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              autoComplete="current-password"
              className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-amber-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-500 py-2.5 text-sm font-semibold text-zinc-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
          >
            {mode === 'login' ? (
              <>
                <KeyRound className="h-4 w-4" />
                {loading ? 'Verificando...' : 'Ingresar al Estudio'}
              </>
            ) : (
              <>
                <UserPlus className="h-4 w-4" />
                {loading ? 'Enviando solicitud...' : 'Enviar Solicitud'}
              </>
            )}
          </button>
        </form>

        {/* Quick Demo Credentials Helper */}
        <div className="border-t border-zinc-800 pt-4">
          <p className="mb-2.5 text-[11px] font-medium text-zinc-400">
            Cuentas de prueba integradas (clic para autocompletar):
          </p>
          <div className="grid grid-cols-1 gap-2 text-xs">
            <button
              type="button"
              onClick={() => quickFill('admin', 'admin2027')}
              className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-left hover:border-amber-500/60"
            >
              <span className="flex items-center gap-2 font-medium text-white">
                <Shield className="h-3.5 w-3.5 text-amber-400" />
                Administrador
              </span>
              <span className="font-mono-tabular text-[11px] text-zinc-400">
                admin / admin2027
              </span>
            </button>
            <button
              type="button"
              onClick={() => quickFill('cliente', 'cliente2027')}
              className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-left hover:border-emerald-500/60"
            >
              <span className="font-medium text-emerald-300">Cliente Autorizado</span>
              <span className="font-mono-tabular text-[11px] text-zinc-400">
                cliente / cliente2027
              </span>
            </button>
            <button
              type="button"
              onClick={() => quickFill('pendiente', 'pendiente2027')}
              className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-left hover:border-rose-500/50"
            >
              <span className="font-medium text-zinc-400">Cliente Sin Autorizar</span>
              <span className="font-mono-tabular text-[11px] text-zinc-500">
                pendiente / pendiente2027
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
