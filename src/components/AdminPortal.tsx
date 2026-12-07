import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  LayoutDashboard,
  LogOut,
  Menu,
  RefreshCw,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Truck,
  Users,
  X,
} from 'lucide-react';
import logoMark from '../assets/brand/logo-triple-f-bildmarke.png';
import { api, getAuthToken, setAuthToken } from '../lib/api';
import { useI18n } from '../lib/i18n';
import type { AdminOverviewPayload, AdminRole, PublicAdminUser, ReportingPeriod } from '../types';
import { LanguageSwitcher } from './LanguageSwitcher';
import { AdminCustomersSection } from './admin/AdminCustomersSection';
import { AdminDeliveriesSection } from './admin/AdminDeliveriesSection';
import { AdminDriverWorkspace } from './admin/AdminDriverWorkspace';
import { AdminEnquiriesSection } from './admin/AdminEnquiriesSection';
import { AdminGrowerWorkspace } from './admin/AdminGrowerWorkspace';
import { AdminInboxSection } from './admin/AdminInboxSection';
import { AdminIntelligenceSection } from './admin/AdminIntelligenceSection';
import { AdminInventorySection } from './admin/AdminInventorySection';
import { AdminLogin } from './admin/AdminLogin';
import { AdminMarketingFinanceSection } from './admin/AdminMarketingFinanceSection';
import { AdminOrdersSection } from './admin/AdminOrdersSection';
import { AdminOverviewSection } from './admin/AdminOverviewSection';
import type { AdminSection } from './admin/AdminOverviewSection';
import { AdminOwnerControlSection } from './admin/AdminOwnerControlSection';
import { AdminProductsSection } from './admin/AdminProductsSection';
import { AdminSalesSection } from './admin/AdminSalesSection';
import { AdminSettingsSection } from './admin/AdminSettingsSection';

interface AdminPortalProps {
  initialSection?: AdminSection;
  onBackToStore: () => void;
  onStorefrontChanged: () => Promise<void>;
}

type WorkspaceKey =
  | 'dashboard'
  | 'orders'
  | 'operations'
  | 'customers'
  | 'delivery'
  | 'insights'
  | 'owner_settings';

type OrdersTab = 'orders' | 'enquiries';
type OperationsTab = 'products' | 'inventory' | 'inbox' | 'grower' | 'copy';
type DeliveryTab = 'deliveries' | 'driver';
type InsightsTab = 'intelligence' | 'sales' | 'marketing' | 'audit';

interface WorkspaceNavItem {
  key: WorkspaceKey;
  label: string;
  icon: typeof LayoutDashboard;
}

const PRIMARY_WORKSPACES: WorkspaceNavItem[] = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'orders', label: 'Orders', icon: ShoppingBag },
  { key: 'operations', label: 'Farm Operations', icon: Sprout },
  { key: 'customers', label: 'Customers', icon: Users },
  { key: 'delivery', label: 'Delivery', icon: Truck },
  { key: 'insights', label: 'Business Insights', icon: BarChart3 },
];

const OWNER_WORKSPACE: WorkspaceNavItem = {
  key: 'owner_settings',
  label: 'Owner Settings',
  icon: ShieldCheck,
};

const ALLOWED_WORKSPACES_BY_ROLE: Record<AdminRole, WorkspaceKey[]> = {
  owner: [
    'dashboard',
    'orders',
    'operations',
    'customers',
    'delivery',
    'insights',
    'owner_settings',
  ],
  manager: ['dashboard', 'orders', 'operations', 'customers', 'delivery', 'insights'],
  operations_staff: ['orders', 'operations', 'delivery'],
  catalogue_staff: ['operations'],
  grower: ['operations'],
  driver: ['delivery'],
  staff: ['orders'],
  operator: [],
};

const ALLOWED_ORDERS_TABS: Record<AdminRole, OrdersTab[]> = {
  owner: ['orders', 'enquiries'],
  manager: ['orders', 'enquiries'],
  operations_staff: ['orders', 'enquiries'],
  catalogue_staff: [],
  grower: [],
  driver: [],
  staff: ['orders', 'enquiries'],
  operator: [],
};

