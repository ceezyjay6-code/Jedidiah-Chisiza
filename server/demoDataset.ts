import type {
  AnalyticsEvent,
  CustomerFeedback,
  ExpenseRecord,
  GrowerEnquiry,
  Order,
  ProductFollowRecord,
  StoreDatabase,
} from './types.ts';

function daysAgoIso(daysAgo: number, hourCat = 10, minute = 15): string {
  // CAT = UTC+2
  const catOffsetMs = 2 * 60 * 60 * 1000;
  const nowCat = new Date(Date.now() + catOffsetMs);
  const utcMs = Date.UTC(
    nowCat.getUTCFullYear(),
    nowCat.getUTCMonth(),
    nowCat.getUTCDate() - daysAgo,
    hourCat,
    minute,
    0
  );
  return new Date(utcMs - catOffsetMs).toISOString();
}

/**
 * Generates an isolated, read-only Presentation 2 demonstration dataset in memory.
 * Never persisted to data/store.json and clearly prefixed DEMO-TF so live records remain untouched.
 */
export function createIsolatedDemoDatabase(realDb: StoreDatabase): StoreDatabase {
  const prodCostHints: Record<string, number> = {
    'prod-carrots': 1650,
    'prod-kohlrabi': 1700,
    'prod-eggplants': 1600,
    'prod-parsley': 900,
    'prod-herbs': 950,
    'prod-tree-tomato-jam': 8200,
    'prod-physalis': 1300,
    'prod-orchard-basket': 2800,
    'prod-lemon-seedling': 2400,
    'prod-mango-seedling': 2900,
    'prod-papaya-seedling': 2200,
    'prod-citrus-trifoliata': 2200,
    'prod-acacia-seedling': 2000,
    'prod-eggs-tray': 10200,
    'prod-local-chicken': 16500,
    'prod-turkey': 13500,
  };

  const products = realDb.products.map((p) => ({
    ...p,
    unitCostMwk: p.unitCostMwk ?? prodCostHints[p.id] ?? Math.round(p.priceMwk * 0.55),
    availabilityHistory: [...p.availabilityHistory],
    aliases: p.aliases ? [...p.aliases] : [],
  }));
  const prodMap = new Map(products.map((p) => [p.id, p]));

  const buildOrder = (opts: {
    idx: number;
    daysAgo: number;
    hourCat: number;
    customerName: string;
    customerPhone: string;
    deliveryMethod: 'delivery' | 'pickup';
    areaId: string;
    areaName: string;
    address: string;
    status: Order['status'];
    paymentMethod: Order['paymentMethod'];
    channel: 'web' | 'whatsapp';
    legacyFeeMwk?: number;
    campaignCode?: string;
    itemsSpec: { productId: string; quantity: number }[];
  }): Order => {
    const createdAt = daysAgoIso(opts.daysAgo, opts.hourCat, (opts.idx * 13) % 55);
    const items = opts.itemsSpec
      .map((spec) => {
        const prod = prodMap.get(spec.productId);
        if (!prod) return null;
        return {
          productId: prod.id,
          productName: prod.name,
          categoryId: prod.categoryId,
          unit: prod.unit,
          unitPriceMwk: prod.priceMwk,
          unitCostMwk: prod.unitCostMwk,
          quantity: spec.quantity,
          lineTotalMwk: prod.priceMwk * spec.quantity,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const subtotalMwk = items.reduce((s, i) => s + i.lineTotalMwk, 0);
    // Preserve historical delivery fees for older pre-policy records (>21d ago),
    // and enforce MWK 0 free delivery on recent/current orders.
    const deliveryFeeMwk = opts.daysAgo > 21 && opts.legacyFeeMwk ? opts.legacyFeeMwk : 0;
    const totalMwk = subtotalMwk + deliveryFeeMwk;
    const paid = opts.status === 'delivered' || opts.status === 'dispatched';

    const scheduledDate = daysAgoIso(Math.max(0, opts.daysAgo - 1), 12, 0).slice(0, 10);

    return {
      id: `demo-ord-${opts.idx}`,
      reference: `DEMO-TF-2026-${String(opts.idx).padStart(4, '0')}`,
      customerName: opts.customerName,
      customerPhone: opts.customerPhone,
      deliveryMethod: opts.deliveryMethod,
      deliveryAreaId: opts.deliveryMethod === 'pickup' ? 'pickup' : opts.areaId,
      deliveryAreaName: opts.deliveryMethod === 'pickup' ? 'Farm Pickup (Airwing)' : opts.areaName,
      deliveryAddress: opts.deliveryMethod === 'pickup' ? realDb.deliveryConfig.pickupLocation : opts.address,
      deliveryInstructions: opts.deliveryMethod === 'pickup' ? 'Gate collection' : 'Call on arrival',
      preferredDeliveryWindow: opts.deliveryMethod === 'pickup' ? 'Morning pickup' : 'Wednesday route',
      scheduledCycleNote:
        opts.deliveryMethod === 'pickup'
          ? 'Farm Pickup — Airwing Old Airport'
          : `Wednesday Lilongwe run (${scheduledDate})`,
      scheduledDeliveryDate: scheduledDate,
      isNextCycleOrder: false,
      items,
      subtotalMwk,
      deliveryFeeMwk,
      discountMwk: 0,
      refundedMwk: 0,
      totalMwk,
      paymentStatus: paid ? 'paid' : opts.status === 'confirmed' ? 'partial' : 'unpaid',
      paymentMethod: opts.paymentMethod,
      paidAmountMwk: paid ? totalMwk : opts.status === 'confirmed' ? Math.round(totalMwk * 0.5) : 0,
      campaignCode: opts.campaignCode || '',
      assignedDriver: opts.deliveryMethod === 'pickup' ? '' : opts.idx % 2 === 0 ? 'Kondwani (Van 1)' : 'Ueli / Farm Van',
      status: opts.status,
      orderChannel: opts.channel,
      statusHistory: [{ status: opts.status, changedAt: createdAt, changedBy: 'Demo Snapshot' }],
      adminNotes: 'Illustrative Presentation 2 sample order',
      dispatchedAt: opts.status === 'dispatched' || opts.status === 'delivered' ? daysAgoIso(Math.max(0, opts.daysAgo - 1), 9, 0) : null,
      deliveredAt: opts.status === 'delivered' ? daysAgoIso(Math.max(0, opts.daysAgo - 1), 15, 20) : null,
      createdAt,
      updatedAt: createdAt,
    };
  };

  const orders: Order[] = [
    // Repeat High-Value & Loyal Lilongwe households across weekly Wednesday cycles
    buildOrder({
      idx: 1,
      daysAgo: 42,
      hourCat: 9,
      customerName: 'Chisomo Banda',
      customerPhone: '+265999114201',
      deliveryMethod: 'delivery',
      areaId: 'area-10',
      areaName: 'Area 10',
      address: 'Plot 24, Independence Dr, Area 10',
      status: 'delivered',
      paymentMethod: 'airtel_money',
      channel: 'web',
      legacyFeeMwk: 3000,
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 2 },
        { productId: 'prod-carrots', quantity: 2 },
        { productId: 'prod-herbs', quantity: 2 },
      ],
    }),
    buildOrder({
      idx: 2,
      daysAgo: 28,
      hourCat: 11,
      customerName: 'Chisomo Banda',
      customerPhone: '+265999114201',
      deliveryMethod: 'delivery',
      areaId: 'area-10',
      areaName: 'Area 10',
      address: 'Plot 24, Independence Dr, Area 10',
      status: 'delivered',
      paymentMethod: 'airtel_money',
      channel: 'web',
      legacyFeeMwk: 3000,
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 2 },
        { productId: 'prod-tree-tomato-jam', quantity: 1 },
        { productId: 'prod-carrots', quantity: 2 },
        { productId: 'prod-parsley', quantity: 1 },
      ],
    }),
    buildOrder({
      idx: 3,
      daysAgo: 14,
      hourCat: 14,
      customerName: 'Chisomo Banda',
      customerPhone: '+265999114201',
      deliveryMethod: 'delivery',
      areaId: 'area-10',
      areaName: 'Area 10',
      address: 'Plot 24, Independence Dr, Area 10',
      status: 'delivered',
      paymentMethod: 'airtel_money',
      channel: 'web',
      campaignCode: 'RAINS2026',
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 2 },
        { productId: 'prod-local-chicken', quantity: 1 },
        { productId: 'prod-herbs', quantity: 2 },
      ],
    }),
    buildOrder({
      idx: 4,
      daysAgo: 1,
      hourCat: 10,
      customerName: 'Chisomo Banda',
      customerPhone: '+265999114201',
      deliveryMethod: 'delivery',
      areaId: 'area-10',
      areaName: 'Area 10',
      address: 'Plot 24, Independence Dr, Area 10',
      status: 'confirmed',
      paymentMethod: 'airtel_money',
      channel: 'web',
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 1 },
        { productId: 'prod-carrots', quantity: 3 },
        { productId: 'prod-herbs', quantity: 2 },
        { productId: 'prod-kohlrabi', quantity: 2 },
      ],
    }),
    buildOrder({
      idx: 5,
      daysAgo: 35,
      hourCat: 16,
      customerName: 'Tamanda Phiri',
      customerPhone: '+265888205310',
      deliveryMethod: 'delivery',
      areaId: 'area-3',
      areaName: 'Area 3',
      address: 'Lilongwe Golf Club Road, Plot 11, Area 3',
      status: 'delivered',
      paymentMethod: 'cash_on_delivery',
      channel: 'whatsapp',
      legacyFeeMwk: 2500,
      itemsSpec: [
        { productId: 'prod-carrots', quantity: 2 },
        { productId: 'prod-eggplants', quantity: 2 },
        { productId: 'prod-parsley', quantity: 1 },
      ],
    }),
    buildOrder({
      idx: 6,
      daysAgo: 21,
      hourCat: 15,
      customerName: 'Tamanda Phiri',
      customerPhone: '+265888205310',
      deliveryMethod: 'delivery',
      areaId: 'area-3',
      areaName: 'Area 3',
      address: 'Lilongwe Golf Club Road, Plot 11, Area 3',
      status: 'delivered',
      paymentMethod: 'cash_on_delivery',
      channel: 'whatsapp',
      itemsSpec: [
        { productId: 'prod-carrots', quantity: 2 },
        { productId: 'prod-eggs-tray', quantity: 1 },
        { productId: 'prod-herbs', quantity: 2 },
      ],
    }),
    buildOrder({
      idx: 7,
      daysAgo: 7,
      hourCat: 12,
      customerName: 'Tamanda Phiri',
      customerPhone: '+265888205310',
      deliveryMethod: 'delivery',
      areaId: 'area-3',
      areaName: 'Area 3',
      address: 'Lilongwe Golf Club Road, Plot 11, Area 3',
      status: 'delivered',
      paymentMethod: 'tnm_mpamba',
      channel: 'web',
      itemsSpec: [
        { productId: 'prod-kohlrabi', quantity: 2 },
        { productId: 'prod-tree-tomato-jam', quantity: 1 },
        { productId: 'prod-herbs', quantity: 1 },
      ],
    }),
    buildOrder({
      idx: 8,
      daysAgo: 38,
      hourCat: 9,
      customerName: 'Dr. Mphatso Mwale',
      customerPhone: '+265995441802',
      deliveryMethod: 'delivery',
      areaId: 'area-12',
      areaName: 'Area 12',
      address: 'Area 12 Plot 408 near Bingu St',
      status: 'delivered',
      paymentMethod: 'bank_transfer',
      channel: 'web',
      legacyFeeMwk: 3000,
      itemsSpec: [
        { productId: 'prod-lemon-seedling', quantity: 3 },
        { productId: 'prod-mango-seedling', quantity: 2 },
        { productId: 'prod-papaya-seedling', quantity: 2 },
      ],
    }),
    buildOrder({
      idx: 9,
      daysAgo: 18,
      hourCat: 17,
      customerName: 'Dr. Mphatso Mwale',
      customerPhone: '+265995441802',
      deliveryMethod: 'delivery',
      areaId: 'area-12',
      areaName: 'Area 12',
      address: 'Area 12 Plot 408 near Bingu St',
      status: 'delivered',
      paymentMethod: 'bank_transfer',
      channel: 'web',
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 2 },
        { productId: 'prod-local-chicken', quantity: 1 },
        { productId: 'prod-carrots', quantity: 2 },
      ],
    }),
    buildOrder({
      idx: 10,
      daysAgo: 44,
      hourCat: 10,
      customerName: 'Kondwani Chirwa',
      customerPhone: '+265884772115',
      deliveryMethod: 'delivery',
      areaId: 'area-43',
      areaName: 'Area 43',
      address: 'Ufulu Gardens Lane, Area 43',
      status: 'delivered',
      paymentMethod: 'airtel_money',
      channel: 'web',
      legacyFeeMwk: 3500,
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 1 },
        { productId: 'prod-carrots', quantity: 2 },
        { productId: 'prod-herbs', quantity: 2 },
      ],
    }),
    buildOrder({
      idx: 11,
      daysAgo: 31,
      hourCat: 11,
      customerName: 'Kondwani Chirwa',
      customerPhone: '+265884772115',
      deliveryMethod: 'delivery',
      areaId: 'area-43',
      areaName: 'Area 43',
      address: 'Ufulu Gardens Lane, Area 43',
      status: 'delivered',
      paymentMethod: 'airtel_money',
      channel: 'web',
      legacyFeeMwk: 3500,
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 1 },
        { productId: 'prod-eggplants', quantity: 2 },
      ],
    }),
    // Note: Kondwani Chirwa has 31 days since last order and avg interval 13d -> Overdue / At-Risk!
    buildOrder({
      idx: 12,
      daysAgo: 9,
      hourCat: 15,
      customerName: 'Elena Rossi',
      customerPhone: '+265998553910',
      deliveryMethod: 'pickup',
      areaId: 'pickup',
      areaName: 'Farm Pickup (Airwing)',
      address: realDb.deliveryConfig.pickupLocation,
      status: 'preparing',
      paymentMethod: 'farm_cash',
      channel: 'web',
      itemsSpec: [
        { productId: 'prod-tree-tomato-jam', quantity: 2 },
        { productId: 'prod-kohlrabi', quantity: 2 },
        { productId: 'prod-parsley', quantity: 2 },
      ],
    }),
    buildOrder({
      idx: 13,
      daysAgo: 4,
      hourCat: 13,
      customerName: 'Grace Kamanga',
      customerPhone: '+265992309412',
      deliveryMethod: 'delivery',
      areaId: 'area-9',
      areaName: 'Area 9',
      address: 'Area 9 Likuni Road junction, House 7',
      status: 'dispatched',
      paymentMethod: 'tnm_mpamba',
      channel: 'whatsapp',
      itemsSpec: [
        { productId: 'prod-local-chicken', quantity: 1 },
        { productId: 'prod-carrots', quantity: 2 },
        { productId: 'prod-herbs', quantity: 1 },
      ],
    }),
    buildOrder({
      idx: 14,
      daysAgo: 2,
      hourCat: 16,
      customerName: 'Pemphero Nkhoma',
      customerPhone: '+265881990432',
      deliveryMethod: 'delivery',
      areaId: 'area-14',
      areaName: 'Area 14',
      address: 'Area 14 Civic Centre crescent',
      status: 'pending',
      paymentMethod: 'cash_on_delivery',
      channel: 'whatsapp',
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 1 },
        { productId: 'prod-eggplants', quantity: 2 },
        { productId: 'prod-parsley', quantity: 1 },
      ],
    }),
    buildOrder({
      idx: 15,
      daysAgo: 0,
      hourCat: 9,
      customerName: 'Lumbani Gondwe',
      customerPhone: '+265994112889',
      deliveryMethod: 'delivery',
      areaId: 'area-airwing',
      areaName: 'Airwing / Old Airport',
      address: 'Old Airport Road Plot 9',
      status: 'pending',
      paymentMethod: 'airtel_money',
      channel: 'web',
      campaignCode: 'RAINS2026',
      itemsSpec: [
        { productId: 'prod-lemon-seedling', quantity: 2 },
        { productId: 'prod-acacia-seedling', quantity: 3 },
        { productId: 'prod-carrots', quantity: 1 },
      ],
    }),
    buildOrder({
      idx: 16,
      daysAgo: 0,
      hourCat: 11,
      customerName: 'Dalitso Zimba',
      customerPhone: '+265997810234',
      deliveryMethod: 'pickup',
      areaId: 'pickup',
      areaName: 'Farm Pickup (Airwing)',
      address: realDb.deliveryConfig.pickupLocation,
      status: 'confirmed',
      paymentMethod: 'farm_cash',
      channel: 'web',
      itemsSpec: [
        { productId: 'prod-eggs-tray', quantity: 1 },
        { productId: 'prod-tree-tomato-jam', quantity: 1 },
      ],
    }),
    buildOrder({
      idx: 17,
      daysAgo: 37,
      hourCat: 14,
      customerName: 'Mwai Kumwenda',
      customerPhone: '+265883440128',
      deliveryMethod: 'delivery',
      areaId: 'area-3',
      areaName: 'Area 3',
      address: 'Area 3 Plot 52',
      status: 'delivered',
      paymentMethod: 'cash_on_delivery',
      channel: 'web',
      legacyFeeMwk: 2500,
      itemsSpec: [
        { productId: 'prod-carrots', quantity: 2 },
        { productId: 'prod-herbs', quantity: 2 },
      ],
    }),
  ];

  const expenses: ExpenseRecord[] = [
    {
      id: 'demo-exp-1',
      date: daysAgoIso(24).slice(0, 10),
      category: 'delivery_fuel',
      description: 'Wednesday Lilongwe delivery van diesel (Demo)',
      amountMwk: 42000,
      createdBy: 'Demo Record',
      createdAt: daysAgoIso(24),
    },
    {
      id: 'demo-exp-2',
      date: daysAgoIso(12).slice(0, 10),
      category: 'nursery_inputs',
      description: 'Compost & poly-sleeve bags for citrus/mango nursery (Demo)',
      amountMwk: 28000,
      createdBy: 'Demo Record',
      createdAt: daysAgoIso(12),
    },
    {
      id: 'demo-exp-3',
      date: daysAgoIso(5).slice(0, 10),
      category: 'labour',
      description: 'Weekly harvest packing & orchard weeding support (Demo)',
      amountMwk: 35000,
      createdBy: 'Demo Record',
      createdAt: daysAgoIso(5),
    },
  ];

  const enquiries: GrowerEnquiry[] = [
    {
      id: 'demo-enq-1',
      type: 'product_request',
      productId: 'prod-turkey',
      productName: 'Heritage Free-Range Turkey',
      preferredContactMethod: 'whatsapp',
      name: 'Martha Kachingwe',
      phone: '+265999771004',
      email: '',
      location: 'Area 10, Lilongwe',
      produceOrTopic: '2 Heritage Turkeys for family gathering',
      estimatedVolume: '2 whole dressed birds',
      message: 'Checking availability for end-of-month weekend pickup at Airwing.',
      status: 'new',
      adminNotes: '',
      createdAt: daysAgoIso(1),
      updatedAt: daysAgoIso(1),
    },
    {
      id: 'demo-enq-2',
      type: 'grower_supply',
      preferredContactMethod: 'phone',
      name: 'Benson Kaunda',
      phone: '+265888119900',
      email: 'benson.kaunda@example.mw',
      location: 'Area 43, Lilongwe',
      produceOrTopic: '40 Mango & Citrus Seedlings',
      estimatedVolume: '40 potted trees',
      message: 'Planting small orchard plot during rains — requesting nursery advice.',
      status: 'under_review',
      adminNotes: 'Ueli reviewing seedling stock readiness.',
      createdAt: daysAgoIso(3),
      updatedAt: daysAgoIso(2),
    },
  ];

  const productFollows: ProductFollowRecord[] = [
    {
      id: 'demo-fol-1',
      productId: 'prod-physalis',
      productName: 'Physalis (Cape Gooseberries)',
      contact: '+265998553910',
      channel: 'whatsapp',
      preferredArea: 'Area 10',
      status: 'active',
      createdAt: daysAgoIso(4),
    },
    {
      id: 'demo-fol-2',
      productId: 'prod-orchard-basket',
      productName: 'Orchard Harvest Mix (Passion Fruit & Papaya)',
      contact: '+265991774512',
      channel: 'whatsapp',
      preferredArea: 'Area 3',
      status: 'active',
      createdAt: daysAgoIso(2),
    },
  ];

  const feedbacks: CustomerFeedback[] = [
    {
      id: 'demo-fb-1',
      orderReference: 'DEMO-TF-2026-0003',
      customerName: 'Chisomo Banda',
      rating: 5,
      comment: 'Carrots and fresh eggs arrived crisp on Wednesday morning. Free Area 10 delivery is wonderful.',
      createdAt: daysAgoIso(12),
    },
    {
      id: 'demo-fb-2',
      orderReference: 'DEMO-TF-2026-0007',
      customerName: 'Tamanda Phiri',
      rating: 5,
      comment: 'The Tree Tomato Jam and purple kohlrabi are family favourites in Area 3.',
      createdAt: daysAgoIso(6),
    },
  ];

  const analyticsEvents: AnalyticsEvent[] = [];
  const sampleChannels = ['direct', 'whatsapp', 'campaign', 'instagram'];
  const sampleViewedIds = ['prod-carrots', 'prod-eggs-tray', 'prod-tree-tomato-jam', 'prod-kohlrabi', 'prod-lemon-seedling'];
  for (let i = 0; i < 42; i += 1) {
    const sess = `demo-sess-${i + 1}`;
    const daysAgo = i % 28;
    const channel = sampleChannels[i % sampleChannels.length];
    const prodId = sampleViewedIds[i % sampleViewedIds.length];
    analyticsEvents.push({
      id: `demo-ev-v-${i}`,
      sessionId: sess,
      eventType: 'visit',
      sourceChannel: channel,
      campaignCode: channel === 'campaign' ? 'RAINS2026' : undefined,
      createdAt: daysAgoIso(daysAgo, 9 + (i % 9), 10),
    });
    analyticsEvents.push({
      id: `demo-ev-pv-${i}`,
      sessionId: sess,
      eventType: 'product_view',
      productId: prodId,
      sourceChannel: channel,
      createdAt: daysAgoIso(daysAgo, 9 + (i % 9), 12),
    });
    if (i % 2 === 0) {
      analyticsEvents.push({
        id: `demo-ev-atc-${i}`,
        sessionId: sess,
        eventType: 'add_to_cart',
        productId: prodId,
        sourceChannel: channel,
        createdAt: daysAgoIso(daysAgo, 9 + (i % 9), 15),
      });
    }
    if (i % 3 === 0) {
      analyticsEvents.push({
        id: `demo-ev-chk-${i}`,
        sessionId: sess,
        eventType: 'checkout_start',
        sourceChannel: channel,
        createdAt: daysAgoIso(daysAgo, 9 + (i % 9), 18),
      });
    }
    if (i % 4 === 0) {
      analyticsEvents.push({
        id: `demo-ev-ord-${i}`,
        sessionId: sess,
        eventType: 'order_completed',
        sourceChannel: channel,
        valueMwk: 22000,
        createdAt: daysAgoIso(daysAgo, 9 + (i % 9), 22),
      });
    }
  }
  // Search & zero-result gaps for Intelligence Lab Demo
  const sampleSearches = ['eggs', 'carrots', 'seedlings', 'jam', 'herbs', 'avocado', 'honey'];
  sampleSearches.forEach((q, idx) => {
    const isZero = q === 'avocado' || q === 'honey';
    analyticsEvents.push({
      id: `demo-ev-srch-${idx}`,
      sessionId: `demo-sess-${idx + 1}`,
      eventType: isZero ? 'search_zero_results' : 'search',
      searchQuery: q,
      createdAt: daysAgoIso(idx + 1, 13, 0),
    });
  });

  return {
    ...realDb,
    products,
    orders,
    expenses,
    enquiries,
    productFollows,
    feedbacks,
    analyticsEvents,
    orderSequence: orders.length,
  };
}
