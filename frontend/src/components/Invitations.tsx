import { useCallback, useEffect, useState } from 'react';
import { jsonRequest } from '../cloudFetch';

type Guest = { id: string; email: string };
type Action = { action: 'invite'; email: string } | { action: 'resend' | 'revoke'; id: string };

export function Invitations() {
  const [guests, setGuests] = useState<Guest[]>();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const data = await jsonRequest<{ items: Guest[] }>('/api/invitations');
      setGuests(data.items);
    } catch {
      setError('No se pudieron cargar las invitaciones.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function change(body: Action) {
    if (busy) return;
    if (body.action === 'revoke' && !window.confirm('¿Retirar el acceso a esta cuenta? Sus datos se conservarán.')) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await jsonRequest('/api/invitations', body);
      setMessage(body.action === 'revoke' ? 'Acceso retirado.' : 'Invitación enviada. La contraseña temporal vence en siete días.');
      if (body.action === 'invite') setEmail('');
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof TypeError) ? cause.message : 'No se confirmó la operación.');
    } finally {
      await load();
      setBusy(false);
    }
  }

  return <section className="invitations">
    <h2>Invitar a Nash</h2>
    <p>Cada persona empieza con un diario vacío. Recibirá una contraseña temporal por correo y configurará una aplicación de autenticación.</p>
    <form onSubmit={event => { event.preventDefault(); void change({ action: 'invite', email: email.trim() }); }}>
      <label>Correo de la persona<input type="email" autoComplete="off" autoCapitalize="none" required maxLength={254}
        value={email} disabled={busy} onChange={event => setEmail(event.target.value)} /></label>
      <button type="submit" disabled={busy || !email.trim()}>Enviar invitación</button>
    </form>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error} <button disabled={busy} onClick={() => { setError(''); void load(); }}>Actualizar lista</button></p>}
    {guests?.map(guest => <div key={guest.id}>
      <span>{guest.email}</span>
      <button disabled={busy} onClick={() => void change({ action: 'resend', id: guest.id })}>Reenviar invitación</button>
      <button disabled={busy} onClick={() => void change({ action: 'revoke', id: guest.id })}>Retirar acceso</button>
    </div>)}
  </section>;
}
