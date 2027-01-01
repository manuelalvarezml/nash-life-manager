import type { StructuredMemory } from '../api';

export type MemoryPrecision = 'day' | 'year' | 'range' | 'age' | 'unknown' | 'review';

export interface TimelineMemory {
  memory: StructuredMemory;
  precision: MemoryPrecision;
  start: string | null;
  end: string | null;
  dateLabel: string;
  ageLabel: string | null;
  explanation: string | null;
  annualYear: number | null;
}

export interface MemoryYear {
  year: number;
  exact: number;
  approximate: number;
  count: number;
  ageLabel: string;
}

export interface MemoryLifeStage {
  id: string;
  label: string;
  ages: string;
  start: string;
  end: string;
}

const DAY = 86_400_000;

/** Parse date-only values strictly, without the browser's timezone or date rollover. */
export function parseMemoryDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(0);
  date.setUTCHours(12, 0, 0, 0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date
    : null;
}

function iso(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function anniversary(birth: string, age: number): string {
  const date = parseMemoryDate(birth)!;
  date.setUTCFullYear(date.getUTCFullYear() + age);
  return iso(date);
}

function dayBefore(value: string): string {
  return iso(new Date(parseMemoryDate(value)!.getTime() - DAY));
}

export function memoryAgeOn(date: string, birth: string): number {
  const yearDifference = Number(date.slice(0, 4)) - Number(birth.slice(0, 4));
  return yearDifference - (date.slice(5) < birth.slice(5) ? 1 : 0);
}

export function formatMemoryDate(value: string): string {
  return parseMemoryDate(value)!.toLocaleDateString('es-PE', {
    day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

function agesLabel(start: string, end: string, birth: string): string {
  const first = memoryAgeOn(start, birth);
  const last = memoryAgeOn(end, birth);
  if (first === 0 && last === 0) return 'Menos de 1 año';
  return first === last ? `${first} ${first === 1 ? 'año' : 'años'}` : `${first}–${last} años`;
}

function unplaced(memory: StructuredMemory, precision: 'unknown' | 'review', explanation: string): TimelineMemory {
  return { memory, precision, start: null, end: null, dateLabel: precision === 'unknown' ? 'Sin fecha todavía' : 'Fecha por revisar', ageLabel: null, explanation, annualYear: null };
}

function placeMemory(memory: StructuredMemory, birth: string, today: string): TimelineMemory {
  let start: string;
  let end: string;
  let dateLabel: string;
  let precision: MemoryPrecision;
  let narrowedByAge = false;
  if (memory.occurred_date) {
    if (!parseMemoryDate(memory.occurred_date)) return unplaced(memory, 'review', 'La fecha guardada no es una fecha válida.');
    start = end = memory.occurred_date;
    dateLabel = formatMemoryDate(start);
    precision = 'day';
  } else if (memory.occurred_year_start != null || memory.occurred_year_end != null) {
    const first = memory.occurred_year_start ?? memory.occurred_year_end!;
    const last = memory.occurred_year_end ?? first;
    if (![first, last].every((year) => Number.isInteger(year) && year >= 1 && year <= 9999) || first > last) {
      return unplaced(memory, 'review', 'El intervalo de años guardado necesita una revisión.');
    }
    start = `${String(first).padStart(4, '0')}-01-01`;
    end = `${String(last).padStart(4, '0')}-12-31`;
    dateLabel = first === last ? `${first} · año aproximado` : `${first}–${last} · intervalo aproximado`;
    precision = first === last ? 'year' : 'range';
    if (memory.age_start != null || memory.age_end != null) {
      const firstAge = memory.age_start ?? memory.age_end!;
      const lastAge = memory.age_end ?? firstAge;
      if (![firstAge, lastAge].every((age) => Number.isInteger(age) && age >= 0 && age <= 150) || firstAge > lastAge) {
        return unplaced(memory, 'review', 'La edad guardada necesita una revisión.');
      }
      const ageStart = anniversary(birth, firstAge);
      const ageEnd = dayBefore(anniversary(birth, lastAge + 1));
      start = ageStart > start ? ageStart : start;
      end = ageEnd < end ? ageEnd : end;
      if (start > end) return unplaced(memory, 'review', 'El año y la edad guardados no coinciden. Revisa cuándo ocurrió este recuerdo.');
      narrowedByAge = true;
    }
  } else if (memory.age_start != null || memory.age_end != null) {
    const first = memory.age_start ?? memory.age_end!;
    const last = memory.age_end ?? first;
    if (![first, last].every((age) => Number.isInteger(age) && age >= 0 && age <= 150) || first > last) {
      return unplaced(memory, 'review', 'La edad guardada necesita una revisión.');
    }
    start = anniversary(birth, first);
    end = dayBefore(anniversary(birth, last + 1));
    dateLabel = first === last ? `A los ${first} ${first === 1 ? 'año' : 'años'}` : `Entre los ${first} y ${last} años`;
    precision = 'age';
  } else {
    return unplaced(memory, 'unknown', 'Puedes añadir el año o la edad que tenías para ubicarlo en tu historia.');
  }

  if (end < birth || start > today) {
    return unplaced(memory, 'review', end < birth
      ? `${dateLabel}. Esta fecha queda antes de tu nacimiento.`
      : `${dateLabel}. Esta fecha queda después de hoy.`);
  }

  const clipped = start < birth || end > today;
  // A year or age is an interval, not an invented January 1 or birthday event.
  start = start < birth ? birth : start;
  end = end > today ? today : end;
  const explanation = precision === 'age' || narrowedByAge
    ? `Periodo posible: ${formatMemoryDate(start)} – ${formatMemoryDate(end)}.${clipped ? ' Limitado a tu vida hasta hoy.' : ''}`
    : clipped && precision !== 'day' ? 'Se muestra la parte de este periodo comprendida entre tu nacimiento y hoy.' : null;
  // Only events already located within one calendar year contribute to annual density.
  // Multi-year intervals remain single memories and get their own range lanes.
  const annualYear = start.slice(0, 4) === end.slice(0, 4) ? Number(start.slice(0, 4)) : null;
  return { memory, precision, start, end, dateLabel, ageLabel: agesLabel(start, end, birth), explanation, annualYear };
}

export function memoryOverlaps(entry: TimelineMemory, start: string, end: string): boolean {
  return Boolean(entry.start && entry.end && entry.start <= end && entry.end >= start);
}

export function buildMemoryTimeline(memories: StructuredMemory[], birth: string, today: string) {
  if (!parseMemoryDate(birth) || !parseMemoryDate(today) || birth > today) throw new Error('Invalid lifetime dates');
  const entries = memories
    .filter((memory) => memory.importance_score != null && memory.importance_score >= 7)
    .map((memory) => placeMemory(memory, birth, today))
    .sort((a, b) => (a.start ?? '9999').localeCompare(b.start ?? '9999') || a.memory.id - b.memory.id);
  const years: MemoryYear[] = [];
  for (let year = Number(birth.slice(0, 4)); year <= Number(today.slice(0, 4)); year++) {
    const yearEntries = entries.filter((entry) => entry.annualYear === year);
    const start = `${year}-01-01` < birth ? birth : `${year}-01-01`;
    const end = `${year}-12-31` > today ? today : `${year}-12-31`;
    const exact = yearEntries.filter((entry) => entry.precision === 'day').length;
    years.push({ year, exact, approximate: yearEntries.length - exact, count: yearEntries.length, ageLabel: agesLabel(start, end, birth) });
  }
  const stages: MemoryLifeStage[] = [
    { id: 'childhood', label: 'Infancia', ages: '0–12 años', first: 0, last: 12 },
    { id: 'adolescence', label: 'Adolescencia', ages: '13–17 años', first: 13, last: 17 },
    { id: 'youth', label: 'Juventud', ages: '18–24 años', first: 18, last: 24 },
    { id: 'adulthood', label: 'Adultez', ages: '25 años en adelante', first: 25, last: 150 },
  ].map(({ id, label, ages, first, last }) => ({ id, label, ages, start: anniversary(birth, first), end: dayBefore(anniversary(birth, last + 1)) }))
    .filter((stage) => stage.start <= today)
    .map((stage) => ({ ...stage, end: stage.end > today ? today : stage.end }));

  return {
    birth, today, entries, years, stages,
    annualCount: entries.filter((entry) => entry.annualYear != null).length,
    ranges: entries.filter((entry) => entry.start && entry.annualYear == null),
    exactCount: entries.filter((entry) => entry.precision === 'day').length,
    approximateCount: entries.filter((entry) => ['year', 'range', 'age'].includes(entry.precision)).length,
    unknownCount: entries.filter((entry) => entry.precision === 'unknown').length,
    reviewCount: entries.filter((entry) => entry.precision === 'review').length,
    yearsRepresented: years.filter((year) => year.count > 0).length,
    maxCount: Math.max(1, ...years.map((year) => year.count)),
    currentAge: memoryAgeOn(today, birth),
  };
}
