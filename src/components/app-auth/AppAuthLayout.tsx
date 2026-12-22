import React from 'react';

interface AppAuthLayoutProps {
  children: React.ReactNode;
}

/** Native auth shell sized to the visible viewport and Android safe areas. */
export const AppAuthLayout: React.FC<AppAuthLayoutProps> = ({ children }) => {
  return (
    <div
      className="box-border h-[100dvh] min-h-[100dvh] w-full overflow-x-hidden overflow-y-auto bg-[#0F172A] text-white font-sans antialiased selection:bg-[#00D1FF] selection:text-black"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      <div className="mx-auto flex min-h-full w-full max-w-md flex-col justify-between gap-5 px-5 py-4 sm:px-6">
        {children}
      </div>
    </div>
  );
};
