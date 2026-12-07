import { useState } from 'react';
import { formatMwk } from '../../lib/api';
import type { ManagementAnalytics, SalesSeriesPoint } from '../../types';

const PALETTE = ['#045D2B', '#0A8830', '#88BE10', '#C9A45C', '#2E7D4B', '#5F8D6B'];

interface SalesTrendSvgProps {
  series: SalesSeriesPoint[];
  metricMode: 'revenue' | 'orders';
  onDrilldownOrders: (orderIds: string[]) => void;
}

export function SalesTrendSvgChart({
  series,
  metricMode,
  onDrilldownOrders,
}: SalesTrendSvgProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (series.length === 0 || series.every((s) => (metricMode === 'revenue' ? s.revenueMwk : s.orderCount) === 0)) {
    return (
      <div className="py-10 text-center text-xs text-[#4D6254] bg-[#F8F7F2] rounded-xl border border-[#D8E1D3]">
        No orders recorded inside this timeframe yet.
      </div>
    );
  }

  const width = 680;
  const height = 210;
  const padX = 28;
  const padTop = 22;
  const padBottom = 30;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const values = series.map((s) => (metricMode === 'revenue' ? s.revenueMwk : s.orderCount));
  const maxVal = Math.max(1, ...values);

  const points = series.map((s, idx) => {
    const val = values[idx];
    const x =
      series.length === 1
        ? padX + innerW / 2
        : padX + (idx / Math.max(1, series.length - 1)) * innerW;
    const y = padTop + innerH - (val / maxVal) * innerH;
    return { x, y, val, point: s };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length === 1
      ? ''
      : `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const labelStep = Math.max(1, Math.ceil(series.length / 7));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs min-h-[24px]">
        {hovered ? (
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#EEF2EA] text-[#045D2B] font-mono text-[11px]">
            <span className="font-semibold">{hovered.point.label}</span>
            <span>·</span>
            <span>{formatMwk(hovered.point.revenueMwk)}</span>
            <span>·</span>
            <span>{hovered.point.orderCount} order(s)</span>
          </div>
        ) : (
          <span className="text-[11px] text-[#4D6254]">
            Hover or click a point to inspect orders in that period
          </span>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto overflow-visible select-none"
        role="img"
        aria-label={metricMode === 'revenue' ? 'Revenue trend chart' : 'Order volume trend chart'}
      >
        <defs>
          <linearGradient id="triplef-area-grad" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#0A8830" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#0A8830" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 0.5, 1].map((frac) => {
          const y = padTop + innerH * (1 - frac);
          return (
            <line
              key={frac}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="#DCE3D7"
              strokeDasharray={frac === 0 ? undefined : '3 3'}
            />
          );
        })}

        {areaPath && <path d={areaPath} fill="url(#triplef-area-grad)" />}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#045D2B"
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {points.map((p, idx) => {
          const hasOrders = p.point.orderIds.length > 0;
          const isHovered = hoveredIdx === idx;
          return (
            <g
              key={p.point.key}
              className={hasOrders ? 'cursor-pointer' : ''}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              onClick={() => hasOrders && onDrilldownOrders(p.point.orderIds)}
            >
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? 6 : p.val > 0 ? 4 : 2.5}
                fill={isHovered ? '#88BE10' : p.val > 0 ? '#0A8830' : '#DCE3D7'}
                stroke="#FFFFFF"
                strokeWidth={1.5}
              />
              {(idx % labelStep === 0 || idx === points.length - 1) && (
                <text
                  x={p.x}
                  y={height - 8}
                  textAnchor="middle"
                  className="fill-[#4D6254] text-[10px] font-mono"
                >
                  {p.point.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

interface CategoryDonutSvgProps {
  categories: ManagementAnalytics['sales']['revenueByCategory'];
  onDrilldownOrders: (orderIds: string[]) => void;
}

export function CategoryDonutSvgChart({
  categories,
  onDrilldownOrders,
}: CategoryDonutSvgProps) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const nonZero = categories.filter((c) => c.revenueMwk > 0);
  const total = Math.max(
    1,
    nonZero.reduce((s, c) => s + c.revenueMwk, 0)
  );

  if (nonZero.length === 0) return null;

  const size = 156;
  const radius = 56;
  const cx = size / 2;
  const cy = size / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulativePct = 0;
  const slices = nonZero.map((cat, idx) => {
    const frac = cat.revenueMwk / total;
    const strokeDasharray = `${(frac * circumference).toFixed(2)} ${circumference.toFixed(2)}`;
    const strokeDashoffset = (-cumulativePct * circumference).toFixed(2);
    cumulativePct += frac;
    return {
      cat,
      idx,
      pct: Math.round(frac * 100),
      color: PALETTE[idx % PALETTE.length],
      strokeDasharray,
      strokeDashoffset,
    };
  });

  const focused = activeIdx !== null ? slices[activeIdx] : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-5 pb-3 border-b border-[#D8E1D3]">
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="shrink-0"
        role="img"
        aria-label="Category revenue share donut chart"
      >
        <g transform={`rotate(-90 ${cx} ${cy})`}>
          {slices.map((s) => (
            <circle
              key={s.cat.categoryId}
              cx={cx}
              cy={cy}
              r={radius}
              fill="transparent"
              stroke={s.color}
              strokeWidth={activeIdx === s.idx ? 22 : 18}
              strokeDasharray={s.strokeDasharray}
              strokeDashoffset={s.strokeDashoffset}
              className="transition-all cursor-pointer"
              onMouseEnter={() => setActiveIdx(s.idx)}
              onMouseLeave={() => setActiveIdx(null)}
              onClick={() => s.cat.orderIds.length > 0 && onDrilldownOrders(s.cat.orderIds)}
            />
          ))}
        </g>
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          className="fill-[#18291F] text-xs font-mono font-semibold"
        >
          {focused ? `${focused.pct}%` : `${nonZero.length} Cats`}
        </text>
        <text
          x={cx}
          y={cy + 12}
          textAnchor="middle"
          className="fill-[#4D6254] text-[10px]"
        >
          {focused ? focused.cat.categoryName.slice(0, 14) : 'Hover slice'}
        </text>
      </svg>

      <div className="flex-1 w-full space-y-1.5 text-xs">
        {slices.slice(0, 5).map((s) => (
          <button
            key={s.cat.categoryId}
            type="button"
            onMouseEnter={() => setActiveIdx(s.idx)}
            onMouseLeave={() => setActiveIdx(null)}
            onClick={() => s.cat.orderIds.length > 0 && onDrilldownOrders(s.cat.orderIds)}
            className="w-full flex items-center justify-between gap-2 text-left hover:bg-[#F8F7F2] px-2 py-1 rounded"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: s.color }}
              />
              <span className="truncate font-medium text-[#18291F]">{s.cat.categoryName}</span>
            </span>
            <span className="font-mono tabular-nums text-[#045D2B] shrink-0">
              {s.pct}%
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

interface OrderFunnelSvgProps {
  funnel: ManagementAnalytics['marketing']['funnel'];
}

export function OrderFunnelSvgChart({ funnel }: OrderFunnelSvgProps) {
  const steps = [
    { label: 'Visits', value: funnel.visits },
    { label: 'Product Views', value: funnel.productViews },
    { label: 'Add to Basket', value: funnel.addToCarts },
    { label: 'Checkout Starts', value: funnel.checkoutStarts },
    { label: 'WhatsApp Sent', value: funnel.whatsappCheckouts },
    { label: 'Orders Placed', value: funnel.ordersCompleted },
  ];

  const maxVal = Math.max(1, ...steps.map((s) => s.value));
  const hasAny = steps.some((s) => s.value > 0);

  if (!hasAny) {
    return (
      <p className="text-xs text-[#4D6254]">
        Not enough storefront funnel events recorded yet.
      </p>
    );
  }

  return (
    <div className="space-y-2.5 text-xs">
      {steps.map((s, idx) => {
        const pct = Math.round((s.value / maxVal) * 100);
        return (
          <div key={s.label} className="space-y-1">
            <div className="flex justify-between">
              <span className="font-medium text-[#18291F]">{s.label}</span>
              <span className="font-mono tabular-nums text-[#045D2B] font-semibold">
                {s.value}
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-[#EEF2EA] overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${s.value > 0 ? Math.max(4, pct) : 0}%`,
                  backgroundColor: PALETTE[Math.min(idx, PALETTE.length - 1)],
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
