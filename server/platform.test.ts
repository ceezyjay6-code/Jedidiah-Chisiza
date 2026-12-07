import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  applyDocumentImport,
  classifyDocumentType,
  createDocumentImportRecord,
  rollbackDocumentImport,
} from './inbox.ts';
import { buildManagementAnalytics } from './intelligence.ts';
import { buildPulseOrchestrator } from './lab/orchestrator.ts';
import {
  ensureOwnerAndManagerAccounts,
  hydrateDatabase,
  normalizePhone,
  phonesMatch,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
} from './store.ts';
import type { Order, Product, ProductCategory, StoreDatabase } from './types.ts';

function createBaseFixture(): StoreDatabase {
  const now = new Date().toISOString();
  const categories: ProductCategory[] = [
    {
      id: 'cat-veg',
      name: 'Vegetables & Herbs',
      slug: 'vegetables-herbs',
      description: 'Fresh permaculture vegetables',
      sortOrder: 1,
      active: true,
    },
  ];

  const products: Product[] = [
    {
      id: 'prod-carrots',
      name: 'Fresh Carrots',
      categoryId: 'cat-veg',
      productKind: 'vegetable',
      priceMwk: 4000,
      unitCostMwk: 2000,
      unit: '1 kg',
      description: 'Carrots',
      growingNotes: 'Mulch beds',
      imageUrl: '/assets/carrots.jpg',
      availability: 'available',
      stockQuantity: 20,
      onDemand: false,
      featured: true,
      seasonal: false,
      published: true,
      foodBoxEligible: true,
      isNewArrival: false,
      aliases: ['carrots'],
      availabilityHistory: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'prod-lettuce',
      name: 'Crisp Lettuce',
      categoryId: 'cat-veg',
      productKind: 'vegetable',
      priceMwk: 3000,
      unitCostMwk: null,
      unit: '1 head',
      description: 'Lettuce',
      growingNotes: 'Shade net',
      imageUrl: '/assets/lettuce.jpg',
      availability: 'available',
      stockQuantity: 12,
      onDemand: false,
      featured: false,
      seasonal: false,
      published: true,
      foodBoxEligible: true,
      isNewArrival: false,
      aliases: [],
      availabilityHistory: [],
      createdAt: now,
      updatedAt: now,
    },
  ];

  return {
    categories,
    products,
    harvestEditions: [],
    deliveryConfig: {
      scheduleSummary: 'Wednesdays · Free delivery',
      deliveryDays: ['Wednesday'],
      cutoffDayLabel: 'Tuesday',
      cutoffHourLocal: 14,
      cutoffMinuteLocal: 0,
      vehicleDispatched: false,
      allowNextCycleQueueing: true,
      nextDeliveryDateText: 'Wednesday',
      dispatchedNotice: 'Dispatched',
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
          notes: 'Wednesday route',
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
    siteContent: {
      heroTitle: 'Fresh From The Farm',
      heroSubtitle: 'Sub',
      heroPhilosophy: 'Phil',
      growerSectionIntro: 'Intro',
      updatedAt: now,
    },
    intelligenceConfig: {
      smartRankingEnabled: true,
      basketRecommendationsEnabled: true,
      pinnedProductIds: [],
      suppressedProductIds: [],
      updatedAt: now,
    },
    adminUsers: [],
    customerConsents: [],
    outreachLogs: [],
    documentImports: [],
    growerSubmissions: [],
    pulseActionStates: {},
    orderSequence: 1,
  };
}

describe('Malawi phone normalization and hydration integrity', () => {
  it('normalizes local 09x/08x and +265 numbers cleanly and rejects different prefixes', () => {
    assert.equal(normalizePhone('+265 999 123 456'), '265999123456');
    assert.equal(normalizePhone('0999-123-456'), '265999123456');
    assert.equal(normalizePhone('888111222'), '265888111222');
    assert.equal(phonesMatch('0999123456', '+265 999 123 456'), true);
    assert.equal(phonesMatch('+265999111222', '+265888111222'), false);
  });

  it('does not auto-mark delivered orders as paid during database hydration', () => {
    const db = createBaseFixture();
    const rawOrder: Order = {
      id: 'ord-delivered-unpaid',
      reference: 'TF-2026-0001',
      customerName: 'Chisomo',
      customerPhone: '+265999123456',
      deliveryMethod: 'delivery',
      deliveryAreaId: 'area-47',
      deliveryAreaName: 'Area 47',
      deliveryAddress: 'Plot 12',
      deliveryInstructions: '',
      preferredDeliveryWindow: 'Wednesday morning',
      scheduledCycleNote: 'Wednesday',
      scheduledDeliveryDate: '2026-05-06',
      isNextCycleOrder: false,
      items: [
        {
          productId: 'prod-carrots',
          productName: 'Fresh Carrots',
          categoryId: 'cat-veg',
          unit: '1 kg',
          unitPriceMwk: 4000,
          unitCostMwk: 2000,
          quantity: 2,
          lineTotalMwk: 8000,
        },
      ],
      subtotalMwk: 8000,
      deliveryFeeMwk: 0,
      discountMwk: 0,
      refundedMwk: 0,
      totalMwk: 8000,
      paymentStatus: undefined as unknown as Order['paymentStatus'],
      paymentMethod: 'cash_on_delivery',
      paidAmountMwk: undefined as unknown as number,
      campaignCode: '',
      assignedDriver: '',
      status: 'delivered',
      statusHistory: [],
      adminNotes: '',
      dispatchedAt: null,
      deliveredAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.orders.push(rawOrder);
    const hydrated = hydrateDatabase(db);
    assert.equal(hydrated.orders[0].paymentStatus, 'unpaid');
    assert.equal(hydrated.orders[0].paidAmountMwk, 0);
  });
});

describe('Farm Intelligence Inbox guardrails, staging, apply, and rollback', () => {
  it('classifies document types accurately and keeps binary uploads honest without OCR fabrication', () => {
    assert.equal(
      classifyDocumentType({ fileName: 'supplier-invoice-04.csv', textContent: 'unit_cost' }).documentType,
      'supplier_invoice'
    );
    assert.equal(
      classifyDocumentType({ fileName: 'fuel-receipt.txt', textContent: 'diesel 45000' }).documentType,
      'receipt'
    );

    const db = createBaseFixture();
    const binaryStage = createDocumentImportRecord(db, {
      fileName: 'handwritten-price-sheet.jpg',
      mimeType: 'image/jpeg',
      isBinary: true,
      textContent: '',
      uploadedBy: 'Tester',
    });
    assert.equal(binaryStage.requiresManualTranscription, true);
    assert.equal(binaryStage.proposedActions.length, 0);
  });

  it('flags >40% price jumps for approval, detects duplicates, applies approved changes, and rolls back cleanly', () => {
    const db = createBaseFixture();
    const csv = [
      'product,price,availability,stock',
      'Fresh Carrots,4400,available,30', // +10% -> auto-approved
      'Crisp Lettuce,9500,low_stock,3', // +216% -> guardrail held (approved: false)
    ].join('\n');

    const staged = createDocumentImportRecord(db, {
      fileName: 'weekly-price-list.csv',
      mimeType: 'text/csv',
      textContent: csv,
      uploadedBy: 'Catalogue Staff',
    });
    assert.equal(staged.documentType, 'weekly_price_list');

    const carrotPriceAction = staged.proposedActions.find(
      (a) => a.targetId === 'prod-carrots' && a.actionType === 'update_price'
    );
    const lettucePriceAction = staged.proposedActions.find(
      (a) => a.targetId === 'prod-lettuce' && a.actionType === 'update_price'
    );
    assert.ok(carrotPriceAction);
    assert.ok(lettucePriceAction);
    assert.equal(carrotPriceAction.approved, true);
    assert.equal(lettucePriceAction.approved, false);
    assert.ok(lettucePriceAction.warning?.includes('40%'));

    db.documentImports!.unshift(staged);

    // Duplicate detection
    const dup = createDocumentImportRecord(db, {
      fileName: 'weekly-price-list-copy.csv',
      mimeType: 'text/csv',
      textContent: csv,
      uploadedBy: 'Catalogue Staff',
    });
    assert.equal(dup.duplicateOfId, staged.id);

    // Apply default approved actions only (Carrots updates, Lettuce stays 3000)
    applyDocumentImport(db, staged, undefined, 'Owner');
    assert.equal(db.products.find((p) => p.id === 'prod-carrots')?.priceMwk, 4400);
    assert.equal(db.products.find((p) => p.id === 'prod-lettuce')?.priceMwk, 3000);

    // Rollback snapshot restores original 4000 price
    const rb = rollbackDocumentImport(db, staged);
    assert.equal(rb.restored, true);
    assert.equal(staged.status, 'rolled_back');
    assert.equal(db.products.find((p) => p.id === 'prod-carrots')?.priceMwk, 4000);
  });

  it('restricts supplier invoices to unitCostMwk only and creates ExpenseRecords from receipts', () => {
    const db = createBaseFixture();
    const inv = createDocumentImportRecord(db, {
      fileName: 'supplier-invoice.csv',
      mimeType: 'text/csv',
      textContent: 'product,unit_cost\nFresh Carrots,2400',
      explicitType: 'supplier_invoice',
      uploadedBy: 'Owner',
    });
    assert.ok(inv.proposedActions.every((a) => a.actionType === 'update_cost'));
    applyDocumentImport(db, inv, undefined, 'Owner');
    assert.equal(db.products[0].unitCostMwk, 2400);
    assert.equal(db.products[0].priceMwk, 4000); // Selling price untouched

    const rec = createDocumentImportRecord(db, {
      fileName: 'fuel-receipt.csv',
      mimeType: 'text/csv',
      textContent: 'description,category,amount\nDiesel delivery van,delivery_fuel,35000',
      explicitType: 'receipt',
      uploadedBy: 'Owner',
    });
    applyDocumentImport(db, rec, undefined, 'Owner');
    assert.equal(db.expenses.length, 1);
    assert.equal(db.expenses[0].amountMwk, 35000);
  });
});

describe('CRM phone deduplication, finance split, and Pulse orchestrator', () => {
  it('merges +265 and 099 phone variants in CRM and splits verified vs unverified cash', () => {
    const db = createBaseFixture();
    const oldDate = new Date(Date.now() - 40 * 86400000).toISOString();
    const olderDate = new Date(Date.now() - 55 * 86400000).toISOString();
    db.orders.push(
      {
        id: 'ord-1',
        reference: 'TF-2026-0001',
        customerName: 'Thandi',
        customerPhone: '+265999123456',
        deliveryMethod: 'delivery',
        deliveryAreaId: 'area-47',
        deliveryAreaName: 'Area 47',
        deliveryAddress: 'Plot 5',
        deliveryInstructions: '',
        preferredDeliveryWindow: 'Wednesday morning',
        scheduledCycleNote: 'Wed',
        scheduledDeliveryDate: '2026-04-01',
        isNextCycleOrder: false,
        items: [
          {
            productId: 'prod-carrots',
            productName: 'Fresh Carrots',
            categoryId: 'cat-veg',
            unit: '1 kg',
            unitPriceMwk: 4000,
            unitCostMwk: 2000,
            quantity: 2,
            lineTotalMwk: 8000,
          },
        ],
        subtotalMwk: 8000,
        deliveryFeeMwk: 0,
        discountMwk: 0,
        refundedMwk: 0,
        totalMwk: 8000,
        paymentStatus: 'paid',
        paymentMethod: 'airtel_money',
        paidAmountMwk: 8000,
        paymentVerifiedBy: 'Ueli',
        paymentVerifiedAt: olderDate,
        campaignCode: '',
        assignedDriver: '',
        status: 'delivered',
        statusHistory: [],
        adminNotes: '',
        dispatchedAt: olderDate,
        deliveredAt: olderDate,
        createdAt: olderDate,
        updatedAt: olderDate,
      },
      {
        id: 'ord-2',
        reference: 'TF-2026-0002',
        customerName: 'Thandi',
        customerPhone: '0999 123 456',
        deliveryMethod: 'delivery',
        deliveryAreaId: 'area-47',
        deliveryAreaName: 'Area 47',
        deliveryAddress: 'Plot 5',
        deliveryInstructions: '',
        preferredDeliveryWindow: 'Wednesday morning',
        scheduledCycleNote: 'Wed',
        scheduledDeliveryDate: '2026-04-15',
        isNextCycleOrder: false,
        items: [
          {
            productId: 'prod-carrots',
            productName: 'Fresh Carrots',
            categoryId: 'cat-veg',
            unit: '1 kg',
            unitPriceMwk: 4000,
            unitCostMwk: 2000,
            quantity: 3,
            lineTotalMwk: 12000,
          },
        ],
        subtotalMwk: 12000,
        deliveryFeeMwk: 0,
        discountMwk: 0,
        refundedMwk: 0,
        totalMwk: 12000,
        paymentStatus: 'paid',
        paymentMethod: 'cash_on_delivery',
        paidAmountMwk: 12000,
        campaignCode: '',
        assignedDriver: 'Kondwani',
        status: 'delivered',
        statusHistory: [],
        adminNotes: '',
        dispatchedAt: oldDate,
        deliveredAt: oldDate,
        createdAt: oldDate,
        updatedAt: oldDate,
      }
    );

    const analytics = buildManagementAnalytics(db, 'all');
    assert.equal(analytics.customerIntelligence.totalCustomers, 1);
    assert.equal(analytics.customerIntelligence.customers[0].orderCount, 2);
    assert.equal(analytics.financials.verifiedPaidMwk, 8000);
    assert.equal(analytics.financials.unverifiedReportedMwk, 12000);

    // Without consent, win-back action should not include unconsented/opted-out buyer
    db.customerConsents = [
      {
        phoneKey: '265999123456',
        rawPhone: '+265999123456',
        customerName: 'Thandi',
        marketingOptIn: false,
        consentSource: 'self_service',
        consentedAt: '',
        optedOutAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    ];
    db.pulseActionStates = {
      'pulse-reconcile-delivered-payments': {
        actionId: 'pulse-reconcile-delivered-payments',
        status: 'approved',
        decidedBy: 'Owner',
        decidedAt: new Date().toISOString(),
      },
    };
    const pulse = buildPulseOrchestrator(db, analytics);
    const verifyAction = pulse.pulseActions.find(
      (a) => a.id === 'pulse-reconcile-delivered-payments'
    );
    assert.ok(verifyAction);
    assert.equal(verifyAction.approvalState, 'approved');
    assert.ok(verifyAction.detected);
    assert.ok(verifyAction.whyItMatters);
    assert.ok(verifyAction.evidenceWindow);
    assert.ok(verifyAction.confidence);
    assert.ok(verifyAction.estimatedImpact);
    assert.ok(verifyAction.recommendedAction);
    assert.ok(verifyAction.responsibleRole);
    assert.ok(typeof verifyAction.approvalRequired === 'boolean');
    assert.ok(verifyAction.outcomeMeasurement);

    assert.equal(
      pulse.pulseActions.some((a) => a.id === 'pulse-consented-winback'),
      false
    );
    assert.ok(pulse.dataQualityFlags.some((f) => f.id === 'dq-unverified-payments'));
    assert.ok(pulse.dataQualityFlags.some((f) => f.id === 'dq-phone-variants'));
  });

  it('initializes salted owner master hash (020201) separately from Ueli manager account', () => {
    const db = createBaseFixture();
    const mutated = ensureOwnerAndManagerAccounts(db);
    assert.equal(mutated, true);
    assert.ok(db.ownerSecurity?.masterCodeHash);
    assert.ok(db.ownerSecurity?.masterCodeSalt);
    assert.notEqual(db.ownerSecurity?.masterCodeHash, '020201');
    assert.equal(
      verifyPassword(
        '020201',
        db.ownerSecurity!.masterCodeHash,
        db.ownerSecurity!.masterCodeSalt
      ),
      true
    );

    const ueli = db.adminUsers.find((u) => u.email === 'ueli@triplefpermaculture.mw');
    assert.ok(ueli);
    assert.equal(ueli.role, 'manager');
    assert.equal(ueli.active, true);
    assert.equal(verifyPassword('020201', ueli.passwordHash, ueli.passwordSalt), false);

    assert.equal(ensureOwnerAndManagerAccounts(db), false);

    const token = signSessionToken(
      { id: 'master-owner', role: 'owner', email: db.ownerSecurity!.ownerEmail, name: 'Owner' },
      { jti: 'sess-1', mcv: 1, ttlHours: 12 }
    );
    const verified = verifySessionToken(token);
    assert.ok(verified);
    assert.equal(verified.jti, 'sess-1');
    assert.equal(verified.mcv, 1);
  });
});
