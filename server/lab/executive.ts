import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  AnalyticsEventType,
  IntelligenceInsight,
  OmegaLabReport,
  StoreDatabase,
} from '../types.ts';

const GEMINI_MODEL = 'gemini-4-hydrogen';
const QA_CACHE_TTL_MS = 60_000;
const qaCache = new Map<string, { expiresAt: number; answer: IntelligenceInsight }>();

export function buildAcquisitionReport(db: StoreDatabase) {
  const sessionEvents = new Map<string, { score: number; channel: string; converted: boolean }>();

  const weights: Partial<Record<AnalyticsEventType, number>> = {
    visit: 1,
    catalogue_filter: 1,
    search: 2,
    product_view: 2,
    product_follow: 4,
    add_to_cart: 5,
    checkout_start: 8,
    whatsapp_checkout: 10,
    order_completed: 12,
    reorder: 10,
    remove_from_cart: -2,
  };

  for (const ev of db.analyticsEvents) {
    const cur = sessionEvents.get(ev.sessionId) || {
      score: 0,
      channel: ev.sourceChannel || (ev.campaignCode ? `campaign:${ev.campaignCode}` : 'direct'),
      converted: false,
    };
    cur.score += weights[ev.eventType] || 0;
    if (ev.sourceChannel) cur.channel = ev.sourceChannel;
    if (ev.eventType === 'order_completed' || ev.eventType === 'whatsapp_checkout') {
      cur.converted = true;
    }
    sessionEvents.set(ev.sessionId, cur);
  }

  let high = 0;
  let medium = 0;
  let browsing = 0;
  const channelMap = new Map<string, { sessions: number; checkouts: number }>();

  for (const s of sessionEvents.values()) {
    if (s.score >= 8 || s.converted) high += 1;
    else if (s.score >= 3) medium += 1;
    else browsing += 1;

    const ch = channelMap.get(s.channel) || { sessions: 0, checkouts: 0 };
    ch.sessions += 1;
    if (s.converted) ch.checkouts += 1;
    channelMap.set(s.channel, ch);
  }

  const validOrders = db.orders.filter((o) => o.status !== 'cancelled');
  const zoneCounts = new Map<string, number>();
  for (const o of validOrders) {
    zoneCounts.set(o.deliveryAreaName, (zoneCounts.get(o.deliveryAreaName) || 0) + 1);
  }
  const sortedZones = Array.from(zoneCounts.entries()).sort((a, b) => b[1] - a[1]);

  return {
    highIntentSessions: high,
    channelBreakdown: Array.from(channelMap.entries())
      .map(([channel, stats]) => ({ channel, ...stats }))
      .sort((a, b) => b.sessions - a.sessions)
      .slice(0, 6),
    topZoneOpportunity:
      sortedZones.length > 0
        ? `${sortedZones[0][0]} leads with ${sortedZones[0][1]} active/completed order(s).`
        : 'Insufficient order volume to rank Lilongwe delivery zones yet.',
    intentDistribution: [
      { tier: 'High' as const, sessions: high },
      { tier: 'Medium' as const, sessions: medium },
      { tier: 'Browsing' as const, sessions: browsing },
    ],
  };
}

export function buildDailyExecutiveBriefing(params: {
  dailySeries: { key: string; revenueMwk: number; orderCount: number }[];
  pendingCount: number;
  confirmedRevenueMwk: number;
  whatsappHandoffsCount: number;
  enquiriesPendingCount: number;
  totalActiveWaitlist: number;
  zeroResultCount: number;
  overdueCustomersCount: number;
  weatherAdvisory: string | null;
}): OmegaLabReport['dailyBriefing'] {
  const nonZeroPrior = params.dailySeries.slice(0, -1);
  const todayPoint = params.dailySeries[params.dailySeries.length - 1];

  let anomalyStatus: OmegaLabReport['dailyBriefing']['anomalyStatus'] = 'Insufficient Baseline';
  let anomalyZScore: number | null = null;
  let anomalyDetail = 'Requires at least 7 days of baseline order telemetry for Z-score anomaly detection.';

  const activePriorDays = nonZeroPrior.filter((d) => d.revenueMwk > 0);
  if (nonZeroPrior.length >= 7 && activePriorDays.length >= 3 && todayPoint) {
    const mean =
      nonZeroPrior.reduce((s, d) => s + d.revenueMwk, 0) / nonZeroPrior.length;
    const variance =
      nonZeroPrior.reduce((s, d) => s + (d.revenueMwk - mean) ** 2, 0) / nonZeroPrior.length;
    const std = Math.sqrt(variance);
    if (std > 0) {
      anomalyZScore = Math.round(((todayPoint.revenueMwk - mean) / std) * 100) / 100;
      if (anomalyZScore >= 2.0) {
        anomalyStatus = 'Spike';
        anomalyDetail = `Today's revenue (MWK ${todayPoint.revenueMwk.toLocaleString()}) is +${anomalyZScore}σ above recent daily average (MWK ${Math.round(mean).toLocaleString()}).`;
      } else if (anomalyZScore <= -1.5) {
        anomalyStatus = 'Drop';
        anomalyDetail = `Today's revenue is ${anomalyZScore}σ vs recent daily average (MWK ${Math.round(mean).toLocaleString()}).`;
      } else {
        anomalyStatus = 'Normal';
        anomalyDetail = `Daily order flow is within normal range (${anomalyZScore}σ vs MWK ${Math.round(mean).toLocaleString()} baseline).`;
      }
    }
  }

  const highlights: string[] = [
    `Confirmed revenue: MWK ${params.confirmedRevenueMwk.toLocaleString()} · WhatsApp handoffs recorded: ${params.whatsappHandoffsCount}`,
  ];
  if (params.weatherAdvisory) {
    highlights.push(`Lilongwe 5-day farm outlook: ${params.weatherAdvisory}`);
  }

  const risks: string[] = [];
  if (params.pendingCount > 0) {
    risks.push(`${params.pendingCount} pending order(s) need WhatsApp/staff confirmation.`);
  }
  if (params.enquiriesPendingCount > 0) {
    risks.push(`${params.enquiriesPendingCount} customer or grower enquiry(s) awaiting reply.`);
  }

  const opportunities: string[] = [];
  if (params.totalActiveWaitlist > 0) {
    opportunities.push(`${params.totalActiveWaitlist} seasonal availability waitlist follow(s) waiting for harvest.`);
  }
  if (params.zeroResultCount > 0) {
    opportunities.push(`${params.zeroResultCount} distinct search term(s) returned 0 matches — review aliases or crops.`);
  }
  if (params.overdueCustomersCount > 0) {
    opportunities.push(`${params.overdueCustomersCount} returning buyer(s) overdue relative to personal reorder interval.`);
  }

  return {
    headline:
      params.pendingCount > 0
        ? `${params.pendingCount} order(s) awaiting confirmation · ${params.enquiriesPendingCount} pending enquiry(s)`
        : 'Storefront telemetry and farm pipeline active — zero unacknowledged bottlenecks',
    highlights,
    risks,
    opportunities,
    anomalyStatus,
    anomalyZScore,
    anomalyDetail,
  };
}

