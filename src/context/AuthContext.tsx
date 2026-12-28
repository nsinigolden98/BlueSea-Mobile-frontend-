import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  type User,
  type AuthState,
  type LoginFormData,
  type SignupFormData,
  postRequest,
  postRequestStrict,
  deleteCookie,
  getRequest,
  getRequestStrict,
  ENDPOINTS,
  API_BASE,
  getCookie,
  deleteRequestWithBody,
} from '@/types';
import { hasSessionToken, onSessionRefreshed, refreshAccessToken, setSessionToken, getSessionRefresh } from '@/lib/session';
import { Capacitor } from '@capacitor/core';
import { saveRememberedAccount } from '@/lib/rememberedAccount';
import { createWalletWebSocket, type BalanceUpdate, type WalletConnected } from '@/services/walletWebSocket';
import { createNotificationSocket, type ServerNotification } from '@/services/notificationSocket';
import {
  getRegisteredPushToken,
  isPushEnabled,
  PUSH_PREFERENCE_EVENT,
  PUSH_TOKEN_EVENT,
  registerForPushNotifications,
} from '@/services/appPush';
import { resetPlansSocket, stopPlansSocket } from '@/hooks/usePlans';
import type { CredentialResponse } from '@react-oauth/google';

type GoogleLoginInput = CredentialResponse | { credential?: string; idToken?: string };

interface SignUpResponse {
  state: boolean;
  message: string;
  errors: {
    email: Array<null>;
  };
}

