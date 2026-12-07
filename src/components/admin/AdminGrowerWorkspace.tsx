import { useState } from 'react';
import { Bell, CheckCircle2, Sprout } from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import type {
  AdminRole,
  GrowerSubmissionRecord,
  ProductCategory,
  ProductFollowRecord,
} from '../../types';

interface AdminGrowerWorkspaceProps {
  submissions: GrowerSubmissionRecord[];
  categories: ProductCategory[];
  productFollows: ProductFollowRecord[];
  role: AdminRole;
  onRefresh: () => Promise<void>;
}

export function AdminGrowerWorkspace({
  submissions,
  categories,
  productFollows,
  role,
  onRefresh,
}: AdminGrowerWorkspaceProps) {
  const canSubmit =
    role === 'owner' || role === 'manager' || role === 'operations_staff' || role === 'grower';
  const canReview =
    role === 'owner' ||
    role === 'manager' ||
    role === 'operations_staff' ||
    role === 'catalogue_staff';

  const [produceName, setProduceName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || 'cat-veg');
  const [unit, setUnit] = useState('Per kg');
  const [estimatedQuantity, setEstimatedQuantity] = useState('20');
  const [targetPriceMwk, setTargetPriceMwk] = useState('2500');
  const [harvestWindow, setHarvestWindow] = useState('This Wednesday Harvest');
  const [growerPhone, setGrowerPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const activeFollows = productFollows.filter((f) => f.status === 'active');

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      await api.submitGrowerSupply({
        produceName: produceName.trim(),
        categoryId,
        unit: unit.trim() || 'Per kg',
        estimatedQuantity: Number(estimatedQuantity || 1),
        targetPriceMwk: Number(targetPriceMwk || 0),
        harvestWindow: harvestWindow.trim() || 'This Wednesday',
        growerPhone: growerPhone.trim(),
        notes: notes.trim(),
      });
      setProduceName('');
      setNotes('');
      setNotice('Harvest lot submitted for management review.');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit grower supply lot.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (
    sub: GrowerSubmissionRecord,
    status: GrowerSubmissionRecord['status']
  ) => {
    setError('');
    setNotice('');
    setUpdatingId(sub.id);
    try {
      await api.reviewGrowerSubmission(sub.id, {
        status,
        reviewerNote: reviewNotes[sub.id] ?? sub.reviewerNote ?? '',
      });
      setNotice(`Updated "${sub.produceName}" to ${status.replace(/_/g, ' ')}.`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to review submission.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#18291F]">
          Partner Grower Supply &amp; Seasonal Waitlist
        </h2>
        <p className="text-xs text-[#4D6254]">
          Submit upcoming farm harvest lots for Wednesday boxes and inspect customer waitlist demand.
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

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {canSubmit && (
          <form
            onSubmit={handleCreate}
            className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs h-fit"
          >
            <div className="flex items-center gap-2 pb-2 border-b border-[#D8E1D3]">
              <Sprout className="w-4 h-4 text-[#045D2B]" />
              <h3 className="font-display text-base font-semibold text-[#18291F]">
                Submit Harvest Supply Lot
              </h3>
            </div>

            <div>
              <label className="block font-medium text-[#18291F] mb-1">Produce / Item *</label>
              <input
                type="text"
                required
                value={produceName}
                onChange={(e) => setProduceName(e.target.value)}
                placeholder="e.g. Organic Spinach"
                className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block font-medium text-[#18291F] mb-1">Category</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium text-[#18291F] mb-1">Unit</label>
                <input
                  type="text"
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="Per kg / bunch"
                  className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                />
              </div>
              <div>
                <label className="block font-medium text-[#18291F] mb-1">Est. Quantity</label>
                <input
                  type="number"
                  min={1}
                  value={estimatedQuantity}
                  onChange={(e) => setEstimatedQuantity(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-[#18291F] mb-1">Target Cost (MWK)</label>
                <input
                  type="number"
                  min={0}
                  value={targetPriceMwk}
                  onChange={(e) => setTargetPriceMwk(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block font-medium text-[#18291F] mb-1">Harvest Window</label>
              <input
                type="text"
                value={harvestWindow}
                onChange={(e) => setHarvestWindow(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
              />
            </div>

            <div>
              <label className="block font-medium text-[#18291F] mb-1">Grower Phone</label>
              <input
                type="tel"
                value={growerPhone}
                onChange={(e) => setGrowerPhone(e.target.value)}
                placeholder="+265 ..."
                className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
              />
            </div>

            <div>
              <label className="block font-medium text-[#18291F] mb-1">Notes</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Quality grade, organic inputs, harvest readiness..."
                className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting || produceName.trim().length < 2}
              className="w-full py-2.5 rounded-lg bg-[#045D2B] text-white font-semibold hover:bg-[#0A8830] disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Supply Lot'}
            </button>
          </form>
        )}

        {/* Submissions Queue */}
        <div className={`${canSubmit ? 'lg:col-span-2' : 'lg:col-span-3'} space-y-4`}>
          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Harvest Supply Lots ({submissions.length})
            </h3>
            {submissions.length === 0 ? (
              <p className="text-[#4D6254]">No grower harvest lots submitted yet.</p>
            ) : (
              <div className="space-y-3">
                {submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-4 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-sm text-[#18291F]">{sub.produceName}</p>
                        <p className="text-[#4D6254]">
                          {sub.growerName}
                          {sub.growerPhone ? ` · ${sub.growerPhone}` : ''} · {sub.harvestWindow}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="px-2 py-0.5 rounded bg-white border border-[#D8E1D3] text-[#045D2B] uppercase font-mono text-[10px] font-semibold">
                          {sub.status.replace(/_/g, ' ')}
                        </span>
                        <p className="font-mono text-[#18291F] mt-1">
                          {sub.estimatedQuantity} × {sub.unit} · {formatMwk(sub.targetPriceMwk)}
                        </p>
                      </div>
                    </div>

                    {sub.notes && <p className="text-[#4D6254]">{sub.notes}</p>}
                    {sub.reviewerNote && (
                      <p className="text-[#045D2B] font-medium">
                        Reviewer Note: {sub.reviewerNote}
                      </p>
                    )}

                    {canReview && (
                      <div className="pt-2 border-t border-[#D8E1D3] space-y-2">
                        <input
                          type="text"
                          value={reviewNotes[sub.id] ?? sub.reviewerNote ?? ''}
                          onChange={(e) =>
                            setReviewNotes((prev) => ({ ...prev, [sub.id]: e.target.value }))
                          }
                          placeholder="Reviewer note for grower..."
                          className="w-full px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-white"
                        />
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            ['under_review', 'approved', 'declined', 'converted_to_stock'] as const
                          ).map((st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={updatingId === sub.id || sub.status === st}
                              onClick={() => handleReview(sub, st)}
                              className={`px-2.5 py-1 rounded-lg font-semibold border ${
                                sub.status === st
                                  ? 'bg-[#045D2B] text-white border-[#045D2B]'
                                  : 'bg-white text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
                              }`}
                            >
                              {st.replace(/_/g, ' ')}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#045D2B]" />
              <h3 className="font-display text-base font-semibold text-[#18291F]">
                Active Seasonal Waitlist Signals ({activeFollows.length})
              </h3>
            </div>
            {activeFollows.length === 0 ? (
              <p className="text-[#4D6254]">No active out-of-stock/seasonal alerts currently waiting.</p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {activeFollows.slice(0, 12).map((f) => (
                  <div
                    key={f.id}
                    className="p-2.5 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] flex items-center justify-between gap-2"
                  >
                    <span className="font-medium text-[#18291F] truncate">{f.productName}</span>
                    <span className="text-[11px] font-mono text-[#045D2B] uppercase shrink-0">
                      {f.channel}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
