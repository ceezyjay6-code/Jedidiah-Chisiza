import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  BarChart3,
  Bot,
  Briefcase,
  CheckCheck,
  Cpu,
  FlaskConical,
  KeyRound,
  LogOut,
  RefreshCw,
  Rocket,
  ShieldAlert,
  Sliders,
} from 'lucide-react';
import logoMark from '../../assets/brand/logo-triple-f-bildmarke.png';
import { api, getOperatorToken, setOperatorToken } from '../../lib/api';
import type { OperatorOverviewPayload, PublicAdminUser } from '../../types';
import { TheRoomAuth } from './TheRoomAuth';
import { TheRoomCopilot } from './TheRoomCopilot';
import { TheRoomLabs, type RoomLabSection } from './TheRoomLabs';
import { TheRoomOps, type RoomOpsSection } from './TheRoomOps';

type RoomWorkspace = RoomOpsSection | RoomLabSection;

interface TheRoomPortalProps {
  onBackToStore: () => void;
  onReplayIntro: () => void;
  onStorefrontChanged?: () => void;
}

const WORKSPACES: {
  id: RoomWorkspace;
  label: string;
  sublabel: string;
  icon: typeof Cpu;
  danger?: boolean;
}[] = [
  { id: 'command', label: 'Command Centre', sublabel: 'Core health & 11-point check', icon: Cpu },
  { id: 'platform', label: 'Platform & Shop Control', sublabel: 'Flags, backups, catalogue, orders', icon: Sliders },
  { id: 'release', label: 'Scheduler & Releases', sublabel: 'Jobs, gates, host readiness', icon: Rocket },
  { id: 'workbench', label: 'Contract & Service', sublabel: 'Billing, suspension, reports', icon: Briefcase },
  { id: 'intelligence', label: 'Growth & Algorithms', sublabel: 'Modules, experiments, backtests', icon: FlaskConical },
  { id: 'telemetry', label: 'Business Telemetry', sublabel: 'Sales funnel & demand gaps', icon: BarChart3 },
  { id: 'access', label: 'Access & Audit', sublabel: 'Passcode, sessions, logs', icon: KeyRound },
  { id: 'emergency', label: 'Emergency Chamber', sublabel: 'Passcode-gated kill switches', icon: ShieldAlert, danger: true },
];

