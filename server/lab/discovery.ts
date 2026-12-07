import type {
  BasketRecommendation,
  Product,
  ProductCategory,
  ProductKind,
  StoreDatabase,
} from '../types.ts';

const CHICHEWA_SYNONYMS: Record<string, string[]> = {
  kaloti: ['carrot', 'carrots'],
  mazira: ['egg', 'eggs', 'tray'],
  dzira: ['egg', 'eggs'],
  nkhuku: ['chicken', 'poultry', 'bird'],
  piripiri: ['turkey'],
  dhania: ['coriander', 'cilantro', 'herbs'],
  katemera: ['jam', 'tamarillo'],
  biringanya: ['eggplant', 'aubergine', 'brinjal'],
  magadi: ['eggplant', 'aubergine'],
  mtengo: ['seedling', 'tree', 'nursery'],
  mpapaya: ['papaya', 'pawpaw'],
  pawpaw: ['papaya'],
  ndimu: ['lemon', 'citrus'],
  mango: ['mango', 'mangoes'],
};

const COMPLEMENTARY_KINDS: Record<ProductKind, ProductKind[]> = {
  vegetable: ['herb', 'egg', 'poultry', 'fruit'],
  herb: ['vegetable', 'poultry', 'egg'],
  egg: ['vegetable', 'herb', 'preserve', 'fruit'],
  poultry: ['herb', 'vegetable', 'preserve'],
  fruit: ['preserve', 'vegetable', 'egg'],
  preserve: ['egg', 'fruit', 'poultry'],
  seedling: ['seedling', 'preserve', 'fruit'],
};

export function boundedLevenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  if (m === 0) return n;
  if (n === 0) return m;

  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

function expandTokens(rawQuery: string): string[] {
  const clean = rawQuery
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const expanded = new Set<string>();
  for (const tok of clean) {
    expanded.add(tok);
    const syns = CHICHEWA_SYNONYMS[tok];
    if (syns) {
      for (const s of syns) expanded.add(s);
    }
  }
  return Array.from(expanded);
}

export function scoreProductMatch(
  product: Product,
  categoryName: string,
  rawQuery: string
): number {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return 1;
  const tokens = expandTokens(q);
  if (tokens.length === 0) return 0;

  const haystackWords = [
    product.name,
    categoryName,
    product.description,
    product.growingNotes,
    ...(product.aliases || []),
  ]
    .join(' ')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const joined = haystackWords.join(' ');
  let totalScore = 0;

  for (const token of tokens) {
    let bestTokenScore = 0;
    if (product.name.toLowerCase().includes(token)) {
      bestTokenScore = Math.max(bestTokenScore, token === q ? 1.5 : 1.15);
    }
    if ((product.aliases || []).some((a) => a.toLowerCase().includes(token))) {
      bestTokenScore = Math.max(bestTokenScore, 1.05);
    }
    if (joined.includes(token)) {
      bestTokenScore = Math.max(bestTokenScore, 0.9);
    }
    if (bestTokenScore === 0 && token.length >= 4) {
      for (const word of haystackWords) {
        if (word.length < 4) continue;
        const dist = boundedLevenshtein(token, word);
        const maxAllowed = token.length >= 7 ? 2 : 1;
        if (dist <= maxAllowed) {
          bestTokenScore = Math.max(bestTokenScore, 1 / (1 + dist));
        }
      }
    }
    totalScore += bestTokenScore;
  }

  return Math.round(totalScore * 1000) / 1000;
}