interface AuthContextType extends AuthState {
  /** False until the boot bootstrap settles (route guards gate on this). */
  initialized: boolean;
  login: (data: LoginFormData) => Promise<string | { email: string }>;
  biometricLogin: (email: string, biometricToken: string) => Promise<void>;
  signup: (data: SignupFormData) => Promise<SignUpResponse>;
  logout: () => void;
  googleLogin: (credentialResponse: GoogleLoginInput) => Promise<void>;
  load?: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function unwrapResponse<T = any>(response: any): T {
  if (response?.data && typeof response.data === 'object' && !Array.isArray(response.data)) {
    return response.data as T;
  }
  return response as T;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({
    isAuthenticated: false,
    user: null,
    loading: true,
  });
  // Boot bootstrap completion. Route guards gate on this — NOT on `loading`,
  // which login/signup/logout also set (unmounting the form mid-attempt
  // would wipe its local error/input state on every failure).
  const [initialized, setInitialized] = useState(false);

  const walletSocketRef = useRef<ReturnType<typeof createWalletWebSocket> | null>(null);
  // Bumped whenever the session rotates: socket effects below depend on
  // it so they reconnect with the fresh memory token after a 4401.
  const [sessionNonce, setSessionNonce] = useState(0);
  useEffect(() => onSessionRefreshed(() => setSessionNonce((n) => n + 1)), []);

  // Register this device's FCM token only after an authenticated session exists.
  // The WebSocket below remains responsible for live inbox updates and unread counts.
  useEffect(() => {
    if (!Capacitor.isNativePlatform() || !state.isAuthenticated || !hasSessionToken()) return;

    let active = true;
    const platform = Capacitor.getPlatform();

    const registerTokenWithBackend = async (token: string) => {
      if (!active || !isPushEnabled()) return;
      const response = await postRequest(ENDPOINTS.notification_fcm_token, {
        token,
        platform,
      });
      if (!active) return;
      if (response?.error || response?.detail) {
        console.warn('BlueSea could not register the FCM device token:', response);
      }
    };

    const removeTokenFromBackend = async (token: string) => {
      const response = await deleteRequestWithBody(ENDPOINTS.notification_fcm_token, {
        token,
        platform,
      });
      if (response?.error || response?.detail) {
        console.warn('BlueSea could not unregister the FCM device token:', response);
      }
    };

    const onToken = (event: Event) => {
      const token = (event as CustomEvent<string>).detail;
      if (typeof token === 'string' && token.trim()) {
        void registerTokenWithBackend(token);
      }
    };

    const onPreferenceChange = (event: Event) => {
      const enabled = (event as CustomEvent<boolean>).detail;
      const token = getRegisteredPushToken();

      if (enabled) {
        void registerForPushNotifications().catch((error: unknown) => {
          console.error('Could not register this device for FCM:', error);
        });
      } else if (token) {
        void removeTokenFromBackend(token);
      }
    };

    window.addEventListener(PUSH_TOKEN_EVENT, onToken);
    window.addEventListener(PUSH_PREFERENCE_EVENT, onPreferenceChange);

    if (isPushEnabled()) {
      void registerForPushNotifications().catch((error: unknown) => {
        console.error('Could not register this device for FCM:', error);
      });
    } else {
      const token = getRegisteredPushToken();
      if (token) void removeTokenFromBackend(token);
    }

    return () => {
      active = false;
      window.removeEventListener(PUSH_TOKEN_EVENT, onToken);
      window.removeEventListener(PUSH_PREFERENCE_EVENT, onPreferenceChange);
    };
  }, [state.isAuthenticated, sessionNonce]);



  // Rapid 4401s across sockets mean the session is unrecoverable (fresh
  // tokens still rejected): stop recreating sockets instead of spinning.
  const wsAuthFailures = useRef<number[]>([]);
  const noteWsAuthFailure = useCallback(() => {
    const now = Date.now();
    wsAuthFailures.current = [...wsAuthFailures.current.filter((t) => now - t < 30_000), now];
    return wsAuthFailures.current.length >= 3;
  }, []);

  const getImageUrl = useCallback((path: string | undefined | null) => {
    if (!path) return '';
    if (path.startsWith('http')) return path;
    return `${API_BASE}${path}`;
  }, []);

  const buildUser = useCallback((profileResponse: any, balanceResponse: any, previous?: User | null): User => {
    const profile = unwrapResponse<any>(profileResponse) || {};
    const wallet = unwrapResponse<any>(balanceResponse) || {};

    return {
      id: profile.id ?? previous?.id,
      email: profile.email ?? previous?.email ?? '',
      firstName: profile.other_names ?? previous?.firstName ?? '',
      surname: profile.surname ?? previous?.surname ?? '',
      phone: profile.phone != null ? String(profile.phone) : (previous?.phone ?? ''),
      phoneVerified: profile.phone_verified ?? previous?.phoneVerified ?? false,
      // Default true so a response without the flag never locks the app.
      profileCompleted: profile.profile_completed !== undefined
        ? Boolean(profile.profile_completed)
        : (previous?.profileCompleted ?? true),
      profilePicture: getImageUrl(profile.image ?? profile.preference?.image ?? previous?.profilePicture),
      balance: wallet.balance ?? previous?.balance ?? '0',
      lockedBalance: wallet.locked_balance ?? previous?.lockedBalance ?? '0',
      availableBalance: wallet.available_balance ?? previous?.availableBalance ?? wallet.balance ?? '0',
      pin_is_set: Boolean(profile.pin_is_set ?? previous?.pin_is_set),
      referral_code: profile.referral_code ?? previous?.referral_code ?? '',
      has_DVA: Boolean(profile.has_DVA),
      dva_account: profile.has_DVA && profile.dva_account ? profile.dva_account : null,
      preference: profile.preference ?? previous?.preference,
    };
  }, [getImageUrl]);

  const applyBalanceUpdate = useCallback((message: WalletConnected | BalanceUpdate) => {
    setState((prev) => {
      if (!prev.user) return prev;

      const balance = message.balance ?? prev.user.balance;
      const lockedBalance = message.locked_balance ?? prev.user.lockedBalance;
      const availableBalance = message.available_balance ?? prev.user.availableBalance;

      return {
        ...prev,
        user: {
          ...prev.user,
          balance,
          lockedBalance,
          availableBalance,
        },
      };
    });
  }, []);

  const refreshUser = useCallback(async () => {
    // No token pre-check: the httpOnly cookie session (web) or the
    // in-memory token (native) authenticates the probe itself.

    try {
      const [profileResponse, balanceResponse] = await Promise.all([
        getRequest(ENDPOINTS.user),
        getRequest(ENDPOINTS.balance),
      ]);

      const profile = unwrapResponse<any>(profileResponse);
      const balance = unwrapResponse<any>(balanceResponse);

      if (!profile || typeof profile !== 'object' || !profile.email) return;

      setState((prev) => ({
        ...prev,
        isAuthenticated: true,
        user: buildUser(profile, balance, prev.user),
      }));

      // Cross-site JS cannot read the csrf cookie, so unsafe calls need the
      // memory Bearer: rotate once to populate it. Cookie session already
      // authenticated these probes; a failed rotation keeps cookie-auth.
      if (!hasSessionToken()) {
        await refreshAccessToken(API_BASE);
      }
    } catch (error) {
      console.error('Failed to synchronize authenticated user state:', error);
    }
  }, [buildUser]);

  const referral = useCallback(async () => {
    const refCode = getCookie('ref');
    if (!refCode) return;

    try {
      const response = await postRequest(ENDPOINTS.referral, { referral_code: refCode });
      if (response?.success) {
        deleteCookie('ref');
        console.log('Referral applied:', response.message);
      } else {
        console.log('Referral error:', response?.error);
      }
    } catch (error) {
      console.error('Referral application failed:', error);
    }
  }, []);

  // Bootstrap authenticated state from the backend once on application start.
  // Probe-first: a live cookie session (web) or memory token (native)
  // authenticates; failure means logged out.
  useEffect(() => {
    let cancelled = false;

    const loadUser = async () => {
      // Safety: a stalled tunnel must never leave `loading:true` forever
      // (the dashboard guard renders <AuthLoader/> while loading). Race the
      // probes against a timeout so the app always settles to logged-out.
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Auth bootstrap timed out')), 15000),
      );
      try {
        const [profileResponse, balanceResponse] = await Promise.race([
          Promise.all([
            getRequest(ENDPOINTS.user),
            getRequest(ENDPOINTS.balance),
          ]),
          timeout,
        ]);

        const profile = unwrapResponse<any>(profileResponse);
        const balance = unwrapResponse<any>(balanceResponse);

        if (!profile?.email) {
          throw new Error('Authenticated profile was not returned by the backend.');
        }

        if (!cancelled) {
          // The profile and balance probes have already verified the cookie
          // session. Do not hold the splash or authenticated UI while a
          // secondary refresh request runs: on mobile this can take much
          // longer than the actual session check.
          setState({
            isAuthenticated: true,
            user: buildUser(profile, balance),
            loading: false,
          });

          if (hasSessionToken()) {
            resetPlansSocket();
          } else {
            // Refresh in the background to obtain the in-memory credential
            // used by native WebSockets. A refresh failure must not undo the
            // cookie-authenticated session established by the probes.
            void refreshAccessToken(API_BASE).then((refreshed) => {
              if (!cancelled && refreshed) resetPlansSocket();
            }).catch((error: unknown) => {
              console.warn('Background session refresh did not complete:', error);
            });
          }
        }
      } catch (error) {
        console.error('Failed to load authenticated user:', error);
        if (!cancelled) {
          setState((prev) => ({ ...prev, loading: false }));
        }
      } finally {
        if (!cancelled) setInitialized(true);
      }
    };

    void loadUser();

    return () => {
      cancelled = true;
    };
  }, [buildUser]);

