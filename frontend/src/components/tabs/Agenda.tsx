import { useCallback, useEffect, useState, type CSSProperties } from 'react';
import { useCaptureTarget, useDataRefresh } from '../../hooks/captureContext';
import { captureRoutes } from '../../lib/captureRoutes';
import {
  approveCalendarSuggestion,
  dismissCalendarSuggestion,
  fetchCalendarDashboard,
  patchCalendarItem,
  submitCalendarInput,
  syncCalendarEngines,
  updateSchedulePreferences,
  type CalendarDashboard,
  type CalendarItem,
  type CalendarRecurrence,
  type CalendarSuggestion,
} from '../../api';

const DAY_LABELS = ['Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab', 'Dom'];
const GRID_PX_PER_MINUTE = 1.8;
const SOURCE_LABELS: Record<string, string> = {
  direct: 'Directo',
  diary: 'Diario',
  goal: 'Meta',
  exercise: 'Cuerpo',
  nutrition: 'Nutricion',
  finance: 'Dinero',
  system: 'Nash',
};
const SOURCE_STYLES: Record<string, string> = {
  direct: 'border-[#ec9f72] bg-[var(--nash-warning-soft)]',
  diary: 'border-[var(--nash-lilac)] bg-[var(--nash-lilac-soft)]',
  goal: 'border-[#77a9dd] bg-[var(--nash-prussian-soft)]',
  exercise: 'border-[var(--nash-lime)] bg-[var(--nash-lime-soft)]',
  nutrition: 'border-[#e4b957] bg-[var(--nash-warning-soft)]',
  finance: 'border-[#d38da7] bg-[var(--nash-error-soft)]',
  system: 'border-[#9a9a94] bg-[var(--nash-surface-2)]',
};

const RECURRENCE_OPTIONS = [
  { value: 'once', label: 'Una vez' },
  { value: 'daily', label: 'Diaria' },
  { value: 'weekdays', label: 'L-V' },
  { value: 'weekly1', label: '1x/sem' },
  { value: 'weekly2', label: '2x/sem' },
  { value: 'weekly3', label: '3x/sem' },
  { value: 'weekly4', label: '4x/sem' },
  { value: 'biweekly', label: 'Cada 2 sem' },
  { value: 'monthly', label: 'Mensual' },
] as const;

type CadenceKey = (typeof RECURRENCE_OPTIONS)[number]['value'];
type AgendaPanel = 'decisions' | 'settings' | null;

interface SuggestionDraft {
  title: string;
  date: string;
  time: string;
  duration: string;
  cadence: CadenceKey;
}

interface PositionedItem {
  item: CalendarItem;
  top: number;
  height: number;
  lane: number;
  lanes: number;
  startsAt: number;
  endsAt: number;
}

function localDate(value: string): Date {
  return new Date(`${value.slice(0, 10)}T12:00:00`);
}

