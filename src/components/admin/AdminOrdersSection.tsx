import { useMemo, useState } from 'react';
import { CheckCircle2, Download, Filter, MessageCircle, Search, X } from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import { downloadCsv } from '../../lib/csv';
import { useI18n } from '../../lib/i18n';
import type {
  AdminRole,
  Order,
  OrderHandoffStage,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
} from '../../types';

interface AdminOrdersSectionProps {
  orders: Order[];
  role: AdminRole;
  drilldownOrderIds: string[] | null;
  onClearDrilldown: () => void;
  onRefresh: () => Promise<void>;
}

function handoffStageLabel(stage: OrderHandoffStage | undefined, isDe: boolean): string {
  switch (stage) {
    case 'prepared':
      return isDe ? 'WhatsApp vorbereitet' : 'WhatsApp prepared';
    case 'whatsapp_opened':
      return isDe ? 'WhatsApp geöffnet (unbestätigt)' : 'WhatsApp opened (unconfirmed)';
    case 'customer_sent_reported':
      return isDe ? 'Kunde meldet „Gesendet“ — prüfen' : 'Customer reported sent — verify';
    case 'awaiting_review':
      return isDe ? 'Wartet auf Prüfung' : 'Awaiting farm review';
    case 'confirmed':
      return isDe ? 'Vom Team bestätigt' : 'Confirmed by team';
    case 'processing':
      return isDe ? 'In Vorbereitung' : 'Harvest processing';
    case 'ready':
      return isDe ? 'Bereit zur Übergabe' : 'Ready for dispatch';
    case 'dispatched':
      return isDe ? 'Unterwegs' : 'Dispatched';
    case 'completed':
      return isDe ? 'Abgeschlossen' : 'Completed';
    case 'cancelled':
      return isDe ? 'Storniert' : 'Cancelled';
    default:
      return isDe ? 'Wartet auf Prüfung' : 'Awaiting farm review';
  }
}

const STATUS_TABS: { key: 'all' | OrderStatus; label: string }[] = [
  { key: 'all', label: 'All Orders' },
  { key: 'pending', label: 'Pending' },
  { key: 'confirmed', label: 'Confirmed' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'dispatched', label: 'Dispatched' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'cancelled', label: 'Cancelled' },
];

const STATUS_BADGE: Record<OrderStatus, string> = {
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  confirmed: 'bg-[#EFF2EC] text-[#076633] border-[#DCE3D7]',
  preparing: 'bg-[#EFF2EC] text-[#076633] border-[#DCE3D7]',
  dispatched: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  delivered: 'bg-[#076633] text-white border-[#076633]',
  cancelled: 'bg-red-50 text-red-700 border-red-200',
};