const ALLOWED_OPERATIONS_TABS: Record<AdminRole, OperationsTab[]> = {
  owner: ['products', 'inventory', 'inbox', 'grower', 'copy'],
  manager: ['products', 'inventory', 'inbox', 'grower', 'copy'],
  operations_staff: ['inventory', 'grower'],
  catalogue_staff: ['products', 'inventory', 'inbox', 'grower'],
  grower: ['grower'],
  driver: [],
  staff: [],
  operator: [],
};

const ALLOWED_DELIVERY_TABS: Record<AdminRole, DeliveryTab[]> = {
  owner: ['deliveries', 'driver'],
  manager: ['deliveries', 'driver'],
  operations_staff: ['deliveries', 'driver'],
  catalogue_staff: [],
  grower: [],
  driver: ['driver'],
  staff: [],
  operator: [],
};

const ALLOWED_INSIGHTS_TABS: Record<AdminRole, InsightsTab[]> = {
  owner: ['intelligence', 'sales', 'marketing', 'audit'],
  manager: ['intelligence', 'sales', 'marketing', 'audit'],
  operations_staff: [],
  catalogue_staff: [],
  grower: [],
  driver: [],
  staff: [],
  operator: [],
};

function resolveSectionTarget(section?: AdminSection): {
  workspace: WorkspaceKey;
  ordersTab?: OrdersTab;
  operationsTab?: OperationsTab;
  deliveryTab?: DeliveryTab;
  insightsTab?: InsightsTab;
} {
  switch (section) {
    case 'dashboard':
    case 'overview':
      return { workspace: 'dashboard' };
    case 'orders':
      return { workspace: 'orders', ordersTab: 'orders' };
    case 'enquiries':
      return { workspace: 'orders', ordersTab: 'enquiries' };
    case 'operations':
    case 'products':
      return { workspace: 'operations', operationsTab: 'products' };
    case 'inventory':
      return { workspace: 'operations', operationsTab: 'inventory' };
    case 'inbox':
      return { workspace: 'operations', operationsTab: 'inbox' };
    case 'grower':
      return { workspace: 'operations', operationsTab: 'grower' };
    case 'settings':
      return { workspace: 'operations', operationsTab: 'copy' };
    case 'customers':
      return { workspace: 'customers' };
    case 'delivery':
    case 'deliveries':
      return { workspace: 'delivery', deliveryTab: 'deliveries' };
    case 'driver':
      return { workspace: 'delivery', deliveryTab: 'driver' };
    case 'insights':
    case 'intelligence':
      return { workspace: 'insights', insightsTab: 'intelligence' };
    case 'sales':
      return { workspace: 'insights', insightsTab: 'sales' };
    case 'marketing':
      return { workspace: 'insights', insightsTab: 'marketing' };
    case 'owner_settings':
      return { workspace: 'owner_settings' };
    default:
      return { workspace: 'dashboard' };
  }
}