export function TheRoomPortal({
  onBackToStore,
  onReplayIntro,
  onStorefrontChanged,
}: TheRoomPortalProps) {
  const [user, setUser] = useState<PublicAdminUser | null>(null);
  const [activeTab, setActiveTab] = useState<RoomWorkspace>('command');
  const [data, setData] = useState<OperatorOverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [copilotOpen, setCopilotOpen] = useState(true);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const payload = await api.getOperatorOverview();
      setData(payload);
      setSyncError(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load THE ROOM telemetry.';
      setError(msg);
      setSyncError(true);
      if (msg.toLowerCase().includes('auth') || msg.toLowerCase().includes('token')) {
        setOperatorToken(null);
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user || getOperatorToken()) {
      loadOverview();
    }
  }, [user, loadOverview]);

  const handleRefreshAndSync = async () => {
    await loadOverview();
    onStorefrontChanged?.();
  };

  const handleAckVisit = async () => {
    try {
      await api.operatorAckVisit();
      await loadOverview();
      setNotice('Operator check-in timestamp updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update check-in timestamp.');
    }
  };

  const handleExitRoom = () => {
    setOperatorToken(null);
    setUser(null);
    setData(null);
    onBackToStore();
  };

  if (!user && !getOperatorToken()) {
    return (
      <TheRoomAuth
        onAuthenticated={(u) => {
          setUser(u);
          loadOverview();
        }}
        onBackToStore={onBackToStore}
      />
    );
  }

  const isOpsTab =
    activeTab === 'command' ||
    activeTab === 'access' ||
    activeTab === 'platform' ||
    activeTab === 'emergency';

  const openCriticalCount = data
    ? data.alerts.filter((a) => !a.resolvedAt && a.severity === 'critical').length
    : 0;
  const suspended = data?.serviceContract?.serviceStatus === 'suspended';
  const maintOn = Boolean(data?.health.maintenanceConfig.enabled);
  const readOnlyOn = Boolean(data?.health.featureFlags.readOnlyMode);

  const statusBadge = !data || syncError
    ? { label: 'TELEMETRY STALE', cls: 'border-slate-500/40 bg-slate-900 text-slate-300' }
    : !data.health.storeValid || openCriticalCount > 0
      ? { label: 'CRITICAL ATTENTION', cls: 'border-red-500/45 bg-red-950/60 text-red-200' }
      : suspended
        ? { label: 'SERVICE SUSPENDED', cls: 'border-red-500/45 bg-red-950/60 text-red-200' }
        : maintOn || readOnlyOn
          ? { label: maintOn ? 'MAINTENANCE ON' : 'READ-ONLY ON', cls: 'border-amber-400/45 bg-amber-950/60 text-amber-200' }
          : { label: 'SYSTEMS NOMINAL', cls: 'border-lime-400/40 bg-lime-950/50 text-lime-300' };

  return (
    <div className="min-h-screen bg-[#070A0D] text-slate-100 flex flex-col">
      {/* Top Cockpit Telemetry Header */}
      <header className="border-b border-white/10 bg-[#0C1116]/95 backdrop-blur sticky top-0 z-30">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-lg border border-cyan-500/35 bg-[#F8F7F2] p-1 flex items-center justify-center shrink-0">
              <img
                src={logoMark}
                alt="Triple F Permaculture"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-lime-400 truncate">
                  THE ROOM · Operator Cockpit
                </p>
                <span className={`hidden md:inline-flex px-2 py-0.5 rounded border text-[10px] font-mono ${statusBadge.cls}`}>
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-xs sm:text-sm font-semibold text-white truncate">
                {user?.name || data?.security.operatorName || 'Platform Operator'}
                {data?.generatedAt && (
                  <span className="hidden sm:inline font-mono text-[11px] font-normal text-slate-400 ml-2">
                    SYNC {new Date(data.generatedAt).toLocaleTimeString()}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setCopilotOpen((prev) => !prev)}
              aria-pressed={copilotOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium min-h-[38px] transition-colors ${
                copilotOpen
                  ? 'border-cyan-400/50 bg-cyan-950/60 text-cyan-200'
                  : 'border-white/15 text-slate-300 hover:bg-white/10'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Copilot</span>
            </button>
            {data && (
              <button
                type="button"
                onClick={handleAckVisit}
                title="Stamp check-in timestamp"
                className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-300 hover:bg-white/10 min-h-[38px]"
              >
                <CheckCheck className="w-3.5 h-3.5 text-lime-400" />
                <span>Mark Checked</span>
              </button>
            )}
            <button
              type="button"
              onClick={loadOverview}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-200 hover:bg-white/10 min-h-[38px]"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-cyan-300' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-200 hover:bg-white/10 min-h-[38px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Shop</span>
            </button>
            <button
              type="button"
              onClick={handleExitRoom}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-red-950/60 border border-red-500/35 text-red-200 text-xs hover:bg-red-900/70 min-h-[38px]"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden xs:inline">Exit</span>
            </button>
          </div>
        </div>

        {/* Mobile Horizontal Workspace Strip */}
        <nav
          aria-label="THE ROOM mobile navigation"
          className="lg:hidden border-t border-white/5 px-3 py-2 flex items-center gap-1.5 overflow-x-auto"
        >
          {WORKSPACES.map((ws) => {
            const Icon = ws.icon;
            const active = activeTab === ws.id;
            return (
              <button
                key={ws.id}
                type="button"
                onClick={() => setActiveTab(ws.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors min-h-[40px] shrink-0 ${
                  active
                    ? ws.danger
                      ? 'bg-red-600 text-white'
                      : 'bg-lime-400 text-[#070A0D] font-semibold'
                    : ws.danger
                      ? 'border border-red-500/30 text-red-200 hover:bg-red-950/50'
                      : 'border border-white/10 text-slate-300 hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{ws.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <div className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-6 py-5 flex flex-col lg:flex-row gap-5">
        {/* Desktop Left Command Rail */}
        <aside className="hidden lg:flex flex-col w-60 shrink-0 gap-1.5" aria-label="THE ROOM workspaces">
          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-2.5 space-y-1 sticky top-20">
            <p className="px-2.5 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-500">
              Control Modules
            </p>
            {WORKSPACES.map((ws) => {
              const Icon = ws.icon;
              const active = activeTab === ws.id;
              return (
                <button
                  key={ws.id}
                  type="button"
                  onClick={() => setActiveTab(ws.id)}
                  className={`w-full text-left px-3 py-2.5 rounded-lg flex items-start gap-2.5 transition-colors min-h-[44px] ${
                    active
                      ? ws.danger
                        ? 'bg-red-600/90 text-white'
                        : 'bg-lime-400/15 border border-lime-400/40 text-lime-200'
                      : ws.danger
                        ? 'text-red-300 hover:bg-red-950/40 border border-transparent'
                        : 'text-slate-300 hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      active ? (ws.danger ? 'text-white' : 'text-lime-400') : 'text-slate-400'
                    }`}
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{ws.label}</p>
                    <p
                      className={`text-[10px] truncate ${
                        active ? 'text-slate-200/80' : 'text-slate-500'
                      }`}
                    >
                      {ws.sublabel}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Main Operational Canvas */}
        <main className="flex-1 min-w-0 space-y-4">
          {notice && (
            <div className="rounded-xl border border-lime-400/35 bg-lime-950/35 px-4 py-3 text-xs text-lime-200 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-lime-400 shrink-0" />
                <span>{notice}</span>
              </span>
              <button type="button" onClick={() => setNotice('')} className="underline text-[11px]">
                Dismiss
              </button>
            </div>
          )}
          {error && (
            <div className="rounded-xl border border-red-500/45 bg-red-950/50 px-4 py-3 text-xs text-red-200">
              {error}
            </div>
          )}

          {!data ? (
            <div className="rounded-xl border border-white/10 bg-[#0C1116] py-16 text-center text-xs font-mono text-slate-400">
              Loading Triple F Cockpit Telemetry…
            </div>
          ) : isOpsTab ? (
            <TheRoomOps
              section={activeTab as RoomOpsSection}
              data={data}
              syncError={syncError}
              onRefresh={handleRefreshAndSync}
              onAckVisit={handleAckVisit}
              onNavigate={(ws) => setActiveTab(ws as RoomWorkspace)}
              onToggleCopilot={() => setCopilotOpen(true)}
              onNotice={setNotice}
              onError={setError}
              onReplayIntro={onReplayIntro}
            />
          ) : (
            <TheRoomLabs
              section={activeTab as RoomLabSection}
              data={data}
              onRefresh={handleRefreshAndSync}
              onNotice={setNotice}
              onError={setError}
            />
          )}
        </main>

        {/* Persistent Collapsible AI Copilot Panel */}
        {copilotOpen && data && (
          <div className="w-full lg:w-[340px] xl:w-[370px] shrink-0">
            <div className="lg:sticky lg:top-20">
              <TheRoomCopilot
                onClose={() => setCopilotOpen(false)}
                onActionExecuted={handleRefreshAndSync}
                onNotice={setNotice}
                onError={setError}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
