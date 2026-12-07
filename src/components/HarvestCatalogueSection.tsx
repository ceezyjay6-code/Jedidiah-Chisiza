import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  Bell,
  Calendar,
  Check,
  Compass,
  MessageCircle,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { api, formatMwk, trackAnalyticsEvent } from '../lib/api';
import {
  mapProductToBucket,
  useI18n,
  type CategoryBucket,
} from '../lib/i18n';
import type {
  CartEntry,
  DeliveryWindowStatus,
  GrowthSignalsPayload,
  HarvestEdition,
  Product,
  ProductCategory,
} from '../types';
import { EditorialReveal, ScrollStage } from './MotionPrimitives';
import { ResilientImage } from './ResilientImage';

type SortOption = 'recommended' | 'featured' | 'name_asc' | 'price_asc' | 'price_desc';

interface HarvestCatalogueSectionProps {
  products: Product[];
  categories: ProductCategory[];
  activeEdition: HarvestEdition | null;
  archivedEditionsCount: number;
  deliveryWindow: DeliveryWindowStatus;
  cart: CartEntry[];
  selectedTab: CategoryBucket;
  smartRankingEnabled?: boolean;
  smartRankingOrder?: string[];
  productFollowsEnabled?: boolean;
  growthSignals?: GrowthSignalsPayload | null;
  onSelectTab: (tab: CategoryBucket) => void;
  onAddToCart: (productId: string, quantity?: number) => void;
  onUpdateCartQty: (productId: string, quantity: number) => void;
  onOpenCart: () => void;
  onInspectProduct: (product: Product) => void;
  onEnquireProduct: (product?: Product) => void;
  onOpenArchive: () => void;
}

const BUCKET_ORDER: CategoryBucket[] = [
  'all',
  'fresh_produce',
  'plants_seedlings',
  'animal_products',
  'preserves_farm',
];

const CHICHEWA_SYNONYMS: Record<string, string[]> = {
  kaloti: ['carrot', 'carrots'],
  karoti: ['carrot', 'carrots'],
  mazira: ['egg', 'eggs'],
  dzira: ['egg', 'eggs'],
  masumbi: ['egg', 'eggs'],
  nkhuku: ['chicken', 'rooster'],
  kalikiliki: ['turkey'],
  piripiri: ['turkey'],
  dhania: ['coriander', 'herb'],
  kotimila: ['coriander'],
  kotimiri: ['coriander'],
  biringanya: ['eggplant'],
  mabiringanya: ['eggplant'],
  mtengo: ['seedling', 'tree'],
  mpapaya: ['papaya', 'pawpaw'],
  ndimu: ['lemon', 'lime'],
  nyanya: ['tomato'],
  matimati: ['tomato'],
  jamu: ['jam'],
  pasili: ['parsley'],
};

function boundedEditDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 99;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i += 1) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const tmp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[n];
}

function scoreLocalProductSearch(
  p: Product,
  catName: string,
  localizedName: string,
  localizedKeywords: string[],
  rawQuery: string
): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 1;
  const nameLower = p.name.toLowerCase();
  const locLower = localizedName.toLowerCase();
  const haystack = `${nameLower} ${locLower} ${localizedKeywords.join(' ')} ${(p.aliases || []).join(' ')} ${catName} ${p.description} ${p.growingNotes}`.toLowerCase();

  // Priority ranking: exact > partial > synonym > fuzzy
  if (nameLower === q || locLower === q) return 120;
  if (nameLower.includes(q) || locLower.includes(q)) return 85;
  if (haystack.includes(q)) return 55;

  const queryTokens = q.split(/\s+/).filter((t) => t.length >= 2);
  const targetTokens = haystack.split(/[^a-z0-9äöüßéèàùç]+/).filter((t) => t.length >= 2);
  let matchedScore = 0;

  for (const qt of queryTokens) {
    const expansions = CHICHEWA_SYNONYMS[qt] || [];
    if (haystack.includes(qt)) {
      matchedScore += 40;
      continue;
    }
    if (expansions.some((term) => haystack.includes(term))) {
      matchedScore += 30;
      continue;
    }
    if (qt.length >= 4) {
      const maxDist = qt.length >= 7 ? 2 : 1;
      if (targetTokens.some((tt) => boundedEditDistance(qt, tt) <= maxDist)) {
        matchedScore += 18;
      }
    }
  }

  return matchedScore > 0 && queryTokens.length > 0 ? matchedScore : 0;
}

