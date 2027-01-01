import { useCallback, useEffect, useState } from 'react';
import {
  createExerciseEquipment,
  createExerciseMeasurement,
  createExerciseMeasurementFromAudio,
  createWorkoutSessionFromAudio,
  deleteExerciseEquipment,
  fetchExerciseDashboard,
  generateWorkoutPlanFromAudio,
  updateExerciseProfile,
  type ExerciseDashboard,
  type ExerciseSetLog,
  type ExerciseProfile,
  type WorkoutPlan,
  type WorkoutSession,
  type WorkoutPlanSession,
} from '../../api';
import { useCaptureTarget, useDataRefresh, useCapture } from '../../hooks/captureContext';
import { captureRoutes, noteRoute } from '../../lib/captureRoutes';
import { ModuleDiscovery } from '../ModuleDiscovery';


type BodySection = 'log' | 'today' | 'base' | 'equipment' | 'progress' | 'history';

const BODY_SECTIONS: Array<{ id: BodySection; index: string; label: string; description: string }> = [
  { id: 'log', index: '01', label: 'Registro', description: 'Lo que hiciste' },
  { id: 'today', index: '02', label: 'Hoy', description: 'Tu plan por voz' },
  { id: 'base', index: '03', label: 'Base', description: 'Ajustes' },
  { id: 'equipment', index: '04', label: 'Equipo', description: 'Disponible' },
  { id: 'progress', index: '05', label: 'Progreso', description: 'Medidas y PRs' },
  { id: 'history', index: '06', label: 'Historial', description: 'Sesiones' },
];

const EQUIPMENT_CATEGORIES = [
  { value: 'dumbbells', label: 'Dumbbells' },
  { value: 'bands', label: 'Bands' },
  { value: 'bench', label: 'Bench' },
  { value: 'barbell', label: 'Barbell' },
  { value: 'rack', label: 'Rack' },
  { value: 'smith', label: 'Smith machine' },
  { value: 'cable', label: 'Cable' },
  { value: 'machine_press', label: 'Press machine' },
  { value: 'machine_pull', label: 'Pull machine' },
  { value: 'machine_lower', label: 'Leg machine' },
  { value: 'pullup_bar', label: 'Pull-up bar' },
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'other', label: 'Other' },
];

const WEEK_DAYS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];

const MEASUREMENTS = [
  { key: 'weight_kg', label: 'Peso', unit: 'kg' },
  { key: 'waist_cm', label: 'Cintura', unit: 'cm' },
  { key: 'hip_cm', label: 'Cadera', unit: 'cm' },
  { key: 'chest_cm', label: 'Pecho', unit: 'cm' },
  { key: 'arm_relaxed_cm', label: 'Brazo', unit: 'cm' },
  { key: 'arm_flexed_cm', label: 'Brazo flex', unit: 'cm' },
  { key: 'thigh_cm', label: 'Muslo', unit: 'cm' },
  { key: 'calf_cm', label: 'Pantorrilla', unit: 'cm' },
] as const;

type MeasurementKey = (typeof MEASUREMENTS)[number]['key'];
type MeasurementInputs = Record<MeasurementKey, string>;

const EMPTY_MEASUREMENTS: MeasurementInputs = {
  weight_kg: '',
  waist_cm: '',
  hip_cm: '',
  chest_cm: '',
  arm_relaxed_cm: '',
  arm_flexed_cm: '',
  thigh_cm: '',
  calf_cm: '',
};

function parseNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function localDateKey(date = new Date()): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

