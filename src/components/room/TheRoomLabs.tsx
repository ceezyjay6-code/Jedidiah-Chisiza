import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Beaker,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  FileText,
  FlaskConical,
  PauseCircle,
  Play,
  Plus,
  Rocket,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import type {
  GrowthModuleFamily,
  MonthlyServiceReport,
  OperatorOverviewPayload,
  ServiceContractStatus,
} from '../../types';

export type RoomLabSection = 'release' | 'intelligence' | 'workbench' | 'telemetry';

interface TheRoomLabsProps {
  section: RoomLabSection;
  data: OperatorOverviewPayload;
  onRefresh: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

const FAMILY_LABELS: Record<GrowthModuleFamily, string> = {
  ACQ: 'ACQ · Acquisition',
  CAT: 'CAT · Catalogue & Discovery',
  CHK: 'CHK · Checkout & Conversion',
  URG: 'URG · Scarcity & Substitutions',
  RET: 'RET · Loyalty & Replenishment',
  GEO: 'GEO · Seasonal & Lilongwe Agronomic',
};

function buildMarkdownReport(r: MonthlyServiceReport): string {
  return [
    `# Triple F Permaculture — Monthly Technical & Operations Service Report`,
    `Generated: ${new Date(r.generatedAt).toISOString()} (${r.periodDays}-day window)`,
    ``,
    `## Service Contract & Billing`,
    `- Client: ${r.serviceContract.clientName}`,
    `- Operator: ${r.serviceContract.operatorName}`,
    `- Service Status: ${r.serviceContract.serviceStatus} (${r.serviceContract.agreementStatus})`,
    `- Billing Period: ${r.serviceContract.billingPeriodLabel} | Received: MWK ${(r.serviceContract.paymentReceivedMwk || 0).toLocaleString()} | Outstanding: MWK ${(r.serviceContract.outstandingBalanceMwk || 0).toLocaleString()}`,
    `- Response SLA: ${r.serviceContract.responseSlaLabel}`,
    ``,
    `## Availability & Backups`,
    `- Measured Heartbeats: ${r.availability.heartbeatSampleCount} (${r.availability.uptimePct !== null ? `${r.availability.uptimePct}%` : 'Not enough data yet'}) — ${r.availability.note}`,
    `- Verified Snapshots: ${r.backups.validSnapshots}/${r.backups.totalSnapshots} valid (${r.backups.restoreTestedCount} restore-tested)`,
    `- Storage: ${r.storage.totalMb.toFixed(2)} MB / ${r.storage.softLimitMb} MB soft limit`,
    ``,
    `## Observed Commerce (${r.periodDays}d)`,
    `- Non-cancelled Orders: ${r.commerceObserved.nonCancelledOrdersInPeriod}`,
    `- Gross Order Value: MWK ${Math.round(r.commerceObserved.grossRevenueMwk).toLocaleString('en-US')}`,
    `- Published Products: ${r.commerceObserved.activePublishedProducts}`,
    ``,
    `## Releases, Incidents & Engineering Hours`,
    `- Releases Logged: ${r.releasesAndMaintenance.releasesCount}`,
    `- Incidents Logged: ${r.releasesAndMaintenance.incidentsCount} (${r.releasesAndMaintenance.openIncidentsCount} open)`,
    `- Tasks Completed: ${r.releasesAndMaintenance.tasksCompleted} · Hours Logged: ${r.releasesAndMaintenance.hoursLogged}h`,
    ``,
    `## Growth & Experiments`,
    `- Active Growth Modules: ${r.experimentsAndGrowth.activeGrowthModulesCount}/25`,
    `- Tracked Experiments: ${r.experimentsAndGrowth.experimentsCount} (${r.experimentsAndGrowth.eventsRecorded} events)`,
  ].join('\n');
}

export function TheRoomLabs({
  section,
  data,
  onRefresh,
  onNotice,
  onError,
}: TheRoomLabsProps) {
  const [busyKey, setBusyKey] = useState<string | null>(null);

  // Release stage form
  const [relVersion, setRelVersion] = useState('');
  const [relTitle, setRelTitle] = useState('');
  const [relNotes, setRelNotes] = useState('');
  const [gateTests, setGateTests] = useState(true);
  const [gateTypes, setGateTypes] = useState(true);
  const [gateBuild, setGateBuild] = useState(true);
  const [gateBackup, setGateBackup] = useState(true);
  const [relRollbackPass, setRelRollbackPass] = useState('');
  const [relRollbackReason, setRelRollbackReason] = useState('');

  // Growth filter + Experiment form
  const [familyFilter, setFamilyFilter] = useState<'ALL' | GrowthModuleFamily>('ALL');
  const [expName, setExpName] = useState('');
  const [expModuleId, setExpModuleId] = useState('ACQ-01');
  const [expHypothesis, setExpHypothesis] = useState('');
  const [expHoldoutPct, setExpHoldoutPct] = useState('15');
  const [expMinSample, setExpMinSample] = useState('25');

  // Workbench forms
  const [incTitle, setIncTitle] = useState('');
  const [incSeverity, setIncSeverity] = useState<'critical' | 'high' | 'medium' | 'low'>('medium');
  const [incSummary, setIncSummary] = useState('');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskKind, setTaskKind] = useState<
    'task' | 'bug' | 'improvement' | 'client_decision' | 'maintenance_schedule'
  >('improvement');
  const [taskHours, setTaskHours] = useState('1');
  const [report, setReport] = useState<MonthlyServiceReport>(data.monthlyReport);

