import { useState } from 'react';
import { AlertTriangle, CheckCircle2, MapPin, Phone, Truck } from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import type { AdminRole, DriverDeliveryStop } from '../../types';

interface AdminDriverWorkspaceProps {
  deliveries: DriverDeliveryStop[];
  role: AdminRole;
  onRefresh: () => Promise<void>;
}

export function AdminDriverWorkspace({ deliveries, role, onRefresh }: AdminDriverWorkspaceProps) {
  const [notesByOrder, setNotesByOrder] = useState<Record<string, string>>({});
  const [issueByOrder, setIssueByOrder] = useState<Record<string, string>>({});
  const [cashByOrder, setCashByOrder] = useState<Record<string, string>>({});
  const [refByOrder, setRefByOrder] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  const activeStops = deliveries.filter((d) => d.status !== 'delivered');
  const completedStops = deliveries.filter((d) => d.status === 'delivered');

  const handleUpdateStop = async (
    stop: DriverDeliveryStop,
    patch: Parameters<typeof api.updateDriverDelivery>[1],
    successText: string
  ) => {
    setError('');
    setFeedback('');
    setSavingId(stop.orderId);
    try {
      await api.updateDriverDelivery(stop.orderId, patch);
      setFeedback(`${stop.reference}: ${successText}`);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update delivery stop.');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#18291F]">
            Driver Route &amp; Delivery Stop Sheet
          </h2>
          <p className="text-xs text-[#4D6254]">
            {role === 'driver'
              ? 'Your assigned and open Lilongwe Wednesday route stops. Update dispatch, collection, or delivery exceptions cleanly.'
              : 'Live Lilongwe Wednesday delivery stop sheet across active and completed drops.'}
          </p>
        </div>
        <div className="flex gap-3 text-xs">
          <div className="rounded-xl border border-[#D8E1D3] bg-white px-3.5 py-2">
            <span className="text-[#4D6254]">Active Stops: </span>
            <strong className="font-mono text-[#045D2B]">{activeStops.length}</strong>
          </div>
          <div className="rounded-xl border border-[#D8E1D3] bg-white px-3.5 py-2">
            <span className="text-[#4D6254]">Delivered: </span>
            <strong className="font-mono text-[#18291F]">{completedStops.length}</strong>
          </div>
        </div>
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
          {error}
        </p>
      )}
      {feedback && (
        <p className="text-xs text-[#045D2B] bg-[#EEF2EA] border border-[#D8E1D3] rounded-xl px-4 py-2.5 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </p>
      )}

      {deliveries.length === 0 ? (
        <div className="rounded-2xl border border-[#D8E1D3] bg-white p-8 text-center text-xs text-[#4D6254]">
          No confirmed, preparing, or dispatched delivery stops currently queued.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {deliveries.map((stop) => {
            const proofVal = notesByOrder[stop.orderId] ?? stop.deliveryProofNote ?? '';
            const issueVal = issueByOrder[stop.orderId] ?? stop.failedDeliveryReason ?? '';
            const cashVal =
              cashByOrder[stop.orderId] ??
              String(stop.paidAmountMwk > 0 ? stop.paidAmountMwk : stop.totalMwk);
            const refVal = refByOrder[stop.orderId] ?? '';
            const busy = savingId === stop.orderId;

            return (
              <div
                key={stop.orderId}
                className={`rounded-2xl border p-5 space-y-3 text-xs bg-white ${
                  stop.status === 'delivered'
                    ? 'border-[#045D2B]/30 bg-[#EEF2EA]/35'
                    : 'border-[#D8E1D3]'
                }`}
              >
                <div className="flex items-start justify-between gap-3 pb-2.5 border-b border-[#D8E1D3]">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-semibold text-sm text-[#045D2B]">
                        {stop.reference}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#EEF2EA] text-[#045D2B] uppercase font-mono text-[10px] font-semibold">
                        {stop.status}
                      </span>
                    </div>
                    <p className="font-semibold text-[#18291F] mt-1">{stop.customerName}</p>
                    <a
                      href={`tel:${stop.customerPhone}`}
                      className="inline-flex items-center gap-1 text-[#045D2B] font-mono hover:underline"
                    >
                      <Phone className="w-3 h-3" />
                      <span>{stop.customerPhone}</span>
                    </a>
                  </div>

                  <div className="text-right">
                    <p className="font-mono text-sm font-semibold text-[#18291F]">
                      {formatMwk(stop.totalMwk)}
                    </p>
                    <p className="text-[11px] text-[#4D6254] capitalize">
                      {stop.paymentMethod.replace(/_/g, ' ')} · {stop.paymentStatus}
                    </p>
                  </div>
                </div>

                <div className="space-y-1 text-[#4D6254]">
                  <p className="flex items-start gap-1.5 text-[#18291F]">
                    <MapPin className="w-3.5 h-3.5 text-[#045D2B] shrink-0 mt-0.5" />
                    <span>
                      <strong>{stop.deliveryAreaName}:</strong> {stop.deliveryAddress}
                    </span>
                  </p>
                  {stop.deliveryInstructions && (
                    <p className="italic">Instructions: {stop.deliveryInstructions}</p>
                  )}
                  <p>
                    <strong>Items:</strong> {stop.itemsSummary}
                  </p>
                  <p className="font-mono text-[11px]">
                    Scheduled: {stop.scheduledDeliveryDate}
                    {stop.assignedDriver ? ` · Driver: ${stop.assignedDriver}` : ''}
                  </p>
                </div>

                {stop.failedDeliveryReason && (
                  <p className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-950 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                    <span>Last logged issue: {stop.failedDeliveryReason}</span>
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <input
                    type="text"
                    value={proofVal}
                    onChange={(e) =>
                      setNotesByOrder((p) => ({ ...p, [stop.orderId]: e.target.value }))
                    }
                    placeholder="Handover note / receiver name..."
                    className="px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                  <input
                    type="number"
                    min={0}
                    value={cashVal}
                    onChange={(e) =>
                      setCashByOrder((p) => ({ ...p, [stop.orderId]: e.target.value }))
                    }
                    placeholder="Cash / mobile collected (MWK)"
                    className="px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-mono"
                  />
                  <input
                    type="text"
                    value={refVal}
                    onChange={(e) =>
                      setRefByOrder((p) => ({ ...p, [stop.orderId]: e.target.value }))
                    }
                    placeholder="Airtel / Mpamba ref (optional)"
                    className="px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                  <input
                    type="text"
                    value={issueVal}
                    onChange={(e) =>
                      setIssueByOrder((p) => ({ ...p, [stop.orderId]: e.target.value }))
                    }
                    placeholder="Delivery issue reason (if any)..."
                    className="px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {stop.status !== 'dispatched' && stop.status !== 'delivered' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleUpdateStop(
                          stop,
                          { status: 'dispatched', deliveryProofNote: proofVal },
                          'Marked dispatched.'
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#045D2B] text-[#045D2B] font-semibold hover:bg-[#EEF2EA]"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Mark Dispatched</span>
                    </button>
                  )}

                  {stop.status !== 'delivered' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleUpdateStop(
                          stop,
                          {
                            status: 'delivered',
                            deliveryProofNote: proofVal,
                            paidAmountMwk: Number(cashVal || 0),
                            paymentReference: refVal,
                          },
                          'Marked delivered (payment verification required by manager/owner).'
                        )
                      }
                      className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-[#045D2B] text-white font-semibold hover:bg-[#0A8830] disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Mark Delivered</span>
                    </button>
                  )}

                  {issueVal.trim().length > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        handleUpdateStop(
                          stop,
                          { failedDeliveryReason: issueVal.trim() },
                          'Logged delivery issue.'
                        )
                      }
                      className="px-3 py-2 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 font-semibold hover:bg-amber-100"
                    >
                      Log Issue
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
