import { useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  KeyRound,
  Leaf,
  Lock,
  ShieldCheck,
  Users,
} from 'lucide-react';
import logoMark from '../../assets/brand/logo-triple-f-bildmarke.png';
import { api, setAuthToken } from '../../lib/api';
import type { PublicAdminUser } from '../../types';

interface AdminLoginProps {
  onSuccess: (user: PublicAdminUser) => void;
  onBackToStore: () => void;
}

type AccessMode = 'team' | 'owner';

export function AdminLogin({ onSuccess, onBackToStore }: AdminLoginProps) {
  const [mode, setMode] = useState<AccessMode>('team');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const switchMode = (next: AccessMode) => {
    setMode(next);
    setPassword('');
    setShowSecret(false);
    setError('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'team' && !email.trim()) {
      setError('Please enter your Triple F team email address.');
      return;
    }
    if (!password) {
      setError(
        mode === 'owner'
          ? 'Please enter the owner master access code.'
          : 'Please enter your personal password.'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await api.login({
        email: mode === 'team' ? email.trim() : '',
        password,
        mode,
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F7F2] text-[#18291F] relative overflow-hidden flex flex-col">
      {/* Subtle botanical background contour */}
      <svg
        aria-hidden="true"
        className="pointer-events-none fixed -right-24 -bottom-24 w-[460px] h-[460px] text-[#045D2B]/[0.04]"
        viewBox="0 0 240 240"
        fill="none"
      >
        <path
          d="M210 30C130 42 74 96 42 198M210 30C188 112 132 168 42 198M124 88C110 118 92 146 66 172M164 62C146 98 118 134 86 160"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>

      {/* Top return bar */}
      <div className="relative z-10 w-full max-w-5xl mx-auto px-4 sm:px-6 pt-6 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBackToStore}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-[#D8E1D3] bg-white/90 text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA] transition-colors min-h-[40px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Return to Storefront</span>
        </button>
        <span className="text-[11px] font-medium text-[#4D6254] hidden sm:inline">
          Triple F Permaculture Ltd. · Airwing, Lilongwe
        </span>
      </div>

      {/* Centered entrance card */}
      <div className="relative z-10 flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        <div className="w-full max-w-4xl rounded-2xl border border-[#D8E1D3] bg-white shadow-[0_18px_48px_rgba(24,41,31,0.08)] overflow-hidden grid grid-cols-1 md:grid-cols-12">
          {/* Left botanical architectural panel */}
          <div className="md:col-span-5 relative bg-[#045D2B] text-white p-7 sm:p-8 flex flex-col justify-between min-h-[220px] md:min-h-[480px]">
            <img
              src="/assets/aistudio/1795672350739_45152f4c.jpg"
              alt="Fresh Triple F farm produce harvest in Lilongwe"
              className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-br from-[#045D2B]/95 via-[#045D2B]/88 to-[#18291F]/95"
            />

            <div className="relative z-10 space-y-5">
              <div className="inline-flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-white/95 p-1.5 shadow-sm flex items-center justify-center shrink-0">
                  <img
                    src={logoMark}
                    alt="Triple F Permaculture"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <p className="font-display text-base font-semibold tracking-tight text-white">
                    Triple F Market
                  </p>
                  <p className="text-[11px] text-[#D8E1D3]">
                    Management &amp; Team Access
                  </p>
                </div>
              </div>

              <div className="space-y-2.5 pt-2">
                <h1 className="font-display text-2xl sm:text-[28px] font-semibold leading-[1.18] tracking-tight text-white">
                  Stewardship of harvest, orders &amp; farm intelligence.
                </h1>
                <p className="text-xs sm:text-[13px] text-[#EEF2EA]/90 leading-relaxed">
                  One unified platform connecting our Lilongwe farm storefront with daily
                  fulfilment, nursery stock, delivery corridors, and owner governance.
                </p>
              </div>
            </div>

            <div className="relative z-10 pt-6 mt-6 border-t border-white/15 flex items-center gap-2 text-[11px] text-[#EEF2EA]/90">
              <Leaf className="w-3.5 h-3.5 text-[#88BE10] shrink-0" aria-hidden="true" />
              <span>Role-scoped access · Protected server-side sessions</span>
            </div>
          </div>

          {/* Right compact sign-in form */}
          <div className="md:col-span-7 p-6 sm:p-9 flex flex-col justify-center space-y-6">
            <div className="space-y-1">
              <h2 className="font-display text-xl font-semibold text-[#18291F]">
                {mode === 'owner' ? 'Owner Master Access' : 'Management & Team Sign In'}
              </h2>
              <p className="text-xs text-[#4D6254]">
                {mode === 'owner'
                  ? 'Authenticate with the private owner master code for full security and operational control.'
                  : 'Sign in with your individual Triple F work email and personal password.'}
              </p>
            </div>

            {/* Access Mode Switcher */}
            <div
              role="tablist"
              aria-label="Select access type"
              className="grid grid-cols-2 p-1 rounded-xl bg-[#EEF2EA] border border-[#D8E1D3]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'team'}
                onClick={() => switchMode('team')}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all min-h-[40px] ${
                  mode === 'team'
                    ? 'bg-white text-[#045D2B] shadow-sm'
                    : 'text-[#4D6254] hover:text-[#18291F]'
                }`}
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Team Sign In</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'owner'}
                onClick={() => switchMode('owner')}
                className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold transition-all min-h-[40px] ${
                  mode === 'owner'
                    ? 'bg-white text-[#045D2B] shadow-sm'
                    : 'text-[#4D6254] hover:text-[#18291F]'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Owner Access</span>
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'team' ? (
                <div>
                  <label
                    htmlFor="admin-login-email"
                    className="block text-xs font-semibold text-[#18291F] mb-1.5"
                  >
                    Work Email
                  </label>
                  <input
                    id="admin-login-email"
                    type="email"
                    autoComplete="username"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] text-sm text-[#18291F] placeholder:text-[#4D6254]/60 focus:outline-none focus:border-[#045D2B] focus:bg-white transition-colors min-h-[44px]"
                    placeholder="name@triplefpermaculture.mw"
                  />
                </div>
              ) : (
                <div className="rounded-xl border border-[#D8E1D3] bg-[#EEF2EA]/70 px-3.5 py-3 flex items-start gap-2.5 text-xs text-[#18291F]">
                  <Lock className="w-4 h-4 text-[#045D2B] shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-[#4D6254] leading-relaxed">
                    Reserved exclusively for the business owner. Managers, growers, and drivers
                    should use <strong className="text-[#18291F]">Team Sign In</strong> with their
                    individual credentials.
                  </p>
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-login-secret"
                  className="block text-xs font-semibold text-[#18291F] mb-1.5"
                >
                  {mode === 'owner' ? 'Owner Master Access Code' : 'Personal Password'}
                </label>
                <div className="relative">
                  <input
                    id="admin-login-secret"
                    type={showSecret ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-3.5 pr-11 py-2.5 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] text-sm text-[#18291F] placeholder:text-[#4D6254]/60 focus:outline-none focus:border-[#045D2B] focus:bg-white transition-colors min-h-[44px]"
                    placeholder={
                      mode === 'owner' ? 'Enter owner master access code' : 'Enter your password'
                    }
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((prev) => !prev)}
                    aria-label={showSecret ? 'Hide code' : 'Show code'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-lg text-[#4D6254] hover:text-[#045D2B] hover:bg-[#EEF2EA] transition-colors"
                  >
                    {showSecret ? (
                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error && (
                <div
                  role="alert"
                  className="text-xs text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 font-medium"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#0A8830] text-white text-sm font-semibold hover:bg-[#045D2B] disabled:opacity-60 transition-colors min-h-[46px] shadow-sm"
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" />
                <span>
                  {submitting
                    ? 'Verifying Credentials...'
                    : mode === 'owner'
                      ? 'Enter Owner Command Centre'
                      : 'Sign In to Portal'}
                </span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
