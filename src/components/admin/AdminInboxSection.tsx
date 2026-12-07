import { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  Inbox,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminRole, DocumentImportRecord, DocumentImportType } from '../../types';

interface AdminInboxSectionProps {
  imports: DocumentImportRecord[];
  role: AdminRole;
  onRefresh: () => Promise<void>;
}

const DOC_TYPE_LABELS: Record<DocumentImportType, string> = {
  weekly_price_list: 'Weekly Price List',
  harvest_report: 'Harvest Availability Report',
  supplier_invoice: 'Supplier Invoice (Cost Only)',
  receipt: 'Receipt / Expense Log',
  delivery_report: 'Delivery Run Report',
  unknown: 'Unclassified Document',
};

export function AdminInboxSection({ imports, role, onRefresh }: AdminInboxSectionProps) {
  const canApply = role === 'owner' || role === 'manager';

  const [fileName, setFileName] = useState('weekly-harvest-update.csv');
  const [mimeType, setMimeType] = useState('text/csv');
  const [textContent, setTextContent] = useState('');
  const [isBinary, setIsBinary] = useState(false);
  const [explicitType, setExplicitType] = useState<'auto' | DocumentImportType>('auto');
  const [staging, setStaging] = useState(false);
  const [workingId, setWorkingId] = useState<string | null>(null);
  const [selectedActionsByImport, setSelectedActionsByImport] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleFileChange = async (file: File) => {
    setError('');
    setNotice('');
    setFileName(file.name);
    setMimeType(file.type || 'application/octet-stream');

    const isTextLike =
      file.type.startsWith('text/') ||
      file.type === 'application/json' ||
      /\.(csv|txt|tsv|json)$/i.test(file.name);

    if (isTextLike) {
      try {
        const text = await file.text();
        setTextContent(text);
        setIsBinary(false);
      } catch {
        setError('Could not read file text. Please paste rows directly.');
      }
    } else {
      setTextContent('');
      setIsBinary(true);
    }
  };

  const handleStage = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setStaging(true);
    try {
      const res = await api.ingestInboxDocument({
        fileName: fileName.trim() || 'document.txt',
        mimeType,
        textContent,
        isBinary,
        documentType: explicitType === 'auto' ? undefined : explicitType,
      });
      setNotice(
        `Staged "${res.importRecord.fileName}" as ${DOC_TYPE_LABELS[res.importRecord.documentType]} with ${res.importRecord.proposedActions.length} proposed change(s).`
      );
      setTextContent('');
      setIsBinary(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to stage document.');
    } finally {
      setStaging(false);
    }
  };

  const isActionChecked = (imp: DocumentImportRecord, actionId: string, defaultApproved: boolean) => {
    const map = selectedActionsByImport[imp.id];
    if (map && actionId in map) return map[actionId];
    return defaultApproved;
  };

  const toggleAction = (imp: DocumentImportRecord, actionId: string, currentVal: boolean) => {
    setSelectedActionsByImport((prev) => ({
      ...prev,
      [imp.id]: {
        ...(prev[imp.id] || {}),
        [actionId]: !currentVal,
      },
    }));
  };

  const handleApply = async (imp: DocumentImportRecord) => {
    setError('');
    setNotice('');
    setWorkingId(imp.id);
    try {
      const approvedIds = imp.proposedActions
        .filter((a) => isActionChecked(imp, a.id, a.approved))
        .map((a) => a.id);
      const res = await api.applyInboxImport(imp.id, approvedIds);
      setNotice(
        `Applied ${res.appliedCount} action(s) from "${imp.fileName}". Snapshot saved for rollback.`
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to apply staged import.');
    } finally {
      setWorkingId(null);
    }
  };

  const handleRollback = async (imp: DocumentImportRecord) => {
    setError('');
    setNotice('');
    setWorkingId(imp.id);
    try {
      await api.rollbackInboxImport(imp.id);
      setNotice(`Rolled back changes from "${imp.fileName}".`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to roll back import.');
    } finally {
      setWorkingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#18291F]">
          Farm Intelligence Inbox
        </h2>
        <p className="text-xs text-[#4D6254]">
          Stage weekly price lists, harvest sheets, supplier invoices, receipts, or delivery notes.
          Every batch previews diffs with guardrails before writing live data, and keeps a rollback snapshot.
        </p>
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
          {error}
        </p>
      )}
      {notice && (
        <p className="text-xs text-[#045D2B] bg-[#EEF2EA] border border-[#D8E1D3] rounded-xl px-4 py-2.5 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </p>
      )}

      {/* Stage Document Form */}
      <form
        onSubmit={handleStage}
        className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#D8E1D3]">
          <div className="flex items-center gap-2">
            <Inbox className="w-4 h-4 text-[#045D2B]" />
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Stage New Document or Structured Rows
            </h3>
          </div>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-[#045D2B] font-semibold cursor-pointer hover:bg-[#EEF2EA]">
            <Upload className="w-3.5 h-3.5" />
            <span>Upload CSV / TXT / JSON / Image</span>
            <input
              type="file"
              accept=".csv,.txt,.tsv,.json,image/*,.pdf"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileChange(file);
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block font-medium text-[#18291F] mb-1">Document Label / File Name</label>
            <input
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="e.g. wednesday-price-list.csv"
              className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#18291F] mb-1">Document Classification</label>
            <select
              value={explicitType}
              onChange={(e) => setExplicitType(e.target.value as 'auto' | DocumentImportType)}
              className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
            >
              <option value="auto">Auto-detect from filename &amp; content</option>
              <option value="weekly_price_list">Weekly Price List (Selling Price / Availability)</option>
              <option value="harvest_report">Harvest Availability Report (Stock Qty)</option>
              <option value="supplier_invoice">Supplier Invoice (Unit Cost Only)</option>
              <option value="receipt">Receipt / Expense Record</option>
              <option value="delivery_report">Delivery Run Report (Order Status)</option>
            </select>
          </div>
        </div>

        {isBinary ? (
          <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 space-y-1.5">
            <p className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-700" />
              <span>Image / PDF Selected: Manual Transcription Required</span>
            </p>
            <p className="leading-relaxed">
              This environment does not run OCR on image or PDF files. Staging this upload logs an
              honest manual-review record with zero guessed changes; paste CSV or text rows below to
              generate automated diff previews.
            </p>
            <button
              type="button"
              onClick={() => setIsBinary(false)}
              className="text-[11px] font-semibold text-[#045D2B] underline pt-1"
            >
              Switch to pasting text rows instead
            </button>
          </div>
        ) : (
          <div>
            <label className="block font-medium text-[#18291F] mb-1">
              Document Rows (CSV, pipe-separated, or JSON)
            </label>
            <textarea
              rows={5}
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              placeholder={`Examples:\nCarrots, 2800, available, 25\nTF-2026-0001, delivered\nFuel receipt 2026-05-01, 45000`}
              className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-mono text-[11px]"
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <p className="text-[11px] text-[#4D6254]">
            Guardrails: jumps &gt;40% require manual opt-in; invoices never alter selling prices;
            duplicates are flagged automatically.
          </p>
          <button
            type="submit"
            disabled={staging || (!textContent.trim() && !isBinary)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#045D2B] text-white font-semibold hover:bg-[#0A8830] disabled:opacity-50"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{staging ? 'Staging...' : 'Stage for Diff Preview'}</span>
          </button>
        </div>
      </form>

      {/* Staged & Processed Imports */}
      <div className="space-y-4">
        <h3 className="font-display text-lg font-semibold text-[#18291F]">
          Staged &amp; Processed Imports ({imports.length})
        </h3>
        {imports.length === 0 ? (
          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-6 text-xs text-[#4D6254]">
            No staged imports yet. Upload a CSV harvest list or paste rows above to preview diffs.
          </div>
        ) : (
          imports.map((imp) => (
            <div
              key={imp.id}
              className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#D8E1D3]">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-semibold text-[#18291F]">
                      {imp.fileName}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#EEF2EA] text-[#045D2B] font-mono text-[10px]">
                      {DOC_TYPE_LABELS[imp.documentType]}
                    </span>
                    <span className="px-2 py-0.5 rounded border border-[#D8E1D3] text-[10px] uppercase font-mono">
                      {imp.status.replace(/_/g, ' ')}
                    </span>
                    {imp.duplicateOfId && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-semibold text-[10px]">
                        Duplicate Content Detected
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#4D6254] mt-1">
                    {imp.summary} · Staged by {imp.uploadedBy} on{' '}
                    {new Date(imp.uploadedAt).toLocaleString()}
                  </p>
                </div>

                {canApply && (
                  <div className="flex items-center gap-2">
                    {(imp.status === 'staged' || imp.status === 'partially_applied') &&
                      imp.proposedActions.length > 0 && (
                        <button
                          type="button"
                          disabled={workingId === imp.id}
                          onClick={() => handleApply(imp)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] disabled:opacity-50"
                        >
                          {workingId === imp.id ? 'Applying...' : 'Apply Approved Changes'}
                        </button>
                      )}
                    {(imp.status === 'applied' || imp.status === 'partially_applied') && (
                      <button
                        type="button"
                        disabled={workingId === imp.id}
                        onClick={() => handleRollback(imp)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 font-semibold hover:bg-red-50 disabled:opacity-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Rollback Snapshot</span>
                      </button>
                    )}
                  </div>
                )}
              </div>

              {imp.requiresManualTranscription && (
                <p className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                  Requires manual transcription: OCR is not enabled for binary images/PDFs. Re-stage
                  as CSV or pasted text once transcribed.
                </p>
              )}

              {imp.warnings.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-amber-950 space-y-1">
                  {imp.warnings.map((w, idx) => (
                    <p key={idx}>• {w}</p>
                  ))}
                </div>
              )}

              {imp.proposedActions.length > 0 && (
                <div className="overflow-x-auto border border-[#D8E1D3] rounded-xl">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-[#EEF2EA] text-[#18291F]">
                      <tr>
                        <th className="py-2 px-3">Approve</th>
                        <th className="py-2 px-3">Type</th>
                        <th className="py-2 px-3">Target</th>
                        <th className="py-2 px-3">Diff Preview</th>
                        <th className="py-2 px-3">Guardrail</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D8E1D3]">
                      {imp.proposedActions.map((act) => {
                        const checked = isActionChecked(imp, act.id, act.approved);
                        const actionable = act.actionType !== 'flag_warning';
                        return (
                          <tr key={act.id} className="hover:bg-[#F8F7F2]">
                            <td className="py-2 px-3">
                              {actionable && imp.status === 'staged' ? (
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleAction(imp, act.id, checked)}
                                  className="accent-[#045D2B]"
                                />
                              ) : (
                                <span className="text-[10px] font-mono text-[#4D6254]">
                                  {act.approved ? 'YES' : 'HOLD'}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-3 font-mono text-[11px] text-[#045D2B]">
                              {act.actionType}
                            </td>
                            <td className="py-2 px-3 font-medium text-[#18291F]">
                              {act.targetName}
                            </td>
                            <td className="py-2 px-3">
                              <p>{act.summary}</p>
                              {(act.beforeValue || act.afterValue) && (
                                <p className="font-mono text-[11px] text-[#4D6254]">
                                  {act.beforeValue || '—'} → {act.afterValue || '—'}
                                </p>
                              )}
                            </td>
                            <td className="py-2 px-3">
                              {act.warning ? (
                                <span className="text-amber-800 font-medium">{act.warning}</span>
                              ) : (
                                <span className="text-[#045D2B]">Clear</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
