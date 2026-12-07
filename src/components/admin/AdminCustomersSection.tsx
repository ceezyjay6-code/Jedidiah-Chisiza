import { useState } from 'react';
import { CheckCircle2, Download, Eye, EyeOff, MessageCircle, Send, Star, Users } from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import { downloadCsv } from '../../lib/csv';
import type {
  AdminRole,
  CustomerConsentRecord,
  CustomerFeedback,
  ManagementAnalytics,
  OutreachDispatchRecord,
} from '../../types';

interface AdminCustomersSectionProps {
  analytics: ManagementAnalytics;
  feedbacks: CustomerFeedback[];
  role?: AdminRole;
  customerConsents?: CustomerConsentRecord[];
  outreachLogs?: OutreachDispatchRecord[];
  onRefresh?: () => Promise<void>;
  onDrilldownOrders: (orderIds: string[]) => void;
}

export function AdminCustomersSection({
  analytics,
  feedbacks,
  role = 'owner',
  customerConsents = [],
  outreachLogs = [],
  onRefresh,
  onDrilldownOrders,
}: AdminCustomersSectionProps) {
  const [revealPhones, setRevealPhones] = useState(false);
  const [outreachMessage, setOutreachMessage] = useState(
    'Hello from Triple F Permaculture! This week’s Lilongwe Wednesday harvest list is open with Free Delivery (MWK 0).'
  );
  const [outreachWorking, setOutreachWorking] = useState(false);
  const [outreachNotice, setOutreachNotice] = useState('');
  const [outreachError, setOutreachError] = useState('');
  const { customerIntelligence } = analytics;
  const canOutreach = role === 'owner' || role === 'manager';
  const activeOptedInCount = customerConsents.filter((c) => c.marketingOptIn && !c.optedOutAt).length;
  const optedOutCount = customerConsents.filter((c) => !c.marketingOptIn || Boolean(c.optedOutAt)).length;

  const handleExportCustomers = () => {
    const rows = customerIntelligence.customers.map((c) => [
      c.name,
      revealPhones ? c.phone : c.maskedPhone,
      c.lastArea,
      c.topCategory,
      c.orderCount,
      c.totalSpentMwk,
      c.avgOrderValueMwk,
      c.daysSinceLastOrder,
      c.isOverdue ? 'Overdue' : 'Active',
    ]);
    downloadCsv(
      `triple-f-customers-${analytics.period}.csv`,
      [
        'Customer Name',
        'Phone',
        'Area',
        'Top Category',
        'Order Count',
        'Total Spent (MWK)',
        'Avg Order (MWK)',
        'Days Since Last Order',
        'Status',
      ],
      rows
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1A2E22]">
            Customers &amp; Retention
          </h2>
          <p className="text-xs text-[#526658]">
            Repeat purchase behaviour, monthly cohorts, overdue reorders, and verified customer feedback.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCustomers}
            disabled={customerIntelligence.customers.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE3D7] bg-white text-xs font-semibold text-[#076633] hover:bg-[#EFF2EC] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Customers CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setRevealPhones((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE3D7] bg-white text-xs font-semibold text-[#1A2E22] hover:bg-[#EFF2EC]"
          >
            {revealPhones ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{revealPhones ? 'Mask Phone Numbers' : 'Show Full Phone Numbers'}</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
          <p className="text-xs text-[#526658]">Unique Customers</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1A2E22] mt-1">
            {customerIntelligence.totalCustomers}
          </p>
          <p className="text-[11px] text-[#526658]">
            {customerIntelligence.newCustomersCount} single · {customerIntelligence.returningCustomersCount} returning
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
          <p className="text-xs text-[#526658]">Repeat Purchase Rate</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#076633] mt-1">
            {customerIntelligence.repeatPurchaseRatePct !== null
              ? `${customerIntelligence.repeatPurchaseRatePct}%`
              : '—'}
          </p>
          <p className="text-[11px] text-[#526658]">
            Avg {customerIntelligence.avgOrdersPerCustomer} orders / buyer
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
          <p className="text-xs text-[#526658]">Customer Avg Order Value</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1A2E22] mt-1">
            {formatMwk(customerIntelligence.avgCustomerOrderValueMwk)}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
          <p className="text-xs text-[#526658]">Overdue Returning Buyers</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1">
            {customerIntelligence.overdueCustomersCount}
          </p>
          <p className="text-[11px] text-[#526658]">Past usual reorder cadence</p>
        </div>
      </div>

      {/* Customer Directory Table */}
      <div className="rounded-2xl border border-[#DCE3D7] bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE3D7] bg-[#EFF2EC]/70 flex items-center gap-2">
          <Users className="w-4 h-4 text-[#076633]" />
          <h3 className="font-display text-base font-semibold text-[#1A2E22]">
            Customer Directory ({customerIntelligence.customers.length})
          </h3>
        </div>

        {customerIntelligence.customers.length === 0 ? (
          <p className="p-6 text-xs text-[#526658]">No customer orders placed yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8F7F3] text-[#526658] border-b border-[#DCE3D7]">
                <tr>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Phone</th>
                  <th className="py-2.5 px-4">Area</th>
                  <th className="py-2.5 px-4">Top Category</th>
                  <th className="py-2.5 px-4 text-right">Orders</th>
                  <th className="py-2.5 px-4 text-right">Total Spent</th>
                  <th className="py-2.5 px-4 text-right">Last Order</th>
                  <th className="py-2.5 px-4 text-right">History</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3D7]">
                {customerIntelligence.customers.map((cust) => (
                  <tr key={cust.customerKey} className="hover:bg-[#F8F7F3]">
                    <td className="py-2.5 px-4 font-medium text-[#1A2E22]">
                      <span>{cust.name}</span>
                      {cust.isOverdue && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold">
                          Overdue
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-[#526658]">
                      {revealPhones ? cust.phone : cust.maskedPhone}
                    </td>
                    <td className="py-2.5 px-4 text-[#526658]">{cust.lastArea}</td>
                    <td className="py-2.5 px-4 text-[#526658]">{cust.topCategory}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {cust.orderCount}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#076633]">
                      {formatMwk(cust.totalSpentMwk)}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#526658]">
                      {cust.daysSinceLastOrder === 0 ? 'Today' : `${cust.daysSinceLastOrder}d ago`}
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDrilldownOrders(cust.orderIds)}
                        className="text-xs font-semibold text-[#076633] hover:underline"
                      >
                        Orders →
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Cohorts & Feedback */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[#1A2E22]">
            Monthly Retention Cohorts
          </h3>
          {customerIntelligence.cohorts.length === 0 ? (
            <p className="text-xs text-[#526658]">Cohorts appear once orders span multiple customers.</p>
          ) : (
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#EFF2EC] text-[#1A2E22]">
                <tr>
                  <th className="py-2 px-3">Cohort Month</th>
                  <th className="py-2 px-3 text-right">New Buyers</th>
                  <th className="py-2 px-3 text-right">Returned</th>
                  <th className="py-2 px-3 text-right">Retention</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3D7]">
                {customerIntelligence.cohorts.map((row) => (
                  <tr key={row.cohortMonth}>
                    <td className="py-2 px-3 font-mono">{row.cohortMonth}</td>
                    <td className="py-2 px-3 text-right font-mono">{row.newCustomers}</td>
                    <td className="py-2 px-3 text-right font-mono">{row.retainedCustomers}</td>
                    <td className="py-2 px-3 text-right font-mono font-semibold text-[#076633]">
                      {row.retentionRatePct}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[#1A2E22]">
            Customer Feedback ({feedbacks.length})
          </h3>
          {feedbacks.length === 0 ? (
            <p className="text-xs text-[#526658]">No customer feedback submitted yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-64 overflow-y-auto">
              {feedbacks.map((fb) => (
                <div
                  key={fb.id}
                  className="rounded-xl border border-[#DCE3D7] bg-[#F8F7F3] p-3 space-y-1"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#1A2E22]">{fb.customerName}</span>
                    <div className="flex items-center gap-0.5 text-[#078A2F]">
                      {Array.from({ length: fb.rating }).map((_, i) => (
                        <Star key={i} className="w-3 h-3 fill-current" />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-[#1A2E22]/90">{fb.comment}</p>
                  <p className="text-[11px] font-mono text-[#526658]">
                    {fb.orderReference ? `Order ${fb.orderReference} · ` : ''}
                    {new Date(fb.createdAt).toLocaleDateString()}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Consent-Gated WhatsApp Harvest Outreach */}
      <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-4 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#DCE3D7]">
          <div className="flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-[#076633]" />
            <div>
              <h3 className="font-display text-base font-semibold text-[#1A2E22]">
                Consented WhatsApp Harvest Outreach
              </h3>
              <p className="text-[11px] text-[#526658]">
                Only customers who explicitly opted in at checkout or self-service privacy are drafted; unconsented or opted-out numbers are strictly suppressed.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 font-mono text-[11px]">
            <span className="px-2.5 py-1 rounded bg-[#EFF2EC] text-[#076633] font-semibold">
              Opted In: {activeOptedInCount}
            </span>
            <span className="px-2.5 py-1 rounded bg-red-50 text-red-700 font-semibold">
              Opted Out: {optedOutCount}
            </span>
          </div>
        </div>

        {outreachError && (
          <p className="text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {outreachError}
          </p>
        )}
        {outreachNotice && (
          <p className="text-[#076633] bg-[#EFF2EC] border border-[#DCE3D7] rounded-lg px-3 py-2 flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{outreachNotice}</span>
          </p>
        )}

        {canOutreach && (
          <div className="space-y-2.5">
            <textarea
              rows={2}
              value={outreachMessage}
              onChange={(e) => setOutreachMessage(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
            />
            <button
              type="button"
              disabled={outreachWorking || activeOptedInCount === 0}
              onClick={async () => {
                setOutreachError('');
                setOutreachNotice('');
                setOutreachWorking(true);
                try {
                  const res = await api.createOutreachDraft({
                    templateKey: 'weekly_harvest',
                    message: outreachMessage.trim(),
                  });
                  setOutreachNotice(
                    `Created ${res.drafts.length} consented WhatsApp draft(s) (suppressed ${res.suppressedCount} unconsented/opted-out contact(s)).`
                  );
                  if (onRefresh) await onRefresh();
                } catch (err) {
                  setOutreachError(
                    err instanceof Error ? err.message : 'Unable to draft outreach.'
                  );
                } finally {
                  setOutreachWorking(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#078A2F] text-white font-semibold hover:bg-[#076633] disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {outreachWorking ? 'Drafting...' : 'Draft WhatsApp Outreach for Opted-In Buyers'}
              </span>
            </button>
          </div>
        )}

        {outreachLogs.length > 0 && (
          <div className="divide-y divide-[#DCE3D7] border border-[#DCE3D7] rounded-xl max-h-60 overflow-y-auto">
            {outreachLogs.slice(0, 20).map((log) => (
              <div
                key={log.id}
                className="p-3 flex flex-wrap items-center justify-between gap-2 bg-[#F8F7F3]/50"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[#1A2E22]">
                    {log.recipientName}{' '}
                    <span className="font-mono text-[#526658]">
                      ({revealPhones ? log.recipientPhone : log.maskedPhone})
                    </span>
                  </p>
                  <p className="text-[11px] text-[#526658] truncate">{log.message}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded bg-white border border-[#DCE3D7] font-mono text-[10px] uppercase">
                    {log.status.replace(/_/g, ' ')}
                  </span>
                  {canOutreach && log.status === 'draft' && (
                    <>
                      <a
                        href={`https://wa.me/${log.recipientPhone.replace(/\D/g, '')}?text=${encodeURIComponent(log.message)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded bg-[#078A2F] text-white font-semibold"
                      >
                        Open WhatsApp
                      </a>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.markOutreachSent(log.id);
                            if (onRefresh) await onRefresh();
                          } catch (err) {
                            setOutreachError(
                              err instanceof Error ? err.message : 'Unable to mark outreach sent.'
                            );
                          }
                        }}
                        className="px-2.5 py-1 rounded border border-[#076633] text-[#076633] font-semibold bg-white"
                      >
                        Mark Sent
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