function isoDate(value: Date): string {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(value: string, days: number): string {
  const next = localDate(value);
  next.setDate(next.getDate() + days);
  return isoDate(next);
}

function mondayOfCurrentWeek(): string {
  const today = new Date();
  const day = (today.getDay() + 6) % 7;
  today.setDate(today.getDate() - day);
  return isoDate(today);
}

function timeToMinutes(value?: string | null): number {
  const match = String(value || '').match(/(\d{2}):(\d{2})$/);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function itemTimeToMinutes(value?: string | null): number {
  return value ? timeToMinutes(value.slice(11, 16)) : 0;
}

function minutesToLabel(value: number): string {
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}`;
}

function formatTime(value?: string | null): string {
  return value?.slice(11, 16) || 'Sin hora';
}

function durationLabel(item: CalendarItem): string {
  if (!item.start_at || !item.end_at) return '';
  const minutes = Math.round((new Date(item.end_at).getTime() - new Date(item.start_at).getTime()) / 60000);
  return minutes > 0 ? `${minutes}m` : '';
}

function cadenceToRecurrence(value: CadenceKey): CalendarRecurrence | null {
  if (value === 'once') return null;
  if (value === 'daily') return { frequency: 'daily', interval: 1, days_of_week: [] };
  if (value === 'weekdays') return { frequency: 'weekly', interval: 1, days_of_week: [0, 1, 2, 3, 4], times_per_week: 5 };
  if (value === 'biweekly') return { frequency: 'weekly', interval: 2, days_of_week: [], times_per_week: 1 };
  if (value === 'monthly') return { frequency: 'monthly', interval: 1, days_of_week: [] };
  const count = Number(value.replace('weekly', '')) || 1;
  return { frequency: 'weekly', interval: 1, days_of_week: [], times_per_week: count };
}

function recurrenceToCadence(recurrence?: CalendarRecurrence | null): CadenceKey {
  if (!recurrence) return 'once';
  if (recurrence.frequency === 'daily') return 'daily';
  if (recurrence.frequency === 'monthly') return 'monthly';
  if (recurrence.frequency === 'weekly') {
    if ((recurrence.interval || 1) === 2) return 'biweekly';
    const days = recurrence.days_of_week || [];
    if (days.length === 5 && [0, 1, 2, 3, 4].every((day) => days.includes(day))) return 'weekdays';
    const count = Math.max(1, Math.min(4, recurrence.times_per_week || days.length || 1));
    return `weekly${count}` as CadenceKey;
  }
  return 'once';
}

function recurrenceLabel(recurrence?: CalendarRecurrence | null): string {
  const key = recurrenceToCadence(recurrence);
  return RECURRENCE_OPTIONS.find((option) => option.value === key)?.label || 'Una vez';
}

function layoutDayItems(items: CalendarItem[], dayStart: number, dayEnd: number): PositionedItem[] {
  const positioned = items
    .filter((item) => item.start_at)
    .map((item) => {
      const startsAt = itemTimeToMinutes(item.start_at);
      const rawEnd = item.end_at ? itemTimeToMinutes(item.end_at) : startsAt + 30;
      const endsAt = Math.max(startsAt + 5, rawEnd);
      return { item, startsAt, endsAt };
    })
    .filter((event) => event.endsAt > dayStart && event.startsAt < dayEnd)
    .sort((a, b) => a.startsAt - b.startsAt || b.endsAt - a.endsAt);

  const lanes: Array<Array<{ startsAt: number; endsAt: number }>> = [];
  const withLanes = positioned.map((event) => {
    let lane = lanes.findIndex((entries) => entries.every((entry) => entry.endsAt <= event.startsAt || entry.startsAt >= event.endsAt));
    if (lane === -1) {
      lane = lanes.length;
      lanes.push([]);
    }
    lanes[lane].push(event);
    return { ...event, lane };
  });

  return withLanes.map((event) => {
    const overlapping = withLanes.filter((candidate) => candidate.startsAt < event.endsAt && candidate.endsAt > event.startsAt);
    const laneCount = Math.max(1, ...overlapping.map((candidate) => candidate.lane + 1));
    const visibleStart = Math.max(dayStart, event.startsAt);
    const visibleEnd = Math.min(dayEnd, event.endsAt);
    return {
      ...event,
      top: (visibleStart - dayStart) * GRID_PX_PER_MINUTE,
      height: Math.max(44, (visibleEnd - visibleStart) * GRID_PX_PER_MINUTE),
      lanes: laneCount,
    };
  });
}

export function Agenda() {
  const [weekStart, setWeekStart] = useState(mondayOfCurrentWeek);
  const [dashboard, setDashboard] = useState<CalendarDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [command, setCommand] = useState('');
  const [resultMessage, setResultMessage] = useState('');
  const [error, setError] = useState('');
  const [activePanel, setActivePanel] = useState<AgendaPanel>(null);
  const [editingSuggestion, setEditingSuggestion] = useState<number | null>(null);
  const [suggestionDraft, setSuggestionDraft] = useState<SuggestionDraft>({ title: '', date: '', time: '', duration: '30', cadence: 'once' });
  const [approvalCadence, setApprovalCadence] = useState<Record<number, CadenceKey>>({});
  const [editingItem, setEditingItem] = useState<number | null>(null);
  const [itemStart, setItemStart] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchCalendarDashboard(weekStart);
      setDashboard(data);
      window.dispatchEvent(new CustomEvent('calendar-inbox-changed', { detail: data.suggestions.length }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la agenda.');
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (!activePanel && editingItem === null) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setActivePanel(null);
        setEditingItem(null);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [activePanel, editingItem]);

  useCaptureTarget(captureRoutes.agenda, async (result: Awaited<ReturnType<typeof submitCalendarInput>>) => { setResultMessage(result.message || 'Agenda actualizada.'); await loadDashboard(); });
  useDataRefresh(loadDashboard);
  const runCommand = async (audio?: Blob) => {
    if ((!command.trim() && !audio) || busy) return;
    setBusy(true);
    setError('');
    setResultMessage('');
    try {
      const result = await submitCalendarInput({ text: command, audio });
      if (!result.ok) throw new Error(result.error || 'No se pudo procesar la instruccion.');
      setCommand('');
      setResultMessage(result.message || 'Agenda actualizada.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo procesar la instruccion.');
    } finally {
      setBusy(false);
    }
  };

  const beginSuggestionEdit = (suggestion: CalendarSuggestion) => {
    setEditingSuggestion(suggestion.id);
    setSuggestionDraft({
      title: suggestion.title,
      date: suggestion.proposed_start_at?.slice(0, 10) || dashboard?.today || '',
      time: suggestion.proposed_start_at?.slice(11, 16) || '',
      duration: String(suggestion.duration_min || 30),
      cadence: approvalCadence[suggestion.id] || recurrenceToCadence(suggestion.recurrence),
    });
  };

  const approveSuggestion = async (suggestion: CalendarSuggestion, edited = false) => {
    setBusy(true);
    setError('');
    try {
      const cadence = edited
        ? suggestionDraft.cadence
        : approvalCadence[suggestion.id] || recurrenceToCadence(suggestion.recurrence);
      const recurrence = cadenceToRecurrence(cadence);
      const dateValue = edited ? suggestionDraft.date : suggestion.proposed_start_at?.slice(0, 10);
      const timeValue = edited ? suggestionDraft.time : suggestion.proposed_start_at?.slice(11, 16);
      const start = dateValue && timeValue ? `${dateValue}T${timeValue}` : suggestion.proposed_start_at || undefined;
      const title = edited ? suggestionDraft.title.trim() || suggestion.title : suggestion.title;
      const response = await approveCalendarSuggestion(suggestion.id, {
        title,
        proposal_type: recurrence ? 'create_series' : 'create_item',
        recurrence,
        proposed_start_at: start,
        duration_min: edited ? Number(suggestionDraft.duration) || 30 : suggestion.duration_min || 30,
        first_date: dateValue || dashboard?.today,
        preferred_time: timeValue || undefined,
      });
      if (!response.ok) throw new Error(response.error || 'No se pudo aprobar.');
      setEditingSuggestion(null);
      setApprovalCadence((current) => {
        const next = { ...current };
        delete next[suggestion.id];
        return next;
      });
      setResultMessage(`Aprobado: ${title} (${recurrenceLabel(recurrence)})`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo aprobar.');
    } finally {
      setBusy(false);
    }
  };

  const dismissSuggestion = async (suggestion: CalendarSuggestion) => {
    setBusy(true);
    try {
      await dismissCalendarSuggestion(suggestion.id);
      setResultMessage(`Descartado: ${suggestion.title}`);
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  };

  const completeItem = async (item: CalendarItem) => {
    const nextStatus = item.status === 'completed' ? 'planned' : 'completed';
    await patchCalendarItem(item.id, { status: nextStatus, reason: 'Cambio rapido desde Agenda.' });
    await loadDashboard();
  };

  const beginItemEdit = (item: CalendarItem) => {
    setEditingItem(item.id);
    setItemStart(item.start_at?.slice(0, 16) || '');
  };

  const saveItemStart = async (item: CalendarItem) => {
    if (!itemStart) return;
    const currentMinutes = item.start_at && item.end_at
      ? Math.max(5, Math.round((new Date(item.end_at).getTime() - new Date(item.start_at).getTime()) / 60000))
      : 30;
    const end = new Date(itemStart);
    end.setMinutes(end.getMinutes() + currentMinutes);
    const localEnd = `${isoDate(end)}T${String(end.getHours()).padStart(2, '0')}:${String(end.getMinutes()).padStart(2, '0')}`;
    await patchCalendarItem(item.id, {
      start_at: itemStart,
      end_at: localEnd,
      reason: 'Hora editada manualmente desde Agenda.',
    });
    setEditingItem(null);
    await loadDashboard();
  };

  const syncEngines = async () => {
    setBusy(true);
    try {
      await syncCalendarEngines();
      setResultMessage('Metas, Cuerpo y Dinero volvieron a revisar la agenda.');
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  };

  const savePreferences = async () => {
    if (!dashboard) return;
    setBusy(true);
    try {
      await updateSchedulePreferences(dashboard.preferences);
      setResultMessage('Limites actualizados.');
      setActivePanel(null);
      await loadDashboard();
    } finally {
      setBusy(false);
    }
  };

  if (loading && !dashboard) {
    return <div className="p-10 text-[var(--nash-text-muted)]">Armando tu semana...</div>;
  }

  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const weekTitle = `${localDate(weekStart).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' })} - ${localDate(addDays(weekStart, 6)).toLocaleDateString('es-PE', { day: 'numeric', month: 'short', year: 'numeric' })}`;
  const dayStart = timeToMinutes(dashboard?.preferences.day_start_time || '08:00');
  const configuredEnd = timeToMinutes(dashboard?.preferences.day_end_time || '23:00');
  const dayEnd = configuredEnd > dayStart ? configuredEnd : dayStart + 60;
  const totalMinutes = dayEnd - dayStart;
  const gridHeight = totalMinutes * GRID_PX_PER_MINUTE;
  const timeMarks = Array.from({ length: Math.floor(totalMinutes / 30) + 1 }, (_, index) => dayStart + index * 30)
    .filter((minutes, index) => index === 0 || minutes % 60 === 0 || minutes === dayEnd);
  const seriesById = new Map((dashboard?.series || []).map((series) => [series.id, series]));
  const selectedItem = dashboard?.items.find((item) => item.id === editingItem) || null;

  return (
    <div className="nash-agenda-page">
      <header className="nash-module-header nash-module-header--agenda">
        <div className="nash-agenda-title">

          <h1>Agenda</h1>
        </div>
        <div className="nash-agenda-input-zone">
          <details className="agenda-text-input"><summary>Escribir un cambio</summary><form onSubmit={(event) => { event.preventDefault(); void runCommand(); }}>
              <input
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                placeholder="Qué apareció o qué debe moverse"
                disabled={busy}
              />
              <button type="submit" disabled={busy || !command.trim()}>Aplicar</button>
            </form></details>
          <p className="nash-agenda-status">{busy ? 'Buscando espacio...' : resultMessage || ''}</p>
        </div>
      </header>

      {error && <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-[var(--nash-error)]">{error}</div>}

      <section className="nash-agenda-week">
        <div className="nash-agenda-toolbar">
          <div className="nash-agenda-week-nav">
            <button onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Semana anterior">←</button>
            <button onClick={() => setWeekStart(mondayOfCurrentWeek())}>Hoy</button>
            <button onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Semana siguiente">→</button>
          </div>
          <div className="nash-agenda-week-title">
            <h2>{weekTitle}</h2>
            <p>{dashboard?.health.planned_count || 0} bloques · {dashboard?.health.goal_aligned_count || 0} con meta</p>
          </div>
          <div className="nash-agenda-tools">
            <button onClick={() => setActivePanel('decisions')} className="is-decisions">
              Decisiones {dashboard?.suggestions.length ? `(${dashboard.suggestions.length})` : ''}
            </button>
            <button onClick={() => setActivePanel('settings')}>Limites</button>
          </div>
        </div>

        <div className="nash-agenda-calendar max-h-[760px] overflow-auto">
          <div className="min-w-[1496px]">
            <div className="sticky top-0 z-30 grid grid-cols-[96px_repeat(7,minmax(0,1fr))] border-b border-[var(--nash-border)] bg-[var(--nash-glass)] backdrop-blur-xl">
              <div className="sticky left-0 z-40 grid place-items-center border-r border-[var(--nash-border)] bg-[var(--nash-surface)] text-lg text-[var(--nash-text-muted)]">GMT-5</div>
              {days.map((day, index) => {
                const isToday = dashboard?.today === day;
                return (
                  <div key={day} className={`border-r border-[var(--nash-border)] px-2 py-3 text-center last:border-r-0 ${isToday ? 'bg-[var(--nash-lime-soft)]' : ''}`}>
                    <p className="text-lg uppercase tracking-[0.12em] text-[var(--nash-text-muted)]">{DAY_LABELS[index]}</p>
                    <p className={`mt-1 text-lg ${isToday ? 'text-[var(--nash-teal)]' : 'text-[var(--nash-text)]'}`}>{localDate(day).getDate()}</p>
                    <p className="text-lg text-[var(--nash-text-muted)]">{dashboard?.health.minutes_by_day[day] || 0}m</p>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-[96px_repeat(7,minmax(0,1fr))]" style={{ height: gridHeight }}>
              <div className="sticky left-0 z-20 border-r border-[var(--nash-border)] bg-[var(--nash-surface)]">
                {timeMarks.map((minutes) => (
                  <span key={minutes} className="absolute right-2 -translate-y-1/2 text-lg text-[var(--nash-text-muted)]" style={{ top: (minutes - dayStart) * GRID_PX_PER_MINUTE }}>
                    {minutesToLabel(minutes)}
                  </span>
                ))}
              </div>

              {days.map((day) => {
                const items = dashboard?.items.filter((item) => item.start_at?.slice(0, 10) === day) || [];
                const positioned = layoutDayItems(items, dayStart, dayEnd);
                const isToday = dashboard?.today === day;
                return (
                  <div
                    key={day}
                    className={`relative border-r border-[var(--nash-border)] last:border-r-0 ${isToday ? 'bg-[rgba(169,245,75,0.035)]' : ''}`}
                    style={{
                      backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${30 * GRID_PX_PER_MINUTE - 1}px, var(--nash-border) ${30 * GRID_PX_PER_MINUTE}px)`,
                    }}
                  >
                    {positioned.map((event) => {
                      const series = event.item.series_id ? seriesById.get(event.item.series_id) : undefined;
                      const leftPct = (event.lane / event.lanes) * 100;
                      const widthPct = 100 / event.lanes;
                      const eventStyle: CSSProperties = {
                        top: event.top + 2,
                        height: event.height - 4,
                        left: `calc(${leftPct}% + 3px)`,
                        width: `calc(${widthPct}% - 6px)`,
                      };
                      return (
                        <article
                          key={event.item.id}
                          className={`group absolute z-10 overflow-hidden rounded-lg border-l-[3px] p-1.5 shadow-sm transition-shadow hover:z-20 hover:shadow-md ${SOURCE_STYLES[event.item.source_kind] || 'border-slate-400 bg-slate-50'} ${event.item.status === 'completed' ? 'opacity-50' : ''} ${dashboard?.health.conflict_item_ids?.includes(event.item.id) ? 'ring-2 ring-red-300' : ''}`}
                          style={eventStyle}
                          title={`${event.item.title} · ${formatTime(event.item.start_at)} · ${recurrenceLabel(series?.recurrence)}`}
                        >
                          <button onClick={() => beginItemEdit(event.item)} className="block w-full cursor-pointer text-left">
                            {event.height >= 78 && <p className="truncate text-lg font-semibold text-[var(--nash-text-muted)]">{formatTime(event.item.start_at)} · {recurrenceLabel(series?.recurrence)}</p>}
                            <p className={`truncate text-lg font-semibold leading-tight ${event.item.status === 'completed' ? 'line-through' : ''}`}>{event.item.title}</p>
                            {event.height >= 110 && <p className="mt-1 truncate text-lg text-[var(--nash-text-muted)]">{durationLabel(event.item)} · {SOURCE_LABELS[event.item.source_kind] || event.item.source_kind}</p>}
                          </button>
                          <button
                            onClick={() => void completeItem(event.item)}
                            className="absolute right-1 top-1 hidden h-8 w-8 cursor-pointer place-items-center rounded-full bg-white/80 text-lg group-hover:grid group-focus-within:grid focus:grid"
                            aria-label={event.item.status === 'completed' ? 'Marcar pendiente' : 'Marcar completada'}
                          >
                            {event.item.status === 'completed' ? '↺' : '✓'}
                          </button>
                        </article>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {!!dashboard?.unscheduled.length && (
          <section className="rounded-2xl border border-dashed border-[var(--nash-border)] bg-white/60 p-5">
            <h3 className="font-semibold text-[var(--nash-prussian)]">Sin hora todavia</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {dashboard.unscheduled.map((item) => (
                <button key={item.id} onClick={() => beginItemEdit(item)} className="cursor-pointer rounded-full border border-[var(--nash-border)] bg-white px-3 py-2 text-lg">
                  {item.title} · Una vez
                </button>
              ))}
            </div>
          </section>
        )}
      </section>

      {activePanel && (
        <div className="nash-agenda-overlay" onMouseDown={() => setActivePanel(null)}>
          <section className="nash-agenda-dialog" onMouseDown={(event) => event.stopPropagation()}>
            <header className="flex items-start justify-between gap-4 border-b border-[var(--nash-border)] p-5 md:p-6">
              <div>
                <p className="nash-kicker">{activePanel === 'decisions' ? 'Antes de ocupar tu tiempo' : 'Capacidad real'}</p>
                <h2 className="mt-2 text-2xl font-medium tracking-[-0.05em]">
                  {activePanel === 'decisions' ? `${dashboard?.suggestions.length || 0} decisiones` : 'Limites de tu dia'}
                </h2>
              </div>
              <button onClick={() => setActivePanel(null)} className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-[var(--nash-surface-2)] text-xl" aria-label="Cerrar">x</button>
            </header>

            {activePanel === 'decisions' && (
              <div className="max-h-[72vh] overflow-y-auto p-5 md:p-6">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
                  <p className="max-w-md text-lg leading-relaxed text-[var(--nash-text-muted)]">Nada entra desde el diario u otro motor sin que lo apruebes. Elige su periodicidad antes de darle tiempo real.</p>
                  <button onClick={() => void syncEngines()} disabled={busy} className="cursor-pointer rounded-full bg-[var(--nash-lime-soft)] px-3 py-2 text-lg disabled:opacity-40">Revisar motores</button>
                </div>
                <div className="space-y-3">
                  {dashboard?.suggestions.map((suggestion) => (
                    <article key={suggestion.id} className="rounded-2xl border border-[var(--nash-border)] bg-[var(--nash-bg)] p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-white px-2.5 py-1 text-lg font-semibold text-[var(--nash-wine)]">{SOURCE_LABELS[suggestion.source_kind] || suggestion.source_kind}</span>
                        <span className="text-lg text-[var(--nash-text-muted)]">{formatTime(suggestion.proposed_start_at)}</span>
                      </div>
                      {editingSuggestion === suggestion.id ? (
                        <div className="mt-3 space-y-3">
                          <input value={suggestionDraft.title} onChange={(event) => setSuggestionDraft((draft) => ({ ...draft, title: event.target.value }))} className="w-full rounded-xl border border-[var(--nash-border)] bg-white px-3 py-2 text-lg" />
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input type="date" value={suggestionDraft.date} onChange={(event) => setSuggestionDraft((draft) => ({ ...draft, date: event.target.value }))} className="rounded-xl border border-[var(--nash-border)] bg-white px-3 py-2 text-lg" />
                            <input type="time" value={suggestionDraft.time} onChange={(event) => setSuggestionDraft((draft) => ({ ...draft, time: event.target.value }))} className="rounded-xl border border-[var(--nash-border)] bg-white px-3 py-2 text-lg" />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <input type="number" min="5" step="5" value={suggestionDraft.duration} onChange={(event) => setSuggestionDraft((draft) => ({ ...draft, duration: event.target.value }))} className="w-full rounded-xl border border-[var(--nash-border)] bg-white px-3 py-2 text-lg" placeholder="Minutos" />
                            <select value={suggestionDraft.cadence} onChange={(event) => setSuggestionDraft((draft) => ({ ...draft, cadence: event.target.value as CadenceKey }))} className="rounded-xl border border-[var(--nash-border)] bg-white px-3 py-2 text-lg">
                              {RECURRENCE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                            </select>
                          </div>
                          <div className="flex gap-2 pt-1">
                            <button onClick={() => void approveSuggestion(suggestion, true)} className="flex-1 cursor-pointer rounded-xl bg-[var(--nash-teal)] px-3 py-2 text-lg font-semibold text-white">Guardar y aprobar</button>
                            <button onClick={() => setEditingSuggestion(null)} className="cursor-pointer px-2 text-lg text-[var(--nash-text-muted)]">Cerrar</button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <h3 className="mt-3 font-semibold leading-snug">{suggestion.title}</h3>
                          {suggestion.description && <p className="mt-1 line-clamp-3 text-lg text-[var(--nash-text-muted)]">{suggestion.description}</p>}
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <span className="text-lg text-[var(--nash-text-muted)]">{suggestion.duration_min || 30}m</span>
                            <select
                              value={approvalCadence[suggestion.id] || recurrenceToCadence(suggestion.recurrence)}
                              onChange={(event) => setApprovalCadence((current) => ({ ...current, [suggestion.id]: event.target.value as CadenceKey }))}
                              className="rounded-full border border-[var(--nash-border)] bg-white px-3 py-1.5 text-lg"
                              aria-label={`Periodicidad de ${suggestion.title}`}
                            >
                              {RECURRENCE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                            </select>
                          </div>
                          {suggestion.rationale && <p className="mt-2 text-lg italic text-[var(--nash-text-muted)]">{suggestion.rationale}</p>}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button onClick={() => void approveSuggestion(suggestion)} disabled={busy} className="cursor-pointer rounded-xl bg-[var(--nash-success)] px-2 py-2 text-lg font-semibold text-white">Aprobar</button>
                            <button onClick={() => beginSuggestionEdit(suggestion)} className="cursor-pointer rounded-xl border border-[var(--nash-border)] bg-white px-2 py-2 text-lg font-semibold">Editar</button>
                            <button onClick={() => void dismissSuggestion(suggestion)} disabled={busy} className="cursor-pointer rounded-xl px-2 py-2 text-lg text-[var(--nash-error)]">Eliminar</button>
                          </div>
                        </>
                      )}
                    </article>
                  ))}
                  {!dashboard?.suggestions.length && <p className="py-10 text-center text-lg text-[var(--nash-text-muted)]">No hay decisiones pendientes.</p>}
                </div>
              </div>
            )}

            {activePanel === 'settings' && dashboard && (
              <div className="space-y-4 p-5 md:p-6">
                <p className="text-lg leading-relaxed text-[var(--nash-text-muted)]">La cuadricula semanal usa estas horas como sus limites visibles. El maximo evita que Nash llene un dia solo porque encuentra espacios.</p>
                <label className="block text-lg text-[var(--nash-text-muted)]">Inicio del dia
                  <input type="time" value={dashboard.preferences.day_start_time} onChange={(event) => setDashboard({ ...dashboard, preferences: { ...dashboard.preferences, day_start_time: event.target.value } })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-3 py-3 text-lg" />
                </label>
                <label className="block text-lg text-[var(--nash-text-muted)]">Fin del dia
                  <input type="time" value={dashboard.preferences.day_end_time} onChange={(event) => setDashboard({ ...dashboard, preferences: { ...dashboard.preferences, day_end_time: event.target.value } })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-3 py-3 text-lg" />
                </label>
                <label className="block text-lg text-[var(--nash-text-muted)]">Maximo planificado por dia (min)
                  <input type="number" min="60" max="900" step="30" value={dashboard.preferences.max_scheduled_min_per_day} onChange={(event) => setDashboard({ ...dashboard, preferences: { ...dashboard.preferences, max_scheduled_min_per_day: Number(event.target.value) } })} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-3 py-3 text-lg" />
                </label>
                <button onClick={() => void savePreferences()} disabled={busy} className="w-full cursor-pointer rounded-xl bg-[var(--nash-prussian)] px-4 py-3 text-lg font-semibold text-white disabled:opacity-50">Guardar limites</button>
              </div>
            )}
          </section>
        </div>
      )}

      {selectedItem && (
        <div className="nash-agenda-overlay" onMouseDown={() => setEditingItem(null)}>
          <section className="nash-agenda-dialog max-w-md" onMouseDown={(event) => event.stopPropagation()}>
            <header className="flex items-start justify-between gap-4 border-b border-[var(--nash-border)] p-5">
              <div>
                <p className="nash-kicker">Editar actividad</p>
                <h2 className="mt-2 text-xl font-medium">{selectedItem.title}</h2>
              </div>
              <button onClick={() => setEditingItem(null)} className="grid h-9 w-9 cursor-pointer place-items-center rounded-full bg-[var(--nash-surface-2)]">x</button>
            </header>
            <div className="space-y-4 p-5">
              <div className="flex flex-wrap gap-2 text-lg text-[var(--nash-text-muted)]">
                <span className="rounded-full bg-[var(--nash-surface-2)] px-3 py-1">{SOURCE_LABELS[selectedItem.source_kind] || selectedItem.source_kind}</span>
                <span className="rounded-full bg-[var(--nash-lilac-soft)] px-3 py-1">{recurrenceLabel(selectedItem.series_id ? seriesById.get(selectedItem.series_id)?.recurrence : null)}</span>
                <span className="rounded-full bg-[var(--nash-surface-2)] px-3 py-1">{selectedItem.flexibility === 'fixed' ? 'Fija' : 'Movible'}</span>
              </div>
              <label className="block text-lg text-[var(--nash-text-muted)]">Fecha y hora
                <input type="datetime-local" value={itemStart} onChange={(event) => setItemStart(event.target.value)} className="mt-1 w-full rounded-xl border border-[var(--nash-border)] px-3 py-3 text-lg" />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button onClick={() => void completeItem(selectedItem)} className="cursor-pointer rounded-xl border border-[var(--nash-border)] px-3 py-3 text-lg">{selectedItem.status === 'completed' ? 'Marcar pendiente' : 'Completar'}</button>
                <button onClick={() => void saveItemStart(selectedItem)} className="cursor-pointer rounded-xl bg-[var(--nash-lime)] px-3 py-3 text-lg font-semibold">Guardar hora</button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
