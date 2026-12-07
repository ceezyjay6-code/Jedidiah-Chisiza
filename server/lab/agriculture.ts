import type {
  LilongweWeatherSnapshot,
  ProductKind,
  StoreDatabase,
  WeatherDayForecast,
} from '../types.ts';

const LILONGWE_LAT = -13.98;
const LILONGWE_LON = 33.77;
const WEATHER_TTL_MS = 10 * 60 * 1000;

let cachedWeather: { expiresAt: number; data: LilongweWeatherSnapshot } | null = null;

function describeWeatherCode(code: number): string {
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code === 45 || code === 48) return 'Mist / fog';
  if (code >= 51 && code <= 67) return 'Light to moderate rain';
  if (code >= 80 && code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorms';
  return 'Variable clouds';
}

export async function getLilongweWeatherForecast(): Promise<LilongweWeatherSnapshot> {
  const now = Date.now();
  if (cachedWeather && now < cachedWeather.expiresAt) {
    return cachedWeather.data;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 3000);
  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${LILONGWE_LAT}&longitude=${LILONGWE_LON}` +
      `&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=Africa%2FBlantyre&forecast_days=5`;

    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Open-Meteo HTTP ${res.status}`);
    }
    const json = (await res.json()) as {
      daily?: {
        time?: string[];
        temperature_2m_max?: number[];
        temperature_2m_min?: number[];
        precipitation_sum?: number[];
        weathercode?: number[];
      };
    };

    const daily = json.daily;
    if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
      throw new Error('Malformed Open-Meteo response');
    }

    const days: WeatherDayForecast[] = daily.time.map((date, idx) => {
      const code = Number(daily.weathercode?.[idx] ?? 0);
      return {
        date,
        tempMaxC: Math.round(Number(daily.temperature_2m_max?.[idx] ?? 0) * 10) / 10,
        tempMinC: Math.round(Number(daily.temperature_2m_min?.[idx] ?? 0) * 10) / 10,
        precipitationMm: Math.round(Number(daily.precipitation_sum?.[idx] ?? 0) * 10) / 10,
        weatherCode: code,
        summary: describeWeatherCode(code),
      };
    });

    const totalRain5d = days.reduce((s, d) => s + d.precipitationMm, 0);
    const maxTemp = Math.max(...days.map((d) => d.tempMaxC));

    let farmAdvisory = 'Standard Airwing irrigation and Tuesday harvest prep schedule.';
    if (totalRain5d >= 15) {
      farmAdvisory = `${Math.round(totalRain5d)} mm rain forecast over 5 days — favourable transplanting window for nursery seedlings; monitor leafy beds and Wednesday farm road packing.`;
    } else if (maxTemp >= 30 && totalRain5d < 3) {
      farmAdvisory = `Warm & dry 5-day outlook (up to ${maxTemp}°C) — prioritise early-morning Wednesday harvest cooling for greens, herbs, and eggs.`;
    }

    const snapshot: LilongweWeatherSnapshot = {
      status: 'live',
      source: 'Open-Meteo (Lilongwe -13.98, 33.77)',
      fetchedAt: new Date().toISOString(),
      days,
      farmAdvisory,
    };
    cachedWeather = { expiresAt: now + WEATHER_TTL_MS, data: snapshot };
    return snapshot;
  } catch (err) {
    const unavailable: LilongweWeatherSnapshot = {
      status: 'unavailable',
      source: 'Open-Meteo (Lilongwe)',
      fetchedAt: new Date().toISOString(),
      reason:
        err instanceof Error
          ? `Weather feed unavailable (${err.message})`
          : 'Weather feed unavailable offline',
      days: [],
      farmAdvisory: null,
    };
    cachedWeather = { expiresAt: now + 60_000, data: unavailable };
    return unavailable;
  } finally {
    clearTimeout(timeout);
  }
}

function getMondayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const mondayOffset = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - mondayOffset * 86400000).toISOString().slice(0, 10);
}

/**
 * Syntetos-Boylan Approximation (Croston SBA) over the last 12 weekly buckets.
 * Handles intermittent rural/specialty item orders cleanly without division-by-zero.
 */
function computeCrostonSba(weeklyBuckets: number[]): number {
  const alpha = 0.25;
  let z: number | null = null;
  let p: number | null = null;
  let interval = 1;

  for (const qty of weeklyBuckets) {
    if (qty > 0) {
      if (z === null || p === null) {
        z = qty;
        p = Math.max(1, interval);
      } else {
        z = alpha * qty + (1 - alpha) * z;
        p = alpha * interval + (1 - alpha) * p;
      }
      interval = 1;
    } else {
      interval += 1;
    }
  }
  if (z === null || p === null || p <= 0) return 0;
  return Math.round((1 - alpha / 2) * (z / p) * 100) / 100;
}

