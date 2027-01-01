import { createContext, useContext, useEffect, useRef, useState, useCallback } from 'react';
import { useAudioRecorder } from './useAudioRecorder';
import { acquireMicrophone } from '../lib/microphone';
import { readDrafts, saveDraft, deleteDraft, type Draft } from '../lib/drafts';
import { captureForm, captureRoutes, type CaptureRoute } from '../lib/captureRoutes';
type Target = { route: CaptureRoute; onResult?: (result: never) => void | Promise<void>; getOnResult?: () => Target['onResult'] };
type Captures = ReturnType<typeof useCaptures>;
export const CaptureContext = createContext<Captures | null>(null);
export function useCaptures(owner: string, fallback: CaptureRoute) {
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const targets = useRef(new Map<symbol, Target>()); const [target, setTarget] = useState<Target | null>(null);
  const current = target?.route || fallback;
  const frozen = useRef<Target | null>(null); const lock = useRef(false);
  const [recordingTarget, setRecordingTarget] = useState('');
  const [pending, setPending] = useState<{id:string;transcript:string}[]>([]);
  const [drafts, setDrafts] = useState<Draft[]>([]); const [busy, setBusy] = useState(false); const [status, setStatus] = useState('');
  const refresh = useCallback(async () => { setDrafts(await readDrafts(owner)); try { const response = await fetch('/api/captures'); if (response.ok) { const data = await response.json(); setPending(data.items.filter((row: {status:string}) => row.status === 'pending')); } } catch { /* Offline drafts remain available. */ } }, [owner]);
  useEffect(() => { void refresh(); }, [refresh]);
  const register = useCallback((key: symbol, value: Target) => {
    targets.current.set(key, value); setTarget(value);
    return () => { targets.current.delete(key); setTarget([...targets.current.values()].at(-1) || null); };
  }, []);
  async function upload(draft: Draft, callback?: Target['onResult']) {
    if (lock.current || !mounted.current) return;
    if (draft.audio && draft.audio.size > 4_000_000) { setStatus('Máximo 4 MB. El audio sigue guardado en este dispositivo.'); return; }
    const release = acquireMicrophone('note'); lock.current = true; setBusy(true); setStatus('Guardando…');
    try {
      const route = draft.route || captureRoutes.general;
      const response = await fetch(route.endpoint, { method: 'POST', headers: { 'X-Nash-Operation': draft.id }, body: captureForm(route, draft) });
      const data = await response.json();
      if (!response.ok || data.ok === false) throw new Error(data.detail || data.error || 'No se confirmó el guardado.');
      await deleteDraft(draft.id); setStatus(data.status === 'pending' ? 'Guardado. Clasificación pendiente.' : 'Guardado.');
      window.dispatchEvent(new CustomEvent('nash-capture-saved', { detail: { context: route.context, result: data } }));
      window.dispatchEvent(new Event('nash-data-changed')); window.dispatchEvent(new Event('calendar-inbox-refresh'));
      // UI refresh errors must never turn a committed write into a retry.
      try { await callback?.(data as never); } catch { /* Saved receipt remains authoritative. */ }
    } catch (error) { setStatus(`${error instanceof Error ? error.message : 'Sin conexión.'} La nota sigue en este dispositivo.`); }
    finally { release(); lock.current = false; setBusy(false); await refresh(); }
  }
  async function retain(audio: Blob, durationSeconds: number, submit: boolean) {
    if (!audio.size) { setStatus('No se capturó audio.'); return; }
    const selected = frozen.current || { route: current };
    const draft: Draft = { id: crypto.randomUUID(), owner, text: '', audio, durationSeconds, route: selected.route, created: Date.now() };
    await saveDraft(draft); await refresh();
    if (submit) await upload(draft, selected.onResult); else setStatus('Nota conservada en este dispositivo.');
  }
  const recorder = useAudioRecorder({ maxSeconds: 175, onAutoStop: result => { void retain(result.blob, result.durationSeconds, false).catch(() => setStatus('No se pudo conservar el audio. Revisa el almacenamiento.')); } });
  async function toggle() {
    if (lock.current) return;
    try {
      if (recorder.isRecording) { const result = await recorder.stopRecording(); await retain(result.blob, result.durationSeconds, true); }
      else { frozen.current = { route: current, onResult: target?.getOnResult?.() }; setRecordingTarget(current.label); setStatus(''); await recorder.startRecording(); }
    } catch (error) { setStatus(error instanceof Error ? error.message : 'No se pudo grabar.'); }
  }
  async function textNote(text: string) {
    const draft: Draft = { id: crypto.randomUUID(), owner, text, route: { context: current.context, label: current.label, endpoint: '/api/captures' }, created: Date.now() };
    await saveDraft(draft); await upload(draft);
  }
  async function retryCapture(id: string) {
    if (lock.current || !mounted.current) return;
    const release = acquireMicrophone('note'); lock.current = true; setBusy(true);
    try { const response = await fetch(`/api/captures/${id}/retry`, {method:'POST'}); const data = await response.json(); if (!response.ok) throw new Error(data.detail); setStatus(data.status === 'done' ? 'Clasificado.' : 'Sigue pendiente de clasificación.'); window.dispatchEvent(new Event('nash-data-changed')); }
    catch { setStatus('No se pudo clasificar. La nota sigue guardada.'); }
    finally { release(); lock.current = false; setBusy(false); await refresh(); }
  }
  return { ...recorder, busy, status, drafts, pending, retryCapture, current, recordingTarget, toggle, upload, textNote, register };
}
export function useCapture() { const value = useContext(CaptureContext); if (!value) throw new Error('Capture provider missing'); return value; }
export function useCaptureTarget<T>(route: CaptureRoute, onResult?: (result: T) => void | Promise<void>, enabled = true) {
  const { register } = useCapture(); const callback = useRef(onResult); const key = useRef(Symbol());
  useEffect(() => { callback.current = onResult; });
  const serialized = JSON.stringify(route);
  useEffect(() => enabled ? register(key.current, { route: JSON.parse(serialized), getOnResult: () => callback.current as Target['onResult'] }) : undefined, [register, serialized, enabled]);
}
export function useDataRefresh(refresh: () => unknown) {
  const latest = useRef(refresh); useEffect(() => { latest.current = refresh; });
  useEffect(() => { const run = () => { void latest.current(); }; window.addEventListener('nash-data-changed', run); return () => window.removeEventListener('nash-data-changed', run); }, []);
}
