import React from 'react';

interface AppAuthLayoutProps {
  children: React.ReactNode;
}

/**
 * Native auth shell: safe-area aware, scrollable on compact phones, and never
 * clips sign-in/sign-up content when keyboard or system bars reduce height.
 */
export const AppAuthLayout: React.FC<AppAuthLayoutProps> = ({ children }) => {
  return (
    <div className="box-border min-h-[100dvh] w-full overflow-x-hidden bg-[var(--bluesea-navy)] text-white font-sans antialiased selection:bg-[var(--bluesea-brand)] selection:text-white"
      style={{ paddingTop: 'max(1rem, env(safe-area-inset-top))', paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
      <div className="mx-auto flex min-h-[calc(100dvh-2rem)] w-full max-w-md flex-col justify-between gap-6 px-5 sm:px-6">
        {children}
      </div>
    </div>
  );
};
