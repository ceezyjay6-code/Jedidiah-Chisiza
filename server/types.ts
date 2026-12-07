export type AvailabilityStatus = 'available' | 'seasonal' | 'low_stock' | 'out_of_stock';

export type ProductKind =
  | 'vegetable'
  | 'fruit'
  | 'herb'
  | 'poultry'
  | 'egg'
  | 'seedling'
  | 'preserve';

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
  | 'operator'
  | 'owner'
  | 'manager'
  | 'operations_staff'
  | 'catalogue_staff'
  | 'grower'
  | 'driver'
  | 'staff';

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
  unitCostMwk: number | null;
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
  availabilityHistory: AvailabilityHistoryEntry[];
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

export interface OrderItem {
  productId: string;
  productName: string;
  categoryId: string;
  unit: string;
  unitPriceMwk: number;
  unitCostMwk: number | null;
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
  idempotencyKey?: string;
  statusHistory: OrderStatusHistoryEntry[];
  adminNotes: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  createdAt: string;
  updatedAt: string;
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

export interface Campaign {
  id: string;
  name: string;
  code: string;
  seasonTag: 'festive' | 'rainy' | 'harvest';
  active: boolean;
  startDate: string;
  endDate: string;
  headline: string;
  description: string;
  featuredProductIds: string[];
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

export interface AnalyticsEvent {
  id: string;
  sessionId: string;
  eventType: AnalyticsEventType;
  productId?: string;
  categoryId?: string;
  campaignCode?: string;
  searchQuery?: string;
  sourceChannel?: string;
  valueMwk?: number;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: AdminRole;
  action: string;
  entityType:
    | 'product'
    | 'category'
    | 'edition'
    | 'order'
    | 'delivery'
    | 'campaign'
    | 'expense'
    | 'user'
    | 'content'
    | 'enquiry'
    | 'sourcing'
    | 'intelligence'
    | 'inbox'
    | 'grower_submission'
    | 'pulse'
    | 'crm'
    | 'security'
    | 'session'
    | 'operator'
    | 'backup'
    | 'maintenance'
    | 'feature_flag'
    | 'release'
    | 'experiment'
    | 'growth_module'
    | 'scheduler'
    | 'incident'
    | 'emergency'
    | 'service_contract'
    | 'copilot';
  entityId: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  metadata?: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface OwnerSecuritySettings {
  sessionTimeoutHours: number;
  requireConfirmOnInboxApply: boolean;
  allowDemoDatasetToggle: boolean;
}

export interface OwnerSecurityConfig {
  masterCodeHash: string;
  masterCodeSalt: string;
  masterCodeVersion: number;
  masterCodeUpdatedAt: string;
  masterCodeUpdatedBy: string;
  ownerName: string;
  ownerEmail: string;
  ownerSettings: OwnerSecuritySettings;
}

export interface AdminSessionRecord {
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
}

export interface AdminUserRecord {
  id: string;
  name: string;
  email: string;
  role: AdminRole;
  active: boolean;
  passwordHash: string;
  passwordSalt: string;
  createdAt: string;
  lastLoginAt: string | null;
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
  contentHash?: string;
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
  rollbackSnapshot?: {
    products: Product[];
    expenseIdsAdded: string[];
    orderSnapshots: Order[];
  };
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

export interface PulseActionStateRecord {
  actionId?: string;
  status: 'proposed' | 'approved' | 'rejected' | 'executed';
  decidedBy: string;
  decidedAt: string;
  note?: string;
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

export interface StoreDatabase {
  categories: ProductCategory[];
  products: Product[];
  harvestEditions: HarvestEdition[];
  deliveryConfig: DeliveryConfig;
  orders: Order[];
  feedbacks: CustomerFeedback[];
  enquiries: GrowerEnquiry[];
  productFollows: ProductFollowRecord[];
  intelligenceConfig: IntelligenceOverrideConfig;
  campaigns: Campaign[];
  expenses: ExpenseRecord[];
  analyticsEvents: AnalyticsEvent[];
  auditLogs: AuditLogEntry[];
  adminUsers: AdminUserRecord[];
  siteContent: SiteContent;
  orderSequence: number;
  customerConsents?: CustomerConsentRecord[];
  outreachLogs?: OutreachDispatchRecord[];
  documentImports?: DocumentImportRecord[];
  growerSubmissions?: GrowerSubmissionRecord[];
  pulseActionStates?: Record<string, PulseActionStateRecord>;
  ownerSecurity?: OwnerSecurityConfig;
  adminSessions?: AdminSessionRecord[];
  operatorSecurity?: OperatorSecurityConfig;
  featureFlags?: PlatformFeatureFlags;
  configHistory?: ConfigSnapshotRecord[];
  maintenanceConfig?: MaintenanceConfig;
  backupPolicy?: BackupPolicy;
  backupRecords?: BackupRecord[];
  operatorAlerts?: OperatorAlert[];
  alertNotificationConfig?: AlertNotificationConfig;
  systemErrorLogs?: SystemErrorLog[];
  incidents?: IncidentRecord[];
  operatorTasks?: OperatorTaskItem[];
  releases?: ReleaseRecord[];
  schedulerJobs?: SchedulerJobState[];
  algorithmConfigs?: Record<string, AlgorithmControlConfig>;
  algorithmConfigHistory?: AlgorithmConfigHistoryEntry[];
  growthModules?: GrowthModuleConfig[];
  experiments?: ExperimentDefinition[];
  experimentEvents?: ExperimentEvent[];
  referralRecords?: ReferralRecord[];
  replenishmentPreferences?: ReplenishmentPreference[];
  loyaltyEntries?: LoyaltyLedgerEntry[];
  loyaltyRules?: LoyaltyProgramRules;
  serviceContract?: ServiceContractMeta;
  uptimeHeartbeats?: { timestamp: string; ok: boolean; latencyMs: number; note?: string }[];
  reviewQueue?: ReviewQueueEntry[];
  sourcingRecords?: SourcingRecord[];
}

export interface OperatorSecurityConfig {
  operatorId: string;
  operatorName: string;
  operatorEmail: string;
  passcodeHash: string;
  passcodeSalt: string;
  passcodeVersion: number;
  passcodeUpdatedAt: string;
  recoveryNote: string;
  lastOperatorVisitAt?: string;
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

export interface MaintenanceConfig {
  enabled: boolean;
  mode: 'scheduled' | 'emergency';
  message: string;
  expectedReturnAt: string;
  autoClearAt: string;
  updatedAt: string;
  updatedBy: string;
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

export interface AlertNotificationConfig {
  recipients: string[];
  cooldownMinutes: number;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  updatedAt: string;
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

export interface ExperimentVariant {
  id: string;
  label: string;
  weightPct: number;
}

export interface ExperimentGuardrails {
  minMarginPct: number | null;
  maxDiscountPct: number;
  maxCancellationRatePct: number;
  maxComplaintCount: number;
}

export interface ExperimentDefinition {
  id: string;
  moduleId: string;
  name: string;
  hypothesis: string;
  status: 'draft' | 'active' | 'paused' | 'stopped_guardrail' | 'completed';
  holdoutPct: number;
  variants: ExperimentVariant[];
  minSamplePerVariant: number;
  frequencyCapPerSession: number;
  startDate: string;
  endDate: string;
  guardrails: ExperimentGuardrails;
  guardrailBreachNote: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExperimentEvent {
  eventId: string;
  timestamp: string;
  moduleId: string;
  experimentId: string;
  variantId: string;
  subjectKey: string;
  sessionId: string;
  orderId?: string;
  eventType: 'eligible_exposure' | 'conversion' | 'order_completed' | 'complaint' | 'cancellation';
  valueMwk: number;
  metadataMinimised?: Record<string, string | number | boolean>;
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

export interface LoyaltyProgramRules {
  enabled: boolean;
  pointsPer1000Mwk: number;
  pointValueMwk: number;
  expiryDays: number;
  minRedeemPoints: number;
}

export interface LoyaltyLedgerEntry {
  id: string;
  phoneKey: string;
  orderId?: string;
  points: number;
  kind: 'earned' | 'redeemed' | 'expired';
  note: string;
  expiresAt: string;
  createdAt: string;
}

export interface ReviewQueueEntry {
  id: string;
  orderId: string;
  orderReference: string;
  phoneKey: string;
  customerName: string;
  deliveredAt: string;
  eligibleAfter: string;
  status: 'scheduled' | 'suppressed_complaint' | 'suppressed_opt_out' | 'ready' | 'sent' | 'completed';
  suppressedReason?: string;
  createdAt: string;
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
    marketBasketRules: {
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
    rfmThresholdsNote: string;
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

