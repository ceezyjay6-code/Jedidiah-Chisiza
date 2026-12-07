import type {
  AlertNotificationConfig,
  BackupPolicy,
  GrowthModuleConfig,
  LoyaltyProgramRules,
  MaintenanceConfig,
  PlatformFeatureFlags,
  ReleaseRecord,
  SchedulerJobState,
  ServiceContractMeta,
} from './types.ts';

export function createDefaultFeatureFlags(timestamp: string): PlatformFeatureFlags {
  return {
    smartRanking: true,
    basketRecommendations: true,
    growthEngine: true,
    experiments: true,
    farmBoxBuilder: true,
    productFollows: true,
    openMeteoWeather: true,
    geminiAnalyst: true,
    inboxIngest: true,
    outreach: true,
    readOnlyMode: false,
    updatedAt: timestamp,
    updatedBy: 'System Initialization',
    version: 1,
  };
}

export function createDefaultMaintenanceConfig(timestamp: string): MaintenanceConfig {
  return {
    enabled: false,
    mode: 'scheduled',
    message:
      'Triple F Permaculture Farm Shop is undergoing brief scheduled maintenance. Fresh harvest orders can still be arranged via WhatsApp or via our main farm website.',
    expectedReturnAt: '',
    autoClearAt: '',
    updatedAt: timestamp,
    updatedBy: 'System Initialization',
  };
}

export function createDefaultBackupPolicy(): BackupPolicy {
  return {
    retentionCount: 15,
    maxBackupAgeHours: 24,
    storageSoftLimitMb: 50,
  };
}

export function createDefaultAlertNotificationConfig(timestamp: string): AlertNotificationConfig {
  return {
    recipients: [],
    cooldownMinutes: 30,
    emailEnabled: false,
    whatsappEnabled: false,
    updatedAt: timestamp,
  };
}

export function createDefaultLoyaltyRules(): LoyaltyProgramRules {
  return {
    enabled: true,
    pointsPer1000Mwk: 1,
    pointValueMwk: 50,
    expiryDays: 180,
    minRedeemPoints: 20,
  };
}

export function createDefaultServiceContract(timestamp: string): ServiceContractMeta {
  const monthLabel = timestamp.slice(0, 7);
  return {
    clientName: 'Triple F Permaculture Ltd.',
    operatorName: 'Contracted Platform Operator',
    servicePeriodStart: timestamp.slice(0, 10),
    servicePeriodEnd: '',
    monthlyRetainerLabel: 'Configurable per written agreement',
    responseSlaLabel: 'Configurable per written agreement',
    includedWorkAllowanceLabel: 'Configurable per written agreement',
    paymentTermsLabel: 'Configurable per written agreement',
    nextRenewalReminderDate: '',
    agreementStatus: 'draft_unconfigured',
    billingPeriodLabel: monthLabel,
    monthlyAmountMwk: 0,
    nextDueDate: '',
    paymentReceivedMwk: 0,
    outstandingBalanceMwk: 0,
    serviceStatus: 'draft_unconfigured',
    noticeSentAt: '',
    noticeMethod: '',
    gracePeriodEndsAt: '',
    statusReason: 'Initial draft agreement',
    paymentHistory: [],
    statusHistory: [],
    updatedAt: timestamp,
  };
}