export function fuzzySearchProducts(
  products: Product[],
  categories: ProductCategory[],
  query: string,
  limit = 16
): { product: Product; score: number }[] {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  return products
    .filter((p) => p.published)
    .map((p) => ({
      product: p,
      score: scoreProductMatch(p, catMap.get(p.categoryId) || '', query),
    }))
    .filter((row) => row.score > 0.25)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export function computeCooccurrenceMatrix(db: StoreDatabase): {
  pairStats: Map<string, { a: string; b: string; coCount: number; jaccard: number; lift: number | null }>;
  productOrderCounts: Map<string, number>;
  validOrderCount: number;
} {
  const validOrders = db.orders.filter((o) => o.status !== 'cancelled' && o.items.length > 0);
  const productOrderCounts = new Map<string, number>();
  const coCounts = new Map<string, number>();

  for (const order of validOrders) {
    const uniqueIds = Array.from(new Set(order.items.map((i) => i.productId))).sort();
    for (const pid of uniqueIds) {
      productOrderCounts.set(pid, (productOrderCounts.get(pid) || 0) + 1);
    }
    for (let i = 0; i < uniqueIds.length; i += 1) {
      for (let j = i + 1; j < uniqueIds.length; j += 1) {
        const key = `${uniqueIds[i]}__${uniqueIds[j]}`;
        coCounts.set(key, (coCounts.get(key) || 0) + 1);
      }
    }
  }

  const pairStats = new Map<
    string,
    { a: string; b: string; coCount: number; jaccard: number; lift: number | null }
  >();
  const N = validOrders.length;

  for (const [key, coCount] of coCounts.entries()) {
    const [a, b] = key.split('__');
    const countA = productOrderCounts.get(a) || 0;
    const countB = productOrderCounts.get(b) || 0;
    const union = countA + countB - coCount;
    const jaccard = union > 0 ? coCount / union : 0;
    const lift =
      N > 0 && countA > 0 && countB > 0
        ? Math.round(((coCount / N) / ((countA / N) * (countB / N))) * 100) / 100
        : null;
    pairStats.set(key, {
      a,
      b,
      coCount,
      jaccard: Math.round(jaccard * 1000) / 1000,
      lift,
    });
  }

  return { pairStats, productOrderCounts, validOrderCount: N };
}

export function recommendRelatedProducts(
  db: StoreDatabase,
  anchorProductIds: string[],
  limit = 3,
  thresholdGapMwk = 0
): BasketRecommendation[] {
  if (!db.intelligenceConfig.basketRecommendationsEnabled) {
    return [];
  }

  const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
  const anchorSet = new Set(anchorProductIds);
  const suppressedSet = new Set(db.intelligenceConfig.suppressedProductIds);
  const pinnedSet = new Set(db.intelligenceConfig.pinnedProductIds);
  const anchorProducts = db.products.filter((p) => anchorSet.has(p.id));
  const { pairStats, validOrderCount } = computeCooccurrenceMatrix(db);
  const alpha = Math.min(0.75, validOrderCount / 20);

  const candidates = db.products.filter(
    (p) =>
      p.published &&
      !anchorSet.has(p.id) &&
      !suppressedSet.has(p.id) &&
      p.availability !== 'out_of_stock' &&
      p.availability !== 'seasonal' &&
      (p.stockQuantity === null || p.stockQuantity > 0)
  );

  const scored: BasketRecommendation[] = candidates.map((cand) => {
    let bestJaccard = 0;
    let bestCoCount = 0;
    let bestLift: number | null = null;
    let complementMatchCount = 0;

    const candKind = cand.productKind || 'vegetable';

    for (const anchor of anchorProducts) {
      const [first, second] = [anchor.id, cand.id].sort();
      const pair = pairStats.get(`${first}__${second}`);
      if (pair && pair.jaccard > bestJaccard) {
        bestJaccard = pair.jaccard;
        bestCoCount = pair.coCount;
        bestLift = pair.lift;
      }
      const anchorKind = anchor.productKind || 'vegetable';
      const preferredComplements = COMPLEMENTARY_KINDS[anchorKind] || [];
      if (preferredComplements.includes(candKind)) {
        complementMatchCount += 1;
      } else if (anchor.categoryId !== cand.categoryId && candKind !== 'seedling') {
        complementMatchCount += 0.35;
      }
    }

    const contentNorm =
      anchorProducts.length > 0
        ? Math.min(1, complementMatchCount / anchorProducts.length)
        : cand.featured
          ? 0.7
          : 0.4;

    const coScore = bestJaccard * (bestLift ? Math.min(2, Math.max(0.5, bestLift)) : 1);
    const fitsThresholdGap = thresholdGapMwk > 0 && cand.priceMwk <= thresholdGapMwk * 1.4;
    const thresholdBonus =
      thresholdGapMwk > 0
        ? 0.45 / (1 + Math.abs(cand.priceMwk - thresholdGapMwk) / Math.max(1500, thresholdGapMwk))
        : 0;
    const pinBonus = pinnedSet.has(cand.id) ? 0.35 : 0;
    const featuredBonus = cand.featured ? 0.12 : 0;

    const finalScore =
      Math.round((alpha * coScore + (1 - alpha) * contentNorm + thresholdBonus + pinBonus + featuredBonus) * 1000) /
      1000;

    let method: BasketRecommendation['method'] = 'seasonal_staple';
    let reason = `Pairs well with fresh Triple F baskets (${catMap.get(cand.categoryId) || 'Produce'}).`;
    let confidence: BasketRecommendation['confidence'] = 'Cold-Start';

    if (bestCoCount >= 2) {
      method = 'cooccurrence_hybrid';
      confidence = bestCoCount >= 4 ? 'High' : 'Medium';
      reason = `Ordered alongside items in your basket in ${bestCoCount} farm orders.`;
    } else if (thresholdGapMwk > 0 && cand.priceMwk >= thresholdGapMwk * 0.4 && cand.priceMwk <= thresholdGapMwk * 1.4) {
      method = 'threshold_fit';
      confidence = 'Medium';
      reason = `Helps close your MWK ${thresholdGapMwk.toLocaleString()} zone threshold gap cleanly.`;
    } else if (complementMatchCount >= 1) {
      method = 'cooccurrence_hybrid';
      reason = 'Fresh complementary farm item selected by category pairing.';
    }

    return {
      productId: cand.id,
      productName: cand.name,
      priceMwk: cand.priceMwk,
      unit: cand.unit,
      imageUrl: cand.imageUrl,
      categoryName: catMap.get(cand.categoryId) || 'Farm Produce',
      score: finalScore,
      method,
      reason,
      confidence,
      fitsThresholdGap,
    };
  });

  return scored.sort((a, b) => b.score - a.score).slice(0, limit);
}

export function rankLivingCatalogueIds(db: StoreDatabase): string[] {
  const cfg = db.intelligenceConfig;
  const suppressedSet = new Set(cfg.suppressedProductIds);
  const pinnedIndex = new Map(cfg.pinnedProductIds.map((id, idx) => [id, cfg.pinnedProductIds.length - idx]));

  const unitsMap = new Map<string, number>();
  for (const order of db.orders) {
    if (order.status === 'cancelled') continue;
    for (const item of order.items) {
      unitsMap.set(item.productId, (unitsMap.get(item.productId) || 0) + item.quantity);
    }
  }
  const addMap = new Map<string, number>();
  for (const ev of db.analyticsEvents) {
    if (ev.eventType === 'add_to_cart' && ev.productId) {
      addMap.set(ev.productId, (addMap.get(ev.productId) || 0) + 1);
    }
  }

  return [...db.products]
    .filter((p) => p.published)
    .sort((a, b) => {
      const score = (p: Product): number => {
        const availWeight =
          p.availability === 'available'
            ? p.onDemand
              ? 40
              : 100
            : p.availability === 'low_stock'
              ? 85
              : 5;
        if (!cfg.smartRankingEnabled) {
          return availWeight + (p.featured ? 15 : 0);
        }
        const pinBoost = (pinnedIndex.get(p.id) || 0) * 120;
        const suppressPenalty = suppressedSet.has(p.id) ? -250 : 0;
        const demandScore = Math.log1p(unitsMap.get(p.id) || 0) * 6;
        const engagementScore = Math.log1p(addMap.get(p.id) || 0) * 3;
        return (
          availWeight +
          pinBoost +
          suppressPenalty +
          (p.featured ? 14 : 0) +
          (p.isNewArrival ? 9 : 0) +
          demandScore +
          engagementScore
        );
      };
      const diff = score(b) - score(a);
      return Math.abs(diff) > 0.001 ? diff : a.name.localeCompare(b.name);
    })
    .map((p) => p.id);
}

export function buildDiscoveryReport(db: StoreDatabase) {
  const searchCounts = new Map<string, number>();
  const zeroMap = new Map<string, { query: string; count: number; lastSeenAt: string }>();

  for (const ev of db.analyticsEvents) {
    const q = (ev.searchQuery || '').trim().toLowerCase();
    if (!q) continue;
    if (ev.eventType === 'search') {
      searchCounts.set(q, (searchCounts.get(q) || 0) + 1);
    } else if (ev.eventType === 'search_zero_results') {
      const prev = zeroMap.get(q) || { query: q, count: 0, lastSeenAt: ev.createdAt };
      prev.count += 1;
      if (ev.createdAt > prev.lastSeenAt) prev.lastSeenAt = ev.createdAt;
      zeroMap.set(q, prev);
    }
  }

  const prodNameMap = new Map(db.products.map((p) => [p.id, p.name]));
  const { pairStats, productOrderCounts, validOrderCount } = computeCooccurrenceMatrix(db);
  const topCooccurrencePairs = Array.from(pairStats.values())
    .sort((a, b) => b.coCount - a.coCount || b.jaccard - a.jaccard)
    .slice(0, 6)
    .map((pair) => ({
      productAName: prodNameMap.get(pair.a) || pair.a,
      productBName: prodNameMap.get(pair.b) || pair.b,
      coCount: pair.coCount,
      jaccard: pair.jaccard,
      lift: pair.lift,
    }));

  const marketBasketRules: {
    productAName: string;
    productBName: string;
    supportPct: number;
    confidencePct: number;
    lift: number;
  }[] = [];

  if (validOrderCount > 0) {
    for (const pair of pairStats.values()) {
      const countA = productOrderCounts.get(pair.a) || 0;
      const countB = productOrderCounts.get(pair.b) || 0;
      const supportPct = Math.round((pair.coCount / validOrderCount) * 1000) / 10;
      const confAB = countA > 0 ? Math.round((pair.coCount / countA) * 1000) / 10 : 0;
      const confBA = countB > 0 ? Math.round((pair.coCount / countB) * 1000) / 10 : 0;
      const lift = pair.lift ?? 1;

      if (confAB >= confBA) {
        marketBasketRules.push({
          productAName: prodNameMap.get(pair.a) || pair.a,
          productBName: prodNameMap.get(pair.b) || pair.b,
          supportPct,
          confidencePct: confAB,
          lift,
        });
      } else {
        marketBasketRules.push({
          productAName: prodNameMap.get(pair.b) || pair.b,
          productBName: prodNameMap.get(pair.a) || pair.a,
          supportPct,
          confidencePct: confBA,
          lift,
        });
      }
    }
    marketBasketRules.sort((a, b) => b.lift - a.lift || b.confidencePct - a.confidencePct);
  }

  return {
    topSearchQueries: Array.from(searchCounts.entries())
      .map(([query, count]) => ({ query, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    zeroResultQueries: Array.from(zeroMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    topCooccurrencePairs,
    marketBasketRules: marketBasketRules.slice(0, 8),
    smartRankingTopIds: rankLivingCatalogueIds(db).slice(0, 8),
  };
}
