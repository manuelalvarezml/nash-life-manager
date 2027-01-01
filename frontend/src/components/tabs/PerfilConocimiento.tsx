import { AppleNotesAccess } from '../AppleNotesAccess';
import { useState, useEffect } from 'react';
import { fetchProfile, postProfileSynthesize } from '../../api';

const DOMAIN_LABELS: Record<string, string> = {
  identity: 'Identidad',
  patterns: 'Patrones',
  sabotage: 'Autosabotaje',
  strengths: 'Fortalezas',
  relationships: 'Relaciones',
  narrative: 'Narrativa',
  goals: 'Metas',
};

const FACT_TYPE_LABELS: Record<string, string> = {
  declared: 'Declarado por ti',
  behavioral: 'Observado (conducta)',
  inferred: 'Inferido',
  contradicted: 'En tensión / contradicción',
};

const CONFIDENCE_LABELS: Record<string, string> = {
  emerging: 'Emergente',
  developing: 'En desarrollo',
  established: 'Establecido',
};

function formatWhen(ts: string): string {
  const d = new Date(ts + 'Z');
  return d.toLocaleDateString('es-MX', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

interface SummaryRow {
  domain: string;
  summary_text: string;
  last_updated: string;
}

interface FactRow {
  id: number;
  domain: string;
  statement: string;
  fact_type: string;
  confidence: string;
  weight: number;
  source_type: string | null;
}

interface MemoryRow {
  id: number;
  timestamp: string;
  topic: string;
  raw_transcript: string;
  life_period: string;
}

export function PerfilConocimiento() {
  const [summaries, setSummaries] = useState<SummaryRow[]>([]);
  const [facts, setFacts] = useState<FactRow[]>([]);
  const [memories, setMemories] = useState<MemoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [synthBusy, setSynthBusy] = useState(false);
  const [synthMessage, setSynthMessage] = useState<string | null>(null);
  const [view, setView] = useState<'summaries' | 'facts' | 'memories'>('summaries');

  const refresh = () => {
    setLoading(true);
    setSynthMessage(null);
    fetchProfile()
      .then(
        (data: {
          summaries: SummaryRow[];
          facts: FactRow[];
          memories?: MemoryRow[];
        }) => {
          setSummaries(data.summaries || []);
          setFacts(data.facts || []);
          setMemories(data.memories || []);
        },
      )
      .catch(() => {})
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    refresh();
  }, []);

  const runSynthesize = async () => {
    setSynthBusy(true);
    setSynthMessage(null);
    try {
      const res = await postProfileSynthesize();
      setSynthMessage((res as { message?: string }).message || 'Listo.');
      await refresh();
    } catch {
      setSynthMessage('No se pudo regenerar. Inténtalo de nuevo en unos momentos.');
    } finally {
      setSynthBusy(false);
    }
  };

  const hasFacts = facts.length > 0;
  const hasMemories = memories.length > 0;
  const domainFilled = summaries.some((s) => (s.summary_text || '').trim());

  return (
    <div className="nash-quiet-page nash-knowledge-page">
      <header className="nash-quiet-hero nash-quiet-hero--knowledge">
        <div>

          <h1>Lo que sabe</h1>
        </div>
        <div className="nash-quiet-hero-side">
          <strong>{facts.length}</strong>
          <span>hechos activos</span>
        </div>
        <div className="nash-quiet-actions">
          <button
            type="button"
            onClick={refresh}
            className="nash-pill-action"
          >
            Actualizar
          </button>
          <button
            type="button"
            disabled={synthBusy}
            onClick={runSynthesize}
            className="nash-pill-action is-primary"
          >
            {synthBusy ? 'Pensando...' : 'Actualizar lectura'}
          </button>
        </div>
      </header>
      <AppleNotesAccess />

      <label className="workspace-selector">Ver<select value={view} onChange={e => setView(e.target.value as typeof view)}><option value="summaries">Lectura</option><option value="facts">Hechos</option><option value="memories">Memorias</option></select></label>

      <details className="nash-compact-details">
        <summary>Cómo aprende Nash</summary>
        <p>Los hechos y recuerdos nacen de tus conversaciones. “Actualizar lectura” vuelve a sintetizar lo aprendido por áreas sin sacar tus datos de su flujo privado.</p>
      </details>

      {synthMessage && (
        <p className="text-lg text-[var(--nash-text-muted)]">{synthMessage}</p>
      )}

      {loading && <p className="text-lg text-[var(--nash-text-muted)]">Cargando…</p>}

      {!loading && view === 'summaries' && summaries.length > 0 && (
        <section className="nash-knowledge-grid">
          {!domainFilled && (
            <p className="text-lg text-[var(--nash-warning)] mb-2">
              Los dominios estan vacios hasta que pulses "Regenerar resumenes por dominio".
            </p>
          )}
          <div className="nash-knowledge-cards">
            {summaries.map((s) => {
              const text = (s.summary_text || '').trim();
              return (
                <div
                  key={s.domain}
                  className="nash-knowledge-card"
                >
                  <p className="text-lg text-[var(--nash-accent)] uppercase tracking-wide mb-1">
                    {DOMAIN_LABELS[s.domain] || s.domain}
                  </p>
                  <p className="text-[var(--nash-text)] leading-relaxed">
                    {text || <span className="text-[var(--nash-text-muted)]">Sin resumen aún.</span>}
                  </p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!loading && view === 'facts' && hasFacts && (
        <section className="nash-fact-list">
          <ul>
            {facts.map((f) => (
              <li
                key={f.id}
                className="nash-fact-card"
              >
                <span className="text-lg text-[var(--nash-text-muted)]">
                  {DOMAIN_LABELS[f.domain] || f.domain} · {FACT_TYPE_LABELS[f.fact_type] || f.fact_type} ·{' '}
                  {CONFIDENCE_LABELS[f.confidence] || f.confidence}
                  {f.source_type ? ` · origen: ${f.source_type}` : ''}
                </span>
                <p className="text-[var(--nash-text)] mt-1 leading-relaxed">{f.statement}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!loading && view === 'memories' && hasMemories && (
        <section className="nash-knowledge-cards">
            {memories.map((m) => (
              <div
                key={m.id}
                className="nash-knowledge-card"
              >
                <p className="text-lg text-[var(--nash-accent)]">{m.topic}</p>
                <p className="text-lg text-[var(--nash-text-muted)] mt-0.5">
                  {formatWhen(m.timestamp)} · {m.life_period}
                </p>
                <p className="text-lg text-[var(--nash-text-muted)] mt-2 line-clamp-4 leading-relaxed">
                  {m.raw_transcript}
                </p>
              </div>
            ))}
        </section>
      )}
    </div>
  );
}
