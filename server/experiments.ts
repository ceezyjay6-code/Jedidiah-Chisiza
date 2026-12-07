import crypto from 'node:crypto';
import { raiseOperatorAlert } from './ops.ts';
import { normalizePhone, nowIso, phonesMatch } from './store.ts';
import type {
  ExperimentDefinition,
  ExperimentEvent,
  GrowthModuleConfig,
  Order,
  Product,
  ReplenishmentPreference,
  StoreDatabase,
} from './types.ts';

export function getGrowthModule(db: StoreDatabase, moduleId: string): GrowthModuleConfig | undefined {
  return (db.growthModules || []).find((m) => m.moduleId === moduleId);
}

export function isGrowthModuleActive(db: StoreDatabase, moduleId: string): boolean {
  if (db.featureFlags?.growthEngine === false) return false;
  const mod = getGrowthModule(db, moduleId);
  if (!mod) return false;
  return mod.enabled && !mod.killSwitchTripped;
}

export function isWithinDateWindow(startDate?: string, endDate?: string, nowMs = Date.now()): boolean {
  if (startDate) {
    const startMs = Date.parse(startDate.length === 10 ? `${startDate}T00:00:00Z` : startDate);
    if (Number.isFinite(startMs) && nowMs < startMs) return false;
  }
  if (endDate) {
    const endMs = Date.parse(endDate.length === 10 ? `${endDate}T23:59:59Z` : endDate);
    if (Number.isFinite(endMs) && nowMs > endMs) return false;
  }
  return true;
}

export function assignExperimentVariant(
  db: StoreDatabase,
  experimentId: string,
  subjectKey: string
): {
  eligible: boolean;
  experiment: ExperimentDefinition | null;
  variantId: string;
  isHoldout: boolean;
  reason?: string;
} {
  if (db.featureFlags?.experiments === false || db.featureFlags?.growthEngine === false) {
    return { eligible: false, experiment: null, variantId: 'disabled', isHoldout: true, reason: 'Platform feature flag paused' };
  }

  const exp = (db.experiments || []).find((e) => e.id === experimentId) || null;
  if (!exp) {
    return { eligible: false, experiment: null, variantId: 'missing', isHoldout: true, reason: 'Experiment not found' };
  }
  if (exp.status !== 'active') {
    return { eligible: false, experiment: exp, variantId: 'inactive', isHoldout: true, reason: `Status is ${exp.status}` };
  }
  if (!isGrowthModuleActive(db, exp.moduleId)) {
    return { eligible: false, experiment: exp, variantId: 'module_paused', isHoldout: true, reason: `Growth module ${exp.moduleId} paused or kill-switched` };
  }
  if (!isWithinDateWindow(exp.startDate, exp.endDate)) {
    return { eligible: false, experiment: exp, variantId: 'outside_window', isHoldout: true, reason: 'Outside server schedule window' };
  }

  const digest = crypto
    .createHash('sha256')
    .update(`${exp.id}:${subjectKey || 'anonymous'}`)
    .digest();
  const bucket = (digest.readUInt32BE(0) % 10000) / 100; // 0.00 .. 99.99

  const holdout = Math.min(50, Math.max(0, exp.holdoutPct || 0));
  if (bucket < holdout) {
    return { eligible: true, experiment: exp, variantId: 'control_holdout', isHoldout: true };
  }

  const activeRange = Math.max(1, 100 - holdout);
  const rel = ((bucket - holdout) / activeRange) * 100;
  const totalWeight = exp.variants.reduce((s, v) => s + Math.max(0, v.weightPct), 0) || 100;
  let cursor = 0;
  for (const v of exp.variants) {
    cursor += (Math.max(0, v.weightPct) / totalWeight) * 100;
    if (rel <= cursor) {
      return {
        eligible: true,
        experiment: exp,
        variantId: v.id,
        isHoldout: v.id === 'control' || v.id === 'control_holdout',
      };
    }
  }
  const fallback = exp.variants[0]?.id || 'variant_a';
  return { eligible: true, experiment: exp, variantId: fallback, isHoldout: false };
}

