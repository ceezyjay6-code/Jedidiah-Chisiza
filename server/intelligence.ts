import { buildAgricultureReport } from './lab/agriculture.ts';
import { buildConversionReport } from './lab/conversion.ts';
import { buildDiscoveryReport } from './lab/discovery.ts';
import {
  askGroundedAnalyst,
  buildAcquisitionReport,
  buildDailyExecutiveBriefing,
} from './lab/executive.ts';
import { buildOperationsReport } from './lab/operations.ts';
import { buildPulseOrchestrator } from './lab/orchestrator.ts';
import { buildAlgorithmRegistry } from './lab/registry.ts';
import { buildRetentionReport } from './lab/retention.ts';
import { normalizePhone } from './store.ts';
import type {
  IntelligenceInsight,
  OmegaLabReport,
  Order,
  StoreDatabase,
} from './types.ts';
export type { IntelligenceInsight };

export type ReportingPeriod = '7d' | '30d' | '90d' | 'all';

export interface PeriodComparison {
  currentValue: number;
  previousValue: number;
  percentChange: number | null;
  comparisonNote: string;
}

export interface SalesSeriesPoint {
  label: string;
  key: string;
  revenueMwk: number;
  orderCount: number;
  orderIds: string[];
}

export interface ProductIntelligenceRow {
  productId: string;
  productName: string;
  categoryName: string;
  priceMwk: number;
  unitCostMwk: number | null;
  availability: string;
  published: boolean;
  stockQuantity: number | null;
  unitsSold: number;
  revenueMwk: number;
  orderCount: number;
  salesVelocityPerDay: number;
  repeatBuyerCount: number;
  repeatPurchaseRatePct: number | null;
  demandTrendLabel: 'Rising' | 'Steady' | 'Declining' | 'Insufficient Data';
  demandChangePct: number | null;
  stockoutCount: number;
  opportunityScore: number;
  opportunityReason: string;
  verifiedGrossMarginPct: number | null;
  verifiedProfitMwk: number | null;
  orderIds: string[];
}

export interface CustomerCohortRow {
  cohortMonth: string;
  newCustomers: number;
  retainedCustomers: number;
  retentionRatePct: number;
}

export interface CustomerIntelligenceRow {
  customerKey: string;
  name: string;
  maskedPhone: string;
  phone: string;
  lastArea: string;
  orderCount: number;
  totalSpentMwk: number;
  avgOrderValueMwk: number;
  firstOrderAt: string;
  lastOrderAt: string;
  daysSinceLastOrder: number;
  avgIntervalDays: number | null;
  topCategory: string;
  isReturning: boolean;
  isOverdue: boolean;
  orderIds: string[];
}

export interface ZoneIntelligenceRow {
  areaId: string;
  areaName: string;
  totalOrders: number;
  awaitingDispatch: number;
  dispatched: number;
  delivered: number;
  revenueMwk: number;
  recentOrders14d: number;
  priorOrders14d: number;
  demandTrend: 'Growing' | 'Steady' | 'Cooling' | 'Insufficient Data';
  orderIds: string[];
}

export interface InventoryIntelligenceRow {
  productId: string;
  productName: string;
  categoryName: string;
  availability: string;
  stockQuantity: number | null;
  unitsSold30d: number;
  salesVelocityPerDay: number;
  estimatedDaysRemaining: number | null;
  stockoutCount: number;
  demandExceedsSupply: boolean;
  suggestedReplenishmentQty: number | null;
  replenishmentNote: string;
}

export interface ManagementAlert {
  id: string;
  severity: 'high' | 'medium' | 'opportunity';
  title: string;
  whyItMatters: string;
  recommendedAction: string;
  targetSection:
    | 'orders'
    | 'products'
    | 'deliveries'
    | 'inventory'
    | 'customers'
    | 'marketing'
    | 'enquiries'
    | 'sales';
  relatedOrderIds: string[];
}



const CAT_OFFSET_MS = 2 * 60 * 60 * 1000;

function toCatDateKey(iso: string): string {
  const ms = new Date(iso).getTime();
  if (!Number.isFinite(ms)) return iso.slice(0, 10);
  return new Date(ms + CAT_OFFSET_MS).toISOString().slice(0, 10);
}

function getCatDayStartMs(daysAgo = 0): number {
  const catNow = new Date(Date.now() + CAT_OFFSET_MS);
  const startCat = Date.UTC(
    catNow.getUTCFullYear(),
    catNow.getUTCMonth(),
    catNow.getUTCDate() - daysAgo,
    0,
    0,
    0
  );
  return startCat - CAT_OFFSET_MS;
}