export async function askGroundedAnalyst(params: {
  question: string;
  analyticsSummary: unknown;
  fallbackAnswer: () => IntelligenceInsight;
}): Promise<IntelligenceInsight> {
  const cleanQuestion = params.question.trim();
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (!apiKey) {
    return {
      ...params.fallbackAnswer(),
      analysisMode: 'deterministic',
      fallbackReason: 'GEMINI_API_KEY not configured on server; served by deterministic Intelligence Engine.',
    };
  }

  const cacheKey = `${cleanQuestion.toLowerCase()}::${JSON.stringify(params.analyticsSummary).length}`;
  const cached = qaCache.get(cacheKey);
  if (cached && Date.now() < cached.expiresAt) {
    return cached.answer;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text:
                `Question from Triple F management: "${cleanQuestion}"\n\n` +
                `Verified Live Telemetry JSON (do NOT invent or extrapolate any figures beyond this JSON):\n` +
                JSON.stringify(params.analyticsSummary),
            },
          ],
        },
      ],
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are the Executive Operations & Agricultural Intelligence Analyst for Triple F Permaculture Ltd (Airwing Old Airport, Lilongwe, Malawi). ' +
          'Answer strictly using ONLY numbers present in the Verified Live Telemetry JSON provided. ' +
          'Never fabricate revenue, customer names, weather, or stock numbers. ' +
          'Always separate WhatsApp order handoffs from confirmed/delivered orders, and separate gross revenue from verified profit (which requires complete unitCostMwk). ' +
          'When sample sizes are small or zero, set confidence to "Insufficient Data" and state what data is missing.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            topic: { type: Type.STRING },
            observation: { type: Type.STRING },
            evidence: { type: Type.STRING },
            implication: { type: Type.STRING },
            recommendedAction: { type: Type.STRING },
            confidence: {
              type: Type.STRING,
              enum: ['High', 'Medium', 'Insufficient Data'],
            },
          },
          required: [
            'topic',
            'observation',
            'evidence',
            'implication',
            'recommendedAction',
            'confidence',
          ],
        },
      },
    });

    const rawText = response.text?.trim() || '';
    const parsed = JSON.parse(rawText) as {
      topic?: string;
      observation?: string;
      evidence?: string;
      implication?: string;
      recommendedAction?: string;
      confidence?: IntelligenceInsight['confidence'];
    };

    const result: IntelligenceInsight = {
      id: `qa-gemini-${Date.now()}`,
      topic: parsed.topic || 'Executive Analysis',
      observation: parsed.observation || 'Unable to parse observation.',
      evidence: parsed.evidence || 'Derived from live Triple F telemetry.',
      implication: parsed.implication || '',
      recommendedAction: parsed.recommendedAction || '',
      confidence: parsed.confidence || 'Medium',
      reportingPeriod: 'Live Telemetry Grounded Snapshot',
      analysisMode: 'gemini',
    };

    qaCache.set(cacheKey, { expiresAt: Date.now() + QA_CACHE_TTL_MS, answer: result });
    return result;
  } catch (err) {
    return {
      ...params.fallbackAnswer(),
      analysisMode: 'deterministic',
      fallbackReason:
        err instanceof Error
          ? `Gemini analyst temporarily unavailable (${err.message}); served deterministic result.`
          : 'Gemini analyst temporarily unavailable; served deterministic result.',
    };
  }
}