export function computeExperimentSummary(db: StoreDatabase, experimentId: string) {
  const exp = (db.experiments || []).find((e) => e.id === experimentId);
  const events = (db.experimentEvents || []).filter((ev) => ev.experimentId === experimentId);

  const variantIds = new Set<string>(['control_holdout', ...(exp?.variants.map((v) => v.id) || [])]);
  for (const ev of events) variantIds.add(ev.variantId);

  const byVariant = Array.from(variantIds).map((variantId) => {
    const vEvents = events.filter((e) => e.variantId === variantId);
    const exposedSessions = new Set(
      vEvents.filter((e) => e.eventType === 'eligible_exposure').map((e) => e.sessionId)
    );
    const convertedSessions = new Set(
      vEvents
        .filter((e) => e.eventType === 'conversion' || e.eventType === 'order_completed')
        .map((e) => e.sessionId)
    );
    const ordersCount = vEvents.filter((e) => e.eventType === 'order_completed').length;
    const revenueMwk = vEvents
      .filter((e) => e.eventType === 'order_completed')
      .reduce((s, e) => s + (e.valueMwk || 0), 0);
    const cancellations = vEvents.filter((e) => e.eventType === 'cancellation').length;
    const complaints = vEvents.filter((e) => e.eventType === 'complaint').length;
    const exposures = exposedSessions.size;
    const conversions = convertedSessions.size;
    const conversionRatePct = exposures > 0 ? Math.round((conversions / exposures) * 1000) / 10 : null;
    const cancellationRatePct =
      ordersCount > 0 ? Math.round((cancellations / ordersCount) * 1000) / 10 : 0;

    return {
      variantId,
      exposures,
      conversions,
      ordersCount,
      revenueMwk,
      conversionRatePct,
      cancellations,
      complaints,
      cancellationRatePct,
    };
  });

  const holdoutRow = byVariant.find((r) => r.variantId === 'control_holdout' || r.variantId === 'control');
  const minSample = exp?.minSamplePerVariant ?? 30;
  const activeVariants = byVariant.filter((v) => v.exposures > 0);
  const hasSufficientSample =
    activeVariants.length >= 2 && activeVariants.every((v) => v.exposures >= minSample);

  const treatmentRow = byVariant.find((r) => r.variantId !== 'control_holdout' && r.variantId !== 'control' && r.exposures > 0);
  const incrementalLiftPct =
    hasSufficientSample &&
    holdoutRow &&
    treatmentRow &&
    holdoutRow.conversionRatePct !== null &&
    treatmentRow.conversionRatePct !== null &&
    holdoutRow.conversionRatePct > 0
      ? Math.round(((treatmentRow.conversionRatePct - holdoutRow.conversionRatePct) / holdoutRow.conversionRatePct) * 1000) / 10
      : null;

  return {
    experimentId,
    status: exp?.status || 'draft',
    minSamplePerVariant: minSample,
    hasSufficientSample,
    incrementalLiftPct,
    sampleGateMessage: hasSufficientSample
      ? 'Minimum sample size reached across variants.'
      : `Not enough data yet (need >= ${minSample} unique exposures per variant for reliable lift reading).`,
    variants: byVariant,
  };
}

export function evaluateExperimentGuardrails(db: StoreDatabase, experimentId: string): {
  tripped: boolean;
  reason: string | null;
} {
  const exp = (db.experiments || []).find((e) => e.id === experimentId);
  if (!exp || exp.status !== 'active') return { tripped: false, reason: null };

  const events = (db.experimentEvents || []).filter((e) => e.experimentId === experimentId);
  const complaints = events.filter((e) => e.eventType === 'complaint').length;
  const orders = events.filter((e) => e.eventType === 'order_completed').length;
  const cancellations = events.filter((e) => e.eventType === 'cancellation').length;
  const cancelRatePct = orders >= 5 ? (cancellations / orders) * 100 : 0;

  let breachReason: string | null = null;
  if (complaints > exp.guardrails.maxComplaintCount) {
    breachReason = `Complaint threshold exceeded (${complaints} > ${exp.guardrails.maxComplaintCount})`;
  } else if (orders >= 5 && cancelRatePct > exp.guardrails.maxCancellationRatePct) {
    breachReason = `Cancellation rate ${cancelRatePct.toFixed(1)}% exceeded cap (${exp.guardrails.maxCancellationRatePct}%)`;
  }

  if (breachReason) {
    exp.status = 'stopped_guardrail';
    exp.guardrailBreachNote = breachReason;
    exp.updatedAt = nowIso();
    raiseOperatorAlert(db, {
      dedupeKey: `exp-guardrail-${exp.id}`,
      severity: 'critical',
      service: 'experiments-engine',
      title: `Experiment Auto-Stopped by Guardrail: ${exp.name}`,
      diagnosis: breachReason,
      recommendedAction: 'Inspect experiment variant outcomes and adjust guardrails or hypothesis in THE ROOM.',
    });
    return { tripped: true, reason: breachReason };
  }

  return { tripped: false, reason: null };
}

