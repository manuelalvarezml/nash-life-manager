import { useCallback, useEffect, useState } from 'react';
import { fetchExpenses, fetchFinanceSummary, fetchFinanceIngestionStatus, fetchFinanceProfile, type ExpenseEntry, type FinanceSummary, type FinanceIngestionStatus } from '../../api';
import { jsonRequest } from '../../cloudFetch';
function money(amount: number, currency: string) { return new Intl.NumberFormat('es-PE', { style: 'currency', currency }).format(amount); }
function date(value: string) { const d = new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value}Z`); return d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }); }
function payment(value: string | null) { return ({ yape: 'Yape', plin: 'Plin', quick_transfer: 'Yape / Plin', cash: 'Efectivo', debit_card: 'Débito', credit_card: 'Crédito' } as Record<string, string>)[value || ''] || 'Movimiento'; }
export function Dinero() {
  const [currency, setCurrency] = useState('PEN'); const [month,setMonth] = useState(() => new Date().toLocaleDateString('sv-SE',{timeZone:'America/Lima'}).slice(0,7));
  const [summary, setSummary] = useState<FinanceSummary | null>(null);
  const [pending, setPending] = useState<ExpenseEntry[]>([]); const [history, setHistory] = useState<ExpenseEntry[]>([]);
  const [ingestion,setIngestion] = useState<FinanceIngestionStatus | null>(null); const [error,setError] = useState(''); const [syncing,setSyncing] = useState(false);
  const load = useCallback(async () => {
    try {
      const [s,p,h,i,profile] = await Promise.all([fetchFinanceSummary(month),fetchExpenses({status:'pending',limit:100}),fetchExpenses({status:'confirmed',limit:50}),fetchFinanceIngestionStatus(),fetchFinanceProfile()]);
      setCurrency(profile.profile?.currency || 'PEN'); setSummary(s.summary); setPending(p.expenses); setHistory(h.expenses); setIngestion(i); setError('');
    } catch { setError('No se pudo cargar Dinero.'); }
  },[month]);
  useEffect(() => { void load(); const refresh = () => { void load(); }; window.addEventListener('nash-data-changed',refresh); return () => window.removeEventListener('nash-data-changed',refresh); },[load]);
  async function sync() { setSyncing(true); setError(''); try { const data = await jsonRequest<{ok:boolean;error?:string}>('/api/finance/ingestion/sync',{}); if (!data.ok) throw new Error(data.error); await load(); } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo sincronizar.'); } finally { setSyncing(false); } }
  const mail=ingestion?.connection; const count=ingestion?.stats.pending || 0;
  return <section className="finance-page">
    <header className="finance-heading"><h1>Dinero</h1><label>Mes<input type="month" value={month} onChange={event => setMonth(event.target.value)} /></label></header>
    <div className="mail-connection"><div><strong>{mail?.provider === 'icloud' ? 'iCloud · BCP / Yape' : 'Correo bancario'}</strong><span>{mail?.configured ? mail.auto_sync ? `Automático · ${mail.sync_times?.join(' · ') || '4 veces al día'} (Lima)` : 'Sincronización manual' : 'Sin conexión en AWS'}</span>{mail?.last_sync_at && <small>Última sincronización: {date(mail.last_sync_at)} · {new Date(mail.last_sync_at).toLocaleTimeString('es-PE',{hour:'2-digit',minute:'2-digit'})}</small>}{mail?.last_error && <span role="alert">{mail.last_error}</span>}{!!mail?.last_result?.remaining && <small>{mail.last_result.remaining} mensajes por importar</small>}</div>{mail?.configured && <button disabled={syncing} onClick={() => void sync()}>{syncing ? 'Sincronizando…' : 'Sincronizar'}</button>}</div>
    {error && <p role="alert">{error} <button onClick={() => void load()}>Reintentar</button></p>}
    {!summary ? <p role="status">Cargando…</p> : <>
      <div className="finance-overview"><article className="balance-display"><span>Registrado · {month}</span><strong>{money(summary.total,currency)}</strong></article><article className="review-display"><span>Por clasificar</span><strong>{count}</strong></article></div>
      <section className="finance-categories"><h2>Categorías</h2>{summary.by_category.length ? summary.by_category.map((c,i) => <div key={c.code || i}><span>{c.name_es || 'Por clasificar'}</span><strong>{money(c.total,currency)}</strong></div>) : <p>Sin movimientos este mes.</p>}</section>
      <section className="finance-pending"><h2>Por clasificar · {count}</h2>{pending.slice(0,5).map(expense => <article className="expense-row" key={expense.id}><span>{payment(expense.payment_method)}<small>{date(expense.timestamp)}</small></span><strong>{money(expense.amount,currency)}</strong></article>)}{count>5 && <details><summary>Ver más</summary>{pending.slice(5).map(expense => <article className="expense-row" key={expense.id}><span>{payment(expense.payment_method)}<small>{date(expense.timestamp)}</small></span><strong>{money(expense.amount,currency)}</strong></article>)}</details>}</section>
      <details className="instrument-details"><summary>Historial · {history.length}</summary>{history.length ? history.map(expense => <article className="expense-row" key={expense.id}><span>{expense.category_name || 'Sin categoría'}<small>{date(expense.timestamp)} · {payment(expense.payment_method)}</small></span><strong>{money(expense.amount,currency)}</strong></article>) : <p>Sin movimientos confirmados.</p>}</details>
      {!!ingestion?.stats.unparsed_notifications && <p role="status">{ingestion.stats.unparsed_notifications} avisos sin importe identificado; no están incluidos en los gastos.</p>}
      <p className="finance-coverage">Solo movimientos registrados; incluye pendientes.</p>
    </>}
  </section>;
}
