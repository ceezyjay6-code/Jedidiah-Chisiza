import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  createDefaultAlertNotificationConfig,
  createDefaultBackupPolicy,
  createDefaultFeatureFlags,
  createDefaultGrowthModules,
  createDefaultLoyaltyRules,
  createDefaultMaintenanceConfig,
  createDefaultReleaseHistory,
  createDefaultSchedulerJobs,
  createDefaultServiceContract,
} from './growthDefaults.ts';
import type {
  AdminRole,
  AdminSessionRecord,
  AdminUserRecord,
  AuditLogEntry,
  BackupPolicy,
  BackupRecord,
  DeliveryConfig,
  HarvestEdition,
  IntelligenceOverrideConfig,
  MaintenanceConfig,
  OperatorSecurityConfig,
  OwnerSecurityConfig,
  PlatformFeatureFlags,
  Product,
  ProductCategory,
  ProductKind,
  PublicAdminUser,
  StoreDatabase,
} from './types.ts';

const DATA_DIR = process.env.TRIPLEF_DATA_DIR
  ? path.resolve(process.env.TRIPLEF_DATA_DIR)
  : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const BACKUP_PATH = path.join(DATA_DIR, 'store.backup.json');
export const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

const EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_SECRET;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function normalizePhone(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('265') && digits.length >= 12) {
    return digits.slice(0, 12);
  }
  if (digits.startsWith('0') && digits.length === 10) {
    return `265${digits.slice(1)}`;
  }
  if (digits.length === 9 && (digits.startsWith('9') || digits.startsWith('8') || digits.startsWith('7') || digits.startsWith('1'))) {
    return `265${digits}`;
  }
  return digits;
}

export function phonesMatch(a: string, b: string): boolean {
  const normA = normalizePhone(a);
  const normB = normalizePhone(b);
  if (!normA || !normB) return false;
  return normA === normB;
}

export function computeNextDeliveryDateIso(config: DeliveryConfig, isNextCycle: boolean): string {
  // Lilongwe CAT is UTC+2
  const catNow = new Date(Date.now() + 2 * 60 * 60 * 1000);
  const dayNameMap: Record<string, number> = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
  };
  const targetDay = dayNameMap[config.deliveryDays[0] || 'Wednesday'] ?? 3;
  const currentDay = catNow.getUTCDay();
  let daysAhead = (targetDay - currentDay + 7) % 7;
  if (daysAhead === 0 || (isNextCycle && daysAhead <= 1)) {
    daysAhead += 7;
  }
  const scheduled = new Date(catNow.getTime() + daysAhead * 86400000);
  return scheduled.toISOString().slice(0, 10);
}

export function inferProductKind(p: {
  id: string;
  name: string;
  categoryId: string;
  unit: string;
}): ProductKind {
  const lower = `${p.id} ${p.name} ${p.unit}`.toLowerCase();
  if (/\beggs?\b/.test(lower)) return 'egg';
  if (lower.includes('chicken') || lower.includes('turkey') || lower.includes('rooster')) {
    return 'poultry';
  }
  if (lower.includes('seedling') || lower.includes('rootstock') || lower.includes('sucker')) {
    return 'seedling';
  }
  if (lower.includes('jam') || lower.includes('juice') || lower.includes('jar') || lower.includes('litre')) {
    return 'preserve';
  }
  if (lower.includes('parsley') || lower.includes('coriander') || lower.includes('herb') || lower.includes('basil')) {
    return 'herb';
  }
  if (p.categoryId === 'cat-fruits' || lower.includes('physalis') || lower.includes('passion') || lower.includes('papaya')) {
    return 'fruit';
  }
  if (p.categoryId === 'cat-seedlings') return 'seedling';
  if (p.categoryId === 'cat-poultry') return 'poultry';
  return 'vegetable';
}

const DEFAULT_PRODUCT_ENRICHMENT: Record<
  string,
  {
    aliases: string[];
    orderingConditions: string;
    onDemand: boolean;
    foodBoxEligible: boolean;
  }
