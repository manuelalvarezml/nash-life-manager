// One lease for every recorder and Live connection, acquired before permission prompts.
type Kind = 'note' | 'talk';
let lease: { token: symbol; kind: Kind } | null = null;
const listeners = new Set<() => void>();
function notify() { listeners.forEach(listener => listener()); }
export function acquireMicrophone(kind: Kind): () => void {
  if (lease) throw new Error('Termina la grabación o conversación en curso.');
  const token = Symbol(kind); lease = { token, kind }; notify();
  return () => { if (lease?.token === token) { lease = null; notify(); } };
}
export const microphoneSnapshot = () => lease?.kind ?? null;
export function subscribeMicrophone(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }
