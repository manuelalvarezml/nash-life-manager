import { useCallback, useEffect, useState } from 'react';
import {
  deleteMemory,
  fetchMemories,
  patchMemory,
  uploadMemoryAudio,
  type StructuredMemory,
} from '../../api';
import { useCaptureTarget, useDataRefresh } from '../../hooks/captureContext';
import { captureRoutes } from '../../lib/captureRoutes';
import { MemoryTimeline } from '../MemoryTimeline';

interface MemoryDraft {
  title: string;
  raw_transcript: string;
  occurred_year_start: string;
  occurred_year_end: string;
  occurred_date: string;
  date_reference: string;
  age_start: string;
  age_end: string;
  place_name: string;
  people: string;
  themes: string;
  emotional_valence: string;
  memory_type: string;
  significance: string;
  importance_score: string;
  importance_reason: string;
  sensory_details: string;
  notes: string;
  user_verified: boolean;
}

const EMPTY_DRAFT: MemoryDraft = {
  title: '',
  raw_transcript: '',
  occurred_year_start: '',
  occurred_year_end: '',
  occurred_date: '',
  date_reference: '',
  age_start: '',
  age_end: '',
  place_name: '',
  people: '',
  themes: '',
  emotional_valence: '',
  memory_type: '',
  significance: '',
  importance_score: '',
  importance_reason: '',
  sensory_details: '',
  notes: '',
  user_verified: false,
};

function memoryToDraft(memory: StructuredMemory): MemoryDraft {
  return {
    title: memory.title || memory.topic || '',
    raw_transcript: memory.raw_transcript || '',
    occurred_year_start: memory.occurred_year_start?.toString() || '',
    occurred_year_end: memory.occurred_year_end?.toString() || '',
    occurred_date: memory.occurred_date || '',
    date_reference: memory.date_reference || '',
    age_start: memory.age_start?.toString() || '',
    age_end: memory.age_end?.toString() || '',
    place_name: memory.place_name || '',
    people: (memory.people || []).join(', '),
    themes: (memory.themes || []).join(', '),
    emotional_valence: memory.emotional_valence || '',
    memory_type: memory.memory_type || '',
    significance: memory.significance?.toString() || '',
    importance_score: memory.importance_score?.toString() || '',
    importance_reason: memory.importance_reason || '',
    sensory_details: memory.sensory_details || '',
    notes: memory.notes || '',
    user_verified: Boolean(memory.user_verified),
  };
}

function draftPayload(draft: MemoryDraft): Partial<StructuredMemory> {
  const numberOrNull = (value: string) => value.trim() ? Number(value) : null;
  return {
    title: draft.title.trim(),
    raw_transcript: draft.raw_transcript.trim(),
    occurred_year_start: numberOrNull(draft.occurred_year_start),
    occurred_year_end: numberOrNull(draft.occurred_year_end),
    occurred_date: draft.occurred_date || null,
    age_start: numberOrNull(draft.age_start),
    age_end: numberOrNull(draft.age_end),
    place_name: draft.place_name.trim() || null,
    people: draft.people.split(',').map((value) => value.trim()).filter(Boolean),
    themes: draft.themes.split(',').map((value) => value.trim()).filter(Boolean),
    emotional_valence: draft.emotional_valence || null,
    memory_type: draft.memory_type || null,
    significance: numberOrNull(draft.significance),
    importance_score: numberOrNull(draft.importance_score),
    sensory_details: draft.sensory_details.trim() || null,
    notes: draft.notes.trim() || null,
    user_verified: draft.user_verified ? 1 : 0,
  };
}

function yearsLabel(memory: StructuredMemory): string {
  if (memory.occurred_date) {
    const day = new Date(`${memory.occurred_date}T12:00:00Z`);
    if (!Number.isNaN(day.getTime())) {
      return day.toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
    }
  }
  if (memory.occurred_year_start && memory.occurred_year_end && memory.occurred_year_start !== memory.occurred_year_end) {
    return `${memory.occurred_year_start}-${memory.occurred_year_end}`;
  }
  return memory.occurred_year_start?.toString() || memory.occurred_year_end?.toString() || 'Sin fecha';
}

