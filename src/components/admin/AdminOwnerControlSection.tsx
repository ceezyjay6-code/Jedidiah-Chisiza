import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Activity,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MonitorCheck,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import { api, setAuthToken } from '../../lib/api';
import type {
  AdminRole,
  OwnerSecuritySettings,
  PublicAdminUser,
  PublicOwnerSecurityPayload,
} from '../../types';

interface AdminOwnerControlSectionProps {
  adminUsers: PublicAdminUser[];
  onRefresh: () => Promise<void>;
}

type OwnerSubTab = 'access_policies' | 'team_roles' | 'sessions_audit';

export function AdminOwnerControlSection({
  adminUsers,
  onRefresh,
}: AdminOwnerControlSectionProps) {
  const [subTab, setSubTab] = useState<OwnerSubTab>('access_policies');
  const [securityData, setSecurityData] = useState<PublicOwnerSecurityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Owner master code rotation state
  const [currentCode, setCurrentCode] = useState('');
  const [newCode, setNewCode] = useState('');
  const [confirmCode, setConfirmCode] = useState('');
  const [showCodeInputs, setShowCodeInputs] = useState(false);
  const [rotatingCode, setRotatingCode] = useState(false);

  // Owner governance configuration state
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerSettings, setOwnerSettings] = useState<OwnerSecuritySettings>({
    sessionTimeoutHours: 12,
    requireConfirmOnInboxApply: true,
    allowDemoDatasetToggle: true,
  });
  const [savingSettings, setSavingSettings] = useState(false);

  // Create team account state
  const [userName, setUserName] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userRole, setUserRole] = useState<Exclude<AdminRole, 'owner'>>('staff');
  const [userPassword, setUserPassword] = useState('');
  const [creatingUser, setCreatingUser] = useState(false);

  // Inline password reset state
  const [resetTargetId, setResetTargetId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resettingPassword, setResettingPassword] = useState(false);

  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadSecurity = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getOwnerSecurity();
      setSecurityData(data);
      setOwnerName(data.ownerName);
      setOwnerEmail(data.ownerEmail);
      setOwnerSettings(data.ownerSettings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Owner Control Centre.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSecurity();
  }, [loadSecurity]);

  const handleRotateMasterCode = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (newCode.trim().length < 6) {
      setError('New master access code must be at least 6 characters.');
      return;
    }
    if (newCode.trim() !== confirmCode.trim()) {
      setError('New master code and confirmation do not match.');
      return;
    }
    setRotatingCode(true);
    try {
      const res = await api.changeOwnerMasterCode({
        currentCode: currentCode.trim(),
        newCode: newCode.trim(),
        confirmCode: confirmCode.trim(),
      });
      setAuthToken(res.token);
      setCurrentCode('');
      setNewCode('');
      setConfirmCode('');
      setNotice(
        `Owner master access code rotated cleanly (Version ${res.masterCodeVersion}). Prior owner sessions have been revoked.`
      );
      await loadSecurity();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change owner master access code.');
    } finally {
      setRotatingCode(false);
    }
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSavingSettings(true);
    try {
      const res = await api.updateOwnerSettings({
        ownerName: ownerName.trim(),
        ownerEmail: ownerEmail.trim(),
        ownerSettings,
      });
      setOwnerName(res.ownerName);
      setOwnerEmail(res.ownerEmail);
      setOwnerSettings(res.ownerSettings);
      setNotice('Owner governance configuration saved.');
      await loadSecurity();
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save owner settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateUser = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setCreatingUser(true);
    try {
      await api.createAdminUser({
        name: userName.trim(),
        email: userEmail.trim(),
        role: userRole,
        password: userPassword,
      });
      setUserName('');
      setUserEmail('');
      setUserPassword('');
      setNotice('Team account created with scoped permissions.');
      await Promise.all([loadSecurity(), onRefresh()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create team account.');
    } finally {
      setCreatingUser(false);
    }
  };

  const handleResetUserPassword = async (targetUser: PublicAdminUser) => {
    if (resetPasswordValue.length < 8) {
      setError('Team password must be at least 8 characters.');
      return;
    }
    setError('');
    setNotice('');
    setResettingPassword(true);
    try {
      await api.resetAdminUserPassword(targetUser.id, resetPasswordValue);
      setResetTargetId(null);
      setResetPasswordValue('');
      setShowResetPassword(false);
      setNotice(
        `Personal password reset for ${targetUser.name}. Active browser sessions for this account were revoked.`
      );
      await Promise.all([loadSecurity(), onRefresh()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset team password.');
    } finally {
      setResettingPassword(false);
    }
  };

  const handleRevokeSession = async (sessionId: string) => {
    setError('');
    setNotice('');
    setRevokingId(sessionId);
    try {
      await api.revokeAdminSession(sessionId);
      setNotice('Portal session revoked immediately.');
      await loadSecurity();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke session.');
    } finally {
      setRevokingId(null);
    }
  };

  const activeSessionCount =
    securityData?.activeSessions.filter((s) => !s.revoked).length || 0;
  const activeTeamCount = adminUsers.filter((u) => u.active).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#045D2B] mb-1">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Owner-Only Governance</span>
          </div>
          <h2 className="font-display text-2xl font-semibold text-[#18291F]">
            Owner Control Centre
          </h2>
          <p className="text-xs text-[#4D6254]">
            Exclusive owner security controls: master code rotation, individual team credentials,
            role boundaries, and live session auditing.
          </p>
        </div>

        <button
          type="button"
          onClick={loadSecurity}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA] disabled:opacity-60 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Sync Security State</span>
        </button>
      </div>

      {/* Security Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-[#D8E1D3] bg-white p-4">
          <p className="text-[11px] font-medium text-[#4D6254]">Master Code Version</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#045D2B] mt-0.5">
            v{securityData?.masterCodeVersion ?? 1}
          </p>
          <p className="text-[11px] text-[#4D6254] mt-0.5 truncate">
            {securityData?.masterCodeUpdatedAt
              ? `Updated ${new Date(securityData.masterCodeUpdatedAt).toLocaleDateString()}`
              : 'Hashed server-side'}
          </p>
        </div>

        <div className="rounded-xl border border-[#D8E1D3] bg-white p-4">
          <p className="text-[11px] font-medium text-[#4D6254]">Active Team Accounts</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#18291F] mt-0.5">
            {activeTeamCount} / {adminUsers.length}
          </p>
          <p className="text-[11px] text-[#4D6254] mt-0.5">Individual staff credentials</p>
        </div>

        <div className="rounded-xl border border-[#D8E1D3] bg-white p-4">
          <p className="text-[11px] font-medium text-[#4D6254]">Active Portal Sessions</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#045D2B] mt-0.5">
            {activeSessionCount}
          </p>
          <p className="text-[11px] text-[#4D6254] mt-0.5">Tracked &amp; revocable</p>
        </div>

        <div className="rounded-xl border border-[#D8E1D3] bg-white p-4">
          <p className="text-[11px] font-medium text-[#4D6254]">Session Timeout</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#18291F] mt-0.5">
            {ownerSettings.sessionTimeoutHours}h
          </p>
          <p className="text-[11px] text-[#4D6254] mt-0.5">Signed server token TTL</p>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#D8E1D3] pb-2">
        {(
          [
            { key: 'access_policies', label: 'Master Code & Policies', icon: KeyRound },
            { key: 'team_roles', label: 'Team & Role Oversight', icon: Users },
            { key: 'sessions_audit', label: 'Sessions & Security History', icon: Activity },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setSubTab(tab.key)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors min-h-[38px] ${
                active
                  ? 'bg-[#045D2B] text-white shadow-sm'
                  : 'bg-white border border-[#D8E1D3] text-[#4D6254] hover:text-[#18291F] hover:bg-[#EEF2EA]/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800"
        >
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-[#0A8830]/30 bg-[#EEF2EA] px-4 py-3 flex items-center gap-2 text-xs font-semibold text-[#045D2B]">
          <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      )}

      {/* TAB 1: Master Code & Policies */}
      {subTab === 'access_policies' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <form
            onSubmit={handleRotateMasterCode}
            className="rounded-2xl border border-[#D8E1D3] bg-white p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#045D2B]" aria-hidden="true" />
                  <h3 className="font-display text-base font-semibold text-[#18291F]">
                    Rotate Owner Master Access Code
                  </h3>
                </div>
                <p className="text-xs text-[#4D6254] mt-1">
                  Only the authenticated owner can rotate this code. Current code verification is
                  mandatory and previous owner sessions are automatically closed.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCodeInputs((prev) => !prev)}
                className="p-2 rounded-lg border border-[#D8E1D3] text-[#4D6254] hover:text-[#045D2B]"
                aria-label={showCodeInputs ? 'Hide code fields' : 'Show code fields'}
              >
                {showCodeInputs ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-[#18291F] mb-1">
                  Current Owner Master Code
                </label>
                <input
                  type={showCodeInputs ? 'text' : 'password'}
                  required
                  value={currentCode}
                  onChange={(e) => setCurrentCode(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] focus:outline-none focus:border-[#045D2B] focus:bg-white"
                  placeholder="Verify current master code"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#18291F] mb-1">
                  New Owner Master Code (min. 6 characters)
                </label>
                <input
                  type={showCodeInputs ? 'text' : 'password'}
                  required
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] focus:outline-none focus:border-[#045D2B] focus:bg-white"
                  placeholder="Enter new master code"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#18291F] mb-1">
                  Confirm New Master Code
                </label>
                <input
                  type={showCodeInputs ? 'text' : 'password'}
                  required
                  value={confirmCode}
                  onChange={(e) => setConfirmCode(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] focus:outline-none focus:border-[#045D2B] focus:bg-white"
                  placeholder="Re-enter new master code"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={rotatingCode}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#045D2B] text-white text-xs font-semibold hover:bg-[#0A8830] disabled:opacity-60 min-h-[42px]"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{rotatingCode ? 'Updating Master Code...' : 'Update Master Access Code'}</span>
            </button>
          </form>

          <form
            onSubmit={handleSaveSettings}
            className="rounded-2xl border border-[#D8E1D3] bg-white p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#045D2B]" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold text-[#18291F]">
                Owner Governance Configuration
              </h3>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#18291F] mb-1">
                    Owner Display Name
                  </label>
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18291F] mb-1">
                    Owner Identity Email
                  </label>
                  <input
                    type="email"
                    required
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#18291F] mb-1">
                  Portal Session Lifetime (1–72 hours)
                </label>
                <input
                  type="number"
                  min={1}
                  max={72}
                  value={ownerSettings.sessionTimeoutHours}
                  onChange={(e) =>
                    setOwnerSettings({
                      ...ownerSettings,
                      sessionTimeoutHours: Math.min(72, Math.max(1, Number(e.target.value) || 12)),
                    })
                  }
                  className="w-32 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-mono tabular-nums"
                />
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={ownerSettings.requireConfirmOnInboxApply}
                  onChange={(e) =>
                    setOwnerSettings({
                      ...ownerSettings,
                      requireConfirmOnInboxApply: e.target.checked,
                    })
                  }
                  className="mt-0.5 accent-[#045D2B]"
                />
                <span>
                  <strong className="block text-[#18291F]">
                    Require explicit confirmation before applying Farm Inbox documents
                  </strong>
                  <span className="text-[#4D6254]">
                    Keeps staged price and stock imports in review until approved.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 p-3 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] cursor-pointer">
                <input
                  type="checkbox"
                  checked={ownerSettings.allowDemoDatasetToggle}
                  onChange={(e) =>
                    setOwnerSettings({
                      ...ownerSettings,
                      allowDemoDatasetToggle: e.target.checked,
                    })
                  }
                  className="mt-0.5 accent-[#045D2B]"
                />
                <span>
                  <strong className="block text-[#18291F]">
                    Allow Sample Demo Dataset toggle in Command Header
                  </strong>
                  <span className="text-[#4D6254]">
                    Enable or hide the isolated demonstration dataset switcher for executive views.
                  </span>
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0A8830] text-white text-xs font-semibold hover:bg-[#045D2B] disabled:opacity-60 min-h-[42px]"
            >
              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{savingSettings ? 'Saving Policies...' : 'Save Owner Settings'}</span>
            </button>
          </form>
        </div>
      )}

      {/* TAB 2: Team Accounts & Role Oversight */}
      {subTab === 'team_roles' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-[#045D2B]" aria-hidden="true" />
                <h3 className="font-display text-base font-semibold text-[#18291F]">
                  Individual Team Credentials ({adminUsers.length})
                </h3>
              </div>
              <p className="text-xs text-[#4D6254]">
                Every staff member signs in via Team Sign In with an individual password isolated
                from the Owner Master Access Code.
              </p>

              <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-xl text-xs">
                {adminUsers.map((u) => (
                  <div key={u.id} className="p-3.5 space-y-2.5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-semibold text-[#18291F]">{u.name}</p>
                          <span className="px-2 py-0.5 rounded bg-[#EEF2EA] text-[#045D2B] font-mono uppercase text-[10px] font-semibold">
                            {u.role}
                          </span>
                        </div>
                        <p className="text-[#4D6254] truncate">{u.email}</p>
                        <p className="text-[11px] text-[#4D6254] mt-0.5">
                          {u.lastLoginAt
                            ? `Last sign-in: ${new Date(u.lastLoginAt).toLocaleString()}`
                            : 'No sign-in recorded yet'}
                        </p>
                      </div>

                      {u.role !== 'owner' && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <select
                            aria-label={`Change role for ${u.name}`}
                            value={u.role}
                            onChange={async (e) => {
                              try {
                                await api.updateAdminUser(u.id, {
                                  role: e.target.value as Exclude<AdminRole, 'owner'>,
                                });
                                setNotice(`Updated role for ${u.name}.`);
                                await Promise.all([loadSecurity(), onRefresh()]);
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to update team role.'
                                );
                              }
                            }}
                            className="px-2 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-[11px] font-medium"
                          >
                            <option value="manager">manager</option>
                            <option value="operations_staff">operations_staff</option>
                            <option value="catalogue_staff">catalogue_staff</option>
                            <option value="grower">grower</option>
                            <option value="driver">driver</option>
                            <option value="staff">staff</option>
                          </select>

                          <button
                            type="button"
                            onClick={() => {
                              setResetTargetId(resetTargetId === u.id ? null : u.id);
                              setResetPasswordValue('');
                              setShowResetPassword(false);
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-[#D8E1D3] bg-white text-[#18291F] hover:bg-[#EEF2EA] font-semibold"
                          >
                            Reset Password
                          </button>

                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await api.updateAdminUser(u.id, { active: !u.active });
                                setNotice(
                                  `${u.name} marked ${!u.active ? 'active' : 'suspended'}.`
                                );
                                await Promise.all([loadSecurity(), onRefresh()]);
                              } catch (err) {
                                setError(
                                  err instanceof Error
                                    ? err.message
                                    : 'Unable to update user status.'
                                );
                              }
                            }}
                            className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                              u.active
                                ? 'bg-[#EEF2EA] text-[#045D2B]'
                                : 'bg-red-50 text-red-700 border border-red-200'
                            }`}
                          >
                            {u.active ? 'Active' : 'Suspended'}
                          </button>
                        </div>
                      )}
                    </div>

                    {resetTargetId === u.id && (
                      <div className="rounded-lg bg-[#F8F7F2] border border-[#D8E1D3] p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                        <div className="relative flex-1">
                          <input
                            type={showResetPassword ? 'text' : 'password'}
                            value={resetPasswordValue}
                            onChange={(e) => setResetPasswordValue(e.target.value)}
                            placeholder="New personal password (min. 8 characters)"
                            className="w-full pl-3 pr-9 py-2 rounded-lg border border-[#D8E1D3] bg-white text-xs"
                          />
                          <button
                            type="button"
                            onClick={() => setShowResetPassword((p) => !p)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-[#4D6254]"
                            aria-label="Toggle reset password visibility"
                          >
                            {showResetPassword ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                          </button>
                        </div>
                        <button
                          type="button"
                          disabled={resettingPassword || resetPasswordValue.length < 8}
                          onClick={() => handleResetUserPassword(u)}
                          className="px-3 py-2 rounded-lg bg-[#045D2B] text-white font-semibold hover:bg-[#0A8830] disabled:opacity-60 shrink-0"
                        >
                          {resettingPassword ? 'Saving...' : 'Confirm Reset'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <form
              onSubmit={handleCreateUser}
              className="lg:col-span-5 rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 self-start"
            >
              <h3 className="font-display text-base font-semibold text-[#18291F]">
                Add Team Member Account
              </h3>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-[#18291F] mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                    placeholder="e.g. Chikumbutso Banda"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18291F] mb-1">Work Email</label>
                  <input
                    type="email"
                    required
                    value={userEmail}
                    onChange={(e) => setUserEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                    placeholder="member@triplefpermaculture.mw"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#18291F] mb-1">Assigned Role</label>
                  <select
                    value={userRole}
                    onChange={(e) => setUserRole(e.target.value as Exclude<AdminRole, 'owner'>)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  >
                    <option value="manager">Manager (Full Operations &amp; Insights)</option>
                    <option value="operations_staff">Operations Staff (Orders &amp; Dispatch)</option>
                    <option value="catalogue_staff">Catalogue Staff (Products, Inbox &amp; Stock)</option>
                    <option value="grower">Grower Partner (Harvest Supply)</option>
                    <option value="driver">Delivery Driver (Route Stop Sheet)</option>
                    <option value="staff">Frontline Staff (Orders &amp; Enquiries)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#18291F] mb-1">
                    Personal Password (min. 8 characters)
                  </label>
                  <input
                    type="password"
                    required
                    value={userPassword}
                    onChange={(e) => setUserPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                    placeholder="Distinct from owner master code"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={
                  creatingUser || !userName.trim() || !userEmail.trim() || userPassword.length < 8
                }
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0A8830] text-white text-xs font-semibold hover:bg-[#045D2B] disabled:opacity-60 min-h-[42px]"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{creatingUser ? 'Provisioning...' : 'Create Team Account'}</span>
              </button>
            </form>
          </div>

          {/* 7-Role Oversight Matrix */}
          {securityData && (
            <div className="rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#D8E1D3] bg-[#EEF2EA]/75">
                <h3 className="font-display text-base font-semibold text-[#18291F]">
                  Role &amp; Permission Oversight Matrix
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#F8F7F2] text-[#4D6254] border-b border-[#D8E1D3]">
                    <tr>
                      <th className="py-2.5 px-4 font-semibold">Role</th>
                      <th className="py-2.5 px-4 font-semibold">Workspaces</th>
                      <th className="py-2.5 px-4 font-semibold">Permitted Operations</th>
                      <th className="py-2.5 px-4 font-semibold">Server Boundaries</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8E1D3]">
                    {securityData.rolePermissionsMatrix.map((row) => (
                      <tr key={row.role} className="align-top">
                        <td className="py-3 px-4 font-semibold text-[#18291F] whitespace-nowrap">
                          {row.label}
                        </td>
                        <td className="py-3 px-4 text-[#045D2B] font-medium">
                          {row.workspaces.join(', ')}
                        </td>
                        <td className="py-3 px-4 text-[#18291F]">
                          {row.capabilities.join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-[#4D6254]">
                          {row.restricted.length > 0
                            ? row.restricted.join(' · ')
                            : 'Full owner authority'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: Session Monitoring & Security Audit */}
      {subTab === 'sessions_audit' && securityData && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D8E1D3] bg-[#EEF2EA]/75 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MonitorCheck className="w-4 h-4 text-[#045D2B]" aria-hidden="true" />
                <h3 className="font-display text-base font-semibold text-[#18291F]">
                  Portal Sessions &amp; Access Monitoring ({securityData.activeSessions.length})
                </h3>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#F8F7F2] text-[#4D6254] border-b border-[#D8E1D3]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Account</th>
                    <th className="py-2.5 px-4 font-semibold">Network &amp; Client</th>
                    <th className="py-2.5 px-4 font-semibold">Last Activity</th>
                    <th className="py-2.5 px-4 font-semibold">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E1D3]">
                  {securityData.activeSessions.map((sess) => (
                    <tr key={sess.sessionId}>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <p className="font-semibold text-[#18291F]">
                          {sess.userName}{' '}
                          {sess.isCurrent && (
                            <span className="ml-1 text-[10px] font-mono text-[#045D2B] uppercase">
                              (This session)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-[#4D6254]">
                          {sess.userEmail} · <span className="uppercase">{sess.role}</span>
                        </p>
                      </td>
                      <td className="py-2.5 px-4">
                        <p className="font-mono text-[11px] text-[#18291F]">{sess.ipMasked}</p>
                        <p className="text-[11px] text-[#4D6254] truncate max-w-[260px]">
                          {sess.userAgent}
                        </p>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#4D6254] whitespace-nowrap">
                        {new Date(sess.lastSeenAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        {sess.revoked ? (
                          <span className="inline-flex items-center gap-1 text-red-700 font-semibold">
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            Revoked
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#045D2B] font-semibold">
                            <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                            Active
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        {!sess.revoked && !sess.isCurrent && (
                          <button
                            type="button"
                            disabled={revokingId === sess.sessionId}
                            onClick={() => handleRevokeSession(sess.sessionId)}
                            className="px-2.5 py-1 rounded-lg border border-red-200 bg-red-50 text-red-800 hover:bg-red-100 font-semibold disabled:opacity-60"
                          >
                            {revokingId === sess.sessionId ? 'Revoking...' : 'Revoke'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D8E1D3] bg-[#EEF2EA]/75">
              <h3 className="font-display text-base font-semibold text-[#18291F]">
                Security Activity History ({securityData.securityAuditLogs.length})
              </h3>
            </div>
            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#F8F7F2] text-[#4D6254] border-b border-[#D8E1D3]">
                  <tr>
                    <th className="py-2 px-4 font-semibold">Timestamp</th>
                    <th className="py-2 px-4 font-semibold">Actor</th>
                    <th className="py-2 px-4 font-semibold">Event</th>
                    <th className="py-2 px-4 font-semibold">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E1D3]">
                  {securityData.securityAuditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2 px-4 font-mono text-[11px] text-[#4D6254] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2 px-4 whitespace-nowrap">
                        <span className="font-medium text-[#18291F]">{log.actorName}</span>{' '}
                        <span className="text-[10px] uppercase text-[#4D6254]">
                          ({log.actorRole})
                        </span>
                      </td>
                      <td className="py-2 px-4 font-mono text-[11px] text-[#045D2B] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2 px-4 text-[#18291F]">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
