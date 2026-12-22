import React, { useContext, type ReactNode } from 'react';
import logo from '@/components/ui-custom/logo.png';
import { RefreshContext } from './RefreshContext';

interface PullToRefreshProps {
  children: ReactNode;
}

export const PullToRefresh: React.FC<PullToRefreshProps> = ({ children }) => {
  const context = useContext(RefreshContext);

  if (!context) {
    throw new Error('PullToRefresh must be rendered within a RefreshProvider');
  }

  const { state } = context;
  const { pullDistance, isPulling, canRefresh } = state;

  // Calculate rotation angle matching finger pull (0 to 360 degrees)
  const rotation = Math.min((pullDistance / 80) * 360, 360);

  // Calculate opacity as user pulls down
  const opacity = Math.min(pullDistance / 25, 1);
  const showIndicator = isPulling || pullDistance > 0 || state.isRefreshing;

  // Translate down from outside top edge (-48px starting position off-screen)
  const translateY = state.isRefreshing ? 12 : pullDistance - 48;
  const pageShift = isPulling ? Math.min(pullDistance * 0.38, 42) : 0;

  return (
    <div
      className="relative w-full min-h-screen"
      data-bluesea-refresh={isPulling ? 'pulling' : state.isRefreshing ? 'refreshing' : 'idle'}
      style={{ '--bluesea-pull-shift': `${pageShift}px` } as React.CSSProperties}
    >
      <style>{`
        [data-bluesea-refresh="pulling"] main.overflow-y-auto,
        [data-bluesea-refresh="pulling"] main[class*="overflow-y-auto"] {
          transform: translate3d(0, var(--bluesea-pull-shift), 0);
          transition: none;
        }
        [data-bluesea-refresh="idle"] main.overflow-y-auto,
        [data-bluesea-refresh="refreshing"] main.overflow-y-auto {
          transform: translate3d(0, 0, 0);
          transition: transform 240ms cubic-bezier(.2,.8,.2,1);
        }
      `}</style>
      {/* 
        1. FLOATING PULL INDICATOR 
        Begins outside the viewport top edge and slides downward seamlessly.
      */}
      <div
        className="fixed top-0 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
        style={{
          transform: `translate3d(-50%, ${translateY}px, 0)`,
          opacity: showIndicator ? opacity : 0,
          transition: isPulling
            ? 'none'
            : 'transform 300ms cubic-bezier(0.25, 1, 0.5, 1), opacity 300ms ease',
        }}
      >
        <div
          className={`flex items-center justify-center w-11 h-11 rounded-full bg-white/90 dark:bg-gray-900/90 backdrop-blur-md shadow-lg border transition-all duration-200 ${
            canRefresh
              ? 'border-sky-400 ring-4 ring-sky-400/20 scale-110 text-sky-400'
              : 'border-gray-200 dark:border-gray-800 scale-100 text-sky-500'
          }`}
        >
          <div className="relative h-6 w-6 overflow-hidden rounded-md bg-white">
            <img src={logo} alt="BlueSea" className="relative z-10 h-full w-full object-contain p-0.5" />
            <span className="absolute inset-x-0 bottom-0 bg-sky-400/70" style={{ height: `${Math.min(rotation / 360 * 100, 100)}%` }} />
          </div>
        </div>
      </div>

      {/* 
        2. PAGE CONTENT 
        Stays 100% stationary — no layout shift or jumping!
      */}
      <div className="w-full h-full">
        {children}
      </div>
    </div>
  );
};
