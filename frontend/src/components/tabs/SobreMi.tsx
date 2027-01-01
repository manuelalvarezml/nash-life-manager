import { useState, useEffect } from 'react';
import { deviceZone, localDate, zoneChoices } from '../../lib/profileBasics';
import { fetchSelfProfile, fetchSelfProfileSections, updateSelfProfile } from '../../api';
import type { SelfProfile } from '../../api';

const SECTION_LABELS: Record<string, string> = {
  basics: 'Datos sugeridos',
  identity: 'Identidad',
  current: 'Situación actual',
  family: 'Familia y orígenes',
  education: 'Educación',
  career: 'Carrera',
  relationships: 'Relaciones',
  health: 'Salud',
  values: 'Valores e Identidad',
  life_story: 'Historia de Vida',
  preferences: 'Preferencias',
  financial: 'Finanzas',
};

const FIELD_LABELS: Record<string, string> = {
  // Identity
  birth_date: 'Fecha de nacimiento',
  birth_place: 'Lugar de nacimiento',
  gender: 'Género',
  nationality: 'Nacionalidad',
  ethnicities: 'Etnias',
  preferred_name: '¿Cómo quieres que te llame?',
  pronouns: 'Pronombres',
  // Current
  current_city: 'Ciudad donde vives',
  current_country: 'País actual',
  living_situation: 'Situacion de vivienda',
  years_at_location: 'Años en la ciudad',
  timezone: 'Zona horaria',
  // Family
  mother_alive: 'Madre viva',
  mother_age: 'Edad de madre',
  mother_occupation: 'Ocupación de madre',
  mother_relationship: 'Relación con madre',
  father_alive: 'Padre vivo',
  father_age: 'Edad de padre',
  father_occupation: 'Ocupación de padre',
  father_relationship: 'Relación con padre',
  parents_status: 'Estado de padres',
  childhood_structure: 'Estructura familiar infancia',
  childhood_socioeconomic: 'Nivel socioeconomico infancia',
  childhood_location: 'Ubicacion infancia',
  num_siblings: 'Número de hermanos',
  birth_order: 'Orden de nacimiento',
  // Education
  highest_education: 'Nivel de educacion más alto',
  field_of_study: 'Campo de estudio',
  // Career
  current_occupation: 'Ocupación actual',
  current_industry: 'Industria actual',
  years_in_role: 'Anos en rol actual',
  career_satisfaction: 'Satisfaccion laboral (1-10)',
  // Relationships
  relationship_status: 'Estado de relacion',
  partner_name: 'Nombre de pareja',
  relationship_years: 'Anos de relacion',
  relationship_satisfaction: 'Satisfaccion en relacion (1-10)',
  has_children: 'Tiene hijos',
  num_children: 'Número de hijos',
  num_past_relationships: 'Relaciones pasadas significativas',
  longest_relationship_years: 'Relación mas larga (anos)',
  age_first_relationship: 'Edad primera relacion',
  relationship_patterns_reflection: 'Reflexion sobre patrones',
  // Health
  height_cm: 'Altura (cm)',
  weight_kg: 'Peso (kg)',
  in_therapy: 'En terapia actualmente',
  attachment_style: 'Estilo de apego',
  // Values
  core_values_json: 'Valores fundamentales',
  religious_spiritual: 'Religion/Espiritualidad',
  religious_practice: 'Nivel de practica',
  native_language: 'Idioma nativo',
  languages_json: 'Otros idiomas',
  mbti: 'MBTI',
  // Life Story
  life_theme: 'Tema central de vida',
  // Preferences
  communication_style: 'Estilo de comunicación',
  // Financial
  income_bracket: 'Rango de ingresos',
  owns_home: 'Propietario de vivienda',
  financial_stress: 'Estrés financiero (1-10)',
};

