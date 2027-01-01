import { useId, useRef, useState } from 'react';

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—';
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}m ${r}s`;
}

interface AudioPlayerRowProps {
  src: string;
  recordedDurationS: number | null | undefined;
}

export function AudioPlayerRow({ src, recordedDurationS }: AudioPlayerRowProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const seekId = useId();
  const [metaDuration, setMetaDuration] = useState<number | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState('');

  const effective =
    recordedDurationS != null && recordedDurationS > 0
      ? recordedDurationS
      : metaDuration != null && metaDuration > 0 && Number.isFinite(metaDuration)
        ? metaDuration
        : null;

  const togglePlayback = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setError('');
    if (playing) {
      audio.pause();
      return;
    }
    try {
      await audio.play();
    } catch {
      setError('No se pudo reproducir el audio. Inténtalo otra vez.');
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-3 rounded-2xl border border-[var(--nash-border)] bg-[var(--nash-surface)] p-4 text-lg [overflow-wrap:anywhere]">
      <audio
        ref={audioRef}
        src={src}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onError={() => setError('Este audio no está disponible.')}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (d && Number.isFinite(d)) setMetaDuration(d);
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void togglePlayback()}
          className="min-h-12 cursor-pointer rounded-full bg-[var(--nash-accent-soft)] px-4 py-2 font-medium text-[var(--nash-text)]"
          aria-label={playing ? 'Pausar audio' : 'Reproducir audio'}
        >
          {playing ? 'Ⅱ Pausar' : '▶ Escuchar'}
        </button>
        <p className="text-[var(--nash-text-muted)]">
          {currentTime > 0 ? formatDuration(currentTime) : '0s'} / {effective != null ? formatDuration(effective) : 'Duración pendiente'}
        </p>
      </div>
      <div className="space-y-1">
        <label htmlFor={seekId} className="block text-[var(--nash-text-muted)]">Posición del audio</label>
        <input
          id={seekId}
          type="range"
          min={0}
          max={effective || 1}
          step={0.1}
          value={Math.min(currentTime, effective || 0)}
          disabled={!effective}
          aria-valuetext={`${currentTime > 0 ? formatDuration(currentTime) : '0 segundos'} de ${effective ? formatDuration(effective) : 'duración pendiente'}`}
          onChange={(event) => {
            const nextTime = Number(event.target.value);
            if (audioRef.current) audioRef.current.currentTime = nextTime;
            setCurrentTime(nextTime);
          }}
          className="block min-h-8 min-w-0 w-full cursor-pointer accent-[var(--nash-accent)] disabled:cursor-default"
        />
      </div>
      {error && <p role="alert" className="text-[var(--nash-error)]">{error}</p>}
    </div>
  );
}
