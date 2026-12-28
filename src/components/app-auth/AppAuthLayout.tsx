import React from 'react';

interface AppAuthLayoutProps {
  children: React.ReactNode;
}

/**
 * Safe-area aware auth shell. It grows with short/long content and uses the
 * dynamic viewport so Android browser chrome and device insets do not push
 * the PIN keypad or login controls below the visible screen.
 */
export const AppAuthLayout: React.FC<AppAuthLayoutProps> = ({ children }) => {
  return (
    <div
      className="box-border flex min-h-[100svh] min-h-[100dvh] w-full flex-col overflow-x-hidden overflow-y-auto bg-[var(--bluesea-navy)] font-sans text-white antialiased selection:bg-[var(--bluesea-brand)] selection:text-white"
      style={{
        minHeight: '100dvh',
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      }}
    >
      <div className="mx-auto flex min-h-0 w-full max-w-md flex-1 flex-col justify-between gap-5 px-5 sm:px-6">
        {children}
      </div>
    </div>
  );
};
