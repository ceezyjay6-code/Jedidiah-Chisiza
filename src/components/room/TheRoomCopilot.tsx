import { useState, type FormEvent } from 'react';
import {
  Bot,
  CheckCircle2,
  Copy,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { RoomCopilotAnalysisResponse } from '../../types';

interface TheRoomCopilotProps {
  onClose?: () => void;
  onActionExecuted: () => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

const QUICK_PROMPTS = [
  'What changed since my last check-in?',
  'Inspect errors, alerts & store integrity',
  'Check stuck WhatsApp handoffs & orders',
  'Draft customer maintenance notice',
  'Check backups & snapshot coverage',
  'Inspect product photos & catalogue health',
  'Summarize monthly service report & contract',
];

export function TheRoomCopilot({
  onClose,
  onActionExecuted,
  onNotice,
  onError,
}: TheRoomCopilotProps) {
  const [question, setQuestion] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [executing, setExecuting] = useState(false);
  const [analysis, setAnalysis] = useState<RoomCopilotAnalysisResponse | null>(null);
  const [proposalCleared, setProposalCleared] = useState(false);

  const runQuery = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean) return;
    setAnalyzing(true);
    setProposalCleared(false);
    onError('');
    try {
      const res = await api.operatorAnalyzeCopilot(clean);
      setAnalysis(res.analysis);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Copilot analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    runQuery(question);
  };

  const handleConfirmExecute = async () => {
    if (!analysis?.proposedAction) return;
    setExecuting(true);
    onError('');
    try {
      const res = await api.operatorExecuteCopilotAction(analysis.proposedAction);
      setProposalCleared(true);
      onNotice(`Copilot executed: ${res.outcome}`);
      await onActionExecuted();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Copilot action execution failed.');
    } finally {
      setExecuting(false);
    }
  };

  return (
    <aside
      aria-label="Operator Copilot"
      className="rounded-xl border border-cyan-500/25 bg-[#0C1116] text-slate-100 flex flex-col overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-white/10 bg-[#0A0F14] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-md border border-cyan-400/35 bg-cyan-950/50 flex items-center justify-center shrink-0">
            <Bot className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-white truncate">Operator Copilot</p>
            <p className="text-[10px] font-mono text-cyan-300/80 truncate">
              {analysis ? `${analysis.mode.toUpperCase()} ENGINE` : 'GROUNDED DIAGNOSTICS'}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Operator Copilot"
            className="p-1.5 rounded-md border border-white/10 text-slate-400 hover:text-white hover:bg-white/5"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      <div className="p-4 space-y-4 text-xs">
        {/* Quick diagnostic triggers */}
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={analyzing}
              onClick={() => {
                setQuestion(chip);
                runQuery(chip);
              }}
              className="px-2.5 py-1 rounded border border-white/10 bg-[#111821] hover:border-cyan-400/40 hover:text-cyan-200 text-[11px] text-slate-300 text-left transition-colors"
            >
              {chip}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask Copilot to diagnose, draft, or prepare an action..."
            className="flex-1 min-w-0 rounded-lg border border-white/15 bg-[#070A0D] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400 min-h-[40px]"
          />
          <button
            type="submit"
            disabled={analyzing || !question.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-lime-400 text-[#070A0D] font-semibold text-xs hover:bg-lime-300 disabled:opacity-50 min-h-[40px] shrink-0"
          >
            {analyzing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>Analyze</span>
          </button>
        </form>

        {!analysis ? (
          <div className="rounded-lg border border-white/10 bg-[#080C10] p-3.5 text-[11px] text-slate-400 leading-relaxed">
            <p className="text-slate-200 font-medium mb-1 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-lime-400" />
              <span>Truthful Telemetry &amp; Confirmed-Action Gate</span>
            </p>
            Select a prompt or enter an engineering query. Copilot reads real platform telemetry, shows a before/after diff preview before proposing mutations, and never writes without your confirmation.
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-lg border border-cyan-500/25 bg-[#080C10] p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-cyan-300">
                <span>ANALYZED · {new Date(analysis.generatedAt).toLocaleTimeString()}</span>
                <span className="px-1.5 py-0.5 rounded bg-cyan-950/70 border border-cyan-400/25">
                  {analysis.mode}
                </span>
              </div>
              <p className="text-xs text-white leading-relaxed font-medium">{analysis.summary}</p>
              {analysis.diagnostics.length > 0 && (
                <ul className="space-y-1 pt-1 border-t border-white/10 text-[11px] text-slate-300">
                  {analysis.diagnostics.map((d, idx) => (
                    <li key={idx} className="font-mono leading-relaxed">
                      · {d}
                    </li>
                  ))}
                </ul>
              )}
              {analysis.recommendedActions.length > 0 && (
                <div className="pt-1 border-t border-white/10 space-y-1">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-lime-300">
                    Recommended Next Step
                  </p>
                  {analysis.recommendedActions.map((r, idx) => (
                    <p key={idx} className="text-[11px] text-slate-200">
                      → {r}
                    </p>
                  ))}
                </div>
              )}
            </div>

            {analysis.draftOutput && (
              <div className="rounded-lg border border-white/15 bg-[#111821] p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-white">
                    {analysis.draftOutput.title}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await navigator.clipboard.writeText(analysis.draftOutput?.body || '');
                      onNotice('Copied Copilot draft to clipboard.');
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-white/15 text-[10px] text-slate-200 hover:bg-white/10"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy</span>
                  </button>
                </div>
                <pre className="text-[11px] font-mono text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {analysis.draftOutput.body}
                </pre>
              </div>
            )}

            {analysis.proposedAction && !proposalCleared && (
              <div className="rounded-lg border border-amber-400/35 bg-amber-950/20 p-3.5 space-y-2.5">
                <div className="flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-xs font-semibold text-amber-200">
                      Action Proposal: {analysis.proposedAction.label}
                    </p>
                    <p className="text-[11px] text-slate-300 mt-0.5">
                      {analysis.proposedAction.summary}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[10px]">
                  <div className="rounded border border-white/10 bg-[#070A0D] p-2">
                    <p className="text-slate-400 mb-1">BEFORE</p>
                    <pre className="text-slate-300 whitespace-pre-wrap">
                      {JSON.stringify(analysis.proposedAction.beforeState, null, 2)}
                    </pre>
                  </div>
                  <div className="rounded border border-lime-400/25 bg-[#070A0D] p-2">
                    <p className="text-lime-300 mb-1">AFTER (PROPOSED)</p>
                    <pre className="text-lime-200 whitespace-pre-wrap">
                      {JSON.stringify(analysis.proposedAction.afterState, null, 2)}
                    </pre>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={executing}
                    onClick={handleConfirmExecute}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-lime-400 text-[#070A0D] font-semibold text-xs hover:bg-lime-300 disabled:opacity-50 min-h-[38px]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{executing ? 'Executing…' : 'Confirm & Execute'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setProposalCleared(true)}
                    className="px-3 py-2 rounded-lg border border-white/15 text-xs text-slate-300 hover:bg-white/10 min-h-[38px]"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
