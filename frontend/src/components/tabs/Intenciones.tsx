import { useCallback, useEffect, useState } from 'react';
import { jsonRequest } from '../../cloudFetch';
type Intention = { id: string; text: string; mode: string; recurrence: string; status: string; deadline: string | null; reminder_at: string | null; duration_minutes: number | null; goal_id: number | null; revision: number; reason: string; habit: number; preferred_time: string | null; urgency: string | null };
export function Intenciones() {
  const [view, setView] = useState('open'); const [items, setItems] = useState<Intention[]>([]); const [error, setError] = useState('');
  const [undo, setUndo] = useState<string | null>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(async () => { try { const data = await jsonRequest<{ items: Intention[] }>(`/api/intents?view=${view}`); setItems(data.items); } catch (err) { setError(String(err)); } }, [view]);
  useEffect(() => { void load(); }, [load]);
  async function update(item: Intention, changes: Record<string, unknown>) {
    setBusy(true); setError('');
    try { await jsonRequest(`/api/intents/${item.id}`, { revision: item.revision, changes }, 'PATCH'); setUndo(item.id); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : 'No se pudo guardar.'); }
    finally { setBusy(false); }
  }
  return <section className="cloud-intents"><h1>Pendientes</h1>
    <label className="workspace-selector">Ver<select value={view} onChange={e => setView(e.target.value)}>{[['open','Todo'],['now','Ahora'],['urgent','Urgente'],['next_week','Próxima semana'],['reminders','Recordatorios']].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    {error && <p role="alert">{error}</p>}
    {undo && <p>Actualizado. <button disabled={busy} onClick={async () => { try { await jsonRequest(`/api/intents/${undo}/undo`, {}); setUndo(null); await load(); } catch (err) { setError(String(err)); } }}>Deshacer</button></p>}
    {!items.length && <p>No hay pendientes en esta vista.</p>}
    {items.map(item => <article className="cloud-intent" key={item.id}>
      <div className="cloud-intent-title"><button aria-label={`Completar: ${item.text}`} disabled={busy} onClick={() => void update(item, { status: 'done' })}>✓</button><p>{item.text}</p></div>
      <p className="cloud-muted">{item.reason}{item.duration_minutes ? ` · ${item.duration_minutes} min` : ''}</p>
      <details><summary>Detalles</summary><form onSubmit={event => {
        event.preventDefault(); const data = new FormData(event.currentTarget);
        void update(item, { text: data.get('text'), mode: data.get('mode'), recurrence: data.get('recurrence'), habit: data.get('habit') === 'on', preferred_time: data.get('preferred_time') || null, urgency: data.get('urgency') === 'on' ? 'explicit' : null, deadline: data.get('deadline') || null, reminder_at: data.get('reminder_at') || null, duration_minutes: data.get('duration_minutes') ? Number(data.get('duration_minutes')) : null, goal_id: data.get('goal_id') ? Number(data.get('goal_id')) : null, status: data.get('status') });
      }}>
        <label>Nota<textarea name="text" defaultValue={item.text} required /></label>
        <label>Tipo<select name="mode" defaultValue={item.mode}><option value="unknown">Por definir</option><option value="action">Acción</option><option value="search">Búsqueda</option><option value="choice">Elección</option></select></label>
        <label>Frecuencia<select name="recurrence" defaultValue={item.recurrence}><option value="unspecified">Sin especificar</option><option value="one_time">Una vez</option><option value="recurring">Recurrente</option></select></label>
        <label><input name="habit" type="checkbox" defaultChecked={Boolean(item.habit)} />Quiero formar un hábito</label><label><input name="urgency" type="checkbox" defaultChecked={item.urgency === 'explicit'} />Lo considero urgente</label><label>Momento preferido<input name="preferred_time" defaultValue={item.preferred_time || ''} /></label>
        <label>Fecha límite<input name="deadline" type="date" defaultValue={item.deadline || ''} /></label>
        <label>Recordar desde (hora de tu agenda)<input name="reminder_at" type="datetime-local" defaultValue={item.reminder_at?.slice(0,16) || ''} /></label>
        <label>Duración (minutos; vacío = desconocida)<input name="duration_minutes" type="number" min="1" max="1440" defaultValue={item.duration_minutes || ''} /></label>
        <label>Meta vinculada (ID de Metas)<input name="goal_id" type="number" min="1" defaultValue={item.goal_id || ''} /></label>
        <label>Estado<select name="status" defaultValue={item.status}><option value="inbox">Por revisar</option><option value="active">Activo</option><option value="waiting">En espera</option><option value="snoozed">Pospuesto</option><option value="cancelled">Cancelado</option><option value="archived">Archivado</option></select></label>
        <p>Los recordatorios aparecen aquí al consultarlos; todavía no envían notificaciones.</p><button disabled={busy}>Guardar cambios</button>
      </form></details>
    </article>)}
  </section>;
}
