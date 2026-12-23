import React, { useEffect, useState } from 'react';
import { authApi, type AuthResponse } from '../../api/client';
import {
  signInWithGooglePopup,
  consumeGoogleRedirectToken,
  isFirebaseConfigured,
} from '../../utils/firebase';
import { Mail, Lock, ShieldCheck, Loader2, Eye, EyeOff, Info, ChevronDown, ChevronUp } from 'lucide-react';

function saveSessionAndRedirect(data: AuthResponse) {
  localStorage.setItem('aabit_session_token', data.token);
  localStorage.setItem(
    'aabit_user_profile',
    JSON.stringify({
      name: data.name,
      email: data.email,
      emailVerified: data.emailVerified,
      loginMethod: data.loginMethod,
      firebaseLinked: data.firebaseLinked,
    })
  );
  window.location.href = '/';
}

export const AuthPage = () => {
  const [showLegacy, setShowLegacy] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ text: string; type: 'error' | 'success' } | null>(null);

  useEffect(() => {
    let active = true;
    consumeGoogleRedirectToken()
      .then(async ({ token: idToken, dropped }) => {
        if (!active) return;
        if (dropped) {
          setStatusMessage({
            text: 'Browser blocked the Google redirect session. Allow popups for aabit.vercel.app in your address bar and click Continue with Google again.',
            type: 'error',
          });
          return;
        }
        if (!idToken) return;
        setGoogleLoading(true);
        const data = await authApi.firebaseLogin(idToken);
        saveSessionAndRedirect(data);
      })
      .catch((err: unknown) => {
        if (!active) return;
        const e = err as { response?: { data?: { message?: string } }; message?: string };
        setStatusMessage({
          text: e.response?.data?.message || e.message || 'Google sign-in failed.',
          type: 'error',
        });
      })
      .finally(() => {
        if (active) setGoogleLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setStatusMessage(null);
    setGoogleLoading(true);
    try {
      const idToken = await signInWithGooglePopup();
      if (!idToken) return; // redirecting via signInWithRedirect
      const data = await authApi.firebaseLogin(idToken);
      saveSessionAndRedirect(data);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } }; code?: string; message?: string };
      const fallback =
        e.code === 'auth/popup-closed-by-user'
          ? 'Google sign-in window was closed.'
          : e.message || 'Google sign-in failed. Please try again.';
      setStatusMessage({
        text: e.response?.data?.message || fallback,
        type: 'error',
      });
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleLegacyLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password.trim()) return;

    setLoading(true);
    setStatusMessage(null);
    try {
      const data = await authApi.login(email.trim().toLowerCase(), password.trim());
      saveSessionAndRedirect(data);
    } catch (err: unknown) {
      const e = err as { response?: { data?: { message?: string } } };
      setStatusMessage({
        text: e.response?.data?.message || 'Invalid email or password.',
        type: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  const busy = loading || googleLoading;

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="pod w-full max-w-md p-6 sm:p-7 space-y-5">
        <div className="text-center space-y-1.5 pb-4 border-b border-[var(--border)]">
          <div className="mx-auto w-10 h-10 rounded-xl dial-well flex items-center justify-center text-[#4ADE80]">
            <ShieldCheck size={20} />
          </div>
          <h1 className="text-base font-bold tracking-tight">Welcome to Aabit</h1>
          <p className="text-xs text-[var(--muted)]">
            Sign in or create your account in one click. Sessions stay active for 7 days.
          </p>
        </div>

        {statusMessage && (
          <div
            className={`p-3 border rounded-lg text-xs font-mono text-center ${
              statusMessage.type === 'error'
                ? 'bg-red-950/30 border-red-800/50 text-red-300'
                : 'bg-emerald-950/30 border-emerald-800/50 text-emerald-300'
            }`}
          >
            {statusMessage.text}
          </div>
        )}

        {/* Primary Flow: Continue with Google */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={busy || !isFirebaseConfigured()}
            onClick={handleGoogleSignIn}
            style={{ backgroundColor: '#FFFFFF', color: '#111827', borderColor: '#E5E7EB' }}
            className="w-full py-3 px-4 rounded-lg border font-semibold text-sm flex items-center justify-center gap-2.5 hover:opacity-95 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shadow-sm"
          >
            {googleLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Signing in with Google...</span>
              </>
            ) : (
              <>
                <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
                <span>{isFirebaseConfigured() ? 'Continue with Google' : 'Google Sign-In Unavailable'}</span>
              </>
            )}
          </button>
          <p className="text-[11px] text-[var(--muted)] text-center">
            New users get a fresh account automatically. Existing users with the same email are upgraded seamlessly.
          </p>
        </div>

        {/* Collapsible Legacy Sign-In (existing password accounts only) */}
        <div className="pt-2 border-t border-[var(--border)]">
          <button
            type="button"
            onClick={() => {
              setShowLegacy((v) => !v);
              setStatusMessage(null);
            }}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 text-xs font-mono text-[var(--muted)] hover:text-[var(--text)] transition-colors cursor-pointer"
          >
            <span>Have an older password account? Sign in here</span>
            {showLegacy ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          {showLegacy && (
            <form onSubmit={handleLegacyLogin} className="space-y-3 mt-3">
              <div>
                <label className="block text-[11px] font-mono font-bold text-[var(--muted)] mb-1">EMAIL</label>
                <div className="dial-well px-3 py-2.5 flex items-center gap-2.5 focus-within:border-[#FF471A]">
                  <Mail size={15} className="text-[var(--muted)] flex-shrink-0" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="bg-transparent text-sm w-full outline-none text-[var(--text)] placeholder-[var(--muted)]"
                    disabled={busy}
                    required
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-mono font-bold text-[var(--muted)]">PASSWORD</label>
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="text-[var(--muted)] hover:text-[var(--text)] transition-colors"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <div className="dial-well px-3 py-2.5 flex items-center gap-2.5 focus-within:border-[#FF471A]">
                  <Lock size={15} className="text-[var(--muted)] flex-shrink-0" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password..."
                    className="bg-transparent text-sm w-full outline-none text-[var(--text)] placeholder-[var(--muted)]"
                    disabled={busy}
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={busy || !email.trim() || !password.trim()}
                className="pd-pusher-orange w-full py-2.5 text-xs font-mono font-bold uppercase tracking-wider flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  <span>Sign In</span>
                )}
              </button>
            </form>
          )}
        </div>

        <div className="dial-well p-2.5 text-[11px] text-[var(--muted)] flex items-start gap-2">
          <Info size={14} className="text-[#FACC15] flex-shrink-0 mt-0.5" />
          <span>
            Signed up with a typo email? Continue with Google, then open <strong>Settings → Account &amp; Login Security</strong> to link your older account and keep all your data.
          </span>
        </div>
      </div>
    </div>
  );
};