  // Service Agreement & Billing Control
  const sc = data.serviceContract;
  const [contractRetainer, setContractRetainer] = useState(sc.monthlyRetainerLabel);
  const [contractSla, setContractSla] = useState(sc.responseSlaLabel);
  const [contractStatus, setContractStatus] = useState<'draft_unconfigured' | 'active'>(sc.agreementStatus);
  const [billingPeriod, setBillingPeriod] = useState(sc.billingPeriodLabel || '');
  const [monthlyFeeMwk, setMonthlyFeeMwk] = useState(String(sc.monthlyAmountMwk || 0));
  const [nextDueDate, setNextDueDate] = useState(sc.nextDueDate || '');

  // Record payment form
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('');
  const [payNote, setPayNote] = useState('');

  // Contractual transition form
  const [targetServiceStatus, setTargetServiceStatus] = useState<
    'active' | 'notice_period' | 'grace_period' | 'suspended' | 'restored'
  >('notice_period');
  const [transitionReason, setTransitionReason] = useState('');
  const [noticeMethod, setNoticeMethod] = useState(sc.noticeMethod || 'Written email & WhatsApp notice');
  const [graceEndsAt, setGraceEndsAt] = useState(sc.gracePeriodEndsAt || '');
  const [transitionPasscode, setTransitionPasscode] = useState('');

  useEffect(() => {
    setContractRetainer(sc.monthlyRetainerLabel);
    setContractSla(sc.responseSlaLabel);
    setContractStatus(sc.agreementStatus);
    setBillingPeriod(sc.billingPeriodLabel || '');
    setMonthlyFeeMwk(String(sc.monthlyAmountMwk || 0));
    setNextDueDate(sc.nextDueDate || '');
    setNoticeMethod(sc.noticeMethod || 'Written email & WhatsApp notice');
    setGraceEndsAt(sc.gracePeriodEndsAt || '');
  }, [sc]);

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

