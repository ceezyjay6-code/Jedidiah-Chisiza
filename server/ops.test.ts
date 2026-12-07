import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import {
  assignExperimentVariant,
  awardOrderLoyaltyPoints,
  createOrGetReferralCode,
  getStorefrontGrowthSignals,
  recordExperimentEvent,
  validateReferralCode,
} from './experiments.ts';
import {
  buildMonthlyServiceReport,
  evaluatePlatformHealthAndAlerts,
  getIntegrationStatuses,
  raiseOperatorAlert,
  runScheduledJob,
} from './ops.ts';
import {
  createTimestampedBackup,
  hydrateDatabase,
  restoreFromVerifiedBackup,
  testBackupRestoreInStaging,
  verifyBackupIntegrity,
} from './store.ts';
import type { Order, Product, StoreDatabase } from './types.ts';

function makeOrder(id: string, areaId: string, phone = '+265999123456', totalMwk = 15000): Order {
  const now = new Date().toISOString();
  return {
    id,
    reference: `TF-2026-${id}`,
    customerName: 'Chisomo',
    customerPhone: phone,
    deliveryMethod: 'delivery',
    deliveryAreaId: areaId,
    deliveryAreaName: 'Area 47',
    deliveryAddress: 'Plot 12, Sector 4',
    deliveryInstructions: '',
    preferredDeliveryWindow: 'Wednesday morning',
    scheduledCycleNote: 'Wednesday',
    scheduledDeliveryDate: now.slice(0, 10),
    isNextCycleOrder: false,
    items: [
      {
        productId: 'prod-kale',
        productName: 'Organic Kale',
        categoryId: 'cat-veg',
        unit: '1 bunch',
        unitPriceMwk: totalMwk,
        unitCostMwk: 7500,
        quantity: 1,
        lineTotalMwk: totalMwk,
      },
    ],
    subtotalMwk: totalMwk,
    deliveryFeeMwk: 0,
    discountMwk: 0,
    refundedMwk: 0,
    totalMwk,
    paymentStatus: 'unpaid',
    paymentMethod: 'cash_on_delivery',
    paidAmountMwk: 0,
    campaignCode: '',
    assignedDriver: '',
    status: 'delivered',
    statusHistory: [],
    adminNotes: '',
    dispatchedAt: now,
    deliveredAt: now,
    createdAt: now,
    updatedAt: now,
  };
}

function makeFixtureDb(): StoreDatabase {
  const now = new Date().toISOString();
  const product: Product = {
    id: 'prod-kale',
    name: 'Organic Kale',
    categoryId: 'cat-veg',
    productKind: 'vegetable',
    priceMwk: 2500,
    unitCostMwk: 1200,
    unit: '1 bunch',
    description: 'Fresh organic kale harvested in Lilongwe',
    growingNotes: 'Irrigated bed 4',
    imageUrl: '/assets/kale.jpg',
    availability: 'available',
    stockQuantity: 3,
    onDemand: false,
    featured: true,
    seasonal: false,
    published: true,
    foodBoxEligible: true,
    isNewArrival: false,
    aliases: ['kale'],
    availabilityHistory: [],
    createdAt: now,
    updatedAt: now,
  };

  return hydrateDatabase({
    categories: [
      {
        id: 'cat-veg',
        name: 'Vegetables & Herbs',
        slug: 'vegetables-herbs',
        description: 'Fresh vegetables',
        sortOrder: 1,
        active: true,
      },
    ],
    products: [product],
    deliveryConfig: {
      scheduleSummary: 'Wednesdays · Free delivery',
      deliveryDays: ['Wednesday'],
      cutoffDayLabel: 'Tuesday',
      cutoffHourLocal: 14,
      cutoffMinuteLocal: 0,
      vehicleDispatched: false,
      allowNextCycleQueueing: true,
      nextDeliveryDateText: 'Wednesday',
      dispatchedNotice: 'Out for delivery',
      pickupAvailable: true,
      pickupLocation: 'Airwing Old Airport',
      pickupFeeMwk: 0,
      whatsappNumber: '+265984892224',
      areas: [
        {
          id: 'area-47',
          name: 'Area 47',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Wednesday morning',
        },
      ],
      updatedAt: now,
    },
    orders: [],
    enquiries: [],
    feedbacks: [],
    productFollows: [],
    analyticsEvents: [],
    campaigns: [],
    expenses: [],
    auditLogs: [],
  });
}

