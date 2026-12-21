import React from 'react';

interface AppAuthLayoutProps {
  children: React.ReactNode;
}

export const AppAuthLayout: React.FC<AppAuthLayoutProps> = ({ children }) => {
  return (
    <div className="bluesea-auth-water-reveal min-h-screen w-full bg-[#0F172A] text-white flex flex-col justify-between px-6 py-8 font-sans antialiased selection:bg-[#00D1FF] selection:text-black">
      <style>{`
        @keyframes bs-auth-water-reveal {
          0% { transform: translateY(0); }
          100% { transform: translateY(-112vh); }
        }
        @keyframes bs-auth-water-wave-reveal {
          0% { transform: translateY(0); }
          100% { transform: translateY(-110vh); }
        }
        .bluesea-auth-water-reveal::before {
          content: "";
          position: fixed;
          inset: 0;
          z-index: 50;
          pointer-events: none;
          background: #1DA1F2;
          animation: bs-auth-water-reveal 760ms cubic-bezier(.72,0,.22,1) 80ms forwards;
        }
        .bluesea-auth-water-reveal::after {
          content: "";
          position: fixed;
          z-index: 51;
          pointer-events: none;
          left: -12%;
          bottom: -38px;
          width: 124%;
          height: 78px;
          border-radius: 48% 52% 0 0 / 70% 80% 0 0;
          background: #1DA1F2;
          animation: bs-auth-water-wave-reveal 760ms cubic-bezier(.72,0,.22,1) 80ms forwards;
        }
        @media (prefers-reduced-motion: reduce) {
          .bluesea-auth-water-reveal::before,
          .bluesea-auth-water-reveal::after {
            animation-duration: .01ms;
            animation-delay: 0ms;
          }
        }
      `}</style>
      <div className="w-full max-w-md mx-auto flex-1 flex flex-col justify-between">
        {children}
      </div>
    </div>
  );
};