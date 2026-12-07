import type { BasketRecommendation, StoreDatabase } from '../types.ts';
import { recommendRelatedProducts } from './discovery.ts';

export function recommendBasketCompletion(
  db: StoreDatabase,
  cartProductIds: string[],
  _subtotalMwk: number,
  areaId: string,
  _deliveryMethod: 'delivery' | 'pickup'
): {
  gapType: 'minimum_order' | 'free_delivery' | 'none';
  gapAmountMwk: number;
  targetAreaName: string;
  recommendations: BasketRecommendation[];
} {
  const area = db.deliveryConfig.areas.find((a) => a.id === areaId && a.active);
  // Triple F Free Delivery Policy: MWK 0 across all served Lilongwe zones with no minimum spend
  const recommendations = recommendRelatedProducts(db, cartProductIds, 2, 0);
  return {
    gapType: 'none',
    gapAmountMwk: 0,
    targetAreaName: area?.name || 'Lilongwe',
    recommendations,
  };
}

export function buildConversionReport(db: StoreDatabase) {
  const removeFromCartCount = db.analyticsEvents.filter(
    (e) => e.eventType === 'remove_from_cart'
  ).length;

  let totalTrials = 0;
  let totalSuccesses = 0;
  const campaignPosteriors = db.campaigns.map((camp) => {
    const code = camp.code.toUpperCase();
    const trials = db.analyticsEvents.filter(
      (e) => e.eventType === 'visit' && e.campaignCode?.toUpperCase() === code
    ).length;
    const successes = db.orders.filter(
      (o) => o.status !== 'cancelled' && o.campaignCode?.toUpperCase() === code
    ).length;
    totalTrials += trials;
    totalSuccesses += successes;

    // Beta(1 + successes, 1 + failures) Bayesian posterior mean once trials exist
    const failures = Math.max(0, trials - successes);
    const meanRatePct =
      trials >= 5 ? Math.round(((1 + successes) / (2 + successes + failures)) * 1000) / 10 : null;

    return {
      code: camp.code,
      name: camp.name,
      trials,
      successes,
      meanRatePct,
    };
  });

  const banditReadiness: 'ACTIVE' | 'SHIP AFTER DATA' =
    totalTrials >= 30 && totalSuccesses >= 5 ? 'ACTIVE' : 'SHIP AFTER DATA';

  return {
    removeFromCartCount,
    nearFreeThresholdCount: 0,
    nearMinOrderCount: 0,
    banditReadiness,
    campaignPosteriors,
  };
}
