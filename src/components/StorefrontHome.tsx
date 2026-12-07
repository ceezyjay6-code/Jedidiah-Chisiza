import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  ExternalLink,
  MapPin,
  MessageCircle,
  ShieldCheck,
  Star,
  Truck,
  WifiOff,
  Wrench,
} from 'lucide-react';
import { formatMwk, trackAnalyticsEvent } from '../lib/api';
import { useI18n, type CategoryBucket } from '../lib/i18n';
import type { CartEntry, GrowthSignalsPayload, Product, StorefrontPayload } from '../types';
import { BuildFarmBoxSection } from './BuildFarmBoxSection';
import { HarvestCatalogueSection } from './HarvestCatalogueSection';
import { HistoricalArchiveModal } from './HistoricalArchiveModal';
import { ScrollStage } from './MotionPrimitives';
import { ProductDetailModal } from './ProductDetailModal';

interface StorefrontHomeProps {
  data: StorefrontPayload;
  cart: CartEntry[];
  growthSignals?: GrowthSignalsPayload | null;
  requestedProductId?: string | null;
  onConsumeRequestedProduct?: () => void;
  onAddToCart: (productId: string, quantity?: number) => void;
  onUpdateCartQty: (productId: string, quantity: number) => void;
  onOpenCart: () => void;
  onOpenOrderLookup: () => void;
  onOpenEnquiry: (product?: Product) => void;
  onOpenAdmin: () => void;
}

