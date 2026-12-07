export type AvailabilityStatus = 'available' | 'seasonal' | 'low_stock' | 'out_of_stock';

export type ProductKind =
  | 'vegetable'
  | 'fruit'
  | 'herb'
  | 'poultry'
  | 'egg'
  | 'seedling'
  | 'preserve';

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export type OrderHandoffStage =
  | 'prepared'
  | 'whatsapp_opened'
  | 'customer_sent_reported'
  | 'awaiting_review'
  | 'confirmed'
  | 'processing'
  | 'ready'
  | 'dispatched'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'partial' | 'paid' | 'refunded';
export type PaymentMethod =
  | 'cash_on_delivery'
  | 'airtel_money'
  | 'tnm_mpamba'
  | 'bank_transfer'
  | 'farm_cash';

export type AdminRole =
  | 'owner'
  | 'manager'
  | 'operations_staff'
  | 'catalogue_staff'
  | 'grower'
  | 'driver'
  | 'staff'
  | 'operator';
export type ReportingPeriod = '7d' | '30d' | '90d' | 'all';

export type EnquiryType = 'product_request' | 'grower_supply' | 'customer_support' | 'partnership';
export type EnquiryStatus =
  | 'new'
  | 'under_review'
  | 'awaiting_customer'
  | 'accepted'
  | 'declined'
  | 'fulfilled'
  | 'reviewed'
  | 'responded'
  | 'archived';

export type AnalyticsEventType =
  | 'visit'
  | 'product_view'
  | 'catalogue_filter'
  | 'search'
  | 'search_zero_results'
  | 'add_to_cart'
  | 'remove_from_cart'
  | 'checkout_start'
  | 'whatsapp_checkout'
  | 'enquiry_submitted'
  | 'order_completed'
  | 'reorder'
  | 'product_follow'
  | 'campaign_interaction'
  | 'notification_interaction'
  | 'consent_update'
  | 'share_product';

export interface ProductCategory {
  id: string;
  name: string;
  slug: string;
  description: string;
  sortOrder: number;
  active: boolean;
}

export interface AvailabilityHistoryEntry {
  status: AvailabilityStatus;
  stockQuantity: number | null;
  changedAt: string;
  changedBy: string;
}

