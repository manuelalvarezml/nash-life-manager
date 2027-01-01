import { createContext, useContext, useSyncExternalStore } from 'react';
import { useLive } from './useLive';
import { microphoneSnapshot, subscribeMicrophone } from '../lib/microphone';
export const VoiceContext = createContext<ReturnType<typeof useLive> | null>(null);
export function useVoice() { const value = useContext(VoiceContext); if (!value) throw new Error('Voice provider missing'); return value; }
export function useMicrophone() { return useSyncExternalStore(subscribeMicrophone, microphoneSnapshot, () => null); }
