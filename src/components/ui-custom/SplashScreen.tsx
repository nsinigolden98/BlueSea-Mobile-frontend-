import React, { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Capacitor } from '@capacitor/core';
import logo from './logo.png';

const wait = (milliseconds: number) =>
  new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));

export const SplashScreen: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated, initialized } = useAuth();
  const liveAuth = useRef({ isAuthenticated, initialized });

  useEffect(() => {
    liveAuth.current = { isAuthenticated, initialized };
  }, [isAuthenticated, initialized]);

  useEffect(() => {
    let active = true;

    const launch = async () => {
      // Let the water reveal complete while AuthProvider performs its
      // session check. Native biometric-login sessions are deliberately
      // not restored by AuthProvider until the user authenticates.
      await wait(2700);
      if (!active) return;

      let attempts = 0;
      while (!liveAuth.current.initialized && attempts < 100) {
        await wait(100);
        attempts += 1;
        if (!active) return;
      }

      const target = liveAuth.current.isAuthenticated
        ? '/dashboard'
        : Capacitor.isNativePlatform() ? '/app-auth' : '/login';

      // A short hold lets the completed water layer settle before routing.
      await wait(180);
      if (active) navigate(target, { replace: true });
    };

    void launch();
    return () => {
      active = false;
    };
  }, [navigate]);

  return (
    <main
      aria-label="BlueSea Mobile is starting"
      className="bluesea-water-splash relative isolate flex min-h-screen w-full items-center justify-center overflow-hidden bg-white"
    >
      <style>{`
        @keyframes bs-icon-water-rise {
          0% { height: 0%; }
          100% { height: 100%; }
        }
        @keyframes bs-icon-reveal {
          0%, 42% { opacity: 0; transform: translateY(8px) scale(.86); }
          68%, 100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes bs-water-screen-rise {
          0% { transform: translateY(105%); }
          55% { transform: translateY(48%); }
          78% { transform: translateY(14%); }
          100% { transform: translateY(0); }
        }
        @keyframes bs-water-wave-drift {
          0% { transform: translateX(-4%) rotate(0deg); }
          50% { transform: translateX(3%) rotate(2deg); }
          100% { transform: translateX(-4%) rotate(0deg); }
        }
        @keyframes bs-splash-copy {
          0%, 58% { opacity: 0; transform: translateY(7px); }
          78%, 100% { opacity: 1; transform: translateY(0); }
        }
        .bs-icon-water {
          animation: bs-icon-water-rise 1.05s cubic-bezier(.2,.75,.25,1) .25s both;
        }
        .bs-logo-reveal {
          animation: bs-icon-reveal 1.5s cubic-bezier(.2,.75,.25,1) both;
        }
        .bs-screen-water {
          animation: bs-water-screen-rise 1.45s cubic-bezier(.65,0,.25,1) 1.35s both;
        }
        .bs-screen-water::before {
          content: "";
          position: absolute;
          left: -12%;
          top: -42px;
          width: 124%;
          height: 86px;
          border-radius: 48% 52% 0 0 / 70% 80% 0 0;
          background: #1DA1F2;
          animation: bs-water-wave-drift 2.2s ease-in-out infinite;
        }
        .bs-splash-copy {
          animation: bs-splash-copy 1.8s ease-out both;
        }
        @media (prefers-reduced-motion: reduce) {
          .bs-icon-water, .bs-logo-reveal, .bs-screen-water, .bs-splash-copy {
            animation-duration: .01ms !important;
            animation-delay: 0ms !important;
          }
          .bs-screen-water { transform: translateY(0); }
          .bs-screen-water::before { animation: none; }
        }
      `}</style>

      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_36%,rgba(29,161,242,0.10),transparent_42%)]" />

      {/* The BlueSea mark fills like a small pool before the main wave arrives. */}
      <div className="relative z-10 flex flex-col items-center">
        <div className="relative flex h-[82px] w-[82px] items-center justify-center overflow-hidden rounded-[24px] border-2 border-[#1DA1F2] bg-white shadow-[0_12px_34px_rgba(29,161,242,0.16)]">
          <div className="bs-icon-water absolute inset-x-0 bottom-0 bg-[#1DA1F2]" />
          <img
            src={logo}
            alt="BlueSea Mobile"
            className="bs-logo-reveal relative z-10 h-[68px] w-[68px] object-contain"
          />
        </div>
        <p className="bs-splash-copy mt-5 text-sm font-semibold tracking-[0.22em] text-slate-500">
          BLUESEA MOBILE
        </p>
      </div>

      {/* Full-screen wave: the app viewport fills with BlueSea blue. */}
      <div className="bs-screen-water pointer-events-none absolute inset-0 z-20 bg-[#1DA1F2]" />
      <div className="pointer-events-none absolute bottom-0 left-0 z-30 h-1 w-full bg-white/20" />
    </main>
  );
};

export default SplashScreen;