export function StorefrontHome({
  data,
  cart,
  growthSignals = null,
  requestedProductId,
  onConsumeRequestedProduct,
  onAddToCart,
  onUpdateCartQty,
  onOpenCart,
  onOpenOrderLookup,
  onOpenEnquiry,
  onOpenAdmin,
}: StorefrontHomeProps) {
  const { t } = useI18n();
  const {
    categories,
    products,
    activeEdition,
    archivedEditions,
    deliveryConfig,
    deliveryWindow,
    recentFeedback,
    maintenance,
    featureFlags,
  } = data;

  const [selectedCatalogueTab, setSelectedCatalogueTab] = useState<CategoryBucket>('all');
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [selectedAreaId, setSelectedAreaId] = useState<string>(
    () => deliveryConfig.areas.find((a) => a.active)?.id || ''
  );

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const productMap = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  useEffect(() => {
    if (!requestedProductId) return;
    const match = productMap.get(requestedProductId);
    if (match) {
      setActiveProduct(match);
    }
    onConsumeRequestedProduct?.();
  }, [requestedProductId, productMap, onConsumeRequestedProduct]);

  const cartSubtotalMwk = useMemo(() => {
    return cart.reduce((sum, entry) => {
      const prod = productMap.get(entry.productId);
      return prod ? sum + prod.priceMwk * entry.quantity : sum;
    }, 0);
  }, [cart, productMap]);

  const activeAreas = useMemo(
    () => deliveryConfig.areas.filter((a) => a.active),
    [deliveryConfig.areas]
  );

  const selectedArea = useMemo(
    () => activeAreas.find((a) => a.id === selectedAreaId) || activeAreas[0] || null,
    [activeAreas, selectedAreaId]
  );

  const whatsappDisplay = deliveryConfig.whatsappNumber || '+265 984 892 224';

  const handleOpenProduct = (product: Product) => {
    setActiveProduct(product);
    trackAnalyticsEvent('product_view', {
      productId: product.id,
      categoryId: product.categoryId,
    });
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F2] text-[#18291F]">
      <main className="flex-1">
        {(maintenance?.enabled || featureFlags?.readOnlyMode) && (
          <div className="bg-[#0D2418] text-[#F8F7F2] border-b border-[#C9A45C]/40 px-4 py-3 text-xs">
            <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start sm:items-center gap-2.5">
                <Wrench className="w-4 h-4 text-[#C9A45C] shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                <span>
                  <strong className="text-[#C9A45C]">Maintenance Notice:</strong>{' '}
                  {maintenance?.message ||
                    'Triple F Permaculture is temporarily in browsing mode while we prepare our harvest.'}{' '}
                  {maintenance?.expectedReturnAt ? `(Expected return: ${maintenance.expectedReturnAt}) ` : ''}
                  For urgent orders, message{' '}
                  <a
                    href={`https://wa.me/${whatsappDisplay.replace(/\D/g, '')}`}
                    className="underline font-semibold text-white"
                  >
                    {whatsappDisplay}
                  </a>
                  .
                </span>
              </div>
              <a
                href="https://triplefpermaculture.mw/index.php"
                target="_blank"
                rel="noopener noreferrer"
                className="underline text-[#C9A45C] shrink-0 font-medium"
              >
                triplefpermaculture.mw
              </a>
            </div>
          </div>
        )}
        {data.fromOfflineCache && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-950">
            <div className="max-w-6xl mx-auto flex items-center justify-center gap-2 text-center">
              <WifiOff className="w-3.5 h-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              <span>
                Viewing saved farm catalogue offline — reconnect to see live stock counts and place an order.
              </span>
            </div>
          </div>
        )}

        {/* 1. COMPACT COMMERCE-LED SHOP BAR (opens straight into products & search) */}
        <section
          aria-label="Triple F Farm Shop overview"
          className="bg-[#045D2B] text-white border-b border-[#045D2B]"
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 sm:py-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                <h1 className="font-display text-lg sm:text-xl font-semibold text-white tracking-tight">
                  {t('hero.shopNow')}
                </h1>
                <span className="text-xs text-[#88BE10] font-medium">
                  · {t('checkout.freeDelivery')} · Airwing Lilongwe
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/85">
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#88BE10] shrink-0" aria-hidden="true" />
                  <span>
                    {t('hero.deliveryStrip')} · Cutoff {deliveryConfig.cutoffDayLabel}{' '}
                    {String(deliveryConfig.cutoffHourLocal).padStart(2, '0')}:
                    {String(deliveryConfig.cutoffMinuteLocal).padStart(2, '0')}
                  </span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-[#88BE10] shrink-0" aria-hidden="true" />
                  <span>WhatsApp {whatsappDisplay}</span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenOrderLookup}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap"
              >
                <span>{t('hero.trackOrder')}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenEnquiry()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#88BE10] text-[#18291F] hover:bg-[#9cd123] text-xs font-semibold transition-colors min-h-[40px] whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t('card.requestItem')}</span>
              </button>
              <a
                href="https://triplefpermaculture.mw/index.php"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex items-center gap-1 text-xs text-white/80 hover:text-white underline underline-offset-4 px-1.5 min-h-[40px]"
              >
                <span>triplefpermaculture.mw</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        {/* 3. HARVEST CATALOGUE (SEARCH + 4 MAPPED CATEGORIES + GUIDED SHOPPING ASSISTANT) */}
        <HarvestCatalogueSection
          products={products}
          categories={categories}
          activeEdition={activeEdition}
          archivedEditionsCount={archivedEditions.length}
          deliveryWindow={deliveryWindow}
          cart={cart}
          selectedTab={selectedCatalogueTab}
          smartRankingEnabled={data.intelligenceConfig?.smartRankingEnabled !== false}
          smartRankingOrder={data.smartRankingOrder}
          productFollowsEnabled={featureFlags?.productFollows !== false}
          growthSignals={growthSignals}
          onSelectTab={setSelectedCatalogueTab}
          onAddToCart={onAddToCart}
          onUpdateCartQty={onUpdateCartQty}
          onOpenCart={onOpenCart}
          onInspectProduct={handleOpenProduct}
          onEnquireProduct={(product) => onOpenEnquiry(product)}
          onOpenArchive={() => setArchiveOpen(true)}
        />

        {/* 4. BUILD YOUR OWN FARM BOX */}
        {featureFlags?.farmBoxBuilder !== false && (
          <BuildFarmBoxSection
            products={products}
            cart={cart}
            deliveryConfig={deliveryConfig}
            deliveryWindow={deliveryWindow}
            onAddToCart={onAddToCart}
            onUpdateCartQty={onUpdateCartQty}
            onOpenCart={onOpenCart}
          />
        )}

        {/* 4. LILONGWE DELIVERY, COLLECTION & CONTACT SECTION */}
        <section id="contact" className="border-t border-[#D8E1D3] bg-[#F8F7F2] py-14 lg:py-16">
          <div id="delivery" className="max-w-6xl mx-auto px-4 sm:px-6 space-y-7">
            <ScrollStage>
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
                <div className="space-y-2 max-w-2xl">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#045D2B]">
                    {t('nav.contact')}
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#18291F]">
                    Simple Wednesday Delivery &amp; Direct Farm Contact
                  </h2>
                  <p className="text-sm text-[#4D6254] leading-relaxed">
                    {deliveryWindow.bannerMessage}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 self-start md:self-auto">
                  <button
                    type="button"
                    onClick={onOpenOrderLookup}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#D8E1D3] bg-white text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA] min-h-[44px]"
                  >
                    <span>{t('hero.trackOrder')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenEnquiry()}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#045D2B] text-white text-xs font-semibold hover:bg-[#0A8830] min-h-[40px]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>{t('card.requestItem')}</span>
                  </button>
                </div>
              </div>
            </ScrollStage>

            {selectedArea && (
              <div className="rounded-xl border border-[#D8E1D3] bg-white p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#045D2B]">
                    <Truck className="w-4 h-4" aria-hidden="true" />
                    <span>Selected Zone: {selectedArea.name}</span>
                  </div>
                  <p className="text-xs text-[#4D6254]">
                    {t('hero.deliveryStrip')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-[#4D6254]">
                    <Clock className="w-3.5 h-3.5 text-[#045D2B]" aria-hidden="true" />
                    Cutoff: {deliveryConfig.cutoffDayLabel}{' '}
                    {String(deliveryConfig.cutoffHourLocal).padStart(2, '0')}:
                    {String(deliveryConfig.cutoffMinuteLocal).padStart(2, '0')}
                  </span>
                  {cart.length > 0 && (
                    <button
                      type="button"
                      onClick={onOpenCart}
                      className="px-3.5 py-2 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] transition-colors"
                    >
                      {t('nav.basket')} ({formatMwk(cartSubtotalMwk)})
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {activeAreas.map((area) => {
                const isSelected = selectedArea?.id === area.id;
                return (
                  <button
                    key={area.id}
                    type="button"
                    onClick={() => setSelectedAreaId(area.id)}
                    className={`text-left rounded-xl border p-4 space-y-3 transition-all ${
                      isSelected
                        ? 'border-[#0A8830] bg-white shadow-sm'
                        : 'border-[#D8E1D3] bg-white/85 hover:border-[#0A8830]/60'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-display text-base font-semibold text-[#18291F]">
                          {area.name}
                        </p>
                        <p className="text-[11px] text-[#4D6254]">{area.notes || 'Wednesday run'}</p>
                      </div>
                      <span className="font-mono tabular-nums text-sm font-semibold text-[#045D2B]">
                        MWK 0
                      </span>
                    </div>

                    <div className="pt-2.5 border-t border-[#D8E1D3] space-y-1 text-xs text-[#4D6254]">
                      <div className="flex justify-between">
                        <span>Delivery fee</span>
                        <span className="font-mono tabular-nums font-medium text-[#045D2B]">
                          MWK 0
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>Minimum order</span>
                        <span className="font-medium text-[#18291F]">None</span>
                      </div>
                    </div>
                  </button>
                );
              })}

              {deliveryConfig.pickupAvailable && (
                <div className="rounded-xl border border-[#0A8830]/40 bg-[#EEF2EA] p-4 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-display text-base font-semibold text-[#045D2B]">
                        <MapPin className="w-4 h-4 shrink-0" aria-hidden="true" />
                        Farm Pickup
                      </span>
                      <span className="font-mono tabular-nums text-sm font-semibold text-[#045D2B]">
                        MWK 0
                      </span>
                    </div>
                    <p className="text-xs text-[#4D6254] leading-relaxed">
                      {deliveryConfig.pickupLocation}
                    </p>
                  </div>
                  <p className="text-[11px] text-[#045D2B] font-medium pt-2 border-t border-[#D8E1D3]">
                    No minimum order required
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        {recentFeedback.length > 0 && (
          <section className="border-t border-[#D8E1D3] bg-white py-10">
            <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-4">
              <h2 className="font-display text-xl font-semibold text-[#18291F]">
                From Lilongwe Kitchens
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {recentFeedback.slice(0, 3).map((fb) => (
                  <div
                    key={fb.id}
                    className="rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] p-4 space-y-2"
                  >
                    <div className="flex items-center gap-0.5 text-[#0A8830]">
                      {Array.from({ length: fb.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-current" />
                      ))}
                    </div>
                    <p className="text-xs text-[#18291F]/90 leading-relaxed">“{fb.comment}”</p>
                    <p className="text-[11px] font-medium text-[#4D6254]">— {fb.customerName}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}
      </main>

      {/* 7. MINIMAL EDITORIAL FOOTER (discreet Management / Team Access link; NO reference to THE ROOM) */}
      <footer className="border-t border-[#D8E1D3] bg-white py-9">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1">
            <p className="font-display text-sm font-semibold text-[#045D2B]">
              Triple F Permaculture Ltd. — Fresh From The Farm
            </p>
            <p className="text-xs text-[#4D6254]">
              Airwing Old Airport, Lilongwe · {whatsappDisplay} / +265 882 380 689 · info@triplefpermaculture.mw
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium text-[#4D6254]">
            <a
              href="https://triplefpermaculture.mw/index.php"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 hover:text-[#045D2B] hover:underline underline-offset-4"
            >
              <span>Main Website</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
            <a
              href="https://www.instagram.com/triplefpermaculture6/"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#045D2B] hover:underline underline-offset-4"
            >
              Instagram
            </a>
            <a
              href="https://www.facebook.com/TrippleFmw"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-[#045D2B] hover:underline underline-offset-4"
            >
              Facebook
            </a>
            <button
              type="button"
              onClick={onOpenOrderLookup}
              className="hover:text-[#045D2B] hover:underline underline-offset-4"
            >
              {t('nav.orders')}
            </button>
            <button
              type="button"
              onClick={() => onOpenEnquiry()}
              className="hover:text-[#045D2B] hover:underline underline-offset-4"
            >
              {t('enquiry.titleRequest')}
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="hover:text-[#045D2B] hover:underline underline-offset-4 text-[#4D6254]/85 min-h-[32px]"
            >
              {t('footer.management')}
            </button>
          </div>
        </div>
      </footer>

      <ProductDetailModal
        product={activeProduct}
        category={activeProduct ? categoryMap.get(activeProduct.categoryId) : undefined}
        basketRecommendationsEnabled={
          data.intelligenceConfig?.basketRecommendationsEnabled !== false
        }
        productFollowsEnabled={featureFlags?.productFollows !== false}
        growthSignals={growthSignals}
        onClose={() => setActiveProduct(null)}
        onAddToCart={onAddToCart}
        onEnquireProduct={(product) => onOpenEnquiry(product)}
      />

      <HistoricalArchiveModal
        open={archiveOpen}
        onClose={() => setArchiveOpen(false)}
        archivedEditions={archivedEditions}
      />
    </div>
  );
}
