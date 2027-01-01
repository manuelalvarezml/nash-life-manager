import { useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { useVoice, useMicrophone } from '../../hooks/voiceContext';
import { useCapture } from '../../hooks/captureContext';
import { VoiceGlyph } from '../VoiceDock';
import garden from '../../assets/nash-thought-garden.webp';
import { ThemeSwitch } from '../ThemeSwitch';

export function Home({ text, setText, tips, dismiss, profile }: {
  text: string; setText: (value: string) => void; tips: boolean; dismiss: () => void; profile: () => void;
}) {
  const live = useVoice();
  const microphone = useMicrophone();
  const capture = useCapture();
  const [writing, setWriting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const talking = live.active || live.connecting || microphone === 'talk';
  const noting = microphone === 'note' || capture.busy;
  const date = new Intl.DateTimeFormat('es-PE', {
    weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date());

  useLayoutEffect(() => {
    const input = editor.current;
    if (!input || CSS.supports('field-sizing', 'content')) return;
    input.style.height = 'auto';
    input.style.height = input.scrollHeight + 'px';
  }, [writing, text]);

  useLayoutEffect(() => {
    const input = editor.current;
    const form = input?.form;
    if (!form) return;
    const viewport = window.visualViewport;
    function reveal() {
      if (document.activeElement === input) form?.scrollIntoView({ block: 'nearest' });
    }
    const observer = new ResizeObserver(reveal);
    observer.observe(form);
    viewport?.addEventListener('resize', reveal);
    return () => {
      observer.disconnect();
      viewport?.removeEventListener('resize', reveal);
    };
  }, [writing]);

  function closeEditor() {
    setWriting(false);
    trigger.current?.focus({ preventScroll: true });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || saving || noting || talking) return;
    setSaving(true);
    setFailed(false);
    try {
      await capture.textNote(text.trim());
      setText('');
      closeEditor();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return <section className="cloud-home">
    <header className="diary-bar">
      <span>Diario <span>(01)</span></span>
      <ThemeSwitch />
      <button ref={trigger} className="write-toggle" disabled={!writing && (noting || talking)}
        aria-expanded={writing} aria-controls="diary-note" onClick={() => setWriting(!writing)}>
        Escribir <span aria-hidden="true">+</span>
      </button>
    </header>
    <div className="diary-stage">
      <div className="diary-title">
        <span>{date}</span>
        {tips && !writing && !talking && !noting ? <div className="first-note">
          <h1>¿Qué tienes en mente?</h1>
          <p>Prueba con «Mañana tengo que llamar al taller». Puedes anotarlo o hablarlo con Nash.</p>
          <button onClick={profile}>Personalizar Nash</button>
          <button onClick={dismiss}>Entendido</button>
        </div> : <h1>Dime cómo<br />se siente<br />estar aquí<br />hoy.</h1>}
      </div>
      <div className="garden">
        <img src={garden} alt="" width="1080" height="1037" draggable="false" />
        <div className="garden-controls">
          <section className="note-panel" aria-label="Anotar" aria-disabled={talking} inert={talking}>
            <button className={capture.isRecording ? 'is-recording' : ''}
              onClick={() => void capture.toggle()} disabled={saving || talking || capture.busy || (noting && !capture.isRecording)}
              aria-label={capture.isRecording ? 'Terminar y guardar nota' : 'Grabar nota'}>
              <span className="record-symbol" aria-hidden="true" />
              {capture.busy ? 'Guardando' : capture.isRecording ? 'Guardar' : 'Anotar'}
            </button>
          </section>
          <section className="talk-panel" aria-label="Conversar" aria-disabled={noting} inert={noting}>
            <button disabled={saving || noting} aria-busy={live.connecting} onClick={() => { if (talking) live.stop(); else void live.start(); }}
              aria-label={talking ? 'Terminar conversación desde inicio' : 'Iniciar conversación'}>
              <VoiceGlyph recording={live.active} />
              {live.connecting ? 'Conectando…' : live.active ? 'Terminar' : 'Conversar'}
            </button>
          </section>
        </div>
      </div>
    </div>
    {writing && <form id="diary-note" className="diary-composer" aria-label="Escribir nota"
      onSubmit={submit} aria-busy={saving} onKeyDown={event => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') closeEditor();
        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }
      }}>
      <button type="button" aria-label="Cerrar editor" onClick={closeEditor}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M5 5l14 14M19 5 5 19" />
        </svg>
      </button>
      <textarea ref={editor} autoFocus aria-label="Nota" placeholder="Tu nota…" rows={1} value={text}
        readOnly={saving} onChange={event => setText(event.target.value)} />
      <button type="submit" aria-label={saving ? 'Guardando' : 'Guardar'} disabled={saving || noting || talking || !text.trim()}>
        <span>{saving ? 'Guardando…' : 'Guardar'}</span>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
          <path d="M12 20V4m-7 7 7-7 7 7" />
        </svg>
      </button>
      {failed && <p role="alert">No se pudo guardar. Inténtalo de nuevo.</p>}
    </form>}
  </section>;
}
