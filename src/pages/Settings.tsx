import { useState, useEffect } from 'react';
import axios from 'axios';
import Cookies from 'js-cookie';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';
import { Sidebar, Header,Toast } from '@/components/ui-custom';
import { MobileBottomNavigation } from '@/components/navigation/MobileBottomNavigation';
import { PinModal } from '@/components/ui-custom/PinModal';
import { Capacitor } from '@capacitor/core';
import { Switch } from '@/components/ui/switch';
import {
  isNativePushSupported,
  isPushEnabled,
  setPushEnabled,
  requestPushPermission,
  getPushPermissionStatus,
  openNotificationSettings,
} from '@/services/appPush';
import { ENDPOINTS } from '@/types';
import { getSessionToken } from '@/lib/session';
import {
  promptBiometric as performBiometricPrompt,
  getBiometricAvailability,
  hasBiometricToken,
  setBiometricToken,
  getBiometricFlag,
  setBiometricFlag,
  getBiometricToken,
  setBiometricLoginToken,
  clearBiometricLoginToken,
} from '@/lib/security/biometrics';
import {
  User,
  ShieldCheck,
  Lock,
  CreditCard,
  Bell,
  Headset,
  Fingerprint,
  ShieldAlert,
  Laptop,
  Sun,
  Moon,
  Monitor,
  MessageSquare,
  Gift,
  FileText,
  ChevronDown,
  ChevronRight,
  LogOut,
  Trash2,
  UserX,
  CheckCircle2,
  Building2,
  Wallet,
  Sparkles,
  Shield,
  FileCheck,
  Scale,
  RefreshCw,
  Info,
  ExternalLink,
  Award,
  AlertCircle,
  Download
} from 'lucide-react';

const API_BASE = String(import.meta.env.VITE_API_BASE || '').replace(/\/$/, '');
const CURRENT_USER_URL = `${API_BASE}/user_preference/user/`;

const authHeaders = () => {
  const token = getSessionToken() || Cookies.get('access_token') || Cookies.get('token') || '';
  return token
    ? { Authorization: token.startsWith('Bearer ') ? token : `Bearer ${token}` }
    : {};
};

const ADMIN_SUPPORT_ROUTE = '/admin/support';

