import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppAuthLayout } from '../../components/app-auth/AppAuthLayout';
import { AppAuthButton } from '../../components/app-auth/AppAuthButton';
import logo from '../../components/ui-custom/logo.png';
import { getRememberedAccount, maskRememberedEmail } from '@/lib/rememberedAccount';
import { getBiometricFlag } from '@/lib/security/biometrics';

export const AppAuthPage: React.FC = () => {
  const navigate = useNavigate();
  const rememberedAccount = useMemo(() => getRememberedAccount(), []);
  const hasBiometricLogin = getBiometricFlag('biometricLoginEnabled') && !!rememberedAccount;

  return (
    <AppAuthLayout>
      <div className="flex-1 flex flex-col justify-center items-center text-center my-auto">
        
        <div className="relative w-24 h-24 flex items-center justify-center mb-8">
          <div className="absolute -inset-3 rounded-full border border-[#38bdf8]/30 pointer-events-none" />
          <div className="absolute -inset-1.5 rounded-full border-2 border-[#38bdf8]/40 border-t-[#38bdf8] border-r-[#38bdf8]/60 pointer-events-none" />
          <div className="relative w-20 h-20 rounded-full bg-white flex items-center justify-center shadow-[0_0_30px_rgba(14,165,233,0.45)] z-10 overflow-hidden">
            <img
              src={rememberedAccount?.image || logo}
              alt={rememberedAccount ? 'Your BlueSea profile' : 'BlueSea Mobile logo'}
              className="h-full w-full object-cover"
              onError={(event) => { event.currentTarget.src = logo; }}
            />
          </div>
        </div>

        <h1 className="text-3xl font-extrabold text-white mb-3">
          {rememberedAccount ? `Welcome back${rememberedAccount.firstName ? `, ${rememberedAccount.firstName}` : ''}` : 'BlueSea Mobile'}
        </h1>
        {rememberedAccount && (
          <p className="text-slate-200 text-sm mb-3">{maskRememberedEmail(rememberedAccount.email)}</p>
        )}
        <p className="text-slate-400 text-sm max-w-xs leading-relaxed">
          Your modern financial suite. Fast, secure, and reliable banking solutions.
        </p>
      </div>

      <div className="space-y-4 w-full">
        {hasBiometricLogin && (
          <AppAuthButton
            variant="primary"
            onClick={() => navigate('/app-auth/login')}
          >
            Continue with fingerprint
          </AppAuthButton>
        )}
        <AppAuthButton
          variant={hasBiometricLogin ? 'secondary' : 'primary'}
          onClick={() => navigate('/app-auth/login')}
        >
          {rememberedAccount ? 'Sign in with password' : 'Sign In'}
        </AppAuthButton>

        <AppAuthButton
          variant="secondary"
          onClick={() => navigate('/app-auth/signup')}
        >
          Create Account
        </AppAuthButton>
      </div>
    </AppAuthLayout>
  );
};