import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Mail,
  MessageCircle,
  PackagePlus,
  Phone,
  Plus,
  Save,
} from 'lucide-react';
import { api, formatMwk } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type {
  AdminRole,
  EnquiryStatus,
  GrowerEnquiry,
  Product,
  SourcingRecord,
} from '../../types';

interface AdminEnquiriesSectionProps {
  enquiries: GrowerEnquiry[];
  sourcingRecords?: SourcingRecord[];
  products?: Product[];
  role?: AdminRole;
  onRefresh: () => Promise<void>;
}

const STATUS_OPTIONS: { value: EnquiryStatus; label: string; labelDe: string }[] = [
  { value: 'new', label: 'New enquiry', labelDe: 'Neue Anfrage' },
  { value: 'under_review', label: 'Under review', labelDe: 'In Prüfung' },
  { value: 'awaiting_customer', label: 'Awaiting customer response', labelDe: 'Wartet auf Kundenantwort' },
  { value: 'accepted', label: 'Accepted', labelDe: 'Angenommen' },
  { value: 'declined', label: 'Declined', labelDe: 'Abgelehnt' },
  { value: 'fulfilled', label: 'Fulfilled', labelDe: 'Erfüllt' },
];

const SOURCING_STATUS_OPTIONS: { value: SourcingRecord['status']; label: string; labelDe: string }[] = [
  { value: 'planned', label: 'Planned', labelDe: 'Geplant' },
  { value: 'sourcing', label: 'Sourcing / Checking', labelDe: 'In Beschaffung' },
  { value: 'ordered', label: 'Ordered', labelDe: 'Bestellt' },
  { value: 'arrived', label: 'Arrived / Stocked', labelDe: 'Eingetroffen' },
  { value: 'cancelled', label: 'Cancelled', labelDe: 'Storniert' },
];

function normalizeStatusFilter(status: EnquiryStatus): EnquiryStatus {
  if (status === 'reviewed') return 'under_review';
  if (status === 'responded') return 'awaiting_customer';
  return status;
}

