import type { Draft } from '../lib/drafts';
import { useState } from 'react';
import { useCapture } from '../hooks/captureContext';
import { useMicrophone, useVoice } from '../hooks/voiceContext';

export function VoiceGlyph({ recording = false }: { recording?: boolean }) {
  return <span className={`voice-glyph ${recording ? 'is-moving' : ''}`} aria-hidden="true">{[1, 2, 3, 4, 5].map(i => <i key={i} />)}</span>;
}
function downloadDraft(draft: Draft) {
  const blob = draft.audio || new Blob([draft.text], {type:"text/plain"}); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = `nash-${draft.id}.${draft.audio ? draft.audio.type.includes("mp4") ? "m4a" : "webm" : "txt"}`; link.click(); window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function VoiceDock({ home, sectionReady }: { home: boolean; sectionReady: boolean }) {
  const capture = useCapture(); const live = useVoice(); const microphone = useMicrophone(); const [expanded, setExpanded] = useState(false);
  const running = live.active || live.connecting;
  // A section registers its capture destination on mount. Always allow stopping an existing session.
  const canRecord = sectionReady || capture.isRecording;
  const status = capture.error || capture.status;
  const showControls = !home || running || microphone || live.captions.length > 0;
  return <aside className={`voice-dock ${microphone || running ? 'in-use' : ''} ${running ? 'is-live' : ''}`} aria-label="Conversación global">
    {expanded && <div className="voice-dock-transcript" aria-label="Transcripción de la conversación">
      <header><span>Conversación</span><button onClick={() => setExpanded(false)} aria-label="Cerrar transcripción">×</button></header>
      {live.captions.length ? live.captions.map((c, i) => <p key={i}><strong>{c.role}</strong> {c.text}</p>) : null}
    </div>}
    {status && <p className="capture-status" role="status">{status}</p>}
    {capture.drafts.length > 0 && <details className="dock-drafts"><summary>Por guardar ({capture.drafts.length})</summary>{capture.drafts.map(draft => <div key={draft.id}><span>{draft.route?.label || 'Nota'} · {new Date(draft.created).toLocaleTimeString('es-PE', {hour:'2-digit',minute:'2-digit'})}</span><button disabled={!!microphone || capture.busy} onClick={() => void capture.upload(draft)}>Reintentar</button><button onClick={() => downloadDraft(draft)}>Descargar</button></div>)}</details>}
    {capture.pending.length > 0 && <details className="dock-drafts"><summary>Clasificación pendiente ({capture.pending.length})</summary>{capture.pending.map(item => <div key={item.id}><span>{item.transcript || 'Audio guardado'}</span><button disabled={!!microphone || capture.busy} onClick={() => void capture.retryCapture(item.id)}>Clasificar</button></div>)}</details>}
    {live.error && <p role="alert" className="voice-error">{live.error}</p>}
    {live.audioBlocked && <button onClick={() => void live.resumeAudio()}>Activar sonido</button>}
    {showControls && <div className="voice-dock-controls">
      <span className="voice-dock-label"><i />{live.connecting ? 'Conectando' : live.active ? 'Te escucho' : microphone === 'note' ? `${capture.duration}s / 3 min · ${capture.recordingTarget || capture.current.label}` : 'Nash está aquí'}</span>
      {!home && <>
        <button className="voice-note" disabled={!canRecord || running || capture.busy || (microphone === 'note' && !capture.isRecording)} onClick={() => void capture.toggle()} aria-label={capture.isRecording ? 'Guardar nota' : `Anotar en ${capture.current.label}`}><span className="dock-record-symbol" aria-hidden="true" />{capture.busy ? 'Guardando' : capture.isRecording ? 'Guardar' : 'Anotar'}</button>
        <button className="voice-main" disabled={(!sectionReady && !running) || microphone === 'note'} onClick={() => { if (running) live.stop(); else void live.start(); }} aria-label={running ? 'Terminar conversación' : 'Conversar con Nash'}><VoiceGlyph recording={live.active} />{running ? 'Terminar' : 'Conversar'}</button>
      </>}
      {(live.captions.length > 0 || running) && <button className="voice-transcript-button" onClick={() => setExpanded(!expanded)} aria-expanded={expanded} aria-label="Ver transcripción">Aa</button>}
    </div>}
  </aside>;
}
