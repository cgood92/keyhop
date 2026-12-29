import { Mail, X } from 'lucide-react';
import { useState } from 'react';
import type { AuthActionResult } from '../cloud/cloudBackend';

type AuthMode = 'signin' | 'signup' | 'reset';

interface AuthModalProps {
  onSignInWithGoogle: () => Promise<AuthActionResult>;
  onSignInWithEmail: (email: string, password: string) => Promise<AuthActionResult>;
  onCreateAccount: (email: string, password: string) => Promise<AuthActionResult>;
  onSendPasswordReset: (email: string) => Promise<AuthActionResult>;
  onClose: () => void;
}

export function AuthModal({
  onSignInWithGoogle,
  onSignInWithEmail,
  onCreateAccount,
  onSendPasswordReset,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen().catch(() => {});
      }
      const res = await onSignInWithGoogle();
      if (res.ok) {
        onClose();
      } else if (!res.cancelled && res.error) {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === 'reset') {
        const res = await onSendPasswordReset(email);
        if (res.ok) {
          setNotice('Password reset email sent. Check your inbox.');
        } else if (res.error) {
          setError(res.error);
        }
        return;
      }

      const res =
        mode === 'signup'
          ? await onCreateAccount(email, password)
          : await onSignInWithEmail(email, password);

      if (res.ok) {
        onClose();
      } else if (res.error) {
        setError(res.error);
      }
    } finally {
      setBusy(false);
    }
  };

  const title =
    mode === 'signup'
      ? 'Create Account'
      : mode === 'reset'
        ? 'Reset Password'
        : 'Sign In';

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-sm sm:p-6">
      <div className="w-full max-w-sm overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-xl font-black">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sign in"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-4 p-5">
          <p className="text-xs font-medium text-slate-500">
            Sync profiles, stars, best times, and custom levels across devices.
          </p>

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogle()}
                className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
              >
                <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47a5.53 5.53 0 0 1-2.4 3.63v3.02h3.88c2.27-2.09 3.54-5.17 3.54-8.89Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.88-3.02c-1.07.72-2.45 1.15-4.05 1.15-3.12 0-5.76-2.11-6.7-4.94H1.29v3.11A12 12 0 0 0 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.3 14.28A7.2 7.2 0 0 1 4.92 12c0-.79.14-1.56.38-2.28V6.61H1.29A12 12 0 0 0 0 12c0 1.94.46 3.77 1.29 5.39l4.01-3.11Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.78c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.61l4.01 3.11c.94-2.83 3.58-4.94 6.7-4.94Z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <div className="h-px flex-1 bg-slate-200" />
                <span>or email</span>
                <div className="h-px flex-1 bg-slate-200" />
              </div>
            </>
          )}

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
            />

            {mode !== 'reset' && (
              <input
                type="password"
                required
                minLength={6}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none"
              />
            )}

            {error && (
              <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {error}
              </div>
            )}

            {notice && (
              <div className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                {notice}
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              <Mail size={16} />
              <span>
                {mode === 'signup'
                  ? 'Create account'
                  : mode === 'reset'
                    ? 'Send reset link'
                    : 'Sign in with Email'}
              </span>
            </button>
          </form>

          <div className="flex items-center justify-between text-xs font-semibold text-indigo-600">
            {mode === 'signin' ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError(null);
                    setNotice(null);
                  }}
                  className="hover:underline"
                >
                  Create account
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                    setNotice(null);
                  }}
                  className="hover:underline"
                >
                  Forgot password?
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setError(null);
                  setNotice(null);
                }}
                className="hover:underline"
              >
                Back to sign in
              </button>
            )}
          </div>

          <p className="pt-1 text-center text-[11px] text-slate-400">
            <a
              href={`${import.meta.env.BASE_URL}privacy.html`}
              target="_blank"
              rel="noreferrer"
              className="underline hover:text-slate-600"
            >
              Privacy Policy
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