  if (section === 'release') {
    const validBackups = data.backups.records.filter((b) => b.integrityStatus === 'valid');
    const restoreTested = validBackups.filter((b) => b.lastRestoreTestStatus === 'passed');

    return (
      <div className="space-y-5">
        {/* Honest Release & Host Readiness Checklist */}
        <div className="rounded-xl border border-cyan-500/25 bg-[#0C1116] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-lime-400" />
                <span>Release &amp; Host Readiness Checklist</span>
              </h2>
              <p className="text-xs text-slate-400">
                Real runtime pre-release checks on this Node/Express deployment (no simulated cloud deploy actions).
              </p>
            </div>
            <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[10px] text-cyan-300">
              PORT 3000 RUNTIME
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-3">
              <p className="text-[10px] font-mono text-slate-400">STORE SCHEMA</p>
              <p className={`font-semibold mt-1 ${data.health.storeValid ? 'text-lime-300' : 'text-red-300'}`}>
                {data.health.storeValid ? 'PASS · JSON Validated' : 'FAIL · Check Errors'}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-3">
              <p className="text-[10px] font-mono text-slate-400">BACKUP GATE</p>
              <p className={`font-semibold mt-1 ${validBackups.length > 0 ? 'text-lime-300' : 'text-amber-300'}`}>
                {validBackups.length > 0 ? `${validBackups.length} SHA-256 Valid` : 'WARN · Create Snapshot'}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-3">
              <p className="text-[10px] font-mono text-slate-400">STAGING DRY-RUN</p>
              <p className={`font-semibold mt-1 ${restoreTested.length > 0 ? 'text-cyan-300' : 'text-slate-300'}`}>
                {restoreTested.length > 0 ? `${restoreTested.length} Restore-Tested` : 'Pending Staging Test'}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-3">
              <p className="text-[10px] font-mono text-slate-400">HOST DEPLOY API</p>
              <p className="font-semibold text-slate-300 mt-1">
                Manual build &amp; restart (CLI)
              </p>
            </div>
          </div>
        </div>

        {/* 9-Job Scheduler */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-cyan-300" />
                <span>Automated Job Scheduler ({data.schedulerJobs.length} Jobs)</span>
              </h2>
              <p className="text-xs text-slate-400">
                Supports manual Run Now, Dry Run simulation, enable/disable, and dead-letter reset.
              </p>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.schedulerJobs.map((job) => (
              <div
                key={job.jobId}
                className="rounded-lg border border-white/10 bg-[#070A0D] p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-white">{job.name}</p>
                    <p className="text-[11px] text-cyan-300 font-mono">{job.scheduleLabel}</p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[10px] ${
                      job.lastStatus === 'ok'
                        ? 'bg-lime-950/60 text-lime-300'
                        : job.lastStatus === 'dead_letter' || job.lastStatus === 'error'
                          ? 'bg-red-950/70 text-red-200'
                          : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {job.lastStatus}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 line-clamp-2">{job.lastSummary || 'No runs yet'}</p>
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    disabled={busyKey === `run-${job.jobId}`}
                    onClick={() =>
                      runAction(`run-${job.jobId}`, async () => {
                        const res = await api.operatorRunSchedulerJob(job.jobId, false);
                        onNotice(`${job.name}: ${res.summary}`);
                      })
                    }
                    className="px-2.5 py-1 rounded bg-lime-400 text-[#070A0D] font-semibold text-[11px]"
                  >
                    Run Now
                  </button>
                  <button
                    type="button"
                    disabled={busyKey === `dry-${job.jobId}`}
                    onClick={() =>
                      runAction(`dry-${job.jobId}`, async () => {
                        const res = await api.operatorRunSchedulerJob(job.jobId, true);
                        onNotice(`[Dry Run] ${job.name}: ${res.summary}`);
                      })
                    }
                    className="px-2.5 py-1 rounded border border-white/15 hover:bg-white/10 text-[11px]"
                  >
                    Dry Run
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      runAction(`toggle-${job.jobId}`, async () => {
                        await api.operatorPatchSchedulerJob(job.jobId, { enabled: !job.enabled });
                        onNotice(`${job.name} ${!job.enabled ? 'enabled' : 'disabled'}.`);
                      })
                    }
                    className="px-2.5 py-1 rounded border border-white/15 hover:bg-white/10 text-[11px]"
                  >
                    {job.enabled ? 'Disable' : 'Enable'}
                  </button>
                  {job.lastStatus === 'dead_letter' && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(`reset-${job.jobId}`, async () => {
                          await api.operatorPatchSchedulerJob(job.jobId, { resetDeadLetter: true });
                          onNotice(`Reset dead-letter counter for ${job.name}.`);
                        })
                      }
                      className="px-2.5 py-1 rounded border border-red-400/40 text-red-200 text-[11px]"
                    >
                      Reset DLQ
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 4-Gate Release Pipeline */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Rocket className="w-4 h-4 text-lime-400" />
            <span>4-Gate Release Pipeline</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <input
              type="text"
              value={relVersion}
              onChange={(e) => setRelVersion(e.target.value)}
              placeholder="Version (e.g. 2026.12.07)"
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            />
            <input
              type="text"
              value={relTitle}
              onChange={(e) => setRelTitle(e.target.value)}
              placeholder="Release title"
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            />
            <input
              type="text"
              value={relNotes}
              onChange={(e) => setRelNotes(e.target.value)}
              placeholder="Change notes"
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={gateTests} onChange={(e) => setGateTests(e.target.checked)} />
              <span>Tests Passed</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={gateTypes} onChange={(e) => setGateTypes(e.target.checked)} />
              <span>Typecheck Passed</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={gateBuild} onChange={(e) => setGateBuild(e.target.checked)} />
              <span>Build Passed</span>
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={gateBackup} onChange={(e) => setGateBackup(e.target.checked)} />
              <span>Verified Backup</span>
            </label>
            <button
              type="button"
              disabled={busyKey === 'rel-stage'}
              onClick={() =>
                runAction('rel-stage', async () => {
                  await api.operatorCreateRelease({
                    version: relVersion,
                    title: relTitle,
                    changeNotes: relNotes,
                    gates: {
                      testsPassed: gateTests,
                      typecheckPassed: gateTypes,
                      buildPassed: gateBuild,
                      backupVerified: gateBackup,
                    },
                  });
                  setRelVersion('');
                  setRelTitle('');
                  setRelNotes('');
                  onNotice('Staged new release candidate.');
                })
              }
              className="px-4 py-2 rounded-lg bg-lime-400 text-[#070A0D] text-xs font-semibold hover:bg-lime-300"
            >
              Stage Release
            </button>
          </div>

          <div className="space-y-2 pt-2">
            {data.releases.slice(0, 8).map((rel) => {
              const allGates =
                rel.gates.testsPassed &&
                rel.gates.typecheckPassed &&
                rel.gates.buildPassed &&
                rel.gates.backupVerified;
              return (
                <div
                  key={rel.id}
                  className="rounded-lg border border-white/10 bg-[#070A0D] p-3 text-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-semibold text-white">
                      <span className="font-mono text-cyan-300 mr-2">v{rel.version}</span>
                      {rel.title}
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono">
                        {rel.environment}
                      </span>
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{rel.changeNotes}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {rel.environment === 'staging' && (
                      <button
                        type="button"
                        disabled={!allGates || busyKey === `promote-${rel.id}`}
                        onClick={() =>
                          runAction(`promote-${rel.id}`, async () => {
                            await api.operatorPromoteRelease(rel.id);
                            onNotice(`Promoted v${rel.version} to production.`);
                          })
                        }
                        className="px-3 py-1 rounded bg-lime-400 text-[#070A0D] font-semibold text-[11px] disabled:opacity-40"
                      >
                        Promote to Production
                      </button>
                    )}
                    {rel.environment === 'production' && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="password"
                          value={relRollbackPass}
                          onChange={(e) => setRelRollbackPass(e.target.value)}
                          placeholder="Passcode"
                          className="w-24 rounded border border-white/15 bg-[#111821] px-2 py-1 text-[11px] text-white"
                        />
                        <input
                          type="text"
                          value={relRollbackReason}
                          onChange={(e) => setRelRollbackReason(e.target.value)}
                          placeholder="Reason"
                          className="w-28 rounded border border-white/15 bg-[#111821] px-2 py-1 text-[11px] text-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            runAction(`rel-rb-${rel.id}`, async () => {
                              await api.operatorRollbackRelease(rel.id, {
                                currentPasscode: relRollbackPass,
                                reason: relRollbackReason,
                              });
                              setRelRollbackPass('');
                              setRelRollbackReason('');
                              onNotice(`Rolled back release v${rel.version}.`);
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-400/40 text-red-200 text-[11px]"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Rollback</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

  if (section === 'intelligence') {
    const visibleModules = data.growthModules.filter(
      (m) => familyFilter === 'ALL' || m.family === familyFilter
    );

    return (
      <div className="space-y-5">
        {/* 11 Algorithms + Backtesting */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-white flex items-center gap-2">
              <FlaskConical className="w-4 h-4 text-cyan-300" />
              <span>Intelligence Algorithms &amp; Backtests ({data.algorithms.length})</span>
            </h2>
            <p className="text-xs text-slate-400">
              Runtime state, data-gate honesty, observed backtest metrics, and Enable/Pause controls.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            {data.algorithms.map((alg) => {
              const cfg = data.algorithmConfigs[alg.id];
              const isEnabled = cfg ? cfg.enabled : alg.activeNow;
              return (
                <div
                  key={alg.id}
                  className="rounded-lg border border-white/10 bg-[#070A0D] p-4 space-y-2 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-[10px] text-cyan-300">
                        {alg.id} · {alg.division} · {alg.version || 'v1.0'}
                      </p>
                      <p className="font-semibold text-white text-sm">{alg.name}</p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-[10px]">
                        {alg.runtimeStatus || alg.readiness}
                      </span>
                      <button
                        type="button"
                        disabled={busyKey === `alg-${alg.id}`}
                        onClick={() =>
                          runAction(`alg-${alg.id}`, async () => {
                            await api.operatorUpdateAlgorithm(alg.id, { enabled: !isEnabled });
                            onNotice(`${alg.id} ${!isEnabled ? 'enabled' : 'paused'}.`);
                          })
                        }
                        className={`px-2 py-1 rounded text-[11px] font-semibold ${
                          isEnabled ? 'bg-lime-400 text-[#070A0D]' : 'bg-white/10 text-slate-300'
                        }`}
                      >
                        {isEnabled ? 'Active' : 'Paused'}
                      </button>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-400 leading-relaxed">{alg.businessProblem}</p>
                  {alg.backtestSummary ? (
                    <div className="rounded border border-white/10 bg-[#111821] p-2.5 text-[11px] space-y-0.5">
                      <p className="text-lime-300 font-semibold">
                        Backtest ({alg.backtestSummary.metricLabel}, n={alg.backtestSummary.sampleSize}):{' '}
                        <span className="text-white">{alg.backtestSummary.observedResult}</span>
                      </p>
                      <p className="text-slate-400">{alg.backtestSummary.limitationNote}</p>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500 italic">
                      Backtest: Not enough data yet ({alg.dataGate})
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* 25 Growth Modules */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-lime-400" />
                <span>Growth Engine Modules ({data.growthModules.length})</span>
              </h2>
              <p className="text-xs text-slate-400">
                Per-module holdout %, session cap, kill-switch, and honest data-gate notices.
              </p>
            </div>
            <select
              value={familyFilter}
              onChange={(e) => setFamilyFilter(e.target.value as 'ALL' | GrowthModuleFamily)}
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-xs text-white"
            >
              <option value="ALL">All 6 Families (25 Modules)</option>
              {(Object.keys(FAMILY_LABELS) as GrowthModuleFamily[]).map((fam) => (
                <option key={fam} value={fam}>
                  {FAMILY_LABELS[fam]}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {visibleModules.map((mod) => (
              <div
                key={mod.moduleId}
                className="rounded-lg border border-white/10 bg-[#070A0D] p-3.5 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-mono text-[10px] text-cyan-300">
                      {mod.moduleId} · {mod.family}
                    </p>
                    <p className="font-semibold text-white">{mod.name}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={busyKey === `gm-${mod.moduleId}`}
                      onClick={() =>
                        runAction(`gm-${mod.moduleId}`, async () => {
                          await api.operatorUpdateGrowthModule(mod.moduleId, {
                            enabled: !mod.enabled,
                          });
                          onNotice(`${mod.moduleId} ${!mod.enabled ? 'enabled' : 'disabled'}.`);
                        })
                      }
                      className={`px-2 py-0.5 rounded font-mono text-[10px] ${
                        mod.enabled ? 'bg-lime-400 text-[#070A0D] font-bold' : 'bg-white/10 text-slate-300'
                      }`}
                    >
                      {mod.enabled ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      disabled={busyKey === `ks-${mod.moduleId}`}
                      onClick={() =>
                        runAction(`ks-${mod.moduleId}`, async () => {
                          await api.operatorUpdateGrowthModule(mod.moduleId, {
                            killSwitchTripped: !mod.killSwitchTripped,
                          });
                          onNotice(
                            `${mod.moduleId} kill-switch ${!mod.killSwitchTripped ? 'tripped' : 'cleared'}.`
                          );
                        })
                      }
                      title="Toggle module kill switch"
                      className={`px-2 py-0.5 rounded font-mono text-[10px] ${
                        mod.killSwitchTripped
                          ? 'bg-red-600 text-white'
                          : 'border border-white/15 text-slate-300'
                      }`}
                    >
                      {mod.killSwitchTripped ? 'KILLED' : 'Kill'}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{mod.description}</p>
                <p className="text-[10px] font-mono text-slate-500">
                  Holdout {mod.holdoutPct}% · Cap {mod.frequencyCapPerSession}/sess · {mod.dataGateNote}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Live Experiments & Holdout Guardrails */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <Beaker className="w-4 h-4 text-cyan-300" />
            <span>Controlled Experiments Console ({data.experiments.length})</span>
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-2.5 text-xs">
            <input
              type="text"
              value={expName}
              onChange={(e) => setExpName(e.target.value)}
              placeholder="Experiment name"
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white md:col-span-2"
            />
            <input
              type="text"
              value={expModuleId}
              onChange={(e) => setExpModuleId(e.target.value)}
              placeholder="Module ID (e.g. ACQ-01)"
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white font-mono"
            />
            <input
              type="number"
              min={5}
              max={50}
              value={expHoldoutPct}
              onChange={(e) => setExpHoldoutPct(e.target.value)}
              placeholder="Holdout %"
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            />
            <input
              type="number"
              min={5}
              value={expMinSample}
              onChange={(e) => setExpMinSample(e.target.value)}
              placeholder="Min sample"
              className="rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            />
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5 text-xs">
            <input
              type="text"
              value={expHypothesis}
              onChange={(e) => setExpHypothesis(e.target.value)}
              placeholder="Hypothesis (e.g. Popularity tag lifts add-to-cart without raising cancellations)"
              className="flex-1 rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            />
            <button
              type="button"
              disabled={busyKey === 'exp-create'}
              onClick={() =>
                runAction('exp-create', async () => {
                  await api.operatorCreateExperiment({
                    name: expName,
                    moduleId: expModuleId,
                    hypothesis: expHypothesis,
                    status: 'active',
                    holdoutPct: Number(expHoldoutPct) || 15,
                    minSamplePerVariant: Number(expMinSample) || 25,
                  });
                  setExpName('');
                  setExpHypothesis('');
                  onNotice('Created and activated deterministic experiment.');
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-lime-400 text-[#070A0D] font-semibold shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Experiment</span>
            </button>
          </div>

          <div className="space-y-3">
            {data.experiments.length === 0 ? (
              <p className="text-xs text-slate-400">No experiments configured yet.</p>
            ) : (
              data.experiments.map((exp) => (
                <div
                  key={exp.id}
                  className="rounded-lg border border-white/10 bg-[#070A0D] p-4 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-white">
                        {exp.name}{' '}
                        <span className="font-mono text-cyan-300 ml-1">({exp.moduleId})</span>
                      </p>
                      <p className="text-[11px] text-slate-400">{exp.hypothesis}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-white/10 font-mono text-[10px]">
                        {exp.status} · Holdout {exp.holdoutPct}%
                      </span>
                      {exp.status !== 'active' ? (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(`exp-act-${exp.id}`, async () => {
                              await api.operatorUpdateExperiment(exp.id, { status: 'active' });
                              onNotice(`Activated ${exp.name}.`);
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-lime-400 text-[#070A0D] font-semibold text-[11px]"
                        >
                          <Play className="w-3 h-3" />
                          <span>Activate</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            runAction(`exp-pause-${exp.id}`, async () => {
                              await api.operatorUpdateExperiment(exp.id, { status: 'paused' });
                              onNotice(`Paused ${exp.name}.`);
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-white/20 text-[11px]"
                        >
                          <PauseCircle className="w-3 h-3" />
                          <span>Pause</span>
                        </button>
                      )}
                    </div>
                  </div>
                  {exp.guardrailBreachNote && (
                    <div className="rounded border border-red-400/40 bg-red-950/50 px-3 py-1.5 text-red-200 flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                      <span>{exp.guardrailBreachNote}</span>
                    </div>
                  )}
                  {exp.summary && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      {exp.summary.variants.map((v) => (
                        <div
                          key={v.variantId}
                          className="rounded border border-white/10 bg-[#111821] px-3 py-2 font-mono text-[11px]"
                        >
                          <p className="text-cyan-300 font-semibold">{v.variantId}</p>
                          <p className="text-white">
                            {v.conversions}/{v.exposures} conv (
                            {v.conversionRatePct !== null ? `${v.conversionRatePct}%` : 'Insufficient sample'})
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  if (section === 'workbench') {
    const mdReport = buildMarkdownReport(report);
    const statusTone: Record<ServiceContractStatus, string> = {
      draft_unconfigured: 'bg-slate-800 text-slate-300 border-white/15',
      active: 'bg-lime-950/60 text-lime-300 border-lime-400/40',
      restored: 'bg-lime-950/60 text-lime-300 border-lime-400/40',
      notice_period: 'bg-amber-950/60 text-amber-200 border-amber-400/40',
      grace_period: 'bg-amber-950/70 text-amber-200 border-amber-500/45',
      suspended: 'bg-red-950/70 text-red-200 border-red-500/50',
    };

    return (
      <div className="space-y-5">
        {/* Service Agreement, Billing Ledger & Contractual Lifecycle Control */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-lime-400" />
                <span>Service Agreement, Payment Ledger &amp; Access Control</span>
              </h2>
              <p className="text-xs text-slate-400">
                Tracks agreed billing cycle, received payments, written notice, grace period, and passcode-gated suspension/restoration preserving all shop data.
              </p>
            </div>
            <span className={`px-2.5 py-1 rounded border font-mono text-[11px] uppercase ${statusTone[sc.serviceStatus]}`}>
              {sc.serviceStatus.replace('_', ' ')}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-3">
              <p className="text-[10px] text-slate-400">BILLING PERIOD</p>
              <p className="text-sm font-semibold text-white mt-0.5">{sc.billingPeriodLabel || '—'}</p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-3">
              <p className="text-[10px] text-slate-400">MONTHLY FEE</p>
              <p className="text-sm font-semibold text-white mt-0.5 tabular-nums">
                {formatMwk(sc.monthlyAmountMwk || 0)}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-3">
              <p className="text-[10px] text-slate-400">RECEIVED</p>
              <p className="text-sm font-semibold text-lime-300 mt-0.5 tabular-nums">
                {formatMwk(sc.paymentReceivedMwk || 0)}
              </p>
            </div>
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-3">
              <p className="text-[10px] text-slate-400">OUTSTANDING BALANCE</p>
              <p className={`text-sm font-semibold mt-0.5 tabular-nums ${(sc.outstandingBalanceMwk || 0) > 0 ? 'text-amber-300' : 'text-cyan-300'}`}>
                {formatMwk(sc.outstandingBalanceMwk || 0)}
              </p>
            </div>
          </div>

          {/* Contract Metadata Editor */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs border-t border-white/10 pt-4">
            <input
              type="text"
              value={contractRetainer}
              onChange={(e) => setContractRetainer(e.target.value)}
              placeholder="Monthly retainer label"
              className="rounded border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            />
            <input
              type="text"
              value={contractSla}
              onChange={(e) => setContractSla(e.target.value)}
              placeholder="Response SLA label"
              className="rounded border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            />
            <input
              type="text"
              value={billingPeriod}
              onChange={(e) => setBillingPeriod(e.target.value)}
              placeholder="Billing period (e.g. 2026-12)"
              className="rounded border border-white/15 bg-[#070A0D] px-3 py-2 text-white font-mono"
            />
            <input
              type="number"
              min={0}
              value={monthlyFeeMwk}
              onChange={(e) => setMonthlyFeeMwk(e.target.value)}
              placeholder="Monthly fee MWK"
              className="rounded border border-white/15 bg-[#070A0D] px-3 py-2 text-white font-mono"
            />
            <input
              type="date"
              value={nextDueDate}
              onChange={(e) => setNextDueDate(e.target.value)}
              className="rounded border border-white/15 bg-[#070A0D] px-3 py-2 text-white font-mono"
            />
            <select
              value={contractStatus}
              onChange={(e) => setContractStatus(e.target.value as 'draft_unconfigured' | 'active')}
              className="rounded border border-white/15 bg-[#070A0D] px-3 py-2 text-white"
            >
              <option value="draft_unconfigured">Draft / Unconfigured</option>
              <option value="active">Active Agreement</option>
            </select>
          </div>
          <button
            type="button"
            disabled={busyKey === 'save-contract'}
            onClick={() =>
              runAction('save-contract', async () => {
                await api.operatorUpdateServiceContract({
                  monthlyRetainerLabel: contractRetainer,
                  responseSlaLabel: contractSla,
                  agreementStatus: contractStatus,
                  billingPeriodLabel: billingPeriod,
                  monthlyAmountMwk: Number(monthlyFeeMwk) || 0,
                  nextDueDate,
                });
                onNotice('Updated service contract & billing terms.');
              })
            }
            className="px-4 py-2 rounded-lg bg-lime-400 text-[#070A0D] text-xs font-semibold hover:bg-lime-300 min-h-[38px]"
          >
            Save Agreement Terms
          </button>

          {/* Record Payment Form + Contractual Lifecycle Transitions */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-3 border-t border-white/10">
            <div className="rounded-lg border border-white/10 bg-[#070A0D] p-4 space-y-2.5 text-xs">
              <p className="font-semibold text-cyan-300">Record Received Payment</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  placeholder="Amount MWK"
                  className="rounded border border-white/15 bg-[#111821] px-3 py-2 text-white font-mono"
                />
                <input
                  type="text"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value)}
                  placeholder="Method (Bank / Airtel Money)"
                  className="rounded border border-white/15 bg-[#111821] px-3 py-2 text-white"
                />
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  placeholder="Payment reference"
                  className="rounded border border-white/15 bg-[#111821] px-3 py-2 text-white"
                />
                <input
                  type="text"
                  value={payNote}
                  onChange={(e) => setPayNote(e.target.value)}
                  placeholder="Note"
                  className="rounded border border-white/15 bg-[#111821] px-3 py-2 text-white"
                />
              </div>
              <button
                type="button"
                disabled={busyKey === 'rec-pay'}
                onClick={() =>
                  runAction('rec-pay', async () => {
                    await api.operatorRecordServicePayment({
                      amountMwk: Number(payAmount),
                      method: payMethod,
                      reference: payRef,
                      billingPeriod,
                      note: payNote,
                    });
                    setPayAmount('');
                    setPayRef('');
                    setPayNote('');
                    onNotice('Recorded payment into service ledger.');
                  })
                }
                className="px-3.5 py-2 rounded-lg bg-cyan-400 text-[#070A0D] font-semibold text-xs hover:bg-cyan-300"
              >
                Record Payment
              </button>
              {sc.paymentHistory?.length > 0 && (
                <div className="space-y-1 max-h-28 overflow-y-auto pt-2 border-t border-white/10 font-mono text-[11px]">
                  {sc.paymentHistory.slice(0, 6).map((p) => (
                    <p key={p.id} className="text-slate-300">
                      {new Date(p.recordedAt).toLocaleDateString()} · {formatMwk(p.amountMwk)} · {p.method}
                      {p.reference ? ` (${p.reference})` : ''}
                    </p>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-lg border border-amber-400/25 bg-[#070A0D] p-4 space-y-2.5 text-xs">
              <p className="font-semibold text-amber-200">Contractual Status Lifecycle (Gated)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={targetServiceStatus}
                  onChange={(e) => setTargetServiceStatus(e.target.value as typeof targetServiceStatus)}
                  className="rounded border border-white/15 bg-[#111821] px-3 py-2 text-white"
                >
                  <option value="active">Active</option>
                  <option value="notice_period">Issue Written Notice</option>
                  <option value="grace_period">Start Grace Period</option>
                  <option value="suspended">Suspend Ordering (Requires Notice + Grace + Passcode)</option>
                  <option value="restored">Restore Full Service (Preserves Data)</option>
                </select>
                <input
                  type="text"
                  value={noticeMethod}
                  onChange={(e) => setNoticeMethod(e.target.value)}
                  placeholder="Notice method"
                  className="rounded border border-white/15 bg-[#111821] px-3 py-2 text-white"
                />
                <input
                  type="date"
                  value={graceEndsAt}
                  onChange={(e) => setGraceEndsAt(e.target.value)}
                  placeholder="Grace period end date"
                  className="rounded border border-white/15 bg-[#111821] px-3 py-2 text-white font-mono"
                />
                <input
                  type="password"
                  value={transitionPasscode}
                  onChange={(e) => setTransitionPasscode(e.target.value)}
                  placeholder="Passcode (required for suspend)"
                  className="rounded border border-white/15 bg-[#111821] px-3 py-2 text-white"
                />
              </div>
              <input
                type="text"
                value={transitionReason}
                onChange={(e) => setTransitionReason(e.target.value)}
                placeholder="Written contractual reason..."
                className="w-full rounded border border-white/15 bg-[#111821] px-3 py-2 text-white"
              />
              <button
                type="button"
                disabled={busyKey === 'sc-trans'}
                onClick={() =>
                  runAction('sc-trans', async () => {
                    await api.operatorTransitionServiceContract({
                      nextStatus: targetServiceStatus,
                      reason: transitionReason,
                      noticeMethod,
                      gracePeriodEndsAt: graceEndsAt,
                      currentPasscode: transitionPasscode,
                    });
                    setTransitionReason('');
                    setTransitionPasscode('');
                    onNotice(`Service status transitioned to ${targetServiceStatus}.`);
                  })
                }
                className="px-3.5 py-2 rounded-lg border border-amber-400/45 text-amber-200 hover:bg-amber-950/50 font-semibold text-xs"
              >
                Apply Contractual Transition
              </button>
              {sc.noticeSentAt && (
                <p className="text-[11px] font-mono text-slate-400">
                  Notice recorded: {new Date(sc.noticeSentAt).toLocaleDateString()} · Grace ends: {sc.gracePeriodEndsAt || 'unset'}
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Monthly Service Report Generator */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-white flex items-center gap-2">
                <FileText className="w-4 h-4 text-cyan-300" />
                <span>Monthly Service Report Generator</span>
              </h2>
              <p className="text-xs text-slate-400">
                Verified availability, backups, releases, engineering hours, billing, and observed orders.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  runAction('refresh-report', async () => {
                    const res = await api.operatorGetMonthlyReport(30);
                    setReport(res.report);
                    onNotice('Regenerated 30-day Monthly Service Report.');
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-lime-400 text-[#070A0D] text-xs font-semibold"
              >
                Refresh Report
              </button>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(mdReport);
                  onNotice('Copied Markdown report to clipboard.');
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/15 text-xs hover:bg-white/10"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy Markdown</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `triple-f-service-report-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-white/15 text-xs hover:bg-white/10"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download JSON</span>
              </button>
            </div>
          </div>

          <pre className="rounded-lg border border-white/10 bg-[#070A0D] p-4 text-[11px] font-mono text-slate-300 overflow-x-auto whitespace-pre-wrap leading-relaxed">
            {mdReport}
          </pre>
        </div>

        {/* Incidents & Engineering Tasks */}
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
          <h2 className="text-base font-semibold text-white">
            Incidents ({data.incidents.length}) &amp; Tasks ({data.tasks.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
            <input
              type="text"
              value={incTitle}
              onChange={(e) => setIncTitle(e.target.value)}
              placeholder="Log incident title..."
              className="rounded border border-white/15 bg-[#070A0D] px-2.5 py-2 text-white sm:col-span-2"
            />
            <select
              value={incSeverity}
              onChange={(e) => setIncSeverity(e.target.value as typeof incSeverity)}
              className="rounded border border-white/15 bg-[#070A0D] px-2.5 py-2 text-white"
            >
              <option value="critical">Critical</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </div>
          <div className="flex gap-2 text-xs">
            <input
              type="text"
              value={incSummary}
              onChange={(e) => setIncSummary(e.target.value)}
              placeholder="Incident summary..."
              className="flex-1 rounded border border-white/15 bg-[#070A0D] px-2.5 py-2 text-white"
            />
            <button
              type="button"
              onClick={() =>
                runAction('inc-add', async () => {
                  await api.operatorCreateIncident({
                    title: incTitle,
                    severity: incSeverity,
                    summary: incSummary,
                  });
                  setIncTitle('');
                  setIncSummary('');
                  onNotice('Logged incident.');
                })
              }
              className="px-3 py-2 rounded bg-white/15 hover:bg-white/25 text-white font-semibold"
            >
              Log Incident
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs pt-2 border-t border-white/10">
            <input
              type="text"
              value={taskTitle}
              onChange={(e) => setTaskTitle(e.target.value)}
              placeholder="New task / bug title..."
              className="rounded border border-white/15 bg-[#070A0D] px-2.5 py-2 text-white sm:col-span-2"
            />
            <select
              value={taskKind}
              onChange={(e) => setTaskKind(e.target.value as typeof taskKind)}
              className="rounded border border-white/15 bg-[#070A0D] px-2.5 py-2 text-white"
            >
              <option value="improvement">Improvement</option>
              <option value="bug">Bug</option>
              <option value="task">Task</option>
              <option value="maintenance_schedule">Maintenance</option>
            </select>
            <input
              type="number"
              min={0}
              step={0.5}
              value={taskHours}
              onChange={(e) => setTaskHours(e.target.value)}
              placeholder="Hours"
              className="rounded border border-white/15 bg-[#070A0D] px-2.5 py-2 text-white"
            />
          </div>
          <button
            type="button"
            onClick={() =>
              runAction('task-add', async () => {
                await api.operatorCreateTask({
                  kind: taskKind,
                  title: taskTitle,
                  hoursLogged: Number(taskHours) || 0,
                });
                setTaskTitle('');
                onNotice('Added workbench task.');
              })
            }
            className="px-3 py-1.5 rounded bg-lime-400 text-[#070A0D] text-xs font-semibold"
          >
            Add Workbench Task
          </button>

          {(data.incidents.length > 0 || data.tasks.length > 0) && (
            <div className="space-y-1.5 pt-2 max-h-44 overflow-y-auto text-xs">
              {data.incidents.map((inc) => (
                <div
                  key={inc.id}
                  className="rounded border border-white/10 bg-[#070A0D] px-3 py-1.5 flex items-center justify-between gap-2"
                >
                  <span>
                    [INC/{inc.severity}] {inc.title} ({inc.status})
                  </span>
                  {inc.status !== 'resolved' && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(`inc-res-${inc.id}`, async () => {
                          await api.operatorUpdateIncident(inc.id, { status: 'resolved' });
                          onNotice('Incident marked resolved.');
                        })
                      }
                      className="text-[11px] text-lime-300 underline"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              ))}
              {data.tasks.map((t) => (
                <div
                  key={t.id}
                  className="rounded border border-white/10 bg-[#070A0D] px-3 py-1.5 flex items-center justify-between gap-2"
                >
                  <span>
                    [{t.kind}] {t.title} · {t.hoursLogged}h ({t.status})
                  </span>
                  {t.status !== 'done' && (
                    <button
                      type="button"
                      onClick={() =>
                        runAction(`task-done-${t.id}`, async () => {
                          await api.operatorUpdateTask(t.id, { status: 'done' });
                          onNotice('Task completed.');
                        })
                      }
                      className="text-[11px] text-cyan-300 underline"
                    >
                      Mark Done
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Business Telemetry (section === 'telemetry')
  const { overview, funnel, topProducts, zeroResultQueries, corridors, atRiskCustomersCount } =
    data.businessSummary;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-4 space-y-1">
          <p className="text-[11px] font-mono text-slate-400 uppercase">Total Orders</p>
          <p className="text-2xl font-semibold text-white font-mono tabular-nums">
            {overview.totalOrders}
          </p>
          <p className="text-[11px] text-lime-300">{formatMwk(overview.totalRevenueAllMwk)}</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-4 space-y-1">
          <p className="text-[11px] font-mono text-slate-400 uppercase">WhatsApp Handoffs</p>
          <p className="text-2xl font-semibold text-white font-mono tabular-nums">
            {funnel.whatsappCheckouts}
          </p>
          <p className="text-[11px] text-slate-400">{funnel.visits} tracked visits</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-4 space-y-1">
          <p className="text-[11px] font-mono text-slate-400 uppercase">At-Risk Repeat Customers</p>
          <p className="text-2xl font-semibold text-white font-mono tabular-nums">
            {atRiskCustomersCount}
          </p>
          <p className="text-[11px] text-slate-400">Tracked anonymously in RET-04</p>
        </div>
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-4 space-y-1">
          <p className="text-[11px] font-mono text-slate-400 uppercase">Review Queue</p>
          <p className="text-2xl font-semibold text-white font-mono tabular-nums">
            {data.reviewQueue.length}
          </p>
          <p className="text-[11px] text-slate-400">Anti-nagging suppressed &amp; eligible</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-cyan-300" />
            <span>Zero-Result Search Demand Gaps</span>
          </h2>
          {zeroResultQueries.length === 0 ? (
            <p className="text-xs text-slate-400">No missed search queries recorded yet.</p>
          ) : (
            <div className="space-y-1.5 text-xs">
              {zeroResultQueries.slice(0, 10).map((q) => (
                <div
                  key={q.query}
                  className="flex items-center justify-between rounded border border-white/10 bg-[#070A0D] px-3 py-2"
                >
                  <span className="text-white">“{q.query}”</span>
                  <span className="font-mono text-lime-300">{q.count}×</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-white/10 bg-[#0C1116] p-5 space-y-3">
          <h2 className="text-base font-semibold text-white flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-lime-400" />
            <span>Top Performers &amp; Delivery Corridors</span>
          </h2>
          <div className="space-y-2 text-xs">
            {topProducts.slice(0, 5).map((p) => (
              <div
                key={p.productId}
                className="flex items-center justify-between rounded border border-white/10 bg-[#070A0D] px-3 py-2"
              >
                <span className="text-white">{p.productName}</span>
                <span className="font-mono text-cyan-300">
                  {p.unitsSold} sold · {formatMwk(p.revenueMwk)}
                </span>
              </div>
            ))}
            {corridors.map((c) => (
              <div
                key={c.corridorName}
                className="flex items-center justify-between rounded border border-white/10 bg-[#070A0D] px-3 py-2"
              >
                <span className="text-slate-300">{c.corridorName}</span>
                <span className="font-mono text-white">
                  {c.activeOrders} active · {formatMwk(c.totalMwk)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
