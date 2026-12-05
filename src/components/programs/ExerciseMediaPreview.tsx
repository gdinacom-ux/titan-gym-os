import React, { useEffect, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import type { Exercise } from '../../types/titan';

interface ExerciseMediaPreviewProps {
  exercise?: Pick<Exercise, 'name' | 'mediaUrl' | 'gifUrl' | 'mediaType'> | null;
  alt?: string;
  className?: string;
  compact?: boolean;
}

export const ExerciseMediaPreview: React.FC<ExerciseMediaPreviewProps> = ({
  exercise,
  alt,
  className = 'w-16 h-16 rounded-xl',
  compact = false,
}) => {
  const src = exercise?.gifUrl || exercise?.mediaUrl || '';
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const label = alt || exercise?.name || 'Ejercicio';
  const isVideo =
    exercise?.mediaType === 'video' || /\.(mp4|webm|mov)(\?.*)?$/i.test(src);

  return (
    <div
      className={`relative overflow-hidden border border-white/10 bg-black/50 flex items-center justify-center shrink-0 ${className}`}
    >
      {src && !failed ? (
        isVideo ? (
          <video
            src={src}
            autoPlay
            loop
            muted
            playsInline
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <img
            src={src}
            alt={label}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="w-full h-full object-cover"
          />
        )
      ) : (
        <div className="flex flex-col items-center justify-center gap-1 text-zinc-500 p-2 text-center">
          <Dumbbell className={compact ? 'w-4 h-4' : 'w-6 h-6'} />
          {!compact && <span className="text-[11px] leading-tight line-clamp-2">{label}</span>}
        </div>
      )}
    </div>
  );
};
