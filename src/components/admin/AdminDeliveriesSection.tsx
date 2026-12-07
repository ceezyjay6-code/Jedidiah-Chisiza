import { useState } from 'react';
import { CheckCircle2, Plus, Save, Truck } from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import type { AdminRole, DeliveryArea, DeliveryConfig, DeliveryWindowStatus, ManagementAnalytics } from '../../types';

interface AdminDeliveriesSectionProps {
  analytics: ManagementAnalytics;
  deliveryConfig: DeliveryConfig;
  deliveryWindow: DeliveryWindowStatus;
  role: AdminRole;
  onRefresh: () => Promise<void>;
  onDrilldownOrders: (orderIds: string[]) => void;
}

export function AdminDeliveriesSection({
  analytics,
  deliveryConfig,
  deliveryWindow,
  role,
  onRefresh,
  onDrilldownOrders,
}: AdminDeliveriesSectionProps) {
  const canEdit = role === 'owner' || role === 'manager' || role === 'operations_staff';
  const { deliveries } = analytics;

  const [draft, setDraft] = useState<DeliveryConfig>(() =>
    JSON.parse(JSON.stringify(deliveryConfig)) as DeliveryConfig
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState('');

  const updateArea = (index: number, patch: Partial<DeliveryArea>) => {
    setDraft((prev) => ({
      ...prev,
      areas: prev.areas.map((a, idx) => (idx === index ? { ...a, ...patch } : a)),
    }));
  };

  const addZone = () => {
    setDraft((prev) => ({
      ...prev,
      areas: [
        ...prev.areas,
        {
          id: `area-${Date.now()}`,
          name: 'New Lilongwe Zone',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Wednesday route',
        },
      ],
    }));
  };

  const handleSave = async () => {
    setSaving(true);
    setSavedNotice(false);
    setError('');
    try {
      await api.updateDeliveryConfig(draft);
      await onRefresh();
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save delivery settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#1A2E22]">
          Delivery Operations & Zone Settings
        </h2>
        <p className="text-xs text-[#526658]">
          Live Lilongwe route workload, fulfilment velocity, and delivery zone configuration.
        </p>
      </div>

      {/* Operational Delivery KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-3.5">
          <p className="text-[11px] text-[#526658]">Awaiting Dispatch</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#076633] mt-0.5">
            {deliveries.awaitingDispatchCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-3.5">
          <p className="text-[11px] text-[#526658]">Out for Delivery</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#1A2E22] mt-0.5">
            {deliveries.dispatchedCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-3.5">
          <p className="text-[11px] text-[#526658]">Completion Rate</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#076633] mt-0.5">
            {deliveries.deliveryCompletionRatePct !== null
              ? `${deliveries.deliveryCompletionRatePct}%`
              : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-3.5">
          <p className="text-[11px] text-[#526658]">Avg Fulfilment Time</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#1A2E22] mt-0.5">
            {deliveries.avgFulfilmentHours !== null ? `${deliveries.avgFulfilmentHours}h` : '—'}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-3.5">
          <p className="text-[11px] text-[#526658]">Overdue / Late</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-amber-700 mt-0.5">
            {deliveries.lateDeliveriesCount}
          </p>
        </div>
      </div>

      {/* Zone Breakdown & Daily Prep Workload */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 rounded-2xl border border-[#DCE3D7] bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#DCE3D7] bg-[#EFF2EC]/70">
            <h3 className="font-display text-base font-semibold text-[#1A2E22]">
              Zone Demand & Fulfilment Status
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8F7F3] text-[#526658] border-b border-[#DCE3D7]">
                <tr>
                  <th className="py-2.5 px-4">Delivery Area</th>
                  <th className="py-2.5 px-4 text-right">Orders</th>
                  <th className="py-2.5 px-4 text-right">Awaiting</th>
                  <th className="py-2.5 px-4 text-right">Delivered</th>
                  <th className="py-2.5 px-4 text-right">Revenue</th>
                  <th className="py-2.5 px-4">14d Trend</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3D7]">
                {deliveries.zones.map((z) => (
                  <tr key={z.areaId} className="hover:bg-[#F8F7F3]">
                    <td className="py-2.5 px-4 font-semibold text-[#1A2E22]">
                      <button
                        type="button"
                        disabled={z.orderIds.length === 0}
                        onClick={() => z.orderIds.length > 0 && onDrilldownOrders(z.orderIds)}
                        className="hover:text-[#076633] text-left disabled:cursor-default"
                      >
                        {z.areaName}
                      </button>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">{z.totalOrders}</td>
                    <td className="py-2.5 px-4 text-right font-mono text-amber-700">
                      {z.awaitingDispatch}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-[#076633]">
                      {z.delivered}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold">
                      {formatMwk(z.revenueMwk)}
                    </td>
                    <td className="py-2.5 px-4">{z.demandTrend}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-3">
          <h3 className="font-display text-base font-semibold text-[#1A2E22]">
            Scheduled Dispatch Workload
          </h3>
          {deliveries.workloadByDay.length === 0 ? (
            <p className="text-xs text-[#526658]">No scheduled delivery runs recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {deliveries.workloadByDay.slice(0, 8).map((day) => (
                <button
                  key={day.date}
                  type="button"
                  onClick={() => onDrilldownOrders(day.orderIds)}
                  className="w-full rounded-xl border border-[#DCE3D7] bg-[#F8F7F3] p-3 flex items-center justify-between text-left hover:border-[#078A2F] text-xs"
                >
                  <div>
                    <p className="font-mono font-semibold text-[#1A2E22]">{day.date}</p>
                    <p className="text-[11px] text-[#526658]">
                      {day.orderCount} order(s) · {day.awaitingCount} awaiting dispatch
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-[#076633]">
                    {formatMwk(day.totalMwk)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Delivery Rules & Zones Configuration */}
      <div className="rounded-2xl border border-[#DCE3D7] bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#DCE3D7]">
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#076633]" />
            <div>
              <h3 className="font-display text-base font-semibold text-[#1A2E22]">
                Delivery Window & Lilongwe Zones Configuration
              </h3>
              <p className="text-[11px] text-[#526658]">
                Live status: {deliveryWindow.bannerMessage}
              </p>
            </div>
          </div>

          {canEdit && (
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#078A2F] text-white text-xs font-semibold hover:bg-[#076633] disabled:opacity-60"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{saving ? 'Saving...' : 'Save Delivery Settings'}</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="md:col-span-2">
            <label className="block font-medium text-[#1A2E22] mb-1">Schedule Summary</label>
            <input
              type="text"
              disabled={!canEdit}
              value={draft.scheduleSummary}
              onChange={(e) => setDraft({ ...draft, scheduleSummary: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#1A2E22] mb-1">Cutoff Day & Hour</label>
            <div className="flex gap-2">
              <input
                type="text"
                disabled={!canEdit}
                value={draft.cutoffDayLabel}
                onChange={(e) => setDraft({ ...draft, cutoffDayLabel: e.target.value })}
                className="flex-1 px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
              />
              <input
                type="number"
                min={0}
                max={23}
                disabled={!canEdit}
                value={draft.cutoffHourLocal}
                onChange={(e) => setDraft({ ...draft, cutoffHourLocal: Number(e.target.value) })}
                className="w-20 px-2 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] font-mono"
              />
            </div>
          </div>
          <div>
            <label className="block font-medium text-[#1A2E22] mb-1">Next Delivery Text</label>
            <input
              type="text"
              disabled={!canEdit}
              value={draft.nextDeliveryDateText}
              onChange={(e) => setDraft({ ...draft, nextDeliveryDateText: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#1A2E22] mb-1">Pickup Location</label>
            <input
              type="text"
              disabled={!canEdit}
              value={draft.pickupLocation}
              onChange={(e) => setDraft({ ...draft, pickupLocation: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
            />
          </div>
          <div>
            <label className="block font-medium text-[#1A2E22] mb-1">
              WhatsApp Ordering Number
            </label>
            <input
              type="text"
              disabled={!canEdit}
              value={draft.whatsappNumber ?? '+265984892224'}
              onChange={(e) => setDraft({ ...draft, whatsappNumber: e.target.value })}
              placeholder="+265984892224"
              className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] font-mono"
            />
          </div>
          <div className="flex flex-col justify-end gap-2">
            <label className="inline-flex items-center gap-2 font-medium text-[#1A2E22]">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.vehicleDispatched}
                onChange={(e) => setDraft({ ...draft, vehicleDispatched: e.target.checked })}
                className="accent-[#076633]"
              />
              <span>Delivery Vehicle Currently Dispatched</span>
            </label>
            <label className="inline-flex items-center gap-2 font-medium text-[#1A2E22]">
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={draft.allowNextCycleQueueing}
                onChange={(e) => setDraft({ ...draft, allowNextCycleQueueing: e.target.checked })}
                className="accent-[#076633]"
              />
              <span>Queue Post-Cutoff Orders to Next Run</span>
            </label>
          </div>
        </div>

        {/* Zones table editor */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#1A2E22]">Lilongwe Delivery Areas</p>
              <p className="text-[11px] text-[#076633]">
                Storefront Policy: Free Delivery (MWK 0) and Zero Minimum Spend across all active zones.
              </p>
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={addZone}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#076633] hover:underline"
              >
                <Plus className="w-3.5 h-3.5" /> Add Zone
              </button>
            )}
          </div>
          <div className="overflow-x-auto border border-[#DCE3D7] rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#EFF2EC] text-[#1A2E22]">
                <tr>
                  <th className="py-2 px-3">Zone Name</th>
                  <th className="py-2 px-3">Route Note</th>
                  <th className="py-2 px-3">Delivery Fee</th>
                  <th className="py-2 px-3">Minimum Spend</th>
                  <th className="py-2 px-3">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3D7]">
                {draft.areas.map((area, idx) => (
                  <tr key={area.id}>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={area.name}
                        onChange={(e) => updateArea(idx, { name: e.target.value })}
                        className="w-full px-2 py-1 rounded border border-[#DCE3D7] bg-[#F8F7F3]"
                      />
                    </td>
                    <td className="py-2 px-3">
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={area.notes}
                        onChange={(e) => updateArea(idx, { notes: e.target.value })}
                        className="w-full px-2 py-1 rounded border border-[#DCE3D7] bg-[#F8F7F3]"
                      />
                    </td>
                    <td className="py-2 px-3 font-mono font-semibold text-[#076633]">
                      Free (MWK 0)
                    </td>
                    <td className="py-2 px-3 text-[#526658]">None</td>
                    <td className="py-2 px-3">
                      <input
                        type="checkbox"
                        disabled={!canEdit}
                        checked={area.active}
                        onChange={(e) => updateArea(idx, { active: e.target.checked })}
                        className="accent-[#076633]"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {error && (
          <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
        {savedNotice && (
          <p className="inline-flex items-center gap-1.5 text-xs text-[#076633] font-medium">
            <CheckCircle2 className="w-4 h-4" /> Delivery schedule & zones updated on storefront.
          </p>
        )}
      </div>
    </div>
  );
}
