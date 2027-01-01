import { useCallback, useEffect, useRef, useState } from 'react';
import { jsonRequest } from '../cloudFetch';
import { acquireMicrophone } from '../lib/microphone';

type Connection = { release: () => void; pc: RTCPeerConnection; stream?: MediaStream; audio: HTMLAudioElement; id?: string; channel: RTCDataChannel; timer?: number; contextQueue?: Promise<void> };
export function useLive(conversationId: string, context = 'general') {
  const ref = useRef<Connection | null>(null);
  const contextRef = useRef(context); const revisionRef = useRef(0);
  const [active, setActive] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState('');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [captions, setCaptions] = useState<{ role: string; text: string }[]>([]);
  const stop = useCallback(() => {
    const c = ref.current; ref.current = null;
    setActive(false); setConnecting(false);
    setAudioBlocked(false);
    if (!c) return;
    c.release();
    window.dispatchEvent(new Event('nash-data-changed'));
    if (c.timer) window.clearInterval(c.timer);
    c.stream?.getTracks().forEach(track => track.stop());
    if (c.channel.readyState === 'open') c.channel.send(JSON.stringify({ type: 'session.close', event_id: crypto.randomUUID() }));
    if (c.id) void fetch(`/api/live/${c.id}/close`, { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' }, keepalive: true }).catch(() => {});
    c.audio.pause(); c.audio.srcObject = null; c.pc.close();
  }, []);
  useEffect(() => {
    const hidden = () => { if (document.hidden) stop(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', stop);
    window.addEventListener('nash-stop-voice', stop);
    return () => { document.removeEventListener('visibilitychange', hidden); window.removeEventListener('pagehide', stop); window.removeEventListener('nash-stop-voice', stop); stop(); };
  }, [stop]);
  useEffect(() => {
    contextRef.current = context; const revision = ++revisionRef.current;
    const c = ref.current;
    if (!c?.id) return;
    c.stream?.getAudioTracks().forEach(track => { track.enabled = false; });
    c.contextQueue = (c.contextQueue || Promise.resolve()).then(async () => {
      if (ref.current !== c) return;
      await jsonRequest(`/api/live/${c.id}/heartbeat`, { context, context_revision: revision });
      if (ref.current === c && contextRef.current === context) c.stream?.getAudioTracks().forEach(track => { track.enabled = true; });
    }).catch(() => { if (ref.current === c) { setError('No se pudo actualizar el contexto. Vuelve a conectar.'); stop(); } });
  }, [context, stop]);
  const start = useCallback(async (purpose?: 'finance_review') => {
    if (ref.current) return;
    let release: () => void;
    try { release = acquireMicrophone('talk'); } catch (err) { setError(String(err)); return; }
    setConnecting(true); setError(''); setAudioBlocked(false); setCaptions([]);
    let connection: Connection | undefined;
    try {
      const pc = new RTCPeerConnection(); const audio = document.createElement('audio'); audio.autoplay = true;
      const channel = pc.createDataChannel('oai-events'); const c: Connection = { pc, audio, channel, release }; connection = c; ref.current = c;
      c.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (ref.current !== c) { c.stream.getTracks().forEach(track => track.stop()); return; }
      c.stream.getTracks().forEach(track => pc.addTrack(track, c.stream!));
      pc.ontrack = event => { if (ref.current !== c) return; audio.srcObject = event.streams[0] || new MediaStream([event.track]); void audio.play().catch(() => { if (ref.current === c) setAudioBlocked(true); }); };
      channel.onmessage = event => {
        if (ref.current !== c) return;
        const message = JSON.parse(event.data);
        if (message.type === 'session.started') { setActive(true); setConnecting(false); }
        if (message.type === 'session.closed') stop();
        if (message.type === 'error') setError('La conexión de voz informó un problema. Cierra y vuelve a intentar.');
        if (message.type === 'session.input_transcript.delta' || message.type === 'session.output_transcript.delta') {
          const role = message.type === 'session.input_transcript.delta' ? 'Tú' : 'Nash';
          setCaptions(old => {
            const rows = old.slice(); const last = rows.at(-1);
            if (last?.role === role) rows[rows.length - 1] = { role, text: last.text + message.delta };
            else rows.push({ role, text: message.delta });
            return rows;
          });
        }
      };
      pc.onconnectionstatechange = () => { if (ref.current === c && ['failed', 'disconnected'].includes(pc.connectionState)) { setError('Se perdió la conexión de voz.'); stop(); } };
      await pc.setLocalDescription(await pc.createOffer());
      if (pc.iceGatheringState !== 'complete') await new Promise<void>(resolve => { const timeout = window.setTimeout(resolve, 2500); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { window.clearTimeout(timeout); resolve(); } }); });
      if (ref.current !== c) return;
      const session = await jsonRequest<{ session_id: string; sdp: string }>('/api/live/session', { sdp: pc.localDescription?.sdp, conversation_id: conversationId, purpose, context: contextRef.current, context_revision: revisionRef.current });
      c.id = session.session_id;
      if (ref.current !== c) { void jsonRequest(`/api/live/${c.id}/close`, {}); return; }
      await jsonRequest(`/api/live/${c.id}/heartbeat`, { context: contextRef.current, context_revision: revisionRef.current });
      c.timer = window.setInterval(() => { void jsonRequest(`/api/live/${c.id}/heartbeat`, { context: contextRef.current, context_revision: revisionRef.current }).catch(() => { if (ref.current === c) stop(); }); }, 10000);
      let ready = false;
      for (let i = 0; i < 12; i++) {
        const status = await jsonRequest<{ status: string }>(`/api/live/${c.id}/status`);
        if (status.status === 'active') { ready = true; break; }
        if (ref.current !== c) return;
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      if (!ready) throw new Error('No se pudo preparar la conversación.');
      if (ref.current !== c) return;
      await pc.setRemoteDescription({ type: 'answer', sdp: session.sdp });
      if (ref.current !== c) return;
      setActive(true); setConnecting(false);
    } catch (err) {
      // An old permission/network promise may finish after the user starts another session.
      if (!connection || ref.current === connection) {
        setError(err instanceof Error ? err.message : 'No se pudo abrir el micrófono.'); stop();
      }
      release();
    }
  }, [conversationId, stop]);
  const resumeAudio = async () => { try { await ref.current?.audio.play(); setAudioBlocked(false); } catch { setError('No se pudo reproducir el audio. Revisa el volumen y el permiso.'); } };
  return { active, connecting, error, captions, start, stop, audioBlocked, resumeAudio };
}
