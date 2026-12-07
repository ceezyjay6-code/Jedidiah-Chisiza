import { useState } from 'react';
import { AlertTriangle, Boxes, CheckCircle2, Clock } from 'lucide-react';
import { api } from '../../lib/api';
import { useI18n } from '../../lib/i18n';
import type { AdminRole, InventoryIntelligenceRow, Product } from '../../types';

interface AdminInventorySectionProps {
  inventory: InventoryIntelligenceRow[];
  products: Product[];
  role: AdminRole;
  onRefresh: () => Promise<void>;
}

const STALE_DAYS = 14;

function isStaleVerification(lastStockVerifiedAt?: string | null): boolean {
  if (!lastStockVerifiedAt) return true;
  const parsed = Date.parse(lastStockVerifiedAt);
  if (!Number.isFinite(parsed)) return true;
  return Date.now() - parsed > STALE_DAYS * 86_400_000;
}

export function AdminInventorySection({
  inventory,
  products,
  role,
  onRefresh,
}: AdminInventorySectionProps) {
  const { lang, localizeAvailability } = useI18n();
  const isDe = lang === 'de';
  const canEdit =
    role === 'owner' ||
    role === 'manager' ||
    role === 'catalogue_staff' ||
    role === 'operations_staff';
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [stockEdits, setStockEdits] = useState<Record<string, string>>({});
  const [reactivatingRow, setReactivatingRow] = useState<{
    product: Product;
    nextQty: number;
  } | null>(null);
  const [confirmPriceChecked, setConfirmPriceChecked] = useState(true);
  const [error, setError] = useState('');

  const productMap = new Map(products.map((p) => [p.id, p]));

  const lowOrOut = inventory.filter(
    (r) =>
      r.availability === 'out_of_stock' ||
      r.availability === 'low_stock' ||
      r.stockQuantity === 0 ||
      r.demandExceedsSupply
  );

  const staleCount = products.filter((p) => isStaleVerification(p.lastStockVerifiedAt)).length;

  const commitStockSave = async (product: Product, nextQty: number | null) => {
    const nextAvail =
      nextQty === 0
        ? 'out_of_stock'
        : nextQty !== null && nextQty <= (product.lowStockThreshold ?? 3)
          ? 'low_stock'
          : 'available';

    setUpdatingId(product.id);
    setError('');
    try {
      await api.updateProduct(product.id, {
        ...product,
        stockQuantity: nextQty,
        availability: nextAvail,
        lastStockVerifiedAt: new Date().toISOString(),
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update stock.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleQuickStockSave = async (row: InventoryIntelligenceRow) => {
    const product = productMap.get(row.productId);
    if (!product) return;
    const rawVal = stockEdits[row.productId];
    const nextQty =
      rawVal === undefined || rawVal.trim() === '' ? null : Math.max(0, Math.floor(Number(rawVal)));

    const wasOut =
      product.stockQuantity === 0 ||
      product.availability === 'out_of_stock' ||
      product.availability === 'seasonal';
    if (wasOut && nextQty !== null && nextQty > 0) {
      setConfirmPriceChecked(true);
      setReactivatingRow({ product, nextQty });
      return;
    }

    await commitStockSave(product, nextQty);
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-semibold text-[#1A2E22]">
          {isDe ? 'Lager & Nachschubplanung' : 'Inventory & Replenishment Planning'}
        </h2>
        <p className="text-xs text-[#526658]">
          {isDe
            ? 'Bestandsmengen, 30-Tage-Absatz, veraltete Bestandsprüfungen und Nullbestand-Schutz.'
            : 'Stock levels, 30-day harvest velocity, stale-stock checks, and zero-stock safety guards.'}
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
          <p className="text-xs text-[#526658]">
            {isDe ? 'Überwachte Artikel' : 'Published SKUs Tracked'}
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#1A2E22] mt-1">
            {inventory.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
          <p className="text-xs text-[#526658]">
            {isDe ? 'Knapp / Ausverkauft' : 'Low / Out of Stock'}
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-amber-700 mt-1">
            {lowOrOut.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
          <p className="text-xs text-[#526658]">
            {isDe ? 'Nachfrage > Bestand' : 'Demand Exceeds Supply'}
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-red-700 mt-1">
            {inventory.filter((r) => r.demandExceedsSupply).length}
          </p>
        </div>
        <div className="rounded-xl border border-[#DCE3D7] bg-white p-4">
          <p className="text-xs text-[#526658]">
            {isDe ? 'Bestandsprüfung fällig (>14 Tage)' : 'Needs Stock Check (>14d)'}
          </p>
          <p className="font-mono tabular-nums text-2xl font-semibold text-[#076633] mt-1">
            {staleCount}
          </p>
        </div>
      </div>

      {error && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}

      {reactivatingRow && (
        <div className="rounded-2xl border border-[#078A2F]/40 bg-[#EFF2EC] p-4 space-y-3 text-xs">
          <p className="font-semibold text-[#1A2E22] flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-[#076633]" />
            <span>
              {isDe
                ? `Wiederaktivierung bestätigen: "${reactivatingRow.product.name}" → ${reactivatingRow.nextQty} Stück`
                : `Confirm Restock Reactivation: "${reactivatingRow.product.name}" → ${reactivatingRow.nextQty} units`}
            </span>
          </p>
          <label className="flex items-center gap-2 text-[#1A2E22] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmPriceChecked}
              onChange={(e) => setConfirmPriceChecked(e.target.checked)}
              className="accent-[#076633]"
            />
            <span>
              {isDe
                ? `Aktuellen Preis (${reactivatingRow.product.priceMwk} MWK / ${reactivatingRow.product.unit}) und Shop-Sichtbarkeit bestätigt.`
                : `Verified current selling price (${reactivatingRow.product.priceMwk} MWK / ${reactivatingRow.product.unit}) before reopening stock.`}
            </span>
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!confirmPriceChecked || updatingId === reactivatingRow.product.id}
              onClick={async () => {
                const target = reactivatingRow;
                setReactivatingRow(null);
                await commitStockSave(target.product, target.nextQty);
              }}
              className="px-3.5 py-1.5 rounded-lg bg-[#078A2F] text-white font-semibold hover:bg-[#076633] disabled:opacity-50"
            >
              {isDe ? 'Bestätigen & Freigeben' : 'Confirm & Reactivate'}
            </button>
            <button
              type="button"
              onClick={() => setReactivatingRow(null)}
              className="px-3.5 py-1.5 rounded-lg border border-[#DCE3D7] bg-white text-[#526658]"
            >
              {isDe ? 'Abbrechen' : 'Cancel'}
            </button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-[#DCE3D7] bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE3D7] bg-[#EFF2EC]/70 flex items-center gap-2">
          <Boxes className="w-4 h-4 text-[#076633]" />
          <h3 className="font-display text-base font-semibold text-[#1A2E22]">
            {isDe
              ? 'Bestandsgeschwindigkeit & Ernte-Nachschub'
              : 'Stock Velocity & Harvest Replenishment Table'}
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-[#F8F7F3] text-[#526658] border-b border-[#DCE3D7]">
              <tr>
                <th className="py-2.5 px-4">{isDe ? 'Produkt' : 'Product'}</th>
                <th className="py-2.5 px-4">{isDe ? 'Status' : 'Availability'}</th>
                <th className="py-2.5 px-4 text-right">{isDe ? 'Bestand' : 'Stock'}</th>
                <th className="py-2.5 px-4 text-right">{isDe ? '30T Verk.' : '30d Sold'}</th>
                <th className="py-2.5 px-4 text-right">{isDe ? 'Tage' : 'Days Left'}</th>
                <th className="py-2.5 px-4">{isDe ? 'Prüfstatus' : 'Verified'}</th>
                <th className="py-2.5 px-4">{isDe ? 'Nachschub-Hinweis' : 'Replenishment Guidance'}</th>
                {canEdit && (
                  <th className="py-2.5 px-4 text-right">{isDe ? 'Bestand setzen' : 'Adjust Stock'}</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE3D7]">
              {inventory.map((row) => {
                const product = productMap.get(row.productId);
                const stale = product ? isStaleVerification(product.lastStockVerifiedAt) : true;
                const editVal =
                  stockEdits[row.productId] ??
                  (row.stockQuantity !== null ? String(row.stockQuantity) : '');
                const availInfo = product
                  ? localizeAvailability(product)
                  : { label: row.availability, code: 'in_stock' as const };

                return (
                  <tr
                    key={row.productId}
                    className={`hover:bg-[#F8F7F3] ${
                      row.stockQuantity === 0 ? 'bg-red-50/40' : ''
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-[#1A2E22] inline-flex items-center gap-1.5">
                        {row.productName}
                        {row.demandExceedsSupply && (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                        )}
                      </p>
                      <p className="text-[11px] text-[#526658]">{row.categoryName}</p>
                    </td>
                    <td className="py-2.5 px-4 font-medium text-[#1A2E22]">
                      {availInfo.label}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {row.stockQuantity !== null
                        ? row.stockQuantity
                        : isDe
                          ? 'Unbegrenzt'
                          : 'Untracked'}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">{row.unitsSold30d}</td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {row.estimatedDaysRemaining !== null
                        ? `${row.estimatedDaysRemaining}d`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 text-[11px]">
                      {stale ? (
                        <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                          <Clock className="w-3 h-3" />
                          <span>{isDe ? 'Prüfen' : 'Verify'}</span>
                        </span>
                      ) : (
                        <span className="text-[#076633] font-medium">
                          {new Date(product!.lastStockVerifiedAt!).toLocaleDateString()}
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-[#526658] max-w-xs">
                      {row.suggestedReplenishmentQty !== null ? (
                        <span className="font-semibold text-[#076633] mr-1">
                          +{row.suggestedReplenishmentQty} units:
                        </span>
                      ) : null}
                      {row.replenishmentNote}
                    </td>
                    {canEdit && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            placeholder={isDe ? 'Menge' : 'Qty'}
                            value={editVal}
                            onChange={(e) =>
                              setStockEdits((prev) => ({
                                ...prev,
                                [row.productId]: e.target.value,
                              }))
                            }
                            className="w-16 px-2 py-1 rounded border border-[#DCE3D7] bg-white font-mono text-xs"
                          />
                          <button
                            type="button"
                            disabled={updatingId === row.productId}
                            onClick={() => handleQuickStockSave(row)}
                            className="px-2.5 py-1 rounded bg-[#078A2F] text-white font-semibold hover:bg-[#076633] disabled:opacity-60"
                          >
                            {updatingId === row.productId ? '...' : isDe ? 'Setzen' : 'Set'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