> = {
  'prod-carrots': {
    aliases: ['carrot', 'root vegetables', 'kaloti'],
    orderingConditions: 'Harvested fresh for Wednesday delivery or Airwing farm pickup.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-kohlrabi': {
    aliases: ['cabbage turnip', 'stem turnip', 'purple kohlrabi'],
    orderingConditions: 'Picked the morning of market and Wednesday delivery runs.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-eggplants': {
    aliases: ['aubergine', 'brinjal', 'magadi', 'eggplant'],
    orderingConditions: 'Fresh field harvest; included in weekly Lilongwe deliveries.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-parsley': {
    aliases: ['herbs', 'garnish', 'curly parsley'],
    orderingConditions: 'Cut fresh to order from irrigated herb beds.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-herbs': {
    aliases: ['dhania', 'cilantro', 'basil', 'culinary herbs', 'coriander'],
    orderingConditions: 'Freshly tied bundles harvested for Wednesday boxes and market stalls.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-tree-tomato-jam': {
    aliases: ['tamarillo', 'preserves', 'jam', 'malawi gourmet'],
    orderingConditions: 'Sealed 250 ml glass jar; travels well with Wednesday Lilongwe orders.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-physalis': {
    aliases: ['cape gooseberry', 'golden berry', 'tickling berry'],
    orderingConditions: 'Seasonal orchard harvest packed in 150 g punnets.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-orchard-basket': {
    aliases: ['passion fruit', 'pawpaw', 'papaya', 'maracuja'],
    orderingConditions: 'Seasonal orchard harvest selection; varies slightly by weekly ripeness.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-lemon-seedling': {
    aliases: ['citrus', 'lemon tree', 'nursery'],
    orderingConditions: 'Potted in nursery poly-sleeve; available for Airwing pickup or Wednesday delivery van space permitting.',
    onDemand: false,
    foodBoxEligible: false,
  },
  'prod-mango-seedling': {
    aliases: ['mango tree', 'grafted mango', 'nursery'],
    orderingConditions: 'Potted nursery tree; confirm delivery van capacity for bulk nursery orders.',
    onDemand: false,
    foodBoxEligible: false,
  },
  'prod-papaya-seedling': {
    aliases: ['pawpaw seedling', 'carica papaya', 'nursery'],
    orderingConditions: 'Hardy potted nursery seedling; ready for transplanting.',
    onDemand: false,
    foodBoxEligible: false,
  },
  'prod-citrus-trifoliata': {
    aliases: ['rootstock', 'trifoliate orange', 'grafting stock'],
    orderingConditions: 'Nursery rootstock seedling; Airwing gate collection or Wednesday van.',
    onDemand: false,
    foodBoxEligible: false,
  },
  'prod-acacia-seedling': {
    aliases: ['agroforestry', 'nitrogen fixer', 'shade tree', 'living fence'],
    orderingConditions: 'Nursery poly-sleeve tree seedling; bulk nursery enquiries welcome.',
    onDemand: false,
    foodBoxEligible: false,
  },
  'prod-eggs-tray': {
    aliases: ['mazira', 'free range eggs', 'tray of 30', 'large eggs'],
    orderingConditions: 'Packed securely in 30-egg trays for Wednesday route or Airwing pickup.',
    onDemand: false,
    foodBoxEligible: true,
  },
  'prod-local-chicken': {
    aliases: ['nkhuku', 'whole chicken', 'village chicken', 'free range poultry'],
    orderingConditions: 'Supplied on demand (live or freshly dressed) when ordered by Tuesday cutoff.',
    onDemand: true,
    foodBoxEligible: true,
  },
  'prod-turkey': {
    aliases: ['piripiri', 'turkey', 'heritage poultry', 'dressed turkey'],
    orderingConditions: 'Available on demand / seasonally; slaughtered weight confirmed prior to dispatch.',
    onDemand: true,
    foodBoxEligible: false,
  },
};

function enrichProduct(p: Product): Product {
  const kind = p.productKind || inferProductKind(p);
  const defaults = DEFAULT_PRODUCT_ENRICHMENT[p.id];
  return {
    ...p,
    productKind: kind,
    aliases: Array.isArray(p.aliases) ? p.aliases : defaults?.aliases || [],
    orderingConditions:
      typeof p.orderingConditions === 'string' && p.orderingConditions.trim()
        ? p.orderingConditions
        : defaults?.orderingConditions ||
          (kind === 'poultry'
            ? 'Prepared to order; confirm dressed or live preference at checkout.'
            : kind === 'seedling'
              ? 'Potted nursery plant available at Airwing Old Airport or Wednesday delivery.'
              : 'Harvested fresh for scheduled Wednesday delivery or Airwing pickup.'),
    onDemand:
      p.onDemand !== undefined
        ? Boolean(p.onDemand)
        : defaults?.onDemand ?? kind === 'poultry',
    foodBoxEligible:
      p.foodBoxEligible !== undefined
        ? Boolean(p.foodBoxEligible)
        : defaults?.foodBoxEligible ?? (kind !== 'seedling' && kind !== 'poultry'),
    isNewArrival: Boolean(p.isNewArrival),
  };
}

export function buildEditionSnapshotItems(
  products: Product[],
  categories: ProductCategory[]
): HarvestEdition['items'] {
  const catMap = new Map(categories.map((c) => [c.id, c.name]));
  return products
    .filter((p) => p.published)
    .map((p) => ({
      productId: p.id,
      productName: p.name,
      categoryName: catMap.get(p.categoryId) || p.categoryId,
      productKind: p.productKind || inferProductKind(p),
      unit: p.unit,
      priceMwk: p.priceMwk,
      availability: p.availability,
      onDemand: Boolean(p.onDemand),
      foodBoxEligible: p.foodBoxEligible !== undefined ? Boolean(p.foodBoxEligible) : true,
      isNewArrival: Boolean(p.isNewArrival),
    }));
}

function createInitialEdition(
  products: Product[],
  categories: ProductCategory[],
  config: DeliveryConfig,
  verifiedTimestamp: string
): HarvestEdition {
  const datePart = verifiedTimestamp.slice(0, 10);
  return {
    id: 'edition-current-initial',
    title: 'Current Farm Harvest List',
    editionCode: datePart,
    status: 'active',
    publishedAt: verifiedTimestamp,
    validFrom: datePart,
    validUntil: '',
    marketNote: 'Available for Wednesday Lilongwe delivery & Airwing farm gate pickup',
    orderCutoffNote: `Order until ${config.cutoffDayLabel} ${String(config.cutoffHourLocal).padStart(2, '0')}:${String(config.cutoffMinuteLocal).padStart(2, '0')} CAT`,
    items: buildEditionSnapshotItems(products, categories),
    createdAt: verifiedTimestamp,
    updatedAt: verifiedTimestamp,
    createdBy: 'System Harvest Catalogue',
  };
}

function createInitialDatabase(): StoreDatabase {
  const timestamp = nowIso();
  const makeProd = (
    p: Omit<
      StoreDatabase['products'][number],
      'unitCostMwk' | 'published' | 'availabilityHistory' | 'createdAt' | 'updatedAt'
    >
  ) => ({
    ...p,
    unitCostMwk: null,
    published: true,
    availabilityHistory: [
      {
        status: p.availability,
        stockQuantity: p.stockQuantity,
        changedAt: timestamp,
        changedBy: 'System Initial Catalogue',
      },
    ],
    createdAt: timestamp,
    updatedAt: timestamp,
  });

  return {
    categories: [
      {
        id: 'cat-vegetables',
        name: 'Fresh Vegetables',
        slug: 'fresh-vegetables',
        description: 'Chemical-free carrots, kohlrabi, leeks, eggplants, and kitchen herbs.',
        sortOrder: 1,
        active: true,
      },
      {
        id: 'cat-fruits',
        name: 'Fruits',
        slug: 'fruits',
        description: 'Tree-ripened passion fruit, physalis, papayas, and small-batch preserves.',
        sortOrder: 2,
        active: true,
      },
      {
        id: 'cat-seedlings',
        name: 'Seedlings',
        slug: 'seedlings',
        description: 'Hardy nursery fruit trees and agroforestry seedlings raised at Airwing.',
        sortOrder: 3,
        active: true,
      },
      {
        id: 'cat-poultry',
        name: 'Free-Range Poultry',
        slug: 'free-range-poultry',
        description: 'Fresh farm eggs, local chickens, and free-range heritage turkeys.',
        sortOrder: 4,
        active: true,
      },
    ],
    products: [
      makeProd({
        id: 'prod-carrots',
        name: 'Fresh Farm Carrots',
        categoryId: 'cat-vegetables',
        priceMwk: 3000,
        unit: 'Per kg',
        description: 'Sweet, crisp carrots harvested fresh from mulched permaculture beds.',
        growingNotes: 'Grown without synthetic chemicals at Airwing Old Airport, Lilongwe.',
        imageUrl: '/assets/aistudio/1795672554029_10cab04a.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: true,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-kohlrabi',
        name: 'Purple & Green Kohlrabi',
        categoryId: 'cat-vegetables',
        priceMwk: 3000,
        unit: 'Per kg',
        description: 'Tender purple and green kohlrabi bulbs harvested at peak crunch.',
        growingNotes: 'Picked the morning of market and Wednesday delivery runs.',
        imageUrl: '/assets/aistudio/1795672067788_1abe3687.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: true,
        seasonal: true,
      }),
      makeProd({
        id: 'prod-eggplants',
        name: 'Purple & White Eggplants',
        categoryId: 'cat-vegetables',
        priceMwk: 3000,
        unit: 'Per kg',
        description: 'Glossy heirloom purple and white aubergines grown in compost-rich beds.',
        growingNotes: 'Naturally pollinated and mulched for tender texture.',
        imageUrl: '/assets/aistudio/1795671861484_0850e69e.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: false,
        seasonal: true,
      }),
      makeProd({
        id: 'prod-parsley',
        name: 'Fresh Curly Parsley',
        categoryId: 'cat-vegetables',
        priceMwk: 2000,
        unit: 'Per bundle',
        description: 'Fragrant, bright green curly parsley tied in generous kitchen bundles.',
        growingNotes: 'Cut fresh from irrigated herb beds.',
        imageUrl: '/assets/aistudio/1795672544065_6b3c6ec3.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: false,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-herbs',
        name: 'Fresh Coriander & Culinary Herbs',
        categoryId: 'cat-vegetables',
        priceMwk: 2000,
        unit: 'Per bundle',
        description: 'Aromatic coriander, basil, and fresh garden herbs cut to order.',
        growingNotes: 'Grown in mixed companion rows alongside vegetables.',
        imageUrl: '/assets/aistudio/1795671909610_780356e8.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: false,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-tree-tomato-jam',
        name: 'Tree Tomato Jam (Malawi Gourmet)',
        categoryId: 'cat-fruits',
        priceMwk: 15000,
        unit: '250 ml jar',
        description: 'Handcrafted small-batch tree tomato jam produced at Triple F Permaculture.',
        growingNotes: 'Made from orchard-grown tree tomatoes harvested on the farm.',
        imageUrl: '/assets/aistudio/1795671834635_95b73d9d.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: true,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-physalis',
        name: 'Physalis (Cape Gooseberries)',
        categoryId: 'cat-fruits',
        priceMwk: 2500,
        unit: '150 g punnet',
        description: 'Sweet-tart golden physalis berries packed fresh in clear punnets.',
        growingNotes: 'Sun-ripened tickling berries picked by hand.',
        imageUrl: '/assets/aistudio/1795672185142_7312606f.jpg',
        availability: 'seasonal',
        stockQuantity: null,
        featured: true,
        seasonal: true,
      }),
      makeProd({
        id: 'prod-orchard-basket',
        name: 'Orchard Harvest Mix (Passion Fruit & Papaya)',
        categoryId: 'cat-fruits',
        priceMwk: 5000,
        unit: '1 kg selection',
        description: 'Purple and yellow passion fruits paired with seasonal orchard fruit.',
        growingNotes: 'Tree-ripened in deeply mulched food-forest rows.',
        imageUrl: '/assets/aistudio/1795672593578_ebfe4036.jpg',
        availability: 'seasonal',
        stockQuantity: null,
        featured: false,
        seasonal: true,
      }),
      makeProd({
        id: 'prod-lemon-seedling',
        name: 'Citrus Lemon Seedling',
        categoryId: 'cat-seedlings',
        priceMwk: 5000,
        unit: 'Potted seedling',
        description: 'Vigorous nursery-grown citrus seedling hardened for Malawian soils.',
        growingNotes: 'Raised under nursery care at Airwing Old Airport.',
        imageUrl: '/assets/aistudio/1795672238411_b2ea177a.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: true,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-mango-seedling',
        name: 'Mango Seedling',
        categoryId: 'cat-seedlings',
        priceMwk: 6000,
        unit: 'Potted seedling',
        description: 'Healthy grafted and nursery-hardened mango tree ready for planting.',
        growingNotes: 'Ideal for planting pits prepared with composted manure and mulch.',
        imageUrl: '/assets/aistudio/1795672663191_6545f78a.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: false,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-papaya-seedling',
        name: 'Papaya Seedling (Carica papaya)',
        categoryId: 'cat-seedlings',
        priceMwk: 5000,
        unit: 'Potted seedling',
        description: 'Fast-growing papaya seedlings germinated from fresh orchard fruit seed.',
        growingNotes: 'Strong root establishment in poly-sleeve nursery pots.',
        imageUrl: '/assets/aistudio/1795672422095_a792332f.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: false,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-citrus-trifoliata',
        name: 'Citrus Rootstock Seedling (Citrus trifoliata)',
        categoryId: 'cat-seedlings',
        priceMwk: 5000,
        unit: 'Potted seedling',
        description: 'Resilient trifoliate orange rootstock raised for orchard grafting.',
        growingNotes: 'Selected for disease tolerance and vigorous root systems.',
        imageUrl: '/assets/aistudio/1795672231151_8a49e8ad.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: false,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-acacia-seedling',
        name: 'Agroforestry Acacia Seedling',
        categoryId: 'cat-seedlings',
        priceMwk: 5000,
        unit: 'Potted seedling',
        description: 'Nitrogen-fixing Acacia tree seedling for shade belts and living fences.',
        growingNotes: 'Proven in Triple F agroforestry rows to enrich farm soil.',
        imageUrl: '/assets/aistudio/1795672235361_ade4a39f.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: false,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-eggs-tray',
        name: 'Fresh Farm Eggs (Large)',
        categoryId: 'cat-poultry',
        priceMwk: 15000,
        unit: 'Tray of 30 eggs',
        description: 'Freshly gathered eggs from free-ranging hens raised on natural forage.',
        growingNotes: 'Collected daily from our open poultry runs.',
        imageUrl: '/assets/aistudio/1795672739289_e08efe2b.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: true,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-local-chicken',
        name: 'Free-Range Local Chicken (Adult)',
        categoryId: 'cat-poultry',
        priceMwk: 25000,
        unit: 'Whole bird',
        description: 'Pasture-raised local chicken foraging freely on orchard grass and greens.',
        growingNotes: 'Available live or freshly dressed to order for Wednesday delivery.',
        imageUrl: '/assets/aistudio/1795672672974_ca5ea720.jpg',
        availability: 'available',
        stockQuantity: null,
        featured: false,
        seasonal: false,
      }),
      makeProd({
        id: 'prod-turkey',
        name: 'Heritage Free-Range Turkey',
        categoryId: 'cat-poultry',
        priceMwk: 20000,
        unit: 'Per kg (slaughtered)',
        description: 'Slow-grown free-range heritage turkey raised outdoors in open pasture.',
        growingNotes: 'Prepared to order; final bird weight confirmed before dispatch.',
        imageUrl: '/assets/aistudio/1795672766963_a632e36a.jpg',
        availability: 'seasonal',
        stockQuantity: null,
        featured: false,
        seasonal: true,
      }),
    ],
    deliveryConfig: {
      scheduleSummary:
        'Order until Tuesday evening for Wednesday deliveries across Lilongwe (Areas 3, 9, 10, 12, 14, 43, and Airwing).',
      deliveryDays: ['Wednesday'],
      cutoffDayLabel: 'Tuesday',
      cutoffHourLocal: 18,
      cutoffMinuteLocal: 0,
      vehicleDispatched: false,
      allowNextCycleQueueing: true,
      nextDeliveryDateText: 'Next Wednesday Lilongwe run',
      dispatchedNotice:
        'This week’s Wednesday delivery run is underway. New orders will be scheduled for next Wednesday.',
      pickupAvailable: true,
      pickupLocation: 'Triple F Permaculture Farm — Airwing Old Airport, Lilongwe',
      pickupFeeMwk: 0,
      whatsappNumber: '+265984892224',
      areas: [
        {
          id: 'area-3',
          name: 'Area 3',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Wednesday route · Free delivery',
        },
        {
          id: 'area-9',
          name: 'Area 9',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Wednesday route · Free delivery',
        },
        {
          id: 'area-10',
          name: 'Area 10',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Wednesday route · Free delivery',
        },
        {
          id: 'area-12',
          name: 'Area 12',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Wednesday route · Free delivery',
        },
        {
          id: 'area-14',
          name: 'Area 14',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Wednesday route · Free delivery',
        },
        {
          id: 'area-43',
          name: 'Area 43',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Wednesday route · Free delivery',
        },
        {
          id: 'area-airwing',
          name: 'Airwing / Old Airport',
          feeMwk: 0,
          freeDeliveryThresholdMwk: null,
          minimumOrderMwk: 0,
          active: true,
          notes: 'Close to farm gate · Free delivery',
        },
      ],
      updatedAt: timestamp,
    },
    orders: [],
    feedbacks: [],
    enquiries: [],
    productFollows: [],
    intelligenceConfig: {
      smartRankingEnabled: true,
      basketRecommendationsEnabled: true,
      pinnedProductIds: [],
      suppressedProductIds: [],
      updatedAt: timestamp,
    },
    campaigns: [
      {
        id: 'camp-rainy-planting',
        name: 'Rainy-Season Tree Planting & Fresh Harvest',
        code: 'RAINS2026',
        seasonTag: 'rainy',
        active: false,
        startDate: timestamp.slice(0, 10),
        endDate: '2027-03-31',
        headline: 'Plant hardy fruit trees this rainy season alongside weekly farm produce.',
        description:
          'Nursery-raised citrus, mango, and papaya seedlings prepared for Lilongwe gardens.',
        featuredProductIds: [
          'prod-lemon-seedling',
          'prod-mango-seedling',
          'prod-papaya-seedling',
          'prod-tree-tomato-jam',
        ],
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    expenses: [],
    analyticsEvents: [],
    auditLogs: [],
    adminUsers: [],
    siteContent: {
      heroTitle: 'Fresh From The Farm.',
      heroSubtitle:
        'Discover fresh seasonal produce, quality seedlings and free-range poultry directly from Triple F Permaculture.',
      heroPhilosophy:
        'We don’t earn money by doing useful things. We do useful things to earn money.',
      growerSectionIntro:
        'Questions about bulk seedlings, wholesale produce, or working with Triple F Permaculture? Send a message directly to our farm team in Lilongwe.',
      updatedAt: timestamp,
    },
    harvestEditions: [],
    orderSequence: 0,
    customerConsents: [],
    outreachLogs: [],
    documentImports: [],
    growerSubmissions: [],
    pulseActionStates: {},
    sourcingRecords: [],
  };
}

export function hydrateDatabase(rawDb: Partial<StoreDatabase>): StoreDatabase {
  const defaults = createInitialDatabase();
  const categories = Array.isArray(rawDb.categories) ? rawDb.categories : defaults.categories;
  const products = (Array.isArray(rawDb.products) ? rawDb.products : defaults.products).map((p) =>
    enrichProduct({
      ...p,
      unitCostMwk: p.unitCostMwk ?? null,
      published: p.published !== undefined ? Boolean(p.published) : true,
      availabilityHistory: Array.isArray(p.availabilityHistory)
        ? p.availabilityHistory
        : [
            {
              status: p.availability,
              stockQuantity: p.stockQuantity ?? null,
              changedAt: p.updatedAt || nowIso(),
              changedBy: 'System Migration',
            },
          ],
    })
  );
  const rawDeliveryConfig = rawDb.deliveryConfig || defaults.deliveryConfig;
  const rawAreas = Array.isArray(rawDeliveryConfig.areas)
    ? rawDeliveryConfig.areas
    : defaults.deliveryConfig.areas;
  // Enforce Triple F Free Delivery policy across all active/configured zones
  // (Historical order fees recorded inside rawDb.orders remain untouched.)
  const deliveryConfig: DeliveryConfig = {
    ...defaults.deliveryConfig,
    ...rawDeliveryConfig,
    pickupFeeMwk: 0,
    whatsappNumber: rawDeliveryConfig.whatsappNumber || '+265984892224',
    areas: rawAreas.map((area) => ({
      ...area,
      feeMwk: 0,
      freeDeliveryThresholdMwk: null,
      minimumOrderMwk: 0,
    })),
  };
  const siteContent = rawDb.siteContent || defaults.siteContent;
  const existingEditions = Array.isArray(rawDb.harvestEditions) ? rawDb.harvestEditions : [];
  const harvestEditions =
    existingEditions.length > 0
      ? existingEditions
      : [
          createInitialEdition(
            products,
            categories,
            deliveryConfig,
            siteContent.updatedAt || nowIso()
          ),
        ];

  const db: StoreDatabase = {
    categories,
    products,
    harvestEditions,
    deliveryConfig,
    orders: (Array.isArray(rawDb.orders) ? rawDb.orders : []).map((o) => {
      const legacyStatus = (o.status as string) === 'processing'
        ? 'preparing'
        : (o.status as string) === 'completed'
          ? 'delivered'
          : o.status;
      return {
        ...o,
        status: legacyStatus,
        scheduledDeliveryDate: o.scheduledDeliveryDate || o.createdAt.slice(0, 10),
        discountMwk: o.discountMwk ?? 0,
        refundedMwk: o.refundedMwk ?? 0,
        paymentStatus: o.paymentStatus || 'unpaid',
        paymentMethod: o.paymentMethod || 'cash_on_delivery',
        paidAmountMwk: o.paidAmountMwk ?? 0,
        paymentReference: o.paymentReference || '',
        paymentVerifiedBy: o.paymentVerifiedBy || undefined,
        paymentVerifiedAt: o.paymentVerifiedAt || undefined,
        campaignCode: o.campaignCode || '',
        assignedDriver: o.assignedDriver || '',
        assignedDriverId: o.assignedDriverId || undefined,
        failedDeliveryReason: o.failedDeliveryReason || undefined,
        deliveryProofNote: o.deliveryProofNote || undefined,
        marketingOptIn: Boolean(o.marketingOptIn),
        adminNotes: o.adminNotes || '',
        dispatchedAt: o.dispatchedAt ?? null,
        deliveredAt: o.deliveredAt ?? null,
        statusHistory: Array.isArray(o.statusHistory)
          ? o.statusHistory
          : [{ status: legacyStatus, changedAt: o.createdAt, changedBy: 'Customer Checkout' }],
        items: (o.items || []).map((i) => ({
          ...i,
          categoryId: i.categoryId || '',
          unitCostMwk: i.unitCostMwk ?? null,
        })),
      };
    }),
    feedbacks: Array.isArray(rawDb.feedbacks) ? rawDb.feedbacks : [],
    enquiries: (Array.isArray(rawDb.enquiries) ? rawDb.enquiries : []).map((e) => ({
      ...e,
      status: e.status || 'new',
      adminNotes: e.adminNotes || '',
      updatedAt: e.updatedAt || e.createdAt,
    })),
    productFollows: Array.isArray(rawDb.productFollows) ? rawDb.productFollows : [],
    intelligenceConfig: hydrateIntelligenceConfig(rawDb.intelligenceConfig),
    campaigns: Array.isArray(rawDb.campaigns) ? rawDb.campaigns : defaults.campaigns,
    expenses: Array.isArray(rawDb.expenses) ? rawDb.expenses : [],
    analyticsEvents: Array.isArray(rawDb.analyticsEvents) ? rawDb.analyticsEvents : [],
    auditLogs: Array.isArray(rawDb.auditLogs) ? rawDb.auditLogs : [],
    adminUsers: Array.isArray(rawDb.adminUsers) ? rawDb.adminUsers : [],
    siteContent,
    orderSequence: typeof rawDb.orderSequence === 'number' ? rawDb.orderSequence : 0,
    customerConsents: Array.isArray(rawDb.customerConsents) ? rawDb.customerConsents : [],
    outreachLogs: Array.isArray(rawDb.outreachLogs) ? rawDb.outreachLogs : [],
    documentImports: Array.isArray(rawDb.documentImports) ? rawDb.documentImports : [],
    growerSubmissions: Array.isArray(rawDb.growerSubmissions) ? rawDb.growerSubmissions : [],
    pulseActionStates:
      rawDb.pulseActionStates && typeof rawDb.pulseActionStates === 'object'
        ? rawDb.pulseActionStates
        : {},
    ownerSecurity:
      rawDb.ownerSecurity && typeof rawDb.ownerSecurity === 'object'
        ? hydrateOwnerSecurity(rawDb.ownerSecurity)
        : undefined,
    adminSessions: Array.isArray(rawDb.adminSessions) ? rawDb.adminSessions : [],
    operatorSecurity:
      rawDb.operatorSecurity && typeof rawDb.operatorSecurity === 'object'
        ? hydrateOperatorSecurity(rawDb.operatorSecurity)
        : undefined,
    featureFlags: hydrateFeatureFlags(rawDb.featureFlags),
    configHistory: Array.isArray(rawDb.configHistory) ? rawDb.configHistory : [],
    maintenanceConfig: hydrateMaintenanceConfig(rawDb.maintenanceConfig),
    backupPolicy: hydrateBackupPolicy(rawDb.backupPolicy),
    backupRecords: Array.isArray(rawDb.backupRecords) ? rawDb.backupRecords : [],
    operatorAlerts: Array.isArray(rawDb.operatorAlerts) ? rawDb.operatorAlerts : [],
    alertNotificationConfig:
      rawDb.alertNotificationConfig && typeof rawDb.alertNotificationConfig === 'object'
        ? {
            ...createDefaultAlertNotificationConfig(nowIso()),
            ...rawDb.alertNotificationConfig,
            recipients: Array.isArray(rawDb.alertNotificationConfig.recipients)
              ? rawDb.alertNotificationConfig.recipients.filter((r): r is string => typeof r === 'string')
              : [],
          }
        : createDefaultAlertNotificationConfig(nowIso()),
    systemErrorLogs: Array.isArray(rawDb.systemErrorLogs) ? rawDb.systemErrorLogs : [],
    incidents: Array.isArray(rawDb.incidents) ? rawDb.incidents : [],
    operatorTasks: Array.isArray(rawDb.operatorTasks) ? rawDb.operatorTasks : [],
    releases:
      Array.isArray(rawDb.releases) && rawDb.releases.length > 0
        ? rawDb.releases
        : createDefaultReleaseHistory(nowIso()),
    schedulerJobs: mergeSchedulerJobs(rawDb.schedulerJobs),
    algorithmConfigs:
      rawDb.algorithmConfigs && typeof rawDb.algorithmConfigs === 'object'
        ? rawDb.algorithmConfigs
        : {},
    algorithmConfigHistory: Array.isArray(rawDb.algorithmConfigHistory)
      ? rawDb.algorithmConfigHistory
      : [],
    growthModules: mergeGrowthModules(rawDb.growthModules),
    experiments: Array.isArray(rawDb.experiments) ? rawDb.experiments : [],
    experimentEvents: Array.isArray(rawDb.experimentEvents) ? rawDb.experimentEvents : [],
    referralRecords: Array.isArray(rawDb.referralRecords) ? rawDb.referralRecords : [],
    replenishmentPreferences: Array.isArray(rawDb.replenishmentPreferences)
      ? rawDb.replenishmentPreferences
      : [],
    loyaltyEntries: Array.isArray(rawDb.loyaltyEntries) ? rawDb.loyaltyEntries : [],
    loyaltyRules:
      rawDb.loyaltyRules && typeof rawDb.loyaltyRules === 'object'
        ? { ...createDefaultLoyaltyRules(), ...rawDb.loyaltyRules }
        : createDefaultLoyaltyRules(),
    serviceContract:
      rawDb.serviceContract && typeof rawDb.serviceContract === 'object'
        ? {
            ...createDefaultServiceContract(nowIso()),
            ...rawDb.serviceContract,
            paymentHistory: Array.isArray(rawDb.serviceContract.paymentHistory)
              ? rawDb.serviceContract.paymentHistory
              : [],
            statusHistory: Array.isArray(rawDb.serviceContract.statusHistory)
              ? rawDb.serviceContract.statusHistory
              : [],
            serviceStatus:
              rawDb.serviceContract.serviceStatus ||
              (rawDb.serviceContract.agreementStatus === 'active' ? 'active' : 'draft_unconfigured'),
          }
        : createDefaultServiceContract(nowIso()),
    uptimeHeartbeats: Array.isArray(rawDb.uptimeHeartbeats) ? rawDb.uptimeHeartbeats : [],
    reviewQueue: Array.isArray(rawDb.reviewQueue) ? rawDb.reviewQueue : [],
    sourcingRecords: Array.isArray(rawDb.sourcingRecords) ? rawDb.sourcingRecords : [],
  };
  return db;
}

function hydrateFeatureFlags(raw?: Partial<PlatformFeatureFlags>): PlatformFeatureFlags {
  const defaults = createDefaultFeatureFlags(nowIso());
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    smartRanking: raw.smartRanking !== undefined ? Boolean(raw.smartRanking) : defaults.smartRanking,
    basketRecommendations:
      raw.basketRecommendations !== undefined
        ? Boolean(raw.basketRecommendations)
        : defaults.basketRecommendations,
    growthEngine: raw.growthEngine !== undefined ? Boolean(raw.growthEngine) : defaults.growthEngine,
    experiments: raw.experiments !== undefined ? Boolean(raw.experiments) : defaults.experiments,
    farmBoxBuilder:
      raw.farmBoxBuilder !== undefined ? Boolean(raw.farmBoxBuilder) : defaults.farmBoxBuilder,
    productFollows:
      raw.productFollows !== undefined ? Boolean(raw.productFollows) : defaults.productFollows,
    openMeteoWeather:
      raw.openMeteoWeather !== undefined
        ? Boolean(raw.openMeteoWeather)
        : defaults.openMeteoWeather,
    geminiAnalyst:
      raw.geminiAnalyst !== undefined ? Boolean(raw.geminiAnalyst) : defaults.geminiAnalyst,
    inboxIngest: raw.inboxIngest !== undefined ? Boolean(raw.inboxIngest) : defaults.inboxIngest,
    outreach: raw.outreach !== undefined ? Boolean(raw.outreach) : defaults.outreach,
    readOnlyMode: raw.readOnlyMode !== undefined ? Boolean(raw.readOnlyMode) : defaults.readOnlyMode,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : defaults.updatedAt,
    updatedBy: typeof raw.updatedBy === 'string' && raw.updatedBy ? raw.updatedBy : defaults.updatedBy,
    version: typeof raw.version === 'number' && raw.version >= 1 ? raw.version : 1,
  };
}

function hydrateMaintenanceConfig(raw?: Partial<MaintenanceConfig>): MaintenanceConfig {
  const defaults = createDefaultMaintenanceConfig(nowIso());
  if (!raw || typeof raw !== 'object') return defaults;
  return {
    enabled: Boolean(raw.enabled),
    mode: raw.mode === 'emergency' ? 'emergency' : 'scheduled',
    message: typeof raw.message === 'string' && raw.message.trim() ? raw.message.trim() : defaults.message,
    expectedReturnAt: typeof raw.expectedReturnAt === 'string' ? raw.expectedReturnAt : '',
    autoClearAt: typeof raw.autoClearAt === 'string' ? raw.autoClearAt : '',
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : defaults.updatedAt,
    updatedBy: typeof raw.updatedBy === 'string' && raw.updatedBy ? raw.updatedBy : defaults.updatedBy,
  };
}

function hydrateBackupPolicy(raw?: Partial<BackupPolicy>): BackupPolicy {
  const defaults = createDefaultBackupPolicy();
  if (!raw || typeof raw !== 'object') return defaults;
  const retentionCount = Number(raw.retentionCount);
  const maxBackupAgeHours = Number(raw.maxBackupAgeHours);
  const storageSoftLimitMb = Number(raw.storageSoftLimitMb);
  return {
    retentionCount:
      Number.isFinite(retentionCount) && retentionCount >= 3 && retentionCount <= 60
        ? Math.round(retentionCount)
        : defaults.retentionCount,
    maxBackupAgeHours:
      Number.isFinite(maxBackupAgeHours) && maxBackupAgeHours >= 1 && maxBackupAgeHours <= 168
        ? Math.round(maxBackupAgeHours)
        : defaults.maxBackupAgeHours,
    storageSoftLimitMb:
      Number.isFinite(storageSoftLimitMb) && storageSoftLimitMb >= 5 && storageSoftLimitMb <= 500
        ? Math.round(storageSoftLimitMb)
        : defaults.storageSoftLimitMb,
  };
}

function hydrateOperatorSecurity(raw: Partial<OperatorSecurityConfig>): OperatorSecurityConfig | undefined {
  if (!raw.passcodeHash || !raw.passcodeSalt) return undefined;
  return {
    operatorId: raw.operatorId || 'platform-operator',
    operatorName:
      typeof raw.operatorName === 'string' && raw.operatorName.trim()
        ? raw.operatorName.trim()
        : 'Platform Operator',
    operatorEmail:
      typeof raw.operatorEmail === 'string' && raw.operatorEmail.trim()
        ? raw.operatorEmail.trim().toLowerCase()
        : 'operator@triplefpermaculture.mw',
    passcodeHash: String(raw.passcodeHash),
    passcodeSalt: String(raw.passcodeSalt),
    passcodeVersion:
      typeof raw.passcodeVersion === 'number' && raw.passcodeVersion >= 1
        ? Math.floor(raw.passcodeVersion)
        : 1,
    passcodeUpdatedAt:
      typeof raw.passcodeUpdatedAt === 'string' && raw.passcodeUpdatedAt
        ? raw.passcodeUpdatedAt
        : nowIso(),
    recoveryNote:
      typeof raw.recoveryNote === 'string' && raw.recoveryNote.trim()
        ? raw.recoveryNote.trim()
        : 'Operator recovery may be authorized via OPERATOR_PASSCODE env or Owner master access.',
    lastOperatorVisitAt:
      typeof raw.lastOperatorVisitAt === 'string' && raw.lastOperatorVisitAt
        ? raw.lastOperatorVisitAt
        : undefined,
  };
}

function mergeSchedulerJobs(rawJobs?: StoreDatabase['schedulerJobs']) {
  const defaults = createDefaultSchedulerJobs();
  if (!Array.isArray(rawJobs) || rawJobs.length === 0) return defaults;
  const existingMap = new Map(rawJobs.map((j) => [j.jobId, j]));
  return defaults.map((def) => {
    const existing = existingMap.get(def.jobId);
    return existing ? { ...def, ...existing } : def;
  });
}

function mergeGrowthModules(rawModules?: StoreDatabase['growthModules']) {
  const defaults = createDefaultGrowthModules(nowIso());
  if (!Array.isArray(rawModules) || rawModules.length === 0) return defaults;
  const existingMap = new Map(rawModules.map((m) => [m.moduleId, m]));
  return defaults.map((def) => {
    const existing = existingMap.get(def.moduleId);
    return existing ? { ...def, ...existing, config: { ...def.config, ...(existing.config || {}) } } : def;
  });
}

function hydrateOwnerSecurity(raw: Partial<OwnerSecurityConfig>): OwnerSecurityConfig | undefined {
  if (!raw.masterCodeHash || !raw.masterCodeSalt) return undefined;
  const timeout = Number(raw.ownerSettings?.sessionTimeoutHours);
  return {
    masterCodeHash: String(raw.masterCodeHash),
    masterCodeSalt: String(raw.masterCodeSalt),
    masterCodeVersion:
      typeof raw.masterCodeVersion === 'number' && raw.masterCodeVersion >= 1
        ? Math.floor(raw.masterCodeVersion)
        : 1,
    masterCodeUpdatedAt:
      typeof raw.masterCodeUpdatedAt === 'string' && raw.masterCodeUpdatedAt
        ? raw.masterCodeUpdatedAt
        : nowIso(),
    masterCodeUpdatedBy:
      typeof raw.masterCodeUpdatedBy === 'string' && raw.masterCodeUpdatedBy
        ? raw.masterCodeUpdatedBy
        : 'System Initialization',
    ownerName:
      typeof raw.ownerName === 'string' && raw.ownerName.trim()
        ? raw.ownerName.trim()
        : 'Triple F Owner',
    ownerEmail:
      typeof raw.ownerEmail === 'string' && raw.ownerEmail.trim()
        ? raw.ownerEmail.trim().toLowerCase()
        : 'owner@triplefpermaculture.mw',
    ownerSettings: {
      sessionTimeoutHours:
        Number.isFinite(timeout) && timeout >= 1 && timeout <= 72 ? Math.round(timeout) : 12,
      requireConfirmOnInboxApply:
        raw.ownerSettings?.requireConfirmOnInboxApply !== undefined
          ? Boolean(raw.ownerSettings.requireConfirmOnInboxApply)
          : true,
      allowDemoDatasetToggle:
        raw.ownerSettings?.allowDemoDatasetToggle !== undefined
          ? Boolean(raw.ownerSettings.allowDemoDatasetToggle)
          : true,
    },
  };
}

export function ensureOwnerAndManagerAccounts(db: StoreDatabase): boolean {
  let mutated = false;
  const timestamp = nowIso();

  if (!db.ownerSecurity || !db.ownerSecurity.masterCodeHash || !db.ownerSecurity.masterCodeSalt) {
    const initialCode = (process.env.OWNER_MASTER_CODE || '020201').trim();
    const { hash, salt } = hashPassword(initialCode);
    db.ownerSecurity = {
      masterCodeHash: hash,
      masterCodeSalt: salt,
      masterCodeVersion: 1,
      masterCodeUpdatedAt: timestamp,
      masterCodeUpdatedBy: 'System Initialization',
      ownerName: 'Triple F Owner',
      ownerEmail: 'owner@triplefpermaculture.mw',
      ownerSettings: {
        sessionTimeoutHours: 12,
        requireConfirmOnInboxApply: true,
        allowDemoDatasetToggle: true,
      },
    };
    mutated = true;
  }

  const ueliEmail = 'ueli@triplefpermaculture.mw';
  const hasUeli = db.adminUsers.some((u) => u.email.toLowerCase() === ueliEmail);
  if (!hasUeli) {
    const initialUeliPassword = (process.env.UELI_MANAGER_PASSWORD || 'TripleF-Ueli#2026').trim();
    const { hash, salt } = hashPassword(initialUeliPassword);
    db.adminUsers.push({
      id: 'usr-ueli-manager',
      name: 'Ueli Müller',
      email: ueliEmail,
      role: 'manager',
      active: true,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: timestamp,
      lastLoginAt: null,
    });
    mutated = true;
  }

  if (!Array.isArray(db.adminSessions)) {
    db.adminSessions = [] as AdminSessionRecord[];
    mutated = true;
  }

  // Initialize separate Operator identity automatically when ADMIN_ACCESS_CODE or OPERATOR_PASSCODE env var is configured
  const envOperatorPasscode = (
    process.env.ADMIN_ACCESS_CODE ||
    process.env.OPERATOR_PASSCODE ||
    ''
  ).trim();
  const envOperatorEmail = (
    process.env.OPERATOR_EMAIL || 'operator@triplefpermaculture.mw'
  )
    .trim()
    .toLowerCase();
  if (envOperatorPasscode.length >= 6 && (!db.operatorSecurity || !db.operatorSecurity.passcodeHash)) {
    const { hash, salt } = hashPassword(envOperatorPasscode);
    db.operatorSecurity = {
      operatorId: 'platform-operator',
      operatorName: (process.env.OPERATOR_NAME || 'Platform Operator').trim(),
      operatorEmail: envOperatorEmail,
      passcodeHash: hash,
      passcodeSalt: salt,
      passcodeVersion: 1,
      passcodeUpdatedAt: timestamp,
      recoveryNote: 'Initialized via server environment access code.',
    };
    mutated = true;
  }

  return mutated;
}

function hydrateIntelligenceConfig(
  raw?: Partial<IntelligenceOverrideConfig>
): IntelligenceOverrideConfig {
  return {
    smartRankingEnabled:
      raw?.smartRankingEnabled !== undefined ? Boolean(raw.smartRankingEnabled) : true,
    basketRecommendationsEnabled:
      raw?.basketRecommendationsEnabled !== undefined
        ? Boolean(raw.basketRecommendationsEnabled)
        : true,
    pinnedProductIds: Array.isArray(raw?.pinnedProductIds)
      ? raw.pinnedProductIds.filter((x): x is string => typeof x === 'string')
      : [],
    suppressedProductIds: Array.isArray(raw?.suppressedProductIds)
      ? raw.suppressedProductIds.filter((x): x is string => typeof x === 'string')
      : [],
    updatedAt: typeof raw?.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : nowIso(),
  };
}

function ensureDirectories(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BACKUPS_DIR)) {
    fs.mkdirSync(BACKUPS_DIR, { recursive: true });
  }
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

let cachedDb: StoreDatabase | null = null;
let writeLockDepth = 0;

export function validateStoreDatabase(db: StoreDatabase): string[] {
  const issues: string[] = [];
  if (!db || typeof db !== 'object') return ['Database root must be an object'];
  if (!Array.isArray(db.categories)) issues.push('categories must be an array');
  if (!Array.isArray(db.products)) issues.push('products must be an array');
  if (!Array.isArray(db.orders)) issues.push('orders must be an array');
  if (!Array.isArray(db.enquiries)) issues.push('enquiries must be an array');
  if (!Array.isArray(db.adminUsers)) issues.push('adminUsers must be an array');
  if (!db.deliveryConfig || !Array.isArray(db.deliveryConfig.areas)) {
    issues.push('deliveryConfig.areas must be an array');
  }
  if (typeof db.orderSequence !== 'number' || !Number.isFinite(db.orderSequence) || db.orderSequence < 0) {
    issues.push('orderSequence must be a non-negative finite number');
  }
  if (Array.isArray(db.products)) {
    for (const p of db.products) {
      if (!p.id || !p.name || typeof p.priceMwk !== 'number' || !Number.isFinite(p.priceMwk) || p.priceMwk < 0) {
        issues.push(`Invalid product record: ${p?.id || 'unknown'}`);
        break;
      }
    }
  }
  if (Array.isArray(db.orders)) {
    for (const o of db.orders) {
      if (!o.id || !o.reference || typeof o.totalMwk !== 'number' || !Number.isFinite(o.totalMwk)) {
        issues.push(`Invalid order record: ${o?.id || 'unknown'}`);
        break;
      }
    }
  }
  return issues;
}

function writeTempAndReplaceAtomic(targetPath: string, content: string): void {
  const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  const fd = fs.openSync(tmpPath, 'w', 0o600);
  try {
    fs.writeFileSync(fd, content, 'utf-8');
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmpPath, targetPath);
}

export function sanitizeProductForPublic<T extends Partial<Product>>(product: T): T {
  const {
    unitCostMwk: _cost,
    sourcingSupplier: _sup,
    estimatedSourcingCostMwk: _srcCost,
    sourcingNotes: _srcNotes,
    sourcingExpectedDate: _srcDate,
    ...publicFields
  } = product;
  return publicFields as T;
}

export function writeStoreFile(
  db: StoreDatabase,
  storePath: string = STORE_PATH,
  backupPath: string = BACKUP_PATH
): void {
  const validationErrors = validateStoreDatabase(db);
  if (validationErrors.length > 0) {
    throw new Error(`Refusing to persist invalid Triple F database: ${validationErrors.join('; ')}`);
  }

  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (writeLockDepth > 0) {
    throw new Error('Concurrent store write lock active; please retry operation.');
  }
  writeLockDepth += 1;
  try {
    const serialized = JSON.stringify(db, null, 2);

    // Maintain a rolling validated backup before replacing the primary store file
    if (fs.existsSync(storePath)) {
      try {
        const currentRaw = fs.readFileSync(storePath, 'utf-8');
        JSON.parse(currentRaw);
        writeTempAndReplaceAtomic(backupPath, currentRaw);
      } catch {
        // Primary store was corrupt; do not overwrite good backup with corrupt content
      }
    }

    writeTempAndReplaceAtomic(storePath, serialized);
  } finally {
    writeLockDepth = Math.max(0, writeLockDepth - 1);
  }
}

export function readStoreFileWithRecovery(
  storePath: string = STORE_PATH,
  backupPath: string = BACKUP_PATH
): { db: StoreDatabase; recoveredFromBackup: boolean; quarantinedPath: string | null } {
  const dir = path.dirname(storePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (!fs.existsSync(storePath)) {
    if (fs.existsSync(backupPath)) {
      try {
        const backupRaw = fs.readFileSync(backupPath, 'utf-8');
        const hydrated = hydrateDatabase(JSON.parse(backupRaw) as Partial<StoreDatabase>);
        if (validateStoreDatabase(hydrated).length === 0) {
          ensureOwnerAndManagerAccounts(hydrated);
          writeStoreFile(hydrated, storePath, backupPath);
          return { db: hydrated, recoveredFromBackup: true, quarantinedPath: null };
        }
      } catch {
        // Fall through to clean initial database
      }
    }
    const initial = hydrateDatabase(createInitialDatabase());
    ensureOwnerAndManagerAccounts(initial);
    writeStoreFile(initial, storePath, backupPath);
    return { db: initial, recoveredFromBackup: false, quarantinedPath: null };
  }

  try {
    const raw = fs.readFileSync(storePath, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoreDatabase>;
    const hydrated = hydrateDatabase(parsed);
    const errors = validateStoreDatabase(hydrated);
    if (errors.length > 0) {
      throw new Error(errors.join('; '));
    }
    if (ensureOwnerAndManagerAccounts(hydrated)) {
      writeStoreFile(hydrated, storePath, backupPath);
    }
    return { db: hydrated, recoveredFromBackup: false, quarantinedPath: null };
  } catch (err) {
    const quarantinePath = path.join(dir, `${path.basename(storePath, '.json')}.corrupt.${Date.now()}.json`);
    try {
      fs.renameSync(storePath, quarantinePath);
    } catch {
      // ignore rename failure if file vanished
    }
    console.error('[Triple F Store] Primary store failed integrity check, quarantined to:', quarantinePath, err);

    if (fs.existsSync(backupPath)) {
      try {
        const backupRaw = fs.readFileSync(backupPath, 'utf-8');
        const recovered = hydrateDatabase(JSON.parse(backupRaw) as Partial<StoreDatabase>);
        if (validateStoreDatabase(recovered).length === 0) {
          ensureOwnerAndManagerAccounts(recovered);
          writeStoreFile(recovered, storePath, backupPath);
          return { db: recovered, recoveredFromBackup: true, quarantinedPath: quarantinePath };
        }
      } catch {
        // Backup also unreadable; create clean initial store below
      }
    }

    const fallback = hydrateDatabase(createInitialDatabase());
    ensureOwnerAndManagerAccounts(fallback);
    writeStoreFile(fallback, storePath, backupPath);
    return { db: fallback, recoveredFromBackup: false, quarantinedPath: quarantinePath };
  }
}

export function getStore(): StoreDatabase {
  if (cachedDb) {
    return cachedDb;
  }
  ensureDirectories();
  const { db } = readStoreFileWithRecovery(STORE_PATH, BACKUP_PATH);
  cachedDb = db;
  return cachedDb;
}

export function saveStore(db: StoreDatabase): void {
  ensureDirectories();
  writeStoreFile(db, STORE_PATH, BACKUP_PATH);
  cachedDb = db;
}

export function createTimestampedBackup(
  db: StoreDatabase,
  options: {
    reason: string;
    createdBy: string;
    backupsDir?: string;
  }
): BackupRecord {
  const validationErrors = validateStoreDatabase(db);
  if (validationErrors.length > 0) {
    throw new Error(`Cannot snapshot invalid store database: ${validationErrors.join('; ')}`);
  }

  const targetDir = options.backupsDir || BACKUPS_DIR;
  if (!fs.existsSync(targetDir)) {
    fs.mkdirSync(targetDir, { recursive: true });
  }

  const createdAt = nowIso();
  const safeStamp = createdAt.replace(/[:.]/g, '-');
  const shortId = crypto.randomBytes(3).toString('hex');
  const fileName = `triplef-backup-${safeStamp}-${shortId}.json`;
  const filePath = path.join(targetDir, fileName);

  const serialized = JSON.stringify(db, null, 2);
  const checksumSha256 = crypto.createHash('sha256').update(serialized).digest('hex');
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, serialized, 'utf-8');
  fs.renameSync(tmpPath, filePath);

  const record: BackupRecord = {
    id: `bak-${crypto.randomUUID()}`,
    fileName,
    createdAt,
    reason: options.reason.slice(0, 140),
    createdBy: options.createdBy.slice(0, 80),
    sizeBytes: Buffer.byteLength(serialized, 'utf-8'),
    checksumSha256,
    recordCounts: {
      products: db.products.length,
      orders: db.orders.length,
      enquiries: db.enquiries.length,
      users: db.adminUsers.length,
    },
    integrityStatus: 'valid',
    lastVerifiedAt: createdAt,
    lastRestoreTestAt: null,
    lastRestoreTestStatus: 'untested',
  };

  const records = [record, ...(db.backupRecords || [])];
  const retention = Math.max(3, db.backupPolicy?.retentionCount ?? 15);
  if (records.length > retention) {
    const kept: BackupRecord[] = [];
    const pruned: BackupRecord[] = [];
    for (const r of records) {
      if (kept.length < retention) {
        kept.push(r);
      } else {
        // Never prune the only verified valid backup
        const hasValidInKept = kept.some((k) => k.integrityStatus === 'valid');
        if (!hasValidInKept && r.integrityStatus === 'valid') {
          kept.push(r);
        } else {
          pruned.push(r);
        }
      }
    }
    db.backupRecords = kept;
    for (const oldRec of pruned) {
      const safeOld = path.basename(oldRec.fileName);
      const oldPath = path.join(targetDir, safeOld);
      if (oldPath.startsWith(targetDir + path.sep) && fs.existsSync(oldPath)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {
          // ignore unlink error
        }
      }
    }
  } else {
    db.backupRecords = records;
  }

  return record;
}

export function verifyBackupIntegrity(
  db: StoreDatabase,
  backupId: string,
  backupsDir: string = BACKUPS_DIR
): { ok: boolean; record: BackupRecord | null; error?: string } {
  const record = (db.backupRecords || []).find((b) => b.id === backupId) || null;
  if (!record) return { ok: false, record: null, error: 'Backup record not found.' };

  const safeName = path.basename(record.fileName);
  const filePath = path.resolve(backupsDir, safeName);
  if (!filePath.startsWith(path.resolve(backupsDir) + path.sep) || !fs.existsSync(filePath)) {
    record.integrityStatus = 'corrupt';
    record.lastVerifiedAt = nowIso();
    return { ok: false, record, error: 'Backup snapshot file is missing from storage.' };
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const actualHash = crypto.createHash('sha256').update(raw).digest('hex');
    if (actualHash !== record.checksumSha256) {
      record.integrityStatus = 'corrupt';
      record.lastVerifiedAt = nowIso();
      return { ok: false, record, error: 'SHA-256 checksum mismatch; backup file altered or truncated.' };
    }
    const parsed = JSON.parse(raw) as Partial<StoreDatabase>;
    const hydrated = hydrateDatabase(parsed);
    const errors = validateStoreDatabase(hydrated);
    if (errors.length > 0) {
      record.integrityStatus = 'corrupt';
      record.lastVerifiedAt = nowIso();
      return { ok: false, record, error: `Schema validation failed: ${errors.join('; ')}` };
    }
    record.integrityStatus = 'valid';
    record.lastVerifiedAt = nowIso();
    return { ok: true, record };
  } catch (err) {
    record.integrityStatus = 'corrupt';
    record.lastVerifiedAt = nowIso();
    return {
      ok: false,
      record,
      error: err instanceof Error ? err.message : 'Failed to parse backup JSON.',
    };
  }
}

export function testBackupRestoreInStaging(
  db: StoreDatabase,
  backupId: string,
  backupsDir: string = BACKUPS_DIR
): { ok: boolean; record: BackupRecord | null; stagedCounts?: BackupRecord['recordCounts']; error?: string } {
  const integrity = verifyBackupIntegrity(db, backupId, backupsDir);
  if (!integrity.ok || !integrity.record) {
    if (integrity.record) {
      integrity.record.lastRestoreTestAt = nowIso();
      integrity.record.lastRestoreTestStatus = 'failed';
    }
    return { ok: false, record: integrity.record, error: integrity.error };
  }

  const record = integrity.record;
  const stagingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'triplef-restore-test-'));
  try {
    const srcPath = path.resolve(backupsDir, path.basename(record.fileName));
    const raw = fs.readFileSync(srcPath, 'utf-8');
    const stageStorePath = path.join(stagingDir, 'store.json');
    const stageBackupPath = path.join(stagingDir, 'store.backup.json');
    fs.writeFileSync(stageStorePath, raw, 'utf-8');
    const recovered = readStoreFileWithRecovery(stageStorePath, stageBackupPath);
    const validation = validateStoreDatabase(recovered.db);
    if (validation.length > 0 || recovered.quarantinedPath) {
      record.lastRestoreTestAt = nowIso();
      record.lastRestoreTestStatus = 'failed';
      return { ok: false, record, error: 'Staging restore produced validation errors.' };
    }
    record.lastRestoreTestAt = nowIso();
    record.lastRestoreTestStatus = 'passed';
    return {
      ok: true,
      record,
      stagedCounts: {
        products: recovered.db.products.length,
        orders: recovered.db.orders.length,
        enquiries: recovered.db.enquiries.length,
        users: recovered.db.adminUsers.length,
      },
    };
  } catch (err) {
    record.lastRestoreTestAt = nowIso();
    record.lastRestoreTestStatus = 'failed';
    return {
      ok: false,
      record,
      error: err instanceof Error ? err.message : 'Staging restore test failed.',
    };
  } finally {
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch {
      // ignore cleanup failure
    }
  }
}

export function restoreFromVerifiedBackup(
  currentDb: StoreDatabase,
  backupId: string,
  actor: { id: string; name: string; role: AdminRole },
  reason: string,
  backupsDir: string = BACKUPS_DIR,
  storePath: string = STORE_PATH,
  rollingBackupPath: string = BACKUP_PATH
): { ok: boolean; safetyBackup?: BackupRecord; error?: string; restoredDb?: StoreDatabase } {
  const testResult = testBackupRestoreInStaging(currentDb, backupId, backupsDir);
  if (!testResult.ok || !testResult.record) {
    return {
      ok: false,
      error: testResult.error || 'Backup failed staging restore verification; restore aborted.',
    };
  }

  // Always preserve current live state in a pre-restore safety snapshot first
  const safetyBackup = createTimestampedBackup(currentDb, {
    reason: `Pre-restore safety snapshot before restoring ${testResult.record.fileName}`,
    createdBy: actor.name,
    backupsDir,
  });

  const targetFile = path.resolve(backupsDir, path.basename(testResult.record.fileName));
  const raw = fs.readFileSync(targetFile, 'utf-8');
  const hydrated = hydrateDatabase(JSON.parse(raw) as Partial<StoreDatabase>);
  ensureOwnerAndManagerAccounts(hydrated);

  // Preserve current operator/owner credentials, backup ledger, and audit trail continuity
  if (currentDb.operatorSecurity && !hydrated.operatorSecurity) {
    hydrated.operatorSecurity = currentDb.operatorSecurity;
  }
  hydrated.backupRecords = currentDb.backupRecords;
  hydrated.backupPolicy = currentDb.backupPolicy;
  appendAuditLog(hydrated, {
    actorId: actor.id,
    actorName: actor.name,
    actorRole: actor.role,
    action: 'backup_restored',
    entityType: 'backup',
    entityId: backupId,
    summary: `Restored verified backup ${testResult.record.fileName}: ${reason}`,
  });

  writeStoreFile(hydrated, storePath, rollingBackupPath);
  if (storePath === STORE_PATH) {
    cachedDb = hydrated;
  }
  return { ok: true, safetyBackup, restoredDb: hydrated };
}

export function getDataStorageMetrics(): {
  storeBytes: number;
  rollingBackupBytes: number;
  backupsDirBytes: number;
  backupsCount: number;
  uploadsBytes: number;
  uploadsCount: number;
  totalBytes: number;
} {
  const safeStatSize = (p: string) => {
    try {
      return fs.existsSync(p) ? fs.statSync(p).size : 0;
    } catch {
      return 0;
    }
  };
  const sumDir = (dir: string) => {
    try {
      if (!fs.existsSync(dir)) return { bytes: 0, count: 0 };
      const entries = fs.readdirSync(dir);
      let bytes = 0;
      let count = 0;
      for (const name of entries) {
        const full = path.join(dir, name);
        const st = fs.statSync(full);
        if (st.isFile()) {
          bytes += st.size;
          count += 1;
        }
      }
      return { bytes, count };
    } catch {
      return { bytes: 0, count: 0 };
    }
  };

  const storeBytes = safeStatSize(STORE_PATH);
  const rollingBackupBytes = safeStatSize(BACKUP_PATH);
  const backups = sumDir(BACKUPS_DIR);
  const uploads = sumDir(UPLOADS_DIR);
  return {
    storeBytes,
    rollingBackupBytes,
    backupsDirBytes: backups.bytes,
    backupsCount: backups.count,
    uploadsBytes: uploads.bytes,
    uploadsCount: uploads.count,
    totalBytes: storeBytes + rollingBackupBytes + backups.bytes + uploads.bytes,
  };
}

export function appendAuditLog(
  db: StoreDatabase,
  entry: Omit<AuditLogEntry, 'id' | 'createdAt'>
): void {
  db.auditLogs.unshift({
    ...entry,
    id: `aud-${crypto.randomUUID()}`,
    createdAt: nowIso(),
  });
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
}

export function sanitizeAdminUser(user: AdminUserRecord): PublicAdminUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, expectedHash: string, salt: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export interface SessionPayload {
  userId: string;
  role: AdminRole;
  email: string;
  name: string;
  exp: number;
  jti?: string;
  mcv?: number;
}

export function signSessionToken(
  user: {
    id: string;
    role: AdminRole;
    email: string;
    name: string;
  },
  options?: {
    jti?: string;
    mcv?: number;
    ttlHours?: number;
  }
): string {
  const ttlHours =
    typeof options?.ttlHours === 'number' && Number.isFinite(options.ttlHours)
      ? Math.min(72, Math.max(1, options.ttlHours))
      : 12;
  const payload: SessionPayload = {
    userId: user.id,
    role: user.role,
    email: user.email,
    name: user.name,
    exp: Date.now() + 1000 * 60 * 60 * ttlHours,
    jti: options?.jti || crypto.randomUUID(),
    mcv: options?.mcv,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function computeDeliveryWindowStatus(config: DeliveryConfig): {
  currentCycleOpen: boolean;
  reason: 'open' | 'vehicle_dispatched' | 'past_cutoff';
  bannerMessage: string;
  canAcceptOrders: boolean;
  ordersGoToNextCycle: boolean;
} {
  if (config.vehicleDispatched) {
    return {
      currentCycleOpen: false,
      reason: 'vehicle_dispatched',
      bannerMessage:
        config.dispatchedNotice ||
        'Our delivery vehicle has already departed for this cycle.',
      canAcceptOrders: config.allowNextCycleQueueing || config.pickupAvailable,
      ordersGoToNextCycle: true,
    };
  }

  const now = new Date();
  const catMs = now.getTime() + 2 * 60 * 60 * 1000;
  const catDate = new Date(catMs);
  const dayOfWeek = catDate.getUTCDay();
  const hour = catDate.getUTCHours();
  const minute = catDate.getUTCMinutes();

  const dayNameMap: Record<string, number> = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
  };
  const cutoffDayNum = dayNameMap[config.cutoffDayLabel] ?? 2;
  const isCutoffDayAfterTime =
    dayOfWeek === cutoffDayNum &&
    (hour > config.cutoffHourLocal ||
      (hour === config.cutoffHourLocal && minute >= config.cutoffMinuteLocal));
  const isDeliveryDayItself = config.deliveryDays.some((d) => dayNameMap[d] === dayOfWeek);

  if (isCutoffDayAfterTime || isDeliveryDayItself) {
    const hh = String(config.cutoffHourLocal).padStart(2, '0');
    const mm = String(config.cutoffMinuteLocal).padStart(2, '0');
    return {
      currentCycleOpen: false,
      reason: 'past_cutoff',
      bannerMessage: `Cutoff (${config.cutoffDayLabel} ${hh}:${mm} CAT) for this week’s run has passed. Orders placed now are scheduled for ${config.nextDeliveryDateText}.`,
      canAcceptOrders: config.allowNextCycleQueueing || config.pickupAvailable,
      ordersGoToNextCycle: true,
    };
  }

  return {
    currentCycleOpen: true,
    reason: 'open',
    bannerMessage: `${config.scheduleSummary} Order cutoff: ${config.cutoffDayLabel} ${String(config.cutoffHourLocal).padStart(2, '0')}:${String(config.cutoffMinuteLocal).padStart(2, '0')} CAT.`,
    canAcceptOrders: true,
    ordersGoToNextCycle: false,
  };
}

// In-memory sliding-window rate limiter for auth, public submissions, and AI calls
const rateBucketMap = new Map<string, number[]>();

export function checkSlidingRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = rateBucketMap.get(bucketKey) || [];
  const valid = existing.filter((ts) => ts > cutoff);

  if (valid.length >= maxRequests) {
    const oldest = valid[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBucketMap.set(bucketKey, valid);
    return { allowed: false, retryAfterSec };
  }

  valid.push(now);
  rateBucketMap.set(bucketKey, valid);
  if (rateBucketMap.size > 2000) {
    // Prune stale buckets
    for (const [key, timestamps] of rateBucketMap.entries()) {
      if (timestamps.length === 0 || timestamps[timestamps.length - 1] < cutoff) {
        rateBucketMap.delete(key);
      }
    }
  }
  return { allowed: true, retryAfterSec: 0 };
}

