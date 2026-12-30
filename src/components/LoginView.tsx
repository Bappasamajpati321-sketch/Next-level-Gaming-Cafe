import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { api, type AuthResponse } from '../lib/api.ts';
import { BRAND_LOGO_SRC } from './SplashScreen.tsx';

interface LoginViewProps {
  needsSetup: boolean;
  envConfigured: boolean;
  onAuthenticated: (auth: AuthResponse) => void;
}

const HERO_IMG = '/src/assets/images/station_console_lounge_1798646256240.jpg';

export function LoginView({ needsSetup, envConfigured, onAuthenticated }: LoginViewProps) {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmedId = loginId.trim();
    if (!trimmedId || !password) {
      setError('Please enter both your Admin ID and password.');
      return;
    }
    if (needsSetup && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    if (needsSetup && password.length < 6) {
      setError('Password must be at least 6 characters long.');
      return;
    }
    setSubmitting(true);
    try {
      const auth = needsSetup
        ? await api.setupAdmin(trimmedId, password)
        : await api.login(trimmedId, password);
      onAuthenticated(auth);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen w-full bg-[#0B0F14] text-slate-100 grid lg:grid-cols-12">
      {/* Left moody gaming lounge hero */}
      <div className="relative hidden lg:flex lg:col-span-7 overflow-hidden bg-[#0E141C]">
        {!imgFailed ? (
          <img
            src={HERO_IMG}
            alt="Next Level Gaming & Food Cafe console lounge interior"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-br from-[#0D1A18] via-[#0B0F14] to-[#111821]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B0F14]/95 via-[#0B0F14]/45 to-[#0B0F14]/30" />
        <div className="relative z-10 flex flex-col justify-between p-12 w-full">
          <div className="flex items-center gap-3.5">
            <div className="rgb-ring shrink-0">
              <img
                src={BRAND_LOGO_SRC}
                alt="Next Level Gaming & Food Cafe logo"
                className="h-11 w-11 rounded-full object-cover block"
              />
            </div>
            <div>
              <p className="font-display text-xl font-semibold tracking-tight text-white">
                Next Level <span className="rgb-text">Gaming & Food Cafe</span>
              </p>
              <p className="text-xs text-slate-300/90">
                PS5 · PS4 · VR · Racing Wheel · Snack Bar
              </p>
            </div>
          </div>

          <div className="max-w-lg">
            <h1 className="font-display text-4xl font-semibold leading-tight tracking-tight text-white [text-wrap:balance]">
              Run every table, order, and shift from one desk.
            </h1>
            <p className="mt-4 text-base leading-relaxed text-slate-300">
              Real-time session timers, instant time-up alerts, snack bar inventory tracking,
              thermal receipt printing, and accurate shift-end cash reconciliation built for a
              single-operator cafe.
            </p>
            <div className="mt-8 grid grid-cols-3 gap-6 border-t border-white/15 pt-6">
              <div>
                <p className="font-mono-num text-lg font-medium text-emerald-400">Live</p>
                <p className="mt-1 text-xs text-slate-300">Second-by-second billing</p>
              </div>
              <div>
                <p className="font-mono-num text-lg font-medium text-emerald-400">80mm / 58mm</p>
                <p className="mt-1 text-xs text-slate-300">Thermal receipt ready</p>
              </div>
              <div>
                <p className="font-mono-num text-lg font-medium text-emerald-400">2-Min Alert</p>
                <p className="mt-1 text-xs text-slate-300">Shift end summary popup</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Right login / first-run setup panel */}
      <div className="relative lg:col-span-5 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-[#0B0F14]">
        <span aria-hidden="true" className="hidden lg:block rgb-bar absolute inset-y-0 left-0 w-[2px] opacity-80" />
        <div className="w-full max-w-md">
          <div className="lg:hidden mb-8 flex items-center gap-3">
            <div className="rgb-ring shrink-0">
              <img
                src={BRAND_LOGO_SRC}
                alt="Next Level Gaming & Food Cafe logo"
                className="h-10 w-10 rounded-full object-cover block"
              />
            </div>
            <div>
              <p className="font-display text-lg font-semibold tracking-tight text-white">
                Next Level <span className="rgb-text">Gaming & Food Cafe</span>
              </p>
              <p className="text-xs text-slate-400">PS5 · PS4 · VR · Racing Wheel · Snack Bar</p>
            </div>
          </div>

          <div className="mb-8">
            <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              {needsSetup ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
            </div>
            <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
              {needsSetup ? 'Create Owner Admin Account' : 'Admin Sign In'}
            </h2>
            <p className="mt-2 text-sm text-slate-400 leading-relaxed">
              {needsSetup
                ? 'Set your private Admin ID and password once to lock the billing console. You can also configure ADMIN_LOGIN_ID and ADMIN_PASSWORD in Secrets.'
                : 'Enter your Admin ID and password to open the live billing floor and financial logs.'}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label
                htmlFor="admin-login-id"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                Admin Login ID
              </label>
              <input
                id="admin-login-id"
                type="text"
                autoComplete="username"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                placeholder="Enter your admin ID"
                className="w-full rounded-lg border border-slate-700/80 bg-[#111821] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                required
              />
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-slate-300 mb-1.5"
              >
                Password
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={needsSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-slate-700/80 bg-[#111821] px-4 py-2.5 pr-11 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-400 hover:text-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {needsSetup && (
              <div>
                <label
                  htmlFor="admin-confirm-password"
                  className="block text-sm font-medium text-slate-300 mb-1.5"
                >
                  Confirm Password
                </label>
                <input
                  id="admin-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full rounded-lg border border-slate-700/80 bg-[#111821] px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/25"
                  required
                />
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="rgb-btn-glow w-full rounded-lg bg-[#111821] border border-white/15 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#161F2B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 disabled:opacity-60 whitespace-nowrap"
            >
              {submitting
                ? 'Please wait...'
                : needsSetup
                  ? 'Save Admin Account & Open POS'
                  : 'Sign In to Dashboard'}
            </button>
          </form>

          <div className="mt-8 flex items-start gap-2.5 border-t border-slate-800 pt-5 text-xs text-slate-400 leading-relaxed">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-500 mt-0.5" />
            <span>
              {envConfigured
                ? 'Protected by server-side environment secrets and signed session tokens.'
                : 'Your password is encrypted on the server with a salted scrypt hash and never stored in plain text or browser storage.'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
