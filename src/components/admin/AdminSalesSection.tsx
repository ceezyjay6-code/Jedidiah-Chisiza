import { useState } from 'react';
import { ArrowUpRight, Download } from 'lucide-react';
import { formatMwk } from '../../lib/api';
import { downloadCsv } from '../../lib/csv';
import type { ManagementAnalytics, SalesSeriesPoint } from '../../types';
import {
  CategoryDonutSvgChart,
  OrderFunnelSvgChart,
  SalesTrendSvgChart,
} from './AdminAnalyticsCharts';

interface AdminSalesSectionProps {
  analytics: ManagementAnalytics;
  onDrilldownOrders: (orderIds: string[]) => void;
}

export function AdminSalesSection({
  analytics,
  onDrilldownOrders,
}: AdminSalesSectionProps) {
  const [granularity, setGranularity] = useState<'daily' | 'weekly' | 'monthly'>('daily');
  const [metricMode, setMetricMode] = useState<'revenue' | 'orders'>('revenue');
  const { sales, financials, marketing } = analytics;

  const series: SalesSeriesPoint[] =
    granularity === 'daily'
      ? sales.dailySeries
      : granularity === 'weekly'
        ? sales.weeklySeries
        : sales.monthlySeries;

  const totalCatRevenue = Math.max(
    1,
    sales.revenueByCategory.reduce((s, c) => s + c.revenueMwk, 0)
  );

  const handleExportSalesCsv = () => {
    const rows = series.map((p) => [p.label, p.key, p.orderCount, p.revenueMwk]);
    downloadCsv(
      `triple-f-sales-${analytics.period}-${granularity}.csv`,
      ['Period Label', 'Key', 'Order Count', 'Revenue (MWK)'],
      rows
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#18291F]">
            Sales, Order Volume &amp; Category Analytics
          </h2>
          <p className="text-xs text-[#4D6254]">
            Click any trend point, category slice, weekday, hour, or product row to inspect the underlying orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF2EA] w-fit">
            {(['revenue', 'orders'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setMetricMode(mode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  metricMode === mode
                    ? 'bg-white text-[#045D2B] shadow-sm'
                    : 'text-[#4D6254] hover:text-[#18291F]'
                }`}
              >
                {mode === 'revenue' ? 'Revenue (MWK)' : 'Order Volume'}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF2EA] w-fit">
            {(['daily', 'weekly', 'monthly'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors ${
                  granularity === g
                    ? 'bg-white text-[#045D2B] shadow-sm'
                    : 'text-[#4D6254] hover:text-[#18291F]'
                }`}
              >
                {g}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportSalesCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export Sales CSV</span>
          </button>
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#D8E1D3] bg-white p-4">
          <p className="text-xs text-[#4D6254]">Period Revenue ({analytics.period})</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#045D2B] mt-1">
            {formatMwk(sales.periodRevenueMwk)}
          </p>
        </div>
        <div className="rounded-xl border border-[#D8E1D3] bg-white p-4">
          <p className="text-xs text-[#4D6254]">Non-Cancelled Orders</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#18291F] mt-1">
            {sales.periodOrderCount}
          </p>
        </div>
        <div className="rounded-xl border border-[#D8E1D3] bg-white p-4">
          <p className="text-xs text-[#4D6254]">Period Average Order Value</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#18291F] mt-1">
            {formatMwk(sales.periodAovMwk)}
          </p>
        </div>
      </div>

      {/* Interactive SVG Area/Line Trend Chart */}
      <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-semibold text-[#18291F]">
            {metricMode === 'revenue' ? 'Revenue Trend' : 'Order Volume Trend'} ({granularity})
          </h3>
          <span className="text-[11px] font-mono tabular-nums text-[#4D6254]">
            {series.length} {granularity === 'daily' ? 'days' : granularity === 'weekly' ? 'weeks' : 'months'}
          </span>
        </div>

        <SalesTrendSvgChart
          series={series}
          metricMode={metricMode}
          onDrilldownOrders={onDrilldownOrders}
        />
      </div>

      {/* Funnel & Verified Gross Margin Strip */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#18291F]">
            Customer Order Funnel ({analytics.period})
          </h3>
          <OrderFunnelSvgChart funnel={marketing.funnel} />
        </div>

        <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#18291F]">
            Revenue vs Verified Gross Margin
          </h3>
          {financials.hasCompleteCostData && financials.verifiedGrossProfitMwk !== null ? (
            <div className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-[#4D6254]">Net Sales</span>
                <span className="font-mono font-semibold text-[#18291F]">
                  {formatMwk(financials.netSalesMwk)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#4D6254]">Verified Gross Profit</span>
                <span className="font-mono font-semibold text-[#045D2B]">
                  {formatMwk(financials.verifiedGrossProfitMwk)} ({financials.verifiedGrossMarginPct?.toFixed(1)}%)
                </span>
              </div>
              <div className="h-3 rounded-full bg-[#EEF2EA] overflow-hidden flex">
                <div
                  className="h-full bg-[#0A8830]"
                  style={{ width: `${Math.max(4, Math.min(100, financials.verifiedGrossMarginPct || 0))}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] p-4 text-xs text-[#4D6254] space-y-1">
              <p className="font-semibold text-[#18291F]">Not enough verified unit cost data yet</p>
              <p>
                Net Sales ({formatMwk(financials.netSalesMwk)}) and Cash Received ({formatMwk(financials.cashReceivedMwk)}) are tracked cleanly. Verified gross margin appears automatically once unit costs are entered on sold items.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Category Revenue + Top & Slow Products */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#18291F]">
            Revenue by Category
          </h3>
          {sales.revenueByCategory.length === 0 ? (
            <p className="text-xs text-[#4D6254]">No category sales recorded in this period.</p>
          ) : (
            <div className="space-y-3">
              <CategoryDonutSvgChart
                categories={sales.revenueByCategory}
                onDrilldownOrders={onDrilldownOrders}
              />
              {sales.revenueByCategory.map((cat) => {
                const pct = Math.round((cat.revenueMwk / totalCatRevenue) * 100);
                return (
                  <button
                    key={cat.categoryId}
                    type="button"
                    disabled={cat.orderIds.length === 0}
                    onClick={() => cat.orderIds.length > 0 && onDrilldownOrders(cat.orderIds)}
                    className="w-full text-left space-y-1.5 group"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#18291F] group-hover:text-[#045D2B] inline-flex items-center gap-1">
                        {cat.categoryName}
                        {cat.orderIds.length > 0 && (
                          <ArrowUpRight className="w-3 h-3 opacity-60" />
                        )}
                      </span>
                      <span className="font-mono tabular-nums text-[#045D2B]">
                        {formatMwk(cat.revenueMwk)} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EEF2EA] overflow-hidden">
                      <div
                        className="h-full bg-[#0A8830] rounded-full"
                        style={{ width: `${Math.max(3, pct)}%` }}
                      />
                    </div>
                    <p className="text-[11px] text-[#4D6254]">
                      {cat.units} unit(s) across {cat.orderCount} order(s)
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-4">
          <h3 className="font-display text-base font-semibold text-[#18291F]">
            Top-Selling & Slow-Moving Produce
          </h3>

          <div className="space-y-2">
            <p className="text-xs font-semibold text-[#045D2B]">Highest Demand</p>
            {sales.topProducts.length === 0 ? (
              <p className="text-xs text-[#4D6254]">No sales recorded yet.</p>
            ) : (
              <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-xl">
                {sales.topProducts.slice(0, 5).map((item) => (
                  <button
                    key={item.productId}
                    type="button"
                    onClick={() => item.orderIds.length > 0 && onDrilldownOrders(item.orderIds)}
                    className="w-full px-3 py-2 flex items-center justify-between text-left hover:bg-[#F8F7F2] text-xs"
                  >
                    <div>
                      <p className="font-medium text-[#18291F]">{item.productName}</p>
                      <p className="text-[11px] text-[#4D6254]">
                        {item.unitsSold} units · {item.orderCount} orders
                      </p>
                    </div>
                    <span className="font-mono tabular-nums font-semibold text-[#045D2B]">
                      {formatMwk(item.revenueMwk)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2">
            <p className="text-xs font-semibold text-[#4D6254]">Slow-Moving Published Items</p>
            {sales.slowMovingProducts.length === 0 ? (
              <p className="text-xs text-[#4D6254]">All published products have healthy movement.</p>
            ) : (
              <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-xl">
                {sales.slowMovingProducts.slice(0, 4).map((item) => (
                  <div
                    key={item.productId}
                    className="px-3 py-2 flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-medium text-[#18291F]">{item.productName}</p>
                      <p className="text-[11px] text-[#4D6254]">{item.categoryName}</p>
                    </div>
                    <span className="font-mono tabular-nums text-[#4D6254]">
                      {item.unitsSold} sold
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Day of Week & Peak Hours Analytics */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Sales by Day of Week (CAT)
            </h3>
            <span className="text-[11px] text-[#4D6254]">Click day to view orders</span>
          </div>
          {sales.salesByDayOfWeek.every((d) => d.orderCount === 0) ? (
            <p className="text-xs text-[#4D6254]">No weekday order cadence recorded in this window yet.</p>
          ) : (
            <div className="space-y-2.5 text-xs">
              {(() => {
                const maxDow = Math.max(
                  1,
                  ...sales.salesByDayOfWeek.map((d) =>
                    metricMode === 'revenue' ? d.revenueMwk : d.orderCount
                  )
                );
                return sales.salesByDayOfWeek.map((day) => {
                  const val = metricMode === 'revenue' ? day.revenueMwk : day.orderCount;
                  const pct = Math.round((val / maxDow) * 100);
                  return (
                    <button
                      key={day.dayIndex}
                      type="button"
                      disabled={day.orderIds.length === 0}
                      onClick={() => day.orderIds.length > 0 && onDrilldownOrders(day.orderIds)}
                      className="w-full text-left space-y-1 group disabled:cursor-default"
                    >
                      <div className="flex justify-between">
                        <span className="font-medium text-[#18291F] group-hover:text-[#045D2B]">
                          {day.label}
                        </span>
                        <span className="font-mono tabular-nums text-[#4D6254]">
                          {day.orderCount} order(s) · {formatMwk(day.revenueMwk)}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[#EEF2EA] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#0A8830]"
                          style={{ width: `${val > 0 ? Math.max(4, pct) : 0}%` }}
                        />
                      </div>
                    </button>
                  );
                });
              })()}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Peak Ordering Hours (Lilongwe CAT)
            </h3>
            <span className="text-[11px] text-[#4D6254]">Active hours highlighted</span>
          </div>
          {sales.salesByHour.every((h) => h.orderCount === 0) ? (
            <p className="text-xs text-[#4D6254]">No hourly order timing data recorded in this window yet.</p>
          ) : (
            <div className="grid grid-cols-6 sm:grid-cols-8 gap-2 text-xs">
              {(() => {
                const maxHour = Math.max(1, ...sales.salesByHour.map((h) => h.orderCount));
                return sales.salesByHour
                  .filter((h) => h.hour >= 6 && h.hour <= 21)
                  .map((h) => {
                    const intensity = h.orderCount / maxHour;
                    return (
                      <button
                        key={h.hour}
                        type="button"
                        disabled={h.orderIds.length === 0}
                        onClick={() => h.orderIds.length > 0 && onDrilldownOrders(h.orderIds)}
                        title={`${h.label}: ${h.orderCount} order(s), ${formatMwk(h.revenueMwk)}`}
                        className={`rounded-lg border p-2 text-center transition-colors disabled:cursor-default ${
                          h.orderCount === 0
                            ? 'border-[#D8E1D3] bg-[#F8F7F2] text-[#4D6254]'
                            : intensity >= 0.65
                              ? 'border-[#045D2B] bg-[#045D2B] text-white'
                              : 'border-[#0A8830]/40 bg-[#EEF2EA] text-[#045D2B] hover:border-[#045D2B]'
                        }`}
                      >
                        <p className="font-mono text-[10px] opacity-85">{h.label}</p>
                        <p className="font-mono tabular-nums text-sm font-semibold mt-0.5">
                          {h.orderCount}
                        </p>
                      </button>
                    );
                  });
              })()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