export function AdminPortal({
  initialSection,
  onBackToStore,
  onStorefrontChanged,
}: AdminPortalProps) {
  const { lang, setLang, t } = useI18n();
  const initialTarget = useMemo(() => resolveSectionTarget(initialSection), [initialSection]);

  const [user, setUser] = useState<PublicAdminUser | null>(null);
  const [period, setPeriod] = useState<ReportingPeriod>('30d');
  const [workspace, setWorkspace] = useState<WorkspaceKey>(initialTarget.workspace);
  const [ordersTab, setOrdersTab] = useState<OrdersTab>(initialTarget.ordersTab || 'orders');
  const [operationsTab, setOperationsTab] = useState<OperationsTab>(
    initialTarget.operationsTab || 'products'
  );
  const [deliveryTab, setDeliveryTab] = useState<DeliveryTab>(
    initialTarget.deliveryTab || 'deliveries'
  );
  const [insightsTab, setInsightsTab] = useState<InsightsTab>(
    initialTarget.insightsTab || 'intelligence'
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [demoMode, setDemoMode] = useState(false);
  const [drilldownOrderIds, setDrilldownOrderIds] = useState<string[] | null>(null);

  const [payload, setPayload] = useState<AdminOverviewPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Auto-prefer German for Ueli when no explicit language has been locked in localStorage
  useEffect(() => {
    if (user && user.name.toLowerCase().includes('ueli') && lang === 'en') {
      try {
        if (!localStorage.getItem('triplef_language_v1')) {
          setLang('de');
        }
      } catch {
        // ignore storage errors
      }
    }
  }, [user, lang, setLang]);

  const applySection = useCallback((target: AdminSection, role?: AdminRole) => {
    const resolved = resolveSectionTarget(target);
    let targetWorkspace = resolved.workspace;
    if (role) {
      const allowedWs = ALLOWED_WORKSPACES_BY_ROLE[role] || ['orders'];
      if (!allowedWs.includes(targetWorkspace)) {
        targetWorkspace = allowedWs[0];
      }
    }
    setWorkspace(targetWorkspace);
    if (resolved.ordersTab) setOrdersTab(resolved.ordersTab);
    if (resolved.operationsTab) setOperationsTab(resolved.operationsTab);
    if (resolved.deliveryTab) setDeliveryTab(resolved.deliveryTab);
    if (resolved.insightsTab) setInsightsTab(resolved.insightsTab);
  }, []);

  useEffect(() => {
    if (initialSection) {
      applySection(initialSection, user?.role);
    }
  }, [initialSection, user?.role, applySection]);

  // Keep selected workspace & sub-tabs inside role permissions
  useEffect(() => {
    if (!user) return;
    const allowedWs = ALLOWED_WORKSPACES_BY_ROLE[user.role] || ['orders'];
    if (!allowedWs.includes(workspace)) {
      setWorkspace(allowedWs[0]);
    }
    const allowedOrders = ALLOWED_ORDERS_TABS[user.role];
    if (allowedOrders.length > 0 && !allowedOrders.includes(ordersTab)) {
      setOrdersTab(allowedOrders[0]);
    }
    const allowedOps = ALLOWED_OPERATIONS_TABS[user.role];
    if (allowedOps.length > 0 && !allowedOps.includes(operationsTab)) {
      setOperationsTab(allowedOps[0]);
    }
    const allowedDel = ALLOWED_DELIVERY_TABS[user.role];
    if (allowedDel.length > 0 && !allowedDel.includes(deliveryTab)) {
      setDeliveryTab(allowedDel[0]);
    }
    const allowedIns = ALLOWED_INSIGHTS_TABS[user.role];
    if (allowedIns.length > 0 && !allowedIns.includes(insightsTab)) {
      setInsightsTab(allowedIns[0]);
    }
  }, [user, workspace, ordersTab, operationsTab, deliveryTab, insightsTab]);

  const loadData = useCallback(async (targetPeriod: ReportingPeriod, isDemo: boolean) => {
    if (!getAuthToken()) return;
    setLoading(true);
    setError('');
    try {
      const res = await api.getAdminOverview(targetPeriod, isDemo);
      setPayload(res);
      if (res.ownerSettings?.allowDemoDatasetToggle === false && isDemo) {
        setDemoMode(false);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load command centre data.';
      setError(msg);
      if (
        msg.toLowerCase().includes('authentication') ||
        msg.toLowerCase().includes('session')
      ) {
        setAuthToken(null);
        setUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      loadData(period, demoMode);
    }
  }, [user, period, demoMode, loadData]);

  const handleRefreshAll = async () => {
    await loadData(period, demoMode);
    await onStorefrontChanged();
  };

  const handleNavigate = (target: AdminSection, orderIds?: string[]) => {
    if (orderIds && orderIds.length > 0) {
      setDrilldownOrderIds(orderIds);
      setWorkspace('orders');
      setOrdersTab('orders');
      return;
    }
    if (target !== 'orders') setDrilldownOrderIds(null);
    applySection(target, user?.role);
  };

  const handleDrilldownOrders = (orderIds: string[]) => {
    setDrilldownOrderIds(orderIds);
    setWorkspace('orders');
    setOrdersTab('orders');
  };

  const handleSignOut = () => {
    api.logout().catch(() => {});
    setAuthToken(null);
    setUser(null);
    setPayload(null);
    setMobileNavOpen(false);
  };

  if (!user || !getAuthToken()) {
    return (
      <AdminLogin
        onSuccess={(authedUser) => {
          setUser(authedUser);
          applySection(initialSection || 'dashboard', authedUser.role);
        }}
        onBackToStore={onBackToStore}
      />
    );
  }

  const allowedWorkspaces = ALLOWED_WORKSPACES_BY_ROLE[user.role] || ['orders'];
  const visiblePrimaryWorkspaces = PRIMARY_WORKSPACES.filter((w) =>
    allowedWorkspaces.includes(w.key)
  );
  const showOwnerWorkspace =
    user.role === 'owner' && allowedWorkspaces.includes('owner_settings');
  const isExecutiveRole = user.role === 'owner' || user.role === 'manager';
  const showDemoToggle =
    isExecutiveRole && payload?.ownerSettings?.allowDemoDatasetToggle !== false;

  const pendingCount = payload?.analytics.overview.pendingCount || 0;
  const pendingEnquiriesCount = payload?.analytics.overview.enquiriesSummary.pendingCount || 0;
  const activeOrdersBadge = pendingCount + pendingEnquiriesCount;

  const workspaceLabel = (key: WorkspaceKey): string =>
    t(`admin.ws.${key}`, key === 'owner_settings' ? OWNER_WORKSPACE.label : PRIMARY_WORKSPACES.find((w) => w.key === key)?.label || key);

  const currentWorkspaceLabel = workspaceLabel(workspace);

  const selectWorkspace = (key: WorkspaceKey) => {
    setWorkspace(key);
    setMobileNavOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F8F7F2] text-[#18291F] flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="lg:w-64 lg:min-h-screen bg-white border-b lg:border-b-0 lg:border-r border-[#D8E1D3] flex flex-col justify-between shrink-0">
        <div className="p-4 space-y-4">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-2.5 pb-3 border-b border-[#D8E1D3]">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={logoMark}
                alt="Triple F Permaculture"
                className="h-9 w-auto object-contain shrink-0"
              />
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold text-[#045D2B] leading-tight truncate">
                  Triple F Market
                </p>
                <p className="text-[11px] text-[#4D6254] truncate">
                  {t('admin.portalTitle', 'Management Portal')}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-label={mobileNavOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="lg:hidden p-2 rounded-lg border border-[#D8E1D3] text-[#045D2B] hover:bg-[#EEF2EA]"
            >
              {mobileNavOpen ? (
                <X className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Primary 6 Workspaces */}
          <nav
            aria-label="Management Workspaces"
            className={`${
              mobileNavOpen ? 'flex' : 'hidden lg:flex'
            } flex-col gap-1`}
          >
            {visiblePrimaryWorkspaces.map((item) => {
              const Icon = item.icon;
              const active = workspace === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => selectWorkspace(item.key)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all min-h-[40px] ${
                    active
                      ? 'bg-[#045D2B] text-white shadow-sm'
                      : 'text-[#4D6254] hover:bg-[#EEF2EA]/70 hover:text-[#18291F]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{workspaceLabel(item.key)}</span>
                  </span>
                  {item.key === 'orders' && activeOrdersBadge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-[#EEF2EA] text-[#045D2B]'
                      }`}
                    >
                      {activeOrdersBadge}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Separated Secondary Owner Control Centre */}
            {showOwnerWorkspace && (
              <div className="pt-3 mt-2 border-t border-[#D8E1D3]">
                <button
                  type="button"
                  onClick={() => selectWorkspace('owner_settings')}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all min-h-[40px] ${
                    workspace === 'owner_settings'
                      ? 'bg-[#18291F] text-white shadow-sm'
                      : 'text-[#045D2B] hover:bg-[#EEF2EA]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2.5 min-w-0">
                    <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{workspaceLabel('owner_settings')}</span>
                  </span>
                </button>
              </div>
            )}
          </nav>

          {/* Compact horizontal quick strip on mobile when drawer closed */}
          {!mobileNavOpen && (
            <div className="flex lg:hidden gap-1.5 overflow-x-auto pb-1">
              {visiblePrimaryWorkspaces.map((item) => {
                const Icon = item.icon;
                const active = workspace === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => selectWorkspace(item.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[36px] ${
                      active
                        ? 'bg-[#045D2B] text-white'
                        : 'bg-[#F8F7F2] border border-[#D8E1D3] text-[#4D6254]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{workspaceLabel(item.key)}</span>
                  </button>
                );
              })}
              {showOwnerWorkspace && (
                <button
                  type="button"
                  onClick={() => selectWorkspace('owner_settings')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 min-h-[36px] ${
                    workspace === 'owner_settings'
                      ? 'bg-[#18291F] text-white'
                      : 'bg-[#F8F7F2] border border-[#D8E1D3] text-[#045D2B]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{workspaceLabel('owner_settings')}</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Account Card & Storefront Return */}
        <div
          className={`${
            mobileNavOpen ? 'block' : 'hidden lg:block'
          } p-4 border-t border-[#D8E1D3] space-y-2.5 text-xs`}
        >
          <div className="rounded-xl bg-[#F8F7F2] border border-[#D8E1D3] p-3">
            <p className="font-semibold text-[#18291F] truncate">{user.name}</p>
            <p className="text-[11px] text-[#045D2B] uppercase font-mono mt-0.5">{user.role}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onBackToStore}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white text-[#18291F] hover:bg-[#EEF2EA] font-semibold min-h-[38px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('admin.returnStore', 'Return to Storefront')}</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white text-red-700 hover:bg-red-50 font-medium min-h-[38px]"
              title={t('admin.signOut', 'Sign Out')}
              aria-label={t('admin.signOut', 'Sign Out')}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#D8E1D3] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#4D6254]">
            <span>Triple F Market</span>
            <span>/</span>
            <span className="font-semibold text-[#045D2B]">{currentWorkspaceLabel}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <LanguageSwitcher compact variant="admin" />

            {showDemoToggle && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EEF2EA]">
                <button
                  type="button"
                  onClick={() => setDemoMode(false)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                    !demoMode
                      ? 'bg-white text-[#045D2B] shadow-sm'
                      : 'text-[#4D6254] hover:text-[#18291F]'
                  }`}
                >
                  {t('admin.liveRecords', 'Live Records')}
                </button>
                <button
                  type="button"
                  onClick={() => setDemoMode(true)}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors ${
                    demoMode
                      ? 'bg-amber-100 text-amber-950 shadow-sm'
                      : 'text-[#4D6254] hover:text-[#18291F]'
                  }`}
                >
                  {t('admin.demoRecords', 'Sample Demo Dataset')}
                </button>
              </div>
            )}

            {isExecutiveRole && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EEF2EA]">
                {(['7d', '30d', '90d', 'all'] as ReportingPeriod[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPeriod(p)}
                    className={`px-2.5 py-1 rounded text-xs font-mono font-semibold uppercase transition-colors ${
                      period === p
                        ? 'bg-white text-[#045D2B] shadow-sm'
                        : 'text-[#4D6254] hover:text-[#18291F]'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={handleRefreshAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-white text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA] disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('admin.refresh', 'Refresh')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-6xl w-full mx-auto">
          {payload?.isDemoMode && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-950">
              <div>
                <p className="font-semibold">
                  Demonstration Dataset Active — Sample data isolated from live Triple F business
                  records
                </p>
                <p className="text-[11px] text-amber-900/90">
                  Live storefront inventory and data/store.json remain untouched. Write edits apply
                  to live records only.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDemoMode(false)}
                className="px-3 py-1.5 rounded-lg bg-amber-900 text-white font-semibold hover:bg-amber-950 shrink-0 self-start sm:self-center"
              >
                Switch to Live Business Data
              </button>
            </div>
          )}

          {error && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              {error}
            </div>
          )}

          {!payload ? (
            <div className="space-y-4 animate-pulse">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((k) => (
                  <div
                    key={k}
                    className="h-24 rounded-xl border border-[#D8E1D3] bg-white/80"
                  />
                ))}
              </div>
              <div className="h-72 rounded-2xl border border-[#D8E1D3] bg-white/80" />
            </div>
          ) : (
            <div key={`${workspace}-${ordersTab}-${operationsTab}-${deliveryTab}-${insightsTab}`} className="animate-workspace-in">
              {/* 1. DASHBOARD */}
              {workspace === 'dashboard' && (
                <AdminOverviewSection
                  analytics={payload.analytics}
                  orders={payload.orders}
                  enquiries={payload.enquiries}
                  products={payload.products}
                  onNavigate={handleNavigate}
                />
              )}

              {/* 2. ORDERS (Orders Ledger + Enquiries & Requests) */}
              {workspace === 'orders' && (
                <div className="space-y-5">
                  {ALLOWED_ORDERS_TABS[user.role].length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-[#D8E1D3] pb-2">
                      <button
                        type="button"
                        onClick={() => setOrdersTab('orders')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                          ordersTab === 'orders'
                            ? 'bg-[#045D2B] text-white'
                            : 'bg-white border border-[#D8E1D3] text-[#4D6254] hover:text-[#18291F]'
                        }`}
                      >
                        {t('admin.tab.orders', 'Orders Ledger')} ({payload.orders.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrdersTab('enquiries')}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                          ordersTab === 'enquiries'
                            ? 'bg-[#045D2B] text-white'
                            : 'bg-white border border-[#D8E1D3] text-[#4D6254] hover:text-[#18291F]'
                        }`}
                      >
                        {t('admin.tab.enquiries', 'Requests & Sourcing')} ({payload.enquiries.length})
                      </button>
                    </div>
                  )}

                  {ordersTab === 'orders' && (
                    <AdminOrdersSection
                      orders={payload.orders}
                      role={user.role}
                      drilldownOrderIds={drilldownOrderIds}
                      onClearDrilldown={() => setDrilldownOrderIds(null)}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                  {ordersTab === 'enquiries' && (
                    <AdminEnquiriesSection
                      enquiries={payload.enquiries}
                      sourcingRecords={payload.sourcingRecords || []}
                      products={payload.products}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                </div>
              )}

              {/* 3. FARM OPERATIONS (Catalogue, Inventory, Farm Inbox, Grower Supply, Storefront Copy) */}
              {workspace === 'operations' && (
                <div className="space-y-5">
                  {ALLOWED_OPERATIONS_TABS[user.role].length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-[#D8E1D3] pb-2">
                      {(
                        [
                          { key: 'products', label: t('admin.tab.products', 'Catalogue & CSV') },
                          { key: 'inventory', label: t('admin.tab.inventory', 'Inventory & Stock') },
                          { key: 'inbox', label: t('admin.tab.inbox', 'Farm Inbox') },
                          { key: 'grower', label: t('admin.tab.grower', 'Grower Supply & Waitlist') },
                          { key: 'copy', label: t('admin.tab.copy', 'Storefront Copy') },
                        ] as { key: OperationsTab; label: string }[]
                      )
                        .filter((tItem) => ALLOWED_OPERATIONS_TABS[user.role].includes(tItem.key))
                        .map((tab) => (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setOperationsTab(tab.key)}
                            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                              operationsTab === tab.key
                                ? 'bg-[#045D2B] text-white'
                                : 'bg-white border border-[#D8E1D3] text-[#4D6254] hover:text-[#18291F]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                    </div>
                  )}

                  {operationsTab === 'products' && (
                    <AdminProductsSection
                      products={payload.products}
                      categories={payload.categories}
                      harvestEditions={payload.harvestEditions || []}
                      productIntelligence={payload.analytics.productIntelligence}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                      onDrilldownOrders={handleDrilldownOrders}
                    />
                  )}
                  {operationsTab === 'inventory' && (
                    <AdminInventorySection
                      inventory={payload.analytics.inventory}
                      products={payload.products}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                  {operationsTab === 'inbox' && (
                    <AdminInboxSection
                      imports={payload.documentImports || []}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                  {operationsTab === 'grower' && (
                    <AdminGrowerWorkspace
                      submissions={payload.growerSubmissions || []}
                      categories={payload.categories}
                      productFollows={payload.productFollows || []}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                  {operationsTab === 'copy' && (
                    <AdminSettingsSection
                      mode="copy"
                      role={user.role}
                      auditLogs={payload.auditLogs}
                      siteContent={payload.siteContent}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                </div>
              )}

              {/* 4. CUSTOMERS */}
              {workspace === 'customers' && (
                <AdminCustomersSection
                  analytics={payload.analytics}
                  feedbacks={payload.feedbacks}
                  role={user.role}
                  customerConsents={payload.customerConsents || []}
                  outreachLogs={payload.outreachLogs || []}
                  onRefresh={handleRefreshAll}
                  onDrilldownOrders={handleDrilldownOrders}
                />
              )}

              {/* 5. DELIVERY (Zones & Windows + Driver Route Stop Sheet) */}
              {workspace === 'delivery' && (
                <div className="space-y-5">
                  {ALLOWED_DELIVERY_TABS[user.role].length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-[#D8E1D3] pb-2">
                      {(
                        [
                          { key: 'deliveries', label: t('admin.tab.deliveries', 'Zones & Dispatch Windows') },
                          { key: 'driver', label: t('admin.tab.driver', 'Driver Route Stop Sheet') },
                        ] as { key: DeliveryTab; label: string }[]
                      )
                        .filter((tItem) => ALLOWED_DELIVERY_TABS[user.role].includes(tItem.key))
                        .map((tab) => (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setDeliveryTab(tab.key)}
                            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                              deliveryTab === tab.key
                                ? 'bg-[#045D2B] text-white'
                                : 'bg-white border border-[#D8E1D3] text-[#4D6254] hover:text-[#18291F]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                    </div>
                  )}

                  {deliveryTab === 'deliveries' && (
                    <AdminDeliveriesSection
                      analytics={payload.analytics}
                      deliveryConfig={payload.deliveryConfig}
                      deliveryWindow={payload.deliveryWindow}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                      onDrilldownOrders={handleDrilldownOrders}
                    />
                  )}
                  {deliveryTab === 'driver' && (
                    <AdminDriverWorkspace
                      deliveries={payload.driverDeliveries || []}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                </div>
              )}

              {/* 6. BUSINESS INSIGHTS (Intelligence & Pulse, Sales, Marketing & Finance, Activity Ledger) */}
              {workspace === 'insights' && (
                <div className="space-y-5">
                  {ALLOWED_INSIGHTS_TABS[user.role].length > 1 && (
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-[#D8E1D3] pb-2">
                      {(
                        [
                          { key: 'intelligence', label: t('admin.tab.intelligence', 'Intelligence & Pulse') },
                          { key: 'sales', label: t('admin.tab.sales', 'Sales Performance') },
                          { key: 'marketing', label: t('admin.tab.marketing', 'Marketing & Finance') },
                          { key: 'audit', label: t('admin.tab.audit', 'Activity Ledger') },
                        ] as { key: InsightsTab; label: string }[]
                      )
                        .filter((tItem) => ALLOWED_INSIGHTS_TABS[user.role].includes(tItem.key))
                        .map((tab) => (
                          <button
                            key={tab.key}
                            type="button"
                            onClick={() => setInsightsTab(tab.key)}
                            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors ${
                              insightsTab === tab.key
                                ? 'bg-[#045D2B] text-white'
                                : 'bg-white border border-[#D8E1D3] text-[#4D6254] hover:text-[#18291F]'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                    </div>
                  )}

                  {insightsTab === 'intelligence' && (
                    <AdminIntelligenceSection
                      analytics={payload.analytics}
                      products={payload.products}
                      productFollows={payload.productFollows || []}
                      intelligenceConfig={payload.intelligenceConfig}
                      isDemoMode={Boolean(payload.isDemoMode)}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                      onNavigate={handleNavigate}
                    />
                  )}
                  {insightsTab === 'sales' && (
                    <AdminSalesSection
                      analytics={payload.analytics}
                      onDrilldownOrders={handleDrilldownOrders}
                    />
                  )}
                  {insightsTab === 'marketing' && (
                    <AdminMarketingFinanceSection
                      analytics={payload.analytics}
                      campaigns={payload.campaigns}
                      expenses={payload.expenses}
                      products={payload.products}
                      role={user.role}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                  {insightsTab === 'audit' && (
                    <AdminSettingsSection
                      mode="audit"
                      role={user.role}
                      auditLogs={payload.auditLogs}
                      siteContent={payload.siteContent}
                      onRefresh={handleRefreshAll}
                    />
                  )}
                </div>
              )}

              {/* OWNER SETTINGS (Strictly Owner-Only Secondary Control Centre) */}
              {workspace === 'owner_settings' && user.role === 'owner' && (
                <AdminOwnerControlSection
                  adminUsers={payload.adminUsers}
                  onRefresh={handleRefreshAll}
                />
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