export function AdminOrdersSection({
  orders,
  role,
  drilldownOrderIds,
  onClearDrilldown,
  onRefresh,
}: AdminOrdersSectionProps) {
  const { lang } = useI18n();
  const isDe = lang === 'de';
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [search, setSearch] = useState('');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Editor state when inspecting an order
  const [status, setStatus] = useState<OrderStatus>('pending');
  const [handoffStage, setHandoffStage] = useState<OrderHandoffStage>('awaiting_review');
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('unpaid');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash_on_delivery');
  const [paidAmountMwk, setPaidAmountMwk] = useState('0');
  const [paymentReference, setPaymentReference] = useState('');
  const [verifyPayment, setVerifyPayment] = useState(false);
  const [discountMwk, setDiscountMwk] = useState('0');
  const [refundedMwk, setRefundedMwk] = useState('0');
  const [assignedDriver, setAssignedDriver] = useState('');
  const [deliveryProofNote, setDeliveryProofNote] = useState('');
  const [failedDeliveryReason, setFailedDeliveryReason] = useState('');
  const [scheduledDeliveryDate, setScheduledDeliveryDate] = useState('');
  const [adminNotes, setAdminNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const canModifyMoneyFields = role === 'owner' || role === 'manager';

  const openOrderModal = (order: Order) => {
    setSelectedOrder(order);
    setStatus(order.status);
    setHandoffStage(order.handoffStage || 'awaiting_review');
    setPaymentStatus(order.paymentStatus);
    setPaymentMethod(order.paymentMethod);
    setPaidAmountMwk(String(order.paidAmountMwk));
    setPaymentReference(order.paymentReference || '');
    setVerifyPayment(Boolean(order.paymentVerifiedAt));
    setDiscountMwk(String(order.discountMwk));
    setRefundedMwk(String(order.refundedMwk));
    setAssignedDriver(order.assignedDriver || '');
    setDeliveryProofNote(order.deliveryProofNote || '');
    setFailedDeliveryReason(order.failedDeliveryReason || '');
    setScheduledDeliveryDate(order.scheduledDeliveryDate || '');
    setAdminNotes(order.adminNotes || '');
    setError('');
  };

  const counts = useMemo(() => {
    const map: Record<string, number> = { all: orders.length };
    for (const o of orders) {
      map[o.status] = (map[o.status] || 0) + 1;
    }
    return map;
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const drillSet = drilldownOrderIds ? new Set(drilldownOrderIds) : null;

    return orders.filter((o) => {
      if (drillSet && !drillSet.has(o.id)) return false;
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (q) {
        return (
          o.reference.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          o.deliveryAreaName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [orders, drilldownOrderIds, statusFilter, search]);

  const handleSaveOrder = async () => {
    if (!selectedOrder) return;
    setSaving(true);
    setError('');
    try {
      const payload: Parameters<typeof api.updateOrder>[1] = {
        status,
        handoffStage,
        assignedDriver,
        deliveryProofNote: deliveryProofNote.trim(),
        failedDeliveryReason: failedDeliveryReason.trim(),
        adminNotes,
        scheduledDeliveryDate,
      };
      if (canModifyMoneyFields) {
        payload.paymentStatus = paymentStatus;
        payload.paymentMethod = paymentMethod;
        payload.paidAmountMwk = Number(paidAmountMwk || 0);
        payload.paymentReference = paymentReference.trim();
        payload.discountMwk = Number(discountMwk || 0);
        payload.refundedMwk = Number(refundedMwk || 0);
        if (verifyPayment) {
          payload.verifyPayment = true;
        }
      }
      const res = await api.updateOrder(selectedOrder.id, payload);
      setSelectedOrder(res.order);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update order.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportOrdersCsv = () => {
    const rows = filteredOrders.map((o) => [
      o.reference,
      o.createdAt,
      o.customerName,
      o.customerPhone,
      o.deliveryMethod,
      o.deliveryAreaName,
      o.scheduledDeliveryDate,
      o.subtotalMwk,
      o.deliveryFeeMwk,
      o.discountMwk,
      o.totalMwk,
      o.paymentStatus,
      o.status,
      o.assignedDriver || '',
    ]);
    downloadCsv(
      `triple-f-orders-${statusFilter}.csv`,
      [
        'Reference',
        'Created At',
        'Customer Name',
        'Phone',
        'Method',
        'Area',
        'Scheduled Date',
        'Subtotal (MWK)',
        'Delivery Fee (MWK)',
        'Discount (MWK)',
        'Total (MWK)',
        'Payment Status',
        'Order Status',
        'Driver',
      ],
      rows
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#1A2E22]">
            {isDe ? 'Bestellabwicklung & WhatsApp-Eingang' : 'Order Fulfilment & Pipeline'}
          </h2>
          <p className="text-xs text-[#526658]">
            {isDe
              ? 'Bestätigung, Erntevorbereitung, Fahrer-Einteilung und Zahlungseingang ehrlich prüfen.'
              : 'Manage confirmation, WhatsApp handoff verification, harvest preparation, driver dispatch, and payment collection.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-[#526658] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isDe ? 'Referenz, Kunde, Telefon...' : 'Search ref, customer, phone, area...'}
              className="w-full pl-9 pr-3 py-2 rounded-lg border border-[#DCE3D7] bg-white text-xs focus:outline-none focus:border-[#076633]"
            />
          </div>
          <button
            type="button"
            onClick={handleExportOrdersCsv}
            disabled={filteredOrders.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#DCE3D7] bg-white text-xs font-semibold text-[#076633] hover:bg-[#EFF2EC] disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isDe ? 'Bestellungen CSV' : 'Export Orders CSV'}</span>
          </button>
        </div>
      </div>

      {drilldownOrderIds && (
        <div className="rounded-xl border border-[#078A2F]/40 bg-[#EFF2EC] px-4 py-2.5 flex items-center justify-between text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-[#076633]">
            <Filter className="w-3.5 h-3.5" />
            Showing {drilldownOrderIds.length} drill-down order(s) from selected metric
          </span>
          <button
            type="button"
            onClick={onClearDrilldown}
            className="font-semibold text-[#076633] hover:underline"
          >
            Clear Drill-Down
          </button>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#EFF2EC] w-fit max-w-full">
        {STATUS_TABS.map((tab) => {
          const count = counts[tab.key] || 0;
          const isPendingHighlight = tab.key === 'pending' && count > 0;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5 ${
                statusFilter === tab.key
                  ? 'bg-white text-[#076633] shadow-sm'
                  : isPendingHighlight
                    ? 'text-amber-800 bg-amber-50/80 hover:bg-amber-100'
                    : 'text-[#526658] hover:text-[#1A2E22]'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[11px] opacity-80">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Orders Table */}
      <div className="rounded-2xl border border-[#DCE3D7] bg-white overflow-hidden">
        {filteredOrders.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#526658]">
            No orders match the current filter.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#EFF2EC] text-[#1A2E22] font-semibold">
                <tr>
                  <th className="py-2.5 px-4">Reference</th>
                  <th className="py-2.5 px-4">Customer</th>
                  <th className="py-2.5 px-4">Area / Delivery Date</th>
                  <th className="py-2.5 px-4">Items</th>
                  <th className="py-2.5 px-4 text-right">Total</th>
                  <th className="py-2.5 px-4">Payment</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#DCE3D7]">
                {filteredOrders.map((order) => (
                  <tr
                    key={order.id}
                    className={`hover:bg-[#F8F7F3] ${
                      order.status === 'pending' ? 'bg-amber-50/30' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4 font-mono font-semibold text-[#076633]">
                      {order.reference}
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="font-medium text-[#1A2E22]">{order.customerName}</p>
                      <p className="text-[11px] text-[#526658]">{order.customerPhone}</p>
                    </td>
                    <td className="py-2.5 px-4">
                      <p className="text-[#1A2E22]">{order.deliveryAreaName}</p>
                      <p className="text-[11px] text-[#526658] font-mono">
                        {order.scheduledDeliveryDate}
                        {order.assignedDriver ? ` · ${order.assignedDriver}` : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-4 text-[#526658]">
                      {order.items.reduce((s, i) => s + i.quantity, 0)} unit(s)
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#1A2E22]">
                      {formatMwk(order.totalMwk)}
                    </td>
                    <td className="py-2.5 px-4 capitalize text-[#526658]">
                      <span>{order.paymentStatus}</span>
                      {order.paymentVerifiedAt && (
                        <span className="block text-[10px] text-[#076633] font-semibold">
                          Verified
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md border text-[11px] font-semibold capitalize ${STATUS_BADGE[order.status]}`}
                      >
                        {order.status}
                      </span>
                      <span className="block text-[10px] text-[#526658] mt-0.5">
                        {handoffStageLabel(order.handoffStage, isDe)}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => openOrderModal(order)}
                        className="px-3 py-1.5 rounded-lg border border-[#DCE3D7] bg-white text-xs font-semibold text-[#076633] hover:bg-[#EFF2EC]"
                      >
                        {isDe ? 'Verwalten' : 'Manage'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Order Detail / Lifecycle Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1A2E22]/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F8F7F3] border border-[#DCE3D7] rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-[#DCE3D7] px-5 py-4 flex items-center justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#076633]">
                  Order {selectedOrder.reference}
                </h3>
                <p className="text-xs text-[#526658]">
                  Placed {new Date(selectedOrder.createdAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-2 rounded-lg text-[#526658] hover:bg-[#EFF2EC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Customer & Delivery Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-[#DCE3D7] bg-white p-4 text-xs">
                <div className="space-y-1">
                  <p className="text-[#526658]">Customer</p>
                  <p className="font-semibold text-[#1A2E22]">{selectedOrder.customerName}</p>
                  <p className="font-mono text-[#526658]">{selectedOrder.customerPhone}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[#526658]">Fulfilment</p>
                  <p className="font-semibold text-[#1A2E22]">{selectedOrder.deliveryAreaName}</p>
                  <p className="text-[#526658]">{selectedOrder.deliveryAddress}</p>
                  {selectedOrder.deliveryInstructions && (
                    <p className="italic text-[#526658]">Note: {selectedOrder.deliveryInstructions}</p>
                  )}
                </div>
              </div>

              {/* Line Items */}
              <div className="rounded-xl border border-[#DCE3D7] bg-white overflow-hidden">
                <div className="px-4 py-2.5 bg-[#EFF2EC] text-xs font-semibold text-[#1A2E22]">
                  Order Basket
                </div>
                <div className="divide-y divide-[#DCE3D7] text-xs">
                  {selectedOrder.items.map((item, idx) => (
                    <div key={idx} className="px-4 py-2 flex justify-between">
                      <span>
                        {item.quantity} × {item.productName}{' '}
                        <span className="text-[#526658]">({item.unit})</span>
                      </span>
                      <span className="font-mono tabular-nums font-medium">
                        {formatMwk(item.lineTotalMwk)}
                      </span>
                    </div>
                  ))}
                  <div className="px-4 py-2 bg-[#F8F7F3] space-y-1">
                    <div className="flex justify-between text-[#526658]">
                      <span>Subtotal</span>
                      <span className="font-mono">{formatMwk(selectedOrder.subtotalMwk)}</span>
                    </div>
                    <div className="flex justify-between text-[#526658]">
                      <span>Delivery Fee</span>
                      <span className="font-mono">{formatMwk(selectedOrder.deliveryFeeMwk)}</span>
                    </div>
                    {selectedOrder.discountMwk > 0 && (
                      <div className="flex justify-between text-[#076633]">
                        <span>Discount</span>
                        <span className="font-mono">-{formatMwk(selectedOrder.discountMwk)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-semibold text-[#076633] pt-1 border-t border-[#DCE3D7]">
                      <span>Order Total</span>
                      <span className="font-mono">{formatMwk(selectedOrder.totalMwk)}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Honest WhatsApp Handoff Notice */}
              <div className="rounded-xl border border-[#DCE3D7] bg-[#EFF2EC] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-[#076633] inline-flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>
                      {isDe ? 'Übergabestatus:' : 'Handoff Stage:'}{' '}
                      {handoffStageLabel(selectedOrder.handoffStage, isDe)}
                    </span>
                  </p>
                  <p className="text-[11px] text-[#526658]">
                    {selectedOrder.status === 'pending'
                      ? isDe
                        ? 'Wichtig: Ein geöffnetes WhatsApp-Fenster oder Kundenklick bedeutet noch keine bezahlte oder bestätigte Bestellung — bitte zuerst im WhatsApp-Eingang prüfen.'
                        : 'Opening WhatsApp or customer self-reporting does not confirm the sale until staff verifies the message.'
                      : selectedOrder.reviewedAt
                        ? `${isDe ? 'Geprüft am' : 'Reviewed'} ${new Date(selectedOrder.reviewedAt).toLocaleString()}`
                        : null}
                  </p>
                </div>
                {selectedOrder.status === 'pending' && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={async () => {
                      setSaving(true);
                      try {
                        const res = await api.updateOrder(selectedOrder.id, {
                          status: 'confirmed',
                          handoffStage: 'confirmed',
                        });
                        setSelectedOrder(res.order);
                        setStatus(res.order.status);
                        setHandoffStage(res.order.handoffStage || 'confirmed');
                        await onRefresh();
                      } finally {
                        setSaving(false);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#078A2F] text-white font-semibold hover:bg-[#076633] shrink-0"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isDe ? 'Geprüft & Bestätigen' : 'Verify & Confirm Order'}</span>
                  </button>
                )}
              </div>

              {/* Controls */}
              <div className="rounded-xl border border-[#DCE3D7] bg-white p-4 space-y-4">
                <h4 className="font-display text-sm font-semibold text-[#1A2E22]">
                  {isDe ? 'Auftrags- & Zahlungssteuerung' : 'Fulfilment & Payment Controls'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">
                      {isDe ? 'Bestellstatus' : 'Order Status'}
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as OrderStatus)}
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    >
                      <option value="pending">Pending</option>
                      <option value="confirmed">Confirmed</option>
                      <option value="preparing">Preparing</option>
                      <option value="dispatched">Dispatched</option>
                      <option value="delivered">Delivered</option>
                      <option value="cancelled">Cancelled</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">
                      {isDe ? 'WhatsApp / Prüf-Phase' : 'Handoff & Verification Stage'}
                    </label>
                    <select
                      value={handoffStage}
                      onChange={(e) => setHandoffStage(e.target.value as OrderHandoffStage)}
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    >
                      <option value="prepared">prepared</option>
                      <option value="whatsapp_opened">whatsapp_opened</option>
                      <option value="customer_sent_reported">customer_sent_reported</option>
                      <option value="awaiting_review">awaiting_review</option>
                      <option value="confirmed">confirmed</option>
                      <option value="processing">processing</option>
                      <option value="ready">ready</option>
                      <option value="dispatched">dispatched</option>
                      <option value="completed">completed</option>
                      <option value="cancelled">cancelled</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">
                      Scheduled Delivery Date
                    </label>
                    <input
                      type="date"
                      value={scheduledDeliveryDate}
                      onChange={(e) => setScheduledDeliveryDate(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">Payment Status</label>
                    <select
                      value={paymentStatus}
                      disabled={!canModifyMoneyFields}
                      onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="unpaid">Unpaid</option>
                      <option value="partial">Partial</option>
                      <option value="paid">Paid</option>
                      <option value="refunded">Refunded</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">Payment Method</label>
                    <select
                      value={paymentMethod}
                      disabled={!canModifyMoneyFields}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                      <option value="cash_on_delivery">Cash on Delivery</option>
                      <option value="airtel_money">Airtel Money</option>
                      <option value="tnm_mpamba">TNM Mpamba</option>
                      <option value="bank_transfer">Bank Transfer</option>
                      <option value="farm_cash">Farm Cash</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">
                      Paid Amount (MWK)
                    </label>
                    <input
                      type="number"
                      min={0}
                      disabled={!canModifyMoneyFields}
                      value={paidAmountMwk}
                      onChange={(e) => setPaidAmountMwk(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] font-mono disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">Assigned Driver</label>
                    <input
                      type="text"
                      value={assignedDriver}
                      onChange={(e) => setAssignedDriver(e.target.value)}
                      placeholder="e.g. Kondwani (Van 1)"
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">
                      Payment Reference
                    </label>
                    <input
                      type="text"
                      disabled={!canModifyMoneyFields}
                      value={paymentReference}
                      onChange={(e) => setPaymentReference(e.target.value)}
                      placeholder="Airtel / Mpamba / receipt ref..."
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] font-mono disabled:opacity-60 disabled:cursor-not-allowed"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">
                      Delivery Proof / Receiver Note
                    </label>
                    <input
                      type="text"
                      value={deliveryProofNote}
                      onChange={(e) => setDeliveryProofNote(e.target.value)}
                      placeholder="Signed / handed to..."
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    />
                  </div>

                  <div>
                    <label className="block font-medium text-[#1A2E22] mb-1">
                      Delivery Issue / Exception
                    </label>
                    <input
                      type="text"
                      value={failedDeliveryReason}
                      onChange={(e) => setFailedDeliveryReason(e.target.value)}
                      placeholder="Optional issue or delay reason..."
                      className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                    />
                  </div>

                  {canModifyMoneyFields && (
                    <>
                      <div>
                        <label className="block font-medium text-[#1A2E22] mb-1">
                          Discount (MWK)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={discountMwk}
                          onChange={(e) => setDiscountMwk(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-medium text-[#1A2E22] mb-1">
                          Refunded (MWK)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={refundedMwk}
                          onChange={(e) => setRefundedMwk(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3] font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2 pt-1">
                        <label className="inline-flex items-center gap-2 font-medium text-[#076633] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={verifyPayment}
                            onChange={(e) => setVerifyPayment(e.target.checked)}
                            className="accent-[#076633]"
                          />
                          <span>
                            Verify Payment Received ({selectedOrder.paymentVerifiedBy ? `Verified by ${selectedOrder.paymentVerifiedBy}` : 'Marks cash/transfer as finance-verified'})
                          </span>
                        </label>
                      </div>
                    </>
                  )}
                </div>

                <div className="text-xs">
                  <label className="block font-medium text-[#1A2E22] mb-1">Internal Notes</label>
                  <textarea
                    rows={2}
                    value={adminNotes}
                    onChange={(e) => setAdminNotes(e.target.value)}
                    placeholder="Packing notes, substitutions, or call confirmation notes..."
                    className="w-full px-3 py-2 rounded-lg border border-[#DCE3D7] bg-[#F8F7F3]"
                  />
                </div>

                {error && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {error}
                  </p>
                )}

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedOrder(null)}
                    className="px-4 py-2 rounded-lg border border-[#DCE3D7] text-xs font-semibold text-[#526658]"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSaveOrder}
                    className="px-4 py-2 rounded-lg bg-[#078A2F] text-white text-xs font-semibold hover:bg-[#076633] disabled:opacity-60"
                  >
                    {saving ? 'Saving...' : 'Save Order Changes'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