function ageLabel(memory: StructuredMemory): string {
  if (memory.age_start != null && memory.age_end != null && memory.age_start !== memory.age_end) {
    return `${memory.age_start}-${memory.age_end} años`;
  }
  return memory.age_start != null ? `${memory.age_start} años` : 'Edad incierta';
}

export function Recuerdos() {
  const [memories, setMemories] = useState<StructuredMemory[]>([]);
  const [search, setSearch] = useState('');
  const [timelineContext, setTimelineContext] = useState<{ birthDate: string; today: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<MemoryDraft>(EMPTY_DRAFT);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [transcript, setTranscript] = useState('');
  const [saving, setSaving] = useState(false);

  const loadMemories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchMemories();
      setMemories(data.memories || []);
      setTimelineContext(data.birth_date ? { birthDate: data.birth_date, today: data.today } : null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron cargar los recuerdos.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMemories();
  }, [loadMemories]);

  const searchText = search.trim().toLocaleLowerCase('es');
  const filteredMemories = memories.filter((memory) => !searchText || [
    memory.title, memory.topic, memory.raw_transcript, memory.place_name,
    ...(memory.people || []), ...(memory.themes || []),
  ].filter(Boolean).join(' ').toLocaleLowerCase('es').includes(searchText));

  const openEditor = (memory: StructuredMemory) => {
    setError('');
    setEditingId(memory.id);
    setDraft(memoryToDraft(memory));
  };

  const saveMemory = async () => {
    if (editingId === null || saving) return;
    if (!draft.title.trim() && !draft.raw_transcript.trim()) {
      setError('Escribe al menos un título o el contenido del recuerdo.');
      return;
    }
    const score = Number(draft.importance_score);
    if (draft.importance_score.trim() && (!Number.isInteger(score) || score < 0 || score > 10)) {
      setError('La relevancia debe ser un número entero entre 0 y 10.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const result = await patchMemory(editingId, draftPayload(draft));
      if (!result.ok) throw new Error(result.error || 'No se pudo guardar el recuerdo.');
      setEditingId(null);
      setNotice(draft.importance_score.trim() && score < 7
        ? 'Cambios guardados. Este recuerdo queda oculto por tener una relevancia menor de 7/10.'
        : 'Recuerdo actualizado.');
      await loadMemories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el recuerdo.');
    } finally {
      setSaving(false);
    }
  };

  const handleMemoryAudio = async (result: Awaited<ReturnType<typeof uploadMemoryAudio>>) => {
    setError('');
    setNotice('');
    setTranscript('');
    try {

      if (!result.ok) throw new Error(result.error || 'No se pudo procesar el recuerdo.');
      setTranscript(result.transcript || '');
      const saved = result.saved_count ?? result.memories?.length ?? 0;
      const suppressed = result.suppressed_count ?? 0;
      if (saved > 0) {
        setNotice(`${saved === 1 ? 'Guardamos 1 recuerdo importante' : `Guardamos ${saved} recuerdos importantes`}.${suppressed > 0 ? ` ${suppressed === 1 ? 'Otro recuerdo quedó oculto' : `${suppressed} recuerdos quedaron ocultos`} por tener una relevancia menor de 7/10.` : ''}`);
        setSearch('');
        setArchiveOpen(true);
        await loadMemories();
      } else if (suppressed > 0) {
        setNotice('Este relato obtuvo una relevancia menor de 7/10 y quedó oculto. Tu archivo conserva los momentos importantes de tu vida.');
      } else {
        setNotice(result.transcript
          ? 'No encontramos un recuerdo importante para guardar. Puedes contar un momento que haya marcado tu vida.'
          : 'No se escuchó un relato. Vuelve a grabar cuando estés listo.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar el recuerdo.');
    }
  };

  const removeMemory = async (memory: StructuredMemory) => {
    if (!window.confirm(`Eliminar "${memory.title || memory.topic}"? Esta accion no se puede deshacer desde la app.`)) return;
    try {
      const result = await deleteMemory(memory.id);
      if (!result.ok) throw new Error('No se pudo eliminar el recuerdo.');
      await loadMemories();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo eliminar el recuerdo.');
    }
  };

  useCaptureTarget(captureRoutes.memories, handleMemoryAudio);
  useDataRefresh(loadMemories);
  return (
    <div className="nash-quiet-page nash-memory-page">
      <section className="nash-memory-landing">
        <div className="nash-quiet-hero nash-quiet-hero--memory">
          <div>

            <h1>Recuerdos</h1>
          </div>
          <div className="nash-quiet-actions items-start">
            <button onClick={() => setArchiveOpen(true)} className="nash-pill-action is-primary">Abrir archivo</button>
          </div>
          <details className="memory-criteria"><summary>Qué se conserva</summary><p>Momentos con relevancia de 7/10 o más. Puedes revisarlos y corregirlos en el archivo.</p></details>
        </div>
        <div className="nash-memory-stats">
          <div>
            <p className="text-4xl font-semibold text-[var(--nash-prussian)]">{memories.length}</p>
            <p>guardados</p>
          </div>
          <div>
            <p className="text-4xl font-semibold text-[var(--nash-teal)]">{memories.filter((memory) => memory.user_verified).length}</p>
            <p>revisados</p>
          </div>
        </div>
      </section>

      {error && editingId === null && <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-[var(--nash-error)]">{error}</div>}
      {notice && <div role="status" className="rounded-2xl border border-[var(--nash-border)] bg-[var(--nash-surface)] px-5 py-4 text-lg">{notice}</div>}
      {transcript && <details className="rounded-2xl border border-[var(--nash-border)] px-5 py-4 text-lg"><summary className="cursor-pointer font-semibold">Lo que contaste</summary><p className="mt-3 whitespace-pre-wrap leading-relaxed text-[var(--nash-text-muted)]">{transcript}</p></details>}

      {timelineContext && <details className="instrument-details" onToggle={event => setTimelineOpen(event.currentTarget.open)}><summary>Línea de vida</summary>{timelineOpen && <MemoryTimeline memories={memories} birthDate={timelineContext.birthDate} today={timelineContext.today} onEditMemory={openEditor} />}</details>}
      {!loading && !error && !timelineContext && <details className="instrument-details"><summary>Línea de vida</summary><p>Añade tu fecha de nacimiento en Sobre mí para ver la línea de vida.</p></details>}
      {loading && !timelineContext && <p role="status">Preparando tu línea de vida…</p>}

      {archiveOpen && (
        <section className="nash-memory-archive">
          <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[var(--nash-border)] p-5">
            <div>
              <h2 className="text-xl font-semibold text-[var(--nash-prussian)]">Presente hacia el pasado</h2>
            </div>
            <div className="flex gap-2">
              <form onSubmit={(event) => event.preventDefault()} className="flex gap-2">
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar lugar, persona, tema..." className="w-full md:w-72 rounded-xl border border-[var(--nash-border)] px-4 py-2 text-lg" />
                <button className="rounded-xl bg-[var(--nash-prussian)] px-4 py-2 text-lg font-semibold text-white cursor-pointer">Buscar</button>
              </form>
              <button onClick={() => setArchiveOpen(false)} className="rounded-xl px-3 text-[var(--nash-text-muted)] cursor-pointer">Cerrar</button>
            </div>
          </header>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[1050px] border-collapse text-left">
              <thead className="bg-[var(--nash-bg)] text-lg uppercase tracking-wider text-[var(--nash-text-muted)]">
                <tr>
                  <th className="px-5 py-4">Fecha / edad</th>
                  <th className="px-5 py-4">Recuerdo</th>
                  <th className="px-5 py-4">Lugar</th>
                  <th className="px-5 py-4">Personas y temas</th>
                  <th className="px-5 py-4">Lectura</th>
                  <th className="px-5 py-4">Estado</th>
                  <th className="px-5 py-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nash-border)]">
                {filteredMemories.map((memory) => (
                  <tr key={memory.id} className="align-top hover:bg-[var(--nash-bg)]/60">
                    <td className="px-5 py-5 whitespace-nowrap">
                      <p className="font-semibold text-[var(--nash-prussian)]">{yearsLabel(memory)}</p>
                      <p className="mt-1 text-lg text-[var(--nash-text-muted)]">{ageLabel(memory)}</p>
                      {memory.date_reference && <p className="mt-2 text-lg text-[var(--nash-text-muted)]">«{memory.date_reference}»</p>}
                    </td>
                    <td className="px-5 py-5 max-w-md">
                      <p className="font-semibold">{memory.title || memory.topic}</p>
                      <p className="mt-1 text-lg leading-relaxed text-[var(--nash-text-muted)] line-clamp-3">{memory.raw_transcript}</p>
                      {memory.sensory_details && <p className="mt-2 text-lg italic text-[var(--nash-wine)]">Detalle: {memory.sensory_details}</p>}
                    </td>
                    <td className="px-5 py-5 text-lg">{memory.place_name || '—'}</td>
                    <td className="px-5 py-5 max-w-xs">
                      <p className="text-lg">{memory.people?.join(', ') || '—'}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {memory.themes?.map((theme) => <span key={theme} className="rounded-full bg-[var(--nash-prussian-soft)] px-2 py-1 text-lg text-[var(--nash-prussian)]">{theme}</span>)}
                      </div>
                    </td>
                    <td className="px-5 py-5 text-lg">
                      <p>{memory.memory_type || 'tipo abierto'}</p>
                      <p className="mt-1 text-lg text-[var(--nash-text-muted)]">{memory.emotional_valence || 'emoción abierta'}</p>
                      <p className="mt-2 font-semibold text-[var(--nash-wine)]">{memory.importance_score != null ? `Relevancia ${memory.importance_score}/10` : 'Relevancia por evaluar'}</p>
                      {memory.importance_reason && <p className="mt-1 text-lg leading-relaxed text-[var(--nash-text-muted)]">{memory.importance_reason}</p>}
                    </td>
                    <td className="px-5 py-5">
                      <span className={`rounded-full px-2.5 py-1 text-lg font-semibold ${memory.user_verified ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>{memory.user_verified ? 'Revisado' : 'Por revisar'}</span>
                    </td>
                    <td className="px-5 py-5 whitespace-nowrap">
                      <button onClick={() => openEditor(memory)} className="text-lg font-semibold text-[var(--nash-teal)] cursor-pointer">Editar</button>
                      <button onClick={() => void removeMemory(memory)} className="ml-3 text-lg text-[var(--nash-error)] cursor-pointer">Eliminar</button>
                    </td>
                  </tr>
                ))}
                {!loading && !filteredMemories.length && (
                  <tr><td colSpan={7} className="px-5 py-16 text-center text-[var(--nash-text-muted)]">{search ? 'No hay recuerdos importantes para esta búsqueda.' : 'Tu historia empieza con un recuerdo importante. Pulsa Agregar para contarlo.'}</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {editingId !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4" onMouseDown={() => setEditingId(null)}>
          <section className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white p-6 md:p-8 shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <p className="text-lg uppercase tracking-[0.18em] text-[var(--nash-wine)]">Corregir recuerdo</p>
                <h2 className="mt-1 text-2xl font-semibold text-[var(--nash-prussian)]">La version que quieres conservar</h2>
              </div>
              <button onClick={() => setEditingId(null)} className="text-2xl text-[var(--nash-text-muted)] cursor-pointer">×</button>
            </div>
            {error && <div role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-lg text-[var(--nash-error)]">{error}</div>}
            <div className="mt-6 grid md:grid-cols-2 gap-4">
              <label className="md:col-span-2 text-lg">Titulo
                <input value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" />
              </label>
              <label className="md:col-span-2 text-lg">Fecha exacta, si la recuerdas
                <input type="date" value={draft.occurred_date} onChange={(event) => setDraft({ ...draft, occurred_date: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" />
                {draft.date_reference && <span className="mt-1 block text-lg text-[var(--nash-text-muted)]">Referencia original: «{draft.date_reference}»</span>}
              </label>
              <label className="md:col-span-2 text-lg">Lo que recuerdas
                <textarea value={draft.raw_transcript} onChange={(event) => setDraft({ ...draft, raw_transcript: event.target.value })} rows={5} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" />
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-lg">Ano inicio<input type="number" value={draft.occurred_year_start} onChange={(event) => setDraft({ ...draft, occurred_year_start: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-3 py-2" /></label>
                <label className="text-lg">Ano fin<input type="number" value={draft.occurred_year_end} onChange={(event) => setDraft({ ...draft, occurred_year_end: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-3 py-2" /></label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="text-lg">Edad inicio<input type="number" value={draft.age_start} onChange={(event) => setDraft({ ...draft, age_start: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-3 py-2" /></label>
                <label className="text-lg">Edad fin<input type="number" value={draft.age_end} onChange={(event) => setDraft({ ...draft, age_end: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-3 py-2" /></label>
              </div>
              <label className="text-lg">Lugar<input value={draft.place_name} onChange={(event) => setDraft({ ...draft, place_name: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" /></label>
              <label className="text-lg">Personas, separadas por coma<input value={draft.people} onChange={(event) => setDraft({ ...draft, people: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" /></label>
              <label className="text-lg">Temas, separados por coma<input value={draft.themes} onChange={(event) => setDraft({ ...draft, themes: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" /></label>
              <label className="text-lg">Tipo
                <select value={draft.memory_type} onChange={(event) => setDraft({ ...draft, memory_type: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3">
                  <option value="">Sin clasificar</option><option value="evento">Evento</option><option value="etapa">Etapa</option><option value="persona">Persona</option><option value="lugar">Lugar</option><option value="logro">Logro</option><option value="perdida">Perdida</option><option value="cotidiano">Cotidiano</option>
                </select>
              </label>
              <label className="text-lg">Emocion
                <select value={draft.emotional_valence} onChange={(event) => setDraft({ ...draft, emotional_valence: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3">
                  <option value="">Sin clasificar</option><option value="positive">Positiva</option><option value="negative">Negativa</option><option value="conflicted">Mixta</option><option value="neutral">Neutral</option>
                </select>
              </label>
              <label className="text-lg">Relevancia para tu historia (0–10)
                <input type="number" min="0" max="10" step="1" value={draft.importance_score} onChange={(event) => setDraft({ ...draft, importance_score: event.target.value })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" />
                <span className="mt-2 block text-lg leading-relaxed text-[var(--nash-text-muted)]">Los recuerdos con menos de 7/10 quedan ocultos de este archivo.</span>
                {draft.importance_reason && <span className="mt-2 block text-lg leading-relaxed text-[var(--nash-text-muted)]">Evaluación inicial: {draft.importance_reason}</span>}
              </label>
              <label className="md:col-span-2 text-lg">Detalles sensoriales<textarea value={draft.sensory_details} onChange={(event) => setDraft({ ...draft, sensory_details: event.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" /></label>
              <label className="md:col-span-2 text-lg">Notas tuyas<textarea value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} rows={2} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-4 py-3" /></label>
              <label className="md:col-span-2 flex items-center gap-3 rounded-xl bg-[var(--nash-bg)] px-4 py-3 text-lg"><input type="checkbox" checked={draft.user_verified} onChange={(event) => setDraft({ ...draft, user_verified: event.target.checked })} /> Confirmo que revise estos datos</label>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button onClick={() => setEditingId(null)} className="rounded-xl px-5 py-3 text-[var(--nash-text-muted)] cursor-pointer">Cancelar</button>
              <button onClick={() => void saveMemory()} disabled={saving} className="rounded-xl bg-[var(--nash-wine)] px-6 py-3 font-semibold text-white cursor-pointer disabled:opacity-50">{saving ? 'Guardando…' : 'Guardar recuerdo'}</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
