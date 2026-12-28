import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AppAuthLayout } from '@/components/app-auth/AppAuthLayout';
import { AppAuthInput } from '@/components/app-auth/AppAuthInput';
import { AppAuthButton } from '@/components/app-auth/AppAuthButton';
import { Toast, Loader } from '@/components/ui-custom';
import { getRequestStrict, patchRequestStrict, ENDPOINTS } from '@/types';
import { getSessionToken } from '@/lib/session';
import { useAuth } from '@/context/AuthContext';
import { clearDashboardReadinessCache } from '@/components/ui-custom/DashboardAccessGuard';

const MAX_NICKNAME_LENGTH = 50;
const SKIP_KEY = 'bluesea_username_skipped_token';

export function AppUsernamePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshUser } = useAuth();
  const email = location.state?.email || '';

  const [username, setUsername] = useState('');
  const [existingUsername, setExistingUsername] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameValid, setUsernameValid] = useState(false);

  const { showToast, ToastComponent } = Toast();
  const { showLoader, hideLoader, LoaderComponent } = Loader();

  const token = getSessionToken() || '';
  const skippedForCurrentLogin = useMemo(
    () => !!token && sessionStorage.getItem(SKIP_KEY) === token,
    [token]
  );

  useEffect(() => {
    let cancelled = false;

    const loadCurrentUsername = async () => {
      if (!token) {
        if (!cancelled) setChecking(false);
        return;
      }

      try {
        const profileResponse = await getRequestStrict(ENDPOINTS.user);
        const profile = profileResponse?.data && typeof profileResponse.data === 'object'
          ? profileResponse.data
          : profileResponse;
        const nickname = profile?.preference?.nickname;

        if (!cancelled && typeof nickname === 'string' && nickname.trim()) {
          setExistingUsername(nickname.trim());
          setUsername(nickname.trim());
        }
      } catch (error) {
        console.error('Failed to check existing username:', error);
      } finally {
        if (!cancelled) setChecking(false);
      }
    };

    loadCurrentUsername();
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Match the Profile screen: nickname is trimmed text, up to 50 chars.
  // The backend owns any uniqueness or additional validation rules.
  const formattedUsername = useMemo(
    () => username.trim().slice(0, MAX_NICKNAME_LENGTH),
    [username]
  );

  const validateUsername = (value: string) => {
    if (!value) {
      setUsernameError(null);
      setUsernameValid(false);
      return;
    }

    if (value.length > MAX_NICKNAME_LENGTH) {
      setUsernameError(`Username must be ${MAX_NICKNAME_LENGTH} characters or fewer.`);
      setUsernameValid(false);
      return;
    }

    setUsernameError(null);
    setUsernameValid(true);
  };

  const handleUsernameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.slice(0, MAX_NICKNAME_LENGTH);
    setUsername(value);
    validateUsername(value.trim());
  };

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();

    if (existingUsername) {
      navigate('/app-auth/create-pin', { state: { email }, replace: true });
      return;
    }

    if (!usernameValid || !formattedUsername) {
      setUsernameError('Enter a valid username before continuing.');
      return;
    }

    if (!token) {
      const message = 'Your session has expired. Please sign in again.';
      setUsernameError(message);
      showToast(message);
      return;
    }

    setSaving(true);
    showLoader();
    setUsernameError(null);

    try {
      // OpenAPI UpdatePreferenceBody defines `nickname` as the profile
      // handle field. Do not send an undocumented `username` property.
      const updateResponse: any = await patchRequestStrict(ENDPOINTS.user, {
        nickname: formattedUsername,
      });

      if (updateResponse?.state === false || updateResponse?.success === false) {
        throw new Error(
          updateResponse?.detail || updateResponse?.message || updateResponse?.error ||
          'Username could not be saved. Please choose another username.'
        );
      }

      // A 2xx response alone is not enough: confirm the persisted value from
      // the authoritative profile endpoint before advancing to PIN setup.
      const profileResponse: any = await getRequestStrict(ENDPOINTS.user);
      const profile = profileResponse?.data && typeof profileResponse.data === 'object'
        ? profileResponse.data
        : profileResponse;
      const savedNickname = profile?.preference?.nickname;

      if (typeof savedNickname !== 'string' || savedNickname.trim() !== formattedUsername) {
        throw new Error(
          'BlueSea did not confirm that your username was saved. Please try again.'
        );
      }

      setExistingUsername(savedNickname.trim());
      await refreshUser();
      clearDashboardReadinessCache();
      showToast('Username set successfully!');
      navigate('/app-auth/create-pin', {
        state: { email },
        replace: true,
      });
    } catch (err: any) {
      const data = err?.data || err?.response?.data || {};
      const fieldError = data?.nickname;
      const message =
        (Array.isArray(fieldError) ? fieldError.filter(Boolean).join(' ') : fieldError) ||
        data?.detail || data?.message || data?.error || err?.message ||
        'Username is not available. Please choose another username.';
      const safeMessage = typeof message === 'string'
        ? message
        : 'Username is not available. Please choose another username.';
      setUsernameError(safeMessage);
      showToast(safeMessage);
    } finally {
      hideLoader();
      setSaving(false);
    }
  };

  const handleSkip = () => {
    if (token) sessionStorage.setItem(SKIP_KEY, token);
    navigate('/app-auth/create-pin', { state: { email }, replace: true });
  };

  if (checking) {
    return (
      <AppAuthLayout>
        <LoaderComponent />
        <div className="w-full max-w-md mx-auto p-6 flex items-center justify-center min-h-[300px]">
          <p className="text-sm text-slate-500 dark:text-slate-400">Checking your account...</p>
        </div>
      </AppAuthLayout>
    );
  }

  if (skippedForCurrentLogin) {
    navigate('/app-auth/create-pin', { state: { email }, replace: true });
    return null;
  }

  return (
    <AppAuthLayout>
      <ToastComponent />
      <LoaderComponent />

      <div className="w-full max-w-md mx-auto px-5 py-6 sm:p-8">
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white mb-2 text-center">
          Choose a Username
        </h2>
        <p className="text-slate-500 dark:text-slate-400 text-sm text-center mb-6">
          Your username is optional. You can skip it and continue to PIN setup.
        </p>

        {existingUsername ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:border-emerald-900/50 dark:bg-emerald-950/20 p-4">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-1">
                Username already set
              </p>
              <p className="text-lg font-semibold text-slate-800 dark:text-white">
                {existingUsername}
              </p>
            </div>

            <AppAuthButton type="button" className="w-full" onClick={handleContinue}>
              Continue
            </AppAuthButton>
          </div>
        ) : (
          <form onSubmit={handleContinue} className="space-y-4">
            <AppAuthInput
              label="Username"
              type="text"
              placeholder="Enter your username"
              value={username}
              onChange={handleUsernameChange}
              disabled={saving}
            />

            {usernameError && (
              <p className="text-sm text-red-500 text-center">{usernameError}</p>
            )}

            {usernameValid && !usernameError && (
              <p className="text-sm text-emerald-600 dark:text-emerald-400 text-center">
                Username is ready to save.
              </p>
            )}

            <div className="space-y-3 pt-2">
              <AppAuthButton
                type="submit"
                className="w-full"
                disabled={!usernameValid || !!usernameError || saving}
                loading={saving}
              >
                Continue
              </AppAuthButton>

              <AppAuthButton
                type="button"
                variant="secondary"
                onClick={handleSkip}
                disabled={saving}
                className="w-full"
              >
                Skip for now
              </AppAuthButton>
            </div>
          </form>
        )}
      </div>
    </AppAuthLayout>
  );
}
