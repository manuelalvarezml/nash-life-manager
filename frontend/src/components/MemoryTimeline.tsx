import { useId, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { StructuredMemory } from '../api';
import { buildMemoryTimeline, formatMemoryDate, memoryOverlaps } from '../lib/memoryTimeline';
import type { TimelineMemory } from '../lib/memoryTimeline';
import './MemoryTimeline.css';

interface MemoryTimelineProps {
  memories: StructuredMemory[];
  birthDate: string;
  today: string;
  onEditMemory?: (memory: StructuredMemory) => void;
}

type Selection = { kind: 'all' } | { kind: 'year'; year: number } | { kind: 'stage'; id: string }
  | { kind: 'unplaced'; precision: 'unknown' | 'review' } | { kind: 'memory'; id: number };

function plural(count: number, singular: string, multiple: string): string {
  return `${count} ${count === 1 ? singular : multiple}`;
}

function MemoryMoment({ entry, onEdit }: { entry: TimelineMemory; onEdit?: (memory: StructuredMemory) => void }) {
  const memory = entry.memory;
  return (
    <li className={`memory-lifetime-moment${entry.precision === 'day' ? ' is-exact' : ''}`}>
      <div className="memory-lifetime-moment-date">
        <span>{entry.dateLabel}</span>
        {entry.ageLabel && <span>{entry.ageLabel}</span>}
      </div>
      <article className="memory-lifetime-moment-card">
        <div className="memory-lifetime-moment-heading">
          <h4>{memory.title || memory.topic || 'Un momento de tu vida'}</h4>
          <span className="memory-lifetime-score" aria-label={`Relevancia ${memory.importance_score} de 10`}>{memory.importance_score}/10</span>
        </div>
        {(memory.place_name || memory.people?.length > 0) && <p className="memory-lifetime-context">
          {[memory.place_name, memory.people?.join(', ')].filter(Boolean).join(' · ')}
        </p>}
        {entry.explanation && <p className="memory-lifetime-context">{entry.explanation}</p>}
        {memory.themes?.length > 0 && <div className="memory-lifetime-themes" aria-label="Temas">
          {memory.themes.slice(0, 3).map((theme, index) => <span key={`${theme}-${index}`}>{theme}</span>)}
        </div>}
        {memory.raw_transcript && <details className="memory-lifetime-story">
          <summary>Leer el recuerdo</summary>
          <p>{memory.raw_transcript}</p>
        </details>}
        {onEdit && <button type="button" className="memory-lifetime-edit" onClick={() => onEdit(memory)}>
          {entry.precision === 'unknown' || entry.precision === 'review' ? 'Ubicar este recuerdo' : 'Revisar recuerdo'}
        </button>}
      </article>
    </li>
  );
}

export function MemoryTimeline({ memories, birthDate, today, onEditMemory }: MemoryTimelineProps) {
  const headingId = useId();
  const detailsHeadingId = useId();
  const chartDescriptionId = useId();
  const detailsRef = useRef<HTMLDivElement>(null);
  const [selection, setSelection] = useState<Selection>({ kind: 'all' });
  const [showAllRanges, setShowAllRanges] = useState(false);
  const timeline = useMemo(() => buildMemoryTimeline(memories, birthDate, today), [memories, birthDate, today]);
  const selectedStage = selection.kind === 'stage' ? timeline.stages.find((stage) => stage.id === selection.id) : null;
  const periodStart = selection.kind === 'year' ? `${selection.year}-01-01` : selectedStage?.start;
  const periodEnd = selection.kind === 'year' ? `${selection.year}-12-31` : selectedStage?.end;
  const selectedEntries = timeline.entries.filter((entry) => {
    if (selection.kind === 'memory') return entry.memory.id === selection.id;
    if (selection.kind === 'unplaced') return entry.precision === selection.precision;
    if (periodStart && periodEnd) return memoryOverlaps(entry, periodStart, periodEnd);
    return true;
  });
  const placedEntries = selectedEntries.filter((entry) => entry.start);
  const unplacedEntries = selectedEntries.filter((entry) => !entry.start);
  const relevantRanges = timeline.ranges.filter((entry) => !periodStart || !periodEnd || memoryOverlaps(entry, periodStart, periodEnd));
  const displayedRanges = showAllRanges ? relevantRanges : relevantRanges.slice(0, 6);
  const selectedTitle = selection.kind === 'year' ? `${selection.year} · ${timeline.years.find((year) => year.year === selection.year)?.ageLabel}`
    : selectedStage ? `${selectedStage.label} · ${selectedStage.ages}`
      : selection.kind === 'unplaced' ? selection.precision === 'review' ? 'Fechas por revisar' : 'Recuerdos por ubicar'
        : selection.kind === 'memory' ? 'Un momento de tu historia' : 'Tu historia, de principio a hoy';
  const step = Math.max(1, Math.ceil(timeline.years.length / 7));
  const ticks = timeline.years.filter((_, index) => index % step === 0 && timeline.years.length - 1 - index >= step / 2);
  const lastYear = timeline.years[timeline.years.length - 1];
  if (!ticks.some((tick) => tick.year === lastYear.year)) ticks.push(lastYear);
  const chartStyle = {
    '--memory-year-count': timeline.years.length,
    '--memory-chart-min': `${Math.max(600, timeline.years.length * (timeline.maxCount > 9 ? 38 : 28))}px`,
  } as CSSProperties;

  const selectRange = (entry: TimelineMemory) => {
    setSelection({ kind: 'memory', id: entry.memory.id });
    requestAnimationFrame(() => detailsRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start',
    }));
  };

  return (
    <section className="memory-lifetime" aria-labelledby={headingId}>
      <header className="memory-lifetime-header">
        <div>
          <p className="memory-lifetime-eyebrow">La línea de tu vida</p>
          <h2 id={headingId}>Toda una vida.<br />Tus momentos importantes.</h2>
        </div>
        <div className="memory-lifetime-birth">
          <span>Tu historia comienza</span>
          <strong>{formatMemoryDate(birthDate)}</strong>
          <span>{timeline.currentAge} años de vida · hasta {formatMemoryDate(today)}</span>
        </div>
      </header>

      <div className="memory-lifetime-metrics" aria-label="Tu archivo en cifras">
        <div><strong>{timeline.entries.length}</strong><span>recuerdos importantes</span></div>
        <div><strong>{timeline.exactCount}</strong><span>con fecha exacta</span></div>
        <div><strong>{timeline.approximateCount}</strong><span>con fecha aproximada</span></div>
        <div><strong>{timeline.unknownCount + timeline.reviewCount}</strong><span>por ubicar o revisar</span></div>
      </div>

      <div className="memory-lifetime-density">
        <div className="memory-lifetime-section-heading">
          <div>
            <h3>Densidad de recuerdos</h3>
            <p id={chartDescriptionId}>Cada barra cuenta los recuerdos ubicados en ese año. Selecciona un año para explorarlo.</p>
          </div>
          <div className="memory-lifetime-density-total">
            <strong>{timeline.annualCount}</strong>
            <span>en {plural(timeline.yearsRepresented, 'año', 'años')}</span>
          </div>
        </div>
        <div className="memory-lifetime-legend">
          <span><i className="is-exact" aria-hidden="true" />Fecha exacta</span>
          <span><i className="is-approximate" aria-hidden="true" />Año aproximado</span>
          <span><i className="is-range" aria-hidden="true" />Intervalo de varios años</span>
        </div>
        <p className="memory-lifetime-scroll-hint">Desliza la gráfica para recorrer todos los años.</p>
        <div className="memory-lifetime-chart-scroll" tabIndex={0} role="group" aria-label="Gráfica desplazable de toda tu vida" aria-describedby={chartDescriptionId}>
          <div className="memory-lifetime-chart" style={chartStyle}>
            <div className="memory-lifetime-bars">
              {timeline.years.map((year) => {
                const isSelected = selection.kind === 'year' && selection.year === year.year;
                const outsideStage = selectedStage && !(`${year.year}-01-01` <= selectedStage.end && `${year.year}-12-31` >= selectedStage.start);
                return <button key={year.year} type="button"
                  className={`memory-lifetime-year${isSelected ? ' is-selected' : ''}${outsideStage ? ' is-outside-stage' : ''}`}
                  aria-pressed={isSelected}
                  aria-label={`${year.year}, ${year.ageLabel}: ${plural(year.count, 'recuerdo', 'recuerdos')} ubicado${year.count === 1 ? '' : 's'} en este año. ${year.exact} con fecha exacta y ${year.approximate} con año aproximado. Ver recuerdos de este periodo.`}
                  onClick={() => setSelection(isSelected ? { kind: 'all' } : { kind: 'year', year: year.year })}>
                  {year.count > 0 && <span className="memory-lifetime-bar-count" aria-hidden="true">{year.count}</span>}
                  <span className="memory-lifetime-bar" aria-hidden="true" style={{ height: `${year.count / timeline.maxCount * 164}px` }}>
                    {year.approximate > 0 && <span className="memory-lifetime-bar-approximate" style={{ flexGrow: year.approximate }} />}
                    {year.exact > 0 && <span className="memory-lifetime-bar-exact" style={{ flexGrow: year.exact }} />}
                  </span>
                  <span className="memory-lifetime-baseline" aria-hidden="true" />
                </button>;
              })}
            </div>
            <div className="memory-lifetime-axis" aria-hidden="true">
              {ticks.map((year, index) => <span key={year.year}
                className={index === 0 ? 'is-first' : index === ticks.length - 1 ? 'is-last' : ''}
                style={{ left: `${((year.year - timeline.years[0].year) + 0.5) / timeline.years.length * 100}%` }}>{year.year}</span>)}
            </div>
          </div>
        </div>
        <div className="memory-lifetime-chart-ends"><span>{formatMemoryDate(birthDate)} · nacimiento</span><span>Hoy · {timeline.currentAge} años</span></div>
        {selection.kind === 'year' && <div className="memory-lifetime-year-detail" aria-live="polite">
          <div><strong>{selectedTitle}</strong><p>{plural(selectedEntries.length, 'recuerdo en este periodo', 'recuerdos en este periodo')}{relevantRanges.length > 0 ? ` · ${plural(relevantRanges.length, 'con fecha amplia', 'con fecha amplia')}` : ''}</p></div>
          <button type="button" onClick={() => {
            detailsRef.current?.scrollIntoView({ behavior: 'instant', block: 'start' });
          }}>Explorar este año ↓</button>
        </div>}
        <p className="memory-lifetime-gap-note">Los espacios vacíos son años que aún puedes contar. No significan que no hayan sido importantes.</p>

        {timeline.ranges.length > 0 && <div className="memory-lifetime-ranges">
          <h3>Recuerdos que abarcan varios años</h3>
          <p>{plural(timeline.ranges.length, 'recuerdo tiene', 'recuerdos tienen')} una fecha amplia. Cada uno se dibuja una sola vez como intervalo y no se suma a las barras.</p>
          {displayedRanges.length === 0 && <p>No hay intervalos que coincidan con este periodo.</p>}
          {displayedRanges.map((entry) => {
            const firstYear = Number(entry.start!.slice(0, 4));
            const last = Number(entry.end!.slice(0, 4));
            const left = (firstYear - timeline.years[0].year) / timeline.years.length * 100;
            const width = (last - firstYear + 1) / timeline.years.length * 100;
            return <button type="button" key={entry.memory.id} className="memory-lifetime-range" onClick={() => selectRange(entry)}>
              <span className="memory-lifetime-range-label"><strong>{entry.memory.title || entry.memory.topic || 'Un momento de tu vida'}</strong><span>{entry.dateLabel}</span></span>
              <span className="memory-lifetime-range-track" aria-hidden="true"><span style={{ left: `${left}%`, width: `${width}%` }} /></span>
              <span className="memory-lifetime-range-years">{firstYear === last ? firstYear : `${firstYear}–${last}`}{entry.ageLabel ? ` · ${entry.ageLabel}` : ''}</span>
            </button>;
          })}
          {relevantRanges.length > 6 && <button type="button" className="memory-lifetime-edit" onClick={() => setShowAllRanges(!showAllRanges)}>{showAllRanges ? 'Mostrar menos intervalos' : `Ver los ${relevantRanges.length} intervalos`}</button>}
        </div>}
      </div>

      <div className="memory-lifetime-explore" ref={detailsRef}>
        <h3>Explora tu historia</h3>
        <div className="memory-lifetime-filters" role="group" aria-label="Filtrar recuerdos por etapa de vida">
          <button type="button" aria-pressed={selection.kind === 'all'} onClick={() => setSelection({ kind: 'all' })}>Toda mi vida</button>
          {timeline.stages.map((stage) => <button key={stage.id} type="button" aria-pressed={selectedStage?.id === stage.id} onClick={() => setSelection({ kind: 'stage', id: stage.id })}>
            {stage.label}<span>{stage.ages}</span>
          </button>)}
          {timeline.unknownCount > 0 && <button type="button" aria-pressed={selection.kind === 'unplaced' && selection.precision === 'unknown'} onClick={() => setSelection({ kind: 'unplaced', precision: 'unknown' })}>Sin fecha<span>{plural(timeline.unknownCount, 'recuerdo', 'recuerdos')}</span></button>}
          {timeline.reviewCount > 0 && <button type="button" aria-pressed={selection.kind === 'unplaced' && selection.precision === 'review'} onClick={() => setSelection({ kind: 'unplaced', precision: 'review' })}>Por revisar<span>{plural(timeline.reviewCount, 'fecha', 'fechas')}</span></button>}
        </div>
        <div className="memory-lifetime-results-heading" aria-live="polite">
          <h3 id={detailsHeadingId}>{selectedTitle}</h3>
          <p>{plural(selectedEntries.length, 'recuerdo', 'recuerdos')}{periodStart && relevantRanges.length > 0 ? ' · incluye intervalos que podrían coincidir con este periodo' : ''}</p>
        </div>
        {selection.kind === 'all' && <div className="memory-lifetime-origin"><span aria-hidden="true">✳</span><div><strong>Naciste</strong><p>{formatMemoryDate(birthDate)}</p></div></div>}
        {placedEntries.length > 0 && <ol className="memory-lifetime-moments" aria-labelledby={detailsHeadingId}>
          {placedEntries.map((entry) => <MemoryMoment key={entry.memory.id} entry={entry} onEdit={onEditMemory} />)}
        </ol>}
        {unplacedEntries.length > 0 && <div className="memory-lifetime-unplaced">
          {selection.kind !== 'unplaced' && <h3>Una parte de tu historia aún por ubicar</h3>}
          <ol className="memory-lifetime-moments">
            {unplacedEntries.map((entry) => <MemoryMoment key={entry.memory.id} entry={entry} onEdit={onEditMemory} />)}
          </ol>
        </div>}
        {selectedEntries.length === 0 && <div className="memory-lifetime-empty">
          <h4>{timeline.entries.length === 0 ? 'Tu historia tiene espacio para empezar.' : 'Esta parte de tu vida está por contar.'}</h4>
          <p>Un primer encuentro, una despedida, un lugar que te cambió. Graba un momento importante y cuéntanos cuándo ocurrió.</p>
        </div>}
        {selection.kind === 'all' && <div className="memory-lifetime-present"><span aria-hidden="true" /><p>Hoy · tu historia continúa</p></div>}
      </div>
    </section>
  );
}