  // One wallet WebSocket per authenticated application session.
  useEffect(() => {
    // WebSocket auth travels as ?token=: it must come from memory —
    // readable cookies are gone and Lax cookies don't ride cross-site WS.
    if (!state.isAuthenticated || !hasSessionToken()) return;

    walletSocketRef.current?.close();
    walletSocketRef.current = createWalletWebSocket(
      API_BASE,
      applyBalanceUpdate,
      async (code: number) => {
        if (code === 4401) {
          // Rotate silently, then recreate with the fresh token via nonce.
          // Give up after rapid repeated rejections instead of spinning.
          if (await refreshAccessToken(API_BASE)) {
            if (noteWsAuthFailure()) {
              console.warn('Wallet WebSocket authentication repeatedly rejected (4401). Stopping reconnects; re-login required.');
              return;
            }
            setSessionNonce((n) => n + 1);
          }
          else console.warn('Wallet WebSocket authentication expired (4401). Re-login required.');
        }
      },
    );

    return () => {
      walletSocketRef.current?.close();
      walletSocketRef.current = null;
    };
  }, [state.isAuthenticated, applyBalanceUpdate, sessionNonce, noteWsAuthFailure]);

  // One notification WebSocket per session: unread badge seeding +
  // live pushes, fanned out as DOM events so any screen can listen.
  useEffect(() => {
    if (!state.isAuthenticated || !hasSessionToken()) return;

    let socket = createNotificationSocket(
      API_BASE,
      {
        onUnread: (count) => {
          window.dispatchEvent(new CustomEvent<number>('bluesea:unread-count', { detail: count }));
        },
        onNotification: (n: ServerNotification) => {
          window.dispatchEvent(new CustomEvent<ServerNotification>('bluesea:notification', { detail: n }));
        },
      },
      async () => {
        // 4401: rotate, then recreate with the fresh token via the nonce.
        // Give up after rapid repeated rejections instead of spinning.
        if (await refreshAccessToken(API_BASE)) {
          if (noteWsAuthFailure()) {
            console.warn('Notification WebSocket authentication repeatedly rejected (4401). Stopping reconnects; re-login required.');
            return;
          }
          setSessionNonce((n) => n + 1);
        }
      },
    );

    return () => {
      socket.close();
    };
  }, [state.isAuthenticated, sessionNonce, noteWsAuthFailure]);

