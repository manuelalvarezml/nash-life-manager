import { useState, useRef, useCallback, useEffect } from 'react';
import { acquireMicrophone } from '../lib/microphone';

export interface RecordingResult {
  blob: Blob;
  durationSeconds: number;
}

interface UseAudioRecorderReturn {
  isRecording: boolean;
  duration: number;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<RecordingResult>;
  error: string | null;
}

interface RecordingSession {
  recorder: MediaRecorder;
  release: () => void;
  chunks: Blob[];
  startedAt: number;
  stoppedAt?: number;
  stopPromise?: Promise<RecordingResult>;
  resolve?: (result: RecordingResult) => void;
  reject?: (error: Error) => void;
}

function releaseRecorder(session: RecordingSession) {
  session.release();
  session.recorder.ondataavailable = null;
  session.recorder.onstop = null;
  session.recorder.onerror = null;
  if (session.recorder.state !== 'inactive') {
    try {
      session.recorder.stop();
    } catch {
      // Track cleanup must also run if the recorder has already stopped.
    }
  }
  session.recorder.stream.getTracks().forEach((track) => track.stop());
}

export function useAudioRecorder(options: { maxSeconds?: number; onAutoStop?: (result: RecordingResult) => void } = {}): UseAudioRecorderReturn {
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const sessionRef = useRef<RecordingSession | null>(null);
  const timerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const generationRef = useRef(0);
  const startingRef = useRef(false);
  const pendingRelease = useRef<(() => void) | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      generationRef.current += 1;
      startingRef.current = false;
      pendingRelease.current?.(); pendingRelease.current = null;
      clearTimer();
      const session = sessionRef.current;
      if (session) {
        if (optionsRef.current.onAutoStop && !session.stopPromise) {
          // Keep the final data/stop handlers alive long enough to persist the draft.
          session.stoppedAt = Date.now();
          if (session.recorder.state !== 'inactive') session.recorder.stop();
          session.recorder.stream.getTracks().forEach(track => track.stop());
        } else {
          sessionRef.current = null;
          releaseRecorder(session);
          session.reject?.(new DOMException('Grabación cancelada', 'AbortError'));
        }
      }
    };
  }, [clearTimer]);

  const startRecording = useCallback(async () => {
    if (startingRef.current || sessionRef.current) return;
    startingRef.current = true;
    const generation = ++generationRef.current;
    let stream: MediaStream | undefined;
    let release: (() => void) | undefined;

    try {
      setError(null);
      release = acquireMicrophone('note'); pendingRelease.current = release;
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
        throw new Error('Este navegador no permite grabar audio. Prueba con otro navegador.');
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      // Permission may resolve after navigation or an effect cleanup.
      if (!mountedRef.current || generation !== generationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        throw new DOMException('Grabación cancelada', 'AbortError');
      }

      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm']
        .find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = new MediaRecorder(stream, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64000 });
      const session: RecordingSession = { recorder, chunks: [], startedAt: Date.now(), release };
      pendingRelease.current = null;
      sessionRef.current = session;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) session.chunks.push(event.data);
      };
      recorder.onerror = () => {
        if (sessionRef.current !== session) return;
        const failure = new Error('La grabación se interrumpió. Vuelve a intentarlo.');
        sessionRef.current = null;
        clearTimer();
        releaseRecorder(session);
        if (mountedRef.current) {
          setIsRecording(false);
          setError(failure.message);
        }
        session.reject?.(failure);
      };
      recorder.onstop = () => {
        if (sessionRef.current !== session) return;
        sessionRef.current = null;
        clearTimer();
        releaseRecorder(session);
        if (mountedRef.current) {
          setIsRecording(false);
          if (!session.resolve && !optionsRef.current.onAutoStop) setError('La grabación se interrumpió. Vuelve a intentarlo.');
        }
        const result = {
          blob: new Blob(session.chunks, { type: recorder.mimeType }),
          durationSeconds: Math.max(0, Math.floor(((session.stoppedAt ?? Date.now()) - session.startedAt) / 1000)),
        };
        if (session.resolve) session.resolve(result);
        else optionsRef.current.onAutoStop?.(result);
      };

      recorder.start(1000);
      setIsRecording(true);
      setDuration(0);
      timerRef.current = window.setInterval(() => {
        const elapsed = Math.floor((Date.now() - session.startedAt) / 1000);
        setDuration(elapsed);
        if (optionsRef.current.maxSeconds && elapsed >= optionsRef.current.maxSeconds && recorder.state !== 'inactive') {
          session.stoppedAt = Date.now(); recorder.stop();
          recorder.stream.getTracks().forEach(track => track.stop());
        }
      }, 1000);
    } catch (err) {
      release?.(); pendingRelease.current = null;
      stream?.getTracks().forEach((track) => track.stop());
      if (mountedRef.current && generation === generationRef.current) {
        const session = sessionRef.current;
        sessionRef.current = null;
        if (session) releaseRecorder(session);
        clearTimer();
        setIsRecording(false);
        setError(err instanceof Error && err.name === 'Error'
          ? err.message
          : 'No se pudo acceder al micrófono. Revisa el permiso del navegador y vuelve a intentarlo.');
      }
      throw err;
    } finally {
      if (generation === generationRef.current) startingRef.current = false;
    }
  }, [clearTimer]);

  useEffect(() => {
    const preserve = () => {
      const session = sessionRef.current;
      if (document.hidden && optionsRef.current.onAutoStop && session && !session.stopPromise && session.recorder.state !== 'inactive') {
        session.stoppedAt = Date.now(); session.recorder.stop();
        session.recorder.stream.getTracks().forEach(track => track.stop());
      }
    };
    document.addEventListener('visibilitychange', preserve);
    return () => document.removeEventListener('visibilitychange', preserve);
  }, []);

  const stopRecording = useCallback((): Promise<RecordingResult> => {
    const session = sessionRef.current;
    if (!session) return Promise.resolve({ blob: new Blob(), durationSeconds: 0 });
    if (session.stopPromise) return session.stopPromise;

    clearTimer();
    session.stoppedAt = Date.now();
    session.stopPromise = new Promise<RecordingResult>((resolve, reject) => {
      session.resolve = resolve;
      session.reject = reject;
    });
    try {
      if (session.recorder.state !== 'inactive') {
        session.recorder.stop();
      }
      // stop() queues the final audio chunk; release the microphone immediately.
      session.recorder.stream.getTracks().forEach((track) => track.stop());
    } catch {
      const failure = new Error('No se pudo terminar la grabación. Vuelve a intentarlo.');
      sessionRef.current = null;
      releaseRecorder(session);
      if (mountedRef.current) {
        setIsRecording(false);
        setError(failure.message);
      }
      session.reject?.(failure);
    }
    return session.stopPromise;
  }, [clearTimer]);

  return { isRecording, duration, startRecording, stopRecording, error };
}
