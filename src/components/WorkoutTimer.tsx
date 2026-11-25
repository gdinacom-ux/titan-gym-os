import React, { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer, X } from 'lucide-react';

interface WorkoutTimerProps {
  initialSeconds?: number;
  exerciseName?: string;
  onClose?: () => void;
}

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // ignore audio block
  }
}

export const WorkoutTimer: React.FC<WorkoutTimerProps> = ({
  initialSeconds = 90,
  exerciseName,
  onClose,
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
  }, [initialSeconds]);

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
            navigator.vibrate([150, 80, 150, 80, 200]);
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
  const pct = duration > 0 ? ((duration - remaining) / duration) * 100 : 100;

  const setPreset = (sec: number) => {
    setDuration(sec);
    setRemaining(sec);
    setRunning(true);
    setFinished(false);
  };

  return (
    <div
      className="rounded-2xl border border-white/15 p-4 space-y-3"
      style={{ backgroundColor: 'var(--titan-surface)' }}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Timer className="w-4 h-4 shrink-0" style={{ color: 'var(--titan-primary)' }} />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">
              {finished ? 'Descanso completado — ¡Siguiente serie!' : 'Temporizador de descanso'}
            </p>
            {exerciseName && <p className="text-[11px] text-zinc-400 truncate">{exerciseName}</p>}
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar temporizador"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="font-mono-tabular text-4xl font-bold tracking-tight text-white">
          {formatted}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRunning((r) => !r)}
            aria-label={running ? 'Pausar descanso' : 'Reanudar descanso'}
            className="min-h-[48px] min-w-[48px] px-4 rounded-xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-1.5 transition-transform active:scale-[0.97]"
            style={{ backgroundColor: 'var(--titan-primary)' }}
          >
            {running ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            <span>{running ? 'Pausar' : 'Iniciar'}</span>
          </button>
          <button
            type="button"
            onClick={() => setPreset(duration)}
            aria-label="Reiniciar temporizador"
            className="min-h-[48px] min-w-[48px] rounded-xl border border-white/10 bg-white/5 text-zinc-200 flex items-center justify-center hover:bg-white/10"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full transition-all duration-500 rounded-full"
          style={{ width: `${pct}%`, backgroundColor: 'var(--titan-primary)' }}
        />
      </div>

      <div className="flex items-center gap-2">
        {[45, 60, 90, 120].map((sec) => (
          <button
            key={sec}
            type="button"
            onClick={() => setPreset(sec)}
            className={`flex-1 min-h-[40px] rounded-lg text-xs font-mono-tabular font-medium border transition-colors ${
              duration === sec
                ? 'border-white/30 bg-white/10 text-white'
                : 'border-white/5 bg-black/20 text-zinc-400 hover:text-white'
            }`}
          >
            {sec}s
          </button>
        ))}
      </div>
    </div>
  );
};