export function computeCrostonSbaBacktest(db: StoreDatabase): {
  sampleSize: number;
  sbaMae: number | null;
  naiveMeanMae: number | null;
  note: string;
} {
  const validOrders = db.orders.filter((o) => o.status !== 'cancelled');
  if (validOrders.length < 6) {
    return {
      sampleSize: validOrders.length,
      sbaMae: null,
      naiveMeanMae: null,
      note: 'Not enough data yet (need >= 6 non-cancelled orders spanning multiple weeks)',
    };
  }
  const weekKeys: string[] = [];
  const now = new Date();
  for (let w = 11; w >= 0; w -= 1) {
    weekKeys.push(getMondayKey(new Date(now.getTime() - w * 7 * 86400000).toISOString()));
  }

  let absErrSba = 0;
  let absErrNaive = 0;
  let evalPoints = 0;

  for (const prod of db.products.filter((p) => p.published)) {
    const weeklyMap = new Map<string, number>();
    for (const order of validOrders) {
      const wk = getMondayKey(order.createdAt);
      for (const item of order.items) {
        if (item.productId === prod.id) {
          weeklyMap.set(wk, (weeklyMap.get(wk) || 0) + item.quantity);
        }
      }
    }
    const buckets = weekKeys.map((wk) => weeklyMap.get(wk) || 0);
    const nonZeroCount = buckets.filter((x) => x > 0).length;
    if (nonZeroCount < 2) continue;

    // Leave last 2 weeks as holdout
    const train = buckets.slice(0, 10);
    const holdout = buckets.slice(10);
    const sbaPred = computeCrostonSba(train);
    const naivePred = train.reduce((s, v) => s + v, 0) / train.length;
    for (const actual of holdout) {
      absErrSba += Math.abs(actual - sbaPred);
      absErrNaive += Math.abs(actual - naivePred);
      evalPoints += 1;
    }
  }

  if (evalPoints < 4) {
    return {
      sampleSize: evalPoints,
      sbaMae: null,
      naiveMeanMae: null,
      note: 'Not enough data yet (need multi-week product sales history for holdout walk-forward evaluation)',
    };
  }

  const sbaMae = Math.round((absErrSba / evalPoints) * 100) / 100;
  const naiveMeanMae = Math.round((absErrNaive / evalPoints) * 100) / 100;
  return {
    sampleSize: evalPoints,
    sbaMae,
    naiveMeanMae,
    note: `Walk-forward 2-week holdout (${evalPoints} product-weeks): Croston SBA MAE ${sbaMae} vs Naive Mean MAE ${naiveMeanMae}`,
  };
}

function isHighPerishable(kind?: ProductKind): boolean {
  return kind === 'vegetable' || kind === 'herb' || kind === 'fruit' || kind === 'egg';
}

export async function buildAgricultureReport(db: StoreDatabase) {
  const weather: LilongweWeatherSnapshot =
    db.featureFlags?.openMeteoWeather === false
      ? {
          status: 'unavailable',
          source: 'Open-Meteo (Lilongwe)',
          fetchedAt: new Date().toISOString(),
          reason: 'Open-Meteo weather integration paused via Platform Control kill switch.',
          days: [],
          farmAdvisory: null,
        }
      : await getLilongweWeatherForecast();
  const validOrders = db.orders.filter((o) => o.status !== 'cancelled');

  // Build 12 weekly keys ending this week
  const weekKeys: string[] = [];
  const now = new Date();
  for (let w = 11; w >= 0; w -= 1) {
    const dt = new Date(now.getTime() - w * 7 * 86400000).toISOString();
    weekKeys.push(getMondayKey(dt));
  }

  const waitlistCounts = new Map<string, number>();
  for (const f of db.productFollows) {
    if (f.status === 'active') {
      waitlistCounts.set(f.productId, (waitlistCounts.get(f.productId) || 0) + 1);
    }
  }

  const sbaDemandForecasts = db.products
    .filter((p) => p.published)
    .map((prod) => {
      const weeklyMap = new Map<string, number>();
      for (const order of validOrders) {
        const wk = getMondayKey(order.createdAt);
        for (const item of order.items) {
          if (item.productId === prod.id) {
            weeklyMap.set(wk, (weeklyMap.get(wk) || 0) + item.quantity);
          }
        }
      }
      const buckets = weekKeys.map((wk) => weeklyMap.get(wk) || 0);
      const weeklySbaForecast = computeCrostonSba(buckets);
      const waitlistCount = waitlistCounts.get(prod.id) || 0;

      let perishableRisk: 'High' | 'Medium' | 'Low' = 'Low';
      if (isHighPerishable(prod.productKind)) {
        if (
          prod.stockQuantity !== null &&
          weeklySbaForecast > 0 &&
          prod.stockQuantity > weeklySbaForecast * 2.5
        ) {
          perishableRisk = 'High';
        } else if (prod.availability === 'low_stock' || prod.stockQuantity !== null) {
          perishableRisk = 'Medium';
        }
      }

      return {
        productId: prod.id,
        productName: prod.name,
        weeklySbaForecast,
        perishableRisk,
        waitlistCount,
      };
    })
    .sort((a, b) => b.weeklySbaForecast + b.waitlistCount * 2 - (a.weeklySbaForecast + a.waitlistCount * 2))
    .slice(0, 12);

  return {
    weather,
    sbaDemandForecasts,
    totalActiveWaitlist: db.productFollows.filter((f) => f.status === 'active').length,
  };
}