describe('THE ROOM backups, integrity, staging dry-run, and atomic restore', () => {
  it('creates SHA-256 backup, detects corruption, passes staging test, and restores safely', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'triplef-ops-test-'));
    const backupsDir = path.join(tmp, 'backups');
    const storePath = path.join(tmp, 'store.json');
    const rollingPath = path.join(tmp, 'store.backup.json');
    try {
      const db = makeFixtureDb();
      const bak = createTimestampedBackup(db, {
        reason: 'unit_test_snapshot',
        createdBy: 'Ops Test',
        backupsDir,
      });
      assert.equal(bak.integrityStatus, 'valid');
      assert.equal(verifyBackupIntegrity(db, bak.id, backupsDir).ok, true);

      const staged = testBackupRestoreInStaging(db, bak.id, backupsDir);
      assert.equal(staged.ok, true);
      assert.equal(staged.record?.lastRestoreTestStatus, 'passed');

      // Mutate store after snapshot, restore back, and confirm safety backup created
      db.products[0].priceMwk = 9999;
      const restored = restoreFromVerifiedBackup(
        db,
        bak.id,
        { id: 'op-1', name: 'Operator', role: 'operator' },
        'Recover clean price',
        backupsDir,
        storePath,
        rollingPath
      );
      assert.equal(restored.ok, true);
      assert.ok(restored.safetyBackup);
      assert.equal(restored.restoredDb?.products[0].priceMwk, 2500);

      // Corrupt backup file on disk and confirm integrity check flags corrupt
      const bakFile = path.join(backupsDir, bak.fileName);
      fs.writeFileSync(bakFile, '{"corrupted":true}', 'utf-8');
      const corruptCheck = verifyBackupIntegrity(db, bak.id, backupsDir);
      assert.equal(corruptCheck.ok, false);
      assert.equal(corruptCheck.record?.integrityStatus, 'corrupt');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('Alert deduplication, scheduler idempotency, and honest integration statuses', () => {
  it('deduplicates repeated alerts under same dedupeKey and reports unconfigured env services honestly', () => {
    const db = makeFixtureDb();
    const first = raiseOperatorAlert(db, {
      dedupeKey: 'backup-missing',
      severity: 'warning',
      service: 'backup-pipeline',
      title: 'Missing backup',
      diagnosis: 'None yet',
      recommendedAction: 'Create snapshot',
    });
    const second = raiseOperatorAlert(db, {
      dedupeKey: 'backup-missing',
      severity: 'warning',
      service: 'backup-pipeline',
      title: 'Missing backup',
      diagnosis: 'Still missing',
      recommendedAction: 'Create snapshot',
    });
    assert.equal(first.alert.id, second.alert.id);
    assert.equal(second.alert.count, 2);

    const prevGemini = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const statuses = getIntegrationStatuses(db);
      const gemini = statuses.find((s) => s.id === 'gemini-api');
      assert.equal(gemini?.statusLabel, 'Not configured');
    } finally {
      if (prevGemini) process.env.GEMINI_API_KEY = prevGemini;
    }

    evaluatePlatformHealthAndAlerts(db);
    const report = buildMonthlyServiceReport(db, 30);
    assert.equal(report.availability.uptimePct, null);
  });

  it('runs scheduler jobs safely in dry-run and idempotent execution modes', () => {
    const db = makeFixtureDb();
    const now = new Date().toISOString();
    const pastIso = new Date(Date.now() - 200 * 86_400_000).toISOString();
    (db.loyaltyEntries ??= []).push({
      id: 'loy-old',
      phoneKey: '265999123456',
      orderId: 'ord-old',
      points: 10,
      kind: 'earned',
      note: 'Old points',
      expiresAt: pastIso,
      createdAt: pastIso,
    });
    const dry = runScheduledJob(db, 'loyalty_expiry', { dryRun: true });
    assert.equal(dry.ok, true);
    assert.equal(db.loyaltyEntries?.length, 1);

    const run1 = runScheduledJob(db, 'loyalty_expiry', { dryRun: false });
    assert.equal(run1.ok, true);
    assert.equal(db.loyaltyEntries?.length, 2);

    const run2 = runScheduledJob(db, 'loyalty_expiry', { dryRun: false });
    assert.equal(run2.ok, true);
    assert.equal(db.loyaltyEntries?.length, 2);

    // Support enquiry suppresses post-delivery review invitation
    db.orders.push(makeOrder('1', 'area-47', '+265999111222'));
    db.enquiries.push({
      id: 'enq-comp',
      type: 'customer_support',
      name: 'Customer',
      phone: '+265999111222',
      email: '',
      location: 'Area 47',
      produceOrTopic: 'Late box',
      estimatedVolume: '',
      message: 'Box arrived late',
      status: 'new',
      adminNotes: '',
      createdAt: now,
      updatedAt: now,
    });
    const revRes = runScheduledJob(db, 'post_delivery_reviews');
    assert.equal(revRes.ok, true);
    assert.equal(db.reviewQueue?.[0]?.status, 'suppressed_complaint');
  });
});

describe('Experiments engine, guardrails, growth honesty gates, referrals & loyalty', () => {
  it('assigns deterministic variants, separates holdouts, and trips auto-stop guardrail on complaints', () => {
    const db = makeFixtureDb();
    (db.experiments ??= []).push({
      id: 'exp-1',
      moduleId: 'ACQ-01',
      name: 'Area badge copy test',
      hypothesis: 'Local proof lifts clicks',
      status: 'active',
      holdoutPct: 20,
      variants: [
        { id: 'control', label: 'Control', weightPct: 50 },
        { id: 'variant_a', label: 'Local Badge', weightPct: 50 },
      ],
      minSamplePerVariant: 25,
      frequencyCapPerSession: 2,
      startDate: '2020-01-01',
      endDate: '2099-12-31',
      guardrails: {
        minMarginPct: null,
        maxDiscountPct: 20,
        maxCancellationRatePct: 25,
        maxComplaintCount: 1,
      },
      guardrailBreachNote: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const a1 = assignExperimentVariant(db, 'exp-1', 'sess-alpha');
    const a2 = assignExperimentVariant(db, 'exp-1', 'sess-alpha');
    assert.equal(a1.eligible, true);
    assert.equal(a1.variantId, a2.variantId);

    // 2 complaints trip maxComplaintCount = 1
    recordExperimentEvent(db, {
      moduleId: 'ACQ-01',
      experimentId: 'exp-1',
      variantId: a1.variantId,
      subjectKey: 'sess-1',
      sessionId: 'sess-1',
      eventType: 'complaint',
    });
    recordExperimentEvent(db, {
      moduleId: 'ACQ-01',
      experimentId: 'exp-1',
      variantId: a1.variantId,
      subjectKey: 'sess-2',
      sessionId: 'sess-2',
      eventType: 'complaint',
    });
    assert.equal(db.experiments?.[0]?.status, 'stopped_guardrail');
    assert.ok((db.operatorAlerts || []).some((al) => al.dedupeKey === 'exp-guardrail-exp-1'));
  });

  it('enforces >= 5 order honesty gate on ACQ-01, rejects self-referral, and awards loyalty once', () => {
    const db = makeFixtureDb();
    db.orders.push(makeOrder('1', 'area-47'), makeOrder('2', 'area-47'));
    const belowGate = getStorefrontGrowthSignals(db, { areaId: 'area-47', sessionId: 's1' });
    assert.equal(belowGate.popularity.isLocalVerified, false);

    db.orders.push(makeOrder('3', 'area-47'), makeOrder('4', 'area-47'), makeOrder('5', 'area-47'));
    const aboveGate = getStorefrontGrowthSignals(db, { areaId: 'area-47', sessionId: 's1' });
    assert.equal(aboveGate.popularity.isLocalVerified, true);
    assert.ok(aboveGate.limitedStockProductIds.includes('prod-kale'));

    const ref = createOrGetReferralCode(db, { name: 'Ueli', phone: '+265999555111' });
    const selfRef = validateReferralCode(db, ref.code, '0999555111');
    assert.equal(selfRef.valid, false);
    const friendRef = validateReferralCode(db, ref.code, '+265888222333');
    assert.equal(friendRef.valid, true);
    assert.ok(friendRef.discountMwk > 0);

    const pts1 = awardOrderLoyaltyPoints(db, db.orders[0]);
    const pts2 = awardOrderLoyaltyPoints(db, db.orders[0]);
    assert.equal(pts1, 15);
    assert.equal(pts2, 0);
  });
});
