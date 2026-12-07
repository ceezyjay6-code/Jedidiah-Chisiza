import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldCheck, Terminal } from 'lucide-react';
import logoMark from '../../assets/brand/logo-triple-f-bildmarke.png';
import { api, setOperatorToken } from '../../lib/api';
import type { PublicAdminUser } from '../../types';

interface TheRoomAuthProps {
  onAuthenticated: (user: PublicAdminUser) => void;
  onBackToStore: () => void;
}

export function TheRoomAuth({ onAuthenticated, onBackToStore }: TheRoomAuthProps) {
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [initialized, setInitialized] = useState(true);
  const [operatorEmailHint, setOperatorEmailHint] = useState('');

  // Setup state
  const [ownerMasterCode, setOwnerMasterCode] = useState('');
  const [operatorName, setOperatorName] = useState('Platform Operator');
  const [operatorEmail, setOperatorEmail] = useState('');
  const [passcode, setPasscode] = useState('');

  // Login state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPasscode, setLoginPasscode] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .getOperatorAuthStatus()
      .then((res) => {
        if (!active) return;
        setInitialized(res.initialized);
        if (res.operatorEmail) {
          setOperatorEmailHint(res.operatorEmail);
          setLoginEmail(res.operatorEmail);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to check operator status.');
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!ownerMasterCode.trim() || !operatorEmail.trim() || passcode.length < 8) {
      setError('Enter the Owner Master Code, operator email, and a passcode of at least 8 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.setupOperator({
        ownerMasterCode: ownerMasterCode.trim(),
        operatorName: operatorName.trim() || 'Platform Operator',
        operatorEmail: operatorEmail.trim(),
        passcode,
      });
      setOperatorToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operator setup failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!loginPasscode.trim()) {
      setError('Enter your operator passcode.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.operatorLogin({
        email: loginEmail.trim() || undefined,
        passcode: loginPasscode,
      });
      setOperatorToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070A0D] text-slate-100 flex flex-col justify-between p-4 sm:p-8">
      <div className="max-w-md w-full mx-auto my-auto space-y-5">
        <button
          type="button"
          onClick={onBackToStore}
          className="inline-flex items-center gap-2 text-xs text-slate-400 hover:text-cyan-300 transition-colors min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to Storefront</span>
        </button>

        <div className="rounded-2xl border border-cyan-500/25 bg-[#0C1116] p-6 sm:p-8 shadow-2xl space-y-6">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl border border-lime-400/35 bg-[#F8F7F2] p-1.5 flex items-center justify-center shrink-0">
              <img
                src={logoMark}
                alt="Triple F Permaculture"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <p className="text-[11px] font-mono uppercase tracking-[0.2em] text-lime-400">
                THE ROOM
              </p>
              <h1 className="font-display text-2xl font-semibold text-white">
                Operator Control Cockpit
              </h1>
            </div>
          </div>

          {loadingStatus ? (
            <div className="py-8 text-center text-xs font-mono text-slate-400">
              Verifying operator authentication gate…
            </div>
          ) : !initialized ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div className="rounded-xl border border-cyan-500/25 bg-[#070A0D] p-3.5 text-xs text-slate-300 space-y-1">
                <p className="font-semibold text-cyan-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Owner-Verified First-Time Operator Setup</span>
                </p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Verify the Owner Master Code once to initialize THE ROOM operator credentials.
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Owner Master Code
                </label>
                <input
                  type="password"
                  value={ownerMasterCode}
                  onChange={(e) => setOwnerMasterCode(e.target.value)}
                  placeholder="Enter Owner Master Code"
                  autoComplete="off"
                  required
                  className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Operator Name
                </label>
                <input
                  type="text"
                  value={operatorName}
                  onChange={(e) => setOperatorName(e.target.value)}
                  required
                  className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Operator Email
                </label>
                <input
                  type="email"
                  value={operatorEmail}
                  onChange={(e) => setOperatorEmail(e.target.value)}
                  placeholder="operator@triplefpermaculture.mw"
                  required
                  className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Operator Passcode (min 8 characters)
                </label>
                <input
                  type="password"
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Choose a dedicated operator passcode"
                  autoComplete="new-password"
                  minLength={8}
                  required
                  className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 min-h-[44px]"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-400/40 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-lime-400 text-[#070A0D] text-sm font-semibold py-2.5 hover:bg-lime-300 disabled:opacity-60 transition-colors min-h-[46px]"
              >
                <KeyRound className="w-4 h-4" />
                <span>{submitting ? 'Initializing Chamber…' : 'Initialize & Enter THE ROOM'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-[#070A0D] p-3.5 text-xs text-slate-300 flex items-start gap-2.5">
                <Terminal className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
                <span>
                  Strictly isolated technical workspace. Staff and shop credentials cannot access THE ROOM.
                </span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Operator Email
                </label>
                <input
                  type="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder={operatorEmailHint || 'operator@triplefpermaculture.mw'}
                  autoComplete="username"
                  className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 min-h-[44px]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Operator Passcode
                </label>
                <input
                  type="password"
                  value={loginPasscode}
                  onChange={(e) => setLoginPasscode(e.target.value)}
                  placeholder="Enter operator passcode"
                  autoComplete="current-password"
                  required
                  className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 min-h-[44px]"
                />
              </div>

              {error && (
                <div className="rounded-lg border border-red-400/40 bg-red-950/60 px-3.5 py-2.5 text-xs text-red-200">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-lime-400 text-[#070A0D] text-sm font-semibold py-2.5 hover:bg-lime-300 disabled:opacity-60 transition-colors min-h-[46px]"
              >
                <Lock className="w-4 h-4" />
                <span>{submitting ? 'Verifying…' : 'Enter THE ROOM'}</span>
              </button>
            </form>
          )}
        </div>
      </div>

      <p className="text-center text-[11px] font-mono text-slate-500 pt-4">
        Triple F Permaculture Ltd · Isolated Operator Chamber
      </p>
    </div>
  );
}
