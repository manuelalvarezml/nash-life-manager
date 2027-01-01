import { useState, type ReactNode } from 'react';
import { AuthGate } from './AuthGate';
import { Home } from './components/tabs/Home';
import { Historial } from './components/tabs/Historial';
import { PerfilConocimiento } from './components/tabs/PerfilConocimiento';
import { SobreMi } from './components/tabs/SobreMi';
import { Metas } from './components/tabs/Metas';
import { Cuerpo } from './components/tabs/Cuerpo';
import { Nutricion } from './components/tabs/Nutricion';
import { Dinero } from './components/tabs/Dinero';
import { Dev } from './components/tabs/Dev';
import { Agenda } from './components/tabs/Agenda';
import { Recuerdos } from './components/tabs/Recuerdos';
import { Actividad } from './components/tabs/Actividad';
import { Intenciones } from './components/tabs/Intenciones';
import { Tendencias } from './components/tabs/Tendencias';
import './cloud.css';
import './gallery.css';
import './theme.css';
import { ThemeSwitch } from './components/ThemeSwitch';
import { useLive } from './hooks/useLive';
import { VoiceContext } from './hooks/voiceContext';
import { VoiceDock } from './components/VoiceDock';
import { NashMark } from './components/NashMark';
import { useCapture } from './hooks/captureContext';
import { CaptureProvider } from './components/CaptureProvider';
import { noteRoute } from './lib/captureRoutes';

function Sections({ items, active, onChange }: { items: [string, ReactNode][]; active: number; onChange: (value: number) => void }) {
  return <><label className="workspace-selector">Sección<select value={active} onChange={event => onChange(Number(event.target.value))}>{items.map(([name], index) => <option key={name} value={index}>{name}</option>)}</select></label>{items[active][1]}</>;
}
function VoiceRuntime({ threadId, children }: { threadId: string; children: ReactNode }) {
  const capture = useCapture(); const live = useLive(threadId, capture.current.context);
  return <VoiceContext.Provider value={live}>{children}</VoiceContext.Provider>;
}
const destinations = [
  ['Inicio', 'IN'], ['Historial', 'HI'], ['Memoria', 'ME'], ['Día', 'DÍ'],
  ['Salud', 'SA'], ['Metas', 'MT'], ['Dinero', 'DN'], ['Ajustes', 'AJ'],
] as const;

function Workspace({ owner, logout }: { owner: string; logout: () => Promise<void> }) {
  const [page, setPage] = useState('Inicio'); const [menu, setMenu] = useState(false); const [debug, setDebug] = useState(false);
  const [threadId] = useState(() => { const key = `nash-thread:${owner}`; const value = localStorage.getItem(key) || crypto.randomUUID(); localStorage.setItem(key, value); return value; });
  const [section, setSection] = useState(0);
  const [draft, setDraft] = useState('');
  const contexts: Record<string, string[]> = { Inicio: ['general'], Historial: ['diary'], Memoria: ['memories', 'profile', 'profile', 'insights'], Día: ['intents', 'activity', 'agenda'], Salud: ['workout', 'nutrition'], Metas: ['goals'], Dinero: ['finance'], Ajustes: ['general'] };
  const context = contexts[page]?.[section] || contexts[page]?.[0] || 'general';
  const home = page === 'Inicio';
  function navigate(name: string) {
    setPage(name);
    setSection(0);
    setMenu(false);
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
  return <CaptureProvider owner={owner} fallback={noteRoute(context, page)}><VoiceRuntime threadId={threadId}>
  <div className={`cloud-shell ${home ? 'at-home' : ''} ${menu ? 'menu-open' : ''}`}
    onKeyDown={event => { if (event.key === 'Escape') setMenu(false); }}>
    {!home && <header className="cloud-header">
      <button onClick={() => navigate('Inicio')} aria-label="Inicio de Nash"><NashMark /></button>
      <ThemeSwitch />
      <button onClick={() => setMenu(!menu)} aria-expanded={menu} aria-controls="workspace-nav">{menu ? 'Cerrar ×' : 'Explorar +'}</button>
    </header>}
    {menu && <div className="rail-scrim" onClick={() => setMenu(false)} aria-hidden="true" />}
    <nav className="gallery-rail" id="workspace-nav" aria-label="Explorar Nash"
      onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setMenu(false); }}>
      <button className="rail-logo" onClick={() => navigate('Inicio')} aria-label="Inicio de Nash"><NashMark /></button>
      <button className="rail-toggle" aria-label={menu ? 'Cerrar menú' : 'Abrir menú'}
        aria-expanded={menu} aria-controls="rail-links" onClick={() => setMenu(!menu)}>
        <span aria-hidden="true" />
      </button>
      <div id="rail-links">
        {destinations.map(([name, short], index) =>
          <button key={name} onClick={() => navigate(name)} aria-label={name} title={name}
            aria-current={page === name ? 'page' : undefined}>
            <span className="rail-number">{String(index + 1).padStart(2, '0')}.</span>
            <span className="rail-name">{name}</span>
            <span className="rail-short">{short}</span>
          </button>
        )}
      </div>
    </nav>
    <main>
      {!home && <div className="workspace-bar"><span>{page} ({String(destinations.findIndex(([name]) => name === page) + 1).padStart(2, '0')})</span><ThemeSwitch /></div>}
      {page === 'Inicio' && <Home text={draft} setText={setDraft} />}
      {page === 'Historial' && <Historial />}
      {page === 'Memoria' && <Sections active={section} onChange={setSection} key="memory" items={[[ 'Recuerdos', <Recuerdos /> ],[ 'Lo que sabe', <PerfilConocimiento /> ],[ 'Sobre mí', <SobreMi /> ],[ 'Tendencias', <Tendencias /> ]]} />}
      {page === 'Día' && <Sections active={section} onChange={setSection} key="day" items={[[ 'Pendientes', <Intenciones /> ],[ 'Actividad', <Actividad /> ],[ 'Agenda', <Agenda /> ]]} />}
      {page === 'Salud' && <Sections active={section} onChange={setSection} key="health" items={[[ 'Cuerpo', <Cuerpo /> ],[ 'Nutrición', <Nutricion /> ]]} />}
      {page === 'Metas' && <Metas />}{page === 'Dinero' && <Dinero />}
      {page === 'Ajustes' && <section className="cloud-settings"><h1>Ajustes</h1><p>Voz: GPT-Live 1 · español e inglés.</p><p>Conversaciones: transcripción guardada, sin grabación de audio. Anotar conserva tus notas de voz.</p><p>Recordatorios disponibles al consultar Nash. La integración de tiempo y trabajo de Codex se añadirá después.</p><button onClick={() => void logout()}>Cerrar sesión</button><details onToggle={event => setDebug(event.currentTarget.open)}><summary>Diagnóstico</summary>{debug && <Dev />}</details></section>}
    </main>
    <VoiceDock home={home} />
  </div></VoiceRuntime></CaptureProvider>;
}
export default function App() { return <AuthGate>{(owner, logout) => <Workspace owner={owner} logout={logout} />}</AuthGate>; }
