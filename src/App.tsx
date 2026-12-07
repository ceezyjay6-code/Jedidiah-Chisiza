import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ShoppingBag, ArrowRight } from 'lucide-react';
import { BotanicalIntro } from './components/BotanicalIntro';
import { CartDrawer } from './components/CartDrawer';
import { GrowerEnquiryModal } from './components/GrowerEnquiryModal';
import { Header } from './components/Header';
import { OrderLookupModal } from './components/OrderLookupModal';
import { StorefrontHome } from './components/StorefrontHome';
import type { AdminSection } from './components/admin/AdminOverviewSection';
import { api, formatMwk, trackAnalyticsEvent } from './lib/api';
import type { CartEntry, GrowthSignalsPayload, Product, StorefrontPayload } from './types';

const AdminPortal = lazy(() =>
  import('./components/AdminPortal').then((mod) => ({ default: mod.AdminPortal }))
);

const TheRoomPortal = lazy(() =>
  import('./components/room/TheRoomPortal').then((mod) => ({ default: mod.TheRoomPortal }))
);

const CART_STORAGE_KEY = 'triplef_cart_v1';

const VALID_ADMIN_SECTIONS = new Set<AdminSection>([
  'dashboard',
  'operations',
  'delivery',
  'insights',
  'owner_settings',
  'overview',
  'sales',
  'products',
  'inbox',
  'customers',
  'orders',
  'enquiries',
  'deliveries',
  'driver',
  'inventory',
  'grower',
  'marketing',
  'intelligence',
  'settings',
]);

function loadSavedCart(): CartEntry[] {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartEntry =>
        Boolean(
          item &&
            typeof item.productId === 'string' &&
            typeof item.quantity === 'number' &&
            item.quantity > 0
        )
    );
  } catch {
    return [];
  }
}

interface RouteMatch {
  view: 'storefront' | 'admin' | 'room';
  adminSection?: AdminSection;
  productId?: string;
  openCartStep?: 'cart' | 'details';
  scrollToCatalogue?: boolean;
}

function parseAppRoute(): RouteMatch {
  if (typeof window === 'undefined') return { view: 'storefront' };
  const normalizedPath = window.location.pathname.replace(/\/+$/, '') || '/';
  const hash = window.location.hash;

  if (hash === '#room' || normalizedPath === '/room' || normalizedPath.startsWith('/room/')) {
    return { view: 'room' };
  }

  if (
    hash === '#manage' ||
    hash === '#admin' ||
    normalizedPath === '/manage' ||
    normalizedPath === '/admin' ||
    normalizedPath.startsWith('/admin/')
  ) {
    const seg = normalizedPath.startsWith('/admin/')
      ? (normalizedPath.slice('/admin/'.length).split('/')[0] as AdminSection)
      : undefined;
    return {
      view: 'admin',
      adminSection: seg && VALID_ADMIN_SECTIONS.has(seg) ? seg : undefined,
    };
  }

  if (normalizedPath === '/shop') {
    return { view: 'storefront', scrollToCatalogue: true };
  }
  if (normalizedPath.startsWith('/product/')) {
    const id = decodeURIComponent(normalizedPath.slice('/product/'.length).split('/')[0] || '');
    return { view: 'storefront', productId: id || undefined };
  }
  if (normalizedPath === '/basket') {
    return { view: 'storefront', openCartStep: 'cart' };
  }
  if (normalizedPath === '/checkout') {
    return { view: 'storefront', openCartStep: 'details' };
  }

  return { view: 'storefront' };
}