export function recordExperimentEvent(
  db: StoreDatabase,
  input: {
    moduleId: string;
    experimentId: string;
    variantId: string;
    subjectKey: string;
    sessionId: string;
    eventType: ExperimentEvent['eventType'];
    orderId?: string;
    valueMwk?: number;
    metadataMinimised?: Record<string, string | number | boolean>;
  }
): { recorded: boolean; reason?: string; event?: ExperimentEvent } {
  const list = (db.experimentEvents ??= []);
  const exp = (db.experiments || []).find((e) => e.id === input.experimentId);
  const cap = exp?.frequencyCapPerSession ?? 2;

  if (input.eventType === 'eligible_exposure') {
    const sameSessionExposures = list.filter(
      (e) =>
        e.experimentId === input.experimentId &&
        e.sessionId === input.sessionId &&
        e.eventType === 'eligible_exposure'
    ).length;
    if (sameSessionExposures >= Math.max(1, cap)) {
      return { recorded: false, reason: 'Session frequency cap reached' };
    }
  }

  const event: ExperimentEvent = {
    eventId: `expev-${crypto.randomUUID()}`,
    timestamp: nowIso(),
    moduleId: input.moduleId,
    experimentId: input.experimentId,
    variantId: input.variantId,
    subjectKey: input.subjectKey.slice(0, 64),
    sessionId: input.sessionId.slice(0, 80),
    orderId: input.orderId,
    eventType: input.eventType,
    valueMwk: Math.max(0, Math.round(input.valueMwk || 0)),
    metadataMinimised: input.metadataMinimised,
  };

  list.unshift(event);
  if (list.length > 8000) {
    db.experimentEvents = list.slice(0, 8000);
  }
  evaluateExperimentGuardrails(db, input.experimentId);
  return { recorded: true, event };
}

export function getLilongweAgronomicSeasonContext(now = new Date()): {
  seasonCode: 'rainy_planting' | 'cool_harvest' | 'dry_irrigated';
  seasonLabel: string;
  headline: string;
  advisory: string;
} {
  const month = now.getUTCMonth() + 1; // 1..12
  if (month >= 11 || month <= 3) {
    return {
      seasonCode: 'rainy_planting',
      seasonLabel: 'Malawi Main Rainy & Planting Season',
      headline: 'Ideal Lilongwe rains for fruit-tree transplanting & rainy-season greens',
      advisory:
        'Top Airwing permaculture window for establishing grafted fruit seedlings, pawpaw, banana suckers, and fresh leafy greens.',
    };
  }
  if (month >= 4 && month <= 7) {
    return {
      seasonCode: 'cool_harvest',
      seasonLabel: 'Cool Dry Harvest Peak',
      headline: 'Crisp Lilongwe cool-season brassicas, carrots, herbs & free-range eggs',
      advisory:
        'Peak harvest sweetness for carrots, kohlrabi, kale, coriander, and cool-morning root vegetables picked Tuesday for Wednesday delivery.',
    };
  }
  return {
    seasonCode: 'dry_irrigated',
    seasonLabel: 'Warm Irrigated Harvest & Pre-Rain Nursery Prep',
    headline: 'Spring-fed Airwing irrigation keeps greens & orchard preserves steady',
    advisory:
      'Irrigated kitchen herbs, orchard preserves, honey-rich jams, and early nursery tree reservations ahead of November rains.',
  };
}

