import { useContext, useEffect, useId, useRef } from 'react';
import { RefreshContext } from './RefreshContext';
import type { RefreshCallback } from './types';

/**
 * Register a stable page-level refresh callback and expose manual refresh.
 * The callback ref keeps the registration current without re-registering on
 * every pull-distance state update.
 */
export function useRefresh(onRefresh?: RefreshCallback) {
  const context = useContext(RefreshContext);
  const id = useId();
  const callbackRef = useRef<RefreshCallback | undefined>(onRefresh);

  useEffect(() => {
    callbackRef.current = onRefresh;
  }, [onRefresh]);

  const registerCallback = context?.registerCallback;
  const unregisterCallback = context?.unregisterCallback;

  useEffect(() => {
    if (!registerCallback || !unregisterCallback) return;

    const currentCallback: RefreshCallback = () => callbackRef.current?.();
    registerCallback(id, currentCallback);

    return () => unregisterCallback(id);
  }, [registerCallback, unregisterCallback, id]);

  if (!context) {
    throw new Error('useRefresh must be used within a RefreshProvider');
  }

  return {
    isRefreshing: context.state.isRefreshing,
    triggerRefresh: context.triggerRefresh,
  };
}
