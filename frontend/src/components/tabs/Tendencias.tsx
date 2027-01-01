import { useEffect, useState } from 'react';
import { jsonRequest } from '../../cloudFetch';
type Trends = { days: number; capture_count: number; observed_days: number; completed_in_period: number; goal_linked: number; status_counts: Record<string,number>; coverage_note: string; evidence: { id: string; text: string; goal_id: number }[]; activity?: { recorded_minutes: number; records: number; needs_review: number; note: string }; nutrition?: { records: number; days: number }; workouts?: number; open_total?: number };
export function Tendencias() {
  const [data,setData] = useState<Trends | null>(null); const [days,setDays] = useState(30); const [error,setError] = useState('');
  useEffect(() => { let cancelled = false; void jsonRequest<Trends>(`/api/insights?days=${days}`).then(value => { if (!cancelled) setData(value); }).catch(err => { if (!cancelled) setError(String(err)); }); return () => { cancelled = true; }; }, [days]);
  return <section className="cloud-trends"><h1>Tendencias</h1><label>Periodo<select value={days} onChange={e => setDays(Number(e.target.value))}><option value={7}>7 días</option><option value={30}>30 días</option><option value={90}>90 días</option></select></label>{error && <p role="alert">{error}</p>}
    {data && <><div className="cloud-metrics">{[[`${data.observed_days}/${data.days}`,'Días con registros'],[data.capture_count,'Notas capturadas'],[data.completed_in_period,'Pendientes completados'],[data.goal_linked,'Pendientes vinculados a metas']].map(([value,label]) => <article key={label}><strong>{value}</strong><span>{label}</span></article>)}</div>
      <details className="instrument-details"><summary>Actividad y salud</summary><div className="cloud-metrics">{[[data.activity?.recorded_minutes || 0,'Minutos registrados'],[data.nutrition?.records || 0,'Comidas registradas'],[data.workouts || 0,'Entrenamientos']].map(([value,label]) => <article key={label}><strong>{value}</strong><span>{label}</span></article>)}</div></details>
      <p>{data.coverage_note}</p>{data.activity && data.activity.records > 0 && <p>{data.activity.note}{data.activity.needs_review > 0 ? ` ${data.activity.needs_review} registros pendientes de revisar excluidos de los minutos.` : ''}</p>}<p>Estas cifras describen lo registrado. No estiman lo que aprendiste, leíste ni el resto de tu día.</p>
      <details className="instrument-details"><summary>Conexiones con tus metas</summary>{data.evidence.length ? data.evidence.map(item => <article key={item.id}><p>{item.text}</p><span>Meta #{item.goal_id} · vínculo que puedes corregir en Día</span></article>) : <p>Aún no hay suficientes vínculos confirmados para sacar conclusiones sobre tus metas.</p>}</details>
    </>}
  </section>;
}