export function getStorefrontGrowthSignals(
  db: StoreDatabase,
  options: { areaId?: string; sessionId?: string }
) {
  const lookbackDays = Number(getGrowthModule(db, 'ACQ-01')?.config.lookbackDays ?? 30);
  const minZoneOrders = Number(getGrowthModule(db, 'ACQ-01')?.config.minZoneOrders ?? 5);
  const minPrefillOrders = Number(getGrowthModule(db, 'CAT-02')?.config.minOrdersHistory ?? 3);
  const lowStockThreshold = Number(getGrowthModule(db, 'URG-02')?.config.lowStockThreshold ?? 5);

  const cutoffMs = Date.now() - lookbackDays * 86_400_000;
  const validRecentOrders = db.orders.filter(
    (o) => o.status !== 'cancelled' && (Date.parse(o.createdAt) || 0) >= cutoffMs
  );

  // ACQ-01 Local Popularity (requires >= minZoneOrders non-cancelled orders in requested zone)
  const areaOrders = options.areaId
    ? validRecentOrders.filter((o) => o.deliveryAreaId === options.areaId)
    : [];
  const isLocalVerified = Boolean(options.areaId && areaOrders.length >= minZoneOrders);
  const sourceOrders = isLocalVerified ? areaOrders : validRecentOrders;

  const productQtyCounts = new Map<string, number>();
  const productOrderHistories = new Map<string, number[]>();
  for (const order of db.orders.filter((o) => o.status !== 'cancelled')) {
    for (const item of order.items) {
      const list = productOrderHistories.get(item.productId) || [];
      list.push(item.quantity);
      productOrderHistories.set(item.productId, list);
    }
  }
  for (const order of sourceOrders) {
    for (const item of order.items) {
      productQtyCounts.set(item.productId, (productQtyCounts.get(item.productId) || 0) + item.quantity);
    }
  }

  const popularProductIds = isGrowthModuleActive(db, 'ACQ-01') && sourceOrders.length >= 3
    ? Array.from(productQtyCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([id]) => id)
    : [];

  // CAT-02 Median Historical Quantity Prefills (only when >= 3 orders)
  const prefillQuantities: Record<string, number> = {};
  if (isGrowthModuleActive(db, 'CAT-02')) {
    for (const [pid, qtys] of productOrderHistories.entries()) {
      if (qtys.length >= minPrefillOrders) {
        const sorted = [...qtys].sort((a, b) => a - b);
        const mid = sorted[Math.floor(sorted.length / 2)];
        if (mid >= 1 && mid <= 10) {
          prefillQuantities[pid] = mid;
        }
      }
    }
  }

  // URG-03 In-stock substitutions keyed by out-of-stock / seasonal product ID
  const substitutionsByProductId: Record<string, { productId: string; name: string; priceMwk: number; unit: string }[]> = {};
  if (isGrowthModuleActive(db, 'URG-03')) {
    const inStockProducts = db.products.filter(
      (p) =>
        p.published &&
        p.availability !== 'out_of_stock' &&
        p.availability !== 'seasonal' &&
        (p.stockQuantity === null || p.stockQuantity > 0)
    );
    for (const prod of db.products) {
      if (prod.availability === 'out_of_stock' || prod.availability === 'seasonal' || prod.stockQuantity === 0) {
        const alts = inStockProducts
          .filter((cand) => cand.id !== prod.id)
          .sort((a, b) => {
            const aSameCat = a.categoryId === prod.categoryId ? 2 : a.productKind === prod.productKind ? 1 : 0;
            const bSameCat = b.categoryId === prod.categoryId ? 2 : b.productKind === prod.productKind ? 1 : 0;
            return bSameCat - aSameCat || Number(b.featured) - Number(a.featured);
          })
          .slice(0, 3)
          .map((cand) => ({
            productId: cand.id,
            name: cand.name,
            priceMwk: cand.priceMwk,
            unit: cand.unit,
          }));
        if (alts.length > 0) {
          substitutionsByProductId[prod.id] = alts;
        }
      }
    }
  }

  // ACQ-02 Agronomic Context
  const agronomicContext = isGrowthModuleActive(db, 'ACQ-02')
    ? getLilongweAgronomicSeasonContext()
    : null;

  // URG-02 Real stock scarcity list (strictly verified stock > 0 && <= threshold)
  const limitedStockProductIds = isGrowthModuleActive(db, 'URG-02')
    ? db.products
        .filter(
          (p) =>
            p.published &&
            p.availability !== 'out_of_stock' &&
            p.stockQuantity !== null &&
            p.stockQuantity > 0 &&
            p.stockQuantity <= lowStockThreshold
        )
        .map((p) => p.id)
    : [];

  // Active experiment assignments if enabled
  const activeExperiments =
    db.featureFlags?.experiments !== false && db.featureFlags?.growthEngine !== false
      ? (db.experiments || [])
          .filter((e) => e.status === 'active' && isWithinDateWindow(e.startDate, e.endDate))
          .map((e) => {
            const assignment = assignExperimentVariant(db, e.id, options.sessionId || 'anon-session');
            return {
              experimentId: e.id,
              moduleId: e.moduleId,
              variantId: assignment.variantId,
              isHoldout: assignment.isHoldout,
              eligible: assignment.eligible,
            };
          })
      : [];

  return {
    growthEngineEnabled: db.featureFlags?.growthEngine !== false,
    popularity: {
      enabled: isGrowthModuleActive(db, 'ACQ-01'),
      isLocalVerified,
      areaOrderCount: areaOrders.length,
      minZoneOrdersRequired: minZoneOrders,
      label: isLocalVerified
        ? 'Popular in your Lilongwe area'
        : popularProductIds.length > 0
          ? 'Farm Harvest Favourites (Lilongwe-wide)'
          : 'Not enough data yet',
      productIds: popularProductIds,
    },
    agronomicContext,
    prefillQuantities,
    substitutionsByProductId,
    limitedStockProductIds,
    referralProgram: {
      enabled: isGrowthModuleActive(db, 'ACQ-03'),
      referrerRewardMwk: Number(getGrowthModule(db, 'ACQ-03')?.config.referrerRewardMwk ?? 2000),
      refereeRewardMwk: Number(getGrowthModule(db, 'ACQ-03')?.config.refereeRewardMwk ?? 1500),
    },
    loyaltySummary: {
      enabled: Boolean(db.loyaltyRules?.enabled && isGrowthModuleActive(db, 'RET-02')),
      pointsPer1000Mwk: db.loyaltyRules?.pointsPer1000Mwk ?? 1,
      pointValueMwk: db.loyaltyRules?.pointValueMwk ?? 50,
      expiryDays: db.loyaltyRules?.expiryDays ?? 180,
      milestoneOrders: Number(getGrowthModule(db, 'CHK-03')?.config.milestoneOrders ?? 5),
      milestoneLabel: String(getGrowthModule(db, 'CHK-03')?.config.milestoneLabel || 'Complimentary Herb Bundle'),
    },
    replenishmentAvailable: isGrowthModuleActive(db, 'RET-06'),
    activeExperiments,
  };
}

