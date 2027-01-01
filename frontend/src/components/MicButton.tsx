import { useState } from 'react';
import { useMicrophone } from '../hooks/voiceContext';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { uploadAudio, type SSEMessage } from '../api';

interface MicButtonProps {
  onTranscript?: (text: string) => void;
  onResponse?: (text: string) => void;
  onToolCalls?: (calls: SSEMessage['calls']) => void;
  onProcessing?: (processing: boolean) => void;
  onAudioReady?: (blob: Blob, durationSeconds: number) => Promise<void>;
  threadId?: string;
  variant?: 'diary' | 'nutrition' | 'body' | 'goals' | 'activity' | 'agenda';
  statusLabel?: string;
  buttonLabel?: string;
  compact?: boolean;
}

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function MicButton({
  onTranscript,
  onResponse,
  onToolCalls,
  onProcessing,
  onAudioReady,
  threadId,
  variant = 'diary',
  statusLabel = 'Pulsa y cuéntame',
  buttonLabel = 'Hablar',
  compact = false,
}: MicButtonProps) {
  const { isRecording, duration, startRecording, stopRecording, error } = useAudioRecorder();
  const microphone = useMicrophone();
  const [processing, setProcessing] = useState(false);

  const handleClick = async () => {
    if (processing) return;

    if (isRecording) {
      const { blob, durationSeconds } = await stopRecording();
      setProcessing(true);
      onProcessing?.(true);

      try {
        if (onAudioReady) {
          await onAudioReady(blob, durationSeconds);
          return;
        }

        if (!threadId) {
          throw new Error('Falta el identificador de conversación.');
        }
        const stream = await uploadAudio(blob, 'spontaneous', threadId, durationSeconds);
        const reader = stream.getReader();

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          if (value.type === 'transcript') onTranscript?.(value.text || '');
          if (value.type === 'response') onResponse?.(value.text || '');
          if (value.type === 'tools') onToolCalls?.(value.calls);
          if (value.type === 'diary') window.dispatchEvent(new Event('calendar-inbox-refresh'));
          if (value.type === 'error') onResponse?.(`Error: ${value.text}`);
        }
      } catch (err) {
        onResponse?.(`Error de conexión: ${err}`);
      } finally {
        setProcessing(false);
        onProcessing?.(false);
      }
    } else {
      try { await startRecording(); } catch (err) { onResponse?.(err instanceof Error ? err.message : 'No se pudo grabar.'); }
    }
  };

  return (
    <div className={`nash-mic-control nash-mic-control--${variant} ${compact ? 'is-compact' : ''} ${isRecording ? 'is-recording' : ''} ${processing ? 'is-processing' : ''}`}>
      <button
        onClick={handleClick}
        disabled={processing || (microphone !== null && !isRecording)}
        className="nash-mic-button"
        aria-label={isRecording ? 'Detener grabación' : processing ? 'Procesando entrada' : buttonLabel === 'Hablar' ? 'Empezar a hablar' : `${buttonLabel}: empezar a hablar`}
      >
        {processing ? (
          <span className="nash-mic-spinner" />
        ) : isRecording ? (
          <span className="nash-stop-icon" />
        ) : (
          <svg className="nash-mic-icon" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 14c1.66 0 3-1.34 3-3V5c0-1.66-1.34-3-3-3S9 3.34 9 5v6c0 1.66 1.34 3 3 3zm-1-9c0-.55.45-1 1-1s1 .45 1 1v6c0 .55-.45 1-1 1s-1-.45-1-1V5z" />
            <path d="M17 11c0 2.76-2.24 5-5 5s-5-2.24-5-5H5c0 3.53 2.61 6.43 6 6.92V21h2v-3.08c3.39-.49 6-3.39 6-6.92h-2z" />
          </svg>
        )}
        <span className="nash-mic-label">
          {processing ? 'Pensando' : isRecording ? 'Detener' : buttonLabel}
        </span>
      </button>

      <span className="nash-mic-status">
        {isRecording ? formatDuration(duration) : processing ? 'Ordenando contigo...' : statusLabel}
      </span>
      {error && (
        <span className="nash-mic-error">{error}</span>
      )}
    </div>
  );
}
