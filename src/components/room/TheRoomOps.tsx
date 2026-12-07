import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bot,
  CheckCheck,
  Database,
  ExternalLink,
  Flag,
  History,
  Image as ImageIcon,
  KeyRound,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import { getMissingTranslationsAudit } from '../../lib/i18n';
import type {
  AvailabilityStatus,
  OperatorOverviewPayload,
  PlatformFeatureFlags,
} from '../../types';

export type RoomOpsSection = 'command' | 'access' | 'platform' | 'emergency';

interface TheRoomOpsProps {
  section: RoomOpsSection;
  data: OperatorOverviewPayload;
  syncError?: boolean;
  onRefresh: () => Promise<void>;
  onAckVisit: () => Promise<void>;
  onNavigate: (section: string) => void;
  onToggleCopilot: () => void;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
  onReplayIntro: () => void;
}

const FEATURE_FLAG_ITEMS: {
  key: keyof Omit<PlatformFeatureFlags, 'updatedAt' | 'updatedBy' | 'version'>;
  label: string;
  desc: string;
}[] = [
  { key: 'smartRanking', label: 'Smart Catalogue Ranking', desc: 'CAT-01 intent & margin-aware product sorting' },
  { key: 'basketRecommendations', label: 'Basket Recommendations', desc: 'You May Also Like & co-occurrence pairings' },
  { key: 'growthEngine', label: 'Growth Engine (25 Modules)', desc: 'Master toggle for ACQ/CAT/CHK/URG/RET/GEO signals' },
  { key: 'experiments', label: 'Experiments Engine', desc: 'Deterministic holdout & variant assignment' },
  { key: 'farmBoxBuilder', label: 'Build Your Own Farm Box', desc: 'Interactive Lilongwe custom farm box builder section' },
  { key: 'productFollows', label: 'Notify Me When Available', desc: 'Restock alert signup on unavailable produce' },
  { key: 'openMeteoWeather', label: 'Open-Meteo Weather Feed', desc: 'Live Lilongwe forecast inside Operations Lab' },
  { key: 'geminiAnalyst', label: 'Gemini Analyst Hook', desc: 'Optional AI insight synthesis (if GEMINI_API_KEY configured)' },
  { key: 'inboxIngest', label: 'Farm Intelligence Inbox', desc: 'Document & price-list ingestion workbench' },
  { key: 'outreach', label: 'Consented WhatsApp Outreach', desc: 'Opted-in customer draft & dispatch centre' },
  { key: 'readOnlyMode', label: 'Storefront Read-Only Mode', desc: 'Blocks web checkout writes while keeping cart & browsing intact' },
];

