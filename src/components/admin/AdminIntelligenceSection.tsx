import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Activity,
  ArrowUpRight,
  Bell,
  BrainCircuit,
  Check,
  CloudRain,
  Compass,
  Cpu,
  Download,
  Pin,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sprout,
  Sun,
  Truck,
  Users,
} from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import { downloadCsv } from '../../lib/csv';
import type {
  AdminRole,
  IntelligenceInsight,
  IntelligenceOverrideConfig,
  ManagementAnalytics,
  Product,
  ProductFollowRecord,
} from '../../types';
import type { AdminSection } from './AdminOverviewSection';

interface AdminIntelligenceSectionProps {
  analytics: ManagementAnalytics;
  products: Product[];
  productFollows: ProductFollowRecord[];
  intelligenceConfig?: IntelligenceOverrideConfig;
  isDemoMode?: boolean;
  role: AdminRole;
  onRefresh: () => Promise<void>;
  onNavigate: (section: AdminSection, orderIds?: string[]) => void;
}

type LabTab =
  | 'briefing'
  | 'acquisition_discovery'
  | 'retention_agri'
  | 'operations_controls'
  | 'registry';

const LAB_TABS: { key: LabTab; label: string }[] = [
  { key: 'briefing', label: 'Briefing & Co-Pilot' },
  { key: 'acquisition_discovery', label: 'Acquisition & Basket' },
  { key: 'retention_agri', label: 'Retention & Agriculture' },
  { key: 'operations_controls', label: 'Operations & Controls' },
  { key: 'registry', label: '14-Point Registry' },
];

const SUGGESTED_QUESTIONS = [
  'What needs management attention first today across orders, stock, and revenue?',
  'Which products generated the most revenue and which are slow-moving?',
  'What do zero-result searches and basket removals tell us right now?',
  'Which Lilongwe delivery corridors have active orders or fulfilment risks?',
  'What is our repeat customer hazard rate and seasonal harvest demand outlook?',
];