export function Settings() {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  // PinModal Hook
  const { showPinModal, hidePinModal, PinComponent, modalData } = PinModal();
  const {showToast} = Toast();

  // Navigation Drawer state
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Accordion persistence for Legal Center via LocalStorage
  const [legalExpanded, setLegalExpanded] = useState<boolean>(() => {
    try {
      return localStorage.getItem('bluese_settings_legal_expanded') === 'true';
    } catch {
      return false;
    }
  });

  // Track appearance mode selection (System, Light, Dark)
  const [appearanceMode, setAppearanceMode] = useState<'system' | 'light' | 'dark'>(() => {
    return (theme as 'light' | 'dark') || 'system';
  });

  // Capacitor platform detection & Biometric state
  const isNative = Capacitor.isNativePlatform();
  const [pushEnabled, setPushEnabledState] = useState<boolean>(() => isNativePushSupported() && isPushEnabled());
  const [pushPermission, setPushPermission] = useState<string>('unknown');
  const [pushPermissionBusy, setPushPermissionBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const refreshPermission = () => {
      void getPushPermissionStatus()
        .then((status) => {
          if (!active) return;
          setPushPermission(status);
          if (status !== 'granted' && isPushEnabled()) {
            setPushEnabled(false);
            setPushEnabledState(false);
          }
        })
        .catch(() => { if (active) setPushPermission('unknown'); });
    };
    if (isNative) refreshPermission();
    if (isNative) {
      window.addEventListener('focus', refreshPermission);
      document.addEventListener('visibilitychange', refreshPermission);
    }
    return () => {
      active = false;
      window.removeEventListener('focus', refreshPermission);
      document.removeEventListener('visibilitychange', refreshPermission);
    };
  }, [isNative]);
  const handlePushToggle = async (next: boolean) => {
    if (!isNative || pushPermissionBusy) return;
    if (!next) {
      // Persist the user's explicit opt-out immediately; permission remains
      // granted by Android/iOS, but the app will stop showing tray alerts.
      setPushEnabled(false);
      setPushEnabledState(false);
      return;
    }

    setPushPermissionBusy(true);
    try {
      const granted = await requestPushPermission();
      const permission = await getPushPermissionStatus().catch(() => 'unknown');
      setPushPermission(permission);
      if (!granted) {
        // Android notification settings are opened automatically when the
        // runtime permission dialog can no longer be shown.
        setPushEnabled(false);
        setPushEnabledState(false);
        return;
      }
      setPushEnabled(true);
      setPushEnabledState(true);
    } finally {
      setPushPermissionBusy(false);
    }
  };
  const [biometricAccordionExpanded, setBiometricAccordionExpanded] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricHardwareDetected, setBiometricHardwareDetected] = useState(false);
  const [biometricAvailabilityError, setBiometricAvailabilityError] = useState('');
  const [biometricChecking, setBiometricChecking] = useState(true);

  const [biometricEnabled, setBiometricEnabled] = useState<boolean>(() => {
    return getBiometricFlag('biometricEnabled');
  });

  const [biometricLoginEnabled, setBiometricLoginEnabled] = useState<boolean>(() => {
    return getBiometricFlag('biometricLoginEnabled');
  });

  const [biometricPaymentEnabled, setBiometricPaymentEnabled] = useState<boolean>(() => {
    return getBiometricFlag('biometricPaymentEnabled');
  });

  // PIN Verification Action state
  const [pendingBiometricAction, setPendingBiometricAction] = useState<'enable' | 'disable' | null>(null);
  const [pinErrorMessage, setPinErrorMessage] = useState<string | null>(null);

  // Privileges are read from the backend profile endpoint, not inferred from the UI.
  const [privileges, setPrivileges] = useState({
    isStaff: false,
    isAdmin: false,
    loaded: false,
  });

  const isStaff = privileges.isStaff;
  const isAdmin = privileges.isAdmin;
  const canAccessStaffSupport = isStaff || isAdmin;

  useEffect(() => {
    let cancelled = false;

    const loadCurrentUserPrivileges = async () => {
      try {
        const response = await axios.get(CURRENT_USER_URL, {
          headers: authHeaders(),
        });

        if (cancelled) return;

        const data = response.data && typeof response.data === 'object'
          ? response.data as Record<string, unknown>
          : {};

        setPrivileges({
          isStaff: data.is_staff === true,
          isAdmin: data.is_admin === true,
          loaded: true,
        });
      } catch (error) {
        if (cancelled) return;
        console.error('Failed to verify user privileges:', error);
        setPrivileges({ isStaff: false, isAdmin: false, loaded: true });
      }
    };

    void loadCurrentUserPrivileges();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isNative) {
      setBiometricChecking(false);
      return;
    }
    let cancelled = false;
    const refreshBiometricAvailability = async () => {
      setBiometricChecking(true);
      try {
        const result = await getBiometricAvailability();
        if (cancelled) return;
        setBiometricSupported(result.available);
        setBiometricHardwareDetected(result.hardwareDetected);
        setBiometricAvailabilityError(result.errorCode);
      } catch (error) {
        if (cancelled) return;
        console.error('Biometric availability check failed:', error);
        setBiometricSupported(false);
        setBiometricHardwareDetected(false);
        setBiometricAvailabilityError('PLUGIN_UNAVAILABLE');
      } finally {
        if (!cancelled) setBiometricChecking(false);
      }
    };
    void refreshBiometricAvailability();
    const onFocus = () => { void refreshBiometricAvailability(); };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      cancelled = true;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [isNative]);

  // Server is the source of truth for enrollment: the local flag only
  // mirrors it (plus the device token) for the payment prompt.
  useEffect(() => {
    if (!isNative) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await axios.get(ENDPOINTS.biometric_status, { headers: authHeaders() });
        if (cancelled) return;
        const statusData = res.data?.data && typeof res.data.data === 'object' ? res.data.data : res.data;
        const serverEnabled = statusData?.enabled === true || statusData?.is_enabled === true || statusData?.enrolled === true || statusData?.biometric_enabled === true;
        // Check presence without requesting biometric authentication merely
        // because the user opened Settings. Actual token reads happen only when
        // the user authorizes a payment.
        const storedCredential = await hasBiometricToken();
        if (cancelled) return;
        const enrolled = serverEnabled && storedCredential;
        setBiometricEnabled(enrolled);
        setBiometricFlag('biometricEnabled', enrolled);
        if (!enrolled) {
          setBiometricLoginEnabled(false);
          setBiometricPaymentEnabled(false);
          setBiometricFlag('biometricLoginEnabled', false);
          setBiometricFlag('biometricPaymentEnabled', false);
        }
      } catch (e) {
        console.error('Biometric status check failed:', e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isNative]);

  useEffect(() => {
    try {
      localStorage.setItem('bluese_settings_legal_expanded', String(legalExpanded));
    } catch (e) {
      console.error('Failed to save legal accordion state to local storage:', e);
    }
  }, [legalExpanded]);

  /**
   * Safe Mobile & Web Logout Handler
   * Clears active authentication context, detects native mobile runtime,
   * routes to the designated mobile route (/app-auth/login) or web route (/login),
   * and replaces history state to prevent back-button re-entry.
   */
  const handleLogout = async () => {
    try {
       logout();
    } catch (error) {
      console.error('Logout failed:', error);
    } finally {
      const targetRoute = isNative ? '/app-auth/login' : '/login';
      navigate(targetRoute, { replace: true });
    }
  };

  const getInitials = () => {
    const first = user?.firstName?.charAt(0) || '';
    const last = user?.surname?.charAt(0) || '';
    return `${first}${last}`.toUpperCase() || 'U';
  };

  const getFullName = () => {
    const first = user?.firstName || 'Valued';
    const last = user?.surname || 'User';
    return `${first} ${last}`;
  };

  const handleThemeChange = (mode: 'system' | 'light' | 'dark') => {
    setAppearanceMode(mode);
    if (mode === 'light' && theme === 'dark') {
      toggleTheme();
    } else if (mode === 'dark' && theme === 'light') {
      toggleTheme();
    }
    if (mode === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      if ((prefersDark && theme === 'light') || (!prefersDark && theme === 'dark')) {
        toggleTheme();
      }
    }
  };

  // Toggle handlers using PinModal: PIN first (server-verified), then
  // the fingerprint scan itself — the server mints the device token.
  const handleMainBiometricToggle = () => {
    if (!biometricSupported) return;
    setPinErrorMessage(null);

    if (!biometricEnabled) {
      setPendingBiometricAction('enable');
      showPinModal({
        type: 'enable-biometric',
        value: {
          product_name: 'Add Fingerprint',
          title: 'Enter your current transaction PIN'
        }
      });
    } else {
      setPendingBiometricAction('disable');
      showPinModal({
        type: 'disable-biometric',
        value: {
          product_name: 'Remove Fingerprint',
          title: 'Enter your current transaction PIN'
        }
      });
    }
  };

  const handlePinVerificationSuccess = async (response?: any) => {
    const action = pendingBiometricAction;
    setPendingBiometricAction(null);
    setPinErrorMessage(null);

    if (action === 'enable') {
      // Server verified the PIN and minted a device token (returned once).
      const token = response?.token || response?.biometric_token || response?.device_token || response?.data?.token;
      if (!token) {
        setPinErrorMessage('Could not add your fingerprint. Please try again.');
        return;
      }
      // Android authenticates while creating a credential protected by the
      // Keystore key. iOS creates the protected Keychain item without showing
      // that enrollment prompt, so explicitly verify identity there first.
      if (Capacitor.getPlatform() === 'ios') {
        const bioSuccess = await performBiometricPrompt('Confirm your fingerprint to finish setup');
        if (!bioSuccess) {
          setPinErrorMessage('Fingerprint not confirmed. Tap Add fingerprint to try again.');
          return;
        }
      }

      try {
        await setBiometricToken(token);
      } catch {
        setPinErrorMessage('Your fingerprint was verified, but secure storage failed. Please try again.');
        return;
      }
      setBiometricFlag('biometricEnabled', true);
      setBiometricFlag('biometricLoginEnabled', false);
      setBiometricFlag('biometricPaymentEnabled', true);
      localStorage.setItem('stayLoggedIn', 'false');
      setBiometricEnabled(true);
      setBiometricLoginEnabled(false);
      setBiometricPaymentEnabled(true);
    } else if (action === 'disable') {
      try {
        await setBiometricToken('');
        await clearBiometricLoginToken();
      } catch {
        setPinErrorMessage('Could not clear secure biometric storage. Please try again.');
        return;
      }
      setBiometricFlag('biometricEnabled', false);
      setBiometricFlag('biometricLoginEnabled', false);
      setBiometricFlag('biometricPaymentEnabled', false);
      setBiometricEnabled(false);
      setBiometricLoginEnabled(false);
      setBiometricPaymentEnabled(false);
    }
  };

  const handlePinVerificationError = (errorResponse?: { message?: string; error?: string }) => {
    const errorMsg = errorResponse?.message || errorResponse?.error || 'Invalid Transaction PIN. Please try again.';
    setPinErrorMessage(errorMsg);
    setPendingBiometricAction(null);

    showToast(errorMsg);
    // Explicitly dismiss modal and clean up state on verification error
    hidePinModal();
  };

  const handleLoginBiometricToggle = async () => {
    if (!biometricEnabled || !isNative) return;
    const newValue = !biometricLoginEnabled;
    if (newValue) {
      if (!user?.email) {
        showToast('Please sign in again before enabling biometric login.');
        return;
      }
      try {
        // The payment-enrollment endpoint issues the device token used by
        // /accounts/biometric/login/. Read it only after a fresh local prompt.
        const biometricToken = await getBiometricToken();
        if (!biometricToken) {
          showToast('Fingerprint verification was not completed. Biometric login was not enabled.');
          return;
        }
        await setBiometricLoginToken(user.email, biometricToken);
        setBiometricFlag('biometricLoginEnabled', true);
        setBiometricLoginEnabled(true);
        showToast('Biometric login enabled on this device.');
      } catch (error) {
        console.error('Unable to enable biometric login:', error);
        showToast('Could not securely save biometric login. Please try again.');
      }
    } else {
      await clearBiometricLoginToken();
      setBiometricFlag('biometricLoginEnabled', false);
      setBiometricLoginEnabled(false);
    }
  };

  const handlePaymentBiometricToggle = () => {
    if (!biometricEnabled) return;
    const newValue = !biometricPaymentEnabled;
    setBiometricPaymentEnabled(newValue);
    setBiometricFlag('biometricPaymentEnabled', newValue);
  };

  const legalPolicies = [
    { title: 'Terms & Conditions', path: '/legal/terms', icon: FileText },
    { title: 'Privacy Policy', path: '/legal/privacy', icon: Shield },
    { title: 'KYC Policy', path: '/legal/kyc', icon: FileCheck },
    { title: 'Refund Policy', path: '/legal/refund', icon: RefreshCw },
    { title: 'Security Policy', path: '/legal/security', icon: ShieldAlert },
    { title: 'Cookie Policy', path: '/legal/cookies', icon: FileText },
    { title: 'Acceptable Use Policy', path: '/legal/acceptable-use', icon: Scale },
  ];

  return (
    <div className="h-[100dvh] min-h-0 bg-slate-50 dark:bg-slate-900 flex overflow-hidden">
      <style dangerouslySetInnerHTML={{ __html: `
        .scrollbar-hide::-webkit-scrollbar { display: none; }
        .scrollbar-hide { -ms-overflow-style: none; scrollbar-width: none; }
      ` }} />

      {/* SIDEBAR */}
      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      {/* CORE VIEWPORT CONTENT AREA */}
      <div className="flex-1 flex flex-col h-full min-w-0 relative">
        
        {/* APP HEADER LAYER */}
        <div className="sticky top-0 z-30 shrink-0 bg-slate-50 dark:bg-slate-900">
          <Header
            title="Settings"
            subtitle="Account Control Center"
            onMenuClick={() => setSidebarOpen(true)}
          />
        </div>

        {/* SCROLLABLE MAIN CONTENT AREA */}
        <main className="min-h-0 flex-1 p-4 pb-6 md:p-6 overflow-y-auto overscroll-y-contain scrollbar-hide z-10">
          <div className="max-w-4xl mx-auto space-y-6">
            
            {/* Error Banner for PIN validation */}
            {pinErrorMessage && (
              <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/50 flex items-center gap-3 text-red-600 dark:text-red-400 text-xs font-semibold animate-in fade-in duration-200">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <span className="flex-1">{pinErrorMessage}</span>
                <button 
                  onClick={() => {
                    setPinErrorMessage(null);
                    hidePinModal();
                  }} 
                  className="text-red-500 hover:text-red-700 font-bold px-1"
                >
                  ✕
                </button>
              </div>
            )}

            {/* PROFILE HEADER CARD */}
            <div className="relative overflow-hidden bg-white dark:bg-slate-900 rounded-3xl border border-slate-100 dark:border-slate-800 p-6 md:p-8 shadow-sm transition-all duration-300 hover:shadow-md">
              <div className="absolute top-0 right-0 w-64 h-64 bg-sky-500/5 dark:bg-sky-500/10 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute -bottom-10 -left-10 w-48 h-48 bg-blue-600/5 dark:bg-blue-600/10 rounded-full blur-2xl pointer-events-none" />

              <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-start gap-5 text-center sm:text-left">
                <button
                  type="button"
                  onClick={() => navigate('/profile')}
                  aria-label="Open profile"
                  className="relative shrink-0 group rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                >
                  <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-full p-1 bg-gradient-to-tr from-sky-400 via-blue-600 to-sky-500 shadow-md transition-transform duration-300 group-hover:scale-105">
                    <div className="w-full h-full rounded-full bg-white dark:bg-slate-900 p-0.5 overflow-hidden flex items-center justify-center">
                      {user?.profilePicture ? (
                        <img
                          src={user.profilePicture}
                          alt={getFullName()}
                          className="w-full h-full rounded-full object-cover select-none"
                        />
                      ) : (
                        <div className="w-full h-full rounded-full bg-sky-100 dark:bg-sky-900/30 flex items-center justify-center font-extrabold text-sky-600 dark:text-sky-400 text-xl tracking-wider select-none">
                          {getInitials()}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="absolute bottom-1 right-1 w-4 h-4 bg-emerald-500 rounded-full border-2 border-white dark:border-slate-900 shadow-sm" />
                </button>

                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
                      {getFullName()}
                    </h2>

                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800/40">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Verified
                    </span>

                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-100 dark:bg-sky-900/30 text-sky-600 dark:text-sky-400 border border-sky-200 dark:border-sky-800/40">
                      <Award className="w-3.5 h-3.5" />
                      Tier 1 Member
                    </span>
                  </div>

                  <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                    Manage your BlueSea Mobile account
                  </p>

                  {user?.email && (
                    <p className="text-xs text-slate-400 dark:text-slate-500 font-mono pt-0.5 truncate">
                      {user.email}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* PRIMARY WORKSPACE: local preference adapter; backend can be connected later. */}
            <button
              type="button"
              onClick={() => navigate('/workspace/select')}
              className="w-full flex items-center justify-between gap-3 rounded-2xl border border-sky-100 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 text-left hover:border-sky-400 transition-colors"
            >
              <span className="flex items-center gap-3">
                <span className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-900/40 flex items-center justify-center">
                  <Sparkles className="w-5 h-5 text-sky-600 dark:text-sky-400" />
                </span>
                <span>
                  <span className="block text-sm font-bold text-slate-800 dark:text-slate-100">Preferred Workspace</span>
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">Choose which dashboard opens as Home</span>
                </span>
              </span>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {!isNative && (
              <>
                {/* APP DOWNLOAD
                Opens the existing public download page. Keep this separate from
                account settings so users can find the app download quickly. */}
            <section
              aria-labelledby="download-app-heading"
              className="relative overflow-hidden rounded-2xl md:rounded-3xl border border-sky-200/80 dark:border-sky-800/60 bg-gradient-to-br from-sky-50 via-white to-blue-50 dark:from-slate-900 dark:via-slate-900 dark:to-sky-950/50 p-4 sm:p-5 shadow-sm"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full bg-sky-400/10 dark:bg-sky-400/10 blur-3xl"
              />
              <div className="relative flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <div className="w-12 h-12 rounded-2xl bg-sky-500 text-white flex items-center justify-center shrink-0 shadow-md shadow-sky-500/20">
                    <Download className="w-6 h-6 stroke-[2]" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id="download-app-heading"
                      className="text-base sm:text-lg font-bold text-slate-900 dark:text-white"
                    >
                      Download BlueSea Mobile
                    </h3>
                    <p className="mt-1 text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                      Get the BlueSea app on your device for a smoother mobile experience.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => navigate('/download')}
                  className="relative inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-3 text-sm font-bold text-white shadow-md shadow-sky-500/20 transition-all duration-200 hover:bg-sky-600 hover:shadow-lg hover:shadow-sky-500/25 active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
                  aria-label="Go to the BlueSea Mobile app download page"
                >
                  <Download className="w-4 h-4" aria-hidden="true" />
                  Download App
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </section>
              </>
            )}



            {/* PRIVILEGED WORKSPACE
                Visibility is controlled by the backend's is_staff / is_admin flags.
                Staff and admins see only Support Administration. */}
            {privileges.loaded && canAccessStaffSupport && (
              <section className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                  Administration
                </h3>

                <div className="bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl border border-slate-100 dark:border-slate-800 overflow-hidden shadow-sm divide-y divide-slate-50 dark:divide-slate-800/50">
                  <button
                    type="button"
                    onClick={() => navigate(ADMIN_SUPPORT_ROUTE)}
                    className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left group"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 text-sky-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                        <Headset className="w-5 h-5 stroke-[1.75]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">Support Administration</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">Manage customer tickets and support conversations</p>
                      </div>
                    </div>
                    <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:translate-x-0.5 transition-transform shrink-0" />
                  </button>
                </div>
              </section>
            )}

            {/* ACCOUNT SECTION */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                Account
              </h3>
              <div className="bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl border border-slate-100 dark:border-slate-800 overflow-hidden shadow-sm divide-y divide-slate-50 dark:divide-slate-800/50">
                
                <button
                  onClick={() => navigate('/profile')}
                  className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 text-sky-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <User className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                        Profile Information
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Personal details & email updates
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>

                <button
                  onClick={() => navigate('/identity-center')}
                  className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/30 text-emerald-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <ShieldCheck className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                        Identity Verification
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        KYC tier levels and limits
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>

                <button
                  onClick={() => navigate('/pin')}
                  className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 text-sky-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <Lock className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                        Transaction PIN
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Manage 4-digit payment authorization PIN
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>

                <button
                  onClick={() => navigate('/notifications')}
                  className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <Bell className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                        Notifications & Alerts
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        In-app alerts and SMS notification preferences
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>

                {isNative && (
                  <div className="w-full flex items-center justify-between gap-3 p-4 sm:px-5">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 text-sky-500 flex items-center justify-center shrink-0">
                        <Bell className="w-5 h-5 stroke-[1.75]" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">System tray alerts</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">Allow BlueSea to show OS notifications on this device</p>
                        {pushPermission === 'denied' && (
                          <div className="mt-1 flex flex-wrap items-center gap-2">
                            <p className="text-xs text-amber-600 dark:text-amber-400">
                              Allow notifications in Android settings, return here, then turn this switch on again.
                            </p>
                            <button
                              type="button"
                              className="text-xs font-semibold text-sky-600 dark:text-sky-400 underline underline-offset-2"
                              onClick={() => { void openNotificationSettings(); }}
                            >
                              Open settings
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                    <Switch checked={pushEnabled} disabled={pushPermissionBusy} onCheckedChange={(v) => { void handlePushToggle(v); }} aria-label="Toggle system tray alerts" />
                  </div>
                )}

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-60 cursor-not-allowed">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <Building2 className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                        Linked Bank Accounts
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        Direct withdrawal accounts
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Soon
                  </span>
                </div>

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-60 cursor-not-allowed">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <Wallet className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                        Saved Payment Cards
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        Debit cards for instant funding
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Soon
                  </span>
                </div>

              </div>
            </section>

            {/* SECURITY SECTION */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                Security
              </h3>
              <div className="bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl border border-slate-100 dark:border-slate-800 overflow-hidden shadow-sm divide-y divide-slate-50 dark:divide-slate-800/50">
                
                <button
                  onClick={() => navigate('/transaction-history')}
                  className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 text-sky-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <CreditCard className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                        Transaction History
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        View full financial activity logs
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>

                {/* Biometric Authentication Accordion (Capacitor Native App) */}
                {isNative && (
                  <div className="bg-white dark:bg-slate-900 transition-all duration-300">
                    <button
                      onClick={() => setBiometricAccordionExpanded(!biometricAccordionExpanded)}
                      className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left"
                      aria-expanded={biometricAccordionExpanded}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 text-sky-500 flex items-center justify-center shrink-0">
                          <Fingerprint className="w-5 h-5 stroke-[1.75]" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                            Biometric Authentication
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            Secure your account using device biometrics.
                          </p>
                        </div>
                      </div>

                      <div className={cn(
                        "p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 transition-transform duration-300",
                        biometricAccordionExpanded ? "rotate-180 bg-sky-100 dark:bg-sky-900/40 text-sky-500" : ""
                      )}>
                        <ChevronDown className="w-4 h-4" />
                      </div>
                    </button>

                    {biometricAccordionExpanded && (
                      <div className="bg-slate-50/60 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800/80 p-4 space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                        {biometricChecking ? (
                          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium text-center py-2">
                            Checking this device’s biometric hardware…
                          </p>
                        ) : !biometricSupported ? (
                          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium text-center py-2 space-y-1">
                            {biometricAvailabilityError === 'BIOMETRICS_NOT_ENROLLED' ? (
                              <p>Your phone has biometric support, but no fingerprint/face is enrolled for app authentication. Add one in your phone’s Security settings, then return here.</p>
                            ) : biometricAvailabilityError === 'PASSCODE_NOT_SET' ? (
                              <p>Set a secure screen lock (PIN, pattern or password) on your phone first, then configure your fingerprint.</p>
                            ) : biometricAvailabilityError === 'PLUGIN_UNAVAILABLE' ? (
                              <p>Biometric service could not be reached. The mobile app needs its native biometric plugin synced and rebuilt.</p>
                            ) : biometricHardwareDetected ? (
                              <p>A biometric sensor is reported, but Android is not currently making it available to this app. Check the phone’s Security settings and install a freshly synced BlueSea app build.</p>
                            ) : (
                              <p>This device does not currently expose biometric authentication to apps. Check the phone’s biometric and screen-lock settings.</p>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {/* Enable Biometrics Master Toggle */}
                            <div className="flex items-center justify-between">
                              <div>
                                <p className="text-sm font-semibold text-slate-800 dark:text-white">
                                  {biometricEnabled ? 'Fingerprint Added' : 'Add Fingerprint'}
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {biometricEnabled
                                    ? 'Confirm payments with your fingerprint. Tap to remove.'
                                    : 'Enter your current transaction PIN, then scan your fingerprint.'}
                                </p>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                aria-checked={biometricEnabled}
                                onClick={handleMainBiometricToggle}
                                className={cn(
                                  "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                                  biometricEnabled ? "bg-sky-500" : "bg-slate-200 dark:bg-slate-700"
                                )}
                              >
                                <span
                                  className={cn(
                                    "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
                                    biometricEnabled ? "translate-x-5" : "translate-x-0"
                                  )}
                                />
                              </button>
                            </div>

                            {/* Native-only biometric login; credentials are held in Keychain/Keystore. */}
                            {isNative && <div className={cn("flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800", !biometricEnabled && "opacity-50 pointer-events-none")}>
                              <div>
                                <p className="text-sm font-semibold text-slate-800 dark:text-white">
                                  Use Biometrics for Login
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  Authenticate using biometrics when opening the app
                                </p>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                disabled={!biometricEnabled}
                                aria-checked={biometricLoginEnabled}
                                onClick={handleLoginBiometricToggle}
                                className={cn(
                                  "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                                  biometricLoginEnabled && biometricEnabled ? "bg-sky-500" : "bg-slate-200 dark:bg-slate-700"
                                )}
                              >
                                <span
                                  className={cn(
                                    "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
                                    biometricLoginEnabled && biometricEnabled ? "translate-x-5" : "translate-x-0"
                                  )}
                                />
                              </button>
                            </div>}

                            {/* Use Biometrics for Payments */}
                            <div className={cn("flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800", !biometricEnabled && "opacity-50 pointer-events-none")}>
                              <div>
                                <p className="text-sm font-semibold text-slate-800 dark:text-white">
                                  Use Fingerprint for Payments
                                </p>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  Confirm transactions with your fingerprint instead of the PIN
                                </p>
                              </div>
                              <button
                                type="button"
                                role="switch"
                                disabled={!biometricEnabled}
                                aria-checked={biometricPaymentEnabled}
                                onClick={handlePaymentBiometricToggle}
                                className={cn(
                                  "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none",
                                  biometricPaymentEnabled && biometricEnabled ? "bg-sky-500" : "bg-slate-200 dark:bg-slate-700"
                                )}
                              >
                                <span
                                  className={cn(
                                    "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
                                    biometricPaymentEnabled && biometricEnabled ? "translate-x-5" : "translate-x-0"
                                  )}
                                />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-60 cursor-not-allowed">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <ShieldAlert className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                        Two-Factor Authentication (2FA)
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        Extra security layer with Authenticator apps
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Soon
                  </span>
                </div>

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-60 cursor-not-allowed">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <Laptop className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                        Active Sessions & Devices
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        Manage logged-in web and mobile devices
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Soon
                  </span>
                </div>

              </div>
            </section>

            {/* PREFERENCES SECTION */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                Preferences
              </h3>
              <div className="bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl border border-slate-100 dark:border-slate-800 p-4 sm:p-5 shadow-sm space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800 dark:text-white">
                      Appearance & Theme
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Customize your visual experience across BlueSea Mobile
                    </p>
                  </div>

                  <div className="inline-flex items-center bg-slate-100 dark:bg-slate-800 p-1 rounded-2xl border border-slate-200/60 dark:border-slate-700/60 self-start sm:self-auto">
                    <button
                      onClick={() => handleThemeChange('system')}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200",
                        appearanceMode === 'system'
                          ? "bg-white dark:bg-slate-900 text-sky-500 shadow-sm"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                      )}
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      System
                    </button>

                    <button
                      onClick={() => handleThemeChange('light')}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200",
                        appearanceMode === 'light'
                          ? "bg-white dark:bg-slate-900 text-sky-500 shadow-sm"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                      )}
                    >
                      <Sun className="w-3.5 h-3.5" />
                      Light
                    </button>

                    <button
                      onClick={() => handleThemeChange('dark')}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all duration-200",
                        appearanceMode === 'dark'
                          ? "bg-white dark:bg-slate-900 text-sky-500 shadow-sm"
                          : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                      )}
                    >
                      <Moon className="w-3.5 h-3.5" />
                      Dark
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* SUPPORT SECTION */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                Support & Community
              </h3>
              <div className="bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl border border-slate-100 dark:border-slate-800 overflow-hidden shadow-sm divide-y divide-slate-50 dark:divide-slate-800/50">
                
                <button
                  onClick={() => navigate('/support')}
                  className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 text-sky-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <Headset className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                        Customer Support
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        24/7 Live chat & ticket escalation
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-slate-300 dark:text-slate-600 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-80 hover:opacity-100 transition-opacity">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 text-amber-500 flex items-center justify-center shrink-0">
                      <Gift className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                          Invite Friends & Earn
                        </p>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800/40">
                          <Sparkles className="w-3 h-3" />
                          ₦1,500 Reward
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Share your referral code with friends
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Soon
                  </span>
                </div>

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-60 cursor-not-allowed">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                        Feedback & Suggestions
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        Help us improve BlueSea Mobile
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Soon
                  </span>
                </div>

              </div>
            </section>

            {/* LEGAL CENTER SECTION (EXPANDABLE ACCORDION) */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                Legal & Compliance
              </h3>
              
              <div className="bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl border border-slate-100 dark:border-slate-800 overflow-hidden shadow-sm transition-all duration-300">
                
                <button
                  onClick={() => setLegalExpanded(!legalExpanded)}
                  className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors text-left"
                  aria-expanded={legalExpanded}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-900/30 text-sky-500 flex items-center justify-center shrink-0">
                      <FileText className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                        Legal Center
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Governance, terms, policies & NDPA data protection
                      </p>
                    </div>
                  </div>

                  <div className={cn(
                    "p-1.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 transition-transform duration-300",
                    legalExpanded ? "rotate-180 bg-sky-100 dark:bg-sky-900/40 text-sky-500" : ""
                  )}>
                    <ChevronDown className="w-4 h-4" />
                  </div>
                </button>

                {legalExpanded && (
                  <div className="bg-slate-50/60 dark:bg-slate-950/40 border-t border-slate-100 dark:border-slate-800/80 divide-y divide-slate-100 dark:divide-slate-800/50 animate-in fade-in slide-in-from-top-2 duration-200">
                    {legalPolicies.map((policy, idx) => {
                      const IconComponent = policy.icon;
                      return (
                        <button
                          key={idx}
                          onClick={() => navigate(policy.path)}
                          className="w-full flex items-center justify-between py-3 px-5 sm:pl-14 sm:pr-5 hover:bg-white dark:hover:bg-slate-900 transition-colors text-left group"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <IconComponent className="w-4 h-4 text-slate-400 group-hover:text-sky-500 transition-colors shrink-0" />
                            <span className="text-xs font-medium text-slate-700 dark:text-slate-300 group-hover:text-sky-500 dark:group-hover:text-sky-400 transition-colors truncate">
                              {policy.title}
                            </span>
                          </div>
                          <ExternalLink className="w-3.5 h-3.5 text-slate-400 group-hover:text-sky-500 transition-colors shrink-0 opacity-0 group-hover:opacity-100" />
                        </button>
                      );
                    })}
                  </div>
                )}

              </div>
            </section>

            {/* ABOUT SECTION */}
            <section className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 px-1">
                About Application
              </h3>
              <div className="bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl border border-slate-100 dark:border-slate-800 overflow-hidden shadow-sm divide-y divide-slate-50 dark:divide-slate-800/50">
                
                <div className="flex items-center justify-between p-4 sm:px-5">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                      <Info className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-white truncate">
                        BlueSea Mobile Core
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Build Version 2.4.0 (Production)
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200/50 dark:border-slate-700/50">
                    v2.4.0
                  </span>
                </div>

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-60 cursor-not-allowed">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <Sparkles className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                        What's New in This Release
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        View release notes and improvements
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Soon
                  </span>
                </div>

                <div className="p-4 sm:px-5 bg-slate-50 dark:bg-slate-950/40 text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Engineered & Secured for Financial Growth
                  </span>
                  <span className="text-xs font-bold text-sky-500 tracking-wide">
                    Developed by G Lucid Apex
                  </span>
                </div>

              </div>
            </section>

            {/* DANGER ZONE */}
            <section className="space-y-2 pt-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-red-500 dark:text-red-400 px-1">
                Danger Zone
              </h3>
              
              <div className="bg-white dark:bg-slate-900 rounded-2xl md:rounded-3xl border border-red-100 dark:border-red-950/40 overflow-hidden shadow-sm divide-y divide-red-50 dark:divide-red-950/30">
                
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center justify-between p-4 sm:px-5 hover:bg-red-50/50 dark:hover:bg-red-950/20 transition-colors text-left group"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-900/30 text-red-500 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                      <LogOut className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-red-500 truncate">
                        Sign Out
                      </p>
                      <p className="text-xs text-red-400/80 dark:text-red-400/70 truncate">
                        Securely log out of your current session
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-5 h-5 text-red-400 group-hover:translate-x-0.5 transition-transform shrink-0" />
                </button>

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-40 cursor-not-allowed">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <UserX className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                        Deactivate Account
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        Temporarily disable account access
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Disabled
                  </span>
                </div>

                <div className="w-full flex items-center justify-between p-4 sm:px-5 opacity-40 cursor-not-allowed">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-400 flex items-center justify-center shrink-0">
                      <Trash2 className="w-5 h-5 stroke-[1.75]" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 truncate">
                        Delete Account
                      </p>
                      <p className="text-xs text-slate-400 dark:text-slate-500 truncate">
                        Permanently delete account and all associated data
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-400">
                    Disabled
                  </span>
                </div>

              </div>
            </section>

          </div>
        </main>

        {/* MOBILE BOTTOM NAVIGATION */}
        <div className="sticky bottom-0 z-30 shrink-0 border-t border-slate-100 bg-white dark:border-slate-800 dark:bg-slate-900 md:hidden">
          <MobileBottomNavigation />
        </div>

      </div>

      {/* Global PIN Component for Settings Authorization */}
      <PinComponent
        type={modalData.type || 'verify-pin'}
        value={modalData.value || {}}
        onSuccess={handlePinVerificationSuccess}
        onError={handlePinVerificationError}
        onFailure={handlePinVerificationError}
      />
    </div>
  );
}