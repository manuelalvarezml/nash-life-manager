import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createActivityEntries,
  fetchActivityDashboard,
  type ActivityCategory,
  type ActivityDashboard,
  type ActivityEntry,
} from '../../api';
import { useCaptureTarget, useDataRefresh } from '../../hooks/captureContext';
import { captureRoutes } from '../../lib/captureRoutes';

const EXPERIMENT_START = '2026-09-06';
const MINUTE_HEIGHT = 1.15;

const CATEGORY_META: Record<ActivityCategory, { label: string; color: string }> = {
  sleep: { label: 'Sueño', color: '#cbd9f2' },
  personal_care: { label: 'Cuidado', color: '#f4cde0' },
  meals: { label: 'Comida', color: '#f3d48e' },
  work: { label: 'Trabajo', color: '#bfc2bd' },
  study: { label: 'Estudio', color: '#cbabff' },
  exercise: { label: 'Ejercicio', color: '#a9f54b' },
  commute: { label: 'Traslado', color: '#f0b889' },
  chores: { label: 'Casa', color: '#ddd0b5' },
  relationships: { label: 'Personas', color: '#f4a79f' },
  leisure: { label: 'Ocio', color: '#a9dfe0' },
  creative: { label: 'Crear', color: '#d4b8ec' },
  admin: { label: 'Gestión', color: '#d8d8d1' },
  rest: { label: 'Pausa', color: '#c8e5d1' },
  health: { label: 'Salud', color: '#acd3a5' },
  other: { label: 'Otro', color: '#e9e9e5' },
};

function parseDate(value: string): Date {
  return new Date(`${value}T12:00:00`);
}

function dateKey(value: Date): string {
  return [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, '0'),
    String(value.getDate()).padStart(2, '0'),
  ].join('-');
}

function addDays(value: string, amount: number): string {
  const date = parseDate(value);
  date.setDate(date.getDate() + amount);
  return dateKey(date);
}

function sundayFor(value = new Date()): string {
  const date = new Date(value);
  date.setHours(12, 0, 0, 0);
  date.setDate(date.getDate() - date.getDay());
  return dateKey(date);
}

function initialWeek(): string {
  const currentSunday = sundayFor();
  return currentSunday < EXPERIMENT_START ? EXPERIMENT_START : currentSunday;
}

function minuteOfDay(timestamp: string): number {
  const match = timestamp.slice(11, 16).match(/(\d{2}):(\d{2})/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
}

function timeLabel(timestamp: string): string {
  return timestamp.slice(11, 16);
}

function dayLabel(value: string): string {
  return parseDate(value).toLocaleDateString('es-PE', { weekday: 'short' }).replace('.', '');
}

function monthLabel(value: string): string {
  return parseDate(value).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }).replace('.', '');
}

function activityTitle(entry: ActivityEntry): string {
  const category = CATEGORY_META[entry.category]?.label || 'Otro';
  const tags = entry.tags.length ? `\n${entry.tags.join(' · ')}` : '';
  return `${entry.short_name}\n${timeLabel(entry.started_at)}–${timeLabel(entry.ended_at)} · ${entry.duration_min}m\n${category}${tags}\n\n${entry.raw_transcript}`;
}

