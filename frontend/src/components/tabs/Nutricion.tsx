import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createNutritionEntry,
  fetchNutritionEntries,
  fetchNutritionProfile,
  type FoodEntry,
  type NutritionDailyTotals,
  type NutritionProfile,
} from '../../api';
import { useCaptureTarget, useDataRefresh } from '../../hooks/captureContext';
import { captureRoutes } from '../../lib/captureRoutes';
import { ModuleDiscovery } from '../ModuleDiscovery';

const MEAL_LABELS: Record<FoodEntry['meal_type'], string> = {
  breakfast: 'Desayuno',
  lunch: 'Almuerzo',
  dinner: 'Cena',
  snack: 'Snack',
};

type DailyNutrition = NutritionDailyTotals & { date: string; entries: number };

function toLocalDate(timestamp: string): Date {
  return new Date(timestamp.endsWith('Z') ? timestamp : `${timestamp}Z`);
}

function dayKey(timestamp: string): string {
  const date = toLocalDate(timestamp);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

function formatTime(timestamp: string): string {
  return toLocalDate(timestamp).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' });
}

function formatDay(dateKey: string, compact = false): string {
  const date = new Date(`${dateKey}T12:00:00`);
  return date.toLocaleDateString('es-PE', compact
    ? { weekday: 'short' }
    : { weekday: 'long', day: 'numeric', month: 'short' });
}

function groupByDay(entries: FoodEntry[]): DailyNutrition[] {
  const grouped = new Map<string, DailyNutrition>();
  entries.forEach((entry) => {
    const date = dayKey(entry.timestamp);
    const current = grouped.get(date) || {
      date,
      protein: 0,
      carbs: 0,
      fat: 0,
      calories: 0,
      entries: 0,
    };
    current.protein += entry.protein_g || 0;
    current.carbs += entry.carbs_g || 0;
    current.fat += entry.fat_g || 0;
    current.calories += entry.calories || 0;
    current.entries += 1;
    grouped.set(date, current);
  });
  return Array.from(grouped.values()).sort((a, b) => a.date.localeCompare(b.date)).slice(-10);
}

export function Nutricion() {
  const [profile, setProfile] = useState<NutritionProfile | null>(null);
  const [totals, setTotals] = useState<NutritionDailyTotals>({ protein: 0, carbs: 0, fat: 0, calories: 0 });
  const [entries, setEntries] = useState<FoodEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastMessage, setLastMessage] = useState<string | null>(null);
  const [showDiscovery, setShowDiscovery] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [profileResponse, entriesResponse] = await Promise.all([
        fetchNutritionProfile(),
        fetchNutritionEntries({ today: false, limit: 240 }),
      ]);
      setProfile(profileResponse.profile || null);
      setTotals(profileResponse.daily_totals || { protein: 0, carbs: 0, fat: 0, calories: 0 });
      setEntries(entriesResponse.entries || []);
      setError(null);
    } catch {
      setError('No pude cargar Nutricion.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const dailyHistory = useMemo(() => groupByDay(entries), [entries]);
  const recentEntries = useMemo(
    () => [...entries].sort((a, b) => toLocalDate(b.timestamp).getTime() - toLocalDate(a.timestamp).getTime()).slice(0, 16),
    [entries],
  );
  const chartMax = Math.max(profile?.calorie_target || 0, ...dailyHistory.map((day) => day.calories), 1);
  const proteinTarget = profile?.protein_target_g || 0;
  const proteinPct = proteinTarget ? Math.min(100, Math.round((totals.protein / proteinTarget) * 100)) : 0;

  const handleFoodAudio = async (result: Awaited<ReturnType<typeof createNutritionEntry>>) => {
    setError(null);
    setLastMessage(null);

    if (!result.ok || !result.entry) {
      setError(result.error || 'No pude guardar esta comida.');
      return;
    }
    const calories = result.entry.calories != null ? `${Math.round(result.entry.calories)} kcal` : 'macros pendientes';
    setLastMessage(`${result.entry.description} · ${calories}`);
    await loadData();
  };

  useCaptureTarget(captureRoutes.nutrition, handleFoodAudio);
  useDataRefresh(loadData);
  return (
    <>
      <div className="nash-nutrition-page">
        <header className="nash-module-header nash-module-header--nutrition">
          <div>

            <h1>Nutrición</h1>
          </div>
          <div className="nash-nutrition-voice">
            <button type="button" className="nash-soft-pill" onClick={() => setShowDiscovery(true)}>
              Objetivos
            </button>
          </div>
        </header>

        {error && <p className="nash-inline-message is-error">{error}</p>}
        {lastMessage && <p className="nash-inline-message is-success">{lastMessage}</p>}
        {loading ? (
          <div className="nash-empty-state">Ordenando registros...</div>
        ) : (
          <>
            <section className="nash-nutrition-today" aria-label="Balance de hoy">
              <article className="nash-nutrition-protein-card">
                <span>Proteina</span>
                <strong>{Math.round(totals.protein)}<small>g</small></strong>
                <div><i style={{ width: `${proteinPct}%` }} /></div>
                <small>{proteinTarget ? `${proteinPct}% de ${Math.round(proteinTarget)}g` : 'define tu meta'}</small>
              </article>
              <article><span>Energia</span><strong>{Math.round(totals.calories)}</strong><small>kcal</small></article>
              <article><span>Carbs</span><strong>{Math.round(totals.carbs)}</strong><small>g</small></article>
              <article><span>Grasa</span><strong>{Math.round(totals.fat)}</strong><small>g</small></article>
            </section>

            <details className="nash-nutrition-history instrument-details"><summary>Últimos 10 días</summary>
              <div className="nash-section-title">
                <span>10 dias</span>
                <h2>Ritmo</h2>
              </div>
              {dailyHistory.length === 0 ? (
                <div className="nash-empty-state">Tu curva aparece con el primer registro.</div>
              ) : (
                <div className="nash-nutrition-chart" aria-label="Calorias y proteina por dia">
                  {dailyHistory.map((day) => {
                    const proteinHeight = proteinTarget ? Math.min(100, (day.protein / proteinTarget) * 100) : 0;
                    return (
                      <div className="nash-nutrition-chart-day" key={day.date} title={`${formatDay(day.date)}: ${Math.round(day.calories)} kcal, ${Math.round(day.protein)}g proteina`}>
                        <div className="nash-nutrition-chart-bars">
                          <i className="is-calories" style={{ height: `${Math.max(5, (day.calories / chartMax) * 100)}%` }} />
                          <i className="is-protein" style={{ height: `${Math.max(day.protein ? 5 : 0, proteinHeight)}%` }} />
                        </div>
                        <span>{formatDay(day.date, true).slice(0, 2)}</span>
                      </div>
                    );
                  })}
                  <div className="nash-nutrition-chart-legend"><i /> kcal <i /> proteina</div>
                </div>
              )}
            </details>

            <details className="nash-food-timeline instrument-details"><summary>Comidas recientes</summary>
              <div className="nash-section-title">
                <span>Reciente</span>
                <h2>Timeline</h2>
              </div>
              {recentEntries.length === 0 ? (
                <div className="nash-empty-state">Habla despues de comer. Nada mas.</div>
              ) : (
                <div className="nash-food-timeline-list">
                  {recentEntries.map((entry, index) => {
                    const currentDay = dayKey(entry.timestamp);
                    const previousDay = index > 0 ? dayKey(recentEntries[index - 1].timestamp) : null;
                    const confidence = entry.estimate_confidence == null ? null : Math.round(entry.estimate_confidence * 100);
                    return (
                      <div className="nash-food-timeline-row" key={entry.id}>
                        <div className="nash-food-timeline-axis"><i /><span>{formatTime(entry.timestamp)}</span></div>
                        <article>
                          {currentDay !== previousDay && <time>{formatDay(currentDay)}</time>}
                          <div className="nash-food-entry-head">
                            <span>{MEAL_LABELS[entry.meal_type]}</span>
                            <strong>{entry.calories != null ? `${Math.round(entry.calories)} kcal` : 'sin estimar'}</strong>
                          </div>
                          <h3>{entry.description}</h3>
                          <div className="nash-food-macros">
                            <span>P {Math.round(entry.protein_g || 0)}g</span>
                            <span>C {Math.round(entry.carbs_g || 0)}g</span>
                            <span>G {Math.round(entry.fat_g || 0)}g</span>
                            {confidence != null && <span className={confidence < 55 ? 'is-low' : ''}>~{confidence}%</span>}
                          </div>
                        </article>
                      </div>
                    );
                  })}
                </div>
              )}
            </details>
          </>
        )}
      </div>

      {showDiscovery && (
        <ModuleDiscovery
          module="nutrition"
          title="Objetivos de nutricion"
          subtitle="Peso, proteina, restricciones y contexto."
          onClose={() => {
            setShowDiscovery(false);
            void loadData();
          }}
          onProfileUpdated={loadData}
        />
      )}
    </>
  );
}
