import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { Capacitor } from '@capacitor/core';
import logo from './logo.png';

const MINIMUM_BRAND_DURATION_MS = 350;
const AUTH_BOOT_TIMEOUT_MS = 12_000;
const EXIT_DURATION_MS = 300;
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

export const SplashScreen: React.FC = () => {
  const navigate = useNavigate();
  const { isAuthenticated, initialized } = useAuth();
  const liveAuth = useRef({ isAuthenticated, initialized });
  const [statusText, setStatusText] = useState('Preparing your experience');
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    liveAuth.current = { isAuthenticated, initialized };
  }, [isAuthenticated, initialized]);

  useEffect(() => {
    let active = true;

    const launch = async () => {
      // Keep a brief branded opening, but never hold the user for an arbitrary
      // minimum duration or for dashboard data that can load after navigation.
      const brandMinimum = wait(MINIMUM_BRAND_DURATION_MS);
      setStatusText('Securing your session');

      const authStartedAt = Date.now();
      while (!liveAuth.current.initialized && Date.now() - authStartedAt < AUTH_BOOT_TIMEOUT_MS) {
        await wait(80);
        if (!active) return;
      }
      await brandMinimum;
      if (!active) return;

      const authReady = liveAuth.current.initialized;
      const target = authReady && liveAuth.current.isAuthenticated
        ? '/dashboard'
        : Capacitor.isNativePlatform() ? '/app-auth' : '/login';

      setStatusText(authReady ? 'Opening BlueSea Mobile' : 'Continue to secure sign in');
      setIsExiting(true);
      await wait(EXIT_DURATION_MS);
      if (active) navigate(target, { replace: true });
    };

    void launch();
    return () => { active = false; };
  }, [navigate]);

  return (
    <div className={`bluesea-splash relative isolate flex min-h-[100dvh] w-full flex-col items-center justify-between overflow-x-hidden select-none px-6 text-white ${isExiting ? 'animate-premium-exit' : ''}`}>
      <style>{`
        @keyframes bs-liquid-rise { 0% { transform: translateY(105%); } 65% { transform: translateY(-2%); } 82% { transform: translateY(1%); } 100% { transform: translateY(0); } }
        @keyframes bs-liquid-wave { 0% { transform: translateX(-3%) rotate(-2deg); } 50% { transform: translateX(3%) rotate(2deg); } 100% { transform: translateX(-3%) rotate(-2deg); } }
        @keyframes fadeInScale { 0% { opacity: 0; transform: scale(.96); } 100% { opacity: 1; transform: scale(1); } }
        @keyframes fadeOutScale { 0% { opacity: 1; transform: scale(1); } 100% { opacity: 0; transform: scale(.98); } }
        .bluesea-splash { min-height: 100svh; min-height: 100dvh; padding-top: max(1.5rem, env(safe-area-inset-top)); padding-bottom: max(1.5rem, env(safe-area-inset-bottom)); background: var(--bluesea-navy); }
        .bs-liquid { position:absolute; inset:0; z-index:0; overflow:hidden; background:linear-gradient(145deg,#0b3158 0%,var(--bluesea-brand) 52%,#0875c8 100%); pointer-events:none; }
        .bs-liquid-fill { position:absolute; inset:0; background:linear-gradient(180deg,rgba(56,189,248,.12),rgba(7,27,51,.22)); animation:bs-liquid-rise 1.4s cubic-bezier(.22,.75,.25,1) both; }
        .bs-liquid-wave { position:absolute; top:-34px; left:-12%; width:124%; height:82px; border-radius:48% 52% 0 0/65% 85% 0 0; background:rgba(255,255,255,.20); animation:bs-liquid-wave 4.8s ease-in-out infinite; }
        .animate-fade-in-scale { animation:fadeInScale .45s cubic-bezier(.16,1,.3,1) both; }
        .animate-premium-exit { animation:fadeOutScale .3s cubic-bezier(.25,1,.5,1) forwards; }
        @media(prefers-reduced-motion:reduce){.bs-liquid-fill,.bs-liquid-wave,.animate-fade-in-scale,.animate-premium-exit{animation-duration:.01ms;}}
      `}</style>
      <div className="bs-liquid" aria-hidden="true"><div className="bs-liquid-fill"><div className="bs-liquid-wave" /></div></div>
      <div className="relative z-10 h-4 shrink-0" />
      <div className="relative z-10 flex w-full max-w-md flex-1 flex-col items-center justify-center py-8 text-center animate-fade-in-scale">
        <div className="mb-5 flex h-24 w-24 shrink-0 items-center justify-center rounded-full bg-white p-3.5 shadow-xl shadow-sky-900/30">
          <img src={logo} alt="BlueSea Mobile Logo" className="h-full w-full object-contain" />
        </div>
        <h1 className="mb-2 text-3xl font-extrabold tracking-tight">BlueSea Mobile</h1>
        <p className="text-sm font-medium tracking-wide text-white/80">Trusted Way to Stay Connected</p>
      </div>
      <div className="relative z-10 flex w-full shrink-0 flex-col items-center gap-3 pb-2" role="status" aria-live="polite">
        <div className="text-center text-xs font-medium uppercase tracking-wider text-white/90">{statusText}</div>
        <div className="h-1 w-28 overflow-hidden rounded-full bg-white/20"><div className="h-full w-1/2 rounded-full bg-white/85 animate-pulse" /></div>
      </div>
    </div>
  );
};

export default SplashScreen;
