import { useState } from 'react';
import { Banknote, Megaphone, Plus, Trash2 } from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import type {
  AdminRole,
  Campaign,
  ExpenseRecord,
  ManagementAnalytics,
  Product,
} from '../../types';

interface AdminMarketingFinanceSectionProps {
  analytics: ManagementAnalytics;
  campaigns: Campaign[];
  expenses: ExpenseRecord[];
  products: Product[];
  role: AdminRole;
  onRefresh: () => Promise<void>;
}

export function AdminMarketingFinanceSection({
  analytics,
  campaigns,
  expenses,
  products,
  role,
  onRefresh,
}: AdminMarketingFinanceSectionProps) {
  const canEdit = role === 'owner' || role === 'manager';
  const isOwner = role === 'owner';
  const { marketing, financials } = analytics;

  const [subTab, setSubTab] = useState<'marketing' | 'finance'>('marketing');

  // Campaign form state
  const [campName, setCampName] = useState('');
  const [campCode, setCampCode] = useState('');
  const [campSeason, setCampSeason] = useState<'rainy' | 'harvest' | 'festive'>('harvest');
  const [campHeadline, setCampHeadline] = useState('');
  const [campDesc, setCampDesc] = useState('');
  const [campProducts, setCampProducts] = useState<string[]>([]);
  const [campActive, setCampActive] = useState(true);
  const [campSaving, setCampSaving] = useState(false);

  // Expense form state
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expCat, setExpCat] = useState<ExpenseRecord['category']>('procurement');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expSaving, setExpSaving] = useState(false);

  const [error, setError] = useState('');

  const availableProducts = products.filter(
    (p) => p.published && p.availability !== 'out_of_stock'
  );

  const toggleProductChoice = (id: string) => {
    setCampProducts((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCreateCampaign = async () => {
    setError('');
    setCampSaving(true);
    try {
      await api.createCampaign({
        name: campName.trim(),
        code: campCode.trim(),
        seasonTag: campSeason,
        headline: campHeadline.trim() || campName.trim(),
        description: campDesc.trim(),
        featuredProductIds: campProducts,
        active: campActive,
      });
      setCampName('');
      setCampCode('');
      setCampHeadline('');
      setCampDesc('');
      setCampProducts([]);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create campaign.');
    } finally {
      setCampSaving(false);
    }
  };

  const handleToggleCampaign = async (camp: Campaign) => {
    try {
      await api.updateCampaign(camp.id, { ...camp, active: !camp.active });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update campaign.');
    }
  };

  const handleAddExpense = async () => {
    setError('');
    setExpSaving(true);
    try {
      await api.createExpense({
        date: expDate,
        category: expCat,
        description: expDesc.trim(),
        amountMwk: Number(expAmount),
      });
      setExpDesc('');
      setExpAmount('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record expense.');
    } finally {
      setExpSaving(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    try {
      await api.deleteExpense(id);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove expense.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1A2E22]">
            Marketing, Funnel & Financial Ledger
          </h2>
          <p className="text-xs text-[#526658]">
            First-party storefront conversion tracking, seasonal campaigns, MWK cashflow, and operating expenses.
          </p>
        </div>

        <div className="flex gap-1.5 p-1 rounded-xl bg-[#EFF2EC] w-fit">
          <button
            type="button"
            onClick={() => setSubTab('marketing')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'marketing'
                ? 'bg-white text-[#076633] shadow-sm'
                : 'text-[#526658] hover:text-[#1A2E22]'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>Marketing & Funnel</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('finance')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              subTab === 'finance'
                ? 'bg-white text-[#076633] shadow-sm'
                : 'text-[#526658] hover:text-[#1A2E22]'
            }`}
          >
            <Banknote className="w-3.5 h-3.5" />
            <span>Financial Intelligence</span>
          </button>
        </div>
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {subTab === 'marketing' && (
        <div className="space-y-6">
          {/* Real Funnel */}
          <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-[#1A2E22]">
                First-Party Customer Funnel ({analytics.period})
              </h3>
              <span className="text-[11px] font-mono text-[#526658]">
                {marketing.totalEventsRecorded} event(s) captured
              </span>
            </div>

            {!marketing.trackingActive ? (
              <p className="text-xs text-[#526658] bg-[#F8F7F3] border border-[#DCE3D7] rounded-xl p-4">
                Storefront event tracking is live, and no visitor events have been recorded in this period yet. Visit the customer storefront to begin populating real funnel metrics.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {[
                  { label: 'Visits', val: marketing.funnel.visits },
                  { label: 'Product Views', val: marketing.funnel.productViews },
                  { label: 'Add to Cart', val: marketing.funnel.addToCarts },
                  { label: 'Checkout Starts', val: marketing.funnel.checkoutStarts },
                  { label: 'WhatsApp Handoffs', val: marketing.funnel.whatsappCheckouts },
                  { label: 'Enquiries', val: marketing.funnel.enquiriesSubmitted },
                  { label: 'Orders Recorded', val: marketing.funnel.ordersCompleted },
                ].map((step) => (
                  <div
                    key={step.label}
                    className="rounded-xl border border-[#DCE3D7] bg-[#F8F7F3] p-3"
                  >
                    <p className="text-[11px] text-[#526658]">{step.label}</p>
                    <p className="font-mono tabular-nums text-xl font-semibold text-[#076633] mt-0.5">
                      {step.val}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-4 text-xs text-[#526658] pt-1">
              <span>
                Add-to-Cart Rate:{' '}
                <strong className="font-mono text-[#1A2E22]">
                  {marketing.funnel.addToCartRatePct !== null
                    ? `${marketing.funnel.addToCartRatePct}%`
                    : 'Not tracked'}
                </strong>
              </span>
              <span>
                Checkout Completion:{' '}
                <strong className="font-mono text-[#1A2E22]">
                  {marketing.funnel.checkoutCompletionRatePct !== null
                    ? `${marketing.funnel.checkoutCompletionRatePct}%`
                    : 'Not tracked'}
                </strong>
              </span>
              <span>
                Overall Visit → Order:{' '}
                <strong className="font-mono text-[#076633]">
                  {marketing.funnel.conversionRatePct !== null
                    ? `${marketing.funnel.conversionRatePct}%`
                    : 'Not tracked'}
                </strong>
              </span>
            </div>

            {(marketing.topViewedProducts.length > 0 || marketing.categoryInterest.length > 0) && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#DCE3D7]">
                {marketing.topViewedProducts.length > 0 && (
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-[#1A2E22]">
                      Most Viewed &amp; Requested Products
                    </p>
                    <div className="divide-y divide-[#DCE3D7] border border-[#DCE3D7] rounded-xl">
                      {marketing.topViewedProducts.slice(0, 5).map((item) => (
                        <div key={item.productId} className="px-3 py-2 flex justify-between">
                          <span className="font-medium text-[#1A2E22] truncate pr-2">
                            {item.productName}
                          </span>
                          <span className="font-mono text-[#076633] shrink-0">
                            {item.views} views · {item.addToCarts} adds · {item.enquiries} req
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {marketing.categoryInterest.length > 0 && (
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-[#1A2E22]">Category Interest</p>
                    <div className="divide-y divide-[#DCE3D7] border border-[#DCE3D7] rounded-xl">
                      {marketing.categoryInterest.slice(0, 5).map((cat) => (
                        <div key={cat.categoryId} className="px-3 py-2 flex justify-between">
                          <span className="font-medium text-[#1A2E22] truncate pr-2">
                            {cat.categoryName}
                          </span>
                          <span className="font-mono text-[#076633] shrink-0">
                            {cat.interactions} filters · {cat.productViews} views · {cat.addToCarts} adds
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Campaigns & Attribution */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-3">
              <h3 className="font-display text-base font-semibold text-[#1A2E22]">
                Seasonal Campaigns & Link Attribution
              </h3>
              {campaigns.length === 0 ? (
                <p className="text-xs text-[#526658]">
                  No seasonal campaigns configured yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {campaigns.map((camp) => {
                    const perf = marketing.campaignPerformance.find(
                      (p) => p.campaignId === camp.id
                    );
                    return (
                      <div
                        key={camp.id}
                        className="rounded-xl border border-[#DCE3D7] bg-[#F8F7F3] p-3.5 space-y-2 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#1A2E22]">{camp.headline}</p>
                            <p className="font-mono text-[11px] text-[#076633]">
                              ?campaign={camp.code} · {camp.seasonTag}
                            </p>
                          </div>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => handleToggleCampaign(camp)}
                              className={`px-2.5 py-1 rounded-lg font-semibold ${
                                camp.active
                                  ? 'bg-[#076633] text-white'
                                  : 'bg-white border border-[#DCE3D7] text-[#526658]'
                              }`}
                            >
                              {camp.active ? 'Active' : 'Inactive'}
                            </button>
                          )}
                        </div>
                        {perf && (
                          <p className="text-[11px] text-[#526658]">
                            Attributed visits: <span className="font-mono">{perf.visits}</span> ·
                            Orders: <span className="font-mono">{perf.ordersCount}</span> · Revenue:{' '}
                            <span className="font-mono font-semibold text-[#076633]">
                              {formatMwk(perf.revenueMwk)}
                            </span>
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {canEdit && (
              <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-3">
                <h3 className="font-display text-base font-semibold text-[#1A2E22]">
                  Create Seasonal Campaign
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">Campaign Name</label>
                    <input
                      type="text"
                      value={campName}
                      onChange={(e) => setCampName(e.target.value)}
                      placeholder="Rainy Season Seedlings"
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">URL Code</label>
                    <input
                      type="text"
                      value={campCode}
                      onChange={(e) => setCampCode(e.target.value)}
                      placeholder="RAINY26"
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] font-mono uppercase"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">Season Tag</label>
                    <select
                      value={campSeason}
                      onChange={(e) =>
                        setCampSeason(e.target.value as 'rainy' | 'harvest' | 'festive')
                      }
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    >
                      <option value="harvest">Harvest</option>
                      <option value="rainy">Rainy Season</option>
                      <option value="festive">Festive</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">Headline</label>
                    <input
                      type="text"
                      value={campHeadline}
                      onChange={(e) => setCampHeadline(e.target.value)}
                      placeholder="Fresh Rainy Season Harvest"
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    />
                  </div>
                </div>
                <div className="text-xs">
                  <label className="block font-medium text-[#1A2E22] mb-1">
                    Highlight Available Produce (out-of-stock excluded automatically)
                  </label>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]">
                    {availableProducts.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleProductChoice(p.id)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                          campProducts.includes(p.id)
                            ? 'bg-[#076633] text-white border-[#076633]'
                            : 'bg-white text-[#1A2E22] border-[#DCE3D7]'
                        }`}
                      >
                        {p.name}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={campActive}
                    onChange={(e) => setCampActive(e.target.checked)}
                    className="accent-[#076633]"
                  />
                  <span>Activate immediately on storefront</span>
                </label>
                <div>
                  <button
                    type="button"
                    disabled={campSaving || !campName.trim() || !campCode.trim()}
                    onClick={handleCreateCampaign}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#078A2F] text-white text-xs font-semibold hover:bg-[#076633] disabled:opacity-60"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{campSaving ? 'Saving...' : 'Launch Campaign'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'finance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
              <p className="text-xs text-[#526658]">Gross Product Sales</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#1A2E22] mt-1">
                {formatMwk(financials.grossSalesMwk)}
              </p>
              <p className="text-[11px] text-[#526658]">
                Delivery fees: {formatMwk(financials.deliveryChargesMwk)}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
              <p className="text-xs text-[#526658]">Net Sales (After Disc/Refund)</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#076633] mt-1">
                {formatMwk(financials.netSalesMwk)}
              </p>
              <p className="text-[11px] text-[#526658]">
                Discounts {formatMwk(financials.discountsMwk)} · Refunds {formatMwk(financials.refundsMwk)}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
              <p className="text-xs text-[#526658]">Cash Received</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#076633] mt-1">
                {formatMwk(financials.cashReceivedMwk)}
              </p>
              <p className="text-[11px] text-[#526658]">
                Verified: {formatMwk(financials.verifiedPaidMwk ?? financials.cashReceivedMwk)} ·
                Unverified: {formatMwk(financials.unverifiedReportedMwk ?? 0)}
              </p>
              <p className="text-[11px] text-[#526658]">
                Outstanding: {formatMwk(financials.outstandingPaymentsMwk)}
              </p>
            </div>
            <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
              <p className="text-xs text-[#526658]">Verified Operating Profit</p>
              <p className="font-mono tabular-nums text-xl font-semibold text-[#1A2E22] mt-1">
                {financials.estimatedOperatingProfitMwk !== null
                  ? formatMwk(financials.estimatedOperatingProfitMwk)
                  : 'Cost data needed'}
              </p>
              <p className="text-[11px] text-[#526658]">
                Expenses logged: {formatMwk(financials.totalExpensesMwk)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Payment methods + Expenses list */}
            <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-4">
              <h3 className="font-display text-base font-semibold text-[#1A2E22]">
                Payment Method Mix & Recorded Expenses
              </h3>
              {financials.paymentMethodBreakdown.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  {financials.paymentMethodBreakdown.map((pm) => (
                    <div
                      key={pm.method}
                      className="flex justify-between px-3 py-2 rounded-lg bg-[#F8F7F3] border border-[#DCE3D7]"
                    >
                      <span className="capitalize font-medium text-[#1A2E22]">
                        {pm.method.replace(/_/g, ' ')} ({pm.count})
                      </span>
                      <span className="font-mono font-semibold text-[#076633]">
                        {formatMwk(pm.totalMwk)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-[#DCE3D7] space-y-2">
                <p className="text-xs font-semibold text-[#1A2E22]">
                  Expense Ledger ({expenses.length})
                </p>
                {expenses.length === 0 ? (
                  <p className="text-xs text-[#526658]">
                    No farm/delivery expenses recorded yet. Log expenses to compute net operating profit.
                  </p>
                ) : (
                  <div className="divide-y divide-[#DCE3D7] border border-[#DCE3D7] rounded-xl max-h-56 overflow-y-auto">
                    {expenses.map((exp) => (
                      <div
                        key={exp.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <p className="font-medium text-[#1A2E22]">{exp.description}</p>
                          <p className="text-[11px] text-[#526658] capitalize">
                            {exp.date} · {exp.category.replace(/_/g, ' ')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-[#1A2E22]">
                            {formatMwk(exp.amountMwk)}
                          </span>
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(exp.id)}
                              className="p-1 text-red-700 hover:bg-red-50 rounded"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {canEdit && (
              <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-3 h-fit">
                <h3 className="font-display text-base font-semibold text-[#1A2E22]">
                  Record Farm or Delivery Expense
                </h3>
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-[#1A2E22] mb-1">Date</label>
                      <input
                        type="date"
                        value={expDate}
                        onChange={(e) => setExpDate(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#1A2E22] mb-1">Category</label>
                      <select
                        value={expCat}
                        onChange={(e) =>
                          setExpCat(e.target.value as ExpenseRecord['category'])
                        }
                        className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                      >
                        <option value="procurement">Harvest / Procurement</option>
                        <option value="delivery_fuel">Delivery Fuel & Van</option>
                        <option value="nursery_inputs">Nursery Inputs</option>
                        <option value="labour">Farm Labour</option>
                        <option value="operations">General Operations</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">Description</label>
                    <input
                      type="text"
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      placeholder="e.g. Wednesday Lilongwe van diesel"
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">Amount (MWK)</label>
                    <input
                      type="number"
                      min={1}
                      value={expAmount}
                      onChange={(e) => setExpAmount(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] font-mono"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={expSaving || !expDesc.trim() || !expAmount}
                    onClick={handleAddExpense}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#078A2F] text-white font-semibold hover:bg-[#076633] disabled:opacity-60"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{expSaving ? 'Recording...' : 'Record Expense'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
