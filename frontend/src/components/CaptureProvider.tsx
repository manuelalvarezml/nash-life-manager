import type { ReactNode } from 'react';
import { CaptureContext, useCaptures } from '../hooks/captureContext';
import type { CaptureRoute } from '../lib/captureRoutes';
export function CaptureProvider({ owner, fallback, children }: { owner: string; fallback: CaptureRoute; children: ReactNode }) {
  const value = useCaptures(owner, fallback); return <CaptureContext.Provider value={value}>{children}</CaptureContext.Provider>;
}