export function AdminIntelligenceSection({
  analytics,
  products,
  productFollows,
  intelligenceConfig,
  isDemoMode = false,
  role,
  onRefresh,
  onNavigate,
}: AdminIntelligenceSectionProps) {
  const [activeTab, setActiveTab] = useState<LabTab>('briefing');
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState<
    { question: string; answer: IntelligenceInsight }[]
  >([]);
  const [error, setError] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);
  const [configFeedback, setConfigFeedback] = useState('');
  const [notifyingId, setNotifyingId] = useState<string | null>(null);
  const [decidingActionId, setDecidingActionId] = useState<string | null>(null);
  const [registryFilter, setRegistryFilter] = useState<'all' | 'SHIP NOW' | 'SHIP AFTER DATA'>('all');

  const omegaLab = analytics.omegaLab;
  const activeConfig: IntelligenceOverrideConfig = intelligenceConfig ||
    omegaLab?.intelligenceConfig || {
      smartRankingEnabled: true,
      basketRecommendationsEnabled: true,
      pinnedProductIds: [],
      suppressedProductIds: [],
      updatedAt: '',
    };

  const canModifyGovernance = role === 'owner' || role === 'manager';

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const submitQuestion = async (text: string) => {
    const clean = text.trim();
    if (clean.length < 3) return;
    setAsking(true);
    setError('');
    try {
      const res = await api.askIntelligence(clean, isDemoMode);
      setQaHistory((prev) => [{ question: clean, answer: res.answer }, ...prev]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to query intelligence engine.');
    } finally {
      setAsking(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitQuestion(question);
  };

  const handleUpdateConfig = async (patch: Partial<IntelligenceOverrideConfig>, msg: string) => {
    if (!canModifyGovernance) return;
    setSavingConfig(true);
    setConfigFeedback('');
    setError('');
    try {
      await api.updateIntelligenceConfig(patch);
      await onRefresh();
      setConfigFeedback(msg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update governance setting.');
    } finally {
      setSavingConfig(false);
    }
  };

  const toggleProductPin = (productId: string) => {
    const exists = activeConfig.pinnedProductIds.includes(productId);
    const nextPinned = exists
      ? activeConfig.pinnedProductIds.filter((id) => id !== productId)
      : [...activeConfig.pinnedProductIds, productId];
    const nextSuppressed = activeConfig.suppressedProductIds.filter((id) => id !== productId);
    handleUpdateConfig(
      { pinnedProductIds: nextPinned, suppressedProductIds: nextSuppressed },
      exists ? 'Removed product pin.' : 'Pinned product to top Farm Priority slots.'
    );
  };

  const toggleProductSuppress = (productId: string) => {
    const exists = activeConfig.suppressedProductIds.includes(productId);
    const nextSuppressed = exists
      ? activeConfig.suppressedProductIds.filter((id) => id !== productId)
      : [...activeConfig.suppressedProductIds, productId];
    const nextPinned = activeConfig.pinnedProductIds.filter((id) => id !== productId);
    handleUpdateConfig(
      { suppressedProductIds: nextSuppressed, pinnedProductIds: nextPinned },
      exists
        ? 'Restored product to recommendation engine.'
        : 'Suppressed product from automated recommendations.'
    );
  };

  const handleMarkFollowNotified = async (followId: string) => {
    setNotifyingId(followId);
    setError('');
    try {
      await api.updateProductFollow(followId, 'notified');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update waitlist entry.');
    } finally {
      setNotifyingId(null);
    }
  };

  const filteredRegistry = useMemo(() => {
    const list = omegaLab?.algorithmRegistry || [];
    if (registryFilter === 'all') return list;
    return list.filter((item) => item.readiness === registryFilter);
  }, [omegaLab?.algorithmRegistry, registryFilter]);

  const handleExportIntelligenceCsv = () => {
    const rows: (string | number | boolean | null)[][] = [];
    for (const ins of analytics.insights) {
      rows.push(['Insight', ins.topic, ins.confidence, ins.observation, ins.evidence, ins.recommendedAction]);
    }
    for (const seg of omegaLab?.retention.rfmSegments || []) {
      rows.push([
        'RFM Segment',
        seg.segment,
        `${seg.count} customers`,
        `Total spend ${formatMwk(seg.totalMwk)}`,
        omegaLab?.retention.rfmThresholdsNote || '',
        '',
      ]);
    }
    for (const rule of omegaLab?.discovery.marketBasketRules || []) {
      rows.push([
        'Market Basket Rule',
        `${rule.productAName} -> ${rule.productBName}`,
        `Support ${rule.supportPct}%`,
        `Confidence ${rule.confidencePct}%`,
        `Lift ${rule.lift.toFixed(2)}`,
        '',
      ]);
    }
    downloadCsv(
      `triple-f-intelligence-${analytics.period}.csv`,
      ['Type', 'Subject', 'Metric / Confidence', 'Observation', 'Evidence / Thresholds', 'Recommended Action'],
      rows
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0A6234]">
            Triple F 2.0 · 7-Division Intelligence Lab
          </p>
          <h2 className="font-display text-2xl font-semibold text-[#18291F]">
            Intelligence Lab &amp; Executive Co-Pilot
          </h2>
          <p className="text-xs text-[#4D6254]">
            Grounded operational analytics, agricultural forecasting, route corridor planning, and algorithm governance built directly from Triple F records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {LAB_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap min-h-[38px] ${
                activeTab === tab.key
                  ? 'bg-[#0A6234] text-white border-[#0A6234]'
                  : 'bg-white text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleExportIntelligenceCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA] min-h-[38px]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {/* TAB 1: TRIPLE F PULSE ORCHESTRATOR + DAILY BRIEFING + GROUNDED CO-PILOT */}
      {activeTab === 'briefing' && (
        <div className="space-y-6">
          {omegaLab && omegaLab.pulseActions && omegaLab.pulseActions.length > 0 && (
            <div className="rounded-2xl border border-[#0A6234]/25 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#D8E1D3]">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0A6234]">
                    Triple F Pulse · Decision Orchestrator
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[#18291F]">
                    Prioritized Operational &amp; Commercial Actions ({omegaLab.pulseActions.length})
                  </h3>
                </div>
                <span className="text-[11px] font-mono px-2.5 py-1 rounded bg-[#EEF2EA] text-[#045D2B]">
                  {omegaLab.pulseActions.filter((a) => a.approvalState === 'proposed').length} awaiting decision
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                {omegaLab.pulseActions.map((act) => (
                  <div
                    key={act.id}
                    className="rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] p-4 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-sm font-semibold text-[#18291F]">
                          {act.title}
                        </p>
                        <p className="text-[11px] font-mono text-[#4D6254]">
                          {act.evidenceWindow} · Confidence: {act.confidence} · Role: {act.responsibleRole}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-white border border-[#D8E1D3] text-[#045D2B] font-mono text-[10px] uppercase font-semibold shrink-0">
                        {act.approvalState}
                      </span>
                    </div>

                    <p className="text-[#18291F]">
                      <strong>Detected:</strong> {act.detected}
                    </p>
                    <p className="text-[#4D6254]">
                      <strong>Why it matters:</strong> {act.whyItMatters}
                    </p>
                    <p className="text-[#4D6254]">
                      <strong>Estimated impact:</strong> {act.estimatedImpact}
                    </p>
                    <p className="text-[#045D2B] font-medium">
                      <strong>Recommended action:</strong> {act.recommendedAction}
                    </p>
                    <p className="text-[11px] text-[#4D6254]">
                      <strong>Approval required:</strong> {act.approvalRequired ? 'Yes' : 'No'} ·{' '}
                      <strong>Outcome metric:</strong> {act.outcomeMeasurement}
                    </p>

                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        disabled={decidingActionId === act.id || act.approvalState === 'approved'}
                        onClick={async () => {
                          setDecidingActionId(act.id);
                          try {
                            await api.decidePulseAction(act.id, { status: 'approved' });
                            await onRefresh();
                          } finally {
                            setDecidingActionId(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] disabled:opacity-50"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={decidingActionId === act.id || act.approvalState === 'executed'}
                        onClick={async () => {
                          setDecidingActionId(act.id);
                          try {
                            await api.decidePulseAction(act.id, { status: 'executed' });
                            await onRefresh();
                          } finally {
                            setDecidingActionId(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-[#045D2B] bg-white text-[#045D2B] font-semibold hover:bg-[#EEF2EA] disabled:opacity-50"
                      >
                        Mark Executed
                      </button>
                      <button
                        type="button"
                        disabled={decidingActionId === act.id || act.approvalState === 'rejected'}
                        onClick={async () => {
                          setDecidingActionId(act.id);
                          try {
                            await api.decidePulseAction(act.id, { status: 'rejected' });
                            await onRefresh();
                          } finally {
                            setDecidingActionId(null);
                          }
                        }}
                        className="px-2.5 py-1 rounded-lg border border-red-200 bg-white text-red-700 font-semibold hover:bg-red-50 disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onNavigate(
                            act.targetSection === 'intelligence' ? 'overview' : act.targetSection,
                            act.relatedOrderIds.length > 0 ? act.relatedOrderIds : undefined
                          )
                        }
                        className="ml-auto inline-flex items-center gap-1 text-[#045D2B] font-semibold hover:underline"
                      >
                        <span>Open {act.targetSection}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {omegaLab && omegaLab.dataQualityFlags && omegaLab.dataQualityFlags.length > 0 && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-2 text-xs text-amber-950">
              <p className="font-semibold">Data Quality &amp; Integrity Checks</p>
              <div className="space-y-1.5">
                {omegaLab.dataQualityFlags.map((flag) => (
                  <div
                    key={flag.id}
                    className="flex flex-wrap items-center justify-between gap-2 bg-white/80 border border-amber-200 rounded-xl px-3 py-2"
                  >
                    <span>
                      <strong className="uppercase font-mono text-[10px] mr-1.5">
                        [{flag.severity}]
                      </strong>
                      {flag.message}
                    </span>
                    <span className="text-[11px] text-[#045D2B] font-medium">
                      {flag.remediationAction}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {omegaLab && (
            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#D8E1D3]">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0A6234]">
                    Daily Executive Briefing
                  </p>
                  <h3 className="font-display text-lg font-semibold text-[#18291F]">
                    {omegaLab.dailyBriefing.headline}
                  </h3>
                </div>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-mono shrink-0">
                  <Activity className="w-3.5 h-3.5 text-[#0A6234]" aria-hidden="true" />
                  <span>
                    Revenue Z-Score:{' '}
                    {omegaLab.dailyBriefing.anomalyZScore !== null
                      ? omegaLab.dailyBriefing.anomalyZScore.toFixed(2)
                      : 'N/A'}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                      omegaLab.dailyBriefing.anomalyStatus === 'Spike'
                        ? 'bg-[#EEF2EA] text-[#0A6234]'
                        : omegaLab.dailyBriefing.anomalyStatus === 'Drop'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-white text-[#4D6254]'
                    }`}
                  >
                    {omegaLab.dailyBriefing.anomalyStatus}
                  </span>
                </div>
              </div>

              <p className="text-xs text-[#4D6254]">{omegaLab.dailyBriefing.anomalyDetail}</p>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                <div className="rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] p-3.5 space-y-2">
                  <p className="font-semibold text-[#0A6234]">Today&apos;s Highlights</p>
                  <ul className="space-y-1.5 text-[#18291F]">
                    {omegaLab.dailyBriefing.highlights.map((h, i) => (
                      <li key={i}>• {h}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 space-y-2">
                  <p className="font-semibold text-amber-900">Operational Risks</p>
                  <ul className="space-y-1.5 text-amber-950">
                    {omegaLab.dailyBriefing.risks.map((r, i) => (
                      <li key={i}>• {r}</li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-[#D8E1D3] bg-[#EEF2EA]/70 p-3.5 space-y-2">
                  <p className="font-semibold text-[#0A6234]">Commercial Opportunities</p>
                  <ul className="space-y-1.5 text-[#18291F]">
                    {omegaLab.dailyBriefing.opportunities.map((o, i) => (
                      <li key={i}>• {o}</li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          )}

          {/* Grounded Gemini / Deterministic Analyst Co-Pilot */}
          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BrainCircuit className="w-5 h-5 text-[#0A6234]" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-base font-semibold text-[#18291F]">
                    Ask the Grounded Farm Business Analyst
                  </h3>
                  <p className="text-[11px] text-[#4D6254]">
                    Uses verified JSON telemetry with Gemini synthesis when configured, or deterministic synthesis offline. Never fabricates numbers.
                  </p>
                </div>
              </div>
            </div>

            <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Ask about top products, Lilongwe zones, margins, customer hazard, or search gaps..."
                className="flex-1 px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#0A6234]"
              />
              <button
                type="submit"
                disabled={asking || question.trim().length < 3}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0B8D36] text-white text-xs font-semibold hover:bg-[#0A6234] disabled:opacity-60 min-h-[42px]"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{asking ? 'Analysing...' : 'Ask Analyst'}</span>
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => submitQuestion(q)}
                  className="text-[11px] px-2.5 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-[#0A6234] hover:bg-[#EEF2EA] text-left"
                >
                  {q}
                </button>
              ))}
            </div>

            {qaHistory.length > 0 && (
              <div className="space-y-3 pt-2">
                {qaHistory.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-[#0B8D36]/30 bg-[#EEF2EA]/55 p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#0A6234]">Q: {item.question}</p>
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-[#D8E1D3] text-[#0A6234]">
                          Mode: {item.answer.analysisMode === 'gemini' ? 'Gemini Grounded' : 'Deterministic'}
                        </span>
                        <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-white border border-[#D8E1D3] text-[#18291F]">
                          {item.answer.confidence}
                        </span>
                      </div>
                    </div>
                    {item.answer.fallbackReason && (
                      <p className="text-[11px] text-[#4D6254]">
                        Note: {item.answer.fallbackReason}
                      </p>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[#18291F]">
                      <p>
                        <strong>Observation:</strong> {item.answer.observation}
                      </p>
                      <p>
                        <strong>Evidence:</strong> {item.answer.evidence}
                      </p>
                      <p>
                        <strong>Implication:</strong> {item.answer.implication}
                      </p>
                      <p className="text-[#0A6234]">
                        <strong>Recommended Action:</strong> {item.answer.recommendedAction}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Structured Period Insights */}
          <div className="space-y-3">
            <h3 className="font-display text-lg font-semibold text-[#18291F]">
              Structured Period Insights ({analytics.period})
            </h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {analytics.insights.map((ins) => (
                <div
                  key={ins.id}
                  className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-2.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#D8E1D3]">
                    <h4 className="font-display text-sm font-semibold text-[#0A6234]">
                      {ins.topic}
                    </h4>
                    <span className="px-2 py-0.5 rounded bg-[#EEF2EA] text-[#18291F] font-mono text-[11px]">
                      {ins.confidence} · {ins.reportingPeriod}
                    </span>
                  </div>
                  <p className="text-[#18291F]">
                    <strong>Observation:</strong> {ins.observation}
                  </p>
                  <p className="text-[#4D6254]">
                    <strong>Evidence:</strong> {ins.evidence}
                  </p>
                  <p className="text-[#4D6254]">
                    <strong>Implication:</strong> {ins.implication}
                  </p>
                  <p className="text-[#0A6234] font-medium pt-1">
                    <strong>Recommended Action:</strong> {ins.recommendedAction}
                  </p>
                </div>
              ))}
            </div>
          </div>

          {/* Prioritised Management Alerts */}
          <div className="rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#D8E1D3] bg-[#EEF2EA]/70">
              <h3 className="font-display text-base font-semibold text-[#18291F]">
                Prioritised Management Alerts ({analytics.alerts.length})
              </h3>
            </div>
            <div className="divide-y divide-[#D8E1D3]">
              {analytics.alerts.map((alert) => (
                <div
                  key={alert.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-[#18291F]">
                      [{alert.severity.toUpperCase()}] {alert.title}
                    </p>
                    <p className="text-[#4D6254]">{alert.whyItMatters}</p>
                    <p className="text-[#0A6234] font-medium">
                      Action: {alert.recommendedAction}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate(
                        alert.targetSection as AdminSection,
                        alert.relatedOrderIds.length > 0 ? alert.relatedOrderIds : undefined
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-semibold text-[#0A6234] hover:bg-[#EEF2EA] shrink-0 self-start sm:self-center"
                  >
                    <span>Open {alert.targetSection}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: DIVISIONS 1, 2 & 3 — ACQUISITION, DISCOVERY & CONVERSION */}
      {activeTab === 'acquisition_discovery' && omegaLab && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-[#0A6234]">
                <Compass className="w-4 h-4" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold">
                  Div 1 · Session Intent Scoring
                </h3>
              </div>
              <p className="font-mono tabular-nums text-2xl font-semibold text-[#18291F]">
                {omegaLab.acquisition.highIntentSessions} high-intent sessions
              </p>
              <div className="space-y-1.5 pt-2 border-t border-[#D8E1D3]">
                {omegaLab.acquisition.intentDistribution.map((tier) => (
                  <div key={tier.tier} className="flex items-center justify-between">
                    <span className="text-[#4D6254]">{tier.tier} Intent</span>
                    <span className="font-mono tabular-nums font-semibold text-[#18291F]">
                      {tier.sessions}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-[#0A6234] pt-2 border-t border-[#D8E1D3]">
                Zone Signal: {omegaLab.acquisition.topZoneOpportunity}
              </p>
            </div>

            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <h3 className="font-display text-sm font-semibold text-[#0A6234]">
                Div 1 · Traffic Channel Attribution
              </h3>
              {omegaLab.acquisition.channelBreakdown.length === 0 ? (
                <p className="text-[#4D6254]">No first-party channel sessions recorded yet.</p>
              ) : (
                <div className="divide-y divide-[#D8E1D3]">
                  {omegaLab.acquisition.channelBreakdown.map((ch) => (
                    <div key={ch.channel} className="py-2 flex items-center justify-between">
                      <span className="font-medium text-[#18291F]">{ch.channel}</span>
                      <span className="font-mono tabular-nums text-[#4D6254]">
                        {ch.sessions} sess · {ch.checkouts} checkouts
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <h3 className="font-display text-sm font-semibold text-[#0A6234]">
                Div 3 · Basket Friction &amp; Bandit Readiness
              </h3>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-[#F8F7F2] border border-[#D8E1D3] p-2">
                  <p className="font-mono tabular-nums text-base font-semibold text-[#18291F]">
                    {omegaLab.conversion.removeFromCartCount}
                  </p>
                  <p className="text-[10px] text-[#4D6254]">Removals</p>
                </div>
                <div className="rounded-lg bg-[#F8F7F2] border border-[#D8E1D3] p-2">
                  <p className="font-mono tabular-nums text-base font-semibold text-[#045D2B]">
                    None
                  </p>
                  <p className="text-[10px] text-[#4D6254]">Min Spend</p>
                </div>
                <div className="rounded-lg bg-[#F8F7F2] border border-[#D8E1D3] p-2">
                  <p className="font-mono tabular-nums text-base font-semibold text-[#045D2B]">
                    MWK 0
                  </p>
                  <p className="text-[10px] text-[#4D6254]">Free Delivery</p>
                </div>
              </div>

              <div className="pt-2 border-t border-[#D8E1D3] space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#18291F]">Campaign Thompson Bandit</span>
                  <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                    {omegaLab.conversion.banditReadiness}
                  </span>
                </div>
                {omegaLab.conversion.campaignPosteriors.length === 0 ? (
                  <p className="text-[#4D6254]">No campaigns evaluated yet.</p>
                ) : (
                  omegaLab.conversion.campaignPosteriors.map((cp) => (
                    <div key={cp.code} className="flex items-center justify-between text-[11px]">
                      <span className="truncate">{cp.name}</span>
                      <span className="font-mono tabular-nums text-[#4D6254]">
                        {cp.successes}/{cp.trials}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <h3 className="font-display text-sm font-semibold text-[#0A6234]">
                Div 2 · Search Queries &amp; Zero-Result Unmet Demand
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="font-semibold text-[#18291F] mb-2">Top Search Queries</p>
                  {omegaLab.discovery.topSearchQueries.length === 0 ? (
                    <p className="text-[#4D6254]">No searches logged yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {omegaLab.discovery.topSearchQueries.map((sq) => (
                        <div
                          key={sq.query}
                          className="flex justify-between px-2.5 py-1.5 rounded bg-[#F8F7F2] border border-[#D8E1D3]"
                        >
                          <span className="truncate">{sq.query}</span>
                          <span className="font-mono tabular-nums font-semibold">{sq.count}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <p className="font-semibold text-amber-900 mb-2">Zero-Result Gaps</p>
                  {omegaLab.discovery.zeroResultQueries.length === 0 ? (
                    <p className="text-[#4D6254]">No unmet search queries recorded.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {omegaLab.discovery.zeroResultQueries.map((zq) => (
                        <div
                          key={zq.query}
                          className="flex justify-between px-2.5 py-1.5 rounded bg-amber-50 border border-amber-200"
                        >
                          <span className="truncate text-amber-950">{zq.query}</span>
                          <span className="font-mono tabular-nums font-semibold text-amber-900">
                            {zq.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <h3 className="font-display text-sm font-semibold text-[#0A6234]">
                Div 2 · Basket Co-Occurrence Pairs (Jaccard &amp; Lift)
              </h3>
              {omegaLab.discovery.topCooccurrencePairs.length === 0 ? (
                <p className="text-[#4D6254]">
                  No multi-item order pairs yet. Hybrid cold-start pairing uses complementary Plant &amp; Animal categories.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {omegaLab.discovery.topCooccurrencePairs.map((pair, idx) => {
                    const barPct = Math.max(8, Math.min(100, Math.round(pair.jaccard * 100)));
                    return (
                      <div key={idx} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#18291F] truncate">
                            {pair.productAName} + {pair.productBName}
                          </span>
                          <span className="font-mono tabular-nums text-[#4D6254] shrink-0">
                            {pair.coCount}x · J={pair.jaccard.toFixed(2)}
                            {pair.lift !== null ? ` · Lift=${pair.lift.toFixed(2)}` : ''}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-[#EEF2EA] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#0A8830]"
                            style={{ width: `${barPct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Market Basket Analysis Rules (Support, Confidence, Lift) */}
          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-semibold text-[#0A6234]">
                Div 2 · Market Basket Association Rules (Support · Confidence · Lift)
              </h3>
              <span className="text-[11px] text-[#4D6254]">
                A → B affinity across recorded baskets
              </span>
            </div>
            {(omegaLab.discovery.marketBasketRules || []).length === 0 ? (
              <p className="text-[#4D6254]">
                Market basket association rules compute automatically once orders contain multi-item pairings.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-[#EEF2EA] text-[#18291F]">
                    <tr>
                      <th className="py-2 px-3">Antecedent (If Bought)</th>
                      <th className="py-2 px-3">Consequent (Also Bought)</th>
                      <th className="py-2 px-3 text-right">Support</th>
                      <th className="py-2 px-3 text-right">Confidence</th>
                      <th className="py-2 px-3 text-right">Lift</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D8E1D3]">
                    {(omegaLab.discovery.marketBasketRules || []).map((rule, idx) => (
                      <tr key={idx} className="hover:bg-[#F8F7F2]">
                        <td className="py-2 px-3 font-medium text-[#18291F]">{rule.productAName}</td>
                        <td className="py-2 px-3 font-medium text-[#045D2B]">{rule.productBName}</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{rule.supportPct}%</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums">{rule.confidencePct}%</td>
                        <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold text-[#045D2B]">
                          {rule.lift.toFixed(2)}×
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: DIVISIONS 4 & 5 — RETENTION, WEATHER, CROSTON SBA & WAITLIST */}
      {activeTab === 'retention_agri' && omegaLab && (
        <div className="space-y-6">
          {/* Div 4 Retention */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[#0A6234]">
                  <Users className="w-4 h-4" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold">
                    Div 4 · Empirical RFM Segments &amp; BG/NBD Gate
                  </h3>
                </div>
                <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#EEF2EA] text-[#0A6234]">
                  BG/NBD: {omegaLab.retention.bgnbdReadiness}
                </span>
              </div>
              <p className="text-[#4D6254]">{omegaLab.retention.dataCoverageNote}</p>
              <div className="divide-y divide-[#D8E1D3] pt-1">
                {omegaLab.retention.rfmSegments.map((seg) => (
                  <div key={seg.segment} className="py-2 flex items-center justify-between">
                    <span className="font-medium text-[#18291F]">{seg.segment}</span>
                    <span className="font-mono tabular-nums text-[#4D6254]">
                      {seg.count} customers · {formatMwk(seg.totalMwk)}
                    </span>
                  </div>
                ))}
              </div>
              {omegaLab.retention.rfmThresholdsNote && (
                <p className="text-[11px] text-[#4D6254] pt-2 border-t border-[#D8E1D3] leading-relaxed">
                  <strong>RFM Thresholds:</strong> {omegaLab.retention.rfmThresholdsNote}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <h3 className="font-display text-sm font-semibold text-[#0A6234]">
                Div 4 · Reorder Interval Hazard Alerts
              </h3>
              {omegaLab.retention.atRiskCustomers.length === 0 ? (
                <p className="text-[#4D6254]">
                  No overdue repeat customers detected right now.
                </p>
              ) : (
                <div className="divide-y divide-[#D8E1D3]">
                  {omegaLab.retention.atRiskCustomers.map((c, idx) => (
                    <div key={idx} className="py-2.5 space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#18291F]">
                          {c.name} ({c.maskedPhone})
                        </span>
                        <span className="font-mono tabular-nums text-amber-800">
                          {c.daysSinceLastOrder}d since last
                        </span>
                      </div>
                      <p className="text-[#4D6254]">{c.kmHazardNote}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Div 5 Open-Meteo Weather & Croston SBA */}
          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#D8E1D3]">
              <div className="flex items-center gap-2 text-[#0A6234]">
                {omegaLab.agriculture.weather.status === 'live' ? (
                  <Sun className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <CloudRain className="w-4 h-4" aria-hidden="true" />
                )}
                <h3 className="font-display text-sm font-semibold">
                  Div 5 · Airwing / Lilongwe 5-Day Weather &amp; Field Advisory
                </h3>
              </div>
              <span className="font-mono text-[11px] text-[#4D6254]">
                Source: {omegaLab.agriculture.weather.source} ({omegaLab.agriculture.weather.status})
              </span>
            </div>

            {omegaLab.agriculture.weather.status === 'live' ? (
              <div className="space-y-3">
                {omegaLab.agriculture.weather.farmAdvisory && (
                  <p className="rounded-xl bg-[#EEF2EA] border border-[#D8E1D3] p-3 text-[#0A6234] font-medium">
                    {omegaLab.agriculture.weather.farmAdvisory}
                  </p>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  {omegaLab.agriculture.weather.days.map((day) => (
                    <div
                      key={day.date}
                      className="rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] p-3 space-y-1"
                    >
                      <p className="font-mono font-semibold text-[#18291F]">{day.date}</p>
                      <p className="text-[#0A6234] font-medium">{day.summary}</p>
                      <p className="font-mono tabular-nums text-[#4D6254]">
                        {day.tempMinC.toFixed(0)}°–{day.tempMaxC.toFixed(0)}°C ·{' '}
                        {day.precipitationMm.toFixed(1)}mm
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <p className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-amber-950">
                Weather telemetry currently unavailable:{' '}
                {omegaLab.agriculture.weather.reason || 'Upstream timeout'}. Forecast values are omitted rather than fabricated.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <div className="flex items-center gap-2 text-[#0A6234]">
                <Sprout className="w-4 h-4" aria-hidden="true" />
                <h3 className="font-display text-sm font-semibold">
                  Div 5 · Croston-SBA Weekly Demand &amp; Perishable Risk
                </h3>
              </div>
              {omegaLab.agriculture.sbaDemandForecasts.length === 0 ? (
                <p className="text-[#4D6254]">No intermittent demand signals yet.</p>
              ) : (
                <div className="divide-y divide-[#D8E1D3]">
                  {omegaLab.agriculture.sbaDemandForecasts.slice(0, 10).map((row) => (
                    <div key={row.productId} className="py-2 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#18291F]">{row.productName}</p>
                        <p className="text-[11px] text-[#4D6254]">
                          Waitlist: {row.waitlistCount} · Risk: {row.perishableRisk}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums font-semibold text-[#0A6234]">
                        {row.weeklySbaForecast.toFixed(1)} / wk
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Seasonal Availability Waitlist */}
            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-[#0A6234]">
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  <h3 className="font-display text-sm font-semibold">
                    Seasonal Availability Waitlist ({productFollows.length})
                  </h3>
                </div>
              </div>
              {productFollows.length === 0 ? (
                <p className="text-[#4D6254]">
                  No customers have joined seasonal harvest alerts yet.
                </p>
              ) : (
                <div className="divide-y divide-[#D8E1D3] max-h-80 overflow-y-auto">
                  {productFollows.map((f) => (
                    <div key={f.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#18291F] truncate">{f.productName}</p>
                        <p className="text-[11px] text-[#4D6254]">
                          {f.channel.toUpperCase()}: {f.contact}
                          {f.preferredArea ? ` · ${f.preferredArea}` : ''}
                        </p>
                      </div>
                      {f.status === 'notified' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#EEF2EA] text-[#0A6234] font-semibold shrink-0">
                          <Check className="w-3 h-3" aria-hidden="true" />
                          <span>Notified</span>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={notifyingId === f.id}
                          onClick={() => handleMarkFollowNotified(f.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-[#0A6234] bg-white text-[#0A6234] font-semibold hover:bg-[#EEF2EA] disabled:opacity-50 shrink-0"
                        >
                          {notifyingId === f.id ? '...' : 'Mark Notified'}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: DIV 6 CORRIDORS & LIVING CATALOGUE GOVERNANCE CONTROLS */}
      {activeTab === 'operations_controls' && omegaLab && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 text-[#0A6234]">
              <Truck className="w-4 h-4" aria-hidden="true" />
              <h3 className="font-display text-base font-semibold">
                Div 6 · Wednesday Lilongwe Delivery Corridor Batching
              </h3>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {omegaLab.operations.corridors.map((c) => (
                <div
                  key={c.corridorName}
                  className="rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] p-4 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-1">
                    <p className="font-semibold text-[#18291F]">{c.corridorName}</p>
                    <p className="text-[11px] text-[#4D6254]">
                      Zones: {c.areas.join(', ') || 'Unmapped'}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-[#D8E1D3] flex items-center justify-between">
                    <div>
                      <p className="font-mono tabular-nums text-base font-semibold text-[#0A6234]">
                        {c.activeOrders} active
                      </p>
                      <p className="font-mono tabular-nums text-[11px] text-[#4D6254]">
                        {formatMwk(c.totalMwk)}
                      </p>
                    </div>
                    {c.orderIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => onNavigate('orders', c.orderIds)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8E1D3] bg-white text-[#0A6234] font-semibold hover:bg-[#EEF2EA]"
                      >
                        View Orders
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {omegaLab.operations.deliveryRiskFlags.length > 0 && (
              <div className="pt-3 border-t border-[#D8E1D3] space-y-2">
                <p className="font-semibold text-amber-900">Delivery &amp; Fulfilment Risk Flags</p>
                <div className="divide-y divide-[#D8E1D3]">
                  {omegaLab.operations.deliveryRiskFlags.map((flag) => (
                    <div
                      key={flag.orderId}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <span>
                        <strong className="font-mono">{flag.reference}</strong> — {flag.riskReason}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate('orders', [flag.orderId])}
                        className="text-[#0A6234] font-semibold hover:underline shrink-0"
                      >
                        Inspect
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Governance Overrides */}
          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4 text-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#D8E1D3]">
              <div className="flex items-center gap-2 text-[#0A6234]">
                <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
                <div>
                  <h3 className="font-display text-base font-semibold text-[#18291F]">
                    Living Catalogue &amp; Basket Governance Overrides
                  </h3>
                  <p className="text-[11px] text-[#4D6254]">
                    Overrides take immediate effect across storefront sorting and basket recommendations.
                  </p>
                </div>
              </div>
              {!canModifyGovernance && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#F8F7F2] border border-[#D8E1D3] text-[#4D6254]">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Owner / Manager required</span>
                </span>
              )}
            </div>

            {configFeedback && (
              <p className="rounded-lg bg-[#EEF2EA] border border-[#D8E1D3] px-3 py-2 text-[#0A6234] font-medium">
                {configFeedback}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-center justify-between p-3.5 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] cursor-pointer">
                <div>
                  <p className="font-semibold text-[#18291F]">Smart Catalogue Priority Ranking</p>
                  <p className="text-[11px] text-[#4D6254]">
                    Orders catalogue using availability, velocity, and pins.
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!canModifyGovernance || savingConfig}
                  checked={activeConfig.smartRankingEnabled}
                  onChange={(e) =>
                    handleUpdateConfig(
                      { smartRankingEnabled: e.target.checked },
                      `Smart catalogue ranking ${e.target.checked ? 'enabled' : 'disabled'}.`
                    )
                  }
                  className="w-4 h-4 accent-[#0A6234]"
                />
              </label>

              <label className="flex items-center justify-between p-3.5 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] cursor-pointer">
                <div>
                  <p className="font-semibold text-[#18291F]">Complementary Basket Suggestions</p>
                  <p className="text-[11px] text-[#4D6254]">
                    Suggests complementary farm pairings inside product &amp; basket drawers.
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!canModifyGovernance || savingConfig}
                  checked={activeConfig.basketRecommendationsEnabled}
                  onChange={(e) =>
                    handleUpdateConfig(
                      { basketRecommendationsEnabled: e.target.checked },
                      `Basket recommendations ${e.target.checked ? 'enabled' : 'disabled'}.`
                    )
                  }
                  className="w-4 h-4 accent-[#0A6234]"
                />
              </label>
            </div>

            <div className="space-y-2 pt-2">
              <p className="font-semibold text-[#18291F]">
                Product Pinning &amp; Suppression Controls ({products.filter((p) => p.published).length} published items)
              </p>
              <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-xl max-h-72 overflow-y-auto">
                {products
                  .filter((p) => p.published)
                  .map((p) => {
                    const isPinned = activeConfig.pinnedProductIds.includes(p.id);
                    const isSuppressed = activeConfig.suppressedProductIds.includes(p.id);
                    return (
                      <div
                        key={p.id}
                        className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 bg-white"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#18291F] truncate">{p.name}</p>
                          <p className="text-[11px] text-[#4D6254]">
                            {formatMwk(p.priceMwk)} · {p.availability}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={!canModifyGovernance || savingConfig}
                            onClick={() => toggleProductPin(p.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-semibold disabled:opacity-50 ${
                              isPinned
                                ? 'bg-[#0A6234] text-white border-[#0A6234]'
                                : 'bg-white text-[#0A6234] border-[#D8E1D3] hover:bg-[#EEF2EA]'
                            }`}
                          >
                            <Pin className="w-3 h-3" aria-hidden="true" />
                            <span>{isPinned ? 'Pinned' : 'Pin'}</span>
                          </button>
                          <button
                            type="button"
                            disabled={!canModifyGovernance || savingConfig}
                            onClick={() => toggleProductSuppress(p.id)}
                            className={`px-2.5 py-1 rounded border text-[11px] font-semibold disabled:opacity-50 ${
                              isSuppressed
                                ? 'bg-amber-800 text-white border-amber-800'
                                : 'bg-white text-[#4D6254] border-[#D8E1D3] hover:bg-amber-50'
                            }`}
                          >
                            {isSuppressed ? 'Suppressed' : 'Suppress'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
              {activeConfig.pinnedProductIds.length > 0 && (
                <p className="text-[11px] text-[#0A6234]">
                  Active pins:{' '}
                  {activeConfig.pinnedProductIds
                    .map((id) => productMap.get(id)?.name || id)
                    .join(', ')}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: 14-POINT ALGORITHM REGISTRY */}
      {activeTab === 'registry' && omegaLab && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-[#4D6254]">
              <Cpu className="w-4 h-4 text-[#0A6234]" aria-hidden="true" />
              <span>
                {omegaLab.algorithmRegistry.length} documented intelligence algorithms across 7 divisions
              </span>
            </div>
            <div className="flex gap-1.5 text-xs">
              {(['all', 'SHIP NOW', 'SHIP AFTER DATA'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => setRegistryFilter(status)}
                  className={`px-3 py-1.5 rounded-lg border font-semibold ${
                    registryFilter === status
                      ? 'bg-[#0A6234] text-white border-[#0A6234]'
                      : 'bg-white text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
                  }`}
                >
                  {status === 'all' ? 'All Specs' : status}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredRegistry.map((spec) => (
              <div
                key={spec.id}
                className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-[#D8E1D3]">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#0A6234]">
                      {spec.division}
                    </p>
                    <h4 className="font-display text-sm font-semibold text-[#18291F]">
                      {spec.name}
                    </h4>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[10px] font-semibold shrink-0 ${
                      spec.readiness === 'SHIP NOW'
                        ? 'bg-[#EEF2EA] text-[#0A6234]'
                        : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {spec.readiness}
                  </span>
                </div>

                <p className="text-[#18291F]">
                  <strong>Problem:</strong> {spec.businessProblem}
                </p>
                <p className="font-mono text-[11px] bg-[#F8F7F2] border border-[#D8E1D3] rounded-lg px-2.5 py-1.5 text-[#18291F]">
                  {spec.formula}
                </p>
                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#4D6254]">
                  <p>
                    <strong>Data Gate:</strong> {spec.dataGate}
                  </p>
                  <p>
                    <strong>Complexity:</strong> {spec.complexity}
                  </p>
                </div>
                <p className="text-[11px] text-[#4D6254]">
                  <strong>Cold-Start Fallback:</strong> {spec.coldStartFallback}
                </p>
                <p className="text-[11px] text-[#4D6254]">
                  <strong>Failure Modes:</strong> {spec.failureModes.join('; ')}
                </p>
                <p className="text-[11px] text-[#0A6234] font-medium">
                  <strong>Override Surface:</strong> {spec.overrideSurface}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
