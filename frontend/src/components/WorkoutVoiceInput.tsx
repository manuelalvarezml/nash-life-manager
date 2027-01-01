import { useEffect, useId, useRef, useState } from 'react';
import { useAudioRecorder } from '../hooks/useAudioRecorder';

interface WorkoutVoiceInputProps {
  onAudioReady: (blob: Blob) => Promise<void>;
  buttonLabel: string;
  statusLabel: string;
  onBusyChange?: (busy: boolean) => void;
}

function formatDuration(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${(seconds % 60).toString().padStart(2, '0')}`;
}

export function WorkoutVoiceInput({ onAudioReady, buttonLabel, statusLabel, onBusyChange }: WorkoutVoiceInputProps) {
  const { isRecording, duration, startRecording, stopRecording, error: recordingError } = useAudioRecorder();
  const [phase, setPhase] = useState<'idle' | 'starting' | 'stopping' | 'processing'>('idle');
  const [pendingAudio, setPendingAudio] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);
  const operationRef = useRef(false);
  const onBusyChangeRef = useRef(onBusyChange);
  const statusId = useId();
  const errorId = useId();
  const busy = isRecording || phase !== 'idle';

  useEffect(() => {
    onBusyChangeRef.current = onBusyChange;
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      onBusyChangeRef.current?.(false);
    };
  }, []);

  const processAudio = async (blob: Blob) => {
    setPendingAudio(blob);
    setPhase('processing');
    setError(null);
    try {
      await onAudioReady(blob);
      if (mountedRef.current) setPendingAudio(null);
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error && err.message
          ? err.message
          : 'No se pudo guardar. Tu audio sigue aquí; puedes reintentar.');
      }
    } finally {
      if (mountedRef.current) setPhase('idle');
    }
  };

  const handleClick = async () => {
    if (operationRef.current || phase !== 'idle') return;
    operationRef.current = true;
    setError(null);
    try {
      if (pendingAudio) {
        await processAudio(pendingAudio);
      } else if (isRecording) {
        setPhase('stopping');
        const { blob } = await stopRecording();
        if (!mountedRef.current) return;
        if (!blob.size) throw new Error('No se capturó audio. Vuelve a grabar tu mensaje.');
        await processAudio(blob);
      } else {
        setPhase('starting');
        await startRecording();
        if (mountedRef.current) setPhase('idle');
      }
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error && err.name === 'Error' && err.message
          ? err.message
          : 'No se pudo grabar. Revisa el permiso del micrófono y vuelve a intentarlo.');
        setPhase('idle');
      }
    } finally {
      operationRef.current = false;
    }
  };

  const processing = phase === 'stopping' || phase === 'processing';
  const label = phase === 'starting' ? 'Abriendo micrófono' : processing ? 'Guardando' : isRecording ? 'Terminar' : pendingAudio ? 'Reintentar' : buttonLabel;
  const status = phase === 'starting' ? 'Permite el acceso al micrófono'
    : processing ? 'Nash está organizando tu audio…'
    : isRecording ? `${formatDuration(duration)} · Pulsa para terminar`
    : pendingAudio ? 'Tu audio está listo para reintentar'
    : statusLabel;
  const visibleError = error || recordingError;

  return (
    <div className={`nash-mic-control nash-mic-control--body nash-workout-voice ${isRecording ? 'is-recording' : ''} ${phase !== 'idle' ? 'is-processing' : ''}`}>
      <button
        type="button"
        onClick={handleClick}
        disabled={phase !== 'idle'}
        className="nash-mic-button"
        aria-label={isRecording && phase === 'idle' ? 'Terminar grabación y guardar' : pendingAudio && phase === 'idle' ? 'Reintentar con el mismo audio' : label}
        aria-describedby={`${statusId}${visibleError ? ` ${errorId}` : ''}`}
      >
        {phase !== 'idle' ? <span className="nash-mic-spinner" aria-hidden="true" />
          : isRecording ? <span className="nash-stop-icon" aria-hidden="true" />
          : (
            <svg className="nash-mic-icon" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5z" />
              <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
            </svg>
          )}
        <span className="nash-mic-label">{label}</span>
      </button>
      <span id={statusId} className="nash-mic-status" role="status">{status}</span>
      {visibleError && <p id={errorId} className="nash-workout-voice-error" role="alert">{visibleError}</p>}
      {pendingAudio && !busy && (
        <div className="nash-workout-voice-actions">
          <button
            type="button"
            className="nash-workout-voice-discard"
            onClick={() => {
              setPendingAudio(null);
              setError(null);
            }}
          >
            Descartar audio
          </button>
        </div>
      )}
    </div>
  );
}
