import { useState, useEffect } from 'react';
import { fetchDebugLast } from '../../api';

interface DebugData {
  counts: {
    entries: number;
    memories: number;
    facts: number;
    semantic_units: number;
  };
  last_entry: {
    id: number;
    timestamp: string;
    entry_type: string;
    raw_transcript: string;
    summary: string;
    energy_level: number | null;
    audio_path: string | null;
  } | null;
  recent_facts: Array<{
    id: number;
    domain: string;
    statement: string;
    fact_type: string;
    confidence: string;
    created_at: string;
  }>;
  last_synthesis_at: string | null;
  implementation_status: Record<string, boolean>;
}

const FEATURE_LABELS: Record<string, string> = {
  audio_transcription: 'Transcripción de audio (OpenAI)',
  diary_entries: 'Entradas de diario',
  profile_facts: 'Hechos del perfil',
  memories: 'Memorias',
  semantic_decomposition: 'Descomposición semántica',
  chroma_ingestion: 'Ingesta a ChromaDB',
  semantic_retrieval: 'Recuperación semántica en contexto',
  profile_synthesis_manual: 'Síntesis de perfil (manual)',
  profile_synthesis_auto: 'Síntesis de perfil (automática)',
  question_engine: 'Motor de preguntas diarias',
  self_profile_facts: 'Perfil biográfico (Sobre Mi)',
  work_module: 'Módulo de trabajo',
  goals_calendar: 'Metas y calendario',
  body_module: 'Módulo cuerpo (nutrición/ejercicio)',
  finance_module: 'Módulo finanzas',
};

const CONFIDENCE_STYLES: Record<string, { icon: string; color: string }> = {
  emerging: { icon: '~', color: 'text-[var(--nash-text-muted)]' },
  developing: { icon: '?', color: 'text-[var(--nash-warning)]' },
  established: { icon: '✓', color: 'text-[var(--nash-success)]' },
};

const FACT_TYPE_STYLES: Record<string, string> = {
  declared: 'bg-[var(--nash-prussian-soft)] text-[var(--nash-prussian)]',
  behavioral: 'bg-[var(--nash-lime-soft)] text-[var(--nash-success)]',
  inferred: 'bg-[var(--nash-lilac-soft)] text-[var(--nash-wine)]',
  contradicted: 'bg-[var(--nash-error-soft)] text-[var(--nash-error)]',
};

function formatRelativeTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'ahora';
  if (diffMins < 60) return `hace ${diffMins}m`;
  if (diffHours < 24) return `hace ${diffHours}h`;
  return `hace ${diffDays}d`;
}