export function AdminEnquiriesSection({
  enquiries,
  sourcingRecords = [],
  products = [],
  role = 'manager',
  onRefresh,
}: AdminEnquiriesSectionProps) {
  const { lang } = useI18n();
  const isDe = lang === 'de';
  const canSeeCost = role === 'owner' || role === 'manager';
  const canManageSourcing =
    role === 'owner' || role === 'manager' || role === 'operations_staff' || role === 'catalogue_staff';

  const [filter, setFilter] = useState<'all' | EnquiryStatus>('all');
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Internal sourcing record form
  const [sourcingProductId, setSourcingProductId] = useState('');
  const [sourcingProductName, setSourcingProductName] = useState('');
  const [sourcingSupplier, setSourcingSupplier] = useState('');
  const [sourcingQty, setSourcingQty] = useState('');
  const [sourcingUnit, setSourcingUnit] = useState('kg');
  const [sourcingExpected, setSourcingExpected] = useState('');
  const [sourcingEstCost, setSourcingEstCost] = useState('');
  const [sourcingNotes, setSourcingNotes] = useState('');
  const [sourcingSaving, setSourcingSaving] = useState(false);

  const statusLabel = (status: EnquiryStatus): string => {
    const found = STATUS_OPTIONS.find((s) => s.value === status);
    if (found) return isDe ? found.labelDe : found.label;
    if (status === 'reviewed') return isDe ? 'In Prüfung' : 'Under review';
    if (status === 'responded') return isDe ? 'Wartet auf Kundenantwort' : 'Awaiting customer response';
    return isDe ? 'Archiviert' : 'Archived';
  };

  const typeLabel = (type: GrowerEnquiry['type']): string => {
    switch (type) {
      case 'product_request':
        return isDe ? 'Produkt- / Verfügbarkeitsanfrage' : 'Product / Availability Request';
      case 'grower_supply':
        return isDe ? 'Erzeuger-Angebot' : 'Grower Supply';
      case 'partnership':
        return isDe ? 'Großabnahme / Baumschule' : 'Bulk Nursery / Partnership';
      case 'customer_support':
        return isDe ? 'Kundenfrage' : 'Customer Question';
    }
  };

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    map.set('all', enquiries.length);
    for (const enq of enquiries) {
      const norm = normalizeStatusFilter(enq.status);
      map.set(norm, (map.get(norm) || 0) + 1);
    }
    return map;
  }, [enquiries]);

  // Recurring unmet demand aggregation across product requests
  const demandAggregates = useMemo(() => {
    const map = new Map<
      string,
      { topic: string; count: number; latestAt: string; openCount: number; productId?: string }
    >();
    for (const enq of enquiries) {
      if (enq.type !== 'product_request') continue;
      const topic = (enq.productName || enq.produceOrTopic || '').trim();
      if (!topic) continue;
      const key = topic.toLowerCase();
      const norm = normalizeStatusFilter(enq.status);
      const isOpen = norm === 'new' || norm === 'under_review' || norm === 'awaiting_customer';
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        if (isOpen) existing.openCount += 1;
        if (enq.createdAt > existing.latestAt) existing.latestAt = enq.createdAt;
      } else {
        map.set(key, {
          topic,
          count: 1,
          openCount: isOpen ? 1 : 0,
          latestAt: enq.createdAt,
          productId: enq.productId,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count || b.latestAt.localeCompare(a.latestAt));
  }, [enquiries]);

  const filtered = useMemo(() => {
    const sorted = [...enquiries].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (filter === 'all') return sorted;
    return sorted.filter((e) => normalizeStatusFilter(e.status) === filter);
  }, [enquiries, filter]);

  const handleUpdate = async (
    enq: GrowerEnquiry,
    patch: { status?: EnquiryStatus; adminNotes?: string }
  ) => {
    setError('');
    setSavingId(enq.id);
    setSavedId(null);
    try {
      await api.updateEnquiry(enq.id, patch);
      await onRefresh();
      setSavedId(enq.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update enquiry.');
    } finally {
      setSavingId(null);
    }
  };

  const handleCreateSourcing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sourcingProductName.trim() || !sourcingSupplier.trim()) return;
    setSourcingSaving(true);
    setError('');
    try {
      await api.createSourcingRecord({
        productId: sourcingProductId || undefined,
        productName: sourcingProductName.trim(),
        supplierName: sourcingSupplier.trim(),
        targetQuantity: sourcingQty.trim() ? Number(sourcingQty) : null,
        unit: sourcingUnit.trim() || 'kg',
        expectedAvailability: sourcingExpected.trim(),
        ...(canSeeCost && sourcingEstCost.trim()
          ? { estimatedCostMwk: Number(sourcingEstCost) }
          : {}),
        notes: sourcingNotes.trim(),
      });
      setSourcingProductId('');
      setSourcingProductName('');
      setSourcingSupplier('');
      setSourcingQty('');
      setSourcingExpected('');
      setSourcingEstCost('');
      setSourcingNotes('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save sourcing record.');
    } finally {
      setSourcingSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#18291F]">
          {isDe ? 'Produktanfragen, Kundenwünsche & Beschaffung' : 'Product Requests, Customer Enquiries & Sourcing'}
        </h2>
        <p className="text-xs text-[#4D6254]">
          {isDe
            ? 'Verfolgen Sie nicht vorrätige Kundenwünsche, wiederkehrende Nachfrage und interne Lieferantenplanung.'
            : 'Track unavailable-item requests, recurring customer demand, and internal production/sourcing plans.'}
        </p>
      </div>

      {/* Recurring Unmet Demand Aggregation */}
      {demandAggregates.length > 0 && (
        <div className="rounded-2xl border border-[#D8E1D3] bg-white p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#045D2B]">
            <ClipboardList className="w-4 h-4" />
            <span>
              {isDe
                ? 'Wiederkehrende Nachfrage / Gefragte Produkte'
                : 'Recurring Customer Product Demand Summary'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {demandAggregates.slice(0, 8).map((item) => (
              <div
                key={item.topic}
                className="rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] px-3 py-2.5 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[#18291F] truncate">{item.topic}</p>
                  <p className="text-[11px] text-[#4D6254]">
                    {item.openCount > 0
                      ? `${item.openCount} ${isDe ? 'offen' : 'open'}`
                      : isDe
                        ? 'Alle bearbeitet'
                        : 'All handled'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-mono font-semibold text-[#045D2B] px-2 py-0.5 rounded bg-white border border-[#D8E1D3]">
                    {item.count}×
                  </span>
                  {canManageSourcing && (
                    <button
                      type="button"
                      onClick={() => {
                        setSourcingProductId(item.productId || '');
                        setSourcingProductName(item.topic);
                      }}
                      title={isDe ? 'In Beschaffungsplan übernehmen' : 'Plan sourcing'}
                      className="p-1.5 rounded-lg border border-[#D8E1D3] bg-white text-[#045D2B] hover:bg-[#EEF2EA]"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
            filter === 'all'
              ? 'bg-[#045D2B] text-white border-[#045D2B]'
              : 'bg-white text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
          }`}
        >
          {isDe ? 'Alle' : 'All'} ({counts.get('all') || 0})
        </button>
        {STATUS_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setFilter(opt.value)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
              filter === opt.value
                ? 'bg-[#045D2B] text-white border-[#045D2B]'
                : 'bg-white text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
            }`}
          >
            {isDe ? opt.labelDe : opt.label} ({counts.get(opt.value) || 0})
          </button>
        ))}
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[#D8E1D3] bg-white p-8 text-center space-y-1.5">
          <p className="font-display text-lg font-semibold text-[#18291F]">
            {isDe ? 'Keine Anfragen in diesem Status' : 'No enquiries in this status'}
          </p>
          <p className="text-xs text-[#4D6254]">
            {isDe
              ? 'Kundenanfragen für saisonale oder nicht vorrätige Produkte erscheinen hier automatisch.'
              : 'Customer requests for seasonal or custom products will appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((enq) => {
            const noteValue =
              notesDraft[enq.id] !== undefined ? notesDraft[enq.id] : enq.adminNotes || '';
            const phoneDigits = enq.phone.replace(/\D/g, '');
            const replyWa = phoneDigits
              ? `https://wa.me/${phoneDigits}?text=${encodeURIComponent(
                  `Hello ${enq.name}, thank you for your Triple F Permaculture enquiry regarding ${
                    enq.productName || enq.produceOrTopic || 'our produce'
                  }.`
                )}`
              : '';

            return (
              <div
                key={enq.id}
                className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#D8E1D3] pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-[#045D2B]">{typeLabel(enq.type)}</span>
                      <span className="text-[#4D6254]">·</span>
                      <span className="font-mono text-[11px] text-[#4D6254]">
                        {new Date(enq.createdAt).toLocaleString()}
                      </span>
                      {enq.preferredContactMethod && (
                        <>
                          <span className="text-[#4D6254]">·</span>
                          <span className="text-[#18291F] font-medium capitalize">
                            {isDe ? 'Bevorzugt:' : 'Prefers'} {enq.preferredContactMethod}
                          </span>
                        </>
                      )}
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#18291F]">
                      {enq.name}
                      {enq.location ? ` · ${enq.location}` : ''}
                    </h3>
                    {(enq.productName ||
                      enq.produceOrTopic ||
                      enq.estimatedVolume ||
                      enq.requestedQtyText ||
                      enq.preferredTimeframe) && (
                      <p className="text-xs text-[#045D2B] font-medium flex flex-wrap gap-x-2 gap-y-0.5">
                        <span>
                          {isDe ? 'Produkt / Thema:' : 'Product / Topic:'}{' '}
                          {enq.productName || enq.produceOrTopic}
                        </span>
                        {(enq.requestedQtyText || enq.estimatedVolume) && (
                          <span>
                            · {isDe ? 'Menge:' : 'Qty:'} {enq.requestedQtyText || enq.estimatedVolume}
                          </span>
                        )}
                        {enq.preferredTimeframe && (
                          <span>
                            · {isDe ? 'Zeitraum:' : 'Timeframe:'} {enq.preferredTimeframe}
                          </span>
                        )}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      aria-label={`Status for enquiry from ${enq.name}`}
                      value={
                        STATUS_OPTIONS.some((o) => o.value === enq.status)
                          ? enq.status
                          : normalizeStatusFilter(enq.status)
                      }
                      disabled={savingId === enq.id}
                      onChange={(e) =>
                        handleUpdate(enq, { status: e.target.value as EnquiryStatus })
                      }
                      className="px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-semibold text-[#18291F] focus:outline-none focus:border-[#045D2B]"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {isDe ? opt.labelDe : opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <p className="text-sm text-[#18291F] leading-relaxed bg-[#F8F7F2] rounded-xl p-3.5 border border-[#D8E1D3]">
                  {enq.message}
                </p>

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  {enq.phone && (
                    <a
                      href={`tel:${enq.phone}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-white text-[#18291F] hover:bg-[#EEF2EA]"
                    >
                      <Phone className="w-3.5 h-3.5 text-[#045D2B]" />
                      <span>{enq.phone}</span>
                    </a>
                  )}
                  {replyWa && (
                    <a
                      href={replyWa}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0A8830] text-white font-medium hover:bg-[#045D2B]"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>{isDe ? 'Per WhatsApp antworten' : 'Reply via WhatsApp'}</span>
                    </a>
                  )}
                  {enq.email && (
                    <a
                      href={`mailto:${enq.email}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-white text-[#18291F] hover:bg-[#EEF2EA]"
                    >
                      <Mail className="w-3.5 h-3.5 text-[#045D2B]" />
                      <span>{enq.email}</span>
                    </a>
                  )}
                  <span className="text-[#4D6254] ml-auto">
                    {isDe ? 'Aktuell:' : 'Current:'} <strong>{statusLabel(enq.status)}</strong>
                  </span>
                </div>

                {/* Staff / Ueli Internal Notes */}
                <div className="pt-2 border-t border-[#D8E1D3] flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
                  <div className="flex-1">
                    <label className="block text-[11px] font-medium text-[#4D6254] mb-1">
                      {isDe
                        ? 'Interne Notizen (z. B. Erntecheck, Rückruf)'
                        : 'Staff Notes (internal — e.g. seasonal harvest check, follow-up call)'}
                    </label>
                    <input
                      type="text"
                      value={noteValue}
                      onChange={(e) =>
                        setNotesDraft((prev) => ({ ...prev, [enq.id]: e.target.value }))
                      }
                      placeholder={isDe ? 'Interne Notiz hinzufügen...' : 'Add internal note...'}
                      className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs focus:outline-none focus:border-[#045D2B]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={savingId === enq.id}
                    onClick={() => handleUpdate(enq, { adminNotes: noteValue })}
                    className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#045D2B] text-[#045D2B] text-xs font-semibold hover:bg-[#EEF2EA] disabled:opacity-50"
                  >
                    {savedId === enq.id ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{isDe ? 'Gespeichert' : 'Saved'}</span>
                      </>
                    ) : (
                      <>
                        <Save className="w-3.5 h-3.5" />
                        <span>{isDe ? 'Notiz speichern' : 'Save Note'}</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Internal Sourcing & Production Planning (Private — never exposed on storefront) */}
      <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 border-b border-[#D8E1D3] pb-3">
          <div>
            <h3 className="font-display text-lg font-semibold text-[#18291F] flex items-center gap-2">
              <PackagePlus className="w-4 h-4 text-[#045D2B]" />
              <span>
                {isDe
                  ? 'Interne Beschaffung & Produktionsplanung'
                  : 'Internal Sourcing & Production Planning'}
              </span>
            </h3>
            <p className="text-xs text-[#4D6254]">
              {isDe
                ? 'Privat für Ueli und autorisierte Mitarbeiter — Lieferantennamen und Einkaufskosten sind öffentlich nie sichtbar.'
                : 'Private internal ledger — supplier names and estimated costs are never exposed publicly or to non-finance roles.'}
            </p>
          </div>
          <span className="font-mono text-xs text-[#4D6254]">
            {sourcingRecords.length} {isDe ? 'Einträge' : 'records'}
          </span>
        </div>

        {canManageSourcing && (
          <form onSubmit={handleCreateSourcing} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs bg-[#F8F7F2] p-4 rounded-xl border border-[#D8E1D3]">
            <div>
              <label className="block font-medium text-[#18291F] mb-1">
                {isDe ? 'Vorhandenes Produkt (optional)' : 'Link Product (optional)'}
              </label>
              <select
                value={sourcingProductId}
                onChange={(e) => {
                  const id = e.target.value;
                  setSourcingProductId(id);
                  const found = products.find((p) => p.id === id);
                  if (found) {
                    setSourcingProductName(found.name);
                    setSourcingUnit(found.unit);
                  }
                }}
                className="w-full px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white"
              >
                <option value="">{isDe ? 'Eigenes Produkt / Neu' : 'Custom / New Item'}</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-medium text-[#18291F] mb-1">
                {isDe ? 'Produktname *' : 'Item Name *'}
              </label>
              <input
                type="text"
                required
                value={sourcingProductName}
                onChange={(e) => setSourcingProductName(e.target.value)}
                placeholder="e.g. Avocado Seedlings"
                className="w-full px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white"
              />
            </div>
            <div>
              <label className="block font-medium text-[#18291F] mb-1">
                {isDe ? 'Lieferant / Quelle *' : 'Supplier / Farm Plot *'}
              </label>
              <input
                type="text"
                required
                value={sourcingSupplier}
                onChange={(e) => setSourcingSupplier(e.target.value)}
                placeholder="e.g. Airwing Nursery Plot B"
                className="w-full px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block font-medium text-[#18291F] mb-1">
                  {isDe ? 'Zielmenge' : 'Target Qty'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={sourcingQty}
                  onChange={(e) => setSourcingQty(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-[#18291F] mb-1">
                  {isDe ? 'Einheit' : 'Unit'}
                </label>
                <input
                  type="text"
                  value={sourcingUnit}
                  onChange={(e) => setSourcingUnit(e.target.value)}
                  className="w-full px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                />
              </div>
            </div>
            <div>
              <label className="block font-medium text-[#18291F] mb-1">
                {isDe ? 'Erwartet verfügbar' : 'Expected Availability'}
              </label>
              <input
                type="text"
                value={sourcingExpected}
                onChange={(e) => setSourcingExpected(e.target.value)}
                placeholder="e.g. Next Wednesday"
                className="w-full px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white"
              />
            </div>
            {canSeeCost && (
              <div>
                <label className="block font-medium text-[#18291F] mb-1">
                  {isDe ? 'Geschätzte Kosten (MWK)' : 'Est. Cost (MWK — private)'}
                </label>
                <input
                  type="number"
                  min={0}
                  value={sourcingEstCost}
                  onChange={(e) => setSourcingEstCost(e.target.value)}
                  placeholder="Optional"
                  className="w-full px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white font-mono"
                />
              </div>
            )}
            <div className={canSeeCost ? 'lg:col-span-2' : 'lg:col-span-3'}>
              <label className="block font-medium text-[#18291F] mb-1">
                {isDe ? 'Interne Notizen' : 'Notes'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={sourcingNotes}
                  onChange={(e) => setSourcingNotes(e.target.value)}
                  placeholder={isDe ? 'Wachstumsstatus oder Abstimmung...' : 'Batch notes...'}
                  className="flex-1 px-2.5 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                />
                <button
                  type="submit"
                  disabled={sourcingSaving}
                  className="px-4 py-2 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] disabled:opacity-60 shrink-0"
                >
                  {sourcingSaving ? '...' : isDe ? 'Plan speichern' : 'Add Plan'}
                </button>
              </div>
            </div>
          </form>
        )}

        {sourcingRecords.length > 0 ? (
          <div className="overflow-x-auto border border-[#D8E1D3] rounded-xl">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#EEF2EA] text-[#18291F]">
                <tr>
                  <th className="py-2 px-3">{isDe ? 'Produkt' : 'Item'}</th>
                  <th className="py-2 px-3">{isDe ? 'Lieferant / Quelle' : 'Supplier / Source'}</th>
                  <th className="py-2 px-3">{isDe ? 'Menge' : 'Target Qty'}</th>
                  <th className="py-2 px-3">{isDe ? 'Verfügbar ca.' : 'Expected'}</th>
                  {canSeeCost && <th className="py-2 px-3 text-right">{isDe ? 'Kosten (MWK)' : 'Est. Cost'}</th>}
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E1D3]">
                {sourcingRecords.map((rec) => (
                  <tr key={rec.id} className="hover:bg-[#F8F7F2]">
                    <td className="py-2 px-3 font-semibold text-[#18291F]">
                      {rec.productName}
                      {rec.notes && (
                        <p className="text-[11px] font-normal text-[#4D6254]">{rec.notes}</p>
                      )}
                    </td>
                    <td className="py-2 px-3 text-[#4D6254]">{rec.supplierName}</td>
                    <td className="py-2 px-3 font-mono">
                      {rec.targetQuantity !== null && rec.targetQuantity !== undefined
                        ? `${rec.targetQuantity} ${rec.unit || ''}`.trim()
                        : '—'}
                    </td>
                    <td className="py-2 px-3 text-[#4D6254]">{rec.expectedAvailability || '—'}</td>
                    {canSeeCost && (
                      <td className="py-2 px-3 text-right font-mono text-[#045D2B]">
                        {rec.estimatedCostMwk !== null ? formatMwk(rec.estimatedCostMwk) : '—'}
                      </td>
                    )}
                    <td className="py-2 px-3">
                      <select
                        value={rec.status}
                        disabled={!canManageSourcing}
                        onChange={async (e) => {
                          await api.updateSourcingRecord(rec.id, {
                            status: e.target.value as SourcingRecord['status'],
                          });
                          await onRefresh();
                        }}
                        className="px-2 py-1 rounded border border-[#D8E1D3] bg-white text-xs"
                      >
                        {SOURCING_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {isDe ? opt.labelDe : opt.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-xs text-[#4D6254]">
            {isDe
              ? 'Noch keine internen Beschaffungspläne erfasst.'
              : 'No internal sourcing plans recorded yet.'}
          </p>
        )}
      </div>
    </div>
  );
}