function formatDate(dateStr: string): string {
  return new Date(`${dateStr}T12:00:00`).toLocaleDateString('es-PE', {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

function formatDateTime(timestamp: string): string {
  const date = new Date(timestamp.endsWith('Z') ? timestamp : `${timestamp}Z`);
  return date.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' });
}

function parseJsonList(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}


function setLabel(set: ExerciseSetLog): string {
  const parts: string[] = [];
  if (set.reps != null) parts.push(`${set.reps} reps`);
  if (set.weight_value != null) {
    parts.push(`${set.weight_value}${set.weight_unit ? ` ${set.weight_unit}` : ' (unidad no indicada)'}`);
  } else if (set.weight_kg != null) {
    parts.push(set.weight_kg === 0 ? 'Sin carga externa' : `${set.weight_kg} kg`);
  }
  if (set.duration_sec != null) parts.push(`${set.duration_sec} s`);
  if (set.rir != null) parts.push(`${set.rir} reps en reserva`);
  if (set.rpe != null) parts.push(`Esfuerzo ${set.rpe}/10`);
  if (set.reached_failure) parts.push('Al fallo');
  if (set.notes) parts.push(set.notes);
  return parts.join(' · ') || 'Sin más detalles';
}

function WorkoutEntry({ session }: { session: WorkoutSession }) {
  const location = session.actual_location || session.planned_location;
  const meta = [
    location === 'gym' ? 'Gym' : location === 'home' ? 'Casa' : null,
    session.duration_min != null ? `${session.duration_min} min` : null,
    session.started_at ? new Date(session.started_at).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) : null,
  ].filter(Boolean).join(' · ');
  return (
    <article className="nash-workout-entry">
      <header>
        <time dateTime={session.date}>{formatDate(session.date)}</time>
        {meta && <span>{meta}</span>}
      </header>
      <div className="nash-workout-entry-exercises">
        {!session.exercise_logs.length && <h3>{session.template_name || 'Entrenamiento registrado'}</h3>}
        {session.exercise_logs.map((exercise, index) => {
          const groups: Array<{ label: string; count: number }> = [];
          exercise.sets.forEach((set) => {
            const label = setLabel(set);
            const previous = groups[groups.length - 1];
            if (previous?.label === label) previous.count += 1;
            else groups.push({ label, count: 1 });
          });
          return (
            <div key={exercise.id || `${exercise.exercise_name}-${index}`}>
              <h3>{exercise.exercise_name}</h3>
              {exercise.equipment_context && <p>{exercise.equipment_context}</p>}
              <p className="nash-workout-entry-meta">
                {exercise.set_count != null ? `${exercise.set_count} series` : exercise.sets.length ? `${exercise.sets.length} series` : 'Series no indicadas'}
                {exercise.duration_min != null && ` · ${exercise.duration_min} min`}
              </p>
              {groups.map((group, groupIndex) => <p key={groupIndex}>{group.count > 1 ? `${group.count} × ` : ''}{group.label}</p>)}
              {exercise.notes && <p>{exercise.notes}</p>}
            </div>
          );
        })}
      </div>
      {(session.transcript || session.notes) && (
        <details className="nash-workout-transcript">
          <summary>Lo que contaste</summary>
          <p>{session.transcript || session.notes}</p>
        </details>
      )}
    </article>
  );
}

function PlanPreview({ session }: { session: WorkoutPlanSession }) {
  return (
    <div className="nash-plan-preview">
      <div className="nash-session-switcher">
        <div>
          <span>{session.location === 'gym' ? 'Gym' : 'Casa'} · {session.estimated_duration_min} min estimados</span>
          <h2>{session.name}</h2>
        </div>
      </div>
      <details className="nash-compact-details">
        <summary>Calentamiento · {session.warmup.length} pasos</summary>
        {session.warmup.map((item) => <p key={item}>{item}</p>)}
      </details>
      <div className="nash-exercise-card-list">
        {session.exercises.map((exercise, index) => (
          <article className="nash-exercise-card" key={`${exercise.catalog_id || exercise.name}-${index}`}>
            <header>
              <span className="nash-exercise-number">{String(index + 1).padStart(2, '0')}</span>
              <div><h3>{exercise.name}</h3><p>{exercise.why_for_user}</p></div>
              <div className="nash-exercise-target">
                <strong>{exercise.sets} × {exercise.rep_range}</strong>
                <span>{exercise.rest_sec} s de descanso</span>
              </div>
            </header>
            <details className="nash-exercise-details">
              <summary>Técnica</summary>
              <p>{exercise.description || exercise.coaching}</p>
              {exercise.common_mistakes && <p><strong>Evita:</strong> {exercise.common_mistakes}</p>}
              <p>{exercise.progression_tip}</p><p>{exercise.failure_guidance}</p>
            </details>
          </article>
        ))}
      </div>
    </div>
  );
}

function choiceClass(active: boolean): string {
  return `nash-choice ${active ? 'is-active' : ''}`;
}

export function Cuerpo() {
  const [dashboard, setDashboard] = useState<ExerciseDashboard | null>(null);
  const [profile, setProfile] = useState<ExerciseProfile | null>(null);
  const [workoutPlan, setWorkoutPlan] = useState<WorkoutPlan | null>(null);
  const [activeSection, setActiveSection] = useState<BodySection>('log');
  const [showDiscovery, setShowDiscovery] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [fitnessLevel, setFitnessLevel] = useState<'beginner' | 'intermediate' | 'advanced'>('beginner');
  const [primaryGoal, setPrimaryGoal] = useState<'muscle_gain' | 'strength' | 'recomposition' | 'general_fitness'>('muscle_gain');
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [minimumMinutes, setMinimumMinutes] = useState(12);
  const [optimalMinutes, setOptimalMinutes] = useState(45);
  const [heightCm, setHeightCm] = useState('180');
  const [preferredLocation, setPreferredLocation] = useState<'home' | 'gym' | 'either'>('either');
  const [hasGym, setHasGym] = useState(false);
  const [scheduleDays, setScheduleDays] = useState<string[]>([]);
  const [savingProfile, setSavingProfile] = useState(false);

  const [equipmentLocation, setEquipmentLocation] = useState<'home' | 'gym'>('home');
  const [equipmentCategory, setEquipmentCategory] = useState('dumbbells');
  const [equipmentMaxLoad, setEquipmentMaxLoad] = useState('');
  const [equipmentQuantity, setEquipmentQuantity] = useState('1');
  const [savingEquipment, setSavingEquipment] = useState(false);

  const capture = useCapture(); const voiceBusy = capture.busy || capture.isRecording;
  const [workoutTranscript, setWorkoutTranscript] = useState('');
  const [planTranscript, setPlanTranscript] = useState('');
  const [lastSavedSession, setLastSavedSession] = useState<WorkoutSession | null>(null);

  const [measurementDate, setMeasurementDate] = useState(localDateKey());
  const [measurementInputs, setMeasurementInputs] = useState<MeasurementInputs>(EMPTY_MEASUREMENTS);
  const [savingMeasurement, setSavingMeasurement] = useState(false);

  const loadData = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      const response = await fetchExerciseDashboard();
      setDashboard(response);
      setProfile(response.profile || null);
      setWorkoutPlan(response.today_plan || null);
      setError(null);
    } catch {
      setError('No pude cargar Cuerpo.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  useEffect(() => {
    if (!profile) return;
    setFitnessLevel(profile.fitness_level || 'beginner');
    setPrimaryGoal(profile.primary_goal || 'muscle_gain');
    setDaysPerWeek(profile.workout_days_per_week || 3);
    setMinimumMinutes(profile.minimum_session_min || 12);
    setOptimalMinutes(profile.optimal_session_min || profile.time_per_workout_min || 45);
    setHeightCm(profile.height_cm != null ? String(profile.height_cm) : '180');
    setPreferredLocation(profile.preferred_location || 'either');
    setHasGym(Boolean(profile.has_gym_access));
    setScheduleDays(profile.schedule_days || parseJsonList(profile.schedule_days_json));
  }, [profile]);

  const latestMeasurement = dashboard?.latest_measurement || null;
  const equipmentHome = dashboard?.equipment.filter((item) => item.location === 'home') || [];
  const equipmentGym = dashboard?.equipment.filter((item) => item.location === 'gym') || [];
  const activeSectionMeta = BODY_SECTIONS.find((section) => section.id === activeSection) || BODY_SECTIONS[0];

  const handlePlanAudio = async (response: Awaited<ReturnType<typeof generateWorkoutPlanFromAudio>>) => {
    setNotice(null);
    setError(null);
    setPlanTranscript('');

    setPlanTranscript(response.transcript || '');
    if (!response.ok || !response.plan) throw new Error(response.error || 'No pude preparar el plan.');
    setWorkoutPlan(response.plan);
    setNotice('Plan listo. Puedes cambiarlo con otra nota de voz.');
  };

  const handleWorkoutAudio = async (response: Awaited<ReturnType<typeof createWorkoutSessionFromAudio>>) => {
    setNotice(null);
    setError(null);
    setWorkoutTranscript('');

    setWorkoutTranscript(response.transcript || '');
    if (!response.ok || !response.session) throw new Error(response.error || 'No pude guardar el entrenamiento.');
    setLastSavedSession(response.session);
    setNotice('Entrenamiento guardado. Nash ya tiene estos detalles.');
    await loadData(true);
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    setError(null);
    try {
      const response = await updateExerciseProfile({
        fitness_level: fitnessLevel,
        primary_goal: primaryGoal,
        workout_days_per_week: daysPerWeek,
        minimum_session_min: minimumMinutes,
        optimal_session_min: optimalMinutes,
        time_per_workout_min: optimalMinutes,
        height_cm: parseNumber(heightCm),
        preferred_location: preferredLocation,
        has_gym_access: hasGym ? 1 : 0,
        schedule_days_json: JSON.stringify(scheduleDays),
      });
      if (!response.ok) {
        setError('No pude guardar la base.');
        return;
      }
      setNotice('Base actualizada.');
      await loadData();
    } catch {
      setError('No pude guardar la base.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAddEquipment = async () => {
    const category = EQUIPMENT_CATEGORIES.find((item) => item.value === equipmentCategory);
    if (!category) return;
    setSavingEquipment(true);
    setError(null);
    try {
      const response = await createExerciseEquipment({
        location: equipmentLocation,
        category: category.value,
        label: category.label,
        max_load_kg: parseNumber(equipmentMaxLoad) ?? undefined,
        quantity: parseNumber(equipmentQuantity) ?? 1,
      });
      if (!response.ok) {
        setError(response.error || 'No pude guardar el equipo.');
        return;
      }
      setEquipmentMaxLoad('');
      setNotice(`${category.label} agregado.`);
      await loadData();
    } catch {
      setError('No pude guardar el equipo.');
    } finally {
      setSavingEquipment(false);
    }
  };

  const handleSaveMeasurement = async () => {
    const values = Object.fromEntries(
      Object.entries(measurementInputs)
        .map(([key, value]) => [key, parseNumber(value)])
        .filter(([, value]) => value != null),
    );
    if (!Object.keys(values).length) {
      setError('Agrega al menos una medida.');
      return;
    }
    setSavingMeasurement(true);
    setError(null);
    try {
      const response = await createExerciseMeasurement({ taken_on: measurementDate, ...values });
      if (!response.ok) {
        setError('No pude guardar las medidas.');
        return;
      }
      setMeasurementInputs(EMPTY_MEASUREMENTS);
      setNotice('Medidas guardadas.');
      await loadData();
    } catch {
      setError('No pude guardar las medidas.');
    } finally {
      setSavingMeasurement(false);
    }
  };

  const handleMeasurementAudio = async (response: Awaited<ReturnType<typeof createExerciseMeasurementFromAudio>>) => {
    setError(null);

    if (!response.ok) {
      setError(response.error || 'No pude reconocer las medidas.');
      return;
    }
    setNotice(`${response.captured_fields?.length || 0} medidas guardadas.`);
    await loadData();
  };

  const toggleScheduleDay = (day: string) => {
    setScheduleDays((current) => current.includes(day)
      ? current.filter((item) => item !== day)
      : [...current, day]);
  };

  const route = activeSection === 'log' || activeSection === 'history' ? captureRoutes.workout : activeSection === 'today' ? captureRoutes.workout_plan : activeSection === 'progress' ? captureRoutes.measurements : noteRoute('body', 'Cuerpo');
  useCaptureTarget(route, async (result: Awaited<ReturnType<typeof createWorkoutSessionFromAudio>> & Awaited<ReturnType<typeof generateWorkoutPlanFromAudio>> & Awaited<ReturnType<typeof createExerciseMeasurementFromAudio>>) => {
    if (route.context === 'workout') await handleWorkoutAudio(result);
    else if (route.context === 'workout_plan') await handlePlanAudio(result);
    else if (route.context === 'measurements') await handleMeasurementAudio(result);
  });
  useDataRefresh(loadData);
  return (
    <>
      <div className="nash-body-page">
        <div className="nash-body-layout">
          <div className="body-controls">
            <label className="workspace-selector">Cuerpo<select value={activeSection} disabled={voiceBusy} onChange={e => { setActiveSection(e.target.value as BodySection); setNotice(null); setError(null); }}>{BODY_SECTIONS.map(section => <option key={section.id} value={section.id}>{section.label}</option>)}</select></label>
            <details><summary>Configuración</summary><button type="button" disabled={voiceBusy} onClick={() => setShowDiscovery(true)}>Revisar objetivos</button><button type="button" disabled={voiceBusy} onClick={() => void loadData()}>Actualizar</button></details>
          </div>

          <main className="nash-body-content">
            <header className="nash-body-content-heading">

              <h1>{activeSectionMeta.label}</h1>
            </header>

            {error && <p className="nash-inline-message is-error" role="alert">{error}</p>}
            {notice && <p className="nash-inline-message is-success" role="status">{notice}</p>}
            {loading && <div className="nash-empty-state">Preparando Cuerpo...</div>}

            {!loading && activeSection === 'log' && (
              <section className="nash-body-workspace nash-workout-log">

                {workoutTranscript && !notice && (
                  <details className="nash-compact-details" open><summary>Lo que escuchó Nash</summary><p>{workoutTranscript}</p></details>
                )}
                <div className="nash-workout-recent">
                  <header><h2>Últimos entrenamientos</h2><button type="button" disabled={voiceBusy} onClick={() => setActiveSection('history')}>Ver historial</button></header>
                  {lastSavedSession && <WorkoutEntry session={lastSavedSession} />}
                  {(dashboard?.recent_sessions || []).filter((session) => session.id !== lastSavedSession?.id).slice(0, lastSavedSession ? 2 : 3).map((session) => <WorkoutEntry key={session.id} session={session} />)}
                  {!lastSavedSession && !dashboard?.recent_sessions.length && <p className="nash-empty-line">Sin entrenamientos registrados.</p>}
                </div>
              </section>
            )}

            {!loading && activeSection === 'today' && (
              <section className="nash-body-workspace nash-workout-today">

                {planTranscript && <details className="nash-compact-details"><summary>Lo que escuchó Nash</summary><p>{planTranscript}</p></details>}
                {workoutPlan && (
                  <>
                    <PlanPreview session={workoutPlan.primary_session} />
                    <details className="nash-workout-fallback"><summary>Una alternativa más corta</summary><PlanPreview session={workoutPlan.fallback_session} /></details>
                    <p className="nash-workout-log-link">Cuando termines, <button type="button" disabled={voiceBusy} onClick={() => { setActiveSection('log'); setNotice(null); }}>cuéntalo en Registro</button>.</p>
                  </>
                )}
              </section>
            )}

            {!loading && activeSection === 'base' && (
              <section className="nash-body-workspace nash-body-base">
                <div className="nash-setting-block">
                  <span>Nivel</span>
                  <div className="nash-choice-row">
                    {(['beginner', 'intermediate', 'advanced'] as const).map((value) => (
                      <button type="button" key={value} className={choiceClass(fitnessLevel === value)} onClick={() => setFitnessLevel(value)}>
                        {value === 'beginner' ? 'Inicio' : value === 'intermediate' ? 'Medio' : 'Avanzado'}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="nash-setting-block">
                  <span>Meta</span>
                  <div className="nash-choice-row">
                    {([['muscle_gain', 'Musculo'], ['strength', 'Fuerza'], ['recomposition', 'Recomposicion'], ['general_fitness', 'General']] as const).map(([value, label]) => (
                      <button type="button" key={value} className={choiceClass(primaryGoal === value)} onClick={() => setPrimaryGoal(value)}>{label}</button>
                    ))}
                  </div>
                </div>
                <div className="nash-setting-cards">
                  <article><span>Dias</span><strong>{daysPerWeek}</strong><div>{[2, 3, 4, 5].map((value) => <button type="button" key={value} className={daysPerWeek === value ? 'is-active' : ''} onClick={() => setDaysPerWeek(value)}>{value}</button>)}</div></article>
                  <article><span>Minimo</span><strong>{minimumMinutes}<small> min</small></strong><div>{[8, 12, 15, 20].map((value) => <button type="button" key={value} className={minimumMinutes === value ? 'is-active' : ''} onClick={() => setMinimumMinutes(value)}>{value}</button>)}</div></article>
                  <article><span>Completo</span><strong>{optimalMinutes}<small> min</small></strong><div>{[30, 45, 60, 75].map((value) => <button type="button" key={value} className={optimalMinutes === value ? 'is-active' : ''} onClick={() => setOptimalMinutes(value)}>{value}</button>)}</div></article>
                  <article><span>Altura</span><strong><input type="number" value={heightCm} onChange={(event) => setHeightCm(event.target.value)} /><small> cm</small></strong></article>
                </div>
                <div className="nash-setting-block">
                  <span>Lugar</span>
                  <div className="nash-choice-row">
                    {(['home', 'gym', 'either'] as const).map((value) => (
                      <button type="button" key={value} className={choiceClass(preferredLocation === value)} onClick={() => setPreferredLocation(value)}>{value === 'home' ? 'Casa' : value === 'gym' ? 'Gym' : 'Flexible'}</button>
                    ))}
                    <button type="button" className={choiceClass(hasGym)} onClick={() => setHasGym((current) => !current)}>Acceso gym</button>
                  </div>
                </div>
                <div className="nash-setting-block">
                  <span>Dias ideales</span>
                  <div className="nash-choice-row is-days">
                    {WEEK_DAYS.map((day) => <button type="button" key={day} className={choiceClass(scheduleDays.includes(day))} onClick={() => toggleScheduleDay(day)}>{day.slice(0, 2)}</button>)}
                  </div>
                </div>
                <button type="button" className="nash-primary-action" onClick={handleSaveProfile} disabled={savingProfile}>{savingProfile ? 'Guardando...' : 'Guardar base'}</button>
              </section>
            )}

            {!loading && activeSection === 'equipment' && (
              <section className="nash-body-workspace nash-equipment-workspace">
                <div className="nash-equipment-columns">
                  {([['Casa', equipmentHome], ['Gym', equipmentGym]] as const).map(([label, items]) => (
                    <div key={label}>
                      <h2>{label}</h2>
                      {items.length === 0 && <p className="nash-empty-line">Vacio</p>}
                      {items.map((item) => (
                        <article key={item.id}>
                          <div><strong>{item.label}</strong><span>{item.max_load_kg ? `${item.max_load_kg} kg` : item.category}</span></div>
                          <button type="button" onClick={async () => { await deleteExerciseEquipment(item.id); await loadData(); }}>Quitar</button>
                        </article>
                      ))}
                    </div>
                  ))}
                </div>
                <div className="nash-equipment-add">
                  <div className="nash-segmented-control">
                    <button type="button" className={equipmentLocation === 'home' ? 'is-active' : ''} onClick={() => setEquipmentLocation('home')}>Casa</button>
                    <button type="button" className={equipmentLocation === 'gym' ? 'is-active' : ''} onClick={() => setEquipmentLocation('gym')}>Gym</button>
                  </div>
                  <select value={equipmentCategory} onChange={(event) => setEquipmentCategory(event.target.value)}>{EQUIPMENT_CATEGORIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select>
                  <label><span>Max kg</span><input type="number" min="0" step="0.5" value={equipmentMaxLoad} onChange={(event) => setEquipmentMaxLoad(event.target.value)} /></label>
                  <label><span>Cantidad</span><select value={equipmentQuantity} onChange={(event) => setEquipmentQuantity(event.target.value)}>{[1, 2, 3, 4, 5, 6].map((value) => <option key={value}>{value}</option>)}</select></label>
                  <button type="button" className="nash-primary-action" onClick={handleAddEquipment} disabled={savingEquipment}>{savingEquipment ? 'Guardando...' : 'Agregar'}</button>
                </div>
              </section>
            )}

            {!loading && activeSection === 'progress' && (
              <section className="nash-body-workspace nash-progress-workspace">
                <div className="nash-progress-voice">
                  <input type="date" value={measurementDate} onChange={(event) => setMeasurementDate(event.target.value)} aria-label="Fecha de medicion" />
                </div>

                <div className="nash-measurement-cards">
                  {MEASUREMENTS.map((measurement) => {
                    const current = latestMeasurement?.[measurement.key];
                    const change = dashboard?.measurement_change[measurement.key];
                    return (
                      <article key={measurement.key}>
                        <span>{measurement.label}</span>
                        <strong>{current ?? '-'}<small>{current != null ? measurement.unit : ''}</small></strong>
                        {change != null && <i className={change > 0 ? 'is-up' : change < 0 ? 'is-down' : ''}>{change > 0 ? '+' : ''}{change}</i>}
                        <label>
                          <input type="number" min="0" step="0.1" value={measurementInputs[measurement.key]} onChange={(event) => setMeasurementInputs((currentInputs) => ({ ...currentInputs, [measurement.key]: event.target.value }))} aria-label={`Nueva medida: ${measurement.label}`} />
                          <span>{measurement.unit}</span>
                        </label>
                      </article>
                    );
                  })}
                </div>
                <button type="button" className="nash-primary-action" onClick={handleSaveMeasurement} disabled={savingMeasurement}>{savingMeasurement ? 'Guardando...' : 'Guardar medidas'}</button>

                <details className="nash-compact-details nash-measurement-guide">
                  <summary>Como medirme</summary>
                  <p>{dashboard?.measurement_protocol.timing.best_moment}</p>
                  {dashboard?.measurement_protocol.rules.map((rule) => <p key={rule}>{rule}</p>)}
                  <div>{dashboard?.measurement_protocol.sites.map((site) => <article key={site.code}><strong>{site.label}</strong><span>{site.how}</span></article>)}</div>
                </details>

                <div className="nash-pr-grid">
                  <h2>PRs</h2>
                  {(dashboard?.records || []).length === 0 && <p className="nash-empty-line">Aun no hay PRs.</p>}
                  {(dashboard?.records || []).map((record) => (
                    <article key={record.id}>
                      <span>{formatDateTime(record.achieved_at)}</span>
                      <h3>{record.exercise_name}</h3>
                      <strong>{record.weight_kg > 0 ? `${record.weight_kg} kg x ${record.reps}` : `${record.reps} reps`}</strong>
                    </article>
                  ))}
                </div>
              </section>
            )}

            {!loading && activeSection === 'history' && (
              <section className="nash-body-workspace nash-workout-archive">
                {(dashboard?.recent_sessions || []).length === 0 && <div className="nash-empty-state">Tu primera sesion aparecera aqui.</div>}
                {(dashboard?.recent_sessions || []).map((session) => <WorkoutEntry key={session.id} session={session} />)}
              </section>
            )}
          </main>
        </div>
      </div>

      {showDiscovery && (
        <ModuleDiscovery
          module="exercise"
          title="Hablar sobre Cuerpo"
          subtitle="Equipo, energia, barreras, preferencias o cambios."
          onClose={() => { setShowDiscovery(false); void loadData(); }}
          onProfileUpdated={() => loadData()}
        />
      )}
    </>
  );
}
