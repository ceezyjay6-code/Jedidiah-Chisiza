import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Minus,
  Package,
  Plus,
  ShoppingBasket,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { formatMwk } from '../lib/api';
import { useI18n } from '../lib/i18n';
import type {
  CartEntry,
  DeliveryConfig,
  DeliveryWindowStatus,
  Product,
} from '../types';
import { ResilientImage } from './ResilientImage';
import { ScrollStage } from './MotionPrimitives';

interface BuildFarmBoxSectionProps {
  products: Product[];
  cart: CartEntry[];
  deliveryConfig: DeliveryConfig;
  deliveryWindow: DeliveryWindowStatus;
  onAddToCart: (productId: string, quantity?: number) => void;
  onUpdateCartQty: (productId: string, quantity: number) => void;
  onOpenCart: () => void;
}

const BOX_FILTER_KINDS = [
  { key: 'all', label: 'All Box Items' },
  { key: 'vegetable', label: 'Vegetables' },
  { key: 'fruit', label: 'Fruits' },
  { key: 'herb', label: 'Herbs' },
  { key: 'pantry', label: 'Eggs, Poultry & Preserves' },
] as const;

export function BuildFarmBoxSection({
  products,
  cart,
  deliveryConfig,
  deliveryWindow,
  onAddToCart,
  onUpdateCartQty,
  onOpenCart,
}: BuildFarmBoxSectionProps) {
  const { t, localizeProduct } = useI18n();
  const [boxFilter, setBoxFilter] = useState<(typeof BOX_FILTER_KINDS)[number]['key']>('all');
  const [fulfilmentMode, setFulfilmentMode] = useState<'delivery' | 'pickup'>('delivery');
  const [areaId, setAreaId] = useState<string>(
    () => deliveryConfig.areas.find((a) => a.active)?.id || ''
  );

  const eligibleProducts = useMemo(
    () =>
      products.filter(
        (p) =>
          p.foodBoxEligible !== false &&
          p.availability !== 'out_of_stock' &&
          !(p.stockQuantity === 0 && !p.onDemand)
      ),
    [products]
  );

  const visibleEligible = useMemo(() => {
    return eligibleProducts.filter((p) => {
      if (boxFilter === 'all') return true;
      if (boxFilter === 'pantry') {
        return p.productKind === 'egg' || p.productKind === 'poultry' || p.productKind === 'preserve';
      }
      return p.productKind === boxFilter;
    });
  }, [eligibleProducts, boxFilter]);

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const cartQtyMap = useMemo(() => {
    const m = new Map<string, number>();
    for (const entry of cart) m.set(entry.productId, entry.quantity);
    return m;
  }, [cart]);

  const boxSelectedItems = useMemo(() => {
    return cart
      .map((entry) => {
        const product = productMap.get(entry.productId);
        if (!product) return null;
        return {
          product,
          quantity: entry.quantity,
          lineTotalMwk: product.priceMwk * entry.quantity,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [cart, productMap]);

  const subtotalMwk = useMemo(
    () => boxSelectedItems.reduce((sum, item) => sum + item.lineTotalMwk, 0),
    [boxSelectedItems]
  );

  const totalUnits = useMemo(
    () => boxSelectedItems.reduce((sum, item) => sum + item.quantity, 0),
    [boxSelectedItems]
  );

  const activeAreas = useMemo(
    () => deliveryConfig.areas.filter((a) => a.active),
    [deliveryConfig.areas]
  );
  const selectedArea = useMemo(
    () => activeAreas.find((a) => a.id === areaId) || activeAreas[0] || null,
    [activeAreas, areaId]
  );

  const estimatedTotal = subtotalMwk;

  // Composition breakdown across box categories
  const boxMixStats = useMemo(() => {
    let greens = 0;
    let fruit = 0;
    let herbs = 0;
    let staples = 0;
    for (const item of boxSelectedItems) {
      const k = item.product.productKind;
      if (k === 'vegetable') greens += item.quantity;
      else if (k === 'fruit') fruit += item.quantity;
      else if (k === 'herb') herbs += item.quantity;
      else staples += item.quantity;
    }
    return [
      { label: 'Garden Vegetables', count: greens },
      { label: 'Orchard Fruits', count: fruit },
      { label: 'Fresh Herbs', count: herbs },
      { label: 'Eggs, Poultry & Preserves', count: staples },
    ];
  }, [boxSelectedItems]);

  if (eligibleProducts.length === 0) return null;

  return (
    <section
      id="farm-box"
      className="border-t border-[#D8E1D3] bg-[#EEF2EA]/55 py-14 lg:py-20"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <ScrollStage className="space-y-8">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-6 border-b border-[#D8E1D3]">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-semibold tracking-wider uppercase text-[#045D2B]">
                Custom Weekly Selection
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-semibold text-[#18291F]">
                Build Your Own Farm Box
              </h2>
              <p className="text-sm text-[#4D6254] leading-relaxed">
                Hand-pick fresh vegetables, fruits, herbs, eggs, and preserves at farm prices for free Wednesday Lilongwe delivery or Airwing pickup.
              </p>
            </div>
            <p className="text-xs text-[#4D6254] shrink-0">
              {deliveryWindow.currentCycleOpen
                ? `Cutoff: ${deliveryConfig.cutoffDayLabel} ${String(deliveryConfig.cutoffHourLocal).padStart(2, '0')}:${String(deliveryConfig.cutoffMinuteLocal).padStart(2, '0')} CAT`
                : `Next Cycle: ${deliveryConfig.nextDeliveryDateText}`}
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 7 columns: Eligible Food-Box Items Picker */}
            <div className="lg:col-span-7 space-y-5">
              <div className="flex gap-2 overflow-x-auto pb-1">
                {BOX_FILTER_KINDS.map((f) => {
                  const active = boxFilter === f.key;
                  return (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setBoxFilter(f.key)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 border transition-colors min-h-[38px] ${
                        active
                          ? 'bg-[#045D2B] text-white border-[#045D2B]'
                          : 'bg-white text-[#18291F] border-[#D8E1D3] hover:bg-[#F8F7F2]'
                      }`}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {visibleEligible.map((product) => {
                  const qty = cartQtyMap.get(product.id) || 0;
                  const loc = localizeProduct(product);
                  return (
                    <div
                      key={product.id}
                      className={`p-3.5 rounded-xl border transition-all flex items-center gap-3.5 bg-white ${
                        qty > 0
                          ? 'border-[#0A8830] shadow-sm'
                          : 'border-[#D8E1D3] hover:border-[#0A8830]/40'
                      }`}
                    >
                      <div className="w-16 h-16 rounded-lg overflow-hidden bg-[#EEF2EA] shrink-0">
                        <ResilientImage
                          src={product.imageUrl}
                          alt={loc.name}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="font-display text-sm font-semibold text-[#18291F] truncate">
                          {loc.name}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-[#045D2B] font-semibold mt-0.5">
                          {formatMwk(product.priceMwk)}{' '}
                          <span className="font-sans font-normal text-[#4D6254]">
                            / {loc.unit}
                          </span>
                        </p>
                        {product.onDemand && (
                          <p className="text-[11px] text-[#4D6254] mt-0.5">
                            {t('status.madeToOrder')}
                          </p>
                        )}
                      </div>

                      {qty > 0 ? (
                        <div className="inline-flex items-center border border-[#0A8830] rounded-lg bg-[#F8F7F2] shrink-0">
                          <button
                            type="button"
                            onClick={() => onUpdateCartQty(product.id, qty - 1)}
                            aria-label={`Remove one ${product.name} from box`}
                            className="w-8 h-9 flex items-center justify-center text-[#045D2B] hover:bg-[#EEF2EA] rounded-l-lg"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center font-mono tabular-nums text-xs font-semibold text-[#18291F]">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateCartQty(product.id, qty + 1)}
                            aria-label={`Add one more ${product.name} to box`}
                            className="w-8 h-9 flex items-center justify-center text-[#045D2B] hover:bg-[#EEF2EA] rounded-r-lg"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAddToCart(product.id, 1)}
                          aria-label={`Add ${product.name} to farm box`}
                          className="w-10 h-10 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-[#045D2B] hover:bg-[#0A8830] hover:text-white hover:border-[#0A8830] transition-colors flex items-center justify-center shrink-0"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right 5 columns: Visual Harvest Box Composition & Summary */}
            <div className="lg:col-span-5 lg:sticky lg:top-24 rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden shadow-sm">
              <div className="px-5 py-4 bg-[#045D2B] text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Package className="w-5 h-5 text-[#88BE10]" aria-hidden="true" />
                  <div>
                    <h3 className="font-display text-lg font-semibold leading-tight">
                      Your Harvest Box
                    </h3>
                    <p className="text-[11px] text-white/80">
                      {totalUnits === 0
                        ? 'Select items on the left to fill your crate'
                        : `${boxSelectedItems.length} product(s) · ${totalUnits} total unit(s)`}
                    </p>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-sm font-semibold">
                  {formatMwk(subtotalMwk)}
                </span>
              </div>

              {/* Visual Crate Grid Filling As Items Are Added */}
              <div className="p-5 border-b border-[#D8E1D3] bg-[#F8F7F2] space-y-4">
                {boxSelectedItems.length === 0 ? (
                  <div className="py-8 text-center space-y-2 border border-dashed border-[#D8E1D3] rounded-xl bg-white/70">
                    <ShoppingBasket className="w-6 h-6 text-[#4D6254] mx-auto" aria-hidden="true" />
                    <p className="text-xs font-medium text-[#18291F]">
                      Your wooden harvest crate is empty
                    </p>
                    <p className="text-[11px] text-[#4D6254] max-w-xs mx-auto">
                      Tap + on vegetables, fruits, herbs, eggs, or jam to watch your weekly farm selection take shape.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                    <AnimatePresence>
                      {boxSelectedItems.map(({ product, quantity }) => (
                        <motion.div
                          key={product.id}
                          layout
                          initial={{ opacity: 0, scale: 0.85 }}
                          animate={{ opacity: 1, scale: 1 }}
                          exit={{ opacity: 0, scale: 0.85 }}
                          transition={{ duration: 0.2 }}
                          className="relative aspect-square rounded-lg overflow-hidden border border-[#D8E1D3] bg-white"
                          title={`${quantity} × ${product.name}`}
                        >
                          <ResilientImage
                            src={product.imageUrl}
                            alt={product.name}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-[#18291F]/85 text-white font-mono text-[10px] font-semibold">
                            ×{quantity}
                          </span>
                        </motion.div>
                      ))}
                    </AnimatePresence>
                  </div>
                )}

                {/* Botanical Category Mix */}
                <div className="grid grid-cols-2 gap-2 pt-1">
                  {boxMixStats.map((stat) => (
                    <div
                      key={stat.label}
                      className="flex items-center justify-between text-[11px] px-2.5 py-1.5 rounded-md bg-white border border-[#D8E1D3]"
                    >
                      <span className="text-[#4D6254] truncate pr-2">{stat.label}</span>
                      <span
                        className={`font-mono font-semibold ${
                          stat.count > 0 ? 'text-[#045D2B]' : 'text-[#4D6254]/60'
                        }`}
                      >
                        {stat.count}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Line Items & Live Delivery Estimate */}
              <div className="p-5 space-y-4">
                {boxSelectedItems.length > 0 && (
                  <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                    {boxSelectedItems.map(({ product, quantity, lineTotalMwk }) => (
                      <div
                        key={product.id}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-[#18291F] truncate">
                            {quantity} × {product.name}
                          </p>
                          <p className="text-[11px] text-[#4D6254]">
                            {formatMwk(product.priceMwk)} / {product.unit}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-[#045D2B] shrink-0">
                          {formatMwk(lineTotalMwk)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Fulfilment & Delivery Threshold Selector */}
                <div className="pt-3 border-t border-[#D8E1D3] space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFulfilmentMode('delivery')}
                      className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors ${
                        fulfilmentMode === 'delivery'
                          ? 'bg-[#EEF2EA] text-[#045D2B] border-[#045D2B]'
                          : 'bg-white text-[#4D6254] border-[#D8E1D3]'
                      }`}
                    >
                      Lilongwe Delivery
                    </button>
                    <button
                      type="button"
                      disabled={!deliveryConfig.pickupAvailable}
                      onClick={() => setFulfilmentMode('pickup')}
                      className={`py-2 px-3 rounded-lg text-xs font-medium border transition-colors disabled:opacity-45 ${
                        fulfilmentMode === 'pickup'
                          ? 'bg-[#EEF2EA] text-[#045D2B] border-[#045D2B]'
                          : 'bg-white text-[#4D6254] border-[#D8E1D3]'
                      }`}
                    >
                      Farm Pickup (Free)
                    </button>
                  </div>

                  {fulfilmentMode === 'delivery' && activeAreas.length > 0 && (
                    <div className="space-y-1.5">
                      <select
                        aria-label="Select Lilongwe area for Farm Box"
                        value={selectedArea?.id || ''}
                        onChange={(e) => setAreaId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs text-[#18291F] focus:outline-none focus:border-[#045D2B]"
                      >
                        {activeAreas.map((area) => (
                          <option key={area.id} value={area.id}>
                            {area.name} — Free delivery (MWK 0)
                          </option>
                        ))}
                      </select>

                      {selectedArea && (
                        <p className="text-[11px] text-[#045D2B] font-medium">
                          Free Wednesday delivery (MWK 0) to {selectedArea.name} · No minimum spend.
                        </p>
                      )}
                    </div>
                  )}
                </div>

                {/* Totals */}
                <div className="pt-3 border-t border-[#D8E1D3] space-y-1 text-xs">
                  <div className="flex justify-between text-[#4D6254]">
                    <span>Box Subtotal</span>
                    <span className="font-mono tabular-nums">{formatMwk(subtotalMwk)}</span>
                  </div>
                  <div className="flex justify-between text-[#4D6254]">
                    <span>
                      {fulfilmentMode === 'pickup' ? 'Airwing Gate Pickup' : 'Delivery Fee'}
                    </span>
                    <span className="font-mono tabular-nums text-[#045D2B] font-medium">
                      {subtotalMwk === 0 ? '—' : 'Free (MWK 0)'}
                    </span>
                  </div>
                  <div className="flex justify-between text-sm font-semibold text-[#045D2B] pt-1">
                    <span>Estimated Total</span>
                    <span className="font-mono tabular-nums">{formatMwk(estimatedTotal)}</span>
                  </div>
                </div>

                {/* Unified Basket + WhatsApp Checkout Action */}
                <div className="pt-1">
                  <button
                    type="button"
                    disabled={boxSelectedItems.length === 0}
                    onClick={onOpenCart}
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-lg bg-[#0A8830] text-white text-sm font-medium hover:bg-[#045D2B] disabled:bg-[#D8E1D3] disabled:text-[#4D6254] transition-colors min-h-[44px]"
                  >
                    <span>{t('checkout.continueToDetails')}</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </ScrollStage>
      </div>
    </section>
  );
}
