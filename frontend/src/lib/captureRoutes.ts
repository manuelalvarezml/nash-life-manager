export type CaptureRoute = { context: string; label: string; endpoint: string; fileField?: string; textField?: string; fields?: Record<string, string> };
export const captureRoutes: Record<string, CaptureRoute> = {
  general: { context: 'general', label: 'Notas', endpoint: '/api/captures' },
  memories: { context: 'memories', label: 'Recuerdos', endpoint: '/api/memories/audio', fileField: 'file' },
  nutrition: { context: 'nutrition', label: 'Nutrición', endpoint: '/api/nutrition/entries', textField: 'description' },
  activity: { context: 'activity', label: 'Actividad', endpoint: '/api/activity/entries' },
  agenda: { context: 'agenda', label: 'Agenda', endpoint: '/api/calendar/input' },
  workout: { context: 'workout', label: 'Entrenamiento', endpoint: '/api/exercise/sessions/audio' },
  workout_plan: { context: 'workout_plan', label: 'Plan de entrenamiento', endpoint: '/api/exercise/plan/audio' },
  measurements: { context: 'measurements', label: 'Medidas', endpoint: '/api/exercise/measurements/audio' },
};
export function noteRoute(context: string, label: string): CaptureRoute { return { ...captureRoutes.general, context, label }; }
export function captureForm(route: CaptureRoute, input: { id: string; text: string; audio?: Blob; durationSeconds?: number }) {
  const form = new FormData();
  form.append(route.textField || 'text', input.text);
  form.append('capture_id', input.id); form.append('request_id', input.id);
  form.append('context', route.context); form.append('duration_seconds', String(input.durationSeconds || 0));
  for (const [key, value] of Object.entries(route.fields || {})) form.append(key, value);
  if (input.audio) form.append(route.fileField || 'audio', input.audio, input.audio.type.includes('mp4') ? 'note.mp4' : 'note.webm');
  return form;
}