  const login = useCallback(async (data: LoginFormData) => {
    setState((prev) => ({ ...prev, loading: true }));

    try {
      // Follow the documented login body exactly: email + password. The
      // existing CSRF cookie/header and withCredentials behaviour is retained
      // by postRequestStrict; only an old in-memory Bearer is omitted.
      const rawResponse = await postRequestStrict(ENDPOINTS.login, {
        email: data.email.trim().toLowerCase(),
        password: data.password,
      }, { omitBearer: true });
      // The documented login response places access_token and refresh_token
      // at the top level. Keep those fields authoritative; only use nested
      // data as a compatibility fallback for older envelope responses.
      // Some API gateways wrap the documented payload in one or more
      // standard `data` envelopes. Unwrap only that envelope (bounded depth)
      // and keep the outer object as a fallback; token names remain exactly
      // those specified by LoginResponse in openapi.json.
      const response = (() => {
        let current: any = rawResponse;
        const layers: Record<string, any>[] = [];
        for (let depth = 0; depth < 3; depth += 1) {
          if (typeof current === 'string') {
            try { current = JSON.parse(current); } catch { break; }
          }
          if (!current || typeof current !== 'object' || Array.isArray(current)) break;
          layers.push(current);
          const nested = current.data;
          if (!nested || (typeof nested !== 'object' && typeof nested !== 'string') || Array.isArray(nested)) break;
          current = nested;
        }
        return layers.length ? Object.assign({}, ...layers) : rawResponse;
      })();

      if (response?.state === false || response?.success === false) {
        throw new Error(response?.detail || response?.message || response?.error || 'Login was not accepted.');
      }

      const accessToken = typeof response?.access_token === 'string' ? response.access_token.trim() : '';
      const refreshToken = typeof response?.refresh_token === 'string' ? response.refresh_token.trim() : '';
      if (!accessToken || !refreshToken) {
        throw new Error(response?.detail || response?.message || 'The login service did not return the required access and refresh tokens.');
      }

      if (response?.user?.email_verified === false) {
        throw new Error('Please verify your email');
      }
      if (!response?.user || typeof response.user !== 'object' || !response.user.email) {
        throw new Error('The login service returned an incomplete user profile. Please try again.');
      }

      // LoginResponse itself is the authentication contract: once its token
      // pair and user are valid, establish the session immediately. Profile
      // enrichment and wallet balance are best-effort and cannot undo login.
      setSessionToken(accessToken, refreshToken);

      let profile: any = response.user;
      try {
        const profileResponse = unwrapResponse<any>(await getRequestStrict(ENDPOINTS.user));
        if (profileResponse?.email) profile = { ...profile, ...profileResponse };
      } catch (profileError) {
        console.warn('Login succeeded; profile details will refresh after sign-in:', profileError);
      }

      let balance: any = {};
      try {
        balance = unwrapResponse<any>(await getRequestStrict(ENDPOINTS.balance));
      } catch (balanceError) {
        console.warn('Login succeeded; wallet balance will load separately:', balanceError);
      }

      const authenticatedUser = buildUser(profile, balance);
      saveRememberedAccount({
        email: authenticatedUser.email,
        image: authenticatedUser.profilePicture || '',
        firstName: authenticatedUser.firstName,
        surname: authenticatedUser.surname,
      });
      setState({
        isAuthenticated: true,
        user: authenticatedUser,
        loading: false,
      });
      resetPlansSocket();

      // Referral application is not part of authentication. It must not delay
      // token verification or cause a successful sign-in to appear failed.
      void referral();
      return { email: profile.email };
    } catch (error: any) {
      console.error('Login failed:', error);
      const status = error?.status ?? error?.response?.status ?? 0;
      const message = error?.data?.detail
        || error?.data?.message
        || error?.response?.data?.detail
        || error?.response?.data?.message
        || error?.message;
      setState((prev) => ({ ...prev, loading: false }));
      if (status === 403 && typeof message === 'string' && !/csrf/i.test(message)) {
        return `The server rejected the sign-in request (403): ${message}`;
      }
      if (status === 403 && (typeof message !== 'string' || !message.trim())) {
        return 'The sign-in request was rejected by the server (403). Please retry. Your existing CSRF header method has been preserved.';
      }
      return typeof message === 'string' && message.trim()
        ? message
        : 'Login failed. Please try again.';
    }
  }, [buildUser, referral]);

