import type { Order, StoreDatabase } from '../types.ts';

function classifyCorridor(order: Order): string {
  if (order.deliveryMethod === 'pickup') {
    return 'Corridor A · Airwing Farm Gate Collection';
  }
  const aid = order.deliveryAreaId.toLowerCase();
  const name = order.deliveryAreaName.toLowerCase();
  if (aid.includes('airwing') || name.includes('airwing')) {
    return 'Corridor A · Airwing & Old Airport Vicinity';
  }
  if (
    aid.includes('area-3') ||
    aid.includes('area-9') ||
    aid.includes('area-14') ||
    name.includes('area 3') ||
    name.includes('area 9') ||
    name.includes('area 14')
  ) {
    return 'Corridor B · Central & Old Town Hub (Areas 3, 9, 14)';
  }
  return 'Corridor C · Capital & Northern Loop (Areas 10, 12, 43)';
}

export function buildOperationsReport(db: StoreDatabase) {
  const activeOrders = db.orders.filter((o) =>
    ['pending', 'confirmed', 'preparing', 'dispatched'].includes(o.status)
  );

  const corridorMap = new Map<
    string,
    { corridorName: string; areas: Set<string>; activeOrders: number; totalMwk: number; orderIds: string[] }
  >([
    [
      'Corridor A · Airwing Farm Gate Collection',
      {
        corridorName: 'Corridor A · Airwing Farm Gate Collection',
        areas: new Set(['Farm Pickup']),
        activeOrders: 0,
        totalMwk: 0,
        orderIds: [],
      },
    ],
    [
      'Corridor B · Central & Old Town Hub (Areas 3, 9, 14)',
      {
        corridorName: 'Corridor B · Central & Old Town Hub (Areas 3, 9, 14)',
        areas: new Set(['Area 3', 'Area 9', 'Area 14']),
        activeOrders: 0,
        totalMwk: 0,
        orderIds: [],
      },
    ],
    [
      'Corridor C · Capital & Northern Loop (Areas 10, 12, 43)',
      {
        corridorName: 'Corridor C · Capital & Northern Loop (Areas 10, 12, 43)',
        areas: new Set(['Area 10', 'Area 12', 'Area 43']),
        activeOrders: 0,
        totalMwk: 0,
        orderIds: [],
      },
    ],
  ]);

  const deliveryRiskFlags: {
    orderId: string;
    reference: string;
    riskReason: string;
    severity: 'High' | 'Medium';
  }[] = [];

  const todayStr = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString().slice(0, 10);

  for (const order of activeOrders) {
    const corrName = classifyCorridor(order);
    const entry = corridorMap.get(corrName) || {
      corridorName: corrName,
      areas: new Set<string>(),
      activeOrders: 0,
      totalMwk: 0,
      orderIds: [],
    };
    entry.areas.add(order.deliveryAreaName);
    entry.activeOrders += 1;
    entry.totalMwk += order.totalMwk;
    entry.orderIds.push(order.id);
    corridorMap.set(corrName, entry);

    if (order.scheduledDeliveryDate && todayStr > order.scheduledDeliveryDate) {
      deliveryRiskFlags.push({
        orderId: order.id,
        reference: order.reference,
        riskReason: `Scheduled delivery (${order.scheduledDeliveryDate}) has passed with status "${order.status}".`,
        severity: 'High',
      });
    } else if (
      order.deliveryMethod === 'delivery' &&
      order.deliveryAddress.trim().length < 8
    ) {
      deliveryRiskFlags.push({
        orderId: order.id,
        reference: order.reference,
        riskReason: 'Short street/landmark note — confirm exact gate/directions on WhatsApp before dispatch.',
        severity: 'Medium',
      });
    } else if (order.status === 'pending' && order.orderChannel === 'whatsapp') {
      deliveryRiskFlags.push({
        orderId: order.id,
        reference: order.reference,
        riskReason: 'WhatsApp order handoff awaiting staff confirmation.',
        severity: 'Medium',
      });
    }
  }

  return {
    corridors: Array.from(corridorMap.values()).map((c) => ({
      corridorName: c.corridorName,
      areas: Array.from(c.areas),
      activeOrders: c.activeOrders,
      totalMwk: c.totalMwk,
      orderIds: c.orderIds,
    })),
    deliveryRiskFlags: deliveryRiskFlags.slice(0, 10),
  };
}
