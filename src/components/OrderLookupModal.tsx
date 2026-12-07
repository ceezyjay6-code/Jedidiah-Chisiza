import { useEffect, useState } from 'react';
import {
  Check,
  Gift,
  MessageCircle,
  Pause,
  RotateCcw,
  Search,
  Shield,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api, formatMwk, isAnalyticsOptedOut, setAnalyticsOptOut } from '../lib/api';
import { useI18n } from '../lib/i18n';
import type {
  LoyaltySummary,
  Order,
  OrderSummaryForCustomer,
  ReplenishmentPreference,
} from '../types';

interface OrderLookupModalProps {
  open: boolean;
  onClose: () => void;
  onReorderItems: (items: { productId: string; quantity: number }[]) => void;
}

const STATUS_LABELS: Record<Order['status'], string> = {
  pending: 'Pending Confirmation',
  confirmed: 'Confirmed',
  preparing: 'Preparing Harvest',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
};

const LIFECYCLE_STEPS: Order['status'][] = [
  'pending',
  'confirmed',
  'preparing',
  'dispatched',
  'delivered',
];

const LAST_ORDER_KEY = 'triplef_last_order_v1';
const CUSTOMER_PREFS_KEY = 'triplef_customer_prefs_v1';

export function OrderLookupModal({
  open,
  onClose,
  onReorderItems,
}: OrderLookupModalProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<'lookup' | 'profile'>('lookup');
  const [reference, setReference] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [history, setHistory] = useState<OrderSummaryForCustomer[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltySummary | null>(null);
  const [replenishments, setReplenishments] = useState<ReplenishmentPreference[]>([]);

  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  const [savedPrefs, setSavedPrefs] = useState<{
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
  } | null>(null);
  const [optedOut, setOptedOut] = useState<boolean>(() => isAnalyticsOptedOut());
  const [consentPhone, setConsentPhone] = useState('');
  const [consentSaving, setConsentSaving] = useState(false);
  const [consentFeedback, setConsentFeedback] = useState('');
  const [consentError, setConsentError] = useState('');

  useEffect(() => {
    if (!open) return;
    try {
      const raw = localStorage.getItem(LAST_ORDER_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { reference?: string; phone?: string };
        if (parsed.reference && !reference) setReference(parsed.reference);
        if (parsed.phone && !phone) setPhone(parsed.phone);
        if (parsed.phone && !consentPhone) setConsentPhone(parsed.phone);
      }
      const prefsRaw = localStorage.getItem(CUSTOMER_PREFS_KEY);
      if (prefsRaw) {
        const parsedPrefs = JSON.parse(prefsRaw) as {
          customerName: string;
          customerPhone: string;
          deliveryAddress: string;
        };
        setSavedPrefs(parsedPrefs);
        if (parsedPrefs.customerPhone && !consentPhone) {
          setConsentPhone(parsedPrefs.customerPhone);
        }
      } else {
        setSavedPrefs(null);
      }
      setOptedOut(isAnalyticsOptedOut());
    } catch {
      // Ignore storage errors
    }
  }, [open, reference, phone, consentPhone]);

  if (!open) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setOrder(null);
    setHistory([]);
    setLoyalty(null);
    setReplenishments([]);
    setFeedbackSent(false);
    setLoading(true);
    try {
      const res = await api.lookupOrder(reference, phone);
      setOrder(res.order);
      setHistory(res.customerHistory || []);
      api
        .getCustomerLoyaltyAndReplenishment(reference, phone)
        .then((extra) => {
          setLoyalty(extra.loyalty);
          setReplenishments(extra.replenishments || []);
        })
        .catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to find order.');
    } finally {
      setLoading(false);
    }
  };

  const handleReplenishmentUpdate = async (
    prefId: string,
    payload: { status?: 'active' | 'paused' | 'cancelled'; cadenceDays?: 7 | 14 | 30 }
  ) => {
    try {
      const res = await api.updateReplenishment(prefId, {
        phone,
        ...payload,
      });
      setReplenishments((prev) =>
        prev.map((item) => (item.id === prefId ? res.replenishment : item))
      );
    } catch {
      // keep state unchanged if request fails
    }
  };

  const handleReorder = (items: { productId: string; quantity: number }[]) => {
    onReorderItems(items);
    onClose();
  };

  const handleFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!order || comment.trim().length < 5) return;
    try {
      await api.submitFeedback({
        orderReference: order.reference,
        customerName: order.customerName,
        rating,
        comment: comment.trim(),
      });
      setFeedbackSent(true);
      setComment('');
    } catch {
      // Ignore
    }
  };

  const handleMarkWhatsappSent = async () => {
    if (!order) return;
    setHandoffBusy(true);
    try {
      const res = await api.recordOrderHandoff(order.reference, {
        phone: order.customerPhone || phone,
        stage: 'customer_sent_reported',
      });
      setOrder(res.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update WhatsApp status.');
    } finally {
      setHandoffBusy(false);
    }
  };

  const activeStepIdx = order ? LIFECYCLE_STEPS.indexOf(order.status) : -1;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lookup-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-[#D8E1D3] shadow-xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-[#D8E1D3]">
          <h2 id="lookup-title" className="font-display text-lg sm:text-xl font-semibold text-[#18291F]">
            {t('nav.orders')} &amp; Delivery Progress
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close order lookup"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4D6254] hover:bg-[#EEF2EA]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-5 sm:px-6 pt-3 border-b border-[#D8E1D3] bg-[#F8F7F2] flex gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('lookup')}
            className={`px-3.5 py-2 rounded-t-lg text-xs font-semibold border border-b-0 min-h-[40px] ${
              activeTab === 'lookup'
                ? 'bg-white text-[#0A6234] border-[#D8E1D3]'
                : 'text-[#4D6254] border-transparent hover:text-[#18291F]'
            }`}
          >
            Delivery Progress
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`px-3.5 py-2 rounded-t-lg text-xs font-semibold border border-b-0 min-h-[40px] ${
              activeTab === 'profile'
                ? 'bg-white text-[#0A6234] border-[#D8E1D3]'
                : 'text-[#4D6254] border-transparent hover:text-[#18291F]'
            }`}
          >
            Saved Details &amp; Privacy
          </button>
        </div>

        <div className="p-6 space-y-5 overflow-y-auto">
          {activeTab === 'profile' ? (
            <div className="space-y-4 text-xs">
              <div className="p-4 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] space-y-2">
                <p className="font-semibold text-[#0A6234]">Saved Lilongwe Delivery Profile</p>
                {savedPrefs && (savedPrefs.customerName || savedPrefs.customerPhone) ? (
                  <div className="space-y-1 text-[#18291F]">
                    <p>
                      <strong>Name:</strong> {savedPrefs.customerName}
                    </p>
                    <p>
                      <strong>Phone:</strong> {savedPrefs.customerPhone}
                    </p>
                    {savedPrefs.deliveryAddress && (
                      <p>
                        <strong>Address / Landmark:</strong> {savedPrefs.deliveryAddress}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        try {
                          localStorage.removeItem(CUSTOMER_PREFS_KEY);
                          localStorage.removeItem(LAST_ORDER_KEY);
                        } catch {
                          // ignore
                        }
                        setSavedPrefs(null);
                      }}
                      className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 font-semibold hover:bg-red-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear Saved Browser Details</span>
                    </button>
                  </div>
                ) : (
                  <p className="text-[#4D6254]">
                    No local delivery details saved yet. Details entered during checkout are saved only in your browser for faster repeat ordering.
                  </p>
                )}
              </div>

              <div className="p-4 rounded-xl border border-[#D8E1D3] bg-white space-y-2.5">
                <div className="flex items-center gap-2 font-semibold text-[#18291F]">
                  <Shield className="w-4 h-4 text-[#0A6234]" />
                  <span>Analytics Privacy Preference</span>
                </div>
                <p className="text-[#4D6254] leading-relaxed">
                  Triple F collects minimal first-party storefront interaction signals (such as search gaps and basket pairings) without third-party trackers.
                </p>
                <label className="flex items-center gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={optedOut}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setAnalyticsOptOut(next);
                      setOptedOut(next);
                    }}
                    className="accent-[#0A6234]"
                  />
                  <span className="font-medium text-[#18291F]">
                    Opt out of storefront shopping analytics on this browser
                  </span>
                </label>
              </div>

              <div className="p-4 rounded-xl border border-[#D8E1D3] bg-white space-y-3">
                <div className="flex items-center gap-2 font-semibold text-[#18291F]">
                  <MessageCircle className="w-4 h-4 text-[#0A6234]" />
                  <span>WhatsApp Harvest Updates &amp; Consent</span>
                </div>
                <p className="text-[#4D6254] leading-relaxed">
                  Control whether Triple F Permaculture may send seasonal harvest alerts or win-back
                  messages on WhatsApp. Order confirmations and delivery updates are always sent.
                </p>
                <div className="space-y-2">
                  <label className="block text-[11px] font-medium text-[#18291F]">
                    Your Phone / WhatsApp Number
                  </label>
                  <input
                    type="tel"
                    value={consentPhone}
                    onChange={(e) => setConsentPhone(e.target.value)}
                    placeholder="e.g. +265 999 123 456"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs focus:outline-none focus:border-[#045D2B]"
                  />
                </div>
                {consentError && (
                  <p className="text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                    {consentError}
                  </p>
                )}
                {consentFeedback && (
                  <p className="text-[#045D2B] bg-[#EEF2EA] border border-[#D8E1D3] rounded-lg px-2.5 py-1.5">
                    {consentFeedback}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={consentSaving}
                    onClick={async () => {
                      setConsentError('');
                      setConsentFeedback('');
                      setConsentSaving(true);
                      try {
                        const res = await api.updateMarketingConsent({
                          phone: consentPhone.trim(),
                          customerName: savedPrefs?.customerName || undefined,
                          marketingOptIn: true,
                          source: 'self_service',
                        });
                        setConsentFeedback(
                          `Opted in for WhatsApp harvest updates (${res.phoneKey}).`
                        );
                      } catch (err) {
                        setConsentError(
                          err instanceof Error ? err.message : 'Unable to update consent.'
                        );
                      } finally {
                        setConsentSaving(false);
                      }
                    }}
                    className="px-3 py-2 rounded-lg bg-[#045D2B] text-white font-semibold hover:bg-[#0A8830] disabled:opacity-60"
                  >
                    Opt In to Harvest Updates
                  </button>
                  <button
                    type="button"
                    disabled={consentSaving}
                    onClick={async () => {
                      setConsentError('');
                      setConsentFeedback('');
                      setConsentSaving(true);
                      try {
                        const res = await api.updateMarketingConsent({
                          phone: consentPhone.trim(),
                          customerName: savedPrefs?.customerName || undefined,
                          marketingOptIn: false,
                          source: 'self_service',
                        });
                        setConsentFeedback(
                          `Opted out of WhatsApp marketing (${res.phoneKey}).`
                        );
                      } catch (err) {
                        setConsentError(
                          err instanceof Error ? err.message : 'Unable to update consent.'
                        );
                      } finally {
                        setConsentSaving(false);
                      }
                    }}
                    className="px-3 py-2 rounded-lg border border-red-200 bg-white text-red-700 font-semibold hover:bg-red-50 disabled:opacity-60"
                  >
                    Opt Out of WhatsApp Marketing
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm text-[#4D6254]">
                Enter your order reference and phone number to check live progress, view past orders, or reorder items to your basket.
              </p>

          <form onSubmit={handleLookup} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#18291F] mb-1">
                  Order Reference
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. TF-2026-0001"
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm font-mono focus:outline-none focus:border-[#045D2B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18291F] mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  required
                  placeholder="e.g. +265 984 892 224"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
                />
              </div>
            </div>

            {error && (
              <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#045D2B] text-white text-sm font-medium hover:bg-[#0A8830] disabled:opacity-60 min-h-[44px]"
            >
              <Search className="w-4 h-4" />
              <span>{loading ? 'Checking...' : 'Find My Order'}</span>
            </button>
          </form>

          {order && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#F8F7F2] border border-[#D8E1D3] space-y-3">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <p className="font-mono text-sm font-semibold text-[#045D2B]">
                      {order.reference}
                    </p>
                    <p className="text-xs text-[#4D6254]">
                      Placed {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-[#045D2B]">
                    {STATUS_LABELS[order.status]}
                  </span>
                </div>

                {order.status !== 'cancelled' && (
                  <div className="grid grid-cols-5 gap-1 pt-1">
                    {LIFECYCLE_STEPS.map((st, idx) => (
                      <div key={st} className="space-y-1">
                        <div
                          className={`h-1.5 rounded-full ${
                            idx <= activeStepIdx ? 'bg-[#0A8830]' : 'bg-[#D8E1D3]'
                          }`}
                        />
                        <p className="text-[10px] text-[#4D6254] capitalize truncate">{st}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="text-xs text-[#4D6254] space-y-1 border-t border-[#D8E1D3] pt-2">
                  <p>
                    <strong className="text-[#18291F]">Delivery:</strong> {order.deliveryAreaName}
                  </p>
                  <p>{order.scheduledCycleNote}</p>
                  {order.status === 'pending' && (
                    <div className="pt-2 space-y-2">
                      <div className="p-2.5 rounded-lg bg-white border border-[#D8E1D3] text-[11px] leading-relaxed">
                        <span className="font-semibold text-[#18291F]">WhatsApp Handoff: </span>
                        {order.handoffStage === 'customer_sent_reported'
                          ? t('checkout.sentRecorded')
                          : order.handoffStage === 'whatsapp_opened'
                            ? t('checkout.openedNotSent')
                            : 'Order summary prepared. Send it on WhatsApp so our farm team can confirm harvest readiness.'}
                      </div>
                      {(order.handoffStage === 'prepared' ||
                        order.handoffStage === 'whatsapp_opened' ||
                        !order.handoffStage) && (
                        <button
                          type="button"
                          disabled={handoffBusy}
                          onClick={handleMarkWhatsappSent}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0A8830] text-white text-xs font-semibold hover:bg-[#045D2B] disabled:opacity-60 min-h-[40px]"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{handoffBusy ? '...' : t('checkout.markSent')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-t border-[#D8E1D3] pt-2 space-y-1">
                  {order.items.map((item) => (
                    <div
                      key={item.productId}
                      className="flex items-center justify-between text-xs text-[#18291F]"
                    >
                      <span>
                        {item.quantity} × {item.productName}
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatMwk(item.lineTotalMwk)}
                      </span>
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-sm font-semibold text-[#045D2B] pt-1.5 border-t border-[#D8E1D3]">
                    <span>Total</span>
                    <span className="font-mono tabular-nums">{formatMwk(order.totalMwk)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    handleReorder(
                      order.items.map((i) => ({ productId: i.productId, quantity: i.quantity }))
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg border border-[#045D2B] text-[#045D2B] text-xs font-semibold hover:bg-[#EEF2EA] min-h-[44px]"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Order These Items Again</span>
                </button>
              </div>

              {loyalty && loyalty.enabled && (
                <div className="p-3.5 rounded-xl bg-[#EEF2EA]/75 border border-[#D8E1D3] space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[#045D2B]">
                      <Gift className="w-4 h-4" />
                      <span>Harvest Loyalty Balance</span>
                    </span>
                    <span className="font-mono font-semibold text-[#045D2B]">
                      {loyalty.pointsBalance} pts ({formatMwk(loyalty.pointsValueMwk)})
                    </span>
                  </div>
                  <p className="text-[11px] text-[#4D6254]">
                    Earned automatically on delivered &amp; paid orders. Minimum {loyalty.minRedeemPoints} pts to redeem with Triple F.
                    {loyalty.nextExpiryAt
                      ? ` Next expiry: ${new Date(loyalty.nextExpiryAt).toLocaleDateString()}.`
                      : ''}
                  </p>
                </div>
              )}

              {replenishments.length > 0 && (
                <div className="p-3.5 rounded-xl bg-white border border-[#D8E1D3] space-y-2.5 text-xs">
                  <p className="font-semibold text-[#18291F]">Repeat Harvest Reminders</p>
                  <div className="space-y-2">
                    {replenishments.map((pref) => (
                      <div
                        key={pref.id}
                        className="p-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#18291F]">
                            Every {pref.cadenceDays} days ({pref.productIds.length} item(s))
                          </span>
                          <span
                            className={`text-[11px] font-semibold capitalize ${
                              pref.status === 'active'
                                ? 'text-[#0A8830]'
                                : pref.status === 'paused'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                            }`}
                          >
                            {pref.status}
                          </span>
                        </div>
                        {pref.status !== 'cancelled' && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleReplenishmentUpdate(pref.id, {
                                  cadenceDays: pref.cadenceDays === 7 ? 14 : 7,
                                })
                              }
                              className="px-2.5 py-1.5 rounded border border-[#D8E1D3] bg-white text-[#18291F] font-medium hover:bg-[#EEF2EA]"
                            >
                              Switch to {pref.cadenceDays === 7 ? 'Every 2 Weeks' : 'Weekly'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleReplenishmentUpdate(pref.id, {
                                  status: pref.status === 'paused' ? 'active' : 'paused',
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#D8E1D3] bg-white text-[#045D2B] font-medium hover:bg-[#EEF2EA]"
                            >
                              <Pause className="w-3 h-3" />
                              <span>{pref.status === 'paused' ? 'Resume' : 'Pause'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleReplenishmentUpdate(pref.id, { status: 'cancelled' })
                              }
                              className="px-2.5 py-1.5 rounded border border-red-200 bg-white text-red-700 font-semibold hover:bg-red-50"
                            >
                              Cancel Reminder
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {history.length > 1 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#18291F]">
                    Your Recent Orders ({history.length})
                  </p>
                  <div className="divide-y divide-[#D8E1D3] rounded-xl border border-[#D8E1D3] bg-white">
                    {history.map((prev) => (
                      <div
                        key={prev.id}
                        className="p-3 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-mono font-semibold text-[#045D2B]">
                            {prev.reference}
                          </p>
                          <p className="text-[#4D6254]">
                            {new Date(prev.createdAt).toLocaleDateString()} · {STATUS_LABELS[prev.status]}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-mono tabular-nums font-medium">
                            {formatMwk(prev.totalMwk)}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleReorder(
                                prev.items.map((i) => ({
                                  productId: i.productId,
                                  quantity: i.quantity,
                                }))
                              )
                            }
                            className="text-[#045D2B] font-semibold hover:underline"
                          >
                            Reorder
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {!feedbackSent ? (
                <form
                  onSubmit={handleFeedback}
                  className="p-3.5 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] space-y-2.5"
                >
                  <p className="text-xs font-semibold text-[#18291F]">
                    Share Feedback on This Order
                  </p>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRating(star)}
                        aria-label={`${star} stars`}
                        className="p-1 text-[#0A8830]"
                      >
                        <Star
                          className="w-4 h-4"
                          fill={star <= rating ? '#0A8830' : 'none'}
                        />
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="How was the produce and delivery?"
                      className="flex-1 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white text-xs focus:outline-none focus:border-[#045D2B]"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 rounded-lg bg-[#045D2B] text-white text-xs font-semibold hover:bg-[#0A8830]"
                    >
                      Submit
                    </button>
                  </div>
                </form>
              ) : (
                <p className="text-xs text-[#045D2B] bg-[#EEF2EA] rounded-lg px-3.5 py-2.5">
                  Thank you! Your feedback has been recorded for Triple F management.
                </p>
              )}
            </div>
          )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