function computePctChange(current: number, previous: number): number | null {
  if (previous <= 0) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function maskPhone(phone: string): string {
  const clean = phone.trim();
  if (clean.length <= 6) return '***';
  return `${clean.slice(0, 5)}•••${clean.slice(-3)}`;
}

function isNonCancelled(order: Order): boolean {
  return order.status !== 'cancelled';
}

export function buildManagementAnalytics(
  db: StoreDatabase,
  period: ReportingPeriod = '30d'
) {
  const nowMs = Date.now();
  const todayStartMs = getCatDayStartMs(0);
  const weekStartMs = getCatDayStartMs(6);
  const prevWeekStartMs = getCatDayStartMs(13);
  const monthStartMs = getCatDayStartMs(29);
  const prevMonthStartMs = getCatDayStartMs(59);

  const periodDays =
    period === '7d' ? 7 : period === '30d' ? 30 : period === '90d' ? 90 : null;
  const periodStartMs = periodDays ? getCatDayStartMs(periodDays - 1) : 0;

  const allOrders = db.orders;
  const validOrders = allOrders.filter(isNonCancelled);
  const periodOrders = allOrders.filter(
    (o) => new Date(o.createdAt).getTime() >= periodStartMs
  );
  const periodValidOrders = periodOrders.filter(isNonCancelled);

  // Executive KPIs (always computed from real stored orders)
  const ordersToday = validOrders.filter(
    (o) => new Date(o.createdAt).getTime() >= todayStartMs
  );
  const ordersThisWeek = validOrders.filter(
    (o) => new Date(o.createdAt).getTime() >= weekStartMs
  );
  const ordersPrevWeek = validOrders.filter((o) => {
    const t = new Date(o.createdAt).getTime();
    return t >= prevWeekStartMs && t < weekStartMs;
  });
  const ordersThisMonth = validOrders.filter(
    (o) => new Date(o.createdAt).getTime() >= monthStartMs
  );
  const ordersPrevMonth = validOrders.filter((o) => {
    const t = new Date(o.createdAt).getTime();
    return t >= prevMonthStartMs && t < monthStartMs;
  });

  const salesTodayMwk = ordersToday.reduce((s, o) => s + o.totalMwk, 0);
  const salesThisWeekMwk = ordersThisWeek.reduce((s, o) => s + o.totalMwk, 0);
  const salesPrevWeekMwk = ordersPrevWeek.reduce((s, o) => s + o.totalMwk, 0);
  const salesThisMonthMwk = ordersThisMonth.reduce((s, o) => s + o.totalMwk, 0);
  const salesPrevMonthMwk = ordersPrevMonth.reduce((s, o) => s + o.totalMwk, 0);

  const catNowForYtd = new Date(Date.now() + CAT_OFFSET_MS);
  const yearStartMs =
    Date.UTC(catNowForYtd.getUTCFullYear(), 0, 1, 0, 0, 0) - CAT_OFFSET_MS;
  const ordersYtd = validOrders.filter(
    (o) => new Date(o.createdAt).getTime() >= yearStartMs
  );
  const salesYtdMwk = ordersYtd.reduce((s, o) => s + o.totalMwk, 0);

  const totalRevenueAll = validOrders.reduce((s, o) => s + o.totalMwk, 0);
  const aovThisMonth =
    ordersThisMonth.length > 0 ? salesThisMonthMwk / ordersThisMonth.length : 0;
  const aovPrevMonth =
    ordersPrevMonth.length > 0 ? salesPrevMonthMwk / ordersPrevMonth.length : 0;

  const deliveredCount = allOrders.filter((o) => o.status === 'delivered').length;
  const pendingCount = allOrders.filter((o) => o.status === 'pending').length;
  const readyForPickupCount = allOrders.filter(
    (o) => o.deliveryMethod === 'pickup' && ['confirmed', 'preparing'].includes(o.status)
  ).length;
  const outForDeliveryCount = allOrders.filter(
    (o) => o.deliveryMethod === 'delivery' && o.status === 'dispatched'
  ).length;
  const activePipelineCount = allOrders.filter((o) =>
    ['pending', 'confirmed', 'preparing', 'dispatched'].includes(o.status)
  ).length;
  const cancelledCount = allOrders.filter((o) => o.status === 'cancelled').length;

  const confirmedStatuses = new Set(['confirmed', 'preparing', 'dispatched', 'delivered']);
  const confirmedOrders = allOrders.filter((o) => confirmedStatuses.has(o.status));
  const confirmedOrdersCount = confirmedOrders.length;
  const confirmedRevenueMwk = confirmedOrders.reduce((s, o) => s + o.totalMwk, 0);
  const whatsappHandoffOrders = allOrders.filter((o) => o.orderChannel === 'whatsapp');
  const whatsappHandoffsCount = Math.max(
    whatsappHandoffOrders.length,
    db.analyticsEvents.filter((e) => e.eventType === 'whatsapp_checkout').length
  );
  const whatsappPendingCount = whatsappHandoffOrders.filter((o) => o.status === 'pending').length;

  const publishedProducts = db.products.filter((p) => p.published);
  const availableNowCount = publishedProducts.filter(
    (p) => p.availability !== 'seasonal' && p.availability !== 'out_of_stock' && !p.onDemand
  ).length;
  const onRequestCount = publishedProducts.filter(
    (p) => p.availability !== 'seasonal' && p.availability !== 'out_of_stock' && Boolean(p.onDemand)
  ).length;
  const seasonalUnavailableCount = publishedProducts.filter(
    (p) => p.availability === 'seasonal' || p.availability === 'out_of_stock'
  ).length;

  const newEnquiriesCount = db.enquiries.filter((e) => e.status === 'new').length;
  const pendingEnquiriesCount = db.enquiries.filter((e) =>
    ['new', 'under_review', 'awaiting_customer'].includes(e.status)
  ).length;
  const productRequestsCount = db.enquiries.filter((e) => e.type === 'product_request').length;

  // Customer Map across ALL valid orders
  const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
  const customerMap = new Map<
    string,
    {
      name: string;
      phone: string;
      lastArea: string;
      orders: Order[];
      categoryCounts: Map<string, number>;
    }
  >();

  for (const order of validOrders) {
    const key = normalizePhone(order.customerPhone) || order.customerPhone.trim();
    const existing = customerMap.get(key);
    if (!existing) {
      const counts = new Map<string, number>();
      for (const item of order.items) {
        const cName = catMap.get(item.categoryId) || 'Produce';
        counts.set(cName, (counts.get(cName) || 0) + item.quantity);
      }
      customerMap.set(key, {
        name: order.customerName,
        phone: order.customerPhone,
        lastArea: order.deliveryAreaName,
        orders: [order],
        categoryCounts: counts,
      });
    } else {
      existing.orders.push(order);
      for (const item of order.items) {
        const cName = catMap.get(item.categoryId) || 'Produce';
        existing.categoryCounts.set(cName, (existing.categoryCounts.get(cName) || 0) + item.quantity);
      }
      if (order.createdAt > existing.orders[0].createdAt) {
        existing.name = order.customerName;
        existing.lastArea = order.deliveryAreaName;
      }
    }
  }

  const customers: CustomerIntelligenceRow[] = Array.from(customerMap.entries()).map(
    ([customerKey, entry]) => {
      const sorted = [...entry.orders].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const totalSpentMwk = sorted.reduce((s, o) => s + o.totalMwk, 0);
      const firstOrderAt = sorted[0].createdAt;
      const lastOrderAt = sorted[sorted.length - 1].createdAt;
      const daysSinceLastOrder = Math.max(
        0,
        Math.floor((nowMs - new Date(lastOrderAt).getTime()) / 86400000)
      );
      let avgIntervalDays: number | null = null;
      if (sorted.length >= 2) {
        const spanDays =
          (new Date(lastOrderAt).getTime() - new Date(firstOrderAt).getTime()) / 86400000;
        avgIntervalDays = Math.max(1, Math.round(spanDays / (sorted.length - 1)));
      }
      let topCategory = 'General';
      let maxCatCount = -1;
      for (const [cName, count] of entry.categoryCounts.entries()) {
        if (count > maxCatCount) {
          maxCatCount = count;
          topCategory = cName;
        }
      }
      const isReturning = sorted.length >= 2;
      const isOverdue =
        isReturning && avgIntervalDays !== null && daysSinceLastOrder > avgIntervalDays * 1.5;

      return {
        customerKey,
        name: sorted[sorted.length - 1].customerName,
        maskedPhone: maskPhone(entry.phone),
        phone: entry.phone,
        lastArea: sorted[sorted.length - 1].deliveryAreaName,
        orderCount: sorted.length,
        totalSpentMwk,
        avgOrderValueMwk: Math.round(totalSpentMwk / sorted.length),
        firstOrderAt,
        lastOrderAt,
        daysSinceLastOrder,
        avgIntervalDays,
        topCategory,
        isReturning,
        isOverdue,
        orderIds: sorted.map((o) => o.id),
      };
    }
  );

  customers.sort((a, b) => b.totalSpentMwk - a.totalSpentMwk);
  const returningCustomersCount = customers.filter((c) => c.isReturning).length;
  const newCustomersCount = customers.filter((c) => !c.isReturning).length;
  const repeatPurchaseRatePct =
    customers.length > 0
      ? Math.round((returningCustomersCount / customers.length) * 1000) / 10
      : null;

  // Customer Cohorts (by first order YYYY-MM)
  const cohortMap = new Map<string, { total: number; retained: number }>();
  for (const c of customers) {
    const month = toCatDateKey(c.firstOrderAt).slice(0, 7);
    const cur = cohortMap.get(month) || { total: 0, retained: 0 };
    cur.total += 1;
    if (c.isReturning) cur.retained += 1;
    cohortMap.set(month, cur);
  }
  const cohorts: CustomerCohortRow[] = Array.from(cohortMap.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([cohortMonth, stats]) => ({
      cohortMonth,
      newCustomers: stats.total,
      retainedCustomers: stats.retained,
      retentionRatePct:
        stats.total > 0 ? Math.round((stats.retained / stats.total) * 1000) / 10 : 0,
    }));

  // Sales Intelligence Series (Daily for 7d/30d, Weekly/Monthly summaries)
  const dailySeriesMap = new Map<string, SalesSeriesPoint>();
  const seriesDays = periodDays ? Math.min(periodDays, 30) : 14;
  for (let i = seriesDays - 1; i >= 0; i -= 1) {
    const key = new Date(getCatDayStartMs(i) + CAT_OFFSET_MS).toISOString().slice(0, 10);
    dailySeriesMap.set(key, {
      key,
      label: key.slice(5),
      revenueMwk: 0,
      orderCount: 0,
      orderIds: [],
    });
  }
  for (const order of periodValidOrders) {
    const key = toCatDateKey(order.createdAt);
    const existing = dailySeriesMap.get(key);
    if (existing) {
      existing.revenueMwk += order.totalMwk;
      existing.orderCount += 1;
      existing.orderIds.push(order.id);
    } else if (period === 'all' || period === '90d') {
      dailySeriesMap.set(key, {
        key,
        label: key.slice(5),
        revenueMwk: order.totalMwk,
        orderCount: 1,
        orderIds: [order.id],
      });
    }
  }
  const dailySeries = Array.from(dailySeriesMap.values()).sort((a, b) =>
    a.key.localeCompare(b.key)
  );

  // Weekly & Monthly trend series across all valid orders
  const weeklyMap = new Map<string, SalesSeriesPoint>();
  const monthlyMap = new Map<string, SalesSeriesPoint>();
  for (const order of validOrders) {
    const dayStr = toCatDateKey(order.createdAt);
    const d = new Date(`${dayStr}T00:00:00Z`);
    const mondayOffset = (d.getUTCDay() + 6) % 7;
    const weekStart = new Date(d.getTime() - mondayOffset * 86400000).toISOString().slice(0, 10);
    const wPoint = weeklyMap.get(weekStart) || {
      key: weekStart,
      label: `Wk ${weekStart.slice(5)}`,
      revenueMwk: 0,
      orderCount: 0,
      orderIds: [],
    };
    wPoint.revenueMwk += order.totalMwk;
    wPoint.orderCount += 1;
    wPoint.orderIds.push(order.id);
    weeklyMap.set(weekStart, wPoint);

    const monthKey = dayStr.slice(0, 7);
    const mPoint = monthlyMap.get(monthKey) || {
      key: monthKey,
      label: monthKey,
      revenueMwk: 0,
      orderCount: 0,
      orderIds: [],
    };
    mPoint.revenueMwk += order.totalMwk;
    mPoint.orderCount += 1;
    mPoint.orderIds.push(order.id);
    monthlyMap.set(monthKey, mPoint);
  }
  const weeklySeries = Array.from(weeklyMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-12);
  const monthlySeries = Array.from(monthlyMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-12);

  // Sales by Day of Week (Mon..Sun in CAT) & Hour of Day (00..23 in CAT)
  const dowLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dowOrder = [1, 2, 3, 4, 5, 6, 0];
  const dowBuckets = dowOrder.map((dayIndex) => ({
    dayIndex,
    label: dowLabels[dayIndex],
    revenueMwk: 0,
    orderCount: 0,
    orderIds: [] as string[],
  }));
  const dowLookup = new Map(dowBuckets.map((b) => [b.dayIndex, b]));

  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${String(hour).padStart(2, '0')}:00`,
    revenueMwk: 0,
    orderCount: 0,
    orderIds: [] as string[],
  }));

  for (const order of periodValidOrders) {
    const ms = new Date(order.createdAt).getTime();
    if (!Number.isFinite(ms)) continue;
    const catDate = new Date(ms + CAT_OFFSET_MS);
    const dow = catDate.getUTCDay();
    const hour = catDate.getUTCHours();

    const dBucket = dowLookup.get(dow);
    if (dBucket) {
      dBucket.revenueMwk += order.totalMwk;
      dBucket.orderCount += 1;
      dBucket.orderIds.push(order.id);
    }
    const hBucket = hourBuckets[hour];
    if (hBucket) {
      hBucket.revenueMwk += order.totalMwk;
      hBucket.orderCount += 1;
      hBucket.orderIds.push(order.id);
    }
  }

  // Revenue by Category
  const categoryBreakdownMap = new Map<
    string,
    { categoryId: string; categoryName: string; revenueMwk: number; units: number; orderIds: Set<string> }
  >();
  for (const cat of db.categories) {
    categoryBreakdownMap.set(cat.id, {
      categoryId: cat.id,
      categoryName: cat.name,
      revenueMwk: 0,
      units: 0,
      orderIds: new Set(),
    });
  }
  for (const order of periodValidOrders) {
    for (const item of order.items) {
      const prod = db.products.find((p) => p.id === item.productId);
      const cid = item.categoryId || prod?.categoryId || 'other';
      const entry = categoryBreakdownMap.get(cid) || {
        categoryId: cid,
        categoryName: catMap.get(cid) || 'Other',
        revenueMwk: 0,
        units: 0,
        orderIds: new Set<string>(),
      };
      entry.revenueMwk += item.lineTotalMwk;
      entry.units += item.quantity;
      entry.orderIds.add(order.id);
      categoryBreakdownMap.set(cid, entry);
    }
  }
  const revenueByCategory = Array.from(categoryBreakdownMap.values())
    .map((c) => ({
      categoryId: c.categoryId,
      categoryName: c.categoryName,
      revenueMwk: c.revenueMwk,
      units: c.units,
      orderCount: c.orderIds.size,
      orderIds: Array.from(c.orderIds),
    }))
    .sort((a, b) => b.revenueMwk - a.revenueMwk);

  // Product Performance Intelligence
  const activeWindowDays = periodDays ?? Math.max(
    1,
    allOrders.length > 0
      ? Math.ceil(
          (nowMs -
            Math.min(...allOrders.map((o) => new Date(o.createdAt).getTime()))) /
            86400000
        )
      : 30
  );
  const recent14Start = getCatDayStartMs(13);
  const prior14Start = getCatDayStartMs(27);

  const productIntel: ProductIntelligenceRow[] = db.products.map((prod) => {
    let unitsSold = 0;
    let revenueMwk = 0;
    const orderIds = new Set<string>();
    const buyerOrderCounts = new Map<string, number>();
    let recent14Units = 0;
    let prior14Units = 0;

    for (const order of periodValidOrders) {
      let matched = false;
      for (const item of order.items) {
        if (item.productId === prod.id) {
          unitsSold += item.quantity;
          revenueMwk += item.lineTotalMwk;
          matched = true;
        }
      }
      if (matched) {
        orderIds.add(order.id);
        const buyerKey = normalizePhone(order.customerPhone) || order.customerPhone.trim();
        buyerOrderCounts.set(buyerKey, (buyerOrderCounts.get(buyerKey) || 0) + 1);
      }
    }

    for (const order of validOrders) {
      const t = new Date(order.createdAt).getTime();
      for (const item of order.items) {
        if (item.productId === prod.id) {
          if (t >= recent14Start) recent14Units += item.quantity;
          else if (t >= prior14Start && t < recent14Start) prior14Units += item.quantity;
        }
      }
    }

    const totalBuyers = buyerOrderCounts.size;
    const repeatBuyerCount = Array.from(buyerOrderCounts.values()).filter((c) => c >= 2).length;
    const repeatPurchaseRatePct =
      totalBuyers > 0 ? Math.round((repeatBuyerCount / totalBuyers) * 1000) / 10 : null;

    const demandChangePct = computePctChange(recent14Units, prior14Units);
    let demandTrendLabel: ProductIntelligenceRow['demandTrendLabel'] = 'Insufficient Data';
    if (recent14Units > 0 && prior14Units === 0) {
      demandTrendLabel = 'Rising';
    } else if (demandChangePct !== null) {
      if (demandChangePct >= 15) demandTrendLabel = 'Rising';
      else if (demandChangePct <= -15) demandTrendLabel = 'Declining';
      else demandTrendLabel = 'Steady';
    }

    const stockoutCount = prod.availabilityHistory.filter(
      (h) => h.status === 'out_of_stock'
    ).length;

    const salesVelocityPerDay = Math.round((unitsSold / activeWindowDays) * 100) / 100;
    const verifiedGrossMarginPct =
      prod.unitCostMwk !== null && prod.priceMwk > 0
        ? Math.round(((prod.priceMwk - prod.unitCostMwk) / prod.priceMwk) * 1000) / 10
        : null;
    const verifiedProfitMwk =
      prod.unitCostMwk !== null ? (prod.priceMwk - prod.unitCostMwk) * unitsSold : null;

    // Product Opportunity Ranking: highlights items with strong repeat/trend or blocked demand due to stockout/low visibility
    let opportunityScore = unitsSold * 2 + repeatBuyerCount * 5;
    let opportunityReason = 'Steady catalogue performer';
    if (prod.availability === 'out_of_stock' && unitsSold > 0) {
      opportunityScore += 15;
      opportunityReason = 'Prior demand recorded, currently out of stock — restock opportunity';
    } else if (demandTrendLabel === 'Rising' && !prod.featured) {
      opportunityScore += 12;
      opportunityReason = 'Rising demand and not featured on homepage';
    } else if (repeatBuyerCount >= 1) {
      opportunityReason = 'Strong repeat customer demand';
    } else if (unitsSold === 0) {
      opportunityReason = 'No orders in selected period — review visibility or pricing';
    }

    return {
      productId: prod.id,
      productName: prod.name,
      categoryName: catMap.get(prod.categoryId) || 'Produce',
      priceMwk: prod.priceMwk,
      unitCostMwk: prod.unitCostMwk,
      availability: prod.availability,
      published: prod.published,
      stockQuantity: prod.stockQuantity,
      unitsSold,
      revenueMwk,
      orderCount: orderIds.size,
      salesVelocityPerDay,
      repeatBuyerCount,
      repeatPurchaseRatePct,
      demandTrendLabel,
      demandChangePct,
      stockoutCount,
      opportunityScore,
      opportunityReason,
      verifiedGrossMarginPct,
      verifiedProfitMwk,
      orderIds: Array.from(orderIds),
    };
  });

  // Delivery & Operational Intelligence
  const zoneMap = new Map<string, ZoneIntelligenceRow>();
  for (const area of db.deliveryConfig.areas) {
    zoneMap.set(area.id, {
      areaId: area.id,
      areaName: area.name,
      totalOrders: 0,
      awaitingDispatch: 0,
      dispatched: 0,
      delivered: 0,
      revenueMwk: 0,
      recentOrders14d: 0,
      priorOrders14d: 0,
      demandTrend: 'Insufficient Data',
      orderIds: [],
    });
  }
  zoneMap.set('pickup', {
    areaId: 'pickup',
    areaName: 'Farm Pickup (Airwing)',
    totalOrders: 0,
    awaitingDispatch: 0,
    dispatched: 0,
    delivered: 0,
    revenueMwk: 0,
    recentOrders14d: 0,
    priorOrders14d: 0,
    demandTrend: 'Insufficient Data',
    orderIds: [],
  });

  let lateDeliveriesCount = 0;
  const fulfilmentHoursList: number[] = [];

  for (const order of validOrders) {
    const zId = order.deliveryMethod === 'pickup' ? 'pickup' : order.deliveryAreaId;
    const z = zoneMap.get(zId) || {
      areaId: zId,
      areaName: order.deliveryAreaName,
      totalOrders: 0,
      awaitingDispatch: 0,
      dispatched: 0,
      delivered: 0,
      revenueMwk: 0,
      recentOrders14d: 0,
      priorOrders14d: 0,
      demandTrend: 'Insufficient Data' as const,
      orderIds: [],
    };
    z.totalOrders += 1;
    z.revenueMwk += order.totalMwk;
    z.orderIds.push(order.id);
    if (['pending', 'confirmed', 'preparing'].includes(order.status)) {
      z.awaitingDispatch += 1;
    } else if (order.status === 'dispatched') {
      z.dispatched += 1;
    } else if (order.status === 'delivered') {
      z.delivered += 1;
    }

    const createdMs = new Date(order.createdAt).getTime();
    if (createdMs >= recent14Start) z.recentOrders14d += 1;
    else if (createdMs >= prior14Start && createdMs < recent14Start) z.priorOrders14d += 1;

    if (order.deliveredAt) {
      const hrs = (new Date(order.deliveredAt).getTime() - createdMs) / 3600000;
      if (Number.isFinite(hrs) && hrs >= 0) fulfilmentHoursList.push(hrs);
      if (order.scheduledDeliveryDate && toCatDateKey(order.deliveredAt) > order.scheduledDeliveryDate) {
        lateDeliveriesCount += 1;
      }
    } else if (
      ['pending', 'confirmed', 'preparing', 'dispatched'].includes(order.status) &&
      order.scheduledDeliveryDate &&
      toCatDateKey(new Date().toISOString()) > order.scheduledDeliveryDate
    ) {
      lateDeliveriesCount += 1;
    }

    zoneMap.set(zId, z);
  }

  const zones = Array.from(zoneMap.values())
    .map((z) => {
      let demandTrend: ZoneIntelligenceRow['demandTrend'] = 'Insufficient Data';
      if (z.recentOrders14d > 0 && z.priorOrders14d === 0) demandTrend = 'Growing';
      else if (z.priorOrders14d > 0) {
        const diff = (z.recentOrders14d - z.priorOrders14d) / z.priorOrders14d;
        if (diff >= 0.2) demandTrend = 'Growing';
        else if (diff <= -0.2) demandTrend = 'Cooling';
        else demandTrend = 'Steady';
      }
      return { ...z, demandTrend };
    })
    .sort((a, b) => b.totalOrders - a.totalOrders);

  const avgFulfilmentHours =
    fulfilmentHoursList.length > 0
      ? Math.round(
          (fulfilmentHoursList.reduce((s, h) => s + h, 0) / fulfilmentHoursList.length) * 10
        ) / 10
      : null;

  const deliveryCompletionRatePct =
    validOrders.length > 0
      ? Math.round((deliveredCount / validOrders.length) * 1000) / 10
      : null;

  // Workload by scheduled delivery date
  const workloadMap = new Map<string, { date: string; orderCount: number; totalMwk: number; awaitingCount: number; orderIds: string[] }>();
  for (const order of validOrders) {
    const key = order.scheduledDeliveryDate || toCatDateKey(order.createdAt);
    const cur = workloadMap.get(key) || {
      date: key,
      orderCount: 0,
      totalMwk: 0,
      awaitingCount: 0,
      orderIds: [],
    };
    cur.orderCount += 1;
    cur.totalMwk += order.totalMwk;
    if (order.status !== 'delivered') cur.awaitingCount += 1;
    cur.orderIds.push(order.id);
    workloadMap.set(key, cur);
  }
  const deliveryWorkloadByDay = Array.from(workloadMap.values()).sort((a, b) =>
    b.date.localeCompare(a.date)
  );

  // Inventory & Demand Intelligence
  const orders30d = validOrders.filter(
    (o) => new Date(o.createdAt).getTime() >= getCatDayStartMs(29)
  );
  const inventoryIntel: InventoryIntelligenceRow[] = db.products.map((prod) => {
    let unitsSold30d = 0;
    for (const order of orders30d) {
      for (const item of order.items) {
        if (item.productId === prod.id) unitsSold30d += item.quantity;
      }
    }
    const salesVelocityPerDay = Math.round((unitsSold30d / 30) * 100) / 100;
    const stockoutCount = prod.availabilityHistory.filter(
      (h) => h.status === 'out_of_stock'
    ).length;

    let estimatedDaysRemaining: number | null = null;
    if (prod.stockQuantity !== null && salesVelocityPerDay > 0) {
      estimatedDaysRemaining = Math.floor(prod.stockQuantity / salesVelocityPerDay);
    }

    const demandExceedsSupply =
      (prod.availability === 'out_of_stock' && unitsSold30d > 0) ||
      (prod.stockQuantity !== null && estimatedDaysRemaining !== null && estimatedDaysRemaining <= 7);

    let suggestedReplenishmentQty: number | null = null;
    let replenishmentNote = 'Enter stock count and collect order velocity to calculate replenishment.';
    if (prod.stockQuantity !== null && unitsSold30d >= 2) {
      const target14Days = Math.ceil(salesVelocityPerDay * 14);
      suggestedReplenishmentQty = Math.max(0, target14Days - prod.stockQuantity);
      replenishmentNote =
        suggestedReplenishmentQty > 0
          ? `Based on ${unitsSold30d} units sold over 30 days (~14-day buffer).`
          : 'Current tracked stock covers ~14 days at recent velocity.';
    } else if (prod.stockQuantity === null) {
      replenishmentNote = 'Stock count not tracked (set exact stock in Products to track days remaining).';
    }

    return {
      productId: prod.id,
      productName: prod.name,
      categoryName: catMap.get(prod.categoryId) || 'Produce',
      availability: prod.availability,
      stockQuantity: prod.stockQuantity,
      unitsSold30d,
      salesVelocityPerDay,
      estimatedDaysRemaining,
      stockoutCount,
      demandExceedsSupply,
      suggestedReplenishmentQty,
      replenishmentNote,
    };
  });

  // Marketing & Conversion Funnel (strictly from real tracked analyticsEvents)
  const periodEvents = db.analyticsEvents.filter(
    (e) => new Date(e.createdAt).getTime() >= periodStartMs
  );
  const visits = periodEvents.filter((e) => e.eventType === 'visit').length;
  const productViews = periodEvents.filter((e) => e.eventType === 'product_view').length;
  const catalogueInteractions = periodEvents.filter(
    (e) => e.eventType === 'catalogue_filter'
  ).length;
  const addToCarts = periodEvents.filter((e) => e.eventType === 'add_to_cart').length;
  const checkoutStarts = periodEvents.filter((e) => e.eventType === 'checkout_start').length;
  const whatsappCheckouts = periodEvents.filter((e) => e.eventType === 'whatsapp_checkout').length;
  const enquiriesSubmitted = periodEvents.filter(
    (e) => e.eventType === 'enquiry_submitted'
  ).length;
  const completedFromEvents = periodEvents.filter(
    (e) => e.eventType === 'order_completed'
  ).length;

  // Product Views, Add-to-Cart, and Enquiries ranking from verified events & enquiries
  const productActivityMap = new Map<
    string,
    { productId: string; productName: string; categoryName: string; views: number; addToCarts: number; enquiries: number }
  >();
  for (const prod of db.products) {
    productActivityMap.set(prod.id, {
      productId: prod.id,
      productName: prod.name,
      categoryName: catMap.get(prod.categoryId) || 'Produce',
      views: 0,
      addToCarts: 0,
      enquiries: 0,
    });
  }
  for (const ev of periodEvents) {
    if (!ev.productId) continue;
    const row = productActivityMap.get(ev.productId);
    if (!row) continue;
    if (ev.eventType === 'product_view') row.views += 1;
    if (ev.eventType === 'add_to_cart') row.addToCarts += 1;
  }
  for (const enq of db.enquiries) {
    if (new Date(enq.createdAt).getTime() < periodStartMs) continue;
    if (!enq.productId) continue;
    const row = productActivityMap.get(enq.productId);
    if (row) row.enquiries += 1;
  }
  const topViewedProducts = Array.from(productActivityMap.values())
    .filter((r) => r.views > 0 || r.addToCarts > 0 || r.enquiries > 0)
    .sort((a, b) => b.views + b.addToCarts * 2 + b.enquiries * 2 - (a.views + a.addToCarts * 2 + a.enquiries * 2))
    .slice(0, 8);

  const categoryInterestMap = new Map<
    string,
    { categoryId: string; categoryName: string; interactions: number; productViews: number; addToCarts: number }
  >();
  for (const cat of db.categories) {
    categoryInterestMap.set(cat.id, {
      categoryId: cat.id,
      categoryName: cat.name,
      interactions: 0,
      productViews: 0,
      addToCarts: 0,
    });
  }
  for (const ev of periodEvents) {
    let cid = ev.categoryId;
    if (!cid && ev.productId) {
      cid = db.products.find((p) => p.id === ev.productId)?.categoryId;
    }
    if (!cid) continue;
    const row = categoryInterestMap.get(cid);
    if (!row) continue;
    if (ev.eventType === 'catalogue_filter') row.interactions += 1;
    if (ev.eventType === 'product_view') row.productViews += 1;
    if (ev.eventType === 'add_to_cart') row.addToCarts += 1;
  }
  const categoryInterest = Array.from(categoryInterestMap.values())
    .filter((c) => c.interactions > 0 || c.productViews > 0 || c.addToCarts > 0)
    .sort(
      (a, b) =>
        b.addToCarts + b.productViews + b.interactions - (a.addToCarts + a.productViews + a.interactions)
    );

  const checkoutStartSessions = new Set(
    periodEvents.filter((e) => e.eventType === 'checkout_start').map((e) => e.sessionId)
  );
  const completedSessions = new Set(
    periodEvents.filter((e) => e.eventType === 'order_completed').map((e) => e.sessionId)
  );
  const cartSessions = new Set(
    periodEvents.filter((e) => e.eventType === 'add_to_cart').map((e) => e.sessionId)
  );
  let abandonedCarts = 0;
  for (const s of cartSessions) {
    if (!completedSessions.has(s)) abandonedCarts += 1;
  }

  const addToCartRatePct =
    visits > 0 ? Math.round((addToCarts / visits) * 1000) / 10 : null;
  const checkoutCompletionRatePct =
    checkoutStarts > 0
      ? Math.round((completedFromEvents / checkoutStarts) * 1000) / 10
      : null;
  const conversionRatePct =
    visits > 0 ? Math.round((completedFromEvents / visits) * 1000) / 10 : null;
  const cartAbandonmentRatePct =
    cartSessions.size > 0
      ? Math.round((abandonedCarts / cartSessions.size) * 1000) / 10
      : null;

  const campaignPerformance = db.campaigns.map((camp) => {
    const campOrders = validOrders.filter(
      (o) => o.campaignCode && o.campaignCode.toUpperCase() === camp.code.toUpperCase()
    );
    const campVisits = db.analyticsEvents.filter(
      (e) =>
        e.eventType === 'visit' &&
        e.campaignCode &&
        e.campaignCode.toUpperCase() === camp.code.toUpperCase()
    ).length;
    return {
      campaignId: camp.id,
      name: camp.name,
      code: camp.code,
      active: camp.active,
      visits: campVisits,
      ordersCount: campOrders.length,
      revenueMwk: campOrders.reduce((s, o) => s + o.totalMwk, 0),
    };
  });

  // Financial Intelligence (strictly separates revenue, cash received, costs, and expenses)
  const grossSalesMwk = periodValidOrders.reduce((s, o) => s + o.subtotalMwk, 0);
  const deliveryChargesMwk = periodValidOrders.reduce((s, o) => s + o.deliveryFeeMwk, 0);
  const discountsMwk = periodValidOrders.reduce((s, o) => s + (o.discountMwk || 0), 0);
  const refundsMwk = periodOrders.reduce((s, o) => s + (o.refundedMwk || 0), 0);
  const netSalesMwk = grossSalesMwk + deliveryChargesMwk - discountsMwk - refundsMwk;
  const cashReceivedMwk = periodValidOrders.reduce((s, o) => s + (o.paidAmountMwk || 0), 0);
  const verifiedPaidMwk = periodValidOrders
    .filter((o) => Boolean(o.paymentVerifiedBy) && (o.paidAmountMwk || 0) > 0)
    .reduce((s, o) => s + (o.paidAmountMwk || 0), 0);
  const unverifiedReportedMwk = Math.max(0, cashReceivedMwk - verifiedPaidMwk);
  const outstandingPaymentsMwk = Math.max(
    0,
    periodValidOrders.reduce((s, o) => s + Math.max(0, o.totalMwk - (o.paidAmountMwk || 0)), 0)
  );

  const paymentMethodBreakdown = new Map<string, { method: string; count: number; totalMwk: number }>();
  for (const order of periodValidOrders) {
    const cur = paymentMethodBreakdown.get(order.paymentMethod) || {
      method: order.paymentMethod,
      count: 0,
      totalMwk: 0,
    };
    cur.count += 1;
    cur.totalMwk += order.totalMwk;
    paymentMethodBreakdown.set(order.paymentMethod, cur);
  }

  let verifiedCostOfGoodsMwk: number | null = 0;
  let itemsWithCostCount = 0;
  let totalItemsCount = 0;
  for (const order of periodValidOrders) {
    for (const item of order.items) {
      totalItemsCount += 1;
      const prod = db.products.find((p) => p.id === item.productId);
      const cost = item.unitCostMwk ?? prod?.unitCostMwk ?? null;
      if (cost !== null) {
        itemsWithCostCount += 1;
        verifiedCostOfGoodsMwk += cost * item.quantity;
      }
    }
  }
  const hasCompleteCostData = totalItemsCount > 0 && itemsWithCostCount === totalItemsCount;
  if (!hasCompleteCostData) verifiedCostOfGoodsMwk = null;

  const periodExpenses = db.expenses.filter(
    (ex) => new Date(`${ex.date}T00:00:00Z`).getTime() >= periodStartMs
  );
  const totalExpensesMwk = periodExpenses.reduce((s, ex) => s + ex.amountMwk, 0);
  const verifiedGrossProfitMwk =
    verifiedCostOfGoodsMwk !== null ? grossSalesMwk - discountsMwk - verifiedCostOfGoodsMwk : null;
  const verifiedGrossMarginPct =
    verifiedGrossProfitMwk !== null && grossSalesMwk > 0
      ? Math.round((verifiedGrossProfitMwk / grossSalesMwk) * 1000) / 10
      : null;
  const estimatedOperatingProfitMwk =
    verifiedGrossProfitMwk !== null && db.expenses.length > 0
      ? verifiedGrossProfitMwk - totalExpensesMwk
      : null;

  // Management Alerts (only real triggered issues, zero noise)
  const alerts: ManagementAlert[] = [];
  const pendingOrders = allOrders.filter((o) => o.status === 'pending');
  if (pendingOrders.length > 0) {
    alerts.push({
      id: 'alert-pending-orders',
      severity: pendingOrders.length >= 3 ? 'high' : 'medium',
      title: `${pendingOrders.length} order(s) awaiting confirmation`,
      whyItMatters:
        'Unconfirmed customer orders or WhatsApp order handoffs need confirmation before Tuesday evening picking and Wednesday dispatch.',
      recommendedAction: 'Review pending orders in Orders and confirm or reply to customers.',
      targetSection: 'orders',
      relatedOrderIds: pendingOrders.map((o) => o.id),
    });
  }

  if (pendingEnquiriesCount > 0) {
    alerts.push({
      id: 'alert-pending-enquiries',
      severity: newEnquiriesCount >= 2 ? 'high' : 'medium',
      title: `${pendingEnquiriesCount} product / custom enquiry(s) awaiting response`,
      whyItMatters:
        'Customers asking about seasonal availability or special production are waiting for Ueli or authorised staff to reply.',
      recommendedAction: 'Open Enquiries to review requests and contact customers directly.',
      targetSection: 'enquiries',
      relatedOrderIds: [],
    });
  }

  const stockRisks = inventoryIntel.filter((i) => i.demandExceedsSupply);
  if (stockRisks.length > 0) {
    alerts.push({
      id: 'alert-stock-risk',
      severity: 'high',
      title: `${stockRisks.length} product(s) face demand vs. supply pressure`,
      whyItMatters:
        stockRisks.map((s) => s.productName).slice(0, 3).join(', ') +
        ' have active recent sales with low or out-of-stock status.',
      recommendedAction: 'Update farm harvest availability or replenish tracked inventory.',
      targetSection: 'inventory',
      relatedOrderIds: [],
    });
  }

  if (lateDeliveriesCount > 0) {
    alerts.push({
      id: 'alert-late-deliveries',
      severity: 'high',
      title: `${lateDeliveriesCount} order(s) past scheduled delivery date`,
      whyItMatters: 'Late deliveries reduce trust with Lilongwe weekly customers.',
      recommendedAction: 'Inspect awaiting dispatch orders in Deliveries and update customers.',
      targetSection: 'deliveries',
      relatedOrderIds: validOrders
        .filter(
          (o) =>
            o.status !== 'delivered' &&
            o.scheduledDeliveryDate &&
            toCatDateKey(new Date().toISOString()) > o.scheduledDeliveryDate
        )
        .map((o) => o.id),
    });
  }

  const overdueCustomers = customers.filter((c) => c.isOverdue);
  if (overdueCustomers.length > 0) {
    alerts.push({
      id: 'alert-overdue-customers',
      severity: 'opportunity',
      title: `${overdueCustomers.length} returning customer(s) overdue for reorder`,
      whyItMatters:
        'Customers who usually reorder regularly have passed 1.5× their typical ordering interval.',
      recommendedAction: 'Share this week’s harvest update or seasonal produce selection.',
      targetSection: 'customers',
      relatedOrderIds: overdueCustomers.flatMap((c) => c.orderIds),
    });
  }

  if (cartAbandonmentRatePct !== null && cartAbandonmentRatePct >= 50 && cartSessions.size >= 3) {
    alerts.push({
      id: 'alert-cart-abandonment',
      severity: 'medium',
      title: `Elevated cart abandonment (${cartAbandonmentRatePct}%)`,
      whyItMatters: `${abandonedCarts} of ${cartSessions.size} basket sessions did not complete checkout.`,
      recommendedAction: 'Review delivery minimums and cutoff notices for Lilongwe areas.',
      targetSection: 'marketing',
      relatedOrderIds: [],
    });
  }

  const risingNotFeatured = productIntel.filter(
    (p) => p.demandTrendLabel === 'Rising' && !p.published === false && p.availability !== 'out_of_stock'
  );
  if (risingNotFeatured.length > 0) {
    alerts.push({
      id: 'alert-rising-demand',
      severity: 'opportunity',
      title: `Rising demand detected in ${risingNotFeatured.length} product(s)`,
      whyItMatters: `${risingNotFeatured[0].productName} has higher order volume in the last 14 days than the prior 14 days.`,
      recommendedAction: 'Consider featuring rising items and securing nursery/harvest supply.',
      targetSection: 'products',
      relatedOrderIds: risingNotFeatured[0].orderIds,
    });
  }

  // Intelligence Engine Structured Insights (6-part grounded cards)
  const insights = buildStructuredInsights({
    db,
    period,
    validOrders,
    productIntel,
    zones,
    customers,
    repeatPurchaseRatePct,
    salesThisMonthMwk,
    salesPrevMonthMwk,
    ordersThisMonthCount: ordersThisMonth.length,
    ordersPrevMonthCount: ordersPrevMonth.length,
    visits,
    checkoutStarts,
    completedFromEvents,
    abandonedCarts,
    cartSessionsCount: cartSessions.size,
    checkoutStartSessionsCount: checkoutStartSessions.size,
  });

  return {
    period,
    overview: {
      salesTodayMwk,
      ordersTodayCount: ordersToday.length,
      salesThisWeekMwk,
      ordersThisWeekCount: ordersThisWeek.length,
      weekComparison: {
        currentValue: salesThisWeekMwk,
        previousValue: salesPrevWeekMwk,
        percentChange: computePctChange(salesThisWeekMwk, salesPrevWeekMwk),
        comparisonNote:
          salesPrevWeekMwk > 0
            ? `vs MWK ${salesPrevWeekMwk.toLocaleString()} prior 7 days`
            : 'No prior 7-day sales baseline yet',
      } satisfies PeriodComparison,
      salesThisMonthMwk,
      ordersThisMonthCount: ordersThisMonth.length,
      monthComparison: {
        currentValue: salesThisMonthMwk,
        previousValue: salesPrevMonthMwk,
        percentChange: computePctChange(salesThisMonthMwk, salesPrevMonthMwk),
        comparisonNote:
          salesPrevMonthMwk > 0
            ? `vs MWK ${salesPrevMonthMwk.toLocaleString()} prior 30 days`
            : 'No prior 30-day sales baseline yet',
      } satisfies PeriodComparison,
      salesYtdMwk,
      ordersYtdCount: ordersYtd.length,
      orderVolumeChangePct: computePctChange(ordersThisMonth.length, ordersPrevMonth.length),
      totalOrders: allOrders.length,
      totalRevenueAllMwk: totalRevenueAll,
      averageOrderValueMwk:
        validOrders.length > 0 ? Math.round(totalRevenueAll / validOrders.length) : 0,
      aovMonthChangePct: computePctChange(aovThisMonth, aovPrevMonth),
      deliveredCount,
      pendingCount,
      readyForPickupCount,
      outForDeliveryCount,
      activePipelineCount,
      cancelledCount,
      confirmedOrdersCount,
      confirmedRevenueMwk,
      whatsappHandoffsCount,
      whatsappPendingCount,
      returningCustomersCount,
      newCustomersCount,
      catalogueSummary: {
        totalPublished: publishedProducts.length,
        availableNowCount,
        onRequestCount,
        seasonalUnavailableCount,
      },
      enquiriesSummary: {
        totalCount: db.enquiries.length,
        newCount: newEnquiriesCount,
        pendingCount: pendingEnquiriesCount,
        productRequestsCount,
      },
    },
    sales: {
      periodRevenueMwk: periodValidOrders.reduce((s, o) => s + o.totalMwk, 0),
      periodOrderCount: periodValidOrders.length,
      periodAovMwk:
        periodValidOrders.length > 0
          ? Math.round(
              periodValidOrders.reduce((s, o) => s + o.totalMwk, 0) /
                periodValidOrders.length
            )
          : 0,
      dailySeries,
      weeklySeries,
      monthlySeries,
      salesByDayOfWeek: dowBuckets,
      salesByHour: hourBuckets,
      revenueByCategory,
      topProducts: [...productIntel]
        .filter((p) => p.unitsSold > 0)
        .sort((a, b) => b.revenueMwk - a.revenueMwk)
        .slice(0, 8),
      slowMovingProducts: [...productIntel]
        .filter((p) => p.published && p.availability !== 'out_of_stock')
        .sort((a, b) => a.unitsSold - b.unitsSold)
        .slice(0, 6),
    },
    productIntelligence: [...productIntel].sort(
      (a, b) => b.opportunityScore - a.opportunityScore
    ),
    customerIntelligence: {
      totalCustomers: customers.length,
      newCustomersCount,
      returningCustomersCount,
      repeatPurchaseRatePct,
      avgCustomerOrderValueMwk:
        customers.length > 0
          ? Math.round(
              customers.reduce((s, c) => s + c.avgOrderValueMwk, 0) / customers.length
            )
          : 0,
      avgOrdersPerCustomer:
        customers.length > 0
          ? Math.round(
              (customers.reduce((s, c) => s + c.orderCount, 0) / customers.length) * 100
            ) / 100
          : 0,
      cohorts,
      customers,
      overdueCustomersCount: overdueCustomers.length,
    },
    marketing: {
      trackingActive: db.analyticsEvents.length > 0,
      totalEventsRecorded: db.analyticsEvents.length,
      funnel: {
        visits,
        productViews,
        catalogueInteractions,
        addToCarts,
        checkoutStarts,
        whatsappCheckouts,
        enquiriesSubmitted,
        ordersCompleted: completedFromEvents,
        abandonedCarts,
        addToCartRatePct,
        checkoutCompletionRatePct,
        conversionRatePct,
        cartAbandonmentRatePct,
      },
      topViewedProducts,
      categoryInterest,
      campaignPerformance,
    },
    deliveries: {
      zones,
      awaitingDispatchCount: validOrders.filter((o) =>
        ['pending', 'confirmed', 'preparing'].includes(o.status)
      ).length,
      dispatchedCount: validOrders.filter((o) => o.status === 'dispatched').length,
      deliveredCount,
      deliveryCompletionRatePct,
      avgFulfilmentHours,
      lateDeliveriesCount,
      workloadByDay: deliveryWorkloadByDay,
    },
    inventory: inventoryIntel,
    financials: {
      grossSalesMwk,
      deliveryChargesMwk,
      discountsMwk,
      refundsMwk,
      netSalesMwk,
      cashReceivedMwk,
      verifiedPaidMwk,
      unverifiedReportedMwk,
      outstandingPaymentsMwk,
      paymentMethodBreakdown: Array.from(paymentMethodBreakdown.values()),
      hasCompleteCostData,
      verifiedCostOfGoodsMwk,
      verifiedGrossProfitMwk,
      verifiedGrossMarginPct,
      totalExpensesMwk,
      estimatedOperatingProfitMwk,
      expenseCount: periodExpenses.length,
    },
    alerts,
    insights,
  };
}

export type ManagementAnalytics = ReturnType<typeof buildManagementAnalytics>;

function buildStructuredInsights(ctx: {
  db: StoreDatabase;
  period: ReportingPeriod;
  validOrders: Order[];
  productIntel: ProductIntelligenceRow[];
  zones: ZoneIntelligenceRow[];
  customers: CustomerIntelligenceRow[];
  repeatPurchaseRatePct: number | null;
  salesThisMonthMwk: number;
  salesPrevMonthMwk: number;
  ordersThisMonthCount: number;
  ordersPrevMonthCount: number;
  visits: number;
  checkoutStarts: number;
  completedFromEvents: number;
  abandonedCarts: number;
  cartSessionsCount: number;
  checkoutStartSessionsCount: number;
}): IntelligenceInsight[] {
  const periodLabel =
    ctx.period === '7d'
      ? 'Last 7 days'
      : ctx.period === '30d'
        ? 'Last 30 days'
        : ctx.period === '90d'
          ? 'Last 90 days'
          : 'All recorded history';

  const topSelling = [...ctx.productIntel]
    .filter((p) => p.unitsSold > 0)
    .sort((a, b) => b.unitsSold - a.unitsSold);
  const topZone = ctx.zones.find((z) => z.totalOrders > 0);
  const losingMomentum = ctx.productIntel.filter((p) => p.demandTrendLabel === 'Declining');
  const priorityCandidates = [...ctx.productIntel]
    .filter((p) => p.opportunityScore > 0)
    .sort((a, b) => b.opportunityScore - a.opportunityScore);

  const insights: IntelligenceInsight[] = [];

  if (topSelling.length === 0) {
    insights.push({
      id: 'ins-sales',
      topic: 'Product Sales Performance',
      observation: 'Insufficient order records exist in the selected period to identify top sellers.',
      evidence: `0 completed or active customer orders found in ${periodLabel.toLowerCase()}.`,
      implication: 'Once customers begin placing orders through the storefront, sales velocity and rankings will populate automatically.',
      recommendedAction: 'Verify featured harvest availability and share the storefront link with Lilongwe customers.',
      confidence: 'Insufficient Data',
      reportingPeriod: periodLabel,
    });
  } else {
    const leader = topSelling[0];
    insights.push({
      id: 'ins-sales',
      topic: 'Leading Product Demand',
      observation: `${leader.productName} is currently the highest-volume item by units sold.`,
      evidence: `${leader.unitsSold} unit(s) ordered across ${leader.orderCount} order(s), generating MWK ${leader.revenueMwk.toLocaleString()}.`,
      implication: 'Keeping this item consistently stocked and visible supports overall basket conversion.',
      recommendedAction:
        leader.availability === 'out_of_stock'
          ? 'Prioritise harvest or nursery replenishment immediately — demand is active while marked out of stock.'
          : 'Ensure Wednesday harvest allocation covers current weekly run rate.',
      confidence: leader.orderCount >= 3 ? 'High' : 'Medium',
      reportingPeriod: periodLabel,
    });
  }

  if (losingMomentum.length > 0) {
    const item = losingMomentum[0];
    insights.push({
      id: 'ins-momentum',
      topic: 'Products Losing Momentum',
      observation: `${item.productName} recorded lower unit demand over the last 14 days compared with the previous 14 days.`,
      evidence: `Demand changed by ${item.demandChangePct}% across consecutive 14-day windows.`,
      implication: 'This may reflect seasonal harvest shift, lower storefront visibility, or buyer fatigue.',
      recommendedAction: 'Check product photography, seasonal status, or bundle positioning.',
      confidence: 'Medium',
      reportingPeriod: 'Last 14 days vs prior 14 days',
    });
  }

  if (topZone) {
    insights.push({
      id: 'ins-zone',
      topic: 'Delivery Zone Concentration',
      observation: `${topZone.areaName} currently generates the highest order volume.`,
      evidence: `${topZone.totalOrders} order(s) totaling MWK ${topZone.revenueMwk.toLocaleString()} (${topZone.awaitingDispatch} awaiting dispatch).`,
      implication: 'Route planning and driver capacity should prioritise reliability on this corridor.',
      recommendedAction: 'Confirm Wednesday morning drop sequencing for this zone before Tuesday evening cutoff.',
      confidence: topZone.totalOrders >= 3 ? 'High' : 'Medium',
      reportingPeriod: 'All recorded deliveries',
    });
  }

  if (ctx.salesPrevMonthMwk > 0) {
    const pct = computePctChange(ctx.salesThisMonthMwk, ctx.salesPrevMonthMwk);
    insights.push({
      id: 'ins-mom',
      topic: 'Month-over-Month Trajectory',
      observation:
        pct !== null && pct >= 0
          ? `Revenue over the last 30 days is up ${pct}% compared with the prior 30-day window.`
          : `Revenue over the last 30 days is down ${Math.abs(pct ?? 0)}% compared with the prior 30-day window.`,
      evidence: `Current 30d: MWK ${ctx.salesThisMonthMwk.toLocaleString()} (${ctx.ordersThisMonthCount} orders) vs Prior 30d: MWK ${ctx.salesPrevMonthMwk.toLocaleString()} (${ctx.ordersPrevMonthCount} orders).`,
      implication: 'Track whether order volume or average basket size drove the change.',
      recommendedAction: 'Inspect Sales Intelligence daily trend and category breakdown for the main driver.',
      confidence: ctx.ordersThisMonthCount >= 5 ? 'High' : 'Medium',
      reportingPeriod: 'Last 30 days vs prior 30 days',
    });
  } else {
    insights.push({
      id: 'ins-mom',
      topic: 'Month-over-Month Comparison',
      observation: 'Insufficient historical baseline exists for a 30-day period comparison.',
      evidence: `Current 30d has ${ctx.ordersThisMonthCount} order(s) (MWK ${ctx.salesThisMonthMwk.toLocaleString()}); prior 30d has 0 orders.`,
      implication: 'Period-over-period comparisons require at least two consecutive 30-day windows of live order data.',
      recommendedAction: 'Continue recording live orders; comparison metrics activate automatically once prior-period records exist.',
      confidence: 'Insufficient Data',
      reportingPeriod: 'Last 30 days',
    });
  }

  if (ctx.cartSessionsCount > 0) {
    const abandonPct = Math.round((ctx.abandonedCarts / ctx.cartSessionsCount) * 1000) / 10;
    insights.push({
      id: 'ins-funnel',
      topic: 'Checkout & Cart Conversion',
      observation: `${ctx.abandonedCarts} of ${ctx.cartSessionsCount} tracked basket session(s) (${abandonPct}%) did not complete checkout.`,
      evidence: `${ctx.visits} visit(s) → ${ctx.cartSessionsCount} basket session(s) → ${ctx.checkoutStartSessionsCount} checkout start(s) → ${ctx.completedFromEvents} completed order(s).`,
      implication:
        ctx.checkoutStartSessionsCount > ctx.completedFromEvents
          ? 'Drop-off occurs during delivery area selection, minimum-order check, or cutoff confirmation.'
          : 'Visitors add items to explore pricing before committing to a Wednesday delivery.',
      recommendedAction: 'Review minimum order thresholds and clarity of farm pickup option in Cart.',
      confidence: ctx.cartSessionsCount >= 5 ? 'High' : 'Medium',
      reportingPeriod: periodLabel,
    });
  }

  if (priorityCandidates.length > 0 && ctx.repeatPurchaseRatePct !== null) {
    const pick = priorityCandidates[0];
    insights.push({
      id: 'ins-priority',
      topic: 'Product Prioritisation & Retention',
      observation: `${pick.productName} ranks #1 in Triple F’s product opportunity index, while overall repeat purchase rate is ${ctx.repeatPurchaseRatePct}%.`,
      evidence: `${pick.opportunityReason}. ${ctx.customers.filter((c) => c.isReturning).length} returning customer(s) out of ${ctx.customers.length} total.`,
      implication: 'Highlighting high-repeat staples and seasonal products encourages weekly recurring orders.',
      recommendedAction: 'Feature top repeat items in weekly market communications and keep availability accurate.',
      confidence: ctx.customers.length >= 4 ? 'High' : 'Medium',
      reportingPeriod: periodLabel,
    });
  }

  return insights;
}

