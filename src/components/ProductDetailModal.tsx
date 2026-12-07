import { useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Clock,
  Copy,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Share2,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { api, formatMwk, trackAnalyticsEvent } from '../lib/api';
import { mapProductToBucket, useI18n } from '../lib/i18n';
import type {
  BasketRecommendation,
  GrowthSignalsPayload,
  Product,
  ProductCategory,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface ProductDetailModalProps {
  product: Product | null;
  category?: ProductCategory;
  basketRecommendationsEnabled?: boolean;
  productFollowsEnabled?: boolean;
  growthSignals?: GrowthSignalsPayload | null;
  onClose: () => void;
  onAddToCart: (productId: string, quantity: number) => void;
  onEnquireProduct: (product: Product) => void;
}

export function ProductDetailModal({
  product,
  basketRecommendationsEnabled = true,
  productFollowsEnabled = true,
  growthSignals,
  onClose,
  onAddToCart,
  onEnquireProduct,
}: ProductDetailModalProps) {
  const { t, localizeProduct, localizeAvailability, localizeBucket } = useI18n();
  const [quantity, setQuantity] = useState(1);
  const [activeImage, setActiveImage] = useState<string>('');
  const [pairings, setPairings] = useState<BasketRecommendation[]>([]);
  const [addedPairingId, setAddedPairingId] = useState<string | null>(null);

  const [followOpen, setFollowOpen] = useState(false);
  const [followContact, setFollowContact] = useState('');
  const [followChannel, setFollowChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [followSent, setFollowSent] = useState(false);
  const [followError, setFollowError] = useState('');
  const [following, setFollowing] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);

  const prefillQty = product ? growthSignals?.prefillQuantities?.[product.id] : undefined;

  useEffect(() => {
    setQuantity(prefillQty && prefillQty > 1 ? prefillQty : 1);
    setActiveImage(product?.imageUrl || '');
    setFollowOpen(false);
    setFollowSent(false);
    setFollowError('');
    setShareCopied(false);
    setPairings([]);

    if (!product || !basketRecommendationsEnabled) return;
    let cancelled = false;
    api
      .getRecommendations({ productIds: [product.id], mode: 'related' })
      .then((res) => {
        if (!cancelled && res.enabled) {
          setPairings(res.recommendations.slice(0, 2));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [product?.id, product?.imageUrl, basketRecommendationsEnabled, prefillQty]);

  if (!product) return null;

  const loc = localizeProduct(product);
  const avail = localizeAvailability(product);
  const isUnavailable = avail.code === 'unavailable' || avail.code === 'request_only' || avail.code === 'hidden';
  const isOnRequest = avail.code === 'made_to_order';
  const maxQty = product.stockQuantity !== null ? product.stockQuantity : 50;
  const substitutions = growthSignals?.substitutionsByProductId?.[product.id] || [];
  const kindLabel = localizeBucket(mapProductToBucket(product));
  const galleryUrls = Array.from(
    new Set([product.imageUrl, ...(product.additionalImages || [])].filter(Boolean))
  );

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/product/${encodeURIComponent(product.id)}`
      : `/product/${encodeURIComponent(product.id)}`;
  const shareText = `Fresh from Triple F Permaculture (Lilongwe): ${product.name} — ${formatMwk(product.priceMwk)} / ${product.unit}.`;
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`;

  const handleCopyShareLink = async () => {
    trackAnalyticsEvent('share_product', { productId: product.id, categoryId: product.categoryId });
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleNativeShare = async () => {
    trackAnalyticsEvent('share_product', { productId: product.id, categoryId: product.categoryId });
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${product.name} — Triple F Permaculture`,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // fallback to copy link
      }
    }
    await handleCopyShareLink();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18291F]/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdp-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#F8F7F2] rounded-2xl border border-[#D8E1D3] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-[#D8E1D3]">
          <div className="text-xs font-medium text-[#4D6254] flex flex-wrap items-center gap-2">
            <span className="text-[#045D2B] font-semibold">{kindLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{avail.label}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close product details"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4D6254] hover:bg-[#EEF2EA] hover:text-[#18291F]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-6 p-5 sm:p-6 bg-white">
          <div className="space-y-3">
            <div className="aspect-[4/3] w-full rounded-xl overflow-hidden bg-[#EEF2EA] border border-[#D8E1D3]">
              <ResilientImage
                src={activeImage || product.imageUrl}
                alt={loc.name}
                className="w-full h-full object-cover"
              />
            </div>

            {galleryUrls.length > 1 && (
              <div className="flex flex-wrap gap-2">
                {galleryUrls.map((url, idx) => (
                  <button
                    key={`${url}-${idx}`}
                    type="button"
                    onClick={() => setActiveImage(url)}
                    className={`w-14 h-11 rounded-lg overflow-hidden border ${
                      (activeImage || product.imageUrl) === url
                        ? 'border-[#045D2B] ring-1 ring-[#045D2B]'
                        : 'border-[#D8E1D3]'
                    }`}
                  >
                    <ResilientImage src={url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}

            <div className="flex flex-wrap gap-3 text-xs text-[#4D6254] pt-1">
              {product.isNewArrival && (
                <span className="inline-flex items-center gap-1 font-medium text-[#045D2B]">
                  <Sparkles className="w-3.5 h-3.5 text-[#88BE10]" aria-hidden="true" />
                  <span>New in current harvest</span>
                </span>
              )}
              {product.foodBoxEligible && (
                <span className="inline-flex items-center gap-1 font-medium text-[#045D2B]">
                  <Package className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Food-Box eligible</span>
                </span>
              )}
              {isOnRequest && (
                <span className="inline-flex items-center gap-1 font-medium text-[#18291F]">
                  <Clock className="w-3.5 h-3.5 text-[#045D2B]" aria-hidden="true" />
                  <span>Prepared or grown on request</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-5">
            <div className="space-y-3.5">
              <h2
                id="pdp-title"
                className="font-display text-2xl font-semibold text-[#18291F] leading-snug"
              >
                {loc.name}
              </h2>

              <div className="flex items-baseline gap-2.5 pb-3 border-b border-[#D8E1D3]">
                <span className="font-mono tabular-nums text-2xl font-semibold text-[#045D2B]">
                  {formatMwk(product.priceMwk)}
                </span>
                <span className="text-sm font-medium text-[#4D6254]">/ {loc.unit}</span>
              </div>

              <p className="text-[15px] leading-relaxed text-[#18291F]/90">
                {loc.description}
              </p>

              {product.growingNotes && (
                <div className="pt-3 border-t border-[#D8E1D3]">
                  <p className="text-xs font-semibold text-[#045D2B] mb-1">
                    {product.productKind === 'seedling'
                      ? 'Nursery & Planting Notes'
                      : product.productKind === 'poultry' || product.productKind === 'egg'
                        ? 'Pasture & Care Notes'
                        : 'From the Farm'}
                  </p>
                  <p className="text-sm text-[#4D6254] leading-relaxed">
                    {product.growingNotes}
                  </p>
                </div>
              )}

              {product.orderingConditions && (
                <div className="p-3 rounded-xl bg-[#F8F7F2] border border-[#D8E1D3]">
                  <p className="text-[11px] font-semibold text-[#045D2B] uppercase tracking-wide mb-0.5">
                    Ordering &amp; Dispatch Notes
                  </p>
                  <p className="text-xs text-[#4D6254] leading-relaxed">
                    {product.orderingConditions}
                  </p>
                </div>
              )}

              {!isUnavailable && product.stockQuantity !== null && (
                <p className="text-xs font-medium text-[#4D6254] tabular-nums inline-flex items-center gap-1.5">
                  <Check className="w-3.5 h-3.5 text-[#0A8830]" aria-hidden="true" />
                  <span>Available on farm: {product.stockQuantity}</span>
                </p>
              )}

              {!isUnavailable && prefillQty && prefillQty > 1 && (
                <p className="text-[11px] text-[#045D2B] bg-[#EEF2EA] border border-[#D8E1D3] rounded-lg px-2.5 py-1.5">
                  Pre-filled to {prefillQty} {product.unit} (typical household order quantity — adjust anytime).
                </p>
              )}

              {isUnavailable && (
                <div className="space-y-2.5">
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 leading-relaxed">
                    Currently unavailable from today’s harvest. Ask our farm team about upcoming availability or choose a fresh alternative in stock below.
                  </div>
                  {substitutions.length > 0 && (
                    <div className="p-3 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] space-y-2">
                      <p className="text-[11px] font-semibold text-[#045D2B]">
                        Fresh In Stock Instead
                      </p>
                      <div className="space-y-1.5">
                        {substitutions.map((alt) => (
                          <div
                            key={alt.productId}
                            className="flex items-center justify-between gap-2 text-xs bg-white px-2.5 py-2 rounded-lg border border-[#D8E1D3]"
                          >
                            <div className="min-w-0">
                              <p className="font-semibold text-[#18291F] truncate">{alt.name}</p>
                              <p className="text-[11px] text-[#4D6254] font-mono">
                                {formatMwk(alt.priceMwk)} / {alt.unit}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                onAddToCart(alt.productId, 1);
                                onClose();
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] shrink-0"
                            >
                              + Add
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackAnalyticsEvent('share_product', {
                      productId: product.id,
                      categoryId: product.categoryId,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-medium text-[#045D2B] hover:bg-[#EEF2EA]"
                >
                  <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Share via WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={handleCopyShareLink}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-medium text-[#18291F] hover:bg-[#EEF2EA]"
                >
                  {shareCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#0A8830]" aria-hidden="true" />
                      <span>Link Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy Product Link</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-medium text-[#18291F] hover:bg-[#EEF2EA]"
                >
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Share</span>
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-[#D8E1D3] space-y-3">
              {!isUnavailable ? (
                <>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-sm font-medium text-[#18291F]">
                      Quantity ({product.unit})
                    </span>
                    <div className="inline-flex items-center border border-[#D8E1D3] rounded-lg bg-[#F8F7F2]">
                      <button
                        type="button"
                        disabled={quantity <= 1}
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        aria-label="Decrease quantity"
                        className="w-11 h-11 flex items-center justify-center text-[#18291F] disabled:opacity-40 hover:bg-[#EEF2EA] rounded-l-lg"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-10 text-center font-mono tabular-nums text-sm font-semibold">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        disabled={quantity >= maxQty}
                        onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                        aria-label="Increase quantity"
                        className="w-11 h-11 flex items-center justify-center text-[#18291F] disabled:opacity-40 hover:bg-[#EEF2EA] rounded-r-lg"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onAddToCart(product.id, quantity);
                      onClose();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#045D2B] text-white font-medium text-sm hover:bg-[#0A8830] transition-colors min-h-[44px]"
                  >
                    <ShoppingBag className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {isOnRequest
                        ? `Add Request to Basket · ${formatMwk(product.priceMwk * quantity)}`
                        : `Add to Basket · ${formatMwk(product.priceMwk * quantity)}`}
                    </span>
                  </button>

                  {isOnRequest && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEnquireProduct(product);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#045D2B] text-[#045D2B] text-sm font-medium hover:bg-[#EEF2EA] transition-colors min-h-[42px]"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Ask Triple F About Special Production</span>
                    </button>
                  )}
                </>
              ) : (
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onEnquireProduct(product);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#0A6234] text-white font-medium text-sm hover:bg-[#0B8D36] transition-colors min-h-[44px]"
                  >
                    <MessageCircle className="w-4 h-4" aria-hidden="true" />
                    <span>{t('card.requestItem')}</span>
                  </button>

                  {followSent ? (
                    <p className="text-xs text-[#0A6234] bg-[#EEF2EA] border border-[#D8E1D3] rounded-lg px-3 py-2">
                      Added to harvest alert list. We will contact you when {product.name} is ready.
                    </p>
                  ) : productFollowsEnabled && !followOpen ? (
                    <button
                      type="button"
                      onClick={() => setFollowOpen(true)}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-[#0A6234] text-xs font-semibold hover:bg-[#EEF2EA] min-h-[44px]"
                    >
                      <Bell className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Notify Me When Available</span>
                    </button>
                  ) : productFollowsEnabled ? (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        setFollowError('');
                        setFollowing(true);
                        try {
                          await api.followProduct({
                            productId: product.id,
                            contact: followContact.trim(),
                            channel: followChannel,
                          });
                          setFollowSent(true);
                        } catch (err) {
                          setFollowError(
                            err instanceof Error ? err.message : 'Unable to save alert request.'
                          );
                        } finally {
                          setFollowing(false);
                        }
                      }}
                      className="p-3 rounded-xl bg-[#F8F7F2] border border-[#D8E1D3] space-y-2 text-xs"
                    >
                      <div className="flex gap-2">
                        <select
                          aria-label="Notification channel"
                          value={followChannel}
                          onChange={(e) =>
                            setFollowChannel(e.target.value === 'email' ? 'email' : 'whatsapp')
                          }
                          className="px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white text-xs"
                        >
                          <option value="whatsapp">WhatsApp</option>
                          <option value="email">Email</option>
                        </select>
                        <input
                          type={followChannel === 'email' ? 'email' : 'tel'}
                          required
                          value={followContact}
                          onChange={(e) => setFollowContact(e.target.value)}
                          placeholder={
                            followChannel === 'email'
                              ? 'name@example.com'
                              : '+265 999 123 456'
                          }
                          className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white text-xs"
                        />
                      </div>
                      {followError && <p className="text-red-700">{followError}</p>}
                      <button
                        type="submit"
                        disabled={following}
                        className="w-full py-2 rounded-lg bg-[#0A6234] text-white font-semibold hover:bg-[#0B8D36] min-h-[40px]"
                      >
                        {following ? 'Saving...' : 'Notify Me When Available'}
                      </button>
                    </form>
                  ) : null}
                </div>
              )}

              {pairings.length > 0 && (
                <div className="pt-3 border-t border-[#D8E1D3] space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#4D6254]">
                    You May Also Like
                  </p>
                  <div className="space-y-1.5">
                    {pairings.map((rec) => (
                      <div
                        key={rec.productId}
                        className="flex items-center justify-between gap-2.5 p-2 rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#18291F] truncate">{rec.productName}</p>
                          <p className="text-[11px] text-[#4D6254]">
                            <span className="font-mono text-[#0A6234] font-semibold">
                              {formatMwk(rec.priceMwk)}
                            </span>{' '}
                            · {rec.unit}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            onAddToCart(rec.productId, 1);
                            setAddedPairingId(rec.productId);
                            setTimeout(() => setAddedPairingId(null), 1600);
                          }}
                          className="px-2.5 py-1.5 rounded-lg border border-[#0A6234] bg-white text-[#0A6234] font-semibold hover:bg-[#EEF2EA] shrink-0"
                        >
                          {addedPairingId === rec.productId ? 'Added' : '+ Add'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
