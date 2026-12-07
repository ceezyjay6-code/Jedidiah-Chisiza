import { normalizePhone } from '../store.ts';
import type { ManagementAnalytics } from '../intelligence.ts';
import type { PulseActionItem, StoreDatabase } from '../types.ts';

export interface DataQualityFlag {
  id: string;
  severity: 'high' | 'medium';
  message: string;
  affectedCount: number;
  remediationAction: string;
}

export function buildPulseOrchestrator(
  db: StoreDatabase,
  analytics: ManagementAnalytics
): {
  pulseActions: PulseActionItem[];
  dataQualityFlags: DataQualityFlag[];
} {
  const states = db.pulseActionStates || {};
  const dataQualityFlags: DataQualityFlag[] = [];
  const actions: PulseActionItem[] = [];

  const getApprovalState = (id: string): PulseActionItem['approvalState'] => {
    return states[id]?.status || 'proposed';
  };

  // Data Quality 1: Missing unit cost (COGS)
  const publishedProducts = db.products.filter((p) => p.published);
  const missingCostCount = publishedProducts.filter((p) => p.unitCostMwk === null).length;
  if (missingCostCount > 0) {
    dataQualityFlags.push({
      id: 'dq-missing-cogs',
      severity: 'medium',
      message: `${missingCostCount} published catalogue product(s) do not have a verified unit cost (COGS) recorded yet.`,
      affectedCount: missingCostCount,
      remediationAction:
        'Stage a supplier invoice in the Farm Inbox or enter unitCostMwk in Catalogue Studio to unlock full gross margin tracking.',
    });
  }

  // Data Quality 2: Unverified payment records on delivered orders
  const unverifiedDelivered = db.orders.filter(
    (o) => o.status === 'delivered' && !o.paymentVerifiedBy
  );
  if (unverifiedDelivered.length > 0) {
    dataQualityFlags.push({
      id: 'dq-unverified-payments',
      severity: 'high',
      message: `${unverifiedDelivered.length} delivered order(s) lack explicit payment verification.`,
      affectedCount: unverifiedDelivered.length,
      remediationAction:
        'Reconcile Airtel Money, TNM Mpamba, or cash-on-delivery receipts inside Orders before counting revenue as verified cash.',
    });
  }

  // Data Quality 3: Phone formatting normalization summary
  const phoneVariants = new Set(db.orders.map((o) => o.customerPhone.trim())).size;
  const canonicalPhones = new Set(db.orders.map((o) => normalizePhone(o.customerPhone)).filter(Boolean)).size;
  if (phoneVariants > canonicalPhones) {
    dataQualityFlags.push({
      id: 'dq-phone-variants',
      severity: 'medium',
      message: `${phoneVariants - canonicalPhones} duplicate Malawi phone formatting variant(s) automatically unified via canonical +265 matching.`,
      affectedCount: phoneVariants - canonicalPhones,
      remediationAction: 'Customer CRM intelligence already merges local 09x/08x and +265 formats cleanly.',
    });
  }

  // Action 1: Pending orders before Tuesday cutoff
  const pendingOrders = db.orders.filter((o) => o.status === 'pending');
  if (pendingOrders.length > 0) {
    const pendingValue = pendingOrders.reduce((s, o) => s + o.totalMwk, 0);
    const id = 'pulse-confirm-pending-orders';
    actions.push({
      id,
      title: `Confirm ${pendingOrders.length} pending order(s) before harvest packing`,
      detected: `${pendingOrders.length} order(s) totalling MWK ${pendingValue.toLocaleString()} remain in Pending status.`,
      whyItMatters:
        'Unconfirmed baskets risk missing Tuesday 14:00 CAT picking allocations and Wednesday delivery runs.',
      evidenceWindow: 'Live order queue',
      confidence: 'High',
      estimatedImpact: `Protects MWK ${pendingValue.toLocaleString()} in active customer demand`,
      recommendedAction:
        'Review items, verify availability, and move orders to Confirmed in the Orders pipeline.',
      responsibleRole: 'operations_staff',
      approvalRequired: false,
      outcomeMeasurement: 'All pending orders moved to confirmed/preparing before cutoff.',
      approvalState: getApprovalState(id),
      targetSection: 'orders',
      relatedOrderIds: pendingOrders.map((o) => o.id),
      category: 'delivery',
    });
  }

  // Action 2: Unverified delivered payments
  if (unverifiedDelivered.length > 0) {
    const unverifiedTotal = unverifiedDelivered.reduce((s, o) => s + o.totalMwk, 0);
    const id = 'pulse-reconcile-delivered-payments';
    actions.push({
      id,
      title: `Verify payment receipt for ${unverifiedDelivered.length} delivered order(s)`,
      detected: `${unverifiedDelivered.length} order(s) marked delivered have not been reconciled with paymentVerifiedBy.`,
      whyItMatters:
        'Separating delivery completion from verified cash receipt prevents overstated cash-in-hand reporting.',
      evidenceWindow: 'All historical & active deliveries',
      confidence: 'High',
      estimatedImpact: `Clarifies MWK ${unverifiedTotal.toLocaleString()} in unverified vs collected cash`,
      recommendedAction:
        'Match driver cash return or mobile-money reference and tick Verify Payment in Orders.',
      responsibleRole: 'manager',
      approvalRequired: true,
      outcomeMeasurement: 'Verified paid MWK equals actual collected bank/cash/mobile money.',
      approvalState: getApprovalState(id),
      targetSection: 'orders',
      relatedOrderIds: unverifiedDelivered.map((o) => o.id),
      category: 'finance',
    });
  }

  // Action 3: Restock / Nursery Waitlist Pressure
  const activeWaitlists = db.productFollows.filter((f) => f.status === 'active');
  const stockRisks = analytics.inventory.filter((i) => i.demandExceedsSupply);
  if (stockRisks.length > 0 || activeWaitlists.length > 0) {
    const id = 'pulse-stock-waitlist-replenish';
    actions.push({
      id,
      title: `Address supply pressure on ${stockRisks.length} item(s) & ${activeWaitlists.length} waitlist request(s)`,
      detected: `${stockRisks.map((s) => s.productName).slice(0, 3).join(', ') || 'Seasonal crops'} show active demand exceeding tracked inventory.`,
      whyItMatters:
        'Out-of-stock top performers lose immediate Wednesday basket revenue unless replenished or offered via grower supply.',
      evidenceWindow: 'Trailing 30 days + live waitlist',
      confidence: stockRisks.length > 0 ? 'High' : 'Medium',
      estimatedImpact: 'Recovers blocked weekly basket additions across popular categories',
      recommendedAction:
        'Update harvested stock counts in Inventory or assign grower production intake.',
      responsibleRole: 'catalogue_staff',
      approvalRequired: false,
      outcomeMeasurement: 'Stockout rate decreases and waitlist contacts are notified.',
      approvalState: getApprovalState(id),
      targetSection: 'inventory',
      relatedOrderIds: [],
      category: 'stock',
    });
  }

  // Action 4: Consent-aware winback for overdue returning buyers
  const optedInPhones = new Set(
    (db.customerConsents || [])
      .filter((c) => c.marketingOptIn && !c.optedOutAt)
      .map((c) => c.phoneKey)
  );
  const optedOutPhones = new Set(
    (db.customerConsents || [])
      .filter((c) => !c.marketingOptIn || Boolean(c.optedOutAt))
      .map((c) => c.phoneKey)
  );
  const eligibleOverdue = analytics.customerIntelligence.customers.filter((c) => {
    if (!c.isOverdue) return false;
    const norm = normalizePhone(c.phone);
    if (optedOutPhones.has(norm)) return false;
    return optedInPhones.has(norm);
  });

  if (eligibleOverdue.length > 0) {
    const id = 'pulse-consented-winback';
    actions.push({
      id,
      title: `Prepare consented WhatsApp harvest note for ${eligibleOverdue.length} overdue buyer(s)`,
      detected: `${eligibleOverdue.length} explicitly opted-in returning buyer(s) passed 1.5x their personal reorder cadence.`,
      whyItMatters:
        'Targeted harvest reminders strictly to opted-in customers boost weekly retention without spamming non-consenting shoppers.',
      evidenceWindow: 'Customer reorder interval model',
      confidence: 'Medium',
      estimatedImpact: `Re-engages ~MWK ${eligibleOverdue.reduce((s, c) => s + c.avgOrderValueMwk, 0).toLocaleString()} expected basket value`,
      recommendedAction:
        'Open Customers → Consented Outreach to draft and review personalised WhatsApp dispatches.',
      responsibleRole: 'manager',
      approvalRequired: true,
      outcomeMeasurement: 'Subsequent order rate from drafted contacts within 14 days.',
      approvalState: getApprovalState(id),
      targetSection: 'customers',
      relatedOrderIds: eligibleOverdue.flatMap((c) => c.orderIds),
      category: 'retention',
    });
  }

  // Action 5: Staged Inbox Imports awaiting review
  const stagedImports = (db.documentImports || []).filter((d) => d.status === 'staged');
  if (stagedImports.length > 0) {
    const id = 'pulse-review-staged-inbox';
    actions.push({
      id,
      title: `Review ${stagedImports.length} staged Farm Inbox import(s)`,
      detected: `${stagedImports.length} uploaded document(s) have staged price, cost, or expense diffs waiting for human verification.`,
      whyItMatters:
        'Keeping supplier costs and weekly harvest availability synced prevents stale catalogue prices and blind margins.',
      evidenceWindow: 'Current Farm Inbox queue',
      confidence: 'High',
      estimatedImpact: 'Reduces manual spreadsheet entry while preserving 100% owner control',
      recommendedAction: 'Inspect diff rows and click Apply Approved Actions in Farm Inbox.',
      responsibleRole: 'owner',
      approvalRequired: true,
      outcomeMeasurement: 'Zero unreviewed staged imports remaining.',
      approvalState: getApprovalState(id),
      targetSection: 'inbox',
      relatedOrderIds: [],
      category: 'data_quality',
    });
  }

  return { pulseActions: actions, dataQualityFlags };
}