  const biometricLogin = useCallback(async (email: string, biometricToken: string) => {
    setState((prev) => ({ ...prev, loading: true }));
    try {
      const rawResponse = await postRequestStrict(ENDPOINTS.biometric_login, {
        email: email.trim().toLowerCase(),
        biometric_token: biometricToken,
      }, { omitBearer: true });
      // Match the documented JWT response shape: top-level tokens first,
      // with nested data accepted only as a backwards-compatible fallback.
      // Some API gateways wrap the documented payload in one or more
      // standard `data` envelopes. Unwrap only that envelope (bounded depth)
      // and keep the outer object as a fallback; token names remain exactly
      // those specified by LoginResponse in openapi.json.
      const response = (() => {
        let current: any = rawResponse;
        const layers: Record<string, any>[] = [];
        for (let depth = 0; depth < 3; depth += 1) {
          if (typeof current === 'string') {
            try { current = JSON.parse(current); } catch { break; }
          }
          if (!current || typeof current !== 'object' || Array.isArray(current)) break;
          layers.push(current);
          const nested = current.data;
          if (!nested || (typeof nested !== 'object' && typeof nested !== 'string') || Array.isArray(nested)) break;
          current = nested;
        }
        return layers.length ? Object.assign({}, ...layers) : rawResponse;
      })();

      if (response?.state === false || response?.success === false) {
        throw new Error(response?.detail || response?.message || response?.error || 'Fingerprint sign-in was not accepted.');
      }

      const accessToken = typeof response?.access_token === 'string' ? response.access_token.trim() : '';
      const refreshToken = typeof response?.refresh_token === 'string' ? response.refresh_token.trim() : '';
      if (!accessToken || !refreshToken) {
        throw new Error(response?.detail || response?.message || 'The fingerprint login service did not return the required access and refresh tokens.');
      }

      setSessionToken(accessToken, refreshToken);
      const [profileResponse, balanceResponse] = await Promise.all([
        getRequestStrict(ENDPOINTS.user),
        getRequestStrict(ENDPOINTS.balance),
      ]);
      const profile = unwrapResponse<any>(profileResponse);
      const balance = unwrapResponse<any>(balanceResponse);
      if (!profile?.email) throw new Error('Your BlueSea profile could not be loaded after fingerprint sign-in.');

      const authenticatedUser = buildUser(profile, balance);
      saveRememberedAccount({
        email: authenticatedUser.email,
        image: authenticatedUser.profilePicture || '',
        firstName: authenticatedUser.firstName,
        surname: authenticatedUser.surname,
      });
      setState({ isAuthenticated: true, user: authenticatedUser, loading: false });
      resetPlansSocket();
      void referral();
    } catch (error: any) {
      console.error('Fingerprint login failed:', error);
      const message = error?.data?.detail
        || error?.data?.message
        || error?.response?.data?.detail
        || error?.response?.data?.message
        || error?.message;
      // Do not erase a previously valid credential just because the follow-up
      // profile probe had a transient failure. A 401 refresh rejection is
      // handled centrally by the session layer.
      setState((prev) => ({ ...prev, loading: false }));
      throw new Error(typeof message === 'string' && message.trim()
        ? message
        : 'Fingerprint sign-in failed. Please try again.');
    }
  }, [buildUser, referral]);

  const signup = useCallback(async (data: SignupFormData) => {
    setState((prev) => ({ ...prev, loading: true }));

    const pendingUser: User = {
      email: data.email,
      phone: data.phone,
      firstName: data.firstName,
      surname: data.surname,
      balance: '0',
      lockedBalance: '0',
      availableBalance: '0',
      pin_is_set: false,
      referral_code: '',
      has_DVA: false,
      dva_account: null,
    };

    setState({ isAuthenticated: false, user: pendingUser, loading: false });

    try {
      return await postRequest(ENDPOINTS.signup, {
        email: data.email,
        phone: String(data.phone),
        other_names: data.firstName,
        surname: data.surname,
        password: data.password,
      });
    } catch (error) {
      console.error('Signup failed:', error);
      throw error;
    }
  }, []); 

