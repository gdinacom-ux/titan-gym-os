import React, { useEffect, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, RotateCcw, Timer, X } from 'lucide-react';

interface WorkoutTimerProps {
  initialSeconds?: number;
  exerciseName?: string;
  onClose?: () => void;
  onRemainingChange?: (remainingSec: number, isRunning: boolean) => void;
}

function playBeep() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.16, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch {
    // ignore audio block
  }
}

export const WorkoutTimer: React.FC<WorkoutTimerProps> = ({
  initialSeconds = 90,
  exerciseName,
  onClose,
  onRemainingChange,
}) => {
  const [duration, setDuration] = useState(initialSeconds);
  const [remaining, setRemaining] = useState(initialSeconds);
  const [running, setRunning] = useState(true);
  const [finished, setFinished] = useState(false);
  const intervalRef = useRef<number | null>(null);

  useEffect(() => {
    setDuration(initialSeconds);
    setRemaining(initialSeconds);
    setRunning(true);
    setFinished(false);
  }, [initialSeconds, exerciseName]);

  useEffect(() => {
    onRemainingChange?.(remaining, running);
  }, [remaining, running, onRemainingChange]);

  useEffect(() => {
    if (!running) {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
      return;
    }
    intervalRef.current = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false);
          setFinished(true);
          if ('vibrate' in navigator) {
            navigator.vibrate([180, 90, 180, 90, 260]);
          }
          playBeep();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) window.clearInterval(intervalRef.current);
    };
  }, [running]);

  const mins = Math.floor(remaining / 60);
  const secs = remaining % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const pct = duration > 0 ? Math.min(100, Math.max(0, ((duration - remaining) / duration) * 100)) : 100;

  const setPreset = (sec: number) => {
    const safeSec = Math.max(10, sec);
    setDuration(safeSec);
    setRemaining(safeSec);
    setRunning(true);
    setFinished(false);
  };

  const adjustSeconds = (delta: number) => {
    setRemaining((prev) => {
      const next = Math.max(0, prev + delta);
      setDuration((d) => Math.max(next, d));
      if (next > 0) {
        setFinished(false);
        setRunning(true);
      }
      return next;
    });
  };

  return (
    <div
      role="region"
      aria-label="Temporizador flotante de descanso"
      className={`fixed bottom-20 md:bottom-6 inset-x-3 md:inset-x-auto md:right-6 md:w-[390px] z-40 rounded-2xl border p-4 space-y-3 shadow-2xl backdrop-blur-xl transition-all ${
        finished
          ? 'border-emerald-400/70 bg-emerald-950/95 ring-2 ring-emerald-400/30'
          : 'border-white/20 bg-[#12141A]/95'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Timer
            className={`w-4 h-4 shrink-0 ${finished ? 'text-emerald-400 animate-bounce' : ''}`}
            style={!finished ? { color: 'var(--titan-primary)' } : undefined}
          />
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">
              {finished ? '¡Tiempo cumplido! Siguiente serie' : 'Descanso activo'}
            </p>
            {exerciseName && <p className="text-[11px] text-zinc-400 truncate">{exerciseName}</p>}
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar temporizador"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => adjustSeconds(-15)}
            aria-label="Restar 15 segundos"
            className="min-h-[42px] px-2.5 rounded-xl border border-white/10 bg-white/5 text-xs font-mono-tabular font-semibold text-zinc-200 hover:bg-white/10 flex items-center gap-0.5 active:scale-95"
          >
            <Minus className="w-3 h-3" />
            <span>15s</span>
          </button>
          <div className="font-mono-tabular text-3xl sm:text-4xl font-bold tracking-tight text-white px-1">
            {formatted}
          </div>
          <button
            type="button"
            onClick={() => adjustSeconds(15)}
            aria-label="Sumar 15 segundos"
            className="min-h-[42px] px-2.5 rounded-xl border border-white/10 bg-white/5 text-xs font-mono-tabular font-semibold text-zinc-200 hover:bg-white/10 flex items-center gap-0.5 active:scale-95"
          >
            <Plus className="w-3 h-3" />
            <span>15s</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            aria-label={running ? 'Pausar descanso' : 'Reanudar descanso'}
            className="min-h-[42px] px-3.5 rounded-xl font-semibold text-xs text-zinc-950 flex items-center justify-center gap-1 transition-transform active:scale-[0.97]"
            style={{ backgroundColor: finished ? '#34d399' : 'var(--titan-primary)' }}
          >
            {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>{running ? 'Pausar' : 'Seguir'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreset(duration)}
            aria-label="Reiniciar temporizador"
            className="min-h-[42px] min-w-[42px] rounded-xl border border-white/10 bg-white/5 text-zinc-200 flex items-center justify-center hover:bg-white/10"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full transition-all duration-500 rounded-full"
          style={{
            width: `${pct}%`,
            backgroundColor: finished ? '#34d399' : 'var(--titan-primary)',
          }}
        />
      </div>

      <div className="flex items-center gap-1.5">
        {[45, 60, 90, 120].map((sec) => (
          <button
            key={sec}
            type="button"
            onClick={() => setPreset(sec)}
            className={`flex-1 min-h-[34px] rounded-lg text-xs font-mono-tabular font-medium border transition-colors ${
              duration === sec
                ? 'border-white/30 bg-white/15 text-white'
                : 'border-white/5 bg-black/30 text-zinc-400 hover:text-white'
            }`}
          >
            {sec}s
          </button>
        ))}
      </div>
    </div>
  );
};