export function createOrGetReferralCode(
  db: StoreDatabase,
  input: { name: string; phone: string }
) {
  const phoneKey = normalizePhone(input.phone);
  if (phoneKey.length < 7) {
    throw new Error('Please enter a valid Malawi or international phone number.');
  }
  const refs = (db.referralRecords ??= []);
  const existing = refs.find((r) => r.referrerPhoneKey === phoneKey && r.active);
  if (existing) return existing;

  const modCfg = getGrowthModule(db, 'ACQ-03')?.config || {};
  const slug = input.name
    .replace(/[^a-zA-Z]/g, '')
    .toUpperCase()
    .slice(0, 4)
    .padEnd(3, 'F');
  const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
  const rec = {
    code: `TF-${slug}-${suffix}`,
    referrerName: input.name.trim().slice(0, 80) || 'Triple F Friend',
    referrerPhoneKey: phoneKey,
    referrerRewardMwk: Number(modCfg.referrerRewardMwk ?? 2000),
    refereeRewardMwk: Number(modCfg.refereeRewardMwk ?? 1500),
    usesCount: 0,
    maxUses: Number(modCfg.maxUsesPerCode ?? 20),
    active: true,
    createdAt: nowIso(),
  };
  refs.unshift(rec);
  return rec;
}

export function validateReferralCode(
  db: StoreDatabase,
  codeRaw: string,
  customerPhoneRaw: string
): { valid: boolean; reason?: string; discountMwk: number; code?: string; referrerName?: string } {
  if (!isGrowthModuleActive(db, 'ACQ-03')) {
    return { valid: false, reason: 'Referral program is currently paused.', discountMwk: 0 };
  }
  const code = codeRaw.trim().toUpperCase();
  if (!code) return { valid: false, reason: 'Enter a referral code.', discountMwk: 0 };

  const record = (db.referralRecords || []).find((r) => r.code.toUpperCase() === code && r.active);
  if (!record) {
    return { valid: false, reason: 'Referral code not found or inactive.', discountMwk: 0 };
  }
  if (record.usesCount >= record.maxUses) {
    return { valid: false, reason: 'Referral code usage limit reached.', discountMwk: 0 };
  }
  const customerKey = normalizePhone(customerPhoneRaw);
  if (customerKey && customerKey === record.referrerPhoneKey) {
    return { valid: false, reason: 'Self-referral is not eligible for reward.', discountMwk: 0 };
  }
  return {
    valid: true,
    discountMwk: record.refereeRewardMwk,
    code: record.code,
    referrerName: record.referrerName,
  };
}

