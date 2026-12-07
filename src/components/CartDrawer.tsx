import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { api, formatMwk, trackAnalyticsEvent } from '../lib/api';
import { useI18n } from '../lib/i18n';
import type {
  CartEntry,
  DeliveryConfig,
  DeliveryWindowStatus,
  GrowthSignalsPayload,
  MaintenanceConfig,
  Order,
  Product,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface CartDrawerProps {
  open: boolean;
  initialStep?: 'cart' | 'details';
  onClose: () => void;
  cart: CartEntry[];
  products: Product[];
  deliveryConfig: DeliveryConfig;
  deliveryWindow: DeliveryWindowStatus;
  basketRecommendationsEnabled?: boolean;
  readOnlyMode?: boolean;
  maintenance?: MaintenanceConfig | null;
  growthSignals?: GrowthSignalsPayload | null;
  onAddToCart: (productId: string, quantity?: number) => void;
  onUpdateQty: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  onOrderSuccess: () => void;
}

type Step = 'cart' | 'details' | 'whatsapp_ready';

interface RevalidationDiffItem {
  productId: string;
  productName: string;
  reason: 'missing' | 'unavailable' | 'insufficient_stock' | 'price_changed';
  previousPriceMwk?: number;
  currentPriceMwk?: number;
  availableStock?: number | null;
  message: string;
}

const CUSTOMER_PREFS_KEY = 'triplef_customer_prefs_v1';
const LAST_ORDER_KEY = 'triplef_last_order_v1';

interface SavedCustomerPrefs {
  customerName: string;
  customerPhone: string;
  deliveryAreaId: string;
  deliveryAddress: string;
}

function loadCustomerPrefs(): SavedCustomerPrefs {
  try {
    const raw = localStorage.getItem(CUSTOMER_PREFS_KEY);
    if (!raw) {
      return { customerName: '', customerPhone: '', deliveryAreaId: '', deliveryAddress: '' };
    }
    const parsed = JSON.parse(raw) as Partial<SavedCustomerPrefs>;
    return {
      customerName: typeof parsed.customerName === 'string' ? parsed.customerName : '',
      customerPhone: typeof parsed.customerPhone === 'string' ? parsed.customerPhone : '',
      deliveryAreaId: typeof parsed.deliveryAreaId === 'string' ? parsed.deliveryAreaId : '',
      deliveryAddress: typeof parsed.deliveryAddress === 'string' ? parsed.deliveryAddress : '',
    };
  } catch {
    return { customerName: '', customerPhone: '', deliveryAreaId: '', deliveryAddress: '' };
  }
}

export function CartDrawer({
  open,
  initialStep = 'cart',
  onClose,
  cart,
  products,
  deliveryConfig,
  deliveryWindow,
  readOnlyMode = false,
  maintenance = null,
  growthSignals = null,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderSuccess,
}: CartDrawerProps) {
  const { t, localizeProduct, localizeAvailability } = useI18n();

  const activeAreas = useMemo(
    () => deliveryConfig.areas.filter((a) => a.active),
    [deliveryConfig.areas]
  );

  const initialPrefs = useMemo(() => loadCustomerPrefs(), []);
  const isReturningCustomer = Boolean(initialPrefs.customerName && initialPrefs.customerPhone);

  const [step, setStep] = useState<Step>(initialStep);
  const [deliveryMethod, setDeliveryMethod] = useState<'delivery' | 'pickup'>('delivery');
  const [selectedAreaId, setSelectedAreaId] = useState<string>(
    initialPrefs.deliveryAreaId || activeAreas[0]?.id || ''
  );
  const [customerName, setCustomerName] = useState(initialPrefs.customerName);
  const [customerPhone, setCustomerPhone] = useState(initialPrefs.customerPhone);
  const [deliveryAddress, setDeliveryAddress] = useState(initialPrefs.deliveryAddress);
  const [deliveryInstructions, setDeliveryInstructions] = useState('');
  const [preferredDeliveryWindow, setPreferredDeliveryWindow] = useState(
    'Wednesday morning route (08:00 – 12:00)'
  );
  const [acceptNextCycle, setAcceptNextCycle] = useState(false);

  const [revalidating, setRevalidating] = useState(false);
  const [revalidationChanges, setRevalidationChanges] = useState<RevalidationDiffItem[]>([]);
  const [liveSubtotalMwk, setLiveSubtotalMwk] = useState<number | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `ord-key-${Date.now()}-${Math.random().toString(36).slice(2)}`
  );

  const isMaintenanceBlocked = Boolean(readOnlyMode || maintenance?.enabled);

  const resolvedArea = useMemo(
    () => activeAreas.find((a) => a.id === selectedAreaId) || activeAreas[0],
    [activeAreas, selectedAreaId]
  );

  const detailedItems = useMemo(() => {
    return cart
      .map((entry) => {
        const product = products.find((p) => p.id === entry.productId);
        if (!product) return null;
        return {
          product,
          loc: localizeProduct(product),
          avail: localizeAvailability(product),
          quantity: entry.quantity,
          lineTotalMwk: product.priceMwk * entry.quantity,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [cart, products, localizeProduct, localizeAvailability]);

  const subtotalMwk = useMemo(
    () => detailedItems.reduce((sum, item) => sum + item.lineTotalMwk, 0),
    [detailedItems]
  );

  const displayedTotalMwk = liveSubtotalMwk !== null ? liveSubtotalMwk : subtotalMwk;

  const hasUnavailableItem = detailedItems.some(
    (item) =>
      item.avail.code === 'unavailable' ||
      item.avail.code === 'request_only' ||
      item.avail.code === 'hidden' ||
      (item.product.stockQuantity !== null && item.product.stockQuantity < item.quantity)
  );

  useEffect(() => {
    if (open && initialStep === 'details' && detailedItems.length > 0 && step === 'cart') {
      setStep('details');
    }
  }, [open, initialStep, detailedItems.length, step]);

  // Reset live subtotal preview whenever cart items change
  useEffect(() => {
    setLiveSubtotalMwk(null);
    setRevalidationChanges([]);
  }, [cart]);

  const deliveryBlockedByCutoff =
    deliveryMethod === 'delivery' &&
    !deliveryWindow.currentCycleOpen &&
    !deliveryConfig.allowNextCycleQueueing;

  const needsNextCycleConsent =
    deliveryMethod === 'delivery' &&
    !deliveryWindow.currentCycleOpen &&
    deliveryConfig.allowNextCycleQueueing;

  const whatsappDigits = useMemo(() => {
    const raw = deliveryConfig.whatsappNumber || '+265984892224';
    const digits = raw.replace(/\D/g, '');
    return digits || '265984892224';
  }, [deliveryConfig.whatsappNumber]);

  const whatsappDisplayNumber = deliveryConfig.whatsappNumber || '+265 984 892 224';

  const whatsappMessage = useMemo(() => {
    const order = confirmedOrder;
    if (!order) return '';
    const itemLines = order.items.map(
      (i) => `• ${i.quantity} × ${i.productName} (${i.unit}) = ${formatMwk(i.lineTotalMwk)}`
    );
    const feeText =
      order.deliveryFeeMwk === 0
        ? order.deliveryMethod === 'pickup'
          ? 'Free (Farm Gate Pickup)'
          : 'Free (MWK 0)'
        : formatMwk(order.deliveryFeeMwk);

    return [
      `Hello Triple F Permaculture! Order Request:`,
      ``,
      `Order Reference: ${order.reference}`,
      `Name: ${order.customerName}`,
      `Phone: ${order.customerPhone}`,
      `Fulfilment: ${
        order.deliveryMethod === 'pickup'
          ? `Farm Gate Pickup — ${order.deliveryAddress}`
          : `Lilongwe Delivery (${order.deliveryAreaName})`
      }`,
      order.deliveryMethod === 'delivery' ? `Address / Landmark: ${order.deliveryAddress}` : '',
      order.deliveryMethod === 'delivery' ? `Schedule: ${order.scheduledCycleNote}` : '',
      order.deliveryInstructions ? `Notes: ${order.deliveryInstructions}` : '',
      ``,
      `Items:`,
      ...itemLines,
      ``,
      `Subtotal: ${formatMwk(order.subtotalMwk)}`,
      `Delivery: ${feeText}`,
      `Estimated Total: ${formatMwk(order.totalMwk)}`,
      ``,
      `Please confirm availability and delivery on WhatsApp.`,
    ]
      .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
      .join('\n');
  }, [confirmedOrder]);

  const whatsappUrl = useMemo(() => {
    if (!whatsappMessage) return '';
    return `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(whatsappMessage)}`;
  }, [whatsappDigits, whatsappMessage]);

  const smsUrl = useMemo(() => {
    if (!whatsappMessage) return '';
    return `sms:+${whatsappDigits}?body=${encodeURIComponent(whatsappMessage)}`;
  }, [whatsappDigits, whatsappMessage]);

  if (!open) return null;

  const handleClose = () => {
    if (step === 'whatsapp_ready') {
      setStep('cart');
      setConfirmedOrder(null);
      setCopiedMsg(false);
    }
    setSubmitError('');
    setRevalidationChanges([]);
    onClose();
  };

  const runLiveRevalidation = async (): Promise<boolean> => {
    setRevalidating(true);
    setRevalidationChanges([]);
    setSubmitError('');
    try {
      const check = await api.revalidateOrder(
        detailedItems.map((d) => ({
          productId: d.product.id,
          quantity: d.quantity,
          expectedPriceMwk: d.product.priceMwk,
          productName: d.product.name,
        }))
      );
      setLiveSubtotalMwk(check.updatedSubtotalMwk);
      if (check.changes.length > 0) {
        setRevalidationChanges(check.changes);
        onOrderSuccess(); // Refresh storefront state silently with live stock/prices
        return false;
      }
      return check.valid;
    } catch {
      return true; // Non-fatal if check endpoint hiccups; final POST /api/orders validates authoritatively
    } finally {
      setRevalidating(false);
    }
  };

  const handleProceedToDetails = async () => {
    trackAnalyticsEvent('checkout_start');
    await runLiveRevalidation();
    setStep('details');
  };

  const handlePrepareWhatsappOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');
    if (isMaintenanceBlocked) {
      setSubmitError(
        maintenance?.message ||
          'Ordering is temporarily paused for maintenance. Your basket is safely saved.'
      );
      return;
    }

    if (customerName.trim().length < 2) {
      setSubmitError('Please enter your full name.');
      return;
    }
    if (customerPhone.replace(/\D/g, '').length < 7) {
      setSubmitError('Please enter a valid phone or WhatsApp number.');
      return;
    }
    if (deliveryMethod === 'delivery') {
      if (!resolvedArea) {
        setSubmitError('Please choose a delivery area.');
        return;
      }
      if (deliveryAddress.trim().length < 4) {
        setSubmitError('Please enter your street, plot number, or nearby landmark.');
        return;
      }
      if (deliveryBlockedByCutoff) {
        setSubmitError(
          'Delivery ordering for the current cycle is closed. Please choose Farm Gate Pickup.'
        );
        return;
      }
      if (needsNextCycleConsent && !acceptNextCycle) {
        setSubmitError(
          'Please confirm that your order will be delivered on the next scheduled cycle.'
        );
        return;
      }
    }

    // Revalidate live stock & price right before creating the order if customer hasn't acknowledged changes
    if (revalidationChanges.length === 0) {
      const ok = await runLiveRevalidation();
      if (!ok) {
        setSubmitError(t('checkout.priceChangedNotice'));
        return;
      }
    }

    setSubmitting(true);
    try {
      const activeExp = growthSignals?.activeExperiments?.[0];
      const res = await api.submitOrder({
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        deliveryMethod,
        deliveryAreaId: deliveryMethod === 'delivery' && resolvedArea ? resolvedArea.id : 'pickup',
        deliveryAddress:
          deliveryMethod === 'delivery'
            ? deliveryAddress.trim()
            : deliveryConfig.pickupLocation,
        deliveryInstructions: deliveryInstructions.trim(),
        preferredDeliveryWindow,
        paymentMethod: deliveryMethod === 'pickup' ? 'farm_cash' : 'cash_on_delivery',
        orderChannel: 'whatsapp',
        acceptNextCycle,
        experimentVariantId: activeExp?.variantId,
        idempotencyKey,
        items: detailedItems.map((d) => ({
          productId: d.product.id,
          quantity: d.quantity,
        })),
      });

      setIdempotencyKey(
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : `ord-key-${Date.now()}-${Math.random().toString(36).slice(2)}`
      );

      try {
        localStorage.setItem(
          CUSTOMER_PREFS_KEY,
          JSON.stringify({
            customerName: customerName.trim(),
            customerPhone: customerPhone.trim(),
            deliveryAreaId: resolvedArea?.id || '',
            deliveryAddress: deliveryAddress.trim(),
          })
        );
        localStorage.setItem(
          LAST_ORDER_KEY,
          JSON.stringify({
            reference: res.order.reference,
            phone: res.order.customerPhone,
          })
        );
      } catch {
        // Ignore storage errors
      }

      setConfirmedOrder(res.order);
      onClearCart();
      onOrderSuccess();
      setStep('whatsapp_ready');
    } catch (err) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not prepare your order. Your basket remains saved.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordHandoff = async (stage: 'whatsapp_opened' | 'customer_sent_reported') => {
    if (!confirmedOrder) return;
    setHandoffBusy(true);
    try {
      const res = await api.recordOrderHandoff(confirmedOrder.reference, {
        phone: confirmedOrder.customerPhone,
        stage,
      });
      setConfirmedOrder(res.order);
    } catch {
      // Non-blocking fallback
    } finally {
      setHandoffBusy(false);
    }
  };

  const handleCopyMessage = async () => {
    if (!whatsappMessage) return;
    try {
      await navigator.clipboard.writeText(whatsappMessage);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const blockingChange = revalidationChanges.some(
    (c) => c.reason === 'missing' || c.reason === 'unavailable' || c.reason === 'insufficient_stock'
  );

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label={t('checkout.title')}
      onClick={handleClose}
    >
      <div
        className="w-full max-w-lg bg-[#F8F7F2] h-full flex flex-col border-l border-[#D8E1D3] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-white border-b border-[#D8E1D3] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            {step === 'details' && (
              <button
                type="button"
                onClick={() => setStep('cart')}
                aria-label="Back to basket"
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#18291F] hover:bg-[#EEF2EA]"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-[#045D2B]">
                {step === 'cart' && t('checkout.step1')}
                {step === 'details' && t('checkout.step2')}
                {step === 'whatsapp_ready' && t('checkout.step3')}
              </p>
              <h2 className="font-display text-lg font-semibold text-[#18291F]">
                {step === 'cart' && t('checkout.title')}
                {step === 'details' && t('checkout.detailsTitle')}
                {step === 'whatsapp_ready' && t('checkout.handoffTitle')}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close basket"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4D6254] hover:bg-[#EEF2EA]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {step === 'cart' && (
            <>
              {detailedItems.length === 0 ? (
                <div className="py-14 text-center space-y-3">
                  <div className="w-12 h-12 rounded-full bg-[#EEF2EA] text-[#045D2B] mx-auto flex items-center justify-center">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <p className="font-display text-lg font-semibold text-[#18291F]">
                    {t('checkout.empty')}
                  </p>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2 rounded-lg bg-[#045D2B] text-white text-xs font-semibold"
                  >
                    {t('checkout.browse')}
                  </button>
                </div>
              ) : (
                <>
                  {!deliveryWindow.currentCycleOpen && (
                    <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs leading-relaxed flex gap-2.5">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                      <div>
                        <p className="font-semibold">Delivery Schedule Notice</p>
                        <p>{deliveryWindow.bannerMessage}</p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-3">
                    {detailedItems.map(({ product, loc, avail, quantity, lineTotalMwk }) => {
                      const unavailable =
                        avail.code === 'unavailable' ||
                        avail.code === 'request_only' ||
                        (product.stockQuantity !== null && product.stockQuantity < quantity);
                      return (
                        <div
                          key={product.id}
                          className="p-3.5 rounded-xl bg-white border border-[#D8E1D3] flex gap-3.5 items-center"
                        >
                          <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#EEF2EA] shrink-0">
                            <ResilientImage
                              src={product.imageUrl}
                              alt={loc.name}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-semibold text-[#18291F] truncate">
                              {loc.name}
                            </p>
                            <p className="text-xs text-[#4D6254]">
                              {formatMwk(product.priceMwk)} · {loc.unit}
                            </p>
                            {unavailable && (
                              <p className="text-xs text-red-700 font-medium mt-0.5">
                                {avail.label} — adjust or remove to proceed
                              </p>
                            )}
                            <div className="mt-2 flex items-center gap-3">
                              <div className="inline-flex items-center border border-[#D8E1D3] rounded-md bg-[#F8F7F2]">
                                <button
                                  type="button"
                                  onClick={() => onUpdateQty(product.id, quantity - 1)}
                                  aria-label={`Decrease ${loc.name}`}
                                  className="w-9 h-9 flex items-center justify-center hover:bg-[#EEF2EA]"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <span className="w-8 text-center font-mono tabular-nums text-xs font-semibold">
                                  {quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => onUpdateQty(product.id, quantity + 1)}
                                  aria-label={`Increase ${loc.name}`}
                                  className="w-9 h-9 flex items-center justify-center hover:bg-[#EEF2EA]"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => onRemoveItem(product.id)}
                                aria-label={`Remove ${loc.name}`}
                                className="text-xs text-[#4D6254] hover:text-red-700 inline-flex items-center gap-1 py-2 px-1"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          <div className="text-right font-mono tabular-nums text-sm font-semibold text-[#045D2B]">
                            {formatMwk(lineTotalMwk)}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="p-4 rounded-xl bg-white border border-[#D8E1D3] space-y-3">
                    <p className="text-xs font-semibold text-[#045D2B]">
                      Delivery or Farm Pickup
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDeliveryMethod('delivery')}
                        className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors min-h-[42px] ${
                          deliveryMethod === 'delivery'
                            ? 'bg-[#045D2B] text-white border-[#045D2B]'
                            : 'bg-[#F8F7F2] text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
                        }`}
                      >
                        Lilongwe Delivery
                      </button>
                      <button
                        type="button"
                        disabled={!deliveryConfig.pickupAvailable}
                        onClick={() => setDeliveryMethod('pickup')}
                        className={`px-3 py-2.5 rounded-lg text-xs font-medium border transition-colors min-h-[42px] disabled:opacity-45 ${
                          deliveryMethod === 'pickup'
                            ? 'bg-[#045D2B] text-white border-[#045D2B]'
                            : 'bg-[#F8F7F2] text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
                        }`}
                      >
                        Farm Gate Pickup
                      </button>
                    </div>

                    {deliveryMethod === 'delivery' ? (
                      <div className="space-y-2">
                        <select
                          aria-label="Delivery Area"
                          value={resolvedArea?.id || ''}
                          onChange={(e) => setSelectedAreaId(e.target.value)}
                          className="w-full px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-sm focus:outline-none focus:border-[#045D2B]"
                        >
                          {activeAreas.map((area) => (
                            <option key={area.id} value={area.id}>
                              {area.name} — {t('checkout.freeDelivery')}
                            </option>
                          ))}
                        </select>
                        <p className="text-xs font-medium text-[#045D2B]">
                          {t('hero.deliveryStrip')}
                        </p>
                      </div>
                    ) : (
                      <p className="text-xs text-[#4D6254]">
                        Collect from:{' '}
                        <strong className="text-[#18291F]">{deliveryConfig.pickupLocation}</strong>
                      </p>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {step === 'details' && (
            <form
              id="checkout-details-form"
              onSubmit={handlePrepareWhatsappOrder}
              className="space-y-4"
            >
              {revalidationChanges.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                    <span>{t('checkout.priceChangedNotice')}</span>
                  </p>
                  <ul className="list-disc pl-4 space-y-1">
                    {revalidationChanges.map((ch) => (
                      <li key={ch.productId}>{ch.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {isReturningCustomer && (
                <div className="px-3.5 py-2.5 rounded-xl bg-white border border-[#D8E1D3] text-xs text-[#045D2B] font-medium">
                  Welcome back, {initialPrefs.customerName}.
                </div>
              )}

              {!deliveryWindow.currentCycleOpen && deliveryMethod === 'delivery' && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 text-xs space-y-2">
                  <p className="font-semibold flex items-center gap-1.5">
                    <Truck className="w-4 h-4 text-amber-700" />
                    <span>Next Delivery Cycle Notice</span>
                  </p>
                  <p className="leading-relaxed">{deliveryWindow.bannerMessage}</p>
                  {deliveryConfig.allowNextCycleQueueing && (
                    <label className="flex items-start gap-2 pt-1 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={acceptNextCycle}
                        onChange={(e) => setAcceptNextCycle(e.target.checked)}
                        className="mt-0.5 accent-[#045D2B]"
                      />
                      <span>
                        Schedule delivery for{' '}
                        <strong>{deliveryConfig.nextDeliveryDateText}</strong>.
                      </span>
                    </label>
                  )}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#18291F] mb-1">
                  Your Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="e.g. Chisomo Banda"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-white text-sm focus:outline-none focus:border-[#045D2B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18291F] mb-1">
                  Your WhatsApp / Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="e.g. +265 999 123 456"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-white text-sm focus:outline-none focus:border-[#045D2B]"
                />
              </div>

              {deliveryMethod === 'delivery' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-[#18291F] mb-1">
                      Plot, Street, or Landmark ({resolvedArea?.name}) *
                    </label>
                    <textarea
                      required
                      rows={2}
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="e.g. Plot 42, off Presidential Way, green gate near..."
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-white text-sm focus:outline-none focus:border-[#045D2B]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#18291F] mb-1">
                      Preferred Delivery Window
                    </label>
                    <select
                      value={preferredDeliveryWindow}
                      onChange={(e) => setPreferredDeliveryWindow(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-white text-sm focus:outline-none focus:border-[#045D2B]"
                    >
                      <option value="Wednesday morning route (08:00 – 12:00)">
                        Wednesday morning route (08:00 – 12:00)
                      </option>
                      <option value="Wednesday afternoon route (12:00 – 16:00)">
                        Wednesday afternoon route (12:00 – 16:00)
                      </option>
                      <option value="Next available scheduled run">
                        Next available scheduled run
                      </option>
                    </select>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-[#18291F] mb-1">
                  Delivery / Packing Notes (Optional)
                </label>
                <input
                  type="text"
                  value={deliveryInstructions}
                  onChange={(e) => setDeliveryInstructions(e.target.value)}
                  placeholder="Gate code, call upon arrival..."
                  className="w-full px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-white text-sm focus:outline-none focus:border-[#045D2B]"
                />
              </div>

              <div className="p-3.5 rounded-xl bg-white border border-[#D8E1D3] space-y-1.5 text-xs">
                <p className="font-semibold text-[#045D2B]">
                  Order Summary ({detailedItems.length})
                </p>
                {detailedItems.map(({ product, loc, quantity, lineTotalMwk }) => (
                  <div key={product.id} className="flex justify-between text-[#18291F]">
                    <span>
                      {quantity} × {loc.name}
                    </span>
                    <span className="font-mono tabular-nums">{formatMwk(lineTotalMwk)}</span>
                  </div>
                ))}
                <div className="flex justify-between text-[#4D6254] pt-1 border-t border-[#D8E1D3]">
                  <span>{deliveryMethod === 'pickup' ? 'Farm Pickup' : 'Delivery'}</span>
                  <span className="font-mono tabular-nums font-medium text-[#045D2B]">
                    {t('checkout.freeDelivery')}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-[#045D2B] text-sm">
                  <span>Estimated Total</span>
                  <span className="font-mono tabular-nums">{formatMwk(displayedTotalMwk)}</span>
                </div>
              </div>

              {submitError && (
                <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                  {submitError}
                </p>
              )}
            </form>
          )}

          {step === 'whatsapp_ready' && confirmedOrder && (
            <div className="space-y-4 py-1">
              <div className="p-5 rounded-2xl bg-white border border-[#045D2B]/30 space-y-3.5">
                <div className="flex items-start gap-3 text-[#045D2B]">
                  <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-display text-lg font-semibold text-[#18291F]">
                      {confirmedOrder.reference}
                    </p>
                    <p className="text-xs text-[#4D6254] leading-relaxed mt-0.5">
                      Send this pre-filled summary to {whatsappDisplayNumber}. Our farm team replies personally to confirm harvest readiness.
                    </p>
                  </div>
                </div>

                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleRecordHandoff('whatsapp_opened')}
                  className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-[#0A8830] text-white text-sm font-semibold hover:bg-[#045D2B] transition-colors min-h-[48px] shadow-sm"
                >
                  <MessageCircle className="w-5 h-5 shrink-0" />
                  <span>{t('checkout.openWhatsapp')}</span>
                </a>

                {confirmedOrder.handoffStage === 'whatsapp_opened' && (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 leading-relaxed">
                    {t('checkout.openedNotSent')}
                  </p>
                )}

                {confirmedOrder.handoffStage === 'customer_sent_reported' && (
                  <p className="text-xs text-[#045D2B] bg-[#EEF2EA] border border-[#0A8830]/30 rounded-xl px-3 py-2 font-medium">
                    {t('checkout.sentRecorded')}
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={
                      handoffBusy || confirmedOrder.handoffStage === 'customer_sent_reported'
                    }
                    onClick={() => handleRecordHandoff('customer_sent_reported')}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold min-h-[44px] inline-flex items-center justify-center gap-1.5 ${
                      confirmedOrder.handoffStage === 'customer_sent_reported'
                        ? 'bg-[#EEF2EA] border-[#0A8830] text-[#045D2B]'
                        : 'bg-white border-[#D8E1D3] text-[#18291F] hover:bg-[#EEF2EA]'
                    }`}
                  >
                    <Check className="w-4 h-4 text-[#0A8830]" />
                    <span>{t('checkout.markSent')}</span>
                  </button>
                  <div className="flex gap-1.5">
                    <a
                      href={smsUrl}
                      className="flex-1 px-2.5 py-2.5 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-medium text-[#18291F] hover:bg-[#EEF2EA] inline-flex items-center justify-center min-h-[44px]"
                    >
                      SMS
                    </a>
                    <a
                      href={`tel:+${whatsappDigits}`}
                      className="flex-1 px-2.5 py-2.5 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-medium text-[#045D2B] hover:bg-[#EEF2EA] inline-flex items-center justify-center gap-1 min-h-[44px]"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Call</span>
                    </a>
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-[#F8F7F2] border border-[#D8E1D3] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#4D6254]">
                      WhatsApp Message
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyMessage}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#045D2B] hover:underline min-h-[36px]"
                    >
                      {copiedMsg ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>{t('checkout.copied')}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>{t('checkout.copySummary')}</span>
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="text-[11px] text-[#18291F] whitespace-pre-wrap font-sans leading-relaxed max-h-44 overflow-y-auto">
                    {whatsappMessage}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="p-5 bg-white border-t border-[#D8E1D3] space-y-3">
          {step === 'cart' && detailedItems.length > 0 && (
            <>
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-[#4D6254]">
                  <span>{deliveryMethod === 'pickup' ? 'Farm Pickup' : 'Delivery Fee'}</span>
                  <span className="font-mono tabular-nums font-medium text-[#045D2B]">
                    {t('checkout.freeDelivery')}
                  </span>
                </div>
                <div className="flex justify-between font-semibold text-[#18291F] text-base pt-1">
                  <span>Estimated Total</span>
                  <span className="font-mono tabular-nums text-[#045D2B]">
                    {formatMwk(displayedTotalMwk)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={
                  revalidating || hasUnavailableItem || deliveryBlockedByCutoff || isMaintenanceBlocked
                }
                onClick={handleProceedToDetails}
                className="w-full py-3 px-5 rounded-lg bg-[#045D2B] text-white text-sm font-medium hover:bg-[#0A8830] disabled:bg-[#D8E1D3] disabled:text-[#4D6254] transition-colors min-h-[44px]"
              >
                {revalidating
                  ? t('checkout.smartRevalidate')
                  : isMaintenanceBlocked
                    ? 'Ordering Temporarily Paused'
                    : deliveryBlockedByCutoff
                      ? 'Delivery Window Closed (Choose Pickup)'
                      : t('checkout.continueToDetails')}
              </button>
            </>
          )}

          {step === 'details' && (
            <button
              type="submit"
              form="checkout-details-form"
              disabled={submitting || revalidating || blockingChange || isMaintenanceBlocked}
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-5 rounded-lg bg-[#045D2B] text-white text-sm font-medium hover:bg-[#0A8830] disabled:opacity-60 transition-colors min-h-[44px]"
            >
              <MessageCircle className="w-4 h-4" />
              <span>
                {submitting
                  ? '...'
                  : `${t('checkout.prepareOrder')} · ${formatMwk(displayedTotalMwk)}`}
              </span>
            </button>
          )}

          {step === 'whatsapp_ready' && (
            <button
              type="button"
              onClick={handleClose}
              className="w-full py-3 px-5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-[#18291F] text-sm font-medium hover:bg-[#EEF2EA] transition-colors min-h-[44px]"
            >
              {t('admin.returnStore')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