export default function App() {
  const initialRoute = useMemo(() => parseAppRoute(), []);
  const [view, setView] = useState<'storefront' | 'admin' | 'room'>(initialRoute.view);
  const [adminInitialSection, setAdminInitialSection] = useState<AdminSection | undefined>(
    initialRoute.adminSection
  );
  const [requestedProductId, setRequestedProductId] = useState<string | null>(
    initialRoute.productId ?? null
  );
  const [storefront, setStorefront] = useState<StorefrontPayload | null>(null);
  const [growthSignals, setGrowthSignals] = useState<GrowthSignalsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [cart, setCart] = useState<CartEntry[]>(loadSavedCart);
  const [cartOpen, setCartOpen] = useState<boolean>(Boolean(initialRoute.openCartStep));
  const [cartInitialStep, setCartInitialStep] = useState<'cart' | 'details'>(
    initialRoute.openCartStep || 'cart'
  );
  const [lookupOpen, setLookupOpen] = useState(false);
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [enquiryProduct, setEnquiryProduct] = useState<Product | null>(null);
  const visitTrackedRef = useRef(false);

  const fetchStorefront = useCallback(async () => {
    try {
      setError('');
      const payload = await api.getStorefront();
      setStorefront(payload);
      api
        .getGrowthSignals()
        .then((signals) => setGrowthSignals(signals))
        .catch(() => {});
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to connect to Triple F Farm Shop.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStorefront();
  }, [fetchStorefront]);

  useEffect(() => {
    if (view === 'storefront' && !visitTrackedRef.current) {
      visitTrackedRef.current = true;
      trackAnalyticsEvent('visit');
    }
  }, [view]);

  useEffect(() => {
    if (storefront && initialRoute.scrollToCatalogue) {
      window.setTimeout(() => {
        document.getElementById('catalogue')?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
    }
  }, [storefront, initialRoute.scrollToCatalogue]);

  useEffect(() => {
    const syncRoute = () => {
      const matched = parseAppRoute();
      setView(matched.view);
      if (matched.adminSection) setAdminInitialSection(matched.adminSection);
      if (matched.productId) setRequestedProductId(matched.productId);
      if (matched.openCartStep) {
        setCartInitialStep(matched.openCartStep);
        setCartOpen(true);
      }
      if (matched.scrollToCatalogue) {
        document.getElementById('catalogue')?.scrollIntoView({ behavior: 'smooth' });
      }
    };
    window.addEventListener('hashchange', syncRoute);
    window.addEventListener('popstate', syncRoute);
    return () => {
      window.removeEventListener('hashchange', syncRoute);
      window.removeEventListener('popstate', syncRoute);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage errors
    }
  }, [cart]);

  const cartCount = useMemo(
    () => cart.reduce((sum, entry) => sum + entry.quantity, 0),
    [cart]
  );

  const cartSubtotalMwk = useMemo(() => {
    if (!storefront) return 0;
    const priceMap = new Map(storefront.products.map((p) => [p.id, p.priceMwk]));
    return cart.reduce((sum, entry) => sum + (priceMap.get(entry.productId) || 0) * entry.quantity, 0);
  }, [cart, storefront]);

  const openAdminPortal = () => {
    setView('admin');
    if (window.location.hash !== '#admin' && window.location.hash !== '#manage') {
      window.history.replaceState(null, '', '#admin');
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const backToStorefront = useCallback(() => {
    setView('storefront');
    if (
      window.location.hash === '#manage' ||
      window.location.hash === '#admin' ||
      window.location.hash === '#room'
    ) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    } else {
      const p = window.location.pathname.replace(/\/+$/, '');
      if (
        p === '/admin' ||
        p.startsWith('/admin/') ||
        p === '/manage' ||
        p === '/room' ||
        p.startsWith('/room/')
      ) {
        window.history.replaceState(null, '', '/');
      }
    }
    fetchStorefront();
  }, [fetchStorefront]);

  const handleReplayIntroFromRoom = useCallback(() => {
    backToStorefront();
    window.setTimeout(() => {
      window.dispatchEvent(new CustomEvent('triplef:replay-intro'));
    }, 90);
  }, [backToStorefront]);

  const handleOpenEnquiry = (product?: Product) => {
    setEnquiryProduct(product ?? null);
    setEnquiryOpen(true);
  };

  const handleAddToCart = (productId: string, quantity = 1) => {
    const product = storefront?.products.find((p) => p.id === productId);
    trackAnalyticsEvent('add_to_cart', {
      productId,
      categoryId: product?.categoryId,
    });
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === productId);
      if (existing) {
        return prev.map((i) =>
          i.productId === productId ? { ...i, quantity: i.quantity + quantity } : i
        );
      }
      return [...prev, { productId, quantity }];
    });
  };

  const handleReorderItems = (items: { productId: string; quantity: number }[]) => {
    if (!storefront) return;
    const validIds = new Set(
      storefront.products
        .filter((p) => p.availability !== 'out_of_stock')
        .map((p) => p.id)
    );
    const reorderable = items.filter((item) => validIds.has(item.productId) && item.quantity > 0);
    if (reorderable.length === 0) {
      setLookupOpen(false);
      return;
    }

    setCart((prev) => {
      const next = [...prev];
      for (const item of reorderable) {
        const idx = next.findIndex((c) => c.productId === item.productId);
        if (idx >= 0) {
          next[idx] = { ...next[idx], quantity: next[idx].quantity + item.quantity };
        } else {
          next.push({ productId: item.productId, quantity: item.quantity });
        }
      }
      return next;
    });
    trackAnalyticsEvent('reorder', { productId: reorderable[0].productId });
    setLookupOpen(false);
    setCartInitialStep('cart');
    setCartOpen(true);
  };

  const handleUpdateCartQty = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      const product = storefront?.products.find((p) => p.id === productId);
      trackAnalyticsEvent('remove_from_cart', {
        productId,
        categoryId: product?.categoryId,
      });
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    setCart((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, quantity } : i))
    );
  };

  const handleRemoveCartItem = (productId: string) => {
    const product = storefront?.products.find((p) => p.id === productId);
    trackAnalyticsEvent('remove_from_cart', {
      productId,
      categoryId: product?.categoryId,
    });
    setCart((prev) => prev.filter((i) => i.productId !== productId));
  };

  if (view === 'room') {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0D2418] flex items-center justify-center p-6 text-sm text-[#C9A45C]">
            Entering THE ROOM…
          </div>
        }
      >
        <TheRoomPortal
          onBackToStore={backToStorefront}
          onReplayIntro={handleReplayIntroFromRoom}
          onStorefrontChanged={fetchStorefront}
        />
      </Suspense>
    );
  }

  if (view === 'admin') {
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#F8F7F2] flex items-center justify-center p-6 text-sm text-[#4D6254]">
            Loading Triple F Management Command Centre...
          </div>
        }
      >
        <AdminPortal
          initialSection={adminInitialSection}
          onBackToStore={backToStorefront}
          onStorefrontChanged={fetchStorefront}
        />
      </Suspense>
    );
  }

  const showFloatingMobileBar =
    Boolean(storefront) && cartCount > 0 && !cartOpen && !lookupOpen && !enquiryOpen;

  return (
    <div
      className={`min-h-screen bg-[#F8F7F2] text-[#18291F] ${
        showFloatingMobileBar ? 'pb-16 md:pb-0' : ''
      }`}
    >
      <BotanicalIntro />
      <Header
        cartCount={cartCount}
        onOpenCart={() => {
          setCartInitialStep('cart');
          setCartOpen(true);
        }}
        onOpenOrderLookup={() => setLookupOpen(true)}
      />

      {loading && !storefront ? (
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-24 text-center space-y-2">
          <p className="font-display text-xl text-[#045D2B]">
            Loading Triple F Permaculture...
          </p>
          <p className="text-xs text-[#4D6254]">Preparing today’s farm produce.</p>
        </div>
      ) : error && !storefront ? (
        <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
          <p className="font-display text-xl text-[#18291F]">
            Could not load farm shop data
          </p>
          <p className="text-sm text-red-700">{error}</p>
          <button
            type="button"
            onClick={fetchStorefront}
            className="px-5 py-2.5 rounded-lg bg-[#0A8830] text-white text-sm font-medium hover:bg-[#045D2B] min-h-[44px]"
          >
            Try Again
          </button>
        </div>
      ) : storefront ? (
        <>
          <StorefrontHome
            data={storefront}
            cart={cart}
            growthSignals={growthSignals}
            requestedProductId={requestedProductId}
            onConsumeRequestedProduct={() => setRequestedProductId(null)}
            onAddToCart={handleAddToCart}
            onUpdateCartQty={handleUpdateCartQty}
            onOpenCart={() => {
              setCartInitialStep('cart');
              setCartOpen(true);
            }}
            onOpenOrderLookup={() => setLookupOpen(true)}
            onOpenEnquiry={handleOpenEnquiry}
            onOpenAdmin={openAdminPortal}
          />

          <CartDrawer
            open={cartOpen}
            initialStep={cartInitialStep}
            onClose={() => {
              setCartOpen(false);
              setCartInitialStep('cart');
            }}
            cart={cart}
            products={storefront.products}
            deliveryConfig={storefront.deliveryConfig}
            deliveryWindow={storefront.deliveryWindow}
            basketRecommendationsEnabled={
              storefront.intelligenceConfig?.basketRecommendationsEnabled !== false
            }
            readOnlyMode={Boolean(storefront.featureFlags?.readOnlyMode)}
            maintenance={storefront.maintenance ?? null}
            growthSignals={growthSignals}
            onAddToCart={handleAddToCart}
            onUpdateQty={handleUpdateCartQty}
            onRemoveItem={handleRemoveCartItem}
            onClearCart={() => setCart([])}
            onOrderSuccess={fetchStorefront}
          />

          <OrderLookupModal
            open={lookupOpen}
            onClose={() => setLookupOpen(false)}
            onReorderItems={handleReorderItems}
          />

          <GrowerEnquiryModal
            open={enquiryOpen}
            onClose={() => {
              setEnquiryOpen(false);
              setEnquiryProduct(null);
            }}
            introText={storefront.siteContent.growerSectionIntro}
            initialProduct={enquiryProduct}
            whatsappNumber={storefront.deliveryConfig.whatsappNumber}
          />

          {/* Compact Floating Mobile Basket Bar (< 15% combined viewport height budget) */}
          {showFloatingMobileBar && (
            <div className="md:hidden fixed bottom-2.5 left-3 right-3 z-40">
              <button
                type="button"
                onClick={() => {
                  setCartInitialStep('cart');
                  setCartOpen(true);
                }}
                className="w-full h-11 px-4 rounded-xl bg-[#18291F] border border-[#88BE10]/55 text-white shadow-[0_8px_24px_rgba(24,41,31,0.32)] flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
              >
                <span className="inline-flex items-center gap-2 text-xs font-semibold">
                  <ShoppingBag className="w-4 h-4 text-[#88BE10]" aria-hidden="true" />
                  <span className="font-mono tabular-nums">{cartCount}</span>
                  <span>{cartCount === 1 ? 'item' : 'items'}</span>
                  <span className="text-white/50">·</span>
                  <span className="font-mono tabular-nums">{formatMwk(cartSubtotalMwk)}</span>
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#88BE10]">
                  <span>View Basket</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </span>
              </button>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