export function awardOrderLoyaltyPoints(db: StoreDatabase, order: Order): number {
  if (!db.loyaltyRules?.enabled || !isGrowthModuleActive(db, 'RET-02')) return 0;
  if (order.status === 'cancelled') return 0;
  const entries = (db.loyaltyEntries ??= []);
  const already = entries.some((e) => e.orderId === order.id && e.kind === 'earned');
  if (already) return 0;

  const phoneKey = normalizePhone(order.customerPhone);
  if (phoneKey.length < 7) return 0;
  const points = Math.floor(order.totalMwk / 1000) * Math.max(1, db.loyaltyRules.pointsPer1000Mwk);
  if (points <= 0) return 0;

  const timestamp = nowIso();
  const expiresAt = new Date(Date.now() + db.loyaltyRules.expiryDays * 86_400_000).toISOString();
  entries.unshift({
    id: `loy-${crypto.randomUUID()}`,
    phoneKey,
    orderId: order.id,
    points,
    kind: 'earned',
    note: `Earned on order ${order.reference} (MWK ${order.totalMwk.toLocaleString()})`,
    expiresAt,
    createdAt: timestamp,
  });
  return points;
}

export function getCustomerLoyaltySummary(db: StoreDatabase, phoneRaw: string) {
  const phoneKey = normalizePhone(phoneRaw);
  const nowMs = Date.now();
  const entries = (db.loyaltyEntries || []).filter((e) => e.phoneKey === phoneKey);
  const activePoints = entries.reduce((sum, e) => {
    if (e.kind === 'earned' && Date.parse(e.expiresAt) < nowMs) return sum;
    return sum + e.points;
  }, 0);
  const deliveredOrdersCount = db.orders.filter(
    (o) => o.status === 'delivered' && phonesMatch(o.customerPhone, phoneRaw)
  ).length;
  const milestoneOrders = Number(getGrowthModule(db, 'CHK-03')?.config.milestoneOrders ?? 5);

  return {
    enabled: Boolean(db.loyaltyRules?.enabled && isGrowthModuleActive(db, 'RET-02')),
    balancePoints: Math.max(0, activePoints),
    estimatedValueMwk: Math.max(0, activePoints) * (db.loyaltyRules?.pointValueMwk ?? 50),
    deliveredOrdersCount,
    milestoneOrders,
    milestoneProgressCount: deliveredOrdersCount % milestoneOrders,
    milestoneLabel: String(getGrowthModule(db, 'CHK-03')?.config.milestoneLabel || 'Complimentary Herb Bundle'),
    entries: entries.slice(0, 12),
  };
}

export function createReplenishmentPreference(
  db: StoreDatabase,
  input: {
    customerName: string;
    phone: string;
    productIds: string[];
    cadenceDays: 7 | 14 | 30;
    explicitOptIn: boolean;
  }
): ReplenishmentPreference {
  if (!input.explicitOptIn) {
    throw new Error('Auto-replenishment requires explicit customer opt-in.');
  }
  const phoneKey = normalizePhone(input.phone);
  if (phoneKey.length < 7) {
    throw new Error('Please enter a valid phone number.');
  }
  const validProducts = input.productIds.filter((pid) =>
    db.products.some((p: Product) => p.id === pid && p.published)
  );
  if (validProducts.length === 0) {
    throw new Error('Select at least one active farm item for recurring reminder.');
  }
  const timestamp = nowIso();
  const pref: ReplenishmentPreference = {
    id: `rep-${crypto.randomUUID()}`,
    phoneKey,
    customerName: input.customerName.trim().slice(0, 100) || 'Triple F Customer',
    productIds: validProducts,
    cadenceDays: input.cadenceDays === 14 ? 14 : input.cadenceDays === 30 ? 30 : 7,
    status: 'active',
    explicitOptIn: true,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  (db.replenishmentPreferences ??= []).unshift(pref);
  return pref;
}
