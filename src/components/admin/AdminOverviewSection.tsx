import { AlertTriangle, ArrowUpRight, CheckCircle2, Info, ShoppingBag, Users } from 'lucide-react';
import { formatMwk } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type { GrowerEnquiry, ManagementAlert, ManagementAnalytics, Order, Product } from '../../types';

export type AdminSection =
  | 'dashboard'
  | 'operations'
  | 'delivery'
  | 'insights'
  | 'owner_settings'
  | 'overview'
  | 'sales'
  | 'products'
  | 'inbox'
  | 'customers'
  | 'orders'
  | 'enquiries'
  | 'deliveries'
  | 'driver'
  | 'inventory'
  | 'grower'
  | 'marketing'
  | 'intelligence'
  | 'settings';

interface AdminOverviewSectionProps {
  analytics: ManagementAnalytics;
  orders: Order[];
  enquiries?: GrowerEnquiry[];
  products?: Product[];
  onNavigate: (section: AdminSection, orderIds?: string[]) => void;
}

export function AdminOverviewSection({
  analytics,
  orders,
  enquiries = [],
  products = [],
  onNavigate,
}: AdminOverviewSectionProps) {
  const { overview, alerts, financials, sales, inventory } = analytics;
  const { t, lang } = useI18n();
  const isDe = lang === 'de';

  const whatsappSentReportedCount = orders.filter(
    (o) => o.handoffStage === 'customer_sent_reported' && o.status === 'pending'
  ).length;
  const staleOrZeroProducts = products.filter(
    (p) => p.published && (p.stockQuantity === 0 || p.availability === 'out_of_stock' || p.availability === 'low_stock')
  ).length;
  const openRequestsCount = enquiries.filter(
    (e) => e.status === 'new' || e.status === 'under_review' || e.status === 'awaiting_customer'
  ).length;

  const statusCounts = [
    { key: 'pending', label: 'Pending', count: overview.pendingCount, bar: 'bg-amber-600' },
    {
      key: 'confirmed',
      label: 'Confirmed',
      count: orders.filter((o) => o.status === 'confirmed').length,
      bar: 'bg-[#0A8830]',
    },
    {
      key: 'preparing',
      label: 'Preparing',
      count: orders.filter((o) => o.status === 'preparing').length,
      bar: 'bg-[#88BE10]',
    },
    {
      key: 'dispatched',
      label: 'Dispatched',
      count: orders.filter((o) => o.status === 'dispatched').length,
      bar: 'bg-emerald-700',
    },
    { key: 'delivered', label: 'Delivered', count: overview.deliveredCount, bar: 'bg-[#045D2B]' },
    { key: 'cancelled', label: 'Cancelled', count: overview.cancelledCount, bar: 'bg-red-600' },
  ];
  const totalStatusOrders = Math.max(1, orders.length);

  const lowStockItems = inventory.filter(
    (item) =>
      item.availability === 'out_of_stock' ||
      item.availability === 'low_stock' ||
      item.demandExceedsSupply
  );

  const badgeForAlert = (severity: ManagementAlert['severity']) => {
    if (severity === 'high') {
      return {
        label: 'Action Needed',
        cls: 'text-red-800',
        icon: AlertTriangle,
      };
    }
    if (severity === 'medium') {
      return {
        label: 'Monitor',
        cls: 'text-amber-800',
        icon: Info,
      };
    }
    return {
      label: 'Opportunity',
      cls: 'text-[#045D2B]',
      icon: CheckCircle2,
    };
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#18291F]">
            {t('admin.briefing.title', 'Daily Farm Briefing')}
          </h2>
          <p className="text-xs text-[#4D6254]">
            {t(
              'admin.briefing.subtitle',
              'Calm summary of orders awaiting review, stock needing attention, recurring customer requests, and platform health.'
            )}
          </p>
        </div>
        {overview.pendingCount > 0 && (
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0A8830] text-white text-xs font-semibold hover:bg-[#045D2B] self-start sm:self-auto min-h-[40px]"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>
              {overview.pendingCount}{' '}
              {isDe ? 'Bestellung(en) prüfen' : 'Pending Order(s) to Confirm'}
            </span>
          </button>
        )}
      </div>

      {/* Calm Daily Briefing Action Strip */}
      <div className="rounded-xl border border-[#D8E1D3] bg-[#EEF2EA]/65 p-4 grid grid-cols-1 md:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left rounded-lg bg-white border border-[#D8E1D3] p-3 hover:border-[#045D2B] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254]">
            {t('admin.briefing.ordersAction', 'Orders awaiting review / confirmation')}
          </p>
          <p className="font-mono tabular-nums text-lg font-semibold text-[#045D2B] mt-0.5">
            {overview.pendingCount}
            {whatsappSentReportedCount > 0 && (
              <span className="text-xs font-sans font-normal text-amber-800 ml-2">
                ({whatsappSentReportedCount} {isDe ? 'WhatsApp gesendet gemeldet' : 'WhatsApp sent-reported'})
              </span>
            )}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left rounded-lg bg-white border border-[#D8E1D3] p-3 hover:border-[#045D2B] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254]">
            {t('admin.briefing.stockAction', 'Low, zero-stock, or unverified items')}
          </p>
          <p className="font-mono tabular-nums text-lg font-semibold text-amber-800 mt-0.5">
            {Math.max(lowStockItems.length, staleOrZeroProducts)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('enquiries')}
          className="text-left rounded-lg bg-white border border-[#D8E1D3] p-3 hover:border-[#045D2B] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254]">
            {t('admin.briefing.requestsAction', 'Open customer requests')}
          </p>
          <p className="font-mono tabular-nums text-lg font-semibold text-[#18291F] mt-0.5">
            {openRequestsCount}
          </p>
        </button>
      </div>

      {/* Primary KPI Grid (Separates Confirmed Revenue vs Initiated WhatsApp Handoffs) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('sales')}
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-4 space-y-1.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-xs font-medium text-[#4D6254]">
            {t('admin.briefing.revenueConfirmed', 'Confirmed Sales Revenue')}
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#045D2B]">
            {formatMwk(overview.confirmedRevenueMwk)}
          </p>
          <p className="text-[11px] text-[#4D6254]">
            YTD: <strong className="font-mono text-[#18291F]">{formatMwk(overview.salesYtdMwk)}</strong> ({overview.ordersYtdCount} {isDe ? 'Bestellungen' : 'orders'})
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-4 space-y-1.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-xs font-medium text-[#4D6254]">
            {t('admin.briefing.whatsappHandoffs', 'WhatsApp Order Handoffs')}
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#18291F]">
            {overview.whatsappHandoffsCount}
          </p>
          <p className="text-[11px] text-[#4D6254]">
            {overview.whatsappPendingCount} {isDe ? 'offen zur Bestätigung' : 'awaiting confirmation'} · {isDe ? 'Offen' : 'Uncancelled'}: {formatMwk(overview.totalRevenueAllMwk)}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('products')}
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-4 space-y-1.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-xs font-medium text-[#4D6254]">Catalogue Availability</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#18291F]">
            {overview.catalogueSummary.availableNowCount} Ready
          </p>
          <p className="text-[11px] text-[#4D6254]">
            {overview.catalogueSummary.onRequestCount} on request ·{' '}
            {overview.catalogueSummary.seasonalUnavailableCount} seasonal/unavailable
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('enquiries')}
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-4 space-y-1.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-xs font-medium text-[#4D6254]">Product &amp; Farm Enquiries</p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#045D2B]">
            {overview.enquiriesSummary.pendingCount} Pending
          </p>
          <p className="text-[11px] text-[#4D6254]">
            {overview.enquiriesSummary.newCount} new · {overview.enquiriesSummary.totalCount} total
          </p>
        </button>
      </div>

      {/* Fulfilment & Customer Health Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left rounded-xl border border-[#D8E1D3] bg-[#EEF2EA]/75 p-3.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254]">Pending Confirmation</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#045D2B] mt-0.5">
            {overview.pendingCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onNavigate(
              'orders',
              orders
                .filter((o) => o.deliveryMethod === 'pickup' && (o.status === 'confirmed' || o.status === 'preparing'))
                .map((o) => o.id)
            )
          }
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-3.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254]">Ready for Pickup</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#045D2B] mt-0.5">
            {overview.readyForPickupCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() =>
            onNavigate(
              'orders',
              orders.filter((o) => o.status === 'dispatched').map((o) => o.id)
            )
          }
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-3.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254]">Out for Delivery</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#18291F] mt-0.5">
            {overview.outForDeliveryCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('deliveries')}
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-3.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254]">Delivered / Cancelled</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-[#18291F] mt-0.5">
            {overview.deliveredCount} / {overview.cancelledCount}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-3.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254]">Low / Out-of-Stock</p>
          <p className="font-mono tabular-nums text-xl font-semibold text-amber-800 mt-0.5">
            {lowStockItems.length}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('customers')}
          className="text-left rounded-xl border border-[#D8E1D3] bg-white p-3.5 hover:border-[#0A8830] transition-colors"
        >
          <p className="text-[11px] font-medium text-[#4D6254] inline-flex items-center gap-1">
            <Users className="w-3 h-3" /> Cash ({analytics.period})
          </p>
          <p className="font-mono tabular-nums text-lg font-semibold text-[#045D2B] mt-0.5">
            {formatMwk(financials.cashReceivedMwk)}
          </p>
        </button>
      </div>

      {/* Order Status Distribution + Best Sellers & Low Stock Snapshot */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Order-Status Distribution
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="text-xs font-semibold text-[#045D2B] hover:underline"
            >
              Manage Orders →
            </button>
          </div>
          {orders.length === 0 ? (
            <p className="text-xs text-[#4D6254] py-4">
              No customer orders have been placed yet. Distribution appears automatically with live orders.
            </p>
          ) : (
            <div className="space-y-2.5">
              {statusCounts.map((row) => {
                const pct = Math.round((row.count / totalStatusOrders) * 100);
                return (
                  <div key={row.key} className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium text-[#18291F]">{row.label}</span>
                      <span className="font-mono tabular-nums text-[#4D6254]">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EEF2EA] overflow-hidden">
                      <div
                        className={`h-full rounded-full ${row.bar}`}
                        style={{ width: `${row.count > 0 ? Math.max(4, pct) : 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#D8E1D3] bg-white p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Best-Selling Produce & Low-Stock Watch
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('products')}
              className="text-xs font-semibold text-[#045D2B] hover:underline"
            >
              Catalogue →
            </button>
          </div>

          <div className="space-y-3 text-xs">
            <div>
              <p className="font-semibold text-[#045D2B] mb-1.5">Top Products ({analytics.period})</p>
              {sales.topProducts.length === 0 ? (
                <p className="text-[#4D6254]">No product orders in this period yet.</p>
              ) : (
                <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-lg">
                  {sales.topProducts.slice(0, 3).map((item) => (
                    <button
                      key={item.productId}
                      type="button"
                      onClick={() => item.orderIds.length > 0 && onNavigate('orders', item.orderIds)}
                      className="w-full px-3 py-2 flex justify-between text-left hover:bg-[#F8F7F2]"
                    >
                      <span className="font-medium text-[#18291F] truncate pr-2">
                        {item.productName} ({item.unitsSold})
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-[#045D2B] shrink-0">
                        {formatMwk(item.revenueMwk)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="font-semibold text-[#18291F] mb-1.5">
                Most Viewed &amp; Added ({analytics.period})
              </p>
              {analytics.marketing.topViewedProducts.length === 0 ? (
                <p className="text-[#4D6254]">
                  No storefront product view or basket events recorded in this period yet.
                </p>
              ) : (
                <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-lg">
                  {analytics.marketing.topViewedProducts.slice(0, 3).map((item) => (
                    <div key={item.productId} className="px-3 py-2 flex justify-between">
                      <span className="font-medium text-[#18291F] truncate pr-2">
                        {item.productName}
                      </span>
                      <span className="font-mono text-[#045D2B] shrink-0">
                        {item.views} views · {item.addToCarts} adds
                        {item.enquiries > 0 ? ` · ${item.enquiries} req` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <p className="font-semibold text-[#18291F] mb-1.5">Stock Attention Needed</p>
              {lowStockItems.length === 0 ? (
                <p className="text-[#4D6254]">All published items currently have healthy availability.</p>
              ) : (
                <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-lg">
                  {lowStockItems.slice(0, 3).map((item) => (
                    <div key={item.productId} className="px-3 py-2 flex justify-between">
                      <span className="font-medium text-[#18291F]">{item.productName}</span>
                      <span className="font-mono text-amber-800">
                        {item.stockQuantity !== null ? `${item.stockQuantity} left` : item.availability}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Management Alerts Preview */}
      <div className="rounded-xl border border-[#D8E1D3] bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#D8E1D3] bg-[#EEF2EA]/75 flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Prioritised Farm Alerts
            </h3>
            <p className="text-[11px] text-[#4D6254]">
              Actionable exceptions detected directly from live stock, orders, and zone velocity.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('intelligence')}
            className="text-xs font-semibold text-[#045D2B] hover:underline whitespace-nowrap"
          >
            Open Intelligence Engine →
          </button>
        </div>

        <div className="divide-y divide-[#D8E1D3]">
          {alerts.slice(0, 5).map((alert) => {
            const badge = badgeForAlert(alert.severity);
            const Icon = badge.icon;
            return (
              <div
                key={alert.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${badge.cls}`}>
                      <Icon className="w-3.5 h-3.5" />
                      {badge.label}
                    </span>
                    <span className="text-[#4D6254]">·</span>
                    <p className="text-sm font-semibold text-[#18291F]">{alert.title}</p>
                  </div>
                  <p className="text-xs text-[#4D6254]">{alert.whyItMatters}</p>
                  <p className="text-xs text-[#045D2B] font-medium">
                    Next step: {alert.recommendedAction}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onNavigate(
                      alert.targetSection as AdminSection,
                      alert.relatedOrderIds.length > 0 ? alert.relatedOrderIds : undefined
                    )
                  }
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA] shrink-0 self-start sm:self-center"
                >
                  <span>Inspect</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
