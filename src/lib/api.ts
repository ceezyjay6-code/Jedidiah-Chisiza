import type {
  AdminOverviewPayload,
  AdminRole,
  AdminSessionInfo,
  AlertNotificationConfig,
  AlgorithmControlConfig,
  AnalyticsEventType,
  AvailabilityStatus,
  BackupRecord,
  BasketRecommendation,
  Campaign,
  CustomerFeedback,
  DeliveryConfig,
  DeliveryWindowStatus,
  DocumentImportRecord,
  DocumentImportType,
  DriverDeliveryStop,
  EnquiryStatus,
  EnquiryType,
  ExpenseRecord,
  ExperimentSummary,
  ExperimentWithSummary,
  GrowerEnquiry,
  GrowerSubmissionRecord,
  GrowthModuleConfig,
  GrowthSignalsPayload,
  HarvestEdition,
  HarvestEditionItem,
  IncidentRecord,
  IntelligenceInsight,
  IntelligenceOverrideConfig,
  LoyaltySummary,
  MaintenanceConfig,
  MonthlyServiceReport,
  OperatorAlert,
  OperatorOverviewPayload,
  OperatorTaskItem,
  Order,
  OrderHandoffStage,
  OrderSummaryForCustomer,
  OutreachDispatchRecord,
  OwnerSecuritySettings,
  PaymentMethod,
  PaymentStatus,
  PlatformFeatureFlags,
  Product,
  ProductCategory,
  ProductFollowRecord,
  PublicAdminUser,
  PublicOwnerSecurityPayload,
  PulseActionStateRecord,
  ReferralRecord,
  ReleaseRecord,
  ReplenishmentPreference,
  ReportingPeriod,
  SchedulerJobState,
  ServiceContractMeta,
  SiteContent,
  SourcingRecord,
  StorefrontPayload,
} from '../types';

let inMemoryAuthToken: string | null = null;
let inMemoryOperatorToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setOperatorToken(token: string | null): void {
  inMemoryOperatorToken = token;
}

export function getOperatorToken(): string | null {
  return inMemoryOperatorToken;
}

export function formatMwk(amount: number): string {
  return `MWK ${Math.round(amount).toLocaleString('en-US')}`;
}

export function availabilityLabel(status: AvailabilityStatus): string {
  switch (status) {
    case 'available':
      return 'In Stock';
    case 'seasonal':
      return 'Currently Unavailable';
    case 'low_stock':
      return 'Limited Stock';
    case 'out_of_stock':
      return 'Currently Unavailable';
  }
}

export function getSessionId(): string {
  try {
    const key = 'triplef_session_id';
    let id = sessionStorage.getItem(key);
    if (!id) {
      id = `sess-${Math.random().toString(36).slice(2)}-${Date.now()}`;
      sessionStorage.setItem(key, id);
    }
    return id;
  } catch {
    return 'sess-ephemeral';
  }
}

export function getActiveCampaignCode(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('campaign')?.trim().toUpperCase();
    if (fromUrl) {
      sessionStorage.setItem('triplef_campaign_code', fromUrl);
      return fromUrl;
    }
    return sessionStorage.getItem('triplef_campaign_code') || '';
  } catch {
    return '';
  }
}

const ANALYTICS_OPT_OUT_KEY = 'triplef_analytics_opt_out_v1';
const STOREFRONT_CACHE_KEY = 'triplef_storefront_cache_v1';

export function isAnalyticsOptedOut(): boolean {
  try {
    return localStorage.getItem(ANALYTICS_OPT_OUT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setAnalyticsOptOut(optOut: boolean): void {
  try {
    if (optOut) localStorage.setItem(ANALYTICS_OPT_OUT_KEY, '1');
    else localStorage.removeItem(ANALYTICS_OPT_OUT_KEY);
  } catch {
    // ignore storage failures
  }
}

export function getSourceChannel(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = params.get('utm_source')?.trim();
    if (utmSource) return utmSource.slice(0, 40);
    if (params.get('campaign')) return 'campaign';
    if (document.referrer) {
      const refHost = new URL(document.referrer).hostname;
      if (refHost && refHost !== window.location.hostname) return refHost.slice(0, 40);
    }
    return 'direct';
  } catch {
    return 'direct';
  }
}

export function trackAnalyticsEvent(
  eventType: AnalyticsEventType,
  extra?: {
    productId?: string;
    categoryId?: string;
    searchQuery?: string;
    valueMwk?: number;
  }
): void {
  if (isAnalyticsOptedOut()) return;
  try {
    fetch('/api/analytics/event', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: getSessionId(),
        eventType,
        productId: extra?.productId,
        categoryId: extra?.categoryId,
        searchQuery: extra?.searchQuery,
        valueMwk: extra?.valueMwk,
        sourceChannel: getSourceChannel(),
        campaignCode: getActiveCampaignCode() || undefined,
      }),
    }).catch(() => {});
  } catch {
    // Non-blocking
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  requireToken: boolean | 'operator' = false
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (requireToken === 'operator') {
    if (inMemoryOperatorToken) {
      headers.Authorization = `Bearer ${inMemoryOperatorToken}`;
    } else {
      throw new Error('Operator authentication required.');
    }
  } else if (inMemoryAuthToken) {
    headers.Authorization = `Bearer ${inMemoryAuthToken}`;
  } else if (requireToken === true) {
    throw new Error('Authentication required. Please sign in.');
  }

  const res = await fetch(url, { credentials: 'include', ...options, headers });
  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    const msg =
      typeof parsed.error === 'string' && parsed.error
        ? parsed.error
        : `Request failed with status ${res.status}`;
    throw new Error(msg);
  }

  return parsed as unknown as T;
}