const FIELD_TYPES: Record<string, 'text' | 'number' | 'select' | 'textarea' | 'boolean'> = {
  birth_date: 'text',
  mother_alive: 'boolean',
  father_alive: 'boolean',
  has_children: 'boolean',
  in_therapy: 'boolean',
  owns_home: 'boolean',
  num_siblings: 'number',
  num_children: 'number',
  years_at_location: 'number',
  years_in_role: 'number',
  relationship_years: 'number',
  num_past_relationships: 'number',
  longest_relationship_years: 'number',
  age_first_relationship: 'number',
  height_cm: 'number',
  weight_kg: 'number',
  career_satisfaction: 'number',
  relationship_satisfaction: 'number',
  financial_stress: 'number',
  mother_age: 'number',
  father_age: 'number',
  relationship_patterns_reflection: 'textarea',
  life_theme: 'textarea',
};

const SELECT_OPTIONS: Record<string, string[]> = {
  gender: ['masculino', 'femenino', 'no binario', 'otro', 'prefiero no decir'],
  living_situation: ['solo', 'con pareja', 'con familia', 'con roommates', 'otro'],
  mother_relationship: ['cercana', 'distante', 'complicada', 'sin contacto', 'fallecida'],
  father_relationship: ['cercana', 'distante', 'complicada', 'sin contacto', 'fallecido'],
  parents_status: ['casados', 'divorciados', 'separados', 'viudo/a', 'nunca casados'],
  childhood_structure: ['nuclear', 'monoparental', 'extendida', 'reconstituida', 'otro'],
  childhood_socioeconomic: ['bajo', 'medio-bajo', 'medio', 'medio-alto', 'alto'],
  birth_order: ['unico', 'mayor', 'del medio', 'menor'],
  highest_education: ['primaria', 'secundaria', 'preparatoria', 'licenciatura', 'maestria', 'doctorado', 'otro'],
  relationship_status: ['soltero', 'en relacion', 'casado', 'divorciado', 'viudo', 'es complicado'],
  attachment_style: ['seguro', 'ansioso', 'evitativo', 'desorganizado', 'no se'],
  religious_practice: ['no practicante', 'ocasional', 'regular', 'devoto'],
  communication_style: ['directo', 'gentil', 'analitico', 'emocional', 'mixto'],
  income_bracket: ['bajo', 'medio-bajo', 'medio', 'medio-alto', 'alto', 'prefiero no decir'],
};

interface SectionCardProps {
  profile: SelfProfile;
  onFieldChange: (field: string, value: string | number | null) => void;
  fields: string[];
}