export function answerBusinessQuestion(
  db: StoreDatabase,
  rawQuestion: string
): IntelligenceInsight {
  const q = rawQuestion.trim().toLowerCase();
  const analytics = buildManagementAnalytics(db, '30d');
  const analytics7d = buildManagementAnalytics(db, '7d');

  if (q.includes('best') || q.includes('selling') || q.includes('top product')) {
    const top = analytics7d.sales.topProducts[0] || analytics.sales.topProducts[0];
    const is7d = analytics7d.sales.topProducts.length > 0;
    if (!top) {
      return {
        id: 'qa-best',
        topic: 'Best-Selling Products',
        observation: 'There are not enough recorded sales yet to identify a best-selling product.',
        evidence: '0 non-cancelled orders containing product line items exist in the database.',
        implication: 'Product rankings require live customer orders.',
        recommendedAction: 'Encourage customers to place orders via the storefront checkout.',
        confidence: 'Insufficient Data',
        reportingPeriod: 'Last 7 & 30 days',
      };
    }
    const listText = (is7d ? analytics7d.sales.topProducts : analytics.sales.topProducts)
      .slice(0, 3)
      .map((p) => `${p.productName} (${p.unitsSold} units, MWK ${p.revenueMwk.toLocaleString()})`)
      .join('; ');
    return {
      id: 'qa-best',
      topic: 'Best-Selling Products',
      observation: `${top.productName} leads product sales${is7d ? ' this week' : ' over the last 30 days'}.`,
      evidence: `Top items: ${listText}.`,
      implication: 'These items drive core customer demand and basket value.',
      recommendedAction: 'Maintain reliable harvest supply and clear availability indicators for these products.',
      confidence: top.orderCount >= 3 ? 'High' : 'Medium',
      reportingPeriod: is7d ? 'Last 7 days' : 'Last 30 days',
    };
  }

  if (q.includes('losing') || q.includes('slow') || q.includes('declin') || q.includes('momentum')) {
    const declining = analytics.productIntelligence.filter(
      (p) => p.demandTrendLabel === 'Declining'
    );
    const zeroOrders = analytics.productIntelligence.filter((p) => p.unitsSold === 0);
    if (declining.length > 0) {
      return {
        id: 'qa-slow',
        topic: 'Products Losing Momentum',
        observation: `${declining.length} product(s) show declining demand over the past 14 days.`,
        evidence: declining
          .slice(0, 3)
          .map((p) => `${p.productName} (${p.demandChangePct}% vs prior 14d)`)
          .join(', '),
        implication: 'Seasonal shifts or low visibility may be reducing order frequency.',
        recommendedAction: 'Confirm whether these crops are in season; unpublish or mark seasonal if harvest has paused.',
        confidence: 'Medium',
        reportingPeriod: 'Last 14 days vs prior 14 days',
      };
    }
    return {
      id: 'qa-slow',
      topic: 'Slow-Moving Catalogue Items',
      observation:
        zeroOrders.length > 0
          ? `${zeroOrders.length} product(s) recorded 0 units sold in the last 30 days.`
          : 'No products currently show a measurable downward trend in the last 14 days.',
      evidence:
        zeroOrders.length > 0
          ? `Items with 0 orders: ${zeroOrders.slice(0, 4).map((p) => p.productName).join(', ')}.`
          : 'Insufficient consecutive 14-day comparison history for decline detection.',
      implication: 'Unordered items may need clearer descriptions, seasonal featuring, or bundle promotion.',
      recommendedAction: 'Review slow-moving items in Products & Sales and feature seasonal produce where stock is abundant.',
      confidence: analytics.overview.totalOrders >= 3 ? 'Medium' : 'Insufficient Data',
      reportingPeriod: 'Last 30 days',
    };
  }

  if (q.includes('zone') || q.includes('area') || q.includes('deliver') || q.includes('where')) {
    const activeZones = analytics.deliveries.zones.filter((z) => z.totalOrders > 0);
    if (activeZones.length === 0) {
      return {
        id: 'qa-zone',
        topic: 'Orders by Delivery Zone',
        observation: 'No delivery zone demand has been recorded yet.',
        evidence: '0 non-cancelled orders exist across Lilongwe areas and farm pickup.',
        implication: 'Zone demand distribution will calculate automatically as orders arrive.',
        recommendedAction: 'Verify active Wednesday delivery areas and fees in Deliveries.',
        confidence: 'Insufficient Data',
        reportingPeriod: 'All time',
      };
    }
    return {
      id: 'qa-zone',
      topic: 'Top Delivery Zones',
      observation: `${activeZones[0].areaName} generates the most orders (${activeZones[0].totalOrders} order(s)).`,
      evidence: activeZones
        .slice(0, 4)
        .map((z) => `${z.areaName}: ${z.totalOrders} orders (MWK ${z.revenueMwk.toLocaleString()})`)
        .join(' · '),
      implication: 'Highest customer density is concentrated along this Wednesday delivery corridor.',
      recommendedAction: 'Ensure vehicle capacity and route timing accommodate these priority areas.',
      confidence: activeZones[0].totalOrders >= 3 ? 'High' : 'Medium',
      reportingPeriod: 'All recorded orders',
    };
  }

  if (q.includes('retention') || q.includes('repeat') || q.includes('customer')) {
    const ci = analytics.customerIntelligence;
    if (ci.totalCustomers === 0) {
      return {
        id: 'qa-cust',
        topic: 'Customer Retention',
        observation: 'No customer purchase history has been recorded yet.',
        evidence: '0 unique customer phone records found in order history.',
        implication: 'Retention and cohort metrics require completed customer orders.',
        recommendedAction: 'Check back once customers place initial and repeat orders.',
        confidence: 'Insufficient Data',
        reportingPeriod: 'All time',
      };
    }
    return {
      id: 'qa-cust',
      topic: 'Customer Retention',
      observation: `${ci.returningCustomersCount} of ${ci.totalCustomers} customer(s) are returning buyers (${ci.repeatPurchaseRatePct}% repeat rate).`,
      evidence: `Average order value per customer: MWK ${ci.avgCustomerOrderValueMwk.toLocaleString()} · Average orders/customer: ${ci.avgOrdersPerCustomer} · Overdue returning buyers: ${ci.overdueCustomersCount}.`,
      implication:
        ci.overdueCustomersCount > 0
          ? 'Several returning buyers have passed their typical ordering interval.'
          : 'Customers who reorder demonstrate recurring trust in Triple F quality.',
      recommendedAction:
        ci.overdueCustomersCount > 0
          ? 'Inspect overdue customers in Customer Intelligence and send a weekly harvest reminder.'
          : 'Keep Wednesday delivery reliability high to grow repeat ordering.',
      confidence: ci.totalCustomers >= 4 ? 'High' : 'Medium',
      reportingPeriod: 'All recorded customers',
    };
  }

  if (q.includes('abandon') || q.includes('funnel') || q.includes('cart') || q.includes('conversion')) {
    const f = analytics.marketing.funnel;
    if (!analytics.marketing.trackingActive) {
      return {
        id: 'qa-funnel',
        topic: 'Cart & Conversion Funnel',
        observation: 'No storefront session events have been captured yet.',
        evidence: '0 visits, product views, add-to-cart, or checkout-start events recorded.',
        implication: 'First-party event tracking activates live as visitors browse the public storefront.',
        recommendedAction: 'Open the public storefront and browse/add items to confirm live funnel collection.',
        confidence: 'Insufficient Data',
        reportingPeriod: 'Last 30 days',
      };
    }
    return {
      id: 'qa-funnel',
      topic: 'Checkout & Cart Abandonment',
      observation: `Tracked conversion rate is ${f.conversionRatePct ?? 0}% with ${f.abandonedCarts} abandoned basket session(s).`,
      evidence: `${f.visits} visit(s) → ${f.productViews} product view(s) → ${f.addToCarts} add-to-cart event(s) → ${f.checkoutStarts} checkout start(s) → ${f.ordersCompleted} completed order(s).`,
      implication:
        f.checkoutStarts > f.ordersCompleted
          ? 'Visitors are reaching checkout but stopping before final confirmation (for example post-cutoff Wednesday scheduling or WhatsApp confirmation friction).'
          : 'Most drop-off occurs between browsing products and initiating checkout.',
      recommendedAction: 'Monitor post-cutoff Wednesday notices and mobile basket clarity across Lilongwe areas.',
      confidence: f.visits >= 10 ? 'High' : 'Medium',
      reportingPeriod: 'Last 30 days',
    };
  }

  if (q.includes('month') || q.includes('compare') || q.includes('revenue')) {
    const ov = analytics.overview;
    return {
      id: 'qa-mom',
      topic: 'Monthly Revenue Comparison',
      observation:
        ov.monthComparison.percentChange !== null
          ? `Sales this 30-day period changed by ${ov.monthComparison.percentChange}% vs the previous 30 days.`
          : 'No prior 30-day sales baseline exists yet for a percentage comparison.',
      evidence: `Last 30 days: MWK ${ov.salesThisMonthMwk.toLocaleString()} across ${ov.ordersThisMonthCount} order(s). Prior 30 days: MWK ${ov.monthComparison.previousValue.toLocaleString()}.`,
      implication: 'A valid period-over-period comparison is only reported when prior-period records exist.',
      recommendedAction: 'Monitor weekly revenue trends in the Sales section.',
      confidence: ov.monthComparison.previousValue > 0 ? 'High' : 'Insufficient Data',
      reportingPeriod: 'Last 30 days vs prior 30 days',
    };
  }

  if (q.includes('priorit') || q.includes('opportun')) {
    const topOpp = analytics.productIntelligence[0];
    if (!topOpp) {
      return {
        id: 'qa-prio',
        topic: 'Product Prioritisation',
        observation: 'No products found in catalogue.',
        evidence: '0 products configured.',
        implication: 'Add farm products to evaluate priorities.',
        recommendedAction: 'Add products in the Products manager.',
        confidence: 'Insufficient Data',
        reportingPeriod: 'Current catalogue',
      };
    }
    return {
      id: 'qa-prio',
      topic: 'Product Prioritisation',
      observation: `${topOpp.productName} ranks highest on Triple F’s product opportunity index.`,
      evidence: `${topOpp.unitsSold} units sold · MWK ${topOpp.revenueMwk.toLocaleString()} revenue · ${topOpp.opportunityReason}.`,
      implication: 'Focusing harvest availability and visibility on high-opportunity items increases order fulfillment reliability.',
      recommendedAction: 'Keep this product featured when in stock and monitor inventory thresholds.',
      confidence: topOpp.unitsSold > 0 ? 'Medium' : 'Insufficient Data',
      reportingPeriod: 'Last 30 days',
    };
  }

  // Operational problems / default comprehensive summary
  const highAlerts = analytics.alerts;
  return {
    id: 'qa-ops',
    topic: 'Operational Attention Summary',
    observation:
      highAlerts.length > 0
        ? `${highAlerts.length} operational item(s) currently need management attention.`
        : 'No urgent operational bottlenecks are flagged right now.',
    evidence:
      highAlerts.length > 0
        ? highAlerts.map((a) => a.title).join(' · ')
        : `${analytics.overview.pendingCount} pending orders, ${analytics.deliveries.lateDeliveriesCount} late deliveries, ${analytics.inventory.filter((i) => i.demandExceedsSupply).length} stock pressure items.`,
    implication:
      highAlerts.length > 0
        ? 'Resolving pending confirmations and stock mismatches before Tuesday cutoff protects Wednesday delivery quality.'
        : 'Current operations are running cleanly within configured limits.',
    recommendedAction:
      highAlerts.length > 0
        ? highAlerts[0].recommendedAction
        : 'Continue monitoring Wednesday delivery workload and customer feedback.',
    confidence: analytics.overview.totalOrders > 0 ? 'High' : 'Medium',
    reportingPeriod: 'Live operational snapshot',
  };
}

