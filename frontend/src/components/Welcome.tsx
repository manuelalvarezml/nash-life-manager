import { useState, type FormEvent } from 'react';
import { jsonRequest } from '../cloudFetch';
import { basics, deviceZone, localDate, zoneChoices } from '../lib/profileBasics';

export function Welcome({ onReady, logout }: { onReady: () => void; logout: () => Promise<void> }) {
  const [zone, setZone] = useState(deviceZone);
  const [zones] = useState(() => zoneChoices(deviceZone()));
  const [city, setCity] = useState('');
  const [birth, setBirth] = useState('');
  const [personalize, setPersonalize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function start(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const data = basics(zone, personalize ? city : '', personalize ? birth : '');
      const result = await jsonRequest<{ ok: boolean }>('/api/profile/self', data, 'PATCH');
      if (!result.ok) throw new Error();
      onReady();
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) && cause.message
        ? cause.message : 'No se pudo guardar. Vuelve a intentarlo.');
    } finally {
      setBusy(false);
    }
  }

  return <form className="login-form welcome" onSubmit={start} aria-busy={busy}>
    <h1>Tu primer día</h1>
    <p><strong>Anotar</strong> guarda una nota de voz. Con <strong>Conversar</strong> puedes hablar con Nash y se guarda la transcripción.</p>
    <label>Zona horaria
      <select value={zone} onChange={e => setZone(e.target.value)} disabled={busy} required>
        {zones.map(name => <option value={name} key={name}>{name.replaceAll('_', ' ')}</option>)}
      </select>
    </label>
    <p>Nash usa esta hora para tus recordatorios.</p>
    <button className="welcome-more" type="button" disabled={busy} aria-expanded={personalize}
      onClick={() => { setPersonalize(!personalize); setError(''); }}>
      {personalize ? 'Omitir estos datos' : 'Añadir dos datos opcionales'} <span aria-hidden="true">{personalize ? '−' : '+'}</span>
    </button>
    {personalize && <>
      <label>Ciudad donde vives<input autoComplete="address-level2" maxLength={100} disabled={busy}
        value={city} onChange={e => setCity(e.target.value)} /></label>
      <label>Fecha de nacimiento<input type="date" autoComplete="bday" max={localDate(zone)} disabled={busy}
        value={birth} onChange={e => setBirth(e.target.value)} /></label>
      <p>La fecha ayuda a calcular tu edad y situar tus recuerdos.</p>
    </>}
    {error && <p role="alert">{error}</p>}
    <button type="submit" disabled={busy}>{busy ? 'Preparando tu diario…' : 'Empezar'} <span aria-hidden="true">→</span></button>
    <button type="button" className="login-link" disabled={busy} onClick={() => void logout().catch(() => setError('No se pudo cerrar la sesión.'))}>Cerrar sesión</button>
  </form>;
}