export const api = {
  // Public storefront (with offline stale-while-revalidate localStorage fallback)
  async getStorefront(): Promise<StorefrontPayload> {
    try {
      const payload = await apiRequest<StorefrontPayload>('/api/storefront');
      try {
        localStorage.setItem(STOREFRONT_CACHE_KEY, JSON.stringify(payload));
      } catch {
        // ignore quota errors
      }
      return payload;
    } catch (err) {
      try {
        const cachedRaw = localStorage.getItem(STOREFRONT_CACHE_KEY);
        if (cachedRaw) {
          return { ...(JSON.parse(cachedRaw) as StorefrontPayload), fromOfflineCache: true };
        }
      } catch {
        // ignore parse errors
      }
      throw err;
    }
  },

  searchCatalogue(query: string): Promise<{
    query: string;
    matches: { productId: string; score: number }[];
  }> {
    return apiRequest(`/api/search?q=${encodeURIComponent(query)}`);
  },

  getRecommendations(params: {
    productIds: string[];
    subtotalMwk?: number;
    areaId?: string;
    deliveryMethod?: 'delivery' | 'pickup';
    mode?: 'basket' | 'related';
  }): Promise<{
    enabled: boolean;
    gapType: 'minimum_order' | 'free_delivery' | 'none';
    gapAmountMwk: number;
    targetAreaName: string;
    recommendations: BasketRecommendation[];
  }> {
    const qs = new URLSearchParams({
      productIds: params.productIds.join(','),
      subtotalMwk: String(params.subtotalMwk || 0),
      areaId: params.areaId || '',
      deliveryMethod: params.deliveryMethod || 'delivery',
      mode: params.mode || 'related',
    }).toString();
    return apiRequest(`/api/recommendations?${qs}`);
  },

  followProduct(payload: {
    productId: string;
    contact: string;
    channel: 'whatsapp' | 'email';
    preferredArea?: string;
  }): Promise<{ follow: ProductFollowRecord; alreadyRegistered: boolean }> {
    return apiRequest('/api/product-follows', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        sessionId: getSessionId(),
      }),
    });
  },

  revalidateOrder(
    items: { productId: string; quantity: number; expectedPriceMwk?: number; productName?: string }[]
  ): Promise<{
    valid: boolean;
    changes: {
      productId: string;
      productName: string;
      reason: 'missing' | 'unavailable' | 'insufficient_stock' | 'price_changed';
      previousPriceMwk?: number;
      currentPriceMwk?: number;
      availableStock?: number | null;
      message: string;
    }[];
    updatedSubtotalMwk: number;
    items: {
      productId: string;
      productName: string;
      priceMwk: number;
      quantity: number;
      availability: AvailabilityStatus;
      stockQuantity: number | null;
      lineTotalMwk: number;
    }[];
    deliveryWindow: DeliveryWindowStatus;
  }> {
    return apiRequest('/api/orders/revalidate', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  },

  recordOrderHandoff(
    reference: string,
    payload: { phone: string; stage: 'whatsapp_opened' | 'customer_sent_reported' }
  ): Promise<{ order: Order }> {
    return apiRequest(`/api/orders/${encodeURIComponent(reference)}/handoff`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitOrder(payload: {
    customerName: string;
    customerPhone: string;
    deliveryMethod: 'delivery' | 'pickup';
    deliveryAreaId: string;
    deliveryAddress: string;
    deliveryInstructions: string;
    preferredDeliveryWindow: string;
    paymentMethod: PaymentMethod;
    orderChannel?: 'whatsapp' | 'web';
    acceptNextCycle: boolean;
    marketingOptIn?: boolean;
    referralCode?: string;
    experimentVariantId?: string;
    idempotencyKey?: string;
    items: { productId: string; quantity: number }[];
  }): Promise<{ order: Order }> {
    const headers: Record<string, string> = {};
    if (payload.idempotencyKey) {
      headers['Idempotency-Key'] = payload.idempotencyKey;
    }
    return apiRequest<{ order: Order }>('/api/orders', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...payload,
        sessionId: getSessionId(),
        campaignCode: getActiveCampaignCode(),
      }),
    });
  },

  // Growth, Referrals, Loyalty & Replenishment
  getHealth(): Promise<{
    status: string;
    timestamp: string;
    latencyMs: number;
    maintenanceEnabled: boolean;
    readOnlyMode: boolean;
    uptimePct: number | null;
    backupsCount: number;
    activeGrowthModulesCount: number;
  }> {
    return apiRequest('/api/health');
  },

  getOgCheck(): Promise<{
    exists: boolean;
    imageUrl: string;
    width: number;
    height: number;
    sizeBytes: number;
    expectedDimensions: string;
    dimensionsValid: boolean;
    title: string;
    description: string;
    twitterCard: string;
  }> {
    return apiRequest('/api/og-check');
  },

  getGrowthSignals(areaId?: string): Promise<GrowthSignalsPayload> {
    const qs = new URLSearchParams({
      sessionId: getSessionId(),
      ...(areaId ? { areaId } : {}),
    }).toString();
    return apiRequest(`/api/growth/signals?${qs}`);
  },

  recordExperimentExposure(payload: {
    experimentId: string;
    moduleId: string;
    variantId: string;
    eventType?: 'eligible_exposure' | 'conversion' | 'complaint' | 'cancellation';
    valueMwk?: number;
  }): Promise<{ recorded: boolean; reason?: string; guardTriggered?: string | null }> {
    return apiRequest('/api/experiments/exposure', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        sessionId: getSessionId(),
        subjectKey: getSessionId(),
      }),
    });
  },

  createReferralCode(payload: { name: string; phone: string }): Promise<{ referral: ReferralRecord }> {
    return apiRequest('/api/referrals/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  validateReferralCode(payload: {
    code: string;
    phone?: string;
  }): Promise<{ valid: boolean; discountMwk: number; message: string }> {
    return apiRequest('/api/referrals/validate', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getCustomerLoyaltyAndReplenishment(
    ref: string,
    phone: string
  ): Promise<{ loyalty: LoyaltySummary; replenishments: ReplenishmentPreference[] }> {
    const qs = new URLSearchParams({ ref, phone }).toString();
    return apiRequest(`/api/customer/loyalty?${qs}`);
  },

  createReplenishment(payload: {
    customerName: string;
    phone: string;
    productIds: string[];
    cadenceDays: 7 | 14 | 30;
    explicitOptIn: boolean;
  }): Promise<{ replenishment: ReplenishmentPreference }> {
    return apiRequest('/api/customer/replenishment', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateReplenishment(
    id: string,
    payload: {
      phone: string;
      status?: 'active' | 'paused' | 'cancelled';
      cadenceDays?: 7 | 14 | 30;
      pauseReason?: string;
      cancelReason?: string;
    }
  ): Promise<{ replenishment: ReplenishmentPreference }> {
    return apiRequest(`/api/customer/replenishment/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  updateMarketingConsent(payload: {
    phone: string;
    customerName?: string;
    marketingOptIn: boolean;
    source?: 'checkout' | 'self_service';
  }): Promise<{ ok: boolean; phoneKey: string; marketingOptIn: boolean; updatedAt: string }> {
    return apiRequest('/api/customers/consent', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        sessionId: getSessionId(),
      }),
    });
  },

  lookupOrder(
    ref: string,
    phone: string
  ): Promise<{ order: Order; customerHistory: OrderSummaryForCustomer[] }> {
    const qs = new URLSearchParams({ ref, phone }).toString();
    return apiRequest<{ order: Order; customerHistory: OrderSummaryForCustomer[] }>(
      `/api/orders/lookup?${qs}`
    );
  },

  submitFeedback(payload: {
    orderReference: string;
    customerName: string;
    rating: number;
    comment: string;
  }): Promise<{ feedback: CustomerFeedback }> {
    return apiRequest<{ feedback: CustomerFeedback }>('/api/feedback', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitEnquiry(payload: {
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
    requestedQtyText?: string;
    preferredTimeframe?: string;
    message: string;
  }): Promise<{ enquiryId: string; submittedAt: string }> {
    return apiRequest<{ enquiryId: string; submittedAt: string }>('/api/enquiries', {
      method: 'POST',
      body: JSON.stringify({
        ...payload,
        sessionId: getSessionId(),
      }),
    });
  },

  // Auth
  getAuthStatus(): Promise<{
    ownerClaimed: boolean;
    ownerSecurityInitialized?: boolean;
    envPasscodeConfigured: boolean;
  }> {
    return apiRequest('/api/auth/status');
  },

  claimOwner(payload: {
    name: string;
    email: string;
    password: string;
  }): Promise<{ token: string; user: PublicAdminUser }> {
    return apiRequest<{ token: string; user: PublicAdminUser }>('/api/auth/claim-owner', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  login(payload: {
    email: string;
    password: string;
    mode?: 'owner' | 'team';
  }): Promise<{ token: string; user: PublicAdminUser }> {
    return apiRequest<{ token: string; user: PublicAdminUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout(): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(
      '/api/auth/logout',
      { method: 'POST', body: JSON.stringify({}) },
      true
    );
  },

  // Protected Admin Command Centre
  getAdminOverview(period: ReportingPeriod = '30d', demo = false): Promise<AdminOverviewPayload> {
    return apiRequest<AdminOverviewPayload>(
      `/api/admin/overview?period=${encodeURIComponent(period)}${demo ? '&demo=1' : ''}`,
      {},
      true
    );
  },

  askIntelligence(question: string, demo = false): Promise<{ answer: IntelligenceInsight }> {
    return apiRequest<{ answer: IntelligenceInsight }>(
      '/api/admin/intelligence/ask',
      { method: 'POST', body: JSON.stringify({ question, demo }) },
      true
    );
  },

  updateIntelligenceConfig(
    config: Partial<IntelligenceOverrideConfig>
  ): Promise<{ intelligenceConfig: IntelligenceOverrideConfig }> {
    return apiRequest<{ intelligenceConfig: IntelligenceOverrideConfig }>(
      '/api/admin/intelligence/config',
      { method: 'PUT', body: JSON.stringify(config) },
      true
    );
  },

  updateProductFollow(
    id: string,
    status: 'active' | 'notified'
  ): Promise<{ follow: ProductFollowRecord }> {
    return apiRequest<{ follow: ProductFollowRecord }>(
      `/api/admin/product-follows/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      true
    );
  },

  uploadImage(dataUrl: string): Promise<{ imageUrl: string }> {
    return apiRequest<{ imageUrl: string }>(
      '/api/admin/uploads',
      { method: 'POST', body: JSON.stringify({ dataUrl }) },
      true
    );
  },

  createProduct(payload: Partial<Product>): Promise<{ product: Product }> {
    return apiRequest<{ product: Product }>(
      '/api/admin/products',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  updateProduct(id: string, payload: Partial<Product>): Promise<{ product: Product }> {
    return apiRequest<{ product: Product }>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      true
    );
  },

  deleteProduct(id: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(
      `/api/admin/products/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      true
    );
  },

  bulkUpdateProducts(
    updates: {
      id: string;
      priceMwk: number;
      unit: string;
      availability: AvailabilityStatus;
      stockQuantity: number | null;
      published: boolean;
      onDemand: boolean;
      foodBoxEligible: boolean;
      isNewArrival: boolean;
      featured: boolean;
      seasonal: boolean;
    }[]
  ): Promise<{ updatedCount: number; products: Product[] }> {
    return apiRequest<{ updatedCount: number; products: Product[] }>(
      '/api/admin/products/bulk',
      { method: 'POST', body: JSON.stringify({ updates }) },
      true
    );
  },

  importProductsCsv(
    csvText: string,
    mode: 'preview' | 'commit'
  ): Promise<{
    canCommit?: boolean;
    ok?: boolean;
    summary: { total: number; creates: number; updates: number; errors: number };
    rows?: {
      line: number;
      action: 'create' | 'update' | 'error';
      matchedId?: string;
      name: string;
      categoryId: string;
      priceMwk: number;
      unit: string;
      availability: AvailabilityStatus;
      stockQuantity: number | null;
      published: boolean;
      onDemand: boolean;
      errors: string[];
    }[];
    products?: Product[];
  }> {
    return apiRequest(
      '/api/admin/products/import-csv',
      { method: 'POST', body: JSON.stringify({ csvText, mode }) },
      true
    );
  },

  createHarvestEdition(payload: {
    title: string;
    editionCode: string;
    validFrom: string;
    validUntil: string;
    marketNote: string;
    orderCutoffNote: string;
    publishImmediately: boolean;
    syncToLiveCatalogue: boolean;
    items: Partial<HarvestEditionItem>[];
  }): Promise<{ edition: HarvestEdition; harvestEditions: HarvestEdition[] }> {
    return apiRequest<{ edition: HarvestEdition; harvestEditions: HarvestEdition[] }>(
      '/api/admin/editions',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  updateHarvestEdition(
    id: string,
    payload: {
      status?: 'draft' | 'active' | 'archived';
      syncToLiveCatalogue?: boolean;
      title?: string;
      validFrom?: string;
      validUntil?: string;
      marketNote?: string;
    }
  ): Promise<{ edition: HarvestEdition; harvestEditions: HarvestEdition[] }> {
    return apiRequest<{ edition: HarvestEdition; harvestEditions: HarvestEdition[] }>(
      `/api/admin/editions/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    );
  },

  createCategory(payload: {
    name: string;
    description: string;
  }): Promise<{ category: ProductCategory }> {
    return apiRequest<{ category: ProductCategory }>(
      '/api/admin/categories',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  updateCategory(
    id: string,
    payload: { name: string; description: string; active: boolean }
  ): Promise<{ category: ProductCategory }> {
    return apiRequest<{ category: ProductCategory }>(
      `/api/admin/categories/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      true
    );
  },

  updateOrder(
    id: string,
    payload: {
      status?: Order['status'];
      handoffStage?: OrderHandoffStage;
      paymentStatus?: PaymentStatus;
      paymentMethod?: PaymentMethod;
      paidAmountMwk?: number;
      paymentReference?: string;
      verifyPayment?: boolean;
      discountMwk?: number;
      refundedMwk?: number;
      assignedDriver?: string;
      assignedDriverId?: string;
      failedDeliveryReason?: string;
      deliveryProofNote?: string;
      adminNotes?: string;
      scheduledDeliveryDate?: string;
    }
  ): Promise<{ order: Order }> {
    return apiRequest<{ order: Order }>(
      `/api/admin/orders/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    );
  },

  updateDeliveryConfig(
    config: DeliveryConfig
  ): Promise<{ deliveryConfig: DeliveryConfig; deliveryWindow: DeliveryWindowStatus }> {
    return apiRequest<{ deliveryConfig: DeliveryConfig; deliveryWindow: DeliveryWindowStatus }>(
      '/api/admin/delivery',
      { method: 'PUT', body: JSON.stringify(config) },
      true
    );
  },

  createCampaign(payload: Partial<Campaign>): Promise<{ campaign: Campaign }> {
    return apiRequest<{ campaign: Campaign }>(
      '/api/admin/campaigns',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  updateCampaign(id: string, payload: Partial<Campaign>): Promise<{ campaign: Campaign }> {
    return apiRequest<{ campaign: Campaign }>(
      `/api/admin/campaigns/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify(payload) },
      true
    );
  },

  createExpense(payload: {
    date: string;
    category: ExpenseRecord['category'];
    description: string;
    amountMwk: number;
  }): Promise<{ expense: ExpenseRecord }> {
    return apiRequest<{ expense: ExpenseRecord }>(
      '/api/admin/expenses',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  deleteExpense(id: string): Promise<{ ok: boolean }> {
    return apiRequest<{ ok: boolean }>(
      `/api/admin/expenses/${encodeURIComponent(id)}`,
      { method: 'DELETE' },
      true
    );
  },

  updateEnquiry(
    id: string,
    payload: { status?: EnquiryStatus; adminNotes?: string }
  ): Promise<{ enquiry: GrowerEnquiry }> {
    return apiRequest<{ enquiry: GrowerEnquiry }>(
      `/api/admin/enquiries/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    );
  },

  getSourcingRecords(): Promise<{ sourcingRecords: SourcingRecord[] }> {
    return apiRequest('/api/admin/sourcing', {}, true);
  },

  createSourcingRecord(payload: {
    productId?: string;
    productName: string;
    supplierName: string;
    estimatedCostMwk?: number | null;
    expectedAvailability?: string;
    targetQuantity?: number | null;
    unit?: string;
    status?: SourcingRecord['status'];
    notes?: string;
  }): Promise<{ sourcingRecord: SourcingRecord }> {
    return apiRequest(
      '/api/admin/sourcing',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  updateSourcingRecord(
    id: string,
    payload: Partial<SourcingRecord>
  ): Promise<{ sourcingRecord: SourcingRecord }> {
    return apiRequest(
      `/api/admin/sourcing/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    );
  },

  updateContent(payload: SiteContent): Promise<{ siteContent: SiteContent }> {
    return apiRequest<{ siteContent: SiteContent }>(
      '/api/admin/content',
      { method: 'PUT', body: JSON.stringify(payload) },
      true
    );
  },

  createAdminUser(payload: {
    name: string;
    email: string;
    role: AdminRole;
    password: string;
  }): Promise<{ user: PublicAdminUser }> {
    return apiRequest<{ user: PublicAdminUser }>(
      '/api/admin/users',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  updateAdminUser(
    id: string,
    payload: { role?: Exclude<AdminRole, 'owner'>; active?: boolean }
  ): Promise<{ user: PublicAdminUser }> {
    return apiRequest<{ user: PublicAdminUser }>(
      `/api/admin/users/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    );
  },

  resetAdminUserPassword(
    id: string,
    newPassword: string
  ): Promise<{ user: PublicAdminUser }> {
    return apiRequest<{ user: PublicAdminUser }>(
      `/api/admin/users/${encodeURIComponent(id)}/reset-password`,
      { method: 'POST', body: JSON.stringify({ newPassword }) },
      true
    );
  },

  // Owner Control Centre (Strictly Owner-Only)
  getOwnerSecurity(): Promise<PublicOwnerSecurityPayload> {
    return apiRequest<PublicOwnerSecurityPayload>('/api/admin/owner/security', {}, true);
  },

  changeOwnerMasterCode(payload: {
    currentCode: string;
    newCode: string;
    confirmCode: string;
  }): Promise<{
    ok: boolean;
    masterCodeUpdatedAt: string;
    masterCodeVersion: number;
    token: string;
  }> {
    return apiRequest('/api/admin/owner/master-code', {
      method: 'POST',
      body: JSON.stringify(payload),
    }, true);
  },

  updateOwnerSettings(payload: {
    ownerName?: string;
    ownerEmail?: string;
    ownerSettings?: Partial<OwnerSecuritySettings>;
  }): Promise<{
    ownerName: string;
    ownerEmail: string;
    ownerSettings: OwnerSecuritySettings;
  }> {
    return apiRequest('/api/admin/owner/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }, true);
  },

  revokeAdminSession(sessionId: string): Promise<{ ok: boolean; session: AdminSessionInfo }> {
    return apiRequest(
      `/api/admin/owner/sessions/${encodeURIComponent(sessionId)}/revoke`,
      { method: 'POST', body: JSON.stringify({}) },
      true
    );
  },

  // Driver workspace
  getDriverDeliveries(): Promise<{ deliveries: DriverDeliveryStop[] }> {
    return apiRequest<{ deliveries: DriverDeliveryStop[] }>(
      '/api/admin/driver/deliveries',
      {},
      true
    );
  },

  updateDriverDelivery(
    orderId: string,
    payload: {
      status?: 'dispatched' | 'delivered';
      failedDeliveryReason?: string;
      deliveryProofNote?: string;
      paidAmountMwk?: number;
      paymentReference?: string;
    }
  ): Promise<{ deliveries: DriverDeliveryStop[] }> {
    return apiRequest<{ deliveries: DriverDeliveryStop[] }>(
      `/api/admin/driver/deliveries/${encodeURIComponent(orderId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    );
  },

  // Grower supply workspace
  submitGrowerSupply(payload: {
    produceName: string;
    categoryId: string;
    unit: string;
    estimatedQuantity: number;
    targetPriceMwk: number;
    harvestWindow: string;
    growerPhone: string;
    notes: string;
  }): Promise<{ submission: GrowerSubmissionRecord }> {
    return apiRequest<{ submission: GrowerSubmissionRecord }>(
      '/api/admin/grower/submissions',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  reviewGrowerSubmission(
    id: string,
    payload: { status: GrowerSubmissionRecord['status']; reviewerNote?: string }
  ): Promise<{ submission: GrowerSubmissionRecord }> {
    return apiRequest<{ submission: GrowerSubmissionRecord }>(
      `/api/admin/grower/submissions/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      true
    );
  },

  // Farm Intelligence Inbox
  ingestInboxDocument(payload: {
    fileName: string;
    mimeType: string;
    textContent: string;
    isBinary?: boolean;
    documentType?: DocumentImportType;
  }): Promise<{ importRecord: DocumentImportRecord }> {
    return apiRequest<{ importRecord: DocumentImportRecord }>(
      '/api/admin/inbox/ingest',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  applyInboxImport(
    id: string,
    approvedActionIds?: string[]
  ): Promise<{ appliedCount: number; importRecord: DocumentImportRecord }> {
    return apiRequest<{ appliedCount: number; importRecord: DocumentImportRecord }>(
      `/api/admin/inbox/${encodeURIComponent(id)}/apply`,
      { method: 'POST', body: JSON.stringify({ approvedActionIds }) },
      true
    );
  },

  rollbackInboxImport(id: string): Promise<{ importRecord: DocumentImportRecord }> {
    return apiRequest<{ importRecord: DocumentImportRecord }>(
      `/api/admin/inbox/${encodeURIComponent(id)}/rollback`,
      { method: 'POST', body: JSON.stringify({}) },
      true
    );
  },

  // Consented WhatsApp Outreach
  createOutreachDraft(payload: {
    templateKey?: string;
    message?: string;
    phones?: string[];
  }): Promise<{
    drafts: OutreachDispatchRecord[];
    suppressedCount: number;
    totalRequested: number;
  }> {
    return apiRequest(
      '/api/admin/outreach/draft',
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  markOutreachSent(id: string): Promise<{ record: OutreachDispatchRecord }> {
    return apiRequest<{ record: OutreachDispatchRecord }>(
      `/api/admin/outreach/${encodeURIComponent(id)}/mark-sent`,
      { method: 'PATCH', body: JSON.stringify({}) },
      true
    );
  },

  // Triple F Pulse Decision Orchestrator
  decidePulseAction(
    actionId: string,
    payload: { status: 'approved' | 'rejected' | 'executed'; note?: string }
  ): Promise<{ actionState: PulseActionStateRecord }> {
    return apiRequest<{ actionState: PulseActionStateRecord }>(
      `/api/admin/pulse/${encodeURIComponent(actionId)}/decision`,
      { method: 'POST', body: JSON.stringify(payload) },
      true
    );
  },

  // ---------------------------------------------------------------------------
  // THE ROOM — Operator Technical Headquarters API (strictly separated role)
  // ---------------------------------------------------------------------------
  getOperatorAuthStatus(): Promise<{
    initialized: boolean;
    envConfigured: boolean;
    passcodeVersion: number;
    operatorEmail?: string;
  }> {
    return apiRequest('/api/operator/auth/status');
  },

  setupOperator(payload: {
    ownerMasterCode: string;
    operatorName?: string;
    operatorEmail: string;
    passcode: string;
  }): Promise<{ token: string; user: PublicAdminUser }> {
    return apiRequest('/api/operator/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  operatorLogin(payload: {
    email?: string;
    passcode: string;
  }): Promise<{ token: string; user: PublicAdminUser }> {
    return apiRequest('/api/operator/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  rotateOperatorPasscode(payload: {
    currentPasscode: string;
    newPasscode: string;
  }): Promise<{ ok: boolean; passcodeVersion: number; token: string }> {
    return apiRequest(
      '/api/operator/auth/rotate',
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  getOperatorOverview(): Promise<OperatorOverviewPayload> {
    return apiRequest('/api/operator/overview', {}, 'operator');
  },

  operatorRevokeSession(sessionId: string): Promise<{ ok: boolean; session: AdminSessionInfo }> {
    return apiRequest(
      `/api/operator/sessions/${encodeURIComponent(sessionId)}/revoke`,
      { method: 'POST', body: JSON.stringify({}) },
      'operator'
    );
  },

  operatorCreateBackup(reason?: string): Promise<{ backup: BackupRecord; records: BackupRecord[] }> {
    return apiRequest(
      '/api/operator/backups/create',
      { method: 'POST', body: JSON.stringify({ reason }) },
      'operator'
    );
  },

  operatorVerifyBackup(id: string): Promise<{ ok: boolean; record?: BackupRecord; error?: string }> {
    return apiRequest(
      `/api/operator/backups/${encodeURIComponent(id)}/verify`,
      { method: 'POST', body: JSON.stringify({}) },
      'operator'
    );
  },

  operatorTestBackupRestore(id: string): Promise<{
    ok: boolean;
    error?: string;
    stagedCounts?: { products: number; orders: number; enquiries: number };
  }> {
    return apiRequest(
      `/api/operator/backups/${encodeURIComponent(id)}/test-restore`,
      { method: 'POST', body: JSON.stringify({}) },
      'operator'
    );
  },

  operatorRestoreBackup(
    id: string,
    payload: { currentPasscode: string; confirmation: string; reason: string }
  ): Promise<{ ok: boolean; safetyBackup?: BackupRecord }> {
    return apiRequest(
      `/api/operator/backups/${encodeURIComponent(id)}/restore`,
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorUpdateFeatureFlags(
    payload: Partial<PlatformFeatureFlags> & { note?: string }
  ): Promise<{ featureFlags: PlatformFeatureFlags }> {
    return apiRequest(
      '/api/operator/feature-flags',
      { method: 'PUT', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorRollbackConfig(version: number): Promise<{
    featureFlags: PlatformFeatureFlags;
    maintenanceConfig: MaintenanceConfig;
  }> {
    return apiRequest(
      `/api/operator/config/rollback/${version}`,
      { method: 'POST', body: JSON.stringify({}) },
      'operator'
    );
  },

  operatorUpdateMaintenance(
    payload: Partial<MaintenanceConfig>
  ): Promise<{ maintenanceConfig: MaintenanceConfig }> {
    return apiRequest(
      '/api/operator/maintenance',
      { method: 'PUT', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorAckAlert(id: string): Promise<{ alert: OperatorAlert }> {
    return apiRequest(
      `/api/operator/alerts/${encodeURIComponent(id)}/ack`,
      { method: 'POST', body: JSON.stringify({}) },
      'operator'
    );
  },

  operatorResolveAlert(id: string): Promise<{ alert: OperatorAlert }> {
    return apiRequest(
      `/api/operator/alerts/${encodeURIComponent(id)}/resolve`,
      { method: 'POST', body: JSON.stringify({}) },
      'operator'
    );
  },

  operatorUpdateAlertConfig(
    payload: Partial<AlertNotificationConfig> & { sendTest?: boolean }
  ): Promise<{
    alertNotificationConfig: AlertNotificationConfig;
    testDispatch?: { sent: boolean; detail: string };
  }> {
    return apiRequest(
      '/api/operator/alert-config',
      { method: 'PUT', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorRunSchedulerJob(
    jobId: string,
    dryRun = false
  ): Promise<{ ok: boolean; job: SchedulerJobState | null; summary: string; dryRun: boolean }> {
    return apiRequest(
      `/api/operator/scheduler/${encodeURIComponent(jobId)}/run`,
      { method: 'POST', body: JSON.stringify({ dryRun }) },
      'operator'
    );
  },

  operatorPatchSchedulerJob(
    jobId: string,
    payload: { enabled?: boolean; resetDeadLetter?: boolean }
  ): Promise<{ job: SchedulerJobState }> {
    return apiRequest(
      `/api/operator/scheduler/${encodeURIComponent(jobId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorCreateRelease(payload: {
    version: string;
    title: string;
    changeNotes: string;
    gates: ReleaseRecord['gates'];
  }): Promise<{ release: ReleaseRecord }> {
    return apiRequest(
      '/api/operator/releases',
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorPromoteRelease(id: string): Promise<{ release: ReleaseRecord }> {
    return apiRequest(
      `/api/operator/releases/${encodeURIComponent(id)}/promote`,
      { method: 'POST', body: JSON.stringify({}) },
      'operator'
    );
  },

  operatorRollbackRelease(
    id: string,
    payload: { currentPasscode: string; reason: string }
  ): Promise<{ release: ReleaseRecord }> {
    return apiRequest(
      `/api/operator/releases/${encodeURIComponent(id)}/rollback`,
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorUpdateAlgorithm(
    id: string,
    payload: { enabled?: boolean; version?: string; notes?: string; params?: Record<string, string | number | boolean> }
  ): Promise<{ config: AlgorithmControlConfig }> {
    return apiRequest(
      `/api/operator/algorithms/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorUpdateGrowthModule(
    moduleId: string,
    payload: {
      enabled?: boolean;
      killSwitchTripped?: boolean;
      holdoutPct?: number;
      frequencyCapPerSession?: number;
      dailyCapPerCustomer?: number;
      config?: Record<string, string | number | boolean>;
    }
  ): Promise<{ growthModule: GrowthModuleConfig }> {
    return apiRequest(
      `/api/operator/growth-modules/${encodeURIComponent(moduleId)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorCreateExperiment(payload: {
    name: string;
    moduleId: string;
    hypothesis: string;
    status?: 'draft' | 'active';
    holdoutPct?: number;
    minSamplePerVariant?: number;
    frequencyCapPerSession?: number;
  }): Promise<{ experiment: ExperimentWithSummary; summary: ExperimentSummary | null }> {
    return apiRequest(
      '/api/operator/experiments',
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorUpdateExperiment(
    id: string,
    payload: { status: ExperimentWithSummary['status'] }
  ): Promise<{ experiment: ExperimentWithSummary; summary: ExperimentSummary | null }> {
    return apiRequest(
      `/api/operator/experiments/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorCreateTask(payload: {
    kind: OperatorTaskItem['kind'];
    title: string;
    description?: string;
    priority?: 'high' | 'medium' | 'low';
    dueDate?: string;
    hoursLogged?: number;
  }): Promise<{ task: OperatorTaskItem }> {
    return apiRequest(
      '/api/operator/tasks',
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorUpdateTask(
    id: string,
    payload: { status?: OperatorTaskItem['status']; hoursLogged?: number; description?: string }
  ): Promise<{ task: OperatorTaskItem }> {
    return apiRequest(
      `/api/operator/tasks/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorCreateIncident(payload: {
    title: string;
    severity?: IncidentRecord['severity'];
    status?: IncidentRecord['status'];
    summary?: string;
  }): Promise<{ incident: IncidentRecord }> {
    return apiRequest(
      '/api/operator/incidents',
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorUpdateIncident(
    id: string,
    payload: { status?: IncidentRecord['status']; resolutionNotes?: string }
  ): Promise<{ incident: IncidentRecord }> {
    return apiRequest(
      `/api/operator/incidents/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorUpdateServiceContract(
    payload: Partial<ServiceContractMeta>
  ): Promise<{ serviceContract: ServiceContractMeta }> {
    return apiRequest(
      '/api/operator/service-contract',
      { method: 'PUT', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorAckVisit(): Promise<{ ok: boolean; lastOperatorVisitAt: string }> {
    return apiRequest(
      '/api/operator/visit/ack',
      { method: 'POST', body: JSON.stringify({}) },
      'operator'
    );
  },

  operatorRecordServicePayment(payload: {
    amountMwk: number;
    method?: string;
    reference?: string;
    billingPeriod?: string;
    note?: string;
  }): Promise<{ serviceContract: ServiceContractMeta }> {
    return apiRequest(
      '/api/operator/service-contract/payment',
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorTransitionServiceContract(payload: {
    nextStatus: 'active' | 'notice_period' | 'grace_period' | 'suspended' | 'restored';
    reason: string;
    noticeMethod?: string;
    gracePeriodEndsAt?: string;
    currentPasscode?: string;
  }): Promise<{ serviceContract: ServiceContractMeta; maintenanceConfig: MaintenanceConfig }> {
    return apiRequest(
      '/api/operator/service-contract/transition',
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorPatchProduct(
    id: string,
    payload: {
      priceMwk?: number;
      availability?: AvailabilityStatus;
      stockQuantity?: number | null;
      published?: boolean;
      imageUrl?: string;
    }
  ): Promise<{ product: Product }> {
    return apiRequest(
      `/api/operator/products/${encodeURIComponent(id)}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      'operator'
    );
  },

  operatorAnalyzeCopilot(question: string): Promise<{ analysis: import('../types').RoomCopilotAnalysisResponse }> {
    return apiRequest(
      '/api/operator/copilot/analyze',
      { method: 'POST', body: JSON.stringify({ question }) },
      'operator'
    );
  },

  operatorExecuteCopilotAction(
    proposal: import('../types').RoomCopilotProposedAction
  ): Promise<{ ok: boolean; outcome: string }> {
    return apiRequest(
      '/api/operator/copilot/execute',
      { method: 'POST', body: JSON.stringify({ confirmed: true, proposal }) },
      'operator'
    );
  },

  operatorGetMonthlyReport(days = 30): Promise<{ report: MonthlyServiceReport }> {
    return apiRequest(`/api/operator/monthly-report?days=${days}`, {}, 'operator');
  },

  operatorExecuteEmergency(payload: {
    action:
      | 'enable_read_only'
      | 'disable_read_only'
      | 'enable_maintenance'
      | 'pause_growth_engine'
      | 'revoke_non_operator_sessions';
    currentPasscode: string;
    confirmationPhrase: string;
    reason: string;
  }): Promise<{
    ok: boolean;
    outcome: string;
    featureFlags: PlatformFeatureFlags;
    maintenanceConfig: MaintenanceConfig;
  }> {
    return apiRequest(
      '/api/operator/emergency/execute',
      { method: 'POST', body: JSON.stringify(payload) },
      'operator'
    );
  },
};
