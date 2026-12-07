import type { CustomerIntelligenceRow } from '../intelligence.ts';
import type { StoreDatabase } from '../types.ts';

export function buildRetentionReport(
  db: StoreDatabase,
  customers: CustomerIntelligenceRow[]
) {
  const validCustomers = customers;
  const repeatBuyers = validCustomers.filter((c) => c.orderCount >= 2);
  const bgnbdReadiness: 'SHIP AFTER DATA' | 'ACTIVE' =
    validCustomers.length >= 20 && repeatBuyers.length >= 10 ? 'ACTIVE' : 'SHIP AFTER DATA';

  const segments = new Map<string, { count: number; totalMwk: number }>([
    ['High-Value', { count: 0, totalMwk: 0 }],
    ['Loyal', { count: 0, totalMwk: 0 }],
    ['Potential Loyalists', { count: 0, totalMwk: 0 }],
    ['New', { count: 0, totalMwk: 0 }],
    ['At-Risk', { count: 0, totalMwk: 0 }],
    ['Dormant', { count: 0, totalMwk: 0 }],
  ]);

  const atRiskCustomers: {
    name: string;
    maskedPhone: string;
    daysSinceLastOrder: number;
    avgIntervalDays: number | null;
    kmHazardNote: string;
  }[] = [];

  for (const c of validCustomers) {
    let segKey = 'New';
    if (c.isOverdue || (c.orderCount >= 2 && c.daysSinceLastOrder > 35)) {
      segKey = 'At-Risk';
      const ratio =
        c.avgIntervalDays && c.avgIntervalDays > 0
          ? (c.daysSinceLastOrder / c.avgIntervalDays).toFixed(1)
          : null;
      atRiskCustomers.push({
        name: c.name,
        maskedPhone: c.maskedPhone,
        daysSinceLastOrder: c.daysSinceLastOrder,
        avgIntervalDays: c.avgIntervalDays,
        kmHazardNote: ratio
          ? `${ratio}× personal reorder interval elapsed`
          : `${c.daysSinceLastOrder} days since last order`,
      });
    } else if (c.orderCount >= 3 && c.totalSpentMwk >= 75000 && c.daysSinceLastOrder <= 45) {
      segKey = 'High-Value';
    } else if (c.orderCount >= 3 && c.daysSinceLastOrder <= 45) {
      segKey = 'Loyal';
    } else if (c.orderCount === 2 && c.daysSinceLastOrder <= 35) {
      segKey = 'Potential Loyalists';
    } else if (c.orderCount === 1 && c.daysSinceLastOrder <= 30) {
      segKey = 'New';
    } else {
      segKey = 'Dormant';
    }
    const row = segments.get(segKey)!;
    row.count += 1;
    row.totalMwk += c.totalSpentMwk;
  }

  return {
    rfmSegments: Array.from(segments.entries()).map(([segment, stats]) => ({
      segment,
      count: stats.count,
      totalMwk: stats.totalMwk,
    })),
    rfmThresholdsNote:
      'High-Value: ≥3 orders, ≥MWK 75k & recency ≤45d · Loyal: ≥3 orders & ≤45d · Potential Loyalists: 2 orders & ≤35d · New: 1 order & ≤30d · At-Risk: overdue (>1.5× interval) or repeat >35d · Dormant: single order >30d.',
    bgnbdReadiness,
    dataCoverageNote:
      bgnbdReadiness === 'ACTIVE'
        ? `Ready (${validCustomers.length} customers, ${repeatBuyers.length} repeat buyers).`
        : `Empirical RFM & interval survival active. BG/NBD + Gamma-Gamma CLV activates automatically at >= 20 customers & >= 10 repeat buyers (currently ${validCustomers.length} / ${repeatBuyers.length} across ${db.orders.filter((o) => o.status !== 'cancelled').length} non-cancelled orders).`,
    atRiskCustomers: atRiskCustomers.slice(0, 8),
  };
}
