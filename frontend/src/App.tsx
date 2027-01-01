import { useEffect, useState, type ReactNode } from 'react';
import { AuthGate } from './AuthGate';
import { Home } from './components/tabs/Home';
import './components/MemoryTimeline.css';
import './cloud.css';
import './gallery.css';
import './theme.css';
import { ThemeSwitch } from './components/ThemeSwitch';
import { useLive } from './hooks/useLive';
import { useMicrophone, VoiceContext } from './hooks/voiceContext';
import { VoiceDock } from './components/VoiceDock';
import { NashMark } from './components/NashMark';
import { useCapture } from './hooks/captureContext';
import { CaptureProvider } from './components/CaptureProvider';
import { noteRoute } from './lib/captureRoutes';

function TabLoadError({ draft, onHome }: { draft: string; onHome: () => void }) {
  const microphone = useMicrophone();
  const capture = useCapture();
  // Browsers can cache failed module requests. Never reload over a draft or a live microphone.
  return <p role="alert">
    No se pudo cargar la sección.{' '}
    {draft || microphone || capture.busy
      ? <>Termina de guardar tu nota o de hablar antes de recargar. <button onClick={onHome}>Volver al inicio</button></>
      : <button onClick={() => window.location.reload()}>Recargar Nash</button>}
  </p>;
}

function VoiceRuntime({ threadId, children }: { threadId: string; children: ReactNode }) {
  const capture = useCapture(); const live = useLive(threadId, capture.current.context);
  return <VoiceContext.Provider value={live}>{children}</VoiceContext.Provider>;
}
const destinations = [
  ['Inicio', 'IN'], ['Historial', 'HI'], ['Memoria', 'ME'], ['Día', 'DÍ'],
  ['Salud', 'SA'], ['Metas', 'MT'], ['Dinero', 'DN'], ['Ajustes', 'AJ'],
] as const;

function Workspace({ owner, logout, canInvite, firstVisit }: {
  owner: string; logout: () => Promise<void>; canInvite: boolean; firstVisit: boolean;
}) {
  const [exitFailed, setExitFailed] = useState(false);
  const [showTips, setShowTips] = useState(firstVisit);
  function profile() {
    navigate('Memoria');
    setSection(2);
  }
  const [tabs, setTabs] = useState<typeof import('./WorkspaceTabs') | null>();
  // Load the other sections after sign-in without blocking the diary or requesting their data.
  useEffect(() => {
    void import('./WorkspaceTabs').then(setTabs, () => setTabs(null));
  }, []);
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
  const fallback = tabs === null
    ? <TabLoadError draft={draft} onHome={() => navigate('Inicio')} />
    : <p role="status">Cargando…</p>;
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
      {page === 'Inicio' && <Home text={draft} setText={setDraft} tips={showTips} dismiss={() => setShowTips(false)} profile={profile} />}
      {!home && page !== 'Ajustes' && (tabs
        ? <tabs.WorkspaceTabs key={page} page={page} section={section} setSection={setSection} />
        : fallback)}
      {page === 'Ajustes' && <section className="cloud-settings">
        <h1>Ajustes</h1>
        <p>Personaliza cómo te responde Nash y revisa tu zona horaria. Puedes dejar los demás datos en blanco.</p>
        <button onClick={profile}>Editar Sobre mí</button>
        <p>Al anotar se conserva la grabación. Al conversar se guarda la transcripción y se descarta el audio. Las notas pendientes pueden quedar en este dispositivo.</p>
        <p>Nash procesa información con servicios de IA. Los recordatorios aparecen al consultar Nash, sin notificaciones al teléfono.</p>
        <p><a href="/assets/privacidad-v2.html" target="_blank" rel="noreferrer">Privacidad</a> · <a href="/assets/condiciones-v2.html" target="_blank" rel="noreferrer">Condiciones</a></p>
        <button onClick={() => void logout().catch(() => setExitFailed(true))}>Cerrar sesión</button>
        {exitFailed && <p role="alert">No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.</p>}
        {canInvite && (tabs ? <tabs.Invitations /> : fallback)}
        {canInvite && <details onToggle={event => setDebug(event.currentTarget.open)}><summary>Diagnóstico</summary>{debug && (tabs ? <tabs.Dev /> : fallback)}</details>}
      </section>}
    </main>
    <VoiceDock home={home} sectionReady={home || page === 'Ajustes' || !!tabs} />
  </div></VoiceRuntime></CaptureProvider>;
}
export default function App() { return <AuthGate>{(owner, logout, canInvite, firstVisit) => <Workspace owner={owner} logout={logout} canInvite={canInvite} firstVisit={firstVisit} />}</AuthGate>; }
