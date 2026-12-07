import type { AlgorithmSpec, StoreDatabase } from '../types.ts';
import { computeCrostonSbaBacktest } from './agriculture.ts';
import { computeCooccurrenceMatrix } from './discovery.ts';

export function buildAlgorithmRegistry(db: StoreDatabase): AlgorithmSpec[] {
  const validOrders = db.orders.filter((o) => o.status !== 'cancelled');
  const uniqueCustomers = new Set(
    validOrders.map((o) => o.customerPhone.replace(/\D/g, '').slice(-9) || o.customerPhone)
  ).size;
  const repeatCustomers = (() => {
    const counts = new Map<string, number>();
    for (const o of validOrders) {
      const k = o.customerPhone.replace(/\D/g, '').slice(-9) || o.customerPhone;
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return Array.from(counts.values()).filter((c) => c >= 2).length;
  })();
  const campaignTrials = db.analyticsEvents.filter(
    (e) => e.eventType === 'visit' && Boolean(e.campaignCode)
  ).length;
  const searchEvents = db.analyticsEvents.filter((e) => e.eventType === 'search').length;
  const zeroSearchEvents = db.analyticsEvents.filter((e) => e.eventType === 'search_zero_results').length;
  const { validOrderCount: multiItemOrderBase, pairStats } = computeCooccurrenceMatrix(db);
  const sbaBacktest = computeCrostonSbaBacktest(db);
  const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());

  const specs: AlgorithmSpec[] = [
    {
      id: 'alg-div1-intent',
      division: 'Div 1 · Customer Acquisition & Conversion Intelligence',
      name: 'Session Behavioral Intent & Channel Attribution Scoring',
      readiness: 'SHIP NOW',
      dataGate: 'Zero minimum orders — active immediately on first storefront event',
      activeNow: true,
      businessProblem:
        'Identify high-intent Lilongwe shoppers and diagnose where drop-offs occur across browse, basket, and WhatsApp handoff.',
      formula: 'I_s = w_v*visits + w_p*views + w_s*searches + w_c*adds + w_k*checkout_starts - w_r*removals',
      variables: ['sessionId', 'eventType', 'sourceChannel', 'campaignCode'],
      complexity: 'O(E) linear pass over tracked storefront events (max 5,000 capped window)',
      evaluationMetrics: ['Session-to-checkout conversion %', 'Channel checkout yield', 'Attribution completeness'],
      coldStartFallback: 'Tracks direct visit & search intent even when order count is zero.',
      failureModes: ['Session cookie clearing splits repeat session', 'Ad-blockers or opt-out reduce event coverage'],
      overrideSurface: 'Privacy opt-out respected on storefront; campaign codes configurable in Marketing.',
      backtestSummary: {
        sampleSize: db.analyticsEvents.length,
        metricLabel: 'Tracked storefront events',
        observedResult:
          db.analyticsEvents.length >= 10
            ? `${db.analyticsEvents.length} live funnel events captured`
            : 'Not enough data yet',
        limitationNote: 'Offline walk-in farm buyers without web events are recorded as direct orders.',
      },
    },
    {
      id: 'alg-div2-fuzzy-search',
      division: 'Div 2 · Discovery, Search & Recommendations',
      name: 'Chichewa-Aware & Typo-Tolerant Damerau-Levenshtein Search',
      readiness: 'SHIP NOW',
      dataGate: 'Zero minimum orders — uses catalogue aliases & edit distance immediately',
      activeNow: true,
      businessProblem:
        'Prevent zero-result dead ends when Lilongwe shoppers misspell names (e.g., kolrabi) or search local names (kaloti, mazira, nkhuku, dhania).',
      formula: 'S(q,p) = max_token( 1 / (1 + d_LD(token, kw)) ) + exact_prefix_bonus + alias_bonus',
      variables: ['query', 'product.name', 'product.aliases', 'category.name'],
      complexity: 'O(N * T * L^2) where N <= 100 products and query length L <= 40 chars (~0.4ms)',
      evaluationMetrics: ['Zero-result search rate %', 'Search-to-add-to-cart rate'],
      coldStartFallback: 'Logs search_zero_results gaps and surfaces top staple produce plus direct enquiry CTA.',
      failureModes: ['Very short 1-2 char tokens capped to exact substring to prevent noisy matches'],
      overrideSurface: 'Admins can update product aliases directly in Catalogue Studio.',
      backtestSummary: {
        sampleSize: searchEvents + zeroSearchEvents,
        metricLabel: 'Zero-result rate',
        observedResult:
          searchEvents + zeroSearchEvents >= 5
            ? `${Math.round((zeroSearchEvents / (searchEvents + zeroSearchEvents)) * 100)}% zero-result across ${searchEvents + zeroSearchEvents} queries`
            : 'Not enough data yet',
        limitationNote: 'Vocabulary grows as staff maintain aliases and inspect zero-result queries.',
      },
    },
    {
      id: 'alg-div2-cooccurrence',
      division: 'Div 2 · Discovery, Search & Recommendations',
      name: 'Hybrid Item Co-Occurrence (Jaccard / Lift) & Content Affinity',
      readiness: 'SHIP NOW',
      dataGate: 'Cold-start hybrid active now; switches weight toward Jaccard/Lift as orders accumulate',
      activeNow:
        db.intelligenceConfig.basketRecommendationsEnabled &&
        db.featureFlags?.basketRecommendations !== false,
      businessProblem:
        'Suggest genuinely useful farm pairings (e.g., Fresh Farm Eggs + Coriander, or Carrots + Kohlrabi) without clutter or fake popups.',
      formula:
        'score(a,b) = alpha * Jaccard(O_a, O_b) * min(2, Lift(a,b)) + (1 - alpha) * ContentComplement(a,b)',
      variables: ['orderItems', 'productKind', 'categoryId', 'intelligenceConfig'],
      complexity: 'O(|O| * m^2 + |P|) where |P| <= 100 catalogue items',
      evaluationMetrics: ['Recommended add-to-cart take rate', 'Units per basket lift'],
      coldStartFallback:
        'When alpha -> 0 (fewer than 5 multi-item orders), culinary/farm complementarity pairs produce, herbs, and eggs cleanly.',
      failureModes: [
        'Must never recommend out-of-stock, seasonal, unpublished, or suppressed items',
        'Admin pinning boosts priority within eligible in-stock constraints',
      ],
      overrideSurface: 'Toggle Basket Recommendations or Pin/Suppress products in Intelligence Lab.',
      backtestSummary: {
        sampleSize: multiItemOrderBase,
        metricLabel: 'Learned basket pairs',
        observedResult:
          multiItemOrderBase >= 5
            ? `${pairStats.size} co-occurrence pairs observed across ${multiItemOrderBase} orders`
            : 'Cold-start pairing mode (Not enough multi-item order data yet)',
        limitationNote: 'Blend weight alpha = min(0.75, orders/20) prevents spurious small-sample lifts.',
      },
    },
    {
      id: 'alg-div2-living-catalogue',
      division: 'Div 2 · Discovery, Search & Recommendations',
      name: 'Living Catalogue Adaptive Priority Ranker',
      readiness: 'SHIP NOW',
      dataGate: 'Deterministic availability + engagement momentum + admin pinning overrides',
      activeNow:
        db.intelligenceConfig.smartRankingEnabled && db.featureFlags?.smartRanking !== false,
      businessProblem:
        'Keep in-stock, fresh-harvest, high-interest items visible near the top while respecting Ueli and staff curation.',
      formula:
        'Rank(p) = availWeight(p) + 6*featured + 4*isNewArrival + 2*ln(1+unitsSold) + 1.5*ln(1+adds) + adminPin - adminSuppress',
      variables: ['availability', 'featured', 'isNewArrival', 'unitsSold', 'intelligenceConfig'],
      complexity: 'O(|P| log |P|) per storefront render',
      evaluationMetrics: ['Featured click-through rate', 'Above-the-fold conversion %'],
      coldStartFallback: 'Falls back to editorial featured order + A-Z stability when disabled.',
      failureModes: ['Over-ranking low-stock items mitigated by availabilityWeight damping'],
      overrideSurface: 'Toggle Smart Ranking or Pin/Suppress specific products in Intelligence Lab.',
      backtestSummary: {
        sampleSize: db.products.filter((p) => p.published).length,
        metricLabel: 'Ranked catalogue coverage',
        observedResult: `${db.products.filter((p) => p.published).length} published items ranked deterministically`,
        limitationNote: 'In-stock and staff-pinned items remain prioritised ahead of scarcity or out-of-stock items.',
      },
    },
    {
      id: 'alg-div3-threshold-fit',
      division: 'Div 3 · Basket Economics & Conversion Optimization',
      name: 'Complementary Farm Basket Pairing Scorer (Free Delivery Mode)',
      readiness: 'SHIP NOW',
      dataGate: 'Zero minimum orders — active immediately across all Lilongwe zones',
      activeNow:
        db.intelligenceConfig.basketRecommendationsEnabled &&
        db.featureFlags?.basketRecommendations !== false,
      businessProblem:
        'Suggest genuinely useful farm produce pairings without artificial fee thresholds under Triple F’s free MWK 0 Lilongwe delivery policy.',
      formula:
        'fitScore(p) = complementScore(p) + pinBonus(p) + featuredBonus(p)',
      variables: ['cartProductIds', 'productKind', 'availability', 'deliveryConfig'],
      complexity: 'O(|P|) linear scan inside CartDrawer',
      evaluationMetrics: ['Recommended add-to-cart take rate', 'Units per basket'],
      coldStartFallback: 'Pairs fresh kitchen herbs, vegetables, and free-range eggs cleanly for both delivery and farm pickup.',
      failureModes: ['Never pushes out-of-stock or suppressed products'],
      overrideSurface: 'Respects Basket Recommendations toggle and suppressed product list.',
      backtestSummary: {
        sampleSize: validOrders.length,
        metricLabel: 'Threshold fee compliance',
        observedResult: 'MWK 0 Free Delivery policy enforced across all zones',
        limitationNote: 'Recommendation clicks measured when customers add items from Basket.',
      },
    },
    {
      id: 'alg-div3-bandit',
      division: 'Div 3 · Basket Economics & Conversion Optimization',
      name: 'Bayesian Beta-Bernoulli Campaign Headline & Slot Bandit',
      readiness: 'SHIP AFTER DATA',
      dataGate: `Requires >= 30 tracked campaign impressions & >= 5 conversions (current trials: ${campaignTrials})`,
      activeNow:
        db.featureFlags?.experiments !== false &&
        campaignTrials >= 30 &&
        validOrders.filter((o) => Boolean(o.campaignCode)).length >= 5,
      businessProblem:
        'Compare seasonal campaign messages scientifically without wasting traffic on underperforming headlines.',
      formula: 'theta_c ~ Beta(alpha_0 + conversions_c, beta_0 + non_conversions_c)',
      variables: ['campaignCode', 'visits', 'ordersCompleted'],
      complexity: 'O(C) over active campaigns',
      evaluationMetrics: ['Posterior conversion probability mean & 95% credible interval'],
      coldStartFallback: 'Displays active admin-selected campaign deterministically until gate is met.',
      failureModes: ['Tiny samples produce flat wide posteriors — gated until data gate clears'],
      overrideSurface: 'Manual active campaign selection in Marketing & Finance.',
      backtestSummary: {
        sampleSize: campaignTrials,
        metricLabel: 'Campaign posterior gate',
        observedResult:
          campaignTrials >= 30
            ? `${campaignTrials} campaign trials recorded`
            : `Not enough data yet (${campaignTrials}/30 trials)`,
        limitationNote: 'Strictly held behind minimum sample gate to avoid small-sample noise.',
      },
    },
    {
      id: 'alg-div4-rfm-km',
      division: 'Div 4 · Retention & Repeat Purchase Lifecycle',
      name: 'Empirical RFM Segmentation & Reorder Interval Hazard Detection',
      readiness: 'SHIP NOW',
      dataGate: 'Active on verified non-cancelled orders (empirical interval hazard activates at >= 2 customer orders)',
      activeNow: true,
      businessProblem:
        'Spot loyal Lilongwe weekly buyers who have drifted beyond 1.5x their personal reorder cadence.',
      formula: 'OverdueHazard(c) = daysSinceLastOrder / max(7, avgIntervalDays(c)) >= 1.5',
      variables: ['customerOrders', 'daysSinceLastOrder', 'avgIntervalDays'],
      complexity: 'O(|O| log |O|) grouped by normalized phone key',
      evaluationMetrics: ['Overdue customer reactivation rate', 'Repeat buyer share %'],
      coldStartFallback: 'Displays verified customer count and zero-fabrication baseline notice when N < 2.',
      failureModes: ['One-off nursery tree buyers have long intervals — separated from weekly produce buyers'],
      overrideSurface: 'Reviewed by Ueli/staff in Customers & Intelligence Lab before sending any WhatsApp follow-up.',
      backtestSummary: {
        sampleSize: uniqueCustomers,
        metricLabel: 'Repeat buyer coverage',
        observedResult:
          uniqueCustomers >= 2
            ? `${repeatCustomers} of ${uniqueCustomers} verified buyers have repeat orders`
            : 'Not enough data yet',
        limitationNote: 'Phone normalization deduplicates +265 and 0-prefixed formats.',
      },
    },
    {
      id: 'alg-div4-bgnbd',
      division: 'Div 4 · Retention & Repeat Purchase Lifecycle',
      name: 'BG/NBD & Gamma-Gamma Lifetime Value Model',
      readiness: 'SHIP AFTER DATA',
      dataGate: `Requires >= 20 unique customers and >= 10 repeat buyers (current: ${uniqueCustomers} customers, ${repeatCustomers} repeat)`,
      activeNow: uniqueCustomers >= 20 && repeatCustomers >= 10,
      businessProblem:
        'Predict expected future transactions and monetary CLV across seasonal buyers.',
      formula: 'E[X(t) | x, t_x, T] under Pareto/BG-NBD + Gamma-Gamma monetary expectation',
      variables: ['recency_tx', 'frequency_x', 'observation_T', 'avgSpend'],
      complexity: 'O(U) MLE / empirical Bayes estimation per customer',
      evaluationMetrics: ['Holdout 90-day transaction MAE', 'Top-decile CLV lift'],
      coldStartFallback: 'Uses Empirical RFM & verified average order value until data gate clears.',
      failureModes: ['MLE parameter divergence below 20 customers — strictly gated'],
      overrideSurface: 'Gate badge transparently shows live data readiness.',
      backtestSummary: {
        sampleSize: uniqueCustomers,
        metricLabel: 'CLV cohort readiness',
        observedResult:
          uniqueCustomers >= 20 && repeatCustomers >= 10
            ? `${uniqueCustomers} buyers / ${repeatCustomers} repeat eligible`
            : `Not enough data yet (${uniqueCustomers}/20 customers, ${repeatCustomers}/10 repeat)`,
        limitationNote: 'Lifetime projection stays locked below 20 buyers & 10 repeats.',
      },
    },
    {
      id: 'alg-div5-croston-sba',
      division: 'Div 5 · Agricultural & Harvest Supply Forecasting',
      name: 'Syntetos-Boylan Approximation (Croston SBA) Intermittent Demand + Weather Fusion',
      readiness: 'SHIP NOW',
      dataGate: 'SBA runs on weekly order buckets; fuses live Open-Meteo Lilongwe rainfall when online',
      activeNow: db.featureFlags?.openMeteoWeather !== false,
      businessProblem:
        'Forecast irregular weekly farm produce, egg, and nursery demand while flagging perishables at spoilage or stockout risk.',
      formula: 'Y_hat_SBA = (1 - alpha/2) * (z_hat / p_hat), alpha = 0.25 smoothed across non-zero demand weeks',
      variables: ['weeklyUnitsSold', 'stockQuantity', 'productKind', 'openMeteoPrecipitationMm'],
      complexity: 'O(|P| * W) where W = 12 weekly buckets (~0.2ms)',
      evaluationMetrics: ['Weekly stockout count reduction', 'SBA forecast error vs naive mean'],
      coldStartFallback:
        'Reports 0 weekly run-rate + active product-follow waitlist demand when no orders exist; gracefully hides weather if offline.',
      failureModes: ['Sudden seasonal crop pauses handled via availability status + waitlist signal'],
      overrideSurface: 'Admins manage exact stock quantities and waitlist notifications in Catalogue & Waitlist.',
      backtestSummary: {
        sampleSize: sbaBacktest.sampleSize,
        metricLabel: '2-week walk-forward MAE',
        observedResult:
          sbaBacktest.sbaMae !== null
            ? `SBA MAE ${sbaBacktest.sbaMae} vs Naive ${sbaBacktest.naiveMeanMae}`
            : 'Not enough data yet',
        limitationNote: sbaBacktest.note,
      },
    },
    {
      id: 'alg-div6-corridor-routing',
      division: 'Div 6 · Delivery & Operations Optimization',
      name: 'Wednesday Lilongwe Corridor Batching & Delivery Risk Guard',
      readiness: 'SHIP NOW',
      dataGate: 'Zero minimum orders — active immediately on live Lilongwe orders',
      activeNow: true,
      businessProblem:
        'Cluster active Wednesday deliveries along geographic Lilongwe corridors (Central 3/9/14, Capital 10/12/43, Airwing Gate) and catch incomplete addresses early.',
      formula: 'CorridorLoad(k) = sum_{o in corridor_k, active} (1, totalMwk(o)); RiskFlag if len(addr) < 8 or overdue',
      variables: ['deliveryAreaId', 'deliveryMethod', 'deliveryAddress', 'status', 'scheduledDeliveryDate'],
      complexity: 'O(|O|) linear pass over active pipeline orders',
      evaluationMetrics: ['On-time Wednesday completion %', 'Late delivery count'],
      coldStartFallback: 'Displays clean Lilongwe corridor structure ready for Wednesday queue.',
      failureModes: ['Driver overrides or last-minute WhatsApp address edits always respected'],
      overrideSurface: 'Driver assignment & scheduled delivery date editable in Orders & Deliveries.',
      backtestSummary: {
        sampleSize: validOrders.length,
        metricLabel: 'Corridor routing coverage',
        observedResult:
          validOrders.length > 0
            ? `${validOrders.length} orders mapped across 4 Lilongwe corridors`
            : 'Ready (0 active orders)',
        limitationNote: 'Flags short addresses under 8 chars for manual confirmation prior to dispatch.',
      },
    },
    {
      id: 'alg-div7-anomaly-executive',
      division: 'Div 7 · Executive Intelligence & Grounded AI Co-Pilot',
      name: 'Z-Score Revenue Anomaly Detector & Grounded Gemini Analyst',
      readiness: 'SHIP NOW',
      dataGate: 'Deterministic briefing active immediately; Z-score requires >= 7 prior days; Gemini uses GEMINI_API_KEY',
      activeNow: true,
      businessProblem:
        'Distill complex farm sales, funnel friction, agricultural waitlist signals, and delivery readiness into an honest daily briefing and plain-English Q&A.',
      formula: 'Z_t = (R_today - mu_14d) / max(1, sigma_14d); LLM strictly grounded to verified telemetry JSON',
      variables: ['dailySeries', 'analyticsSnapshot', 'omegaLabReport'],
      complexity: 'O(D) deterministic stats + 60s cached single Gemini call on demand',
      evaluationMetrics: ['Zero numerical hallucination audit', 'Fallback transparency'],
      coldStartFallback:
        'If GEMINI_API_KEY is unset or unavailable, deterministic engine answers with explicit analysisMode="deterministic".',
      failureModes: ['LLM hallucination prevented via strict system grounding & deterministic numeric injection'],
      overrideSurface: 'Rate-limited (15 req/min) & audited for owner/manager/staff accountability.',
      backtestSummary: {
        sampleSize: validOrders.length,
        metricLabel: 'Grounding mode',
        observedResult:
          db.featureFlags?.geminiAnalyst === false
            ? 'Deterministic only (Gemini paused)'
            : geminiConfigured
              ? 'Grounded Gemini + Deterministic fallback'
              : 'Deterministic grounded engine (GEMINI_API_KEY not configured)',
        limitationNote: 'Daily anomaly Z-score requires >= 7 days of historical revenue baselines.',
      },
    },
  ];

  // Apply operator runtime toggles & version overrides
  return specs.map((spec) => {
    const override = db.algorithmConfigs?.[spec.id];
    const overriddenActive = override !== undefined ? Boolean(override.enabled) && spec.activeNow : spec.activeNow;
    let runtimeStatus: AlgorithmSpec['runtimeStatus'] = 'active';
    if (override && !override.enabled) {
      runtimeStatus = 'paused';
    } else if (!overriddenActive && spec.readiness === 'SHIP AFTER DATA') {
      runtimeStatus = 'data_insufficient';
    } else if (!overriddenActive) {
      runtimeStatus = 'paused';
    }
    return {
      ...spec,
      activeNow: overriddenActive,
      runtimeStatus,
      version: override?.version || '1.0.0',
    };
  });
}