export interface Product {
  id: string;
  name: string;
  categoryId: string;
  productKind?: ProductKind;
  priceMwk: number;
  unitCostMwk?: number | null;
  unit: string;
  description: string;
  growingNotes: string;
  orderingConditions?: string;
  aliases?: string[];
  imageUrl: string;
  additionalImages?: string[];
  imageHistory?: { url: string; changedAt: string; changedBy: string }[];
  availability: AvailabilityStatus;
  stockQuantity: number | null;
  lowStockThreshold?: number | null;
  lastStockVerifiedAt?: string | null;
  sourcingSupplier?: string;
  estimatedSourcingCostMwk?: number | null;
  sourcingNotes?: string;
  sourcingExpectedDate?: string;
  featured: boolean;
  seasonal: boolean;
  onDemand?: boolean;
  foodBoxEligible?: boolean;
  isNewArrival?: boolean;
  published: boolean;
  availabilityHistory?: AvailabilityHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface HarvestEditionItem {
  productId: string;
  productName: string;
  categoryName: string;
  productKind: ProductKind;
  unit: string;
  priceMwk: number;
  availability: AvailabilityStatus;
  onDemand: boolean;
  foodBoxEligible: boolean;
  isNewArrival: boolean;
}

export interface HarvestEdition {
  id: string;
  title: string;
  editionCode: string;
  status: 'draft' | 'active' | 'archived';
  publishedAt: string;
  validFrom: string;
  validUntil: string;
  marketNote: string;
  orderCutoffNote: string;
  items: HarvestEditionItem[];
  createdAt: string;
  updatedAt: string;
  createdBy: string;
}

export interface DeliveryArea {
  id: string;
  name: string;
  feeMwk: number;
  freeDeliveryThresholdMwk: number | null;
  minimumOrderMwk: number;
  active: boolean;
  notes: string;
}

export interface DeliveryConfig {
  scheduleSummary: string;
  deliveryDays: string[];
  cutoffDayLabel: string;
  cutoffHourLocal: number;
  cutoffMinuteLocal: number;
  vehicleDispatched: boolean;
  allowNextCycleQueueing: boolean;
  nextDeliveryDateText: string;
  dispatchedNotice: string;
  pickupAvailable: boolean;
  pickupLocation: string;
  pickupFeeMwk: number;
  whatsappNumber?: string;
  areas: DeliveryArea[];
  updatedAt: string;
}

export interface DeliveryWindowStatus {
  currentCycleOpen: boolean;
  reason: 'open' | 'vehicle_dispatched' | 'past_cutoff';
  bannerMessage: string;
  canAcceptOrders: boolean;
  ordersGoToNextCycle: boolean;
}

export interface OrderItem {
  productId: string;
  productName: string;
  categoryId?: string;
  unit: string;
  unitPriceMwk: number;
  unitCostMwk?: number | null;
  quantity: number;
  lineTotalMwk: number;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  changedAt: string;
  changedBy: string;
  note?: string;
}

export interface Order {
  id: string;
  reference: string;
  customerName: string;
  customerPhone: string;
  deliveryMethod: 'delivery' | 'pickup';
  deliveryAreaId: string;
  deliveryAreaName: string;
  deliveryAddress: string;
  deliveryInstructions: string;
  preferredDeliveryWindow: string;
  scheduledCycleNote: string;
  scheduledDeliveryDate: string;
  isNextCycleOrder: boolean;
  items: OrderItem[];
  subtotalMwk: number;
  deliveryFeeMwk: number;
  discountMwk: number;
  refundedMwk: number;
  totalMwk: number;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  paidAmountMwk: number;
  paymentReference?: string;
  paymentVerifiedBy?: string;
  paymentVerifiedAt?: string;
  campaignCode: string;
  assignedDriver: string;
  assignedDriverId?: string;
  failedDeliveryReason?: string;
  deliveryProofNote?: string;
  marketingOptIn?: boolean;
  status: OrderStatus;
  handoffStage?: OrderHandoffStage;
  whatsappOpenedAt?: string | null;
  customerSentAt?: string | null;
  reviewedAt?: string | null;
  reviewedBy?: string | null;
  orderChannel?: 'whatsapp' | 'web';
  statusHistory: OrderStatusHistoryEntry[];
  adminNotes: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderSummaryForCustomer {
  id: string;
  reference: string;
  customerName: string;
  deliveryMethod: 'delivery' | 'pickup';
  deliveryAreaName: string;
  scheduledCycleNote: string;
  items: OrderItem[];
  subtotalMwk: number;
  deliveryFeeMwk: number;
  totalMwk: number;
  status: OrderStatus;
  handoffStage?: OrderHandoffStage;
  whatsappOpenedAt?: string | null;
  customerSentAt?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
}

export interface CustomerFeedback {
  id: string;
  orderReference: string;
  customerName: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface GrowerEnquiry {
  id: string;
  type: EnquiryType;
  productId?: string;
  productName?: string;
  preferredContactMethod?: 'whatsapp' | 'phone' | 'email';
  name: string;
  phone: string;
  email: string;
  location: string;
  produceOrTopic: string;
  estimatedVolume: string;
  preferredTimeframe?: string;
  requestedQtyText?: string;
  message: string;
  status: EnquiryStatus;
  adminNotes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SourcingRecord {
  id: string;
  productId?: string;
  productName: string;
  supplierName: string;
  estimatedCostMwk: number | null;
  expectedAvailability: string;
  targetQuantity?: number | null;
  unit?: string;
  status: 'planned' | 'sourcing' | 'ordered' | 'arrived' | 'cancelled';
  linkedRequestCount: number;
  notes: string;
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ProductFollowRecord {
  id: string;
  productId: string;
  productName: string;
  contact: string;
  channel: 'whatsapp' | 'email';
  preferredArea: string;
  status: 'active' | 'notified';
  createdAt: string;
}

export interface IntelligenceOverrideConfig {
  smartRankingEnabled: boolean;
  basketRecommendationsEnabled: boolean;
  pinnedProductIds: string[];
  suppressedProductIds: string[];
  updatedAt: string;
}

export interface BasketRecommendation {
  productId: string;
  productName: string;
  priceMwk: number;
  unit: string;
  imageUrl: string;
  categoryName: string;
  score: number;
  method: 'cooccurrence_hybrid' | 'threshold_fit' | 'seasonal_staple';
  reason: string;
  confidence: 'High' | 'Medium' | 'Cold-Start';
  fitsThresholdGap: boolean;
}

export interface PublicCampaign {
  id: string;
  name: string;
  code: string;
  seasonTag: 'festive' | 'rainy' | 'harvest';
  headline: string;
  description: string;
  featuredProductIds: string[];
}

export interface Campaign extends PublicCampaign {
  active: boolean;
  startDate: string;
  endDate: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExpenseRecord {
  id: string;
  date: string;
  category: 'procurement' | 'delivery_fuel' | 'nursery_inputs' | 'labour' | 'operations';
  description: string;
  amountMwk: number;
  createdBy: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: AdminRole;
  action: string;
  entityType: string;
  entityId: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  createdAt: string;
}

export interface PublicAdminUser {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface SiteContent {
  heroTitle: string;
  heroSubtitle: string;
  heroPhilosophy: string;
  growerSectionIntro: string;
  updatedAt: string;
}

export interface MaintenanceConfig {
  enabled: boolean;
  mode: 'scheduled' | 'emergency';
  message: string;
  expectedReturnAt: string;
  autoClearAt: string;
  updatedAt: string;
  updatedBy: string;
}

export interface StorefrontFeatureFlags {
  farmBoxBuilder: boolean;
  productFollows: boolean;
  growthEngine: boolean;
  readOnlyMode: boolean;
}

export interface StorefrontPayload {
  categories: ProductCategory[];
  products: Product[];
  activeEdition: HarvestEdition | null;
  archivedEditions: HarvestEdition[];
  deliveryConfig: DeliveryConfig;
  deliveryWindow: DeliveryWindowStatus;
  activeCampaign: PublicCampaign | null;
  siteContent: SiteContent;
  recentFeedback: CustomerFeedback[];
  intelligenceConfig?: IntelligenceOverrideConfig;
  smartRankingOrder?: string[];
  maintenance?: MaintenanceConfig | null;
  featureFlags?: StorefrontFeatureFlags;
  fromOfflineCache?: boolean;
}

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

export interface IntelligenceInsight {
  id: string;
  topic: string;
  observation: string;
  evidence: string;
  implication: string;
  recommendedAction: string;
  confidence: 'High' | 'Medium' | 'Insufficient Data';
  reportingPeriod: string;
  analysisMode?: 'gemini' | 'deterministic';
  fallbackReason?: string;
}

export type AlgorithmReadiness =
  | 'SHIP NOW'
  | 'SHIP AFTER DATA'
  | 'EXPERIMENTAL'
  | 'RESEARCH ONLY';

export interface AlgorithmSpec {
  id: string;
  division: string;
  name: string;
  readiness: AlgorithmReadiness;
  runtimeStatus?: 'active' | 'experimental' | 'data_insufficient' | 'paused' | 'degraded' | 'retired';
  version?: string;
  dataGate: string;
  activeNow: boolean;
  businessProblem: string;
  formula: string;
  variables: string[];
  complexity: string;
  evaluationMetrics: string[];
  coldStartFallback: string;
  failureModes: string[];
  overrideSurface: string;
  backtestSummary?: {
    sampleSize: number;
    metricLabel: string;
    observedResult: string;
    limitationNote: string;
  };
}

export interface WeatherDayForecast {
  date: string;
  tempMaxC: number;
  tempMinC: number;
  precipitationMm: number;
  weatherCode: number;
  summary: string;
}

export interface LilongweWeatherSnapshot {
  status: 'live' | 'unavailable';
  source: string;
  fetchedAt: string;
  reason?: string;
  days: WeatherDayForecast[];
  farmAdvisory: string | null;
}

export interface OmegaLabReport {
  generatedAt: string;
  intelligenceConfig: IntelligenceOverrideConfig;
  dailyBriefing: {
    headline: string;
    highlights: string[];
    risks: string[];
    opportunities: string[];
    anomalyStatus: 'Normal' | 'Spike' | 'Drop' | 'Insufficient Baseline';
    anomalyZScore: number | null;
    anomalyDetail: string;
  };
  acquisition: {
    highIntentSessions: number;
    channelBreakdown: { channel: string; sessions: number; checkouts: number }[];
    topZoneOpportunity: string;
    intentDistribution: { tier: 'High' | 'Medium' | 'Browsing'; sessions: number }[];
  };
  discovery: {
    topSearchQueries: { query: string; count: number }[];
    zeroResultQueries: { query: string; count: number; lastSeenAt: string }[];
    topCooccurrencePairs: {
      productAName: string;
      productBName: string;
      coCount: number;
      jaccard: number;
      lift: number | null;
    }[];
    marketBasketRules?: {
      productAName: string;
      productBName: string;
      supportPct: number;
      confidencePct: number;
      lift: number;
    }[];
    smartRankingTopIds: string[];
  };
  conversion: {
    removeFromCartCount: number;
    nearFreeThresholdCount: number;
    nearMinOrderCount: number;
    banditReadiness: 'SHIP AFTER DATA' | 'ACTIVE';
    campaignPosteriors: {
      code: string;
      name: string;
      trials: number;
      successes: number;
      meanRatePct: number | null;
    }[];
  };
  retention: {
    rfmSegments: { segment: string; count: number; totalMwk: number }[];
    rfmThresholdsNote?: string;
    bgnbdReadiness: 'SHIP AFTER DATA' | 'ACTIVE';
    dataCoverageNote: string;
    atRiskCustomers: {
      name: string;
      maskedPhone: string;
      daysSinceLastOrder: number;
      avgIntervalDays: number | null;
      kmHazardNote: string;
    }[];
  };
  agriculture: {
    weather: LilongweWeatherSnapshot;
    sbaDemandForecasts: {
      productId: string;
      productName: string;
      weeklySbaForecast: number;
      perishableRisk: 'High' | 'Medium' | 'Low';
      waitlistCount: number;
    }[];
    totalActiveWaitlist: number;
  };
  operations: {
    corridors: {
      corridorName: string;
      areas: string[];
      activeOrders: number;
      totalMwk: number;
      orderIds: string[];
    }[];
    deliveryRiskFlags: {
      orderId: string;
      reference: string;
      riskReason: string;
      severity: 'High' | 'Medium';
    }[];
  };
  algorithmRegistry: AlgorithmSpec[];
  pulseActions?: PulseActionItem[];
  dataQualityFlags?: {
    id: string;
    severity: 'high' | 'medium';
    message: string;
    affectedCount: number;
    remediationAction: string;
  }[];
}

export interface CustomerConsentRecord {
  phoneKey: string;
  rawPhone: string;
  customerName: string;
  marketingOptIn: boolean;
  consentSource: 'checkout' | 'self_service' | 'admin';
  consentedAt: string;
  optedOutAt: string | null;
  updatedAt: string;
}

export interface OutreachDispatchRecord {
  id: string;
  channel: 'whatsapp' | 'email';
  recipientKey: string;
  recipientName: string;
  recipientPhone: string;
  maskedPhone: string;
  message: string;
  templateKey: string;
  status: 'draft' | 'marked_sent' | 'suppressed';
  createdBy: string;
  createdAt: string;
  sentAt?: string;
}

export type DocumentImportType =
  | 'weekly_price_list'
  | 'harvest_report'
  | 'supplier_invoice'
  | 'receipt'
  | 'delivery_report'
  | 'unknown';

export interface DocumentImportActionItem {
  id: string;
  actionType:
    | 'update_price'
    | 'update_availability'
    | 'update_stock'
    | 'update_cost'
    | 'create_expense'
    | 'update_order_status'
    | 'flag_warning';
  targetId?: string;
  targetName: string;
  summary: string;
  beforeValue?: string;
  afterValue?: string;
  approved: boolean;
  warning?: string;
  payload?: Record<string, unknown>;
}

export interface DocumentImportRecord {
  id: string;
  fileName: string;
  mimeType: string;
  documentType: DocumentImportType;
  classificationConfidence: 'high' | 'medium' | 'low';
  duplicateOfId?: string;
  requiresManualTranscription: boolean;
  summary: string;
  warnings: string[];
  proposedActions: DocumentImportActionItem[];
  status: 'staged' | 'partially_applied' | 'applied' | 'rolled_back';
  uploadedBy: string;
  uploadedAt: string;
  appliedBy?: string;
  appliedAt?: string;
  rolledBackAt?: string;
}

export interface GrowerSubmissionRecord {
  id: string;
  growerUserId: string;
  growerName: string;
  growerPhone: string;
  produceName: string;
  categoryId: string;
  unit: string;
  estimatedQuantity: number;
  targetPriceMwk: number;
  harvestWindow: string;
  notes: string;
  status: 'submitted' | 'under_review' | 'approved' | 'declined' | 'converted_to_stock';
  reviewerNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DriverDeliveryStop {
  orderId: string;
  reference: string;
  customerName: string;
  customerPhone: string;
  deliveryMethod: 'delivery' | 'pickup';
  deliveryAreaName: string;
  deliveryAddress: string;
  deliveryInstructions: string;
  scheduledDeliveryDate: string;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod;
  totalMwk: number;
  paidAmountMwk: number;
  assignedDriver: string;
  assignedDriverId?: string;
  failedDeliveryReason?: string;
  deliveryProofNote?: string;
  itemsSummary: string;
}

export interface PulseActionItem {
  id: string;
  title: string;
  detected: string;
  whyItMatters: string;
  evidenceWindow: string;
  confidence: 'High' | 'Medium' | 'Low';
  estimatedImpact: string;
  recommendedAction: string;
  responsibleRole: AdminRole;
  approvalRequired: boolean;
  outcomeMeasurement: string;
  approvalState: 'proposed' | 'approved' | 'rejected' | 'executed';
  targetSection:
    | 'orders'
    | 'products'
    | 'deliveries'
    | 'inventory'
    | 'customers'
    | 'marketing'
    | 'enquiries'
    | 'inbox'
    | 'grower'
    | 'driver'
    | 'intelligence';
  relatedOrderIds: string[];
  category: 'revenue' | 'stock' | 'delivery' | 'retention' | 'finance' | 'data_quality';
}

export interface PulseActionStateRecord {
  actionId?: string;
  status: 'proposed' | 'approved' | 'rejected' | 'executed';
  decidedBy: string;
  decidedAt: string;
  note?: string;
}

export interface ManagementAnalytics {
  period: ReportingPeriod;
  isDemoMode?: boolean;
  overview: {
    salesTodayMwk: number;
    ordersTodayCount: number;
    salesThisWeekMwk: number;
    ordersThisWeekCount: number;
    weekComparison: PeriodComparison;
    salesThisMonthMwk: number;
    ordersThisMonthCount: number;
    monthComparison: PeriodComparison;
    salesYtdMwk: number;
    ordersYtdCount: number;
    orderVolumeChangePct: number | null;
    totalOrders: number;
    totalRevenueAllMwk: number;
    averageOrderValueMwk: number;
    aovMonthChangePct: number | null;
    deliveredCount: number;
    pendingCount: number;
    readyForPickupCount: number;
    outForDeliveryCount: number;
    activePipelineCount: number;
    cancelledCount: number;
    confirmedOrdersCount: number;
    confirmedRevenueMwk: number;
    whatsappHandoffsCount: number;
    whatsappPendingCount: number;
    returningCustomersCount: number;
    newCustomersCount: number;
    catalogueSummary: {
      totalPublished: number;
      availableNowCount: number;
      onRequestCount: number;
      seasonalUnavailableCount: number;
    };
    enquiriesSummary: {
      totalCount: number;
      newCount: number;
      pendingCount: number;
      productRequestsCount: number;
    };
  };
  sales: {
    periodRevenueMwk: number;
    periodOrderCount: number;
    periodAovMwk: number;
    dailySeries: SalesSeriesPoint[];
    weeklySeries: SalesSeriesPoint[];
    monthlySeries: SalesSeriesPoint[];
    salesByDayOfWeek: {
      dayIndex: number;
      label: string;
      revenueMwk: number;
      orderCount: number;
      orderIds: string[];
    }[];
    salesByHour: {
      hour: number;
      label: string;
      revenueMwk: number;
      orderCount: number;
      orderIds: string[];
    }[];
    revenueByCategory: {
      categoryId: string;
      categoryName: string;
      revenueMwk: number;
      units: number;
      orderCount: number;
      orderIds: string[];
    }[];
    topProducts: ProductIntelligenceRow[];
    slowMovingProducts: ProductIntelligenceRow[];
  };
  productIntelligence: ProductIntelligenceRow[];
  customerIntelligence: {
    totalCustomers: number;
    newCustomersCount: number;
    returningCustomersCount: number;
    repeatPurchaseRatePct: number | null;
    avgCustomerOrderValueMwk: number;
    avgOrdersPerCustomer: number;
    cohorts: CustomerCohortRow[];
    customers: CustomerIntelligenceRow[];
    overdueCustomersCount: number;
  };
  marketing: {
    trackingActive: boolean;
    totalEventsRecorded: number;
    funnel: {
      visits: number;
      productViews: number;
      catalogueInteractions: number;
      addToCarts: number;
      checkoutStarts: number;
      whatsappCheckouts: number;
      enquiriesSubmitted: number;
      ordersCompleted: number;
      abandonedCarts: number;
      addToCartRatePct: number | null;
      checkoutCompletionRatePct: number | null;
      conversionRatePct: number | null;
      cartAbandonmentRatePct: number | null;
    };
    topViewedProducts: {
      productId: string;
      productName: string;
      categoryName: string;
      views: number;
      addToCarts: number;
      enquiries: number;
    }[];
    categoryInterest: {
      categoryId: string;
      categoryName: string;
      interactions: number;
      productViews: number;
      addToCarts: number;
    }[];
    campaignPerformance: {
      campaignId: string;
      name: string;
      code: string;
      active: boolean;
      visits: number;
      ordersCount: number;
      revenueMwk: number;
    }[];
  };
  deliveries: {
    zones: ZoneIntelligenceRow[];
    awaitingDispatchCount: number;
    dispatchedCount: number;
    deliveredCount: number;
    deliveryCompletionRatePct: number | null;
    avgFulfilmentHours: number | null;
    lateDeliveriesCount: number;
    workloadByDay: {
      date: string;
      orderCount: number;
      totalMwk: number;
      awaitingCount: number;
      orderIds: string[];
    }[];
  };
  inventory: InventoryIntelligenceRow[];
  financials: {
    grossSalesMwk: number;
    deliveryChargesMwk: number;
    discountsMwk: number;
    refundsMwk: number;
    netSalesMwk: number;
    cashReceivedMwk: number;
    verifiedPaidMwk?: number;
    unverifiedReportedMwk?: number;
    outstandingPaymentsMwk: number;
    paymentMethodBreakdown: { method: string; count: number; totalMwk: number }[];
    hasCompleteCostData: boolean;
    verifiedCostOfGoodsMwk: number | null;
    verifiedGrossProfitMwk: number | null;
    verifiedGrossMarginPct: number | null;
    totalExpensesMwk: number;
    estimatedOperatingProfitMwk: number | null;
    expenseCount: number;
  };
  alerts: ManagementAlert[];
  insights: IntelligenceInsight[];
  omegaLab?: OmegaLabReport;
}

export interface OwnerSecuritySettings {
  sessionTimeoutHours: number;
  requireConfirmOnInboxApply: boolean;
  allowDemoDatasetToggle: boolean;
}

export interface AdminSessionInfo {
  sessionId: string;
  userId: string;
  userName: string;
  userEmail: string;
  role: AdminRole;
  ipMasked: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
  revoked: boolean;
  revokedAt?: string;
  revokedBy?: string;
  isCurrent?: boolean;
}

export interface RolePermissionSummary {
  role: AdminRole;
  label: string;
  workspaces: string[];
  capabilities: string[];
  restricted: string[];
}

export interface PublicOwnerSecurityPayload {
  masterCodeUpdatedAt: string;
  masterCodeUpdatedBy: string;
  masterCodeVersion: number;
  ownerName: string;
  ownerEmail: string;
  ownerSettings: OwnerSecuritySettings;
  activeSessions: AdminSessionInfo[];
  securityAuditLogs: AuditLogEntry[];
  rolePermissionsMatrix: RolePermissionSummary[];
}

export interface AdminOverviewPayload {
  isDemoMode?: boolean;
  roleScope?: AdminRole;
  analytics: ManagementAnalytics;
  categories: ProductCategory[];
  products: Product[];
  harvestEditions: HarvestEdition[];
  orders: Order[];
  deliveryConfig: DeliveryConfig;
  deliveryWindow: DeliveryWindowStatus;
  enquiries: GrowerEnquiry[];
  feedbacks: CustomerFeedback[];
  productFollows: ProductFollowRecord[];
  intelligenceConfig: IntelligenceOverrideConfig;
  campaigns: Campaign[];
  expenses: ExpenseRecord[];
  auditLogs: AuditLogEntry[];
  siteContent: SiteContent;
  adminUsers: PublicAdminUser[];
  customerConsents?: CustomerConsentRecord[];
  outreachLogs?: OutreachDispatchRecord[];
  documentImports?: DocumentImportRecord[];
  growerSubmissions?: GrowerSubmissionRecord[];
  sourcingRecords?: SourcingRecord[];
  driverDeliveries?: DriverDeliveryStop[];
  ownerSettings?: OwnerSecuritySettings;
}

export interface CartEntry {
  productId: string;
  quantity: number;
}

export interface GrowthSignalsPayload {
  growthEngineEnabled: boolean;
  popularity: {
    active: boolean;
    isLocalVerified: boolean;
    badgeText: string;
    popularProductIds: string[];
  };
  prefillQuantities: Record<string, number>;
  substitutionsByProductId: Record<
    string,
    { productId: string; name: string; priceMwk: number; unit: string }[]
  >;
  agronomicContext: {
    seasonName: string;
    advisory: string;
    soilFocus: string;
  } | null;
  limitedStockProductIds: string[];
  activeExperiments: {
    experimentId: string;
    moduleId: string;
    variantId: string;
    isHoldout: boolean;
    eligible: boolean;
  }[];
  loyaltyEnabled: boolean;
  referralRewardMwk: number;
}

export interface ReferralRecord {
  code: string;
  referrerName: string;
  referrerPhoneKey: string;
  referrerRewardMwk: number;
  refereeRewardMwk: number;
  usesCount: number;
  maxUses: number;
  active: boolean;
  createdAt: string;
}

export interface ReplenishmentPreference {
  id: string;
  phoneKey: string;
  customerName: string;
  productIds: string[];
  cadenceDays: 7 | 14 | 30;
  status: 'active' | 'paused' | 'cancelled';
  pauseReason?: string;
  cancelReason?: string;
  explicitOptIn: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LoyaltySummary {
  enabled: boolean;
  pointsBalance: number;
  pointsValueMwk: number;
  minRedeemPoints: number;
  nextExpiryAt: string | null;
  entries: {
    id: string;
    points: number;
    kind: 'earned' | 'redeemed' | 'expired';
    note: string;
    expiresAt: string;
    createdAt: string;
  }[];
}

export interface PlatformFeatureFlags {
  smartRanking: boolean;
  basketRecommendations: boolean;
  growthEngine: boolean;
  experiments: boolean;
  farmBoxBuilder: boolean;
  productFollows: boolean;
  openMeteoWeather: boolean;
  geminiAnalyst: boolean;
  inboxIngest: boolean;
  outreach: boolean;
  readOnlyMode: boolean;
  updatedAt: string;
  updatedBy: string;
  version: number;
}

export interface ConfigSnapshotRecord {
  id: string;
  version: number;
  summary: string;
  changedBy: string;
  changedAt: string;
  featureFlags: PlatformFeatureFlags;
  maintenanceConfig: MaintenanceConfig;
}

export interface BackupPolicy {
  retentionCount: number;
  maxBackupAgeHours: number;
  storageSoftLimitMb: number;
}

export interface BackupRecord {
  id: string;
  fileName: string;
  createdAt: string;
  reason: string;
  createdBy: string;
  sizeBytes: number;
  checksumSha256: string;
  recordCounts: {
    products: number;
    orders: number;
    enquiries: number;
    users: number;
  };
  integrityStatus: 'valid' | 'corrupt';
  lastVerifiedAt: string | null;
  lastRestoreTestAt: string | null;
  lastRestoreTestStatus: 'passed' | 'failed' | 'untested';
}

export interface OperatorAlert {
  id: string;
  dedupeKey: string;
  severity: 'critical' | 'warning' | 'info';
  service: string;
  title: string;
  diagnosis: string;
  recommendedAction: string;
  incidentRef: string;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  notificationDispatched: boolean;
}

export interface AlertNotificationConfig {
  recipients: string[];
  cooldownMinutes: number;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  updatedAt: string;
}

export interface SystemErrorLog {
  id: string;
  timestamp: string;
  level: 'error' | 'warn';
  route: string;
  method: string;
  statusCode: number;
  message: string;
  detail: string;
}

export interface IncidentRecord {
  id: string;
  title: string;
  severity: 'critical' | 'high' | 'medium' | 'low';
  status: 'open' | 'investigating' | 'resolved';
  summary: string;
  resolutionNotes: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
}

export interface OperatorTaskItem {
  id: string;
  kind: 'task' | 'bug' | 'improvement' | 'client_decision' | 'maintenance_schedule';
  title: string;
  description: string;
  status: 'open' | 'in_progress' | 'done';
  priority: 'high' | 'medium' | 'low';
  dueDate: string;
  hoursLogged: number;
  createdAt: string;
  updatedAt: string;
}

export interface ReleaseRecord {
  id: string;
  version: string;
  title: string;
  changeNotes: string;
  environment: 'staging' | 'production' | 'rolled_back';
  gates: {
    testsPassed: boolean;
    typecheckPassed: boolean;
    buildPassed: boolean;
    backupVerified: boolean;
  };
  preparedBy: string;
  approvedBy: string | null;
  deployedAt: string | null;
  rolledBackAt: string | null;
  createdAt: string;
}

export interface SchedulerJobState {
  jobId: string;
  name: string;
  scheduleLabel: string;
  intervalMinutes: number;
  enabled: boolean;
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastStatus: 'idle' | 'ok' | 'error' | 'dead_letter';
  consecutiveFailures: number;
  maxRetries: number;
  lastSummary: string;
  lastError: string | null;
  runsCount: number;
}

export interface AlgorithmControlConfig {
  enabled: boolean;
  version: string;
  updatedAt: string;
  updatedBy: string;
  params: Record<string, number | string | boolean>;
  notes?: string;
}

export interface AlgorithmConfigHistoryEntry {
  id: string;
  algorithmId: string;
  version: string;
  changedBy: string;
  changedAt: string;
  summary: string;
  params: Record<string, number | string | boolean>;
}

export type GrowthModuleFamily = 'ACQ' | 'CAT' | 'CHK' | 'URG' | 'RET' | 'GEO';

export interface GrowthModuleConfig {
  moduleId: string;
  family: GrowthModuleFamily;
  name: string;
  description: string;
  enabled: boolean;
  killSwitchTripped: boolean;
  holdoutPct: number;
  frequencyCapPerSession: number;
  dailyCapPerCustomer: number;
  dataGateNote: string;
  config: Record<string, string | number | boolean>;
  updatedAt: string;
  updatedBy: string;
}

export interface ExperimentSummary {
  experimentId: string;
  status: string;
  holdoutPct: number;
  minSamplePerVariant: number;
  hasSufficientSample: boolean;
  guardrailBreachNote: string | null;
  variants: {
    variantId: string;
    exposures: number;
    conversions: number;
    conversionRatePct: number | null;
    revenueMwk: number;
    cancellations: number;
    complaints: number;
  }[];
  incrementalLiftPct: number | null;
}

export interface ExperimentWithSummary {
  id: string;
  moduleId: string;
  name: string;
  hypothesis: string;
  status: 'draft' | 'active' | 'paused' | 'stopped_guardrail' | 'completed';
  holdoutPct: number;
  variants: { id: string; label: string; weightPct: number }[];
  minSamplePerVariant: number;
  frequencyCapPerSession: number;
  startDate: string;
  endDate: string;
  guardrails: {
    minMarginPct: number | null;
    maxDiscountPct: number;
    maxCancellationRatePct: number;
    maxComplaintCount: number;
  };
  guardrailBreachNote: string | null;
  createdAt: string;
  updatedAt: string;
  summary: ExperimentSummary | null;
}

export type ServiceContractStatus =
  | 'draft_unconfigured'
  | 'active'
  | 'notice_period'
  | 'grace_period'
  | 'suspended'
  | 'restored';

export interface ServicePaymentRecord {
  id: string;
  amountMwk: number;
  method: string;
  reference: string;
  billingPeriod: string;
  note: string;
  recordedAt: string;
  recordedBy: string;
}

export interface ServiceStatusChangeRecord {
  id: string;
  fromStatus: ServiceContractStatus;
  toStatus: ServiceContractStatus;
  reason: string;
  changedAt: string;
  changedBy: string;
}

export interface ServiceContractMeta {
  clientName: string;
  operatorName: string;
  servicePeriodStart: string;
  servicePeriodEnd: string;
  monthlyRetainerLabel: string;
  responseSlaLabel: string;
  includedWorkAllowanceLabel: string;
  paymentTermsLabel: string;
  nextRenewalReminderDate: string;
  agreementStatus: 'draft_unconfigured' | 'active';
  billingPeriodLabel: string;
  monthlyAmountMwk: number;
  nextDueDate: string;
  paymentReceivedMwk: number;
  outstandingBalanceMwk: number;
  serviceStatus: ServiceContractStatus;
  noticeSentAt: string;
  noticeMethod: string;
  gracePeriodEndsAt: string;
  statusReason: string;
  paymentHistory: ServicePaymentRecord[];
  statusHistory: ServiceStatusChangeRecord[];
  updatedAt: string;
}

export interface RoomCopilotProposedAction {
  actionId: string;
  actionType:
    | 'toggle_feature_flag'
    | 'update_maintenance'
    | 'create_backup'
    | 'acknowledge_all_alerts'
    | 'run_scheduler_job'
    | 'update_product_availability';
  label: string;
  summary: string;
  params: Record<string, string | number | boolean | null>;
  beforeState: Record<string, unknown>;
  afterState: Record<string, unknown>;
  requiresConfirmation: true;
}

export interface RoomCopilotAnalysisResponse {
  generatedAt: string;
  mode: 'deterministic' | 'gemini';
  question: string;
  summary: string;
  diagnostics: string[];
  recommendedActions: string[];
  draftOutput?: {
    title: string;
    body: string;
  };
  proposedAction: RoomCopilotProposedAction | null;
}

export interface RoomCatalogueDiagnosticProduct {
  id: string;
  name: string;
  categoryId: string;
  categoryName: string;
  priceMwk: number;
  unit: string;
  availability: AvailabilityStatus;
  stockQuantity: number | null;
  published: boolean;
  imageUrl: string;
  imageMissing: boolean;
}

export interface RoomOrderDiagnosticRow {
  id: string;
  reference: string;
  customerName: string;
  deliveryAreaName: string;
  totalMwk: number;
  status: string;
  handoffStage: string;
  createdAt: string;
  ageMinutes: number;
}

export interface MonthlyServiceReport {
  generatedAt: string;
  periodDays: number;
  serviceContract: ServiceContractMeta;
  availability: {
    heartbeatSampleCount: number;
    uptimePct: number | null;
    note: string;
  };
  backups: {
    totalSnapshots: number;
    validSnapshots: number;
    restoreTestedCount: number;
    latestBackupAt: string | null;
    latestRestoreTestAt: string | null;
  };
  commerceObserved: {
    nonCancelledOrdersInPeriod: number;
    grossRevenueMwk: number;
    activePublishedProducts: number;
    activeAnalyticsEvents: number;
  };
  releasesAndMaintenance: {
    releasesCount: number;
    releases: ReleaseRecord[];
    incidentsCount: number;
    openIncidentsCount: number;
    tasksCompleted: number;
    hoursLogged: number;
  };
  experimentsAndGrowth: {
    activeGrowthModulesCount: number;
    experimentsCount: number;
    eventsRecorded: number;
  };
  storage: {
    totalMb: number;
    softLimitMb: number;
  };
  recommendedNextWork: {
    id: string;
    title: string;
    priority: 'high' | 'medium' | 'low';
    kind: string;
  }[];
}

export interface IntegrationStatusItem {
  id: string;
  label: string;
  name?: string;
  status: 'healthy' | 'paused' | 'not_configured';
  statusLabel?: string;
  detail: string;
}

export interface OperatorOverviewPayload {
  generatedAt: string;
  lastOperatorVisitAt?: string | null;
  changesSinceLastVisit?: {
    previousVisitAt: string | null;
    isFirstRecordedVisit: boolean;
    newOrdersCount: number;
    newEnquiriesCount: number;
    newErrorsCount: number;
    newAlertsCount: number;
    newAuditCount: number;
    recentAuditSummaries: {
      id: string;
      action: string;
      actorName: string;
      summary: string;
      createdAt: string;
    }[];
  };
  topPriorityActions?: {
    id: string;
    severity: 'critical' | 'warning' | 'info';
    title: string;
    detail: string;
    targetSection: string;
  }[];
  catalogueDiagnostics?: {
    totalProducts: number;
    publishedCount: number;
    unpublishedCount: number;
    outOfStockCount: number;
    brokenImagesCount: number;
    availableGalleryAssets: string[];
    products: RoomCatalogueDiagnosticProduct[];
  };
  orderDiagnostics?: {
    totalOrders: number;
    pendingUnconfirmedCount: number;
    whatsappOpenedStuckCount: number;
    cancelledCount: number;
    recentOrders: RoomOrderDiagnosticRow[];
  };
  health: {
    storeValid: boolean;
    validationErrors: string[];
    storage: {
      storeBytes: number;
      backupsBytes: number;
      totalBytes: number;
      totalMb: number;
      softLimitMb: number;
      percentOfLimit: number;
    };
    maintenanceConfig: MaintenanceConfig;
    featureFlags: PlatformFeatureFlags;
    integrations: IntegrationStatusItem[];
    heartbeats: { timestamp: string; ok: boolean; latencyMs: number; note?: string }[];
  };
  security: {
    operatorEmail: string;
    operatorName: string;
    passcodeVersion: number;
    passcodeUpdatedAt: string;
    adminUsers: PublicAdminUser[];
    activeSessions: AdminSessionInfo[];
    auditLogs: AuditLogEntry[];
  };
  backups: {
    policy: BackupPolicy;
    records: BackupRecord[];
  };
  alerts: OperatorAlert[];
  alertNotificationConfig: AlertNotificationConfig;
  errors: SystemErrorLog[];
  releases: ReleaseRecord[];
  configHistory: ConfigSnapshotRecord[];
  schedulerJobs: SchedulerJobState[];
  algorithms: AlgorithmSpec[];
  algorithmConfigs: Record<string, AlgorithmControlConfig>;
  algorithmConfigHistory: AlgorithmConfigHistoryEntry[];
  growthModules: GrowthModuleConfig[];
  experiments: ExperimentWithSummary[];
  experimentEventsCount: number;
  tasks: OperatorTaskItem[];
  incidents: IncidentRecord[];
  serviceContract: ServiceContractMeta;
  reviewQueue: {
    id: string;
    orderId: string;
    orderReference: string;
    phoneKey: string;
    customerName: string;
    deliveredAt: string;
    eligibleAfter: string;
    status: string;
    suppressedReason?: string;
    createdAt: string;
  }[];
  businessSummary: {
    overview: ManagementAnalytics['overview'];
    funnel: ManagementAnalytics['marketing']['funnel'];
    topProducts: ProductIntelligenceRow[];
    zeroResultQueries: { query: string; count: number; lastSeenAt: string }[];
    atRiskCustomersCount: number;
    corridors: {
      corridorName: string;
      areas: string[];
      activeOrders: number;
      totalMwk: number;
      orderIds: string[];
    }[];
  };
  monthlyReport: MonthlyServiceReport;
}