export function createDefaultSchedulerJobs(): SchedulerJobState[] {
  return [
    {
      jobId: 'backup_snapshot',
      name: 'Automated Timestamped Backup',
      scheduleLabel: 'Every 12 hours',
      intervalMinutes: 720,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting first run',
      lastError: null,
      runsCount: 0,
    },
    {
      jobId: 'backup_verify',
      name: 'Staging Backup Restore Verification',
      scheduleLabel: 'Every 24 hours',
      intervalMinutes: 1440,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting first verification',
      lastError: null,
      runsCount: 0,
    },
    {
      jobId: 'daily_briefing',
      name: 'Daily Farm Operations & Sales Briefing',
      scheduleLabel: 'Every 24 hours',
      intervalMinutes: 1440,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting first briefing computation',
      lastError: null,
      runsCount: 0,
    },
    {
      jobId: 'post_delivery_reviews',
      name: 'Post-Delivery Review Queue (3-Day Delay, Complaint Guard)',
      scheduleLabel: 'Every 6 hours',
      intervalMinutes: 360,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting delivered orders',
      lastError: null,
      runsCount: 0,
    },
    {
      jobId: 'reorder_scan',
      name: 'Reorder Opportunity & Pre-Lapse Scan',
      scheduleLabel: 'Every 12 hours',
      intervalMinutes: 720,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting customer purchase intervals',
      lastError: null,
      runsCount: 0,
    },
    {
      jobId: 'stock_demand_check',
      name: 'Stock Scarcity & Demand Monitoring',
      scheduleLabel: 'Every 6 hours',
      intervalMinutes: 360,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting stock scan',
      lastError: null,
      runsCount: 0,
    },
    {
      jobId: 'campaign_eval',
      name: 'Campaign, Expiry & Experiment Guardrail Check',
      scheduleLabel: 'Every 6 hours',
      intervalMinutes: 360,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting guardrail evaluation',
      lastError: null,
      runsCount: 0,
    },
    {
      jobId: 'loyalty_expiry',
      name: 'Loyalty Points Expiry Maintenance',
      scheduleLabel: 'Every 24 hours',
      intervalMinutes: 1440,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting loyalty scan',
      lastError: null,
      runsCount: 0,
    },
    {
      jobId: 'nightly_health',
      name: 'Nightly Store Integrity, Storage & Retention Check',
      scheduleLabel: 'Every 24 hours',
      intervalMinutes: 1440,
      enabled: true,
      lastRunAt: null,
      lastSuccessAt: null,
      lastStatus: 'idle',
      consecutiveFailures: 0,
      maxRetries: 3,
      lastSummary: 'Awaiting integrity check',
      lastError: null,
      runsCount: 0,
    },
  ];
}

export function createDefaultReleaseHistory(timestamp: string): ReleaseRecord[] {
  return [
    {
      id: 'rel-baseline-2026-12',
      version: '2.5.0-operator',
      title: 'Triple F Super-Pro Operator Edition Upgrade',
      changeNotes:
        'Mobile-first UX labels, THE ROOM operator headquarters, verified backup & restore pipeline, shared experiment & growth engine, algorithm backtesting, and branded 1200x630 Open Graph previews.',
      environment: 'production',
      gates: {
        testsPassed: true,
        typecheckPassed: true,
        buildPassed: true,
        backupVerified: true,
      },
      preparedBy: 'Platform Operator',
      approvedBy: 'Triple F Owner / Operator',
      deployedAt: timestamp,
      rolledBackAt: null,
      createdAt: timestamp,
    },
  ];
}