export function TheRoomOps({
  section,
  data,
  syncError = false,
  onRefresh,
  onAckVisit,
  onNavigate,
  onToggleCopilot,
  onNotice,
  onError,
  onReplayIntro,
}: TheRoomOpsProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Access & audit state
  const [currentPasscode, setCurrentPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [auditFilter, setAuditFilter] = useState('');

  // Maintenance state
  const [maintEnabled, setMaintEnabled] = useState(data.health.maintenanceConfig.enabled);
  const [maintMode, setMaintMode] = useState<'scheduled' | 'emergency'>(data.health.maintenanceConfig.mode);
  const [maintMessage, setMaintMessage] = useState(data.health.maintenanceConfig.message);
  const [maintReturnAt, setMaintReturnAt] = useState(data.health.maintenanceConfig.expectedReturnAt);

  // Alert notification config state
  const [alertRecipients, setAlertRecipients] = useState(data.alertNotificationConfig.recipients.join(', '));
  const [alertCooldown, setAlertCooldown] = useState(String(data.alertNotificationConfig.cooldownMinutes));
  const [alertEmailEnabled, setAlertEmailEnabled] = useState(data.alertNotificationConfig.emailEnabled);

  // In-Room Catalogue quick filter state
  const [catQuery, setCatQuery] = useState('');
  const [catOnlyIssues, setCatOnlyIssues] = useState(false);

  // Restore confirmation state
  const [restoreTargetId, setRestoreTargetId] = useState<string | null>(null);
  const [restorePasscode, setRestorePasscode] = useState('');
  const [restoreConfirmWord, setRestoreConfirmWord] = useState('');
  const [restoreReason, setRestoreReason] = useState('');

  // Emergency gate state
  const [emergAction, setEmergAction] = useState<
    | 'enable_read_only'
    | 'disable_read_only'
    | 'enable_maintenance'
    | 'pause_growth_engine'
    | 'revoke_non_operator_sessions'
  >('enable_read_only');
  const [emergPasscode, setEmergPasscode] = useState('');
  const [emergPhrase, setEmergPhrase] = useState('');
  const [emergReason, setEmergReason] = useState('');

  // OG Live Inspector
  const [ogCheck, setOgCheck] = useState<{
    exists: boolean;
    imageUrl: string;
    width: number;
    height: number;
    sizeBytes: number;
    expectedDimensions: string;
    dimensionsValid: boolean;
    title: string;
    description: string;
    twitterCard: string;
  } | null>(null);

  useEffect(() => {
    setMaintEnabled(data.health.maintenanceConfig.enabled);
    setMaintMode(data.health.maintenanceConfig.mode);
    setMaintMessage(data.health.maintenanceConfig.message);
    setMaintReturnAt(data.health.maintenanceConfig.expectedReturnAt);
    setAlertRecipients(data.alertNotificationConfig.recipients.join(', '));
    setAlertCooldown(String(data.alertNotificationConfig.cooldownMinutes));
    setAlertEmailEnabled(data.alertNotificationConfig.emailEnabled);
  }, [data.health.maintenanceConfig, data.alertNotificationConfig]);

  useEffect(() => {
    if (section === 'platform') {
      api
        .getOgCheck()
        .then(setOgCheck)
        .catch(() => setOgCheck(null));
    }
  }, [section]);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusyKey(key);
    onError('');
    try {
      await fn();
      await onRefresh();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyKey(null);
    }
  };

  if (section === 'command') {
    const heartbeats = data.health.heartbeats;
    const validHeartbeats = heartbeats.filter((h) => h.ok).length;
    const uptimePct =
      heartbeats.length >= 1 ? Number(((validHeartbeats / heartbeats.length) * 100).toFixed(2)) : null;

    const openAlerts = data.alerts.filter((a) => !a.resolvedAt);
    const criticalAlerts = openAlerts.filter((a) => a.severity === 'critical');
    const validBackups = data.backups.records.filter((b) => b.integrityStatus === 'valid');
    const latestValidBackup = validBackups[0] || null;
    const deadLetterJobs = data.schedulerJobs.filter((j) => j.lastStatus === 'dead_letter');
    const catDiag = data.catalogueDiagnostics;
    const orderDiag = data.orderDiagnostics;
    const changes = data.changesSinceLastVisit;
    const topActions = data.topPriorityActions || [];
    const suspended = data.serviceContract?.serviceStatus === 'suspended';
    const maintOn = data.health.maintenanceConfig.enabled;
    const readOnlyOn = data.health.featureFlags.readOnlyMode;
    const shopOnline = data.health.storeValid && !suspended;
    const checkoutOperational = shopOnline && !maintOn && !readOnlyOn;

    const coreStatus: 'CRITICAL' | 'CAUTION' | 'UNKNOWN' | 'NOMINAL' =
      syncError || !data.generatedAt
        ? 'UNKNOWN'
        : !data.health.storeValid || criticalAlerts.length > 0 || deadLetterJobs.length > 0
          ? 'CRITICAL'
          : suspended || maintOn || readOnlyOn || openAlerts.length > 0 || (catDiag?.brokenImagesCount ?? 0) > 0
            ? 'CAUTION'
            : 'NOMINAL';

    const coreColors =
      coreStatus === 'CRITICAL'
        ? { stroke: '#EF4444', ring: 'border-red-500/40', badge: 'text-red-300 bg-red-950/60 border-red-500/40', label: 'CRITICAL' }
        : coreStatus === 'CAUTION'
          ? { stroke: '#F59E0B', ring: 'border-amber-400/35', badge: 'text-amber-200 bg-amber-950/50 border-amber-400/35', label: 'CAUTION' }
          : coreStatus === 'UNKNOWN'
            ? { stroke: '#94A3B8', ring: 'border-slate-500/35', badge: 'text-slate-300 bg-slate-900 border-slate-500/35', label: 'UNKNOWN / STALE' }
            : { stroke: '#A3E635', ring: 'border-cyan-500/30', badge: 'text-lime-300 bg-lime-950/50 border-lime-400/40', label: 'NOMINAL' };

    return (
      <div className="space-y-5">
        {/* Live System Core Visualization & Top 3 Actions */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
          <div className={`xl:col-span-5 rounded-xl border ${coreColors.ring} bg-[#0C1116] p-5 flex flex-col justify-between gap-4`}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-300">
                  LIVE SYSTEM CORE
                </p>
                <h1 className="font-display text-lg font-semibold text-white">
                  Platform Core Diagnostics
                </h1>
              </div>
              <span className={`px-2.5 py-1 rounded border text-[10px] font-mono font-semibold ${coreColors.badge}`}>
                {coreColors.label}
              </span>
            </div>

            <div className="flex items-center gap-5">
              {/* Precision Vector Reactor Core bound strictly to real system state */}
              <svg
                viewBox="0 0 140 140"
                className="w-28 h-28 sm:w-32 sm:h-32 shrink-0"
                role="img"
                aria-label={`Live system core status: ${coreColors.label}`}
              >
                <circle cx="70" cy="70" r="62" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="1.5" />
                <circle
                  cx="70"
                  cy="70"
                  r="52"
                  fill="none"
                  stroke="#22D3EE"
                  strokeOpacity={coreStatus === 'UNKNOWN' ? '0.25' : '0.45'}
                  strokeWidth="1.5"
                  strokeDasharray="6 6"
                />
                <circle
                  cx="70"
                  cy="70"
                  r="38"
                  fill="none"
                  stroke={coreColors.stroke}
                  strokeWidth="3"
                  strokeDasharray={`${Math.max(24, Math.min(238, Math.round((uptimePct ?? 50) * 2.38)))} 240`}
                  transform="rotate(-90 70 70)"
                />
                <circle cx="70" cy="70" r="24" fill="#070A0D" stroke={coreColors.stroke} strokeOpacity="0.6" strokeWidth="1.5" />
                <text x="70" y="67" textAnchor="middle" fill="#F8FAFC" fontSize="13" fontFamily="monospace" fontWeight="700">
                  {uptimePct !== null ? `${uptimePct}%` : 'WAIT'}
                </text>
                <text x="70" y="81" textAnchor="middle" fill="#94A3B8" fontSize="8" fontFamily="monospace">
                  {coreStatus}
                </text>
              </svg>

              <div className="grid grid-cols-2 gap-2.5 flex-1 text-xs font-mono">
                <div className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5">
                  <p className="text-[10px] text-slate-400">SHOP ACCESS</p>
                  <p className={`font-semibold mt-0.5 ${checkoutOperational ? 'text-lime-300' : 'text-amber-300'}`}>
                    {checkoutOperational ? 'ONLINE' : suspended ? 'SUSPENDED' : maintOn ? 'MAINT' : 'READ-ONLY'}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5">
                  <p className="text-[10px] text-slate-400">STORE JSON</p>
                  <p className={`font-semibold mt-0.5 ${data.health.storeValid ? 'text-cyan-300' : 'text-red-300'}`}>
                    {data.health.storeValid ? 'VALID' : 'ERROR'}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5">
                  <p className="text-[10px] text-slate-400">STORAGE</p>
                  <p className="font-semibold text-white mt-0.5 tabular-nums">
                    {(data.health.storage?.totalMb ?? 0).toFixed(2)} MB
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5">
                  <p className="text-[10px] text-slate-400">BACKUPS</p>
                  <p className="font-semibold text-white mt-0.5 tabular-nums">
                    {validBackups.length} valid
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={onRefresh}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-lime-400 text-[#070A0D] font-semibold text-xs hover:bg-lime-300 min-h-[36px]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh &amp; Diagnose</span>
              </button>
              <button
                type="button"
                disabled={busyKey === 'cmd-backup'}
                onClick={() =>
                  runAction('cmd-backup', async () => {
                    const res = await api.operatorCreateBackup('command_centre_snapshot');
                    onNotice(`Created verified snapshot ${res.backup.fileName}.`);
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 text-xs text-slate-200 hover:bg-white/10 min-h-[36px]"
              >
                <Database className="w-3.5 h-3.5 text-cyan-300" />
                <span>Create Snapshot</span>
              </button>
              <button
                type="button"
                onClick={onToggleCopilot}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-cyan-500/35 text-xs text-cyan-200 hover:bg-cyan-950/40 min-h-[36px]"
              >
                <Bot className="w-3.5 h-3.5" />
                <span>Ask Copilot</span>
              </button>
            </div>
          </div>

          {/* Right Panel: What Changed Since Last Check + Top 3 Priority Actions */}
          <div className="xl:col-span-7 rounded-xl border border-white/10 bg-[#0C1116] p-5 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-lime-400">
                    DELTA SINCE LAST CHECK-IN
                  </p>
                  <p className="text-xs text-slate-300 mt-0.5">
                    {changes?.previousVisitAt
                      ? `Comparing since ${new Date(changes.previousVisitAt).toLocaleString()}`
                      : 'Initial operator check-in window (stamp "Mark Checked" to anchor future deltas)'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={onAckVisit}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-lime-400/35 text-xs text-lime-300 hover:bg-lime-950/40 min-h-[36px]"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Acknowledge Check-In</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs font-mono">
                <div className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5">
                  <p className="text-[10px] text-slate-400">ORDERS</p>
                  <p className="text-base font-bold text-white tabular-nums">
                    +{changes?.newOrdersCount ?? data.orderDiagnostics?.totalOrders ?? 0}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5">
                  <p className="text-[10px] text-slate-400">ERRORS</p>
                  <p className={`text-base font-bold tabular-nums ${(changes?.newErrorsCount ?? 0) > 0 ? 'text-red-300' : 'text-white'}`}>
                    +{changes?.newErrorsCount ?? data.errors.length}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5">
                  <p className="text-[10px] text-slate-400">ALERTS</p>
                  <p className={`text-base font-bold tabular-nums ${(changes?.newAlertsCount ?? 0) > 0 ? 'text-amber-300' : 'text-white'}`}>
                    +{changes?.newAlertsCount ?? openAlerts.length}
                  </p>
                </div>
                <div className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5">
                  <p className="text-[10px] text-slate-400">AUDIT EVENTS</p>
                  <p className="text-base font-bold text-cyan-300 tabular-nums">
                    +{changes?.newAuditCount ?? data.security.auditLogs.length}
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <p className="text-[10px] font-mono uppercase tracking-[0.18em] text-cyan-300">
                TOP PRIORITY ACTIONS RIGHT NOW
              </p>
              <div className="space-y-2">
                {topActions.map((prio) => (
                  <button
                    key={prio.id}
                    type="button"
                    onClick={() => onNavigate(prio.targetSection)}
                    className="w-full text-left rounded-lg border border-white/10 bg-[#070A0D] hover:border-cyan-400/40 px-3 py-2.5 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{prio.title}</p>
                      <p className="text-[11px] text-slate-400 truncate">{prio.detail}</p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded font-mono text-[10px] shrink-0 ${
                        prio.severity === 'critical'
                          ? 'bg-red-950/70 text-red-200 border border-red-500/35'
                          : prio.severity === 'warning'
                            ? 'bg-amber-950/60 text-amber-200 border border-amber-400/35'
                            : 'bg-lime-950/50 text-lime-300 border border-lime-400/30'
                      }`}
                    >
                      {prio.severity.toUpperCase()}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* 11-Point Section O.8 Instant Status Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Shop Online &amp; Browsing
            </p>
            <p className="text-base font-semibold text-white">
              {checkoutOperational ? 'Live & Accepting Orders' : maintOn ? 'Maintenance Banner Active' : readOnlyOn ? 'Read-Only Mode' : 'Service Suspended'}
            </p>
            <p className="text-[11px] text-slate-400">
              {catDiag ? `${catDiag.publishedCount}/${catDiag.totalProducts} published · ${catDiag.brokenImagesCount} broken photo(s)` : 'Checking catalogue…'}
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Orders &amp; WhatsApp Handoffs
            </p>
            <p className="text-base font-semibold text-white font-mono tabular-nums">
              {orderDiag?.totalOrders ?? 0} total · {orderDiag?.pendingUnconfirmedCount ?? 0} pending
            </p>
            <p className="text-[11px] text-slate-400">
              {orderDiag?.whatsappOpenedStuckCount ?? 0} awaiting customer/staff confirmation
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Latest Verified Backup
            </p>
            <p className="text-base font-semibold text-white font-mono truncate">
              {latestValidBackup ? new Date(latestValidBackup.createdAt).toLocaleDateString() : 'None yet'}
            </p>
            <p className="text-[11px] text-slate-400">
              {validBackups.filter((b) => b.lastRestoreTestStatus === 'passed').length} restore-tested snapshot(s)
            </p>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-4 space-y-1">
            <p className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
              Alerts &amp; Scheduled Jobs
            </p>
            <p className="text-base font-semibold text-white font-mono tabular-nums">
              {openAlerts.length} open alert(s) · {deadLetterJobs.length} dead-letter
            </p>
            <p className="text-[11px] text-slate-400">
              {data.schedulerJobs.filter((j) => j.enabled).length}/{data.schedulerJobs.length} background jobs enabled
            </p>
          </div>
        </div>

        {/* Live Integrations */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white uppercase tracking-wider font-mono">
              Live Integration &amp; Service Posture
            </h2>
            <span className="text-[11px] font-mono text-slate-400">VERIFIED RUNTIME STATE</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.health.integrations.map((item) => {
              const badgeCls =
                item.status === 'healthy'
                  ? 'border-lime-400/35 bg-lime-950/40 text-lime-300'
                  : item.status === 'paused'
                    ? 'border-amber-400/35 bg-amber-950/40 text-amber-200'
                    : 'border-white/15 bg-white/5 text-slate-300';
              const displayLabel =
                item.statusLabel ||
                (item.status === 'healthy' ? 'Healthy' : item.status === 'paused' ? 'Paused' : 'Not configured');
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-white/10 bg-[#070A0D] p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-white">{item.label || item.name}</span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] font-mono ${badgeCls}`}>
                      {displayLabel}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{item.detail}</p>
                </div>
              );
            })}
          </div>
        </div>

        {/* 6-Language Audit + Server Error Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {(() => {
            const missingAudit = getMissingTranslationsAudit();
            return (
              <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-white">
                    6-Language Localisation Audit
                  </h2>
                  <span className="text-xs font-mono text-lime-300">
                    {missingAudit.length === 0 ? '0 missing keys' : `${missingAudit.length} fallback(s)`}
                  </span>
                </div>
                {missingAudit.length === 0 ? (
                  <p className="text-xs text-slate-400">All active shop keys resolve cleanly across EN, NY, DE, FR, IT, TUM.</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-amber-200">
                    {missingAudit.slice(0, 12).map((entry) => (
                      <span key={entry.key} className="px-2 py-1 rounded border border-white/10 bg-[#070A0D]">
                        {entry.key} ({entry.missingLanguages.join(',')})
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">
                Server Error Logs (500 / Exceptions)
              </h2>
              <span className="text-xs font-mono text-slate-400">
                {data.errors.length} recorded
              </span>
            </div>
            {data.errors.length === 0 ? (
              <p className="text-xs text-slate-400">
                Zero unhandled 500 server exceptions recorded in active store log.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
                {data.errors.slice(0, 12).map((err) => (
                  <div key={err.id} className="rounded border border-red-500/25 bg-[#070A0D] px-3 py-2">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                      <span className="text-red-300">{err.statusCode} · {err.method} {err.route}</span>
                      <span className="text-slate-500">{new Date(err.timestamp).toLocaleString()}</span>
                    </div>
                    <p className="text-slate-200 mt-0.5">{err.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (section === 'access') {
    const filteredAudit = data.security.auditLogs.filter((log) => {
      if (!auditFilter.trim()) return true;
      const q = auditFilter.trim().toLowerCase();
      return (
        log.actorName.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.summary.toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-lime-400" />
                <span>Operator Passcode Rotation</span>
              </h2>
              <span className="text-[11px] font-mono text-cyan-300">
                v{data.security.passcodeVersion}
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Account: <span className="font-mono text-white">{data.security.operatorEmail}</span> · Updated{' '}
              {new Date(data.security.passcodeUpdatedAt).toLocaleString()}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="password"
                value={currentPasscode}
                onChange={(e) => setCurrentPasscode(e.target.value)}
                placeholder="Current passcode"
                className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 min-h-[42px]"
              />
              <input
                type="password"
                value={newPasscode}
                onChange={(e) => setNewPasscode(e.target.value)}
                placeholder="New passcode (min 8 chars)"
                className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400 min-h-[42px]"
              />
            </div>
            <button
              type="button"
              disabled={busyKey === 'rotate'}
              onClick={() =>
                runAction('rotate', async () => {
                  await api.rotateOperatorPasscode({ currentPasscode, newPasscode });
                  setCurrentPasscode('');
                  setNewPasscode('');
                  onNotice('Operator passcode rotated cleanly.');
                })
              }
              className="px-4 py-2 rounded-lg bg-lime-400 text-[#070A0D] text-xs font-semibold hover:bg-lime-300 disabled:opacity-50 min-h-[40px]"
            >
              {busyKey === 'rotate' ? 'Rotating…' : 'Rotate Operator Passcode'}
            </button>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
            <h2 className="text-base font-semibold text-white">
              Business Team Roster (Read-Only Oversight)
            </h2>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {data.security.adminUsers.map((u) => (
                <div
                  key={u.id}
                  className="rounded-lg border border-white/10 bg-[#070A0D] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-white">{u.name}</p>
                    <p className="text-[11px] text-slate-400">{u.email}</p>
                  </div>
                  <div className="text-right">
                    <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-[10px] text-cyan-300">
                      {u.role}
                    </span>
                    <p className="text-[10px] text-slate-500 mt-0.5">
                      {u.active ? 'Active' : 'Disabled'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
          <h2 className="text-base font-semibold text-white">
            Active &amp; Recent Sessions ({data.security.activeSessions.length})
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[11px] text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-2 pr-3">Account</th>
                  <th className="py-2 pr-3">Role</th>
                  <th className="py-2 pr-3">IP</th>
                  <th className="py-2 pr-3">Last Seen</th>
                  <th className="py-2 text-right">Control</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {data.security.activeSessions.map((sess) => (
                  <tr key={sess.sessionId}>
                    <td className="py-2 pr-3">
                      <p className="font-medium text-white">{sess.userName}</p>
                      <p className="text-[11px] text-slate-400">{sess.userEmail}</p>
                    </td>
                    <td className="py-2 pr-3 font-mono text-[11px] text-cyan-300">{sess.role}</td>
                    <td className="py-2 pr-3 font-mono text-[11px]">{sess.ipMasked}</td>
                    <td className="py-2 pr-3 text-[11px] text-slate-400">
                      {new Date(sess.lastSeenAt).toLocaleString()}
                    </td>
                    <td className="py-2 text-right">
                      {sess.revoked ? (
                        <span className="text-[11px] text-red-300 font-mono">Revoked</span>
                      ) : sess.isCurrent ? (
                        <span className="text-[11px] text-lime-300 font-mono">Current</span>
                      ) : (
                        <button
                          type="button"
                          disabled={busyKey === `revoke-${sess.sessionId}`}
                          onClick={() =>
                            runAction(`revoke-${sess.sessionId}`, async () => {
                              await api.operatorRevokeSession(sess.sessionId);
                              onNotice(`Revoked session for ${sess.userEmail}.`);
                            })
                          }
                          className="px-2.5 py-1 rounded border border-red-400/35 text-red-200 hover:bg-red-950/60 text-[11px]"
                        >
                          Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-white">
              Security &amp; Platform Audit Ledger
            </h2>
            <input
              type="search"
              value={auditFilter}
              onChange={(e) => setAuditFilter(e.target.value)}
              placeholder="Filter by actor, action, or summary..."
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-1.5 text-xs text-white w-full sm:w-64 focus:outline-none focus:border-cyan-400"
            />
          </div>
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {filteredAudit.slice(0, 60).map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border border-white/10 bg-[#070A0D] px-3 py-2 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-cyan-300 mr-2">
                    {entry.action}
                  </span>
                  <span className="text-white">{entry.summary}</span>
                </div>
                <span className="text-[11px] text-slate-400 whitespace-nowrap">
                  {entry.actorName} ({entry.actorRole}) · {new Date(entry.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (section === 'platform') {
    const catProducts = (data.catalogueDiagnostics?.products || []).filter((p) => {
      if (catOnlyIssues && !p.imageMissing && p.availability !== 'out_of_stock' && p.published) {
        return false;
      }
      if (!catQuery.trim()) return true;
      const q = catQuery.trim().toLowerCase();
      return p.name.toLowerCase().includes(q) || p.categoryName.toLowerCase().includes(q);
    });
    const galleryAssets = data.catalogueDiagnostics?.availableGalleryAssets || [];

    return (
      <div className="space-y-5">
        {/* In-Room Catalogue Quick Control & Photo Mapper */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Package className="w-4 h-4 text-lime-400" />
                <span>In-Room Catalogue Oversight &amp; Asset Mapper</span>
              </h2>
              <p className="text-xs text-slate-400">
                Quickly adjust visibility, stock status, MWK price, or repair product image paths using verified gallery files ({galleryAssets.length} assets).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={catQuery}
                  onChange={(e) => setCatQuery(e.target.value)}
                  placeholder="Filter products..."
                  className="rounded-lg border border-white/15 bg-[#070A0D] pl-8 pr-3 py-1.5 text-xs text-white min-h-[36px]"
                />
              </div>
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={catOnlyIssues}
                  onChange={(e) => setCatOnlyIssues(e.target.checked)}
                />
                <span>Issues / Hidden only</span>
              </label>
            </div>
          </div>

          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {catProducts.map((prod) => (
              <div
                key={prod.id}
                className="rounded-lg border border-white/10 bg-[#070A0D] p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded border border-white/10 bg-[#111821] overflow-hidden shrink-0 flex items-center justify-center">
                    {prod.imageMissing ? (
                      <ImageIcon className="w-4 h-4 text-amber-300" />
                    ) : (
                      <img src={prod.imageUrl} alt={prod.name} className="w-full h-full object-cover" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-semibold text-white truncate">{prod.name}</p>
                      {prod.imageMissing && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-950/70 border border-amber-400/35 text-amber-200 font-mono text-[10px]">
                          Missing Photo
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-400 font-mono">
                      {prod.categoryName} · {formatMwk(prod.priceMwk)} / {prod.unit}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyKey === `pub-${prod.id}`}
                    onClick={() =>
                      runAction(`pub-${prod.id}`, async () => {
                        await api.operatorPatchProduct(prod.id, { published: !prod.published });
                        onNotice(`${prod.name} ${!prod.published ? 'published' : 'hidden'} in shop.`);
                      })
                    }
                    className={`px-2.5 py-1.5 rounded font-mono text-[11px] min-h-[34px] ${
                      prod.published
                        ? 'bg-lime-400/15 border border-lime-400/35 text-lime-300'
                        : 'bg-white/10 border border-white/15 text-slate-300'
                    }`}
                  >
                    {prod.published ? 'Published' : 'Hidden'}
                  </button>

                  <select
                    aria-label={`Availability for ${prod.name}`}
                    value={prod.availability}
                    disabled={busyKey === `avail-${prod.id}`}
                    onChange={(e) => {
                      const nextAvail = e.target.value as AvailabilityStatus;
                      runAction(`avail-${prod.id}`, async () => {
                        await api.operatorPatchProduct(prod.id, {
                          availability: nextAvail,
                          stockQuantity: nextAvail === 'out_of_stock' ? 0 : prod.stockQuantity === 0 ? null : prod.stockQuantity,
                        });
                        onNotice(`${prod.name} availability set to ${nextAvail}.`);
                      });
                    }}
                    className="rounded border border-white/15 bg-[#111821] px-2 py-1.5 text-[11px] text-white min-h-[34px]"
                  >
                    <option value="available">Available</option>
                    <option value="low_stock">Limited Stock</option>
                    <option value="seasonal">Seasonal</option>
                    <option value="out_of_stock">Out of Stock</option>
                  </select>

                  {galleryAssets.length > 0 && (
                    <select
                      aria-label={`Photo asset for ${prod.name}`}
                      value={galleryAssets.includes(prod.imageUrl) ? prod.imageUrl : ''}
                      disabled={busyKey === `img-${prod.id}`}
                      onChange={(e) => {
                        if (!e.target.value) return;
                        runAction(`img-${prod.id}`, async () => {
                          await api.operatorPatchProduct(prod.id, { imageUrl: e.target.value });
                          onNotice(`Updated photo path for ${prod.name}.`);
                        });
                      }}
                      className="rounded border border-white/15 bg-[#111821] px-2 py-1.5 text-[11px] text-slate-200 max-w-[170px] min-h-[34px]"
                    >
                      <option value="">Map /assets/aistudio photo…</option>
                      {galleryAssets.map((assetPath) => (
                        <option key={assetPath} value={assetPath}>
                          {assetPath.replace('/assets/aistudio/', '')}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Live Order & WhatsApp Handoff Diagnostics */}
        {data.orderDiagnostics && (
          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">
                Order &amp; WhatsApp Handoff Diagnostics
              </h2>
              <div className="flex items-center gap-3 text-xs font-mono">
                <span className="text-slate-300">Total: {data.orderDiagnostics.totalOrders}</span>
                <span className="text-amber-300">Pending: {data.orderDiagnostics.pendingUnconfirmedCount}</span>
                <span className="text-cyan-300">Stuck WA: {data.orderDiagnostics.whatsappOpenedStuckCount}</span>
              </div>
            </div>
            {data.orderDiagnostics.recentOrders.length === 0 ? (
              <p className="text-xs text-slate-400">No customer orders recorded yet in store.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-[11px] text-slate-400 border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-3">Reference</th>
                      <th className="py-2 pr-3">Customer &amp; Zone</th>
                      <th className="py-2 pr-3">Amount</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2">Handoff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {data.orderDiagnostics.recentOrders.map((ord) => (
                      <tr key={ord.id}>
                        <td className="py-2 pr-3 font-mono text-cyan-300">{ord.reference}</td>
                        <td className="py-2 pr-3 text-white">{ord.customerName} · {ord.deliveryAreaName}</td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{formatMwk(ord.totalMwk)}</td>
                        <td className="py-2 pr-3 font-mono text-[11px]">{ord.status}</td>
                        <td className="py-2 font-mono text-[11px] text-slate-300">
                          {ord.handoffStage} ({ord.ageMinutes}m ago)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Replay Intro + OG 1200x630 Live Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-lime-400" />
              <span>Botanical Entrance Live Replay</span>
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              Preview the customer-facing botanical entrance overlay around the Triple F crest on the live storefront.
            </p>
            <button
              type="button"
              onClick={onReplayIntro}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-lime-400 text-[#070A0D] text-xs font-semibold hover:bg-lime-300 min-h-[40px]"
            >
              <Play className="w-3.5 h-3.5" />
              <span>Replay Botanical Intro on Storefront</span>
            </button>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">
                Open Graph 1200×630 Live Inspector
              </h2>
              <a
                href="/og-triple-f-farm.png"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
              >
                <span>Open Image</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            {ogCheck ? (
              <div className="flex flex-col sm:flex-row gap-3 items-start">
                <img
                  src={ogCheck.imageUrl}
                  alt="Triple F Open Graph Social Preview"
                  className="w-44 h-[92px] object-cover rounded-lg border border-white/15 bg-[#070A0D] shrink-0"
                />
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-white">{ogCheck.title}</p>
                  <p className="text-[11px] text-slate-400 line-clamp-2">{ogCheck.description}</p>
                  <p className="font-mono text-[11px] text-lime-300">
                    {ogCheck.exists
                      ? `${ogCheck.width}×${ogCheck.height}px (${(ogCheck.sizeBytes / 1024).toFixed(1)} KB) · ${ogCheck.dimensionsValid ? '1200×630 Verified' : 'Check Dimensions'}`
                      : 'Asset not generated yet'}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-400">Checking `/api/og-check`…</p>
            )}
          </div>
        </div>

        {/* Feature Flags & Config Snapshots */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Flag className="w-4 h-4 text-cyan-300" />
                <span>Platform Feature Flags (Config v{data.health.featureFlags.version})</span>
              </h2>
              <p className="text-xs text-slate-400">
                Every change records a versioned snapshot for instant rollback.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {FEATURE_FLAG_ITEMS.map((item) => {
              const active = Boolean(data.health.featureFlags[item.key]);
              return (
                <div
                  key={item.key}
                  className="rounded-lg border border-white/10 bg-[#070A0D] p-3.5 flex items-start justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-semibold text-white">{item.label}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyKey === `flag-${item.key}`}
                    onClick={() =>
                      runAction(`flag-${item.key}`, async () => {
                        await api.operatorUpdateFeatureFlags({
                          [item.key]: !active,
                          note: `Toggled ${item.key} from THE ROOM`,
                        });
                        onNotice(`${item.label} set to ${!active ? 'Enabled' : 'Disabled'}.`);
                      })
                    }
                    className={`px-2.5 py-1 rounded text-[11px] font-mono shrink-0 min-h-[32px] ${
                      active
                        ? 'bg-lime-400 text-[#070A0D] font-bold'
                        : 'bg-white/10 text-slate-300 hover:bg-white/20'
                    }`}
                  >
                    {active ? 'ON' : 'OFF'}
                  </button>
                </div>
              );
            })}
          </div>

          {data.configHistory.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <p className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5" />
                <span>Recent Config Snapshots &amp; One-Click Rollback</span>
              </p>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {data.configHistory.slice(0, 8).map((snap) => (
                  <div
                    key={snap.id}
                    className="rounded-lg border border-white/10 bg-[#070A0D] px-3 py-2 flex items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <span className="font-mono text-cyan-300 mr-2">v{snap.version}</span>
                      <span className="text-white">{snap.summary}</span>
                      <span className="text-slate-500 ml-2">
                        ({new Date(snap.changedAt).toLocaleString()})
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={busyKey === `rollback-cfg-${snap.version}`}
                      onClick={() =>
                        runAction(`rollback-cfg-${snap.version}`, async () => {
                          await api.operatorRollbackConfig(snap.version);
                          onNotice(`Rolled back config to snapshot v${snap.version}.`);
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-cyan-400/40 text-cyan-300 hover:bg-cyan-950/40 text-[11px] shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Restore</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Maintenance Banner & Alert Notifications */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Wrench className="w-4 h-4 text-lime-400" />
              <span>Maintenance Notice &amp; Customer Preview</span>
            </h2>
            <div className="flex items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={maintEnabled}
                  onChange={(e) => setMaintEnabled(e.target.checked)}
                />
                <span>Show storefront maintenance banner</span>
              </label>
              <select
                value={maintMode}
                onChange={(e) => setMaintMode(e.target.value as 'scheduled' | 'emergency')}
                className="rounded border border-white/15 bg-[#070A0D] px-2.5 py-1 text-xs text-white"
              >
                <option value="scheduled">Scheduled</option>
                <option value="emergency">Emergency</option>
              </select>
            </div>
            <textarea
              rows={2}
              value={maintMessage}
              onChange={(e) => setMaintMessage(e.target.value)}
              placeholder="Plain-language maintenance message shown to customers..."
              className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={maintReturnAt}
              onChange={(e) => setMaintReturnAt(e.target.value)}
              placeholder="Expected return time (optional, e.g. 14:00 CAT)"
              className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-xs text-white"
            />
            {/* Live customer notice preview */}
            <div className="rounded-lg border border-amber-400/30 bg-[#EEF2EA] px-3 py-2 text-[11px] text-[#18291F]">
              <p className="font-semibold text-[#0A6234]">Live Storefront Banner Preview</p>
              <p className="mt-0.5">{maintMessage || 'Weekly harvest update in progress — ordering resumes shortly.'}</p>
            </div>
            <button
              type="button"
              disabled={busyKey === 'maint'}
              onClick={() =>
                runAction('maint', async () => {
                  await api.operatorUpdateMaintenance({
                    enabled: maintEnabled,
                    mode: maintMode,
                    message: maintMessage,
                    expectedReturnAt: maintReturnAt,
                  });
                  onNotice('Maintenance banner configuration updated.');
                })
              }
              className="px-4 py-2 rounded-lg bg-lime-400 text-[#070A0D] text-xs font-semibold hover:bg-lime-300 min-h-[40px]"
            >
              Save Maintenance Banner
            </button>
          </div>

          <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <Bell className="w-4 h-4 text-cyan-300" />
              <span>Alert Routing &amp; Inbox ({data.alerts.length})</span>
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              <input
                type="text"
                value={alertRecipients}
                onChange={(e) => setAlertRecipients(e.target.value)}
                placeholder="Recipients (comma-separated emails)"
                className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
              />
              <input
                type="number"
                min={5}
                value={alertCooldown}
                onChange={(e) => setAlertCooldown(e.target.value)}
                placeholder="Cooldown minutes"
                className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={alertEmailEnabled}
                  onChange={(e) => setAlertEmailEnabled(e.target.checked)}
                />
                <span>Email alerts when RESEND_API_KEY configured</span>
              </label>
              <button
                type="button"
                disabled={busyKey === 'alert-cfg'}
                onClick={() =>
                  runAction('alert-cfg', async () => {
                    const res = await api.operatorUpdateAlertConfig({
                      recipients: alertRecipients
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                      cooldownMinutes: Number(alertCooldown) || 30,
                      emailEnabled: alertEmailEnabled,
                      sendTest: true,
                    });
                    onNotice(
                      `Alert routing saved.${res.testDispatch ? ` Test status: ${res.testDispatch.detail}` : ''}`
                    );
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-cyan-400 text-[#070A0D] text-xs font-semibold hover:bg-cyan-300"
              >
                Save &amp; Test Dispatch
              </button>
            </div>
            <div className="space-y-2 max-h-44 overflow-y-auto">
              {data.alerts.length === 0 ? (
                <p className="text-xs text-slate-400">No alerts queued.</p>
              ) : (
                data.alerts.map((alert) => (
                  <div
                    key={alert.id}
                    className="rounded-lg border border-white/10 bg-[#070A0D] p-2.5 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        [{alert.severity.toUpperCase()}] {alert.title} (×{alert.count})
                      </span>
                      <div className="flex items-center gap-1.5">
                        {!alert.acknowledgedAt && !alert.resolvedAt && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(`ack-${alert.id}`, async () => {
                                await api.operatorAckAlert(alert.id);
                                onNotice('Alert acknowledged.');
                              })
                            }
                            className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px]"
                          >
                            Ack
                          </button>
                        )}
                        {!alert.resolvedAt && (
                          <button
                            type="button"
                            onClick={() =>
                              runAction(`res-${alert.id}`, async () => {
                                await api.operatorResolveAlert(alert.id);
                                onNotice('Alert resolved.');
                              })
                            }
                            className="px-2 py-0.5 rounded bg-lime-400 text-[#070A0D] font-semibold text-[11px]"
                          >
                            Resolve
                          </button>
                        )}
                        {alert.resolvedAt && (
                          <span className="text-[10px] font-mono text-lime-300">Resolved</span>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400">{alert.diagnosis}</p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Backups & Verified Restore Console */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-lime-400" />
                <span>Verified Backups &amp; Staging Dry-Run Restore</span>
              </h2>
              <p className="text-xs text-slate-400">
                SHA-256 verified snapshots. Staging test validates parse &amp; schema before production restore.
              </p>
            </div>
            <button
              type="button"
              disabled={busyKey === 'backup-create'}
              onClick={() =>
                runAction('backup-create', async () => {
                  const res = await api.operatorCreateBackup('operator_manual_snapshot');
                  onNotice(`Created verified snapshot ${res.backup.fileName}.`);
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-lime-400 text-[#070A0D] text-xs font-semibold hover:bg-lime-300 min-h-[40px] shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Create Snapshot Now</span>
            </button>
          </div>

          <div className="space-y-2">
            {data.backups.records.slice(0, 10).map((b) => (
              <div
                key={b.id}
                className="rounded-lg border border-white/10 bg-[#070A0D] p-3 text-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="space-y-0.5">
                  <p className="font-mono text-white">
                    {b.fileName}{' '}
                    <span
                      className={`ml-2 px-1.5 py-0.5 rounded text-[10px] ${
                        b.integrityStatus === 'valid'
                          ? 'bg-lime-950/60 text-lime-300'
                          : 'bg-red-950/70 text-red-200'
                      }`}
                    >
                      {b.integrityStatus}
                    </span>
                    <span className="ml-2 px-1.5 py-0.5 rounded bg-white/10 text-[10px] text-cyan-300">
                      restore-test: {b.lastRestoreTestStatus}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {new Date(b.createdAt).toLocaleString()} · {(b.sizeBytes / 1024).toFixed(1)} KB ·{' '}
                    {b.recordCounts.products} products, {b.recordCounts.orders} orders · {b.reason}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busyKey === `verify-${b.id}`}
                    onClick={() =>
                      runAction(`verify-${b.id}`, async () => {
                        const res = await api.operatorVerifyBackup(b.id);
                        onNotice(res.ok ? `Checksum valid for ${b.fileName}.` : res.error || 'Corrupt');
                      })
                    }
                    className="px-2.5 py-1.5 rounded border border-white/15 hover:bg-white/10 text-[11px]"
                  >
                    Verify SHA-256
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `test-restore-${b.id}`}
                    onClick={() =>
                      runAction(`test-restore-${b.id}`, async () => {
                        const res = await api.operatorTestBackupRestore(b.id);
                        onNotice(
                          res.ok && res.stagedCounts
                            ? `Staging dry-run passed (${res.stagedCounts.products} products, ${res.stagedCounts.orders} orders).`
                            : res.error || 'Dry-run failed'
                        );
                      })
                    }
                    className="px-2.5 py-1.5 rounded border border-cyan-400/40 text-cyan-300 hover:bg-cyan-950/40 text-[11px]"
                  >
                    Staging Dry-Run
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestoreTargetId(restoreTargetId === b.id ? null : b.id)}
                    className="px-2.5 py-1.5 rounded border border-red-400/40 text-red-200 hover:bg-red-950/60 text-[11px]"
                  >
                    Restore…
                  </button>
                </div>
              </div>
            ))}
          </div>

          {restoreTargetId && (
            <div className="rounded-xl border border-red-400/45 bg-red-950/35 p-4 space-y-3">
              <p className="text-xs font-semibold text-red-200 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4" />
                <span>Production Restore Confirmation (automatic pre-restore safety snapshot will be created)</span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <input
                  type="password"
                  value={restorePasscode}
                  onChange={(e) => setRestorePasscode(e.target.value)}
                  placeholder="Operator Passcode"
                  className="rounded border border-white/20 bg-[#070A0D] px-3 py-2 text-white"
                />
                <input
                  type="text"
                  value={restoreConfirmWord}
                  onChange={(e) => setRestoreConfirmWord(e.target.value)}
                  placeholder="Type RESTORE exactly"
                  className="rounded border border-white/20 bg-[#070A0D] px-3 py-2 text-white font-mono"
                />
                <input
                  type="text"
                  value={restoreReason}
                  onChange={(e) => setRestoreReason(e.target.value)}
                  placeholder="Incident / recovery reason"
                  className="rounded border border-white/20 bg-[#070A0D] px-3 py-2 text-white"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyKey === 'restore-exec'}
                  onClick={() =>
                    runAction('restore-exec', async () => {
                      await api.operatorRestoreBackup(restoreTargetId, {
                        currentPasscode: restorePasscode,
                        confirmation: restoreConfirmWord,
                        reason: restoreReason,
                      });
                      setRestoreTargetId(null);
                      setRestorePasscode('');
                      setRestoreConfirmWord('');
                      setRestoreReason('');
                      onNotice('Store restored cleanly with safety snapshot preserved.');
                    })
                  }
                  className="px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                >
                  Execute Production Restore
                </button>
                <button
                  type="button"
                  onClick={() => setRestoreTargetId(null)}
                  className="px-3 py-2 rounded-lg border border-white/20 text-xs text-white/80"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // Emergency Control (section === 'emergency')
  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-red-500/40 bg-[#0C1116] p-6 space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
          <div>
            <h2 className="text-xl font-semibold text-white">
              Emergency Control Chamber
            </h2>
            <p className="text-xs text-slate-300 mt-1 leading-relaxed">
              Protected by fresh passcode verification, explicit confirmation phrase (<code className="text-lime-300">CONFIRM EMERGENCY</code>), and mandatory incident reason.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 mb-1">Emergency Action</label>
            <select
              value={emergAction}
              onChange={(e) => setEmergAction(e.target.value as typeof emergAction)}
              className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2.5 text-white min-h-[42px]"
            >
              <option value="enable_read_only">Enable Storefront Read-Only Mode (Preserve Carts)</option>
              <option value="disable_read_only">Restore Normal Checkout (Disable Read-Only)</option>
              <option value="enable_maintenance">Enable Emergency Maintenance Banner</option>
              <option value="pause_growth_engine">Trip Global Growth Engine Kill Switch</option>
              <option value="revoke_non_operator_sessions">Revoke All Non-Operator Sessions</option>
            </select>
          </div>
          <div>
            <label className="block text-slate-300 mb-1">Operator Passcode</label>
            <input
              type="password"
              value={emergPasscode}
              onChange={(e) => setEmergPasscode(e.target.value)}
              placeholder="Re-enter current operator passcode"
              className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2.5 text-white min-h-[42px]"
            />
          </div>
          <div>
            <label className="block text-slate-300 mb-1">Confirmation Phrase</label>
            <input
              type="text"
              value={emergPhrase}
              onChange={(e) => setEmergPhrase(e.target.value)}
              placeholder="CONFIRM EMERGENCY"
              className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2.5 text-white font-mono min-h-[42px]"
            />
          </div>
          <div>
            <label className="block text-slate-300 mb-1">Mandatory Incident Reason</label>
            <input
              type="text"
              value={emergReason}
              onChange={(e) => setEmergReason(e.target.value)}
              placeholder="Describe the incident or reason..."
              className="w-full rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2.5 text-white min-h-[42px]"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={busyKey === 'emerg'}
          onClick={() =>
            runAction('emerg', async () => {
              const res = await api.operatorExecuteEmergency({
                action: emergAction,
                currentPasscode: emergPasscode,
                confirmationPhrase: emergPhrase,
                reason: emergReason,
              });
              setEmergPasscode('');
              setEmergPhrase('');
              setEmergReason('');
              onNotice(`Emergency action executed: ${res.outcome}`);
            })
          }
          className="px-5 py-2.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 min-h-[44px]"
        >
          {busyKey === 'emerg' ? 'Executing…' : 'Execute Protected Emergency Action'}
        </button>
      </div>
    </div>
  );
}
