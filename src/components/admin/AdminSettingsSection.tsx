import { useEffect, useState } from 'react';
import { CheckCircle2, FileText, History } from 'lucide-react';
import { api } from '../../lib/api';
import type { AdminRole, AuditLogEntry, SiteContent } from '../../types';

interface AdminSettingsSectionProps {
  mode?: 'copy' | 'audit' | 'all';
  role: AdminRole;
  auditLogs: AuditLogEntry[];
  siteContent: SiteContent;
  onRefresh: () => Promise<void>;
}

export function AdminSettingsSection({
  mode = 'all',
  role,
  auditLogs,
  siteContent,
  onRefresh,
}: AdminSettingsSectionProps) {
  const canEditContent = role === 'owner' || role === 'manager';

  const [content, setContent] = useState<SiteContent>(siteContent);
  const [savingContent, setSavingContent] = useState(false);
  const [contentSaved, setContentSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setContent(siteContent);
  }, [siteContent]);

  const handleSaveContent = async () => {
    setSavingContent(true);
    setContentSaved(false);
    setError('');
    try {
      await api.updateContent(content);
      await onRefresh();
      setContentSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save storefront copy.');
    } finally {
      setSavingContent(false);
    }
  };

  const showCopy = mode === 'copy' || mode === 'all';
  const showAudit = mode === 'audit' || mode === 'all';

  return (
    <div className="space-y-6">
      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {showCopy && (
        <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 sm:p-6 space-y-4 text-xs">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-[#045D2B]" aria-hidden="true" />
            <div>
              <h3 className="font-display text-lg font-semibold text-[#18291F]">
                Storefront Homepage Copy
              </h3>
              <p className="text-[11px] text-[#4D6254]">
                Manage the public Triple F hero headline, introductory subtitle, and grower outreach prompt.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-[#18291F] mb-1">Hero Title</label>
              <input
                type="text"
                disabled={!canEditContent}
                value={content.heroTitle}
                onChange={(e) => setContent({ ...content, heroTitle: e.target.value })}
                className="w-full px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#18291F] mb-1">
                Brand Philosophy Quote
              </label>
              <input
                type="text"
                disabled={!canEditContent}
                value={content.heroPhilosophy}
                onChange={(e) => setContent({ ...content, heroPhilosophy: e.target.value })}
                className="w-full px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-[#18291F] mb-1">Hero Subtitle</label>
              <textarea
                rows={3}
                disabled={!canEditContent}
                value={content.heroSubtitle}
                onChange={(e) => setContent({ ...content, heroSubtitle: e.target.value })}
                className="w-full px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
              />
            </div>
            <div>
              <label className="block font-semibold text-[#18291F] mb-1">
                Grower &amp; Partner Section Intro
              </label>
              <textarea
                rows={3}
                disabled={!canEditContent}
                value={content.growerSectionIntro}
                onChange={(e) => setContent({ ...content, growerSectionIntro: e.target.value })}
                className="w-full px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
              />
            </div>
          </div>

          {canEditContent && (
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={savingContent}
                onClick={handleSaveContent}
                className="px-4 py-2.5 rounded-xl bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] disabled:opacity-60 min-h-[40px]"
              >
                {savingContent ? 'Saving Copy...' : 'Save Storefront Copy'}
              </button>
              {contentSaved && (
                <span className="inline-flex items-center gap-1 text-[#045D2B] font-semibold">
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Saved to Storefront</span>
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {showAudit && (
        <div className="rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#D8E1D3] bg-[#EEF2EA]/75 flex items-center gap-2">
            <History className="w-4 h-4 text-[#045D2B]" aria-hidden="true" />
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Operational Activity Ledger ({auditLogs.length})
            </h3>
          </div>
          {auditLogs.length === 0 ? (
            <p className="p-6 text-xs text-[#4D6254]">
              No operational changes recorded yet. Catalogue updates, order state changes, and
              dispatch updates appear here automatically.
            </p>
          ) : (
            <div className="overflow-x-auto max-h-[440px]">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-[#F8F7F2] text-[#4D6254] border-b border-[#D8E1D3]">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                    <th className="py-2.5 px-4 font-semibold">Actor</th>
                    <th className="py-2.5 px-4 font-semibold">Action</th>
                    <th className="py-2.5 px-4 font-semibold">Summary &amp; Changes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#D8E1D3]">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#4D6254] whitespace-nowrap">
                        {new Date(log.createdAt).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-medium text-[#18291F]">{log.actorName}</span>{' '}
                        <span className="text-[10px] uppercase text-[#4D6254]">
                          ({log.actorRole})
                        </span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#045D2B] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 text-[#18291F]">
                        <p>{log.summary}</p>
                        {(log.previousValue || log.newValue) && (
                          <p className="text-[11px] font-mono text-[#4D6254]">
                            {log.previousValue ? `${log.previousValue} → ` : ''}
                            {log.newValue || ''}
                          </p>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
