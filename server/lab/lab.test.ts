import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { createIsolatedDemoDatabase } from '../demoDataset.ts';
import { buildManagementAnalytics, buildOmegaLabReport } from '../intelligence.ts';
import {
  hydrateDatabase,
  readStoreFileWithRecovery,
  validateStoreDatabase,
  writeStoreFile,
} from '../store.ts';
import { buildAgricultureReport } from './agriculture.ts';
import { recommendBasketCompletion } from './conversion.ts';
import {
  fuzzySearchProducts,
  rankLivingCatalogueIds,
  recommendRelatedProducts,
} from './discovery.ts';
import { askGroundedAnalyst } from './executive.ts';
import { buildOperationsReport } from './operations.ts';
import { buildAlgorithmRegistry } from './registry.ts';
import { buildRetentionReport } from './retention.ts';
import type { Product, ProductCategory, StoreDatabase } from '../types.ts';
import type { CustomerIntelligenceRow } from '../intelligence.ts';

function createFixtureDb(): StoreDatabase {
  const nowIso = new Date().toISOString();
  const categories: ProductCategory[] = [
    {
      id: 'cat-veg',
      name: 'Vegetables & Herbs',
      slug: 'vegetables-herbs',
      description: 'Fresh field vegetables',
      sortOrder: 1,
      active: true,
    },
    {
      id: 'cat-poultry',
      name: 'Poultry & Fresh Eggs',
      slug: 'poultry-eggs',
      description: 'Farm eggs and free-range poultry',
      sortOrder: 2,
      active: true,
    },
  ];

  const products: Product[] = [
    {
      id: 'prod-carrots',
      name: 'Fresh Carrots',
      categoryId: 'cat-veg',
      productKind: 'vegetable',
      priceMwk: 4500,
      unit: '1 kg',
      unitCostMwk: 2000,
      description: 'Crunchy sweet carrots from Airwing beds.',
      growingNotes: 'Irrigated permaculture mulch beds.',
      imageUrl: '/assets/carrots.jpg',
      availability: 'available',
      stockQuantity: 25,
      onDemand: false,
      featured: true,
      seasonal: false,
      published: true,
      foodBoxEligible: true,
      isNewArrival: false,
      aliases: ['carrots', 'kaloti'],
      availabilityHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prod-kohlrabi',
      name: 'Green Kohlrabi',
      categoryId: 'cat-veg',
      productKind: 'vegetable',
      priceMwk: 3500,
      unit: '1 kg',
      unitCostMwk: null,
      description: 'Crisp stem turnip harvested fresh.',
      growingNotes: 'Cool-season ridge crop.',
      imageUrl: '/assets/kohlrabi.jpg',
      availability: 'available',
      stockQuantity: 10,
      onDemand: false,
      featured: false,
      seasonal: false,
      published: true,
      foodBoxEligible: true,
      isNewArrival: false,
      availabilityHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prod-eggs',
      name: 'Farm Fresh Eggs',
      categoryId: 'cat-poultry',
      productKind: 'egg',
      priceMwk: 12000,
      unit: 'Tray (30 eggs)',
      unitCostMwk: 8000,
      description: 'Free-range farm eggs.',
      growingNotes: 'Daily nest collection.',
      imageUrl: '/assets/eggs.jpg',
      availability: 'available',
      stockQuantity: 12,
      onDemand: false,
      featured: true,
      seasonal: false,
      published: true,
      foodBoxEligible: true,
      isNewArrival: false,
      aliases: ['mazira', 'tray eggs'],
      availabilityHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'prod-figs',
      name: 'Orchard Figs',
      categoryId: 'cat-veg',
      productKind: 'fruit',
      priceMwk: 8000,
      unit: '500 g',
      unitCostMwk: null,
      description: 'Seasonal orchard figs.',
      growingNotes: 'Rainy season harvest.',
      imageUrl: '/assets/figs.jpg',
      availability: 'seasonal',
      stockQuantity: 0,
      onDemand: false,
      featured: false,
      seasonal: true,
      published: true,
      foodBoxEligible: false,
      isNewArrival: false,
      availabilityHistory: [],
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  const orders: StoreDatabase['orders'] = [
    {
      id: 'ord-1',
      reference: 'TF-2026-0001',
      customerName: 'Chisomo Banda',
      customerPhone: '+265999111222',
      deliveryMethod: 'delivery',
      deliveryAreaId: 'area-3',
      deliveryAreaName: 'Area 3',
      deliveryAddress: 'Plot 14, Area 3 near Lilongwe Golf Club',
      deliveryInstructions: 'Call at gate',
      preferredDeliveryWindow: 'Wednesday Afternoon',
      scheduledCycleNote: 'Wednesday Afternoon',
      scheduledDeliveryDate: '2099-01-01',
      isNextCycleOrder: false,
      paymentMethod: 'cash_on_delivery',
      paymentStatus: 'paid',
      paidAmountMwk: 16500,
      discountMwk: 0,
      refundedMwk: 0,
      campaignCode: '',
      assignedDriver: '',
      status: 'confirmed',
      orderChannel: 'web',
      deliveryFeeMwk: 0,
      subtotalMwk: 16500,
      totalMwk: 16500,
      items: [
        {
          productId: 'prod-carrots',
          productName: 'Fresh Carrots',
          categoryId: 'cat-veg',
          unit: '1 kg',
          unitPriceMwk: 4500,
          unitCostMwk: 2000,
          quantity: 1,
          lineTotalMwk: 4500,
        },
        {
          productId: 'prod-eggs',
          productName: 'Farm Fresh Eggs',
          categoryId: 'cat-poultry',
          unit: 'Tray (30 eggs)',
          unitPriceMwk: 12000,
          unitCostMwk: 8000,
          quantity: 1,
          lineTotalMwk: 12000,
        },
      ],
      statusHistory: [{ status: 'confirmed', changedAt: nowIso, changedBy: 'System' }],
      adminNotes: '',
      dispatchedAt: null,
      deliveredAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
    {
      id: 'ord-2',
      reference: 'TF-2026-0002',
      customerName: 'Thandi Phiri',
      customerPhone: '+265888333444',
      deliveryMethod: 'delivery',
      deliveryAreaId: 'area-10',
      deliveryAreaName: 'Area 10',
      deliveryAddress: 'Short',
      deliveryInstructions: '',
      preferredDeliveryWindow: 'Wednesday Afternoon',
      scheduledCycleNote: 'Wednesday Afternoon',
      scheduledDeliveryDate: '2099-01-01',
      isNextCycleOrder: false,
      paymentMethod: 'cash_on_delivery',
      paymentStatus: 'unpaid',
      paidAmountMwk: 0,
      discountMwk: 0,
      refundedMwk: 0,
      campaignCode: '',
      assignedDriver: '',
      status: 'pending',
      orderChannel: 'whatsapp',
      deliveryFeeMwk: 2500,
      subtotalMwk: 12000,
      totalMwk: 14500,
      items: [
        {
          productId: 'prod-eggs',
          productName: 'Farm Fresh Eggs',
          categoryId: 'cat-poultry',
          unit: 'Tray (30 eggs)',
          unitPriceMwk: 12000,
          unitCostMwk: 8000,
          quantity: 1,
          lineTotalMwk: 12000,
        },
      ],
      statusHistory: [{ status: 'pending', changedAt: nowIso, changedBy: 'Customer' }],
      adminNotes: '',
      dispatchedAt: null,
      deliveredAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    },
  ];

  return {
    categories,
    products,
    harvestEditions: [],
    orders,
    deliveryConfig: {
      scheduleSummary: 'Wednesdays across Lilongwe',
      deliveryDays: ['Wednesday'],
      cutoffDayLabel: 'Tuesday',
      cutoffHourLocal: 14,
      cutoffMinuteLocal: 0,
      vehicleDispatched: false,
      allowNextCycleQueueing: true,
      nextDeliveryDateText: 'This Wednesday',
      dispatchedNotice: '',
      pickupAvailable: true,
      pickupLocation: 'Airwing Old Airport',
      pickupFeeMwk: 0,
      whatsappNumber: '+265984892224',
      updatedAt: nowIso,
      areas: [
        {
          id: 'area-3',
          name: 'Area 3',
          feeMwk: 2000,
          minimumOrderMwk: 15000,
          freeDeliveryThresholdMwk: 35000,
          active: true,
          notes: 'Central Lilongwe',
        },
        {
          id: 'area-10',
          name: 'Area 10',
          feeMwk: 2500,
          minimumOrderMwk: 20000,
          freeDeliveryThresholdMwk: 45000,
          active: true,
          notes: 'Capital Hill loop',
        },
      ],
    },
    campaigns: [],
    expenses: [],
    enquiries: [],
    feedbacks: [],
    productFollows: [
      {
        id: 'fol-1',
        productId: 'prod-figs',
        productName: 'Orchard Figs',
        contact: '+265991234567',
        channel: 'whatsapp',
        preferredArea: 'Area 3',
        status: 'active',
        createdAt: nowIso,
      },
    ],
    intelligenceConfig: {
      smartRankingEnabled: true,
      basketRecommendationsEnabled: true,
      pinnedProductIds: [],
      suppressedProductIds: [],
      updatedAt: nowIso,
    },
    analyticsEvents: [],
    auditLogs: [],
    adminUsers: [],
    siteContent: {
      heroTitle: 'Triple F',
      heroSubtitle: 'Fresh',
      heroPhilosophy: 'Fresh',
      growerSectionIntro: 'Grower',
      updatedAt: nowIso,
    },
    orderSequence: 2,
  };
}

describe('Triple F 2.0 Intelligence Lab', () => {
  it('supports Chichewa synonyms and typo-tolerant fuzzy product search', () => {
    const db = createFixtureDb();
    const kaloti = fuzzySearchProducts(db.products, db.categories, 'kaloti');
    assert.equal(kaloti[0]?.product.id, 'prod-carrots');

    const typo = fuzzySearchProducts(db.products, db.categories, 'kolrabi');
    assert.equal(typo[0]?.product.id, 'prod-kohlrabi');

    const eggs = fuzzySearchProducts(db.products, db.categories, 'mazira');
    assert.equal(eggs[0]?.product.id, 'prod-eggs');
  });

  it('computes basket recommendations and respects admin suppression overrides', () => {
    const db = createFixtureDb();
    const recs = recommendRelatedProducts(db, ['prod-carrots'], 2, 12000);
    assert.ok(recs.length >= 1);
    assert.ok(recs.some((r) => r.productId === 'prod-eggs'));

    db.intelligenceConfig.suppressedProductIds = ['prod-eggs'];
    const filtered = recommendRelatedProducts(db, ['prod-carrots'], 2, 12000);
    assert.ok(!filtered.some((r) => r.productId === 'prod-eggs'));
  });

  it('computes Living Catalogue ranking with pin boost', () => {
    const db = createFixtureDb();
    db.intelligenceConfig.pinnedProductIds = ['prod-kohlrabi'];
    const ranked = rankLivingCatalogueIds(db);
    assert.equal(ranked[0], 'prod-kohlrabi');
  });

  it('enforces Free Delivery (zero gap/threshold) while still returning complementary pairings', () => {
    const db = createFixtureDb();
    const completion = recommendBasketCompletion(db, ['prod-carrots'], 4500, 'area-3', 'delivery');
    assert.equal(completion.gapType, 'none');
    assert.equal(completion.gapAmountMwk, 0);
    assert.ok(completion.recommendations.some((r) => r.productId === 'prod-eggs'));

    const pickupCompletion = recommendBasketCompletion(db, ['prod-eggs'], 20000, 'area-3', 'pickup');
    assert.equal(pickupCompletion.gapType, 'none');
    assert.equal(pickupCompletion.gapAmountMwk, 0);
  });

  it('gates BG/NBD behind sample size thresholds while running RFM and overdue detection', () => {
    const db = createFixtureDb();
    const customers: CustomerIntelligenceRow[] = [
      {
        customerKey: '265999111222',
        name: 'Chisomo Banda',
        maskedPhone: '+265***222',
        phone: '+265999111222',
        lastArea: 'Area 3',
        orderCount: 2,
        totalSpentMwk: 33000,
        avgOrderValueMwk: 16500,
        firstOrderAt: '2026-01-01T00:00:00.000Z',
        lastOrderAt: '2026-01-15T00:00:00.000Z',
        daysSinceLastOrder: 45,
        avgIntervalDays: 14,
        topCategory: 'Vegetables & Herbs',
        isReturning: true,
        isOverdue: true,
        orderIds: ['ord-1'],
      },
    ];
    const report = buildRetentionReport(db, customers);
    assert.equal(report.bgnbdReadiness, 'SHIP AFTER DATA');
    assert.equal(report.atRiskCustomers.length, 1);
    assert.ok(report.atRiskCustomers[0].kmHazardNote.includes('personal reorder interval'));
  });

  it('batches Lilongwe Wednesday delivery corridors and flags short addresses', () => {
    const db = createFixtureDb();
    const ops = buildOperationsReport(db);
    const area3Corr = ops.corridors.find((c) => c.corridorName.includes('Corridor B'));
    const area10Corr = ops.corridors.find((c) => c.corridorName.includes('Corridor C'));
    assert.equal(area3Corr?.activeOrders, 1);
    assert.equal(area10Corr?.activeOrders, 1);
    assert.ok(ops.deliveryRiskFlags.some((f) => f.orderId === 'ord-2'));
  });

  it('computes Croston-SBA weekly demand and aggregates seasonal waitlists', async () => {
    const db = createFixtureDb();
    const agri = await buildAgricultureReport(db);
    assert.equal(agri.totalActiveWaitlist, 1);
    assert.ok(agri.sbaDemandForecasts.some((s) => s.productId === 'prod-eggs' && s.weeklySbaForecast > 0));
    assert.ok(['live', 'unavailable'].includes(agri.weather.status));
  });

  it('returns deterministic grounded analyst insight when GEMINI_API_KEY is absent and registers 14 specs', async () => {
    const db = createFixtureDb();
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const answer = await askGroundedAnalyst({
        question: 'Which products generated the most revenue?',
        analyticsSummary: { topProducts: ['Farm Fresh Eggs'] },
        fallbackAnswer: () => ({
          id: 'ins-test',
          topic: 'Revenue Mix',
          observation: 'Farm Fresh Eggs led revenue.',
          evidence: '12,000 MWK from 1 tray.',
          implication: 'Keep tray stock ready.',
          recommendedAction: 'Prioritise Tuesday egg pack.',
          confidence: 'Medium',
          reportingPeriod: '30d',
        }),
      });
      assert.equal(answer.analysisMode, 'deterministic');
      assert.ok(answer.evidence.length > 0);
      const registry = buildAlgorithmRegistry(db);
      assert.equal(registry.length, 11);
      for (const spec of registry) {
        assert.ok(Object.keys(spec).length >= 14);
        assert.ok(spec.runtimeStatus);
        assert.ok(spec.version);
      }
      const sba = registry.find((s) => s.id.includes('sba') || s.name.toLowerCase().includes('croston'));
      assert.ok(sba?.backtestSummary, 'Expected Croston-SBA backtest summary');
    } finally {
      if (prevKey) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('normalizes zone fees to zero during hydration while preserving historical order records', () => {
    const legacyFixture = createFixtureDb();
    const hydrated = hydrateDatabase(legacyFixture);
    assert.equal(hydrated.deliveryConfig.pickupFeeMwk, 0);
    for (const area of hydrated.deliveryConfig.areas) {
      assert.equal(area.feeMwk, 0);
      assert.equal(area.minimumOrderMwk, 0);
      assert.equal(area.freeDeliveryThresholdMwk, null);
    }
    const historicalOrder = hydrated.orders.find((o) => o.id === 'ord-2');
    assert.equal(historicalOrder?.deliveryFeeMwk, 2500);
    assert.equal(historicalOrder?.totalMwk, 14500);
  });

  it('writes validated rolling backups and recovers cleanly from corrupted store JSON', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'triplef-store-test-'));
    try {
      const storePath = path.join(tmpDir, 'store.json');
      const backupPath = path.join(tmpDir, 'store.backup.json');
      const db1 = hydrateDatabase(createFixtureDb());
      db1.orderSequence = 10;
      writeStoreFile(db1, storePath, backupPath);

      const db2 = hydrateDatabase(createFixtureDb());
      db2.orderSequence = 11;
      writeStoreFile(db2, storePath, backupPath);

      assert.ok(fs.existsSync(storePath));
      assert.ok(fs.existsSync(backupPath));
      assert.equal(validateStoreDatabase(db2).length, 0);

      // Corrupt primary store and verify quarantine + recovery from backup
      fs.writeFileSync(storePath, '{corrupted json!!!', 'utf-8');
      const recovery = readStoreFileWithRecovery(storePath, backupPath);
      assert.equal(recovery.recoveredFromBackup, true);
      assert.ok(recovery.quarantinedPath && fs.existsSync(recovery.quarantinedPath));
      assert.equal(recovery.db.orderSequence, 10);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('generates isolated Demo Dataset with 6 RFM tiers, Market Basket rules, YTD, and DOW/Hour metrics without mutating live db', async () => {
    const emptyLiveDb = hydrateDatabase({ orders: [] });
    const demoDb = createIsolatedDemoDatabase(emptyLiveDb);

    assert.equal(emptyLiveDb.orders.length, 0);
    assert.ok(demoDb.orders.length >= 15);
    assert.ok(demoDb.orders.every((o) => o.reference.startsWith('DEMO-TF-')));

    const analytics = buildManagementAnalytics(demoDb, '30d');
    assert.ok(analytics.overview.salesYtdMwk > 0);
    assert.ok(analytics.overview.ordersYtdCount > 0);
    assert.equal(analytics.sales.salesByDayOfWeek.length, 7);
    assert.equal(analytics.sales.salesByHour.length, 24);
    assert.ok(analytics.overview.outForDeliveryCount >= 1);

    const lab = await buildOmegaLabReport(demoDb, analytics);
    assert.equal(lab.retention.rfmSegments.length, 6);
    assert.ok(lab.retention.rfmThresholdsNote.includes('High-Value'));
    assert.ok(lab.discovery.marketBasketRules.length >= 1);
  });
});