export function HarvestCatalogueSection({
  products,
  categories,
  activeEdition,
  archivedEditionsCount,
  deliveryWindow,
  cart,
  selectedTab,
  smartRankingEnabled = true,
  smartRankingOrder,
  productFollowsEnabled = true,
  growthSignals,
  onSelectTab,
  onAddToCart,
  onUpdateCartQty,
  onOpenCart,
  onInspectProduct,
  onEnquireProduct,
  onOpenArchive,
}: HarvestCatalogueSectionProps) {
  const { t, localizeProduct, localizeAvailability, localizeBucket } = useI18n();
  const [searchQuery, setSearchQuery] = useState('');
  const [availableOnly, setAvailableOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>(() =>
    smartRankingEnabled ? 'recommended' : 'featured'
  );
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [remoteSearchOrder, setRemoteSearchOrder] = useState<Map<string, number>>(new Map());
  const [recentlyAddedName, setRecentlyAddedName] = useState<string | null>(null);
  const [followOpenId, setFollowOpenId] = useState<string | null>(null);
  const [followContact, setFollowContact] = useState('');
  const [followChannel, setFollowChannel] = useState<'whatsapp' | 'email'>('whatsapp');
  const [followSubmitting, setFollowSubmitting] = useState(false);
  const [followedMap, setFollowedMap] = useState<Record<string, string>>({});

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const smartRankMap = useMemo(() => {
    const map = new Map<string, number>();
    (smartRankingOrder || []).forEach((id, idx) => map.set(id, idx));
    return map;
  }, [smartRankingOrder]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const entry of cart) {
      map.set(entry.productId, entry.quantity);
    }
    return map;
  }, [cart]);

  // Bucket counts across the 4 clear customer-facing groups
  const bucketCounts = useMemo(() => {
    const counts = new Map<CategoryBucket, number>();
    counts.set('all', products.length);
    for (const p of products) {
      const bucket = mapProductToBucket(p);
      counts.set(bucket, (counts.get(bucket) || 0) + 1);
    }
    return counts;
  }, [products]);

  // Debounced server fuzzy search boost + analytics
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRemoteSearchOrder(new Map());
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      api
        .searchCatalogue(q)
        .then((res) => {
          if (cancelled) return;
          const map = new Map<string, number>();
          res.matches.forEach((m) => map.set(m.productId, m.score));
          setRemoteSearchOrder(map);
        })
        .catch(() => {});
    }, 240);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim();
    const scored = products
      .map((p) => {
        const catName = categoryMap.get(p.categoryId)?.name || '';
        const loc = localizeProduct(p);
        const localScore = q
          ? scoreLocalProductSearch(p, catName, loc.name, loc.keywords, q)
          : 1;
        const remoteScore = q ? remoteSearchOrder.get(p.id) || 0 : 0;
        const searchScore = Math.max(localScore, remoteScore > 0 ? Math.min(45, remoteScore) : 0);
        return { product: p, loc, searchScore };
      })
      .filter(({ product: p, searchScore }) => {
        if (selectedTab !== 'all' && mapProductToBucket(p) !== selectedTab) {
          return false;
        }
        const avail = localizeAvailability(p);
        if (availableOnly && (avail.code === 'unavailable' || avail.code === 'request_only' || avail.code === 'hidden')) {
          return false;
        }
        return searchScore > 0;
      });

    scored.sort((aObj, bObj) => {
      if (q && aObj.searchScore !== bObj.searchScore) {
        return bObj.searchScore - aObj.searchScore;
      }
      const a = aObj.product;
      const b = bObj.product;
      if (sortBy === 'name_asc') return aObj.loc.name.localeCompare(bObj.loc.name);
      if (sortBy === 'price_asc') return a.priceMwk - b.priceMwk;
      if (sortBy === 'price_desc') return b.priceMwk - a.priceMwk;

      if (sortBy === 'recommended' && smartRankingEnabled && smartRankMap.size > 0) {
        const rA = smartRankMap.get(a.id) ?? 9999;
        const rB = smartRankMap.get(b.id) ?? 9999;
        if (rA !== rB) return rA - rB;
      }

      const rankAvail = (p: Product) => {
        const code = localizeAvailability(p).code;
        if (code === 'in_stock' || code === 'low_stock') return 0;
        if (code === 'made_to_order') return 1;
        return 2;
      };
      const diff = rankAvail(a) - rankAvail(b);
      if (diff !== 0) return diff;
      if (a.featured !== b.featured) return a.featured ? -1 : 1;
      return aObj.loc.name.localeCompare(bObj.loc.name);
    });

    return scored.map((s) => s.product);
  }, [
    products,
    selectedTab,
    availableOnly,
    searchQuery,
    sortBy,
    categoryMap,
    smartRankingEnabled,
    smartRankMap,
    localizeProduct,
    localizeAvailability,
    remoteSearchOrder,
  ]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) return;
    const timer = window.setTimeout(() => {
      trackAnalyticsEvent(filteredProducts.length > 0 ? 'search' : 'search_zero_results', {
        searchQuery: q,
      });
    }, 650);
    return () => window.clearTimeout(timer);
  }, [searchQuery, filteredProducts.length]);

  const hasActiveFilter =
    selectedTab !== 'all' || availableOnly || searchQuery.trim() !== '';

  const spotlightProducts = useMemo(() => {
    if (hasActiveFilter || (sortBy !== 'featured' && sortBy !== 'recommended')) return [];
    return filteredProducts
      .filter((p) => p.featured && localizeAvailability(p).code === 'in_stock')
      .slice(0, 3);
  }, [filteredProducts, hasActiveFilter, sortBy, localizeAvailability]);

  const spotlightIds = useMemo(
    () => new Set(spotlightProducts.map((p) => p.id)),
    [spotlightProducts]
  );

  const mainGridProducts = useMemo(
    () =>
      spotlightProducts.length > 0
        ? filteredProducts.filter((p) => !spotlightIds.has(p.id))
        : filteredProducts,
    [filteredProducts, spotlightProducts.length, spotlightIds]
  );

  const handleQuickAdd = (product: Product) => {
    const loc = localizeProduct(product);
    onAddToCart(product.id, 1);
    setRecentlyAddedName(loc.name);
    setTimeout(() => {
      setRecentlyAddedName((prev) => (prev === loc.name ? null : prev));
    }, 2400);
  };

  const handleFollowSubmit = async (product: Product) => {
    const clean = followContact.trim();
    if (clean.length < 5) return;
    setFollowSubmitting(true);
    try {
      await api.followProduct({
        productId: product.id,
        contact: clean,
        channel: followChannel,
      });
      setFollowedMap((prev) => ({
        ...prev,
        [product.id]: `Saved (${followChannel})`,
      }));
      setFollowOpenId(null);
      setFollowContact('');
    } catch {
      // Keep open
    } finally {
      setFollowSubmitting(false);
    }
  };

  const resetAllFilters = () => {
    onSelectTab('all');
    setAvailableOnly(false);
    setSearchQuery('');
    setSortBy(smartRankingEnabled ? 'recommended' : 'featured');
  };

  const applyAssistantIntent = (bucket: CategoryBucket) => {
    onSelectTab(bucket);
    setAvailableOnly(true);
    setSearchQuery('');
    setAssistantOpen(false);
  };

  const publishedDateFormatted = activeEdition?.publishedAt
    ? new Date(activeEdition.publishedAt).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      })
    : null;

  const renderCardActions = (product: Product) => {
    const qtyInCart = cartQtyMap.get(product.id) || 0;
    const avail = localizeAvailability(product);
    const isUnavailable = avail.code === 'unavailable' || avail.code === 'request_only' || avail.code === 'hidden';
    const loc = localizeProduct(product);

    if (isUnavailable) {
      const followedNote = followedMap[product.id];
      return (
        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
          {productFollowsEnabled &&
            (followedNote ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#EEF2EA] text-[#045D2B] text-[11px] font-semibold min-h-[40px]">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Saved</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() =>
                  setFollowOpenId((curr) => (curr === product.id ? null : product.id))
                }
                aria-label="Notify me when available"
                className="w-10 h-10 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-[#045D2B] hover:bg-[#EEF2EA] flex items-center justify-center shrink-0"
              >
                <Bell className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            ))}
          <button
            type="button"
            onClick={() => onEnquireProduct(product)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#045D2B] bg-white text-[#045D2B] text-xs font-semibold hover:bg-[#EEF2EA] transition-colors min-h-[40px] shrink-0"
          >
            <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('card.requestItem')}</span>
          </button>
        </div>
      );
    }

    if (qtyInCart > 0) {
      return (
        <div className="inline-flex items-center border border-[#0A8830] rounded-lg bg-white shrink-0">
          <button
            type="button"
            onClick={() => onUpdateCartQty(product.id, qtyInCart - 1)}
            aria-label={`Remove one ${loc.name}`}
            className="w-9 h-9 flex items-center justify-center text-[#045D2B] hover:bg-[#EEF2EA] rounded-l-lg"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <span className="w-6 text-center font-mono tabular-nums text-xs font-semibold text-[#18291F]">
            {qtyInCart}
          </span>
          <button
            type="button"
            onClick={() => onUpdateCartQty(product.id, qtyInCart + 1)}
            aria-label={`Add one more ${loc.name}`}
            className="w-9 h-9 flex items-center justify-center text-[#045D2B] hover:bg-[#EEF2EA] rounded-r-lg"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => handleQuickAdd(product)}
        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A8830] text-white text-xs font-semibold hover:bg-[#045D2B] active:scale-[0.98] transition-all min-h-[40px] shrink-0"
      >
        <ShoppingBag className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{t('card.add')}</span>
      </button>
    );
  };

  return (
    <section
      id="catalogue"
      className="bg-white py-5 sm:py-8 lg:py-10"
    >
      <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-6">
        {/* 1. COMPACT HARVEST CATALOGUE HEADER & 4-CATEGORY FILTERING */}
        <ScrollStage>
          <div className="rounded-2xl border border-[#D8E1D3] bg-[#F8F7F2] p-4 sm:p-5 space-y-4">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="font-semibold tracking-wider uppercase text-[#045D2B]">
                    {t('hero.shopNow')}
                  </span>
                  {publishedDateFormatted && (
                    <span className="inline-flex items-center gap-1 text-[#4D6254]">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{publishedDateFormatted}</span>
                    </span>
                  )}
                </div>

                <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#18291F] leading-tight">
                  {t('cat.all')}
                </h2>
                {growthSignals?.agronomicContext && (
                  <p className="text-xs text-[#045D2B] font-medium">
                    {growthSignals.agronomicContext.seasonName}: {growthSignals.agronomicContext.advisory}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 text-xs">
                <button
                  type="button"
                  onClick={() => setAssistantOpen((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border font-semibold min-h-[42px] transition-colors ${
                    assistantOpen
                      ? 'bg-[#045D2B] text-white border-[#045D2B]'
                      : 'bg-white text-[#045D2B] border-[#045D2B]/40 hover:bg-[#EEF2EA]'
                  }`}
                >
                  <Compass className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('search.assistantBtn')}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenArchive}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg border border-[#D8E1D3] bg-white font-medium text-[#045D2B] hover:bg-[#EEF2EA] min-h-[42px]"
                >
                  <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {archivedEditionsCount > 0 ? `History (${archivedEditionsCount})` : 'History'}
                  </span>
                </button>
                <a
                  href="#farm-box"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#045D2B] text-white font-semibold hover:bg-[#0A8830] min-h-[42px]"
                >
                  <span>{t('nav.farmBox')}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </div>

            {/* Lightweight Non-Blocking Guided Shopping Assistant */}
            {assistantOpen && (
              <div className="rounded-xl border border-[#0A8830]/35 bg-white p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-sm font-semibold text-[#045D2B]">
                      {t('assistant.title')}
                    </p>
                    <p className="text-xs text-[#4D6254]">{t('assistant.subtitle')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAssistantOpen(false)}
                    className="text-xs text-[#4D6254] hover:text-[#18291F] p-1"
                    aria-label={t('assistant.close')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => applyAssistantIntent('fresh_produce')}
                    className="text-left px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] hover:border-[#045D2B] font-medium text-[#18291F]"
                  >
                    {t('assistant.goalFresh')}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyAssistantIntent('animal_products')}
                    className="text-left px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] hover:border-[#045D2B] font-medium text-[#18291F]"
                  >
                    {t('assistant.goalFamily')}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyAssistantIntent('plants_seedlings')}
                    className="text-left px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] hover:border-[#045D2B] font-medium text-[#18291F]"
                  >
                    {t('assistant.goalGarden')}
                  </button>
                  <button
                    type="button"
                    onClick={() => applyAssistantIntent('preserves_farm')}
                    className="text-left px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] hover:border-[#045D2B] font-medium text-[#18291F]"
                  >
                    {t('assistant.goalPantry')}
                  </button>
                </div>
              </div>
            )}

            {!deliveryWindow.currentCycleOpen && (
              <div className="px-4 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                {deliveryWindow.bannerMessage}
              </div>
            )}

            {/* 2. SEARCH & 4 CLEAR CATEGORY BUCKETS */}
            <div className="pt-3 border-t border-[#D8E1D3] space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                <div className="md:col-span-6 relative">
                  <Search
                    className="w-4 h-4 text-[#4D6254] absolute left-3.5 top-1/2 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t('search.placeholder')}
                    aria-label={t('search.placeholder')}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#D8E1D3] bg-white text-sm text-[#18291F] placeholder:text-[#4D6254]/70 focus:outline-none focus:border-[#045D2B] min-h-[44px]"
                  />
                </div>

                <div className="md:col-span-6 flex flex-wrap items-center justify-between md:justify-end gap-2">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-[#D8E1D3] bg-white text-xs font-medium text-[#18291F] cursor-pointer min-h-[40px]">
                    <input
                      type="checkbox"
                      checked={availableOnly}
                      onChange={(e) => setAvailableOnly(e.target.checked)}
                      className="accent-[#045D2B]"
                    />
                    <span>{t('cat.availableOnly')}</span>
                  </label>

                  <select
                    aria-label="Sort harvest products"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as SortOption)}
                    className="px-3 py-2 rounded-xl border border-[#D8E1D3] bg-white text-xs font-medium text-[#18291F] focus:outline-none focus:border-[#045D2B] min-h-[40px]"
                  >
                    {smartRankingEnabled && (
                      <option value="recommended">Farm Priority</option>
                    )}
                    <option value="featured">Featured</option>
                    <option value="name_asc">Name (A–Z)</option>
                    <option value="price_asc">Price: Low to High</option>
                    <option value="price_desc">Price: High to Low</option>
                  </select>
                </div>
              </div>

              {/* Clean 4-Bucket Category Tabs */}
              <div className="flex flex-wrap gap-2">
                {BUCKET_ORDER.map((bucket) => {
                  const count = bucketCounts.get(bucket) || 0;
                  if (bucket !== 'all' && count === 0 && selectedTab !== bucket) return null;
                  const active = selectedTab === bucket;
                  return (
                    <button
                      key={bucket}
                      type="button"
                      onClick={() => {
                        onSelectTab(bucket);
                        trackAnalyticsEvent('catalogue_filter', { categoryId: bucket });
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors min-h-[38px] inline-flex items-center gap-1.5 ${
                        active
                          ? 'bg-[#045D2B] text-white border-[#045D2B]'
                          : 'bg-white text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
                      }`}
                    >
                      <span>{localizeBucket(bucket)}</span>
                      <span
                        className={`font-mono text-[11px] ${
                          active ? 'text-white/80' : 'text-[#4D6254]'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between text-xs text-[#4D6254]">
                <p className="font-mono tabular-nums">
                  {filteredProducts.length} / {products.length}
                </p>
                {hasActiveFilter && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex items-center gap-1 font-medium text-[#045D2B] hover:underline"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </ScrollStage>

        {/* 3. PRODUCT DISPLAY */}
        {filteredProducts.length === 0 ? (
          <div className="p-10 rounded-2xl border border-[#D8E1D3] bg-[#F8F7F2] text-center space-y-3">
            <p className="font-display text-xl font-semibold text-[#18291F]">
              {t('assistant.noStock')}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-1">
              <button
                type="button"
                onClick={resetAllFilters}
                className="px-4 py-2.5 rounded-lg bg-[#045D2B] text-white text-xs font-medium hover:bg-[#0A8830]"
              >
                {t('cat.all')}
              </button>
              <button
                type="button"
                onClick={() => onEnquireProduct()}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#045D2B] bg-white text-[#045D2B] text-xs font-semibold hover:bg-[#EEF2EA]"
              >
                <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('card.requestItem')}</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-9">
            {spotlightProducts.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {spotlightProducts.map((product, idx) => {
                  const isLead = idx === 0;
                  const loc = localizeProduct(product);
                  const avail = localizeAvailability(product);
                  return (
                    <EditorialReveal
                      key={product.id}
                      delay={idx * 0.05}
                      className={`${
                        isLead ? 'lg:col-span-6' : 'lg:col-span-3'
                      } group rounded-2xl border border-[#D8E1D3] bg-[#F8F7F2] overflow-hidden flex flex-col`}
                    >
                      <button
                        type="button"
                        onClick={() => onInspectProduct(product)}
                        className={`block w-full ${
                          isLead ? 'aspect-[4/3] lg:aspect-[16/11]' : 'aspect-[4/3]'
                        } overflow-hidden bg-[#EEF2EA] relative text-left`}
                      >
                        <ResilientImage
                          src={product.imageUrl}
                          alt={loc.name}
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                        />
                      </button>

                      <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                        <div className="space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-medium text-[#4D6254]">
                            <span>{localizeBucket(mapProductToBucket(product))}</span>
                            <span className="text-[#0A8830] font-semibold">{avail.label}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onInspectProduct(product)}
                            className="text-left block"
                          >
                            <h3
                              className={`font-display ${
                                isLead ? 'text-2xl' : 'text-lg'
                              } font-semibold text-[#18291F] group-hover:text-[#045D2B] transition-colors leading-snug`}
                            >
                              {loc.name}
                            </h3>
                          </button>
                          <p className="text-xs text-[#4D6254] leading-relaxed line-clamp-2">
                            {loc.description}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-[#D8E1D3] flex items-center justify-between gap-3">
                          <div>
                            <p className="font-mono tabular-nums text-lg font-semibold text-[#045D2B]">
                              {formatMwk(product.priceMwk)}
                            </p>
                            <p className="text-[11px] text-[#4D6254]">{loc.unit}</p>
                          </div>
                          {renderCardActions(product)}
                        </div>
                      </div>
                    </EditorialReveal>
                  );
                })}
              </div>
            )}

            {mainGridProducts.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {mainGridProducts.map((product) => {
                  const loc = localizeProduct(product);
                  const avail = localizeAvailability(product);
                  const isUnavailable = avail.code === 'unavailable' || avail.code === 'request_only';

                  return (
                    <article
                      key={product.id}
                      className={`group rounded-2xl border overflow-hidden flex flex-col justify-between transition-all duration-300 ${
                        isUnavailable
                          ? 'border-[#D8E1D3] bg-[#F8F7F2]/80 opacity-95'
                          : 'border-[#D8E1D3] bg-[#F8F7F2] hover:border-[#0A8830]/50 hover:shadow-md'
                      }`}
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => onInspectProduct(product)}
                          className="block aspect-[4/3] w-full overflow-hidden bg-[#EEF2EA] text-left relative"
                        >
                          <ResilientImage
                            src={product.imageUrl}
                            alt={loc.name}
                            className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                          />
                        </button>

                        <div className="p-5 space-y-2">
                          <div className="flex items-center justify-between gap-2 text-[11px] font-medium">
                            <span className="text-[#4D6254]">
                              {localizeBucket(mapProductToBucket(product))}
                            </span>
                            <span
                              className={
                                avail.code === 'in_stock'
                                  ? 'text-[#0A8830] font-semibold'
                                  : avail.code === 'low_stock' || avail.code === 'made_to_order'
                                    ? 'text-[#045D2B] font-semibold'
                                    : 'text-amber-800 font-semibold'
                              }
                            >
                              {avail.label}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => onInspectProduct(product)}
                            className="text-left block w-full"
                          >
                            <h3 className="font-display text-lg font-semibold text-[#18291F] group-hover:text-[#045D2B] transition-colors leading-snug">
                              {loc.name}
                            </h3>
                          </button>

                          <p className="text-xs text-[#4D6254] leading-relaxed line-clamp-2">
                            {loc.description}
                          </p>
                        </div>
                      </div>

                      <div className="px-5 py-4 border-t border-[#D8E1D3] bg-white space-y-3">
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-mono tabular-nums text-base font-semibold text-[#045D2B]">
                              {formatMwk(product.priceMwk)}
                            </p>
                            <p className="text-[11px] text-[#4D6254]">{loc.unit}</p>
                          </div>
                          {renderCardActions(product)}
                        </div>

                        {isUnavailable && followOpenId === product.id && (
                          <div className="pt-2.5 border-t border-[#D8E1D3] space-y-2 text-xs">
                            <div className="flex items-center justify-between">
                              <span className="font-semibold text-[#045D2B]">
                                Harvest Return Alert
                              </span>
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => setFollowChannel('whatsapp')}
                                  className={`px-2 py-0.5 rounded border text-[11px] ${
                                    followChannel === 'whatsapp'
                                      ? 'bg-[#045D2B] text-white border-[#045D2B]'
                                      : 'bg-white text-[#4D6254] border-[#D8E1D3]'
                                  }`}
                                >
                                  WhatsApp
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setFollowChannel('email')}
                                  className={`px-2 py-0.5 rounded border text-[11px] ${
                                    followChannel === 'email'
                                      ? 'bg-[#045D2B] text-white border-[#045D2B]'
                                      : 'bg-white text-[#4D6254] border-[#D8E1D3]'
                                  }`}
                                >
                                  Email
                                </button>
                              </div>
                            </div>
                            <div className="flex gap-1.5">
                              <input
                                type="text"
                                value={followContact}
                                onChange={(e) => setFollowContact(e.target.value)}
                                placeholder={
                                  followChannel === 'whatsapp'
                                    ? '+265 999 000 000'
                                    : 'you@example.com'
                                }
                                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs"
                              />
                              <button
                                type="button"
                                disabled={followSubmitting || followContact.trim().length < 5}
                                onClick={() => handleFollowSubmit(product)}
                                className="px-3 py-1.5 rounded-lg bg-[#045D2B] text-white font-semibold hover:bg-[#0A8830] disabled:opacity-50 shrink-0"
                              >
                                {followSubmitting ? '...' : 'Save'}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Non-blocking Basket Feedback Toast */}
      <AnimatePresence>
        {recentlyAddedName && (
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-16 md:bottom-4 right-4 z-40 max-w-xs rounded-xl bg-[#045D2B] text-white px-4 py-3 shadow-xl border border-white/15 flex items-center gap-3 text-xs"
          >
            <Sparkles className="w-4 h-4 text-[#88BE10] shrink-0" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold truncate">{recentlyAddedName}</p>
              <p className="text-white/80">{t('card.adding')}</p>
            </div>
            <button
              type="button"
              onClick={onOpenCart}
              className="px-2.5 py-1.5 rounded-md bg-white text-[#045D2B] font-semibold hover:bg-[#EEF2EA] shrink-0"
            >
              {t('nav.basket')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
