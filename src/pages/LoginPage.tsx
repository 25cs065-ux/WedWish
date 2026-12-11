import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getUserWeddings } from '../services/weddingService';
import { getFriendlyErrorMessage, isFirebaseConfigured } from '../lib/firebase';

export function LoginPage() {
  const {
    user,
    userProfile,
    authReady,
    authBusy,
    authError,
    isCoupleUser,
    signInWithGoogle,
    clearAuthError,
  } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const redirectParam = searchParams.get('redirect');
  const [resolvingDestination, setResolvingDestination] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const safeRedirect =
    redirectParam && redirectParam.startsWith('/') && !redirectParam.startsWith('//')
      ? redirectParam
      : null;

  useEffect(() => {
    if (!authReady || authBusy || !isCoupleUser || !user || !userProfile) return;

    let active = true;
    setResolvingDestination(true);

    const routeUser = async () => {
      if (safeRedirect) {
        navigate(safeRedirect, { replace: true });
        return;
      }
      try {
        const weddings = await getUserWeddings(user.uid);
        if (!active) return;
        if (weddings.length > 0) {
          navigate('/dashboard', { replace: true });
        } else {
          navigate('/create', { replace: true });
        }
      } catch (err) {
        if (!active) return;
        setLocalError(getFriendlyErrorMessage(err));
        setResolvingDestination(false);
      }
    };

    void routeUser();
    return () => {
      active = false;
    };
  }, [authReady, authBusy, isCoupleUser, user, userProfile, safeRedirect, navigate]);

  const handleGoogleLogin = async () => {
    clearAuthError();
    setLocalError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(getFriendlyErrorMessage(err));
    }
  };

  const errorMessage = localError || authError;

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#FAF7F2] flex items-center justify-center px-5 py-12 sm:py-16">
      <div className="max-w-md w-full bg-[#FFFDFA] border border-[#E6DDD3] rounded-2xl p-7 sm:p-10">
        <p className="text-xs font-medium text-[#9A784C] tracking-wide mb-2">Couple Access</p>
        <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#221E1C] leading-tight">
          Sign in to your wedding space
        </h1>
        <p className="mt-3 text-sm text-[#5E544E] leading-relaxed">
          Continue with your Google account to create your wedding profile, invite your partner, or
          manage your invitation QR code.
        </p>

        {!isFirebaseConfigured && (
          <div className="mt-6 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Firebase credentials are not configured yet. Please review the setup guide in{' '}
              <code className="font-mono-code text-xs">README.md</code>.
            </span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mt-6 p-4 rounded-xl bg-[#FDF2F2] border border-[#EBCACA] text-sm text-[#8F2D2D] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="mt-7">
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={authBusy || resolvingDestination || !isFirebaseConfigured}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#221E1C] text-[#FAF7F2] text-sm font-medium hover:bg-[#3A3330] transition-colors flex items-center justify-center gap-3 cursor-pointer disabled:opacity-60"
          >
            {authBusy || resolvingDestination ? (
              <>
                <span className="w-4 h-4 border-2 border-[#FAF7F2] border-t-transparent rounded-full animate-spin" />
                <span>{resolvingDestination ? 'Opening your space…' : 'Signing in with Google…'}</span>
              </>
            ) : (
              <>
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#FAF7F2"
                    d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.38-1.56 4.05-5.27 4.05-3.17 0-5.76-2.63-5.76-5.87s2.59-5.87 5.76-5.87c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 3.81 14.69 2.9 12.17 2.9 7.11 2.9 3 7.01 3 12.2s4.11 9.3 9.17 9.3c5.3 0 8.81-3.73 8.81-8.98 0-.6-.07-1.06-.16-1.42Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </>
            )}
          </button>
        </div>

        <div className="mt-8 pt-6 border-t border-[#ECE3D8] text-center">
          <p className="text-xs text-[#7A6E66]">
            Are you a wedding guest? Guests don&apos;t need Google Sign-In.
          </p>
          <Link
            to="/join"
            className="mt-2 inline-block text-sm font-medium text-[#9A784C] hover:text-[#221E1C] transition-colors"
          >
            Join a wedding with a code →
          </Link>
        </div>
      </div>
    </div>
  );
}
