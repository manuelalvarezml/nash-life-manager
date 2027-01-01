import { useRef, useState, type FormEvent } from 'react';
import { useVoice, useMicrophone } from '../../hooks/voiceContext';
import { useCapture } from '../../hooks/captureContext';
import { VoiceGlyph } from '../VoiceDock';
import garden from '../../assets/nash-thought-garden.webp';
import { ThemeSwitch } from '../ThemeSwitch';

export function Home() {
  const live = useVoice();
  const microphone = useMicrophone();
  const capture = useCapture();
  const [text, setText] = useState('');
  const composer = useRef<HTMLDialogElement>(null);
  const talking = live.active || live.connecting || microphone === 'talk';
  const noting = microphone === 'note' || capture.busy;
  const date = new Intl.DateTimeFormat('es-PE', {
    weekday: 'long', day: 'numeric', month: 'long',
  }).format(new Date());

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || noting || talking) return;
    await capture.textNote(text.trim());
    setText('');
    composer.current?.close();
  }

  return <section className="cloud-home">
    <header className="diary-bar">
      <span>Diario <span>(01)</span></span>
      <ThemeSwitch />
      <button disabled={noting || talking} onClick={() => composer.current?.showModal()} aria-haspopup="dialog">
        Escribir <span aria-hidden="true">+</span>
      </button>
    </header>
    <div className="diary-stage">
      <div className="diary-title">
        <span>{date}</span>
        <h1>Dime cómo<br />se siente<br />estar aquí<br />hoy.</h1>
      </div>
      <div className="garden">
        <img src={garden} alt="" width="1080" height="1037" draggable="false" />
        <div className="garden-controls">
          <section className="note-panel" aria-label="Anotar" aria-disabled={talking} inert={talking}>
            <button className={capture.isRecording ? 'is-recording' : ''}
              onClick={() => void capture.toggle()} disabled={talking || capture.busy || (noting && !capture.isRecording)}
              aria-label={capture.isRecording ? 'Terminar y guardar nota' : 'Grabar nota'}>
              <span className="record-symbol" aria-hidden="true" />
              {capture.busy ? 'Guardando' : capture.isRecording ? 'Guardar' : 'Anotar'}
            </button>
          </section>
          <section className="talk-panel" aria-label="Conversar" aria-disabled={noting} inert={noting}>
            <button disabled={noting} aria-busy={live.connecting} onClick={() => { if (talking) live.stop(); else void live.start(); }}
              aria-label={talking ? 'Terminar conversación desde inicio' : 'Iniciar conversación'}>
              <VoiceGlyph recording={live.active} />
              {live.connecting ? 'Conectando…' : live.active ? 'Terminar' : 'Conversar'}
            </button>
          </section>
        </div>
      </div>
    </div>
    <dialog className="diary-composer" ref={composer} aria-label="Escribir nota">
      <form onSubmit={submit}>
        <label>Escribir<textarea autoFocus value={text} onChange={event => setText(event.target.value)}
          aria-label="Nota" disabled={noting || talking} rows={5} /></label>
        <div>
          <button type="button" onClick={() => composer.current?.close()}>Cerrar</button>
          <button disabled={noting || talking || !text.trim()}>{capture.busy ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </dialog>
  </section>;
}