export function createDefaultGrowthModules(timestamp: string): GrowthModuleConfig[] {
  const m = (
    moduleId: string,
    family: GrowthModuleConfig['family'],
    name: string,
    description: string,
    enabled: boolean,
    dataGateNote: string,
    config: Record<string, string | number | boolean> = {}
  ): GrowthModuleConfig => ({
    moduleId,
    family,
    name,
    description,
    enabled,
    killSwitchTripped: false,
    holdoutPct: 10,
    frequencyCapPerSession: 2,
    dailyCapPerCustomer: 1,
    dataGateNote,
    config,
    updatedAt: timestamp,
    updatedBy: 'System Initialization',
  });

  return [
    m('ACQ-01', 'ACQ', 'Local Popularity Indicator', 'Shows corridor popularity only from >= 5 real recent zone orders; labels national fallback explicitly.', true, 'Minimum 5 zone orders required before local badge renders', { minZoneOrders: 5, lookbackDays: 30 }),
    m('ACQ-02', 'ACQ', 'Agronomic Urgency Messaging', 'Displays seasonal crop stage and Lilongwe planting-window relevance backed by calendar and weather.', true, 'Grounded strictly to Malawi rainy/cool/dry seasons and Open-Meteo', { showPlantingContext: true }),
    m('ACQ-03', 'ACQ', 'Asymmetric Referral Rewards', 'Unique referral codes with abuse validation and configurable referrer/referee MWK rewards.', true, 'Validated server-side; self-referral blocked', { referrerRewardMwk: 2000, refereeRewardMwk: 1500, maxUsesPerCode: 20 }),
    m('ACQ-04', 'ACQ', 'Post-Delivery Review Request', 'Queues review requests 3 days after confirmed delivery; suppressed on complaints or opt-out.', true, 'Requires confirmed deliveredAt + zero unresolved complaints', { delayDays: 3 }),
    m('ACQ-05', 'ACQ', 'Contact-Graph Invitations', 'Voluntary post-order shareable referral link & WhatsApp invite (no address book uploads).', true, 'Explicit customer tap only; zero contact harvesting', { sharePromptAfterFirstOrder: true }),

    m('CAT-01', 'CAT', 'Anchored Tier Architecture', 'Presents real configured bundle tiers alongside single-unit farm products.', true, 'Uses only published products and real MWK prices', { bundleDiscountPct: 0 }),
    m('CAT-02', 'CAT', 'Default Quantity Prefill', 'Suggests editable median historical quantity only when customer/product history supports it.', true, 'Requires >= 3 prior non-cancelled orders for item', { minOrdersHistory: 3 }),
    m('CAT-03', 'CAT', 'Bundle-First Presentation', 'Surfaces eligible Food Box & starter selections without hiding individual items.', false, 'Optional presentation layout controlled by admin/experiment', { prioritizeBundles: false }),
    m('CAT-04', 'CAT', 'Transparent Segment Commercial Rules', 'Documents visible zone or wholesale notes publicly; forbids covert device/wealth pricing.', true, 'Public transparent rules only', { forbidHiddenPricing: true }),
    m('CAT-05', 'CAT', 'Commercial Relevance Blending', 'Ranks catalogue by truthful availability, freshness, demand, and admin curation.', true, 'Availability always overrides margin priority', { availabilityWeight: 1.0 }),

    m('CHK-01', 'CHK', 'Delivery Threshold Progress', 'Disabled while Triple F offers unconditional Free Lilongwe Delivery (MWK 0).', false, 'Locked off unless business explicitly configures a threshold > 0', { freeDeliveryLocked: true }),
    m('CHK-02', 'CHK', 'Post-Add Recommendation', 'Suggests complementary pairings after basket additions without pre-selecting or auto-adding.', true, 'Requires >= 1 basket item; never pre-checked', { maxItems: 2 }),
    m('CHK-03', 'CHK', 'Loyalty Gift Ladder', 'Shows transparent loyalty tiers based on verified delivered orders.', true, 'Zero hidden conditions; configurable milestones', { milestoneOrders: 5, milestoneLabel: 'Complimentary Herb Bundle' }),

    m('URG-01', 'URG', 'Time-Boxed Promotion', 'Runs active campaigns strictly between server startDate and endDate timestamps.', true, 'Server clock enforced; auto-expires cleanly', { enforceServerClock: true }),
    m('URG-02', 'URG', 'Real Stock Scarcity', 'Displays Limited Stock badge strictly when verified stockQuantity > 0 and <= threshold.', true, 'Never fabricates scarcity on null/unlimited stock', { lowStockThreshold: 5 }),
    m('URG-03', 'URG', 'Substitution Path', 'Offers relevant in-stock alternatives or request-to-source path when an item is unavailable.', true, 'Customer explicitly confirms substitution or enquiry', { maxAlternatives: 3 }),

    m('RET-01', 'RET', 'Pre-Lapse Retention Offer', 'Identifies customers past 1.5x reorder cadence with explicit holdout group tracking.', true, 'Requires >= 2 completed orders per customer', { hazardMultiplier: 1.5 }),
    m('RET-02', 'RET', 'Loyalty Points and Expiry', 'Transparent MWK-based point balances with explicit 180-day expiry tracking.', true, 'Points accrue on delivered/paid orders only', { pointsPer1000Mwk: 1, expiryDays: 180 }),
    m('RET-03', 'RET', 'Decline Copy Optimisation', 'Respectful basket/enquiry decline wording with experiment attribution (never shames).', true, 'Respectful plain language only', { allowShamingCopy: false }),
    m('RET-04', 'RET', 'Seasonal Re-Engagement', 'Opt-in seasonal reminders matching past categories and waitlist alerts.', true, 'Requires verified marketingOptIn = true', { requireMarketingConsent: true }),
    m('RET-05', 'RET', 'Cash-Flow-Aligned Campaigns', 'Schedules farm harvest highlights around Lilongwe planting & harvest seasons.', true, 'Never infers personal financial status', { scheduleMode: 'harvest_calendar' }),
    m('RET-06', 'RET', 'Auto-Replenishment', 'Explicit opt-in recurring basket cadence preference with one-tap pause/cancel.', true, 'Never checked or enabled by default', { defaultOptIn: false }),
    m('RET-07', 'RET', 'Retention Before Cancellation', 'Offers pause, skip, or frequency reduction alongside unobstructed immediate cancellation.', true, 'Cancellation always completes on single confirmation', { singleClickCancelAllowed: true }),

    m('GEO-01', 'GEO', 'Consent-Aware Proximity', 'Uses coarse Lilongwe delivery areas without requesting invasive GPS tracking.', true, 'Area selector only; zero covert location capture', { mode: 'coarse_zone' }),
    m('GEO-02', 'GEO', 'Delivery-Zone Rules', 'Preserves MWK 0 Lilongwe delivery upfront and shows all terms before checkout.', true, 'Upfront MWK 0 guarantee displayed before details step', { upfrontDisplay: true }),
  ];
}