export async function buildOmegaLabReport(
  db: StoreDatabase,
  analytics: ReturnType<typeof buildManagementAnalytics>
): Promise<OmegaLabReport> {
  const acquisition = buildAcquisitionReport(db);
  const discovery = buildDiscoveryReport(db);
  const conversion = buildConversionReport(db);
  const retention = buildRetentionReport(db, analytics.customerIntelligence.customers);
  const agriculture = await buildAgricultureReport(db);
  const operations = buildOperationsReport(db);
  const algorithmRegistry = buildAlgorithmRegistry(db);

  const dailyBriefing = buildDailyExecutiveBriefing({
    dailySeries: analytics.sales.dailySeries,
    pendingCount: analytics.overview.pendingCount,
    confirmedRevenueMwk: analytics.overview.confirmedRevenueMwk,
    whatsappHandoffsCount: analytics.overview.whatsappHandoffsCount,
    enquiriesPendingCount: analytics.overview.enquiriesSummary.pendingCount,
    totalActiveWaitlist: agriculture.totalActiveWaitlist,
    zeroResultCount: discovery.zeroResultQueries.length,
    overdueCustomersCount: analytics.customerIntelligence.overdueCustomersCount,
    weatherAdvisory: agriculture.weather.farmAdvisory,
  });

  const pulse = buildPulseOrchestrator(db, analytics);

  return {
    generatedAt: new Date().toISOString(),
    intelligenceConfig: db.intelligenceConfig,
    dailyBriefing,
    acquisition,
    discovery,
    conversion,
    retention,
    agriculture,
    operations,
    algorithmRegistry,
    pulseActions: pulse.pulseActions,
    dataQualityFlags: pulse.dataQualityFlags,
  };
}

