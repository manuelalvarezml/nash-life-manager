import { useState } from 'react';

export function AppleNotesAccess() {
  const [busy, setBusy] = useState(false);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');

  async function manage(revoke: boolean) {
    if (!window.confirm(revoke
      ? '¿Desconectar los atajos de Apple Notes?'
      : 'La nueva clave reemplaza la anterior en ambos atajos. ¿Continuar?')) return;
    setBusy(true);
    setMessage('');
    setToken('');
    try {
      const response = await fetch('/api/integrations/apple-notes/token', {
        method: revoke ? 'DELETE' : 'POST',
      });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (revoke && data.revoked) setMessage('Clave revocada.');
      else if (!revoke && data.token) setToken(data.token);
      else throw new Error();
    } catch {
      setMessage('No se pudo confirmar el cambio. Vuelve a intentarlo.');
    } finally {
      setBusy(false);
    }
  }

  return <details onToggle={event => { if (!event.currentTarget.open) setToken(''); }}>
    <summary>Apple Notes</summary>
    <p>La clave permite enviar notas y correcciones. Quien la tenga puede modificar registros mediante notas. No compartas tus atajos configurados.</p>
    <div className="nash-quiet-actions">
      <button type="button" className="nash-pill-action" disabled={busy} onClick={() => manage(false)}>Crear o renovar clave</button>
      <button type="button" className="nash-pill-action" disabled={busy} onClick={() => manage(true)}>Revocar clave</button>
    </div>
    {token && <p>Reemplaza PASTE_TOKEN_HERE en ambos atajos. Esta clave solo se muestra ahora.{' '}
      <input aria-label="Clave de Apple Notes" readOnly value={token} onFocus={event => event.target.select()} />
      <button type="button" className="nash-pill-action" onClick={async () => {
        try { await navigator.clipboard.writeText(token); setMessage('Clave copiada.'); }
        catch { setMessage('Selecciona y copia la clave manualmente.'); }
      }}>Copiar</button>
    </p>}
    <p role="status">{message}</p>
  </details>;
}
