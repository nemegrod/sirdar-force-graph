import { useCallback, useSyncExternalStore } from 'react';
import type { ForceGraphHandle, GraphState } from '../core/types.js';

/**
 * The state, rendered again at each change; null for a null handle and on a
 * server.
 */
export function useGraphState(
  graph: ForceGraphHandle | null,
): GraphState | null {
  const subscribe = useCallback(
    (listener: () => void) => graph?.subscribe(listener) ?? (() => {}),
    [graph],
  );
  return useSyncExternalStore(
    subscribe,
    () => graph?.state() ?? null,
    () => null,
  );
}