export function Dev() {
  const [debug, setDebug] = useState<DebugData | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'status' | 'data'>('status');

  const refresh = async () => {
    setLoading(true);
    try {
      const debugData = await fetchDebugLast();
      setDebug(debugData);
    } catch (e) {
      console.error('Error loading debug data:', e);
    }
    setLoading(false);
  };

  useEffect(() => {
    const initialRefresh = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(initialRefresh);
  }, []);

  const implementedCount = debug?.implementation_status
    ? Object.values(debug.implementation_status).filter(Boolean).length
    : 0;
  const totalFeatures = debug?.implementation_status
    ? Object.keys(debug.implementation_status).length
    : 0;

  return (
    <div className="nash-quiet-page nash-dev-page">
      <header className="nash-quiet-hero nash-quiet-hero--dev">
        <div>

          <h1>Diagnóstico</h1>
        </div>
        <div className="nash-quiet-hero-side">
          <strong>{implementedCount}/{totalFeatures}</strong>
          <span>módulos activos</span>
        </div>
        <div className="nash-quiet-actions">
        <button
          onClick={refresh}
          disabled={loading}
          className="nash-pill-action is-primary"
        >
          {loading ? (
            <span className="inline-block w-3 h-3 border border-current border-t-transparent rounded-full animate-spin" />
          ) : (
            '↻'
          )}
          <span>Actualizar</span>
        </button>
        </div>
      </header>

      <nav className="nash-view-switcher" aria-label="Vistas de desarrollo">
        <button onClick={() => setView('status')} className={view === 'status' ? 'is-active' : ''}>Estado<span>{implementedCount}</span></button>
        <button onClick={() => setView('data')} className={view === 'data' ? 'is-active' : ''}>Datos<span>{debug?.recent_facts.length || 0}</span></button>
      </nav>

      {debug && view === 'data' && (
        <div className="nash-dev-stat-grid">
          <StatCard label="Entradas" value={debug.counts.entries} />
          <StatCard label="Memorias" value={debug.counts.memories} />
          <StatCard label="Hechos" value={debug.counts.facts} />
          <StatCard label="Unidades Semánticas" value={debug.counts.semantic_units} />
        </div>
      )}

      {debug?.implementation_status && view === 'status' && (
        <div className="nash-dev-status">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-medium">Estado de Implementación</h3>
            <span className="text-lg text-[var(--nash-text-muted)]">
              {implementedCount}/{totalFeatures} completado
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {Object.entries(debug.implementation_status).map(([feature, done]) => (
              <div
                key={feature}
                className={`flex items-center gap-2 text-lg py-1 ${
                  done ? 'text-[var(--nash-text)]' : 'text-[var(--nash-text-muted)]'
                }`}
              >
                <span className={done ? 'text-[var(--nash-success)]' : 'text-[var(--nash-text-muted)]'}>
                  {done ? '✓' : '○'}
                </span>
                <span>{FEATURE_LABELS[feature] || feature}</span>
              </div>
            ))}
          </div>
          {/* Progress bar */}
          <div className="mt-4 h-1.5 bg-[var(--nash-surface-2)] rounded-full overflow-hidden">
            <div
              className="h-full bg-[var(--nash-success)] transition-all duration-500"
              style={{ width: `${(implementedCount / totalFeatures) * 100}%` }}
            />
          </div>
        </div>
      )}

      {view === 'status' && <div className="nash-dev-system-grid">
        <div className="bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg p-3">
          <p className="text-lg text-[var(--nash-text-muted)] mb-1">Última síntesis</p>
          <p className="text-lg">
            {debug?.last_synthesis_at ? (
              <>
                <span className="text-[var(--nash-success)]">●</span>{' '}
                {formatRelativeTime(debug.last_synthesis_at)}
              </>
            ) : (
              <span className="text-[var(--nash-text-muted)]">Nunca</span>
            )}
          </p>
        </div>
        <div className="bg-[var(--nash-surface)] border border-[var(--nash-border)] rounded-lg p-3">
          <p className="text-lg text-[var(--nash-text-muted)] mb-1">Modelo LLM</p>
          <p className="text-lg">
            <span className="text-[var(--nash-accent)]">OpenAI API</span>
          </p>
        </div>
      </div>}

      {/* Recent Facts (Color-coded) */}
      {debug && view === 'data' && debug.recent_facts.length > 0 && (
        <div className="nash-dev-facts">
          <h3 className="text-lg font-medium mb-3">Hechos Recientes</h3>
          <div className="space-y-2">
            {debug.recent_facts.map((fact) => {
              const conf = CONFIDENCE_STYLES[fact.confidence] || CONFIDENCE_STYLES.emerging;
              const typeStyle = FACT_TYPE_STYLES[fact.fact_type] || 'bg-[var(--nash-surface-2)] text-[var(--nash-text-muted)]';
              return (
                <div key={fact.id} className="flex items-start gap-2 text-lg">
                  <span className={`${conf.color} text-lg leading-none mt-0.5`}>{conf.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-0.5">
                      <span className="text-lg text-[var(--nash-accent)]">[{fact.domain}]</span>
                      <span className={`text-lg px-1.5 py-0.5 rounded ${typeStyle}`}>
                        {fact.fact_type}
                      </span>
                      <span className="text-lg text-[var(--nash-text-muted)]">
                        {formatRelativeTime(fact.created_at)}
                      </span>
                    </div>
                    <p className="text-[var(--nash-text)]">{fact.statement}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

    </div>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="nash-dev-stat">
      <p className="text-2xl text-[var(--nash-accent)] font-bold">{value}</p>
      <p className="text-lg text-[var(--nash-text-muted)] mt-1">{label}</p>
    </div>
  );
}