export function Actividad() {
  const [weekStart, setWeekStart] = useState(initialWeek);
  const [dashboard, setDashboard] = useState<ActivityDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const loadWeek = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchActivityDashboard(weekStart);
      if (!data.ok) throw new Error(data.error || 'No se pudo cargar la semana.');
      setDashboard(data);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'No se pudo cargar Actividad.');
    } finally {
      setLoading(false);
    }
  }, [weekStart]);

  useEffect(() => {
    void loadWeek();
  }, [loadWeek]);

  useEffect(() => {
    if (loading || !dashboard || !scrollRef.current) return;
    const earliestMinute = dashboard.entries.length
      ? Math.min(...dashboard.entries.map((entry) => minuteOfDay(entry.started_at)))
      : 7 * 60;
    scrollRef.current.scrollTop = Math.max(0, (earliestMinute - 45) * MINUTE_HEIGHT);
  }, [dashboard, loading, weekStart]);

  const handleActivityAudio = async (result: Awaited<ReturnType<typeof createActivityEntries>>) => {
    setError(null);
    setLastMessage(null);

    if (!result.ok || !result.entries?.length) {
      setError(result.error || 'No pude guardar la actividad.');
      return;
    }
    const first = result.entries[0];
    setLastMessage(result.entries.length === 1
      ? `${first.short_name} · ${first.duration_min}m`
      : `${result.entries.length} actividades registradas`);
    const entryWeek = sundayFor(parseDate(first.started_at.slice(0, 10)));
    if (entryWeek !== weekStart) setWeekStart(entryWeek);
    else await loadWeek();
  };

  const days = useMemo(
    () => Array.from({ length: 7 }, (_, index) => addDays(weekStart, index)),
    [weekStart],
  );
  const entriesByDay = useMemo(() => {
    const grouped = new Map<string, ActivityEntry[]>();
    for (const entry of dashboard?.entries || []) {
      const day = entry.started_at.slice(0, 10);
      grouped.set(day, [...(grouped.get(day) || []), entry]);
    }
    return grouped;
  }, [dashboard]);
  const currentSunday = initialWeek();
  const weekTitle = `${monthLabel(weekStart)} — ${monthLabel(addDays(weekStart, 6))}`;
  const hours = Array.from({ length: 25 }, (_, hour) => hour);

  useCaptureTarget(captureRoutes.activity, handleActivityAudio);
  useDataRefresh(loadWeek);
  return (
    <div className="nash-activity-page">
      <header className="nash-activity-header">
        <div className="nash-activity-title">

          <h1>Actividad</h1>
        </div>
      </header>

      {(error || lastMessage) && (
        <p className={`nash-activity-message ${error ? 'is-error' : ''}`}>
          {error || lastMessage}
        </p>
      )}

      <section className={`nash-activity-calendar ${loading ? 'is-loading' : ''}`} aria-label="Registro semanal de actividades">
        <div className="nash-activity-calendar-toolbar">
          <button
            type="button"
            onClick={() => setWeekStart(addDays(weekStart, -7))}
            disabled={weekStart <= (dashboard?.experiment_start || EXPERIMENT_START)}
            aria-label="Semana anterior"
          >
            ←
          </button>
          <strong>{weekTitle}</strong>
          <button
            type="button"
            onClick={() => setWeekStart(addDays(weekStart, 7))}
            disabled={weekStart >= currentSunday}
            aria-label="Semana siguiente"
          >
            →
          </button>
        </div>

        <div className="nash-activity-scroll" ref={scrollRef}>
          <div className="nash-activity-grid">
            <div className="nash-activity-corner">24H</div>
            {days.map((day) => (
              <div className={`nash-activity-day-head ${day === dateKey(new Date()) ? 'is-today' : ''}`} key={day}>
                <span>{dayLabel(day)}</span>
                <strong>{parseDate(day).getDate()}</strong>
              </div>
            ))}

            <div className="nash-activity-times" style={{ height: `${1440 * MINUTE_HEIGHT}px` }}>
              {hours.map((hour) => (
                <span key={hour} style={{ top: `${hour * 60 * MINUTE_HEIGHT}px` }}>
                  {String(hour).padStart(2, '0')}:00
                </span>
              ))}
            </div>

            {days.map((day) => (
              <div className="nash-activity-day" style={{ height: `${1440 * MINUTE_HEIGHT}px` }} key={day}>
                {hours.map((hour) => (
                  <i className="nash-activity-hour-line" key={hour} style={{ top: `${hour * 60 * MINUTE_HEIGHT}px` }} />
                ))}
                {(entriesByDay.get(day) || []).map((entry) => {
                  const top = minuteOfDay(entry.started_at) * MINUTE_HEIGHT;
                  const height = Math.max(6, entry.duration_min * MINUTE_HEIGHT);
                  const meta = CATEGORY_META[entry.category] || CATEGORY_META.other;
                  return (
                    <article
                      className={`nash-activity-entry ${entry.duration_min <= 10 ? 'is-tiny' : ''} ${entry.needs_review ? 'needs-review' : ''}`}
                      key={entry.id}
                      style={{ top: `${top}px`, height: `${height}px`, backgroundColor: meta.color }}
                      title={activityTitle(entry)}
                      aria-label={activityTitle(entry)}
                    >
                      <strong>{entry.short_name}</strong>
                      {entry.duration_min > 10 && <span>{timeLabel(entry.started_at)} · {entry.duration_min}m</span>}
                      {entry.duration_min >= 35 && <small>{meta.label}</small>}
                    </article>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