function SectionCard({ profile, onFieldChange, fields }: SectionCardProps) {
  return (
    <section className="nash-profile-card">
      <div className="nash-profile-fields">
        {fields.map((field) => {
          const label = FIELD_LABELS[field] || field;
          const fieldType = FIELD_TYPES[field] || 'text';
          const value = profile[field as keyof SelfProfile];
          const options = field === 'timezone' ? zoneChoices(profile.timezone || '') : SELECT_OPTIONS[field];

          // Skip JSON fields for now (complex editing)
          if (field.endsWith('_json')) {
            return null;
          }

          return (
            <div key={field} className="space-y-1">
              <label htmlFor={field} className="text-lg text-[var(--nash-text-muted)] block">
                {label}
              </label>

              {fieldType === 'boolean' ? (
                <select id={field}
                  value={value === 1 ? 'si' : value === 0 ? 'no' : ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    onFieldChange(field, v === 'si' ? 1 : v === 'no' ? 0 : null);
                  }}
                  className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-3 py-2 text-lg text-[var(--nash-text)]"
                >
                  <option value="">-</option>
                  <option value="si">Si</option>
                  <option value="no">No</option>
                </select>
              ) : options ? (
                <select id={field}
                  value={(value as string) || ''}
                  onChange={(e) => onFieldChange(field, e.target.value || null)}
                  className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-3 py-2 text-lg text-[var(--nash-text)]"
                >
                  {(field !== 'timezone' || !value) && <option value="">—</option>}
                  {options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : fieldType === 'textarea' ? (
                <textarea id={field}
                  value={(value as string) || ''}
                  onChange={(e) => onFieldChange(field, e.target.value || null)}
                  rows={3}
                  className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-3 py-2 text-lg text-[var(--nash-text)] resize-none"
                  placeholder={`Escribe tu ${label.toLowerCase()}...`}
                />
              ) : fieldType === 'number' ? (
                <input id={field}
                  type="number"
                  value={value !== null && value !== undefined ? String(value) : ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    onFieldChange(field, v ? Number(v) : null);
                  }}
                  className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-3 py-2 text-lg text-[var(--nash-text)]"
                />
              ) : (
                <input id={field}
                  type={field === 'birth_date' ? 'date' : 'text'}
                  max={field === 'birth_date' ? localDate(deviceZone()) : undefined}
                  maxLength={field === 'current_city' || field === 'preferred_name' ? 100 : undefined}
                  value={(value as string) || ''}
                  onChange={(e) => onFieldChange(field, e.target.value || null)}
                  className="w-full bg-[var(--nash-bg)] border border-[var(--nash-border)] rounded px-3 py-2 text-lg text-[var(--nash-text)]"
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function SobreMi() {
  const [profile, setProfile] = useState<SelfProfile | null>(null);
  const [sections, setSections] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [expandedSection, setExpandedSection] = useState('basics');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [pendingChanges, setPendingChanges] = useState<Partial<SelfProfile>>({});

  const loadProfile = async () => {
    setLoading(true);
    setError('');
    try {
      const [data, fields] = await Promise.all([fetchSelfProfile(), fetchSelfProfileSections()]);
      setProfile(data.profile || {});
      setSections({
        basics: ['preferred_name', 'communication_style', 'current_city', 'timezone', 'birth_date'],
        ...fields.sections,
      });
    } catch {
      setError('No se pudo cargar tu perfil.');
    }
    setLoading(false);
  };

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void loadProfile(), 0);
    return () => window.clearTimeout(initialLoad);
  }, []);

  const handleFieldChange = (field: string, value: string | number | null) => {
    setMessage('');
    setError('');
    setProfile((prev) => (prev ? { ...prev, [field]: value } : { [field]: value }));
    setPendingChanges((prev) => ({ ...prev, [field]: value }));
  };

  const saveChanges = async () => {
    if (Object.keys(pendingChanges).length === 0) return;

    setSaving(true);
    setError('');
    try {
      const result = await updateSelfProfile(pendingChanges);
      setProfile(result.profile);
      setPendingChanges({});
      setMessage('Cambios guardados.');
    } catch (e) {
      setError(e instanceof Error && !(e instanceof TypeError) ? e.message : 'No se guardaron los cambios. Inténtalo de nuevo.');
    }
    setSaving(false);
  };

  return (
    <div className="nash-quiet-page nash-profile-page">
      <header className="nash-quiet-hero nash-quiet-hero--profile">
        <div>
          <h1>Sobre mí</h1>
          <p>Elige lo que quieras compartir. Puedes añadir un dato a la vez o seguir usando la voz.</p>
        </div>
      </header>
      {loading && <p role="status">Cargando…</p>}
      {!loading && !profile && <button onClick={loadProfile}>Reintentar</button>}
      {profile && <fieldset disabled={saving} className="nash-profile-workspace">
        <label className="workspace-selector">Perfil
          <select value={expandedSection} onChange={e => setExpandedSection(e.target.value)}>
            {Object.keys(sections).map(key => <option key={key} value={key}>{SECTION_LABELS[key] || key}</option>)}
          </select>
        </label>
        {sections[expandedSection] && <SectionCard profile={profile}
          onFieldChange={handleFieldChange} fields={sections[expandedSection]} />}
        {Object.keys(pendingChanges).length > 0 && <button onClick={saveChanges} className="nash-pill-action is-primary">
          {saving ? 'Guardando…' : 'Guardar cambios'}
        </button>}
      </fieldset>}
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