  const logout = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true }));

    try {
      // Cross-site the refresh cookie won't ride, so send the memory refresh
      // in the body (backend reads cookie-first, body fallback) for a real
      // server-side blacklist instead of a local-only logout.
      const refresh = getSessionRefresh();
      const pushToken = Capacitor.isNativePlatform() ? getRegisteredPushToken() : null;
      if (pushToken) {
        // Start device-token removal while the current access token is still available.
        // This is best-effort and must not prevent the user from signing out.
        void deleteRequestWithBody(ENDPOINTS.notification_fcm_token, {
          token: pushToken,
          platform: Capacitor.getPlatform(),
        });
      }
      const response = await postRequest(ENDPOINTS.logout, refresh ? { refresh_token: refresh } : {});
      if (response?.state === false) {
        setState((prev) => ({ ...prev, loading: false }));
        return response.message;
      }
    } catch (error) {
      console.error('Logout request failed:', error);
    } finally {
      walletSocketRef.current?.close();
      walletSocketRef.current = null;
      setSessionToken(null);
      stopPlansSocket();
      setState({ isAuthenticated: false, user: null, loading: false });
    }
  }, []);

  const googleLogin = useCallback(async (credentialResponse: GoogleLoginInput) => {
    setState((prev) => ({ ...prev, loading: true }));

    const redirect_uri = `${import.meta.env.VITE_BASE_URL}/dashboard`;
    const idToken = ('credential' in credentialResponse && credentialResponse.credential)
      ? credentialResponse.credential
      : (credentialResponse as any).idToken || (credentialResponse as any).credential;

    if (!idToken) {
      setState((prev) => ({ ...prev, loading: false }));
      throw new Error('Google did not return an authentication token. Please try again.');
    }

    try {
      const response = await postRequest(ENDPOINTS.oauthGoogle, {
        id_token: idToken,
        redirect_uri,
      });

      if (!response?.success || !response?.access_token || !response?.refresh_token) {
        const message = response?.detail || response?.message || response?.error;
        throw new Error(typeof message === 'string' ? message : 'Google authentication was not accepted. Please try again.');
      }

      setSessionToken(response.access_token, response.refresh_token);
      await referral();

      let profileResponse: any;
      let balanceResponse: any;
      try {
        [profileResponse, balanceResponse] = await Promise.all([
          getRequestStrict(ENDPOINTS.user),
          getRequestStrict(ENDPOINTS.balance),
        ]);
      } catch (profileError: any) {
        const status = profileError?.response?.status ?? profileError?.status ?? 0;
        throw new Error(
          status === 0
            ? 'Google sign-in succeeded, but BlueSea could not reach your account services. Check your connection and try again.'
            : `Google sign-in succeeded, but your account could not be loaded (${status}).`,
        );
      }

      const profile = unwrapResponse<any>(profileResponse);
      const balance = unwrapResponse<any>(balanceResponse);
      if (!profile?.email) {
        throw new Error('Google sign-in succeeded, but your BlueSea profile could not be loaded. Please try again.');
      }

      const authenticatedUser = buildUser(profile, balance);
      saveRememberedAccount({
        email: authenticatedUser.email,
        image: authenticatedUser.profilePicture || '',
        firstName: authenticatedUser.firstName,
        surname: authenticatedUser.surname,
      });
      setState({
        isAuthenticated: true,
        user: authenticatedUser,
        loading: false,
      });
      resetPlansSocket();
    } catch (error: any) {
      console.error('Google login failed:', error);
      setSessionToken(null);
      setState({ isAuthenticated: false, user: null, loading: false });
      const responseMessage = error?.response?.data?.detail
        || error?.response?.data?.message
        || error?.message;
      throw new Error(typeof responseMessage === 'string' && responseMessage.trim()
        ? responseMessage
        : 'Google Sign-In failed. Please try again.');
    }
  }, [buildUser, referral]);

  return (
    <AuthContext.Provider
      value={{
        ...state,
        initialized,
        login,
        biometricLogin,
        signup,
        logout,
        googleLogin,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
