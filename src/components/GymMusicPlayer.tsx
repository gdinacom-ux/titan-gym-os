import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Music,
  Pause,
  Play,
  Radio,
  Repeat,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useTitanStore } from '../store/useTitanStore';
import type { GymAudioTrack } from '../types/titan';

interface GymMusicPlayerProps {
  refreshTrigger?: number;
}

export const GymMusicPlayer: React.FC<GymMusicPlayerProps> = ({ refreshTrigger = 0 }) => {
  const apiFetch = useTitanStore((s) => s.apiFetch);
  const user = useTitanStore((s) => s.user);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [tracks, setTracks] = useState<GymAudioTrack[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [loopOne, setLoopOne] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [volume, setVolume] = useState<number>(0.85);
  const [expanded, setExpanded] = useState<boolean>(false);
  const [playbackError, setPlaybackError] = useState<string>('');

  const loadTracks = useCallback(async () => {
    if (!user) return;
    try {
      const data = await apiFetch<{ tracks?: GymAudioTrack[] }>('/api/audio-tracks');
      if (Array.isArray(data?.tracks)) {
        const activeOnly = data.tracks.filter((t) => t.isActive);
        setTracks(activeOnly);
      }
    } catch {
      // silent network failure
    }
  }, [apiFetch, user]);

  useEffect(() => {
    void loadTracks();
  }, [loadTracks, refreshTrigger]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const t of tracks) {
      if (t.category) set.add(t.category);
    }
    return ['ALL', ...Array.from(set)];
  }, [tracks]);

  const filteredTracks = useMemo(() => {
    if (selectedCategory === 'ALL') return tracks;
    return tracks.filter((t) => t.category === selectedCategory);
  }, [tracks, selectedCategory]);

  const activeTrack = filteredTracks[currentIndex] || filteredTracks[0] || null;

  useEffect(() => {
    if (currentIndex >= filteredTracks.length) {
      setCurrentIndex(0);
    }
  }, [filteredTracks.length, currentIndex]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = muted ? 0 : volume;
  }, [volume, muted]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !activeTrack) return;
    setPlaybackError('');
    el.src = activeTrack.audioUrl;
    if (isPlaying) {
      el.play().catch(() => {
        setIsPlaying(false);
        setPlaybackError('Toca Play o abre el enlace si es una playlist externa.');
      });
    }
  }, [activeTrack?.id, activeTrack?.audioUrl]);

  // Integración con botones físicos de parlantes Bluetooth y pantalla bloqueada (MediaSession API)
  useEffect(() => {
    if (!('mediaSession' in navigator) || !activeTrack) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: activeTrack.title,
        artist: activeTrack.artist || 'Titan Gym Motivation',
        album: activeTrack.category,
      });
      navigator.mediaSession.setActionHandler('play', () => {
        void audioRef.current?.play();
        setIsPlaying(true);
      });
      navigator.mediaSession.setActionHandler('pause', () => {
        audioRef.current?.pause();
        setIsPlaying(false);
      });
      navigator.mediaSession.setActionHandler('nexttrack', () => {
        if (filteredTracks.length > 0) {
          setCurrentIndex((prev) => (prev + 1) % filteredTracks.length);
          setIsPlaying(true);
        }
      });
      navigator.mediaSession.setActionHandler('previoustrack', () => {
        if (filteredTracks.length > 0) {
          setCurrentIndex((prev) => (prev - 1 + filteredTracks.length) % filteredTracks.length);
          setIsPlaying(true);
        }
      });
    } catch {
      // ignore unsupported mediaSession actions
    }
  }, [activeTrack, filteredTracks.length]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !activeTrack) return;
    setPlaybackError('');
    if (isPlaying) {
      el.pause();
      setIsPlaying(false);
    } else {
      try {
        await el.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
        setPlaybackError('No se pudo reproducir directo en el navegador. Si es una lista externa, ábrela con el ícono externo.');
      }
    }
  };

  const handleNext = () => {
    if (filteredTracks.length === 0) return;
    setCurrentIndex((prev) => (prev + 1) % filteredTracks.length);
    setIsPlaying(true);
  };

  const handlePrev = () => {
    if (filteredTracks.length === 0) return;
    setCurrentIndex((prev) => (prev - 1 + filteredTracks.length) % filteredTracks.length);
    setIsPlaying(true);
  };

  if (tracks.length === 0) return null;

  return (
    <>
      <audio
        ref={audioRef}
        loop={loopOne}
        preload="none"
        onEnded={() => {
          if (!loopOne) handleNext();
        }}
        onError={() => {
          setIsPlaying(false);
          setPlaybackError('Este enlace externo requiere abrirse en su app o el stream no responde.');
        }}
      />

      <div className="fixed bottom-20 left-3 sm:bottom-5 sm:left-5 z-40 max-w-[calc(100vw-1.5rem)] sm:w-80">
        {!expanded ? (
          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-zinc-950/90 backdrop-blur-md px-3 py-1.5 shadow-2xl">
            <button
              type="button"
              onClick={() => void togglePlay()}
              aria-label={isPlaying ? 'Pausar música' : 'Reproducir música'}
              className="w-8 h-8 rounded-full flex items-center justify-center text-zinc-950 shrink-0 transition-transform active:scale-95"
              style={{ backgroundColor: 'var(--titan-primary)' }}
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="flex-1 min-w-0 text-left pr-1"
            >
              <p className="text-[11px] font-bold text-white truncate">
                {activeTrack?.title || 'Música del Gym'}
              </p>
              <p className="text-[10px] text-zinc-400 truncate">
                {activeTrack?.category} · {filteredTracks.length} pista(s)
              </p>
            </button>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Siguiente pista"
              className="p-1.5 rounded-lg text-zinc-300 hover:text-white hover:bg-white/10"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-label="Expandir reproductor"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white"
            >
              <ChevronUp className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/15 bg-zinc-950/95 backdrop-blur-md p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'rgba(255,255,255,0.06)' }}
                >
                  <Music className="w-4 h-4" style={{ color: 'var(--titan-primary)' }} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-white truncate">
                    {activeTrack?.title || 'Música Motivacional'}
                  </p>
                  <p className="text-[10px] text-zinc-400 truncate">
                    {activeTrack?.artist || 'Audio del Gimnasio'}
                    {activeTrack?.bpm ? ` · ${activeTrack.bpm} BPM` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                aria-label="Minimizar reproductor"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>

            {categories.length > 2 && (
              <div className="flex items-center gap-1 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(cat);
                      setCurrentIndex(0);
                    }}
                    className={`px-2 py-1 rounded-lg text-[10px] font-semibold whitespace-nowrap border ${
                      selectedCategory === cat
                        ? 'text-zinc-950 border-transparent'
                        : 'text-zinc-300 border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                    style={selectedCategory === cat ? { backgroundColor: 'var(--titan-primary)' } : undefined}
                  >
                    {cat === 'ALL' ? 'Todas' : cat}
                  </button>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLoopOne((v) => !v)}
                title="Repetir pista actual"
                className={`p-2 rounded-xl border text-xs ${
                  loopOne
                    ? 'border-amber-400/50 bg-amber-400/15 text-amber-300'
                    : 'border-white/10 text-zinc-400 hover:text-white'
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Pista anterior"
                  className="p-2 rounded-xl border border-white/10 text-zinc-200 hover:bg-white/10"
                >
                  <SkipBack className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void togglePlay()}
                  aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
                  className="w-10 h-10 rounded-full flex items-center justify-center text-zinc-950 font-bold shadow-lg"
                  style={{ backgroundColor: 'var(--titan-primary)' }}
                >
                  {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Siguiente pista"
                  className="p-2 rounded-xl border border-white/10 text-zinc-200 hover:bg-white/10"
                >
                  <SkipForward className="w-4 h-4" />
                </button>
              </div>

              {activeTrack?.sourceType === 'stream' ? (
                <a
                  href={activeTrack.audioUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Abrir enlace externo"
                  className="p-2 rounded-xl border border-white/10 text-zinc-300 hover:text-white hover:bg-white/10"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? 'Activar sonido' : 'Silenciar'}
                  className="p-2 rounded-xl border border-white/10 text-zinc-300 hover:text-white"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Volume2 className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  setMuted(false);
                  setVolume(parseFloat(e.target.value));
                }}
                aria-label="Volumen de música"
                className="w-full h-1.5 accent-amber-500"
              />
            </div>

            {playbackError && (
              <p className="text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
                {playbackError}
              </p>
            )}

            <div className="max-h-36 overflow-y-auto divide-y divide-white/5 border-t border-white/10 pt-1">
              {filteredTracks.map((tr, idx) => {
                const selected = activeTrack?.id === tr.id;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setIsPlaying(true);
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 text-left rounded-lg text-xs transition-colors ${
                      selected ? 'bg-white/10 text-white font-semibold' : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    <span className="truncate inline-flex items-center gap-1.5">
                      {tr.sourceType === 'stream' ? (
                        <Radio className="w-3 h-3 text-sky-400 shrink-0" />
                      ) : (
                        <Music className="w-3 h-3 text-amber-400 shrink-0" />
                      )}
                      <span className="truncate">{tr.title}</span>
                    </span>
                    <span className="text-[10px] text-zinc-400 shrink-0">{tr.category}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </>
  );
};