export async function askOmegaBusinessQuestion(
  db: StoreDatabase,
  rawQuestion: string
): Promise<IntelligenceInsight> {
  const analytics = buildManagementAnalytics(db, '30d');
  const omegaLab = await buildOmegaLabReport(db, analytics);

  const compactSnapshot = {
    overview: analytics.overview,
    topProducts: analytics.sales.topProducts.slice(0, 6).map((p) => ({
      name: p.productName,
      units: p.unitsSold,
      revenueMwk: p.revenueMwk,
      trend: p.demandTrendLabel,
    })),
    slowMovingCount: analytics.sales.slowMovingProducts.length,
    customerIntelligence: {
      totalCustomers: analytics.customerIntelligence.totalCustomers,
      returningCustomersCount: analytics.customerIntelligence.returningCustomersCount,
      repeatPurchaseRatePct: analytics.customerIntelligence.repeatPurchaseRatePct,
      overdueCustomersCount: analytics.customerIntelligence.overdueCustomersCount,
    },
    funnel: analytics.marketing.funnel,
    financials: analytics.financials,
    zones: analytics.deliveries.zones.filter((z) => z.totalOrders > 0),
    waitlistCount: omegaLab.agriculture.totalActiveWaitlist,
    zeroResultSearches: omegaLab.discovery.zeroResultQueries.slice(0, 5),
    weatherStatus: omegaLab.agriculture.weather.status,
    weatherAdvisory: omegaLab.agriculture.weather.farmAdvisory,
    dailyBriefing: omegaLab.dailyBriefing,
    alerts: analytics.alerts.map((a) => ({ severity: a.severity, title: a.title })),
  };

  if (db.featureFlags?.geminiAnalyst === false) {
    return {
      ...answerBusinessQuestion(db, rawQuestion),
      analysisMode: 'deterministic',
      fallbackReason: 'Gemini Executive Analyst paused via Platform Control kill switch; served deterministic result.',
    };
  }

  return askGroundedAnalyst({
    question: rawQuestion,
    analyticsSummary: compactSnapshot,
    fallbackAnswer: () => answerBusinessQuestion(db, rawQuestion),
  });
}
