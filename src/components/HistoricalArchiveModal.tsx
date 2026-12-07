import { useEffect, useState } from 'react';
import { Archive, Calendar, X } from 'lucide-react';
import { availabilityLabel, formatMwk } from '../lib/api';
import type { HarvestEdition } from '../types';

interface HistoricalArchiveModalProps {
  open: boolean;
  onClose: () => void;
  archivedEditions: HarvestEdition[];
}

export function HistoricalArchiveModal({
  open,
  onClose,
  archivedEditions,
}: HistoricalArchiveModalProps) {
  const [selectedId, setSelectedId] = useState<string>(archivedEditions[0]?.id || '');

  useEffect(() => {
    if (open && archivedEditions.length > 0 && !archivedEditions.some((e) => e.id === selectedId)) {
      setSelectedId(archivedEditions[0].id);
    }
  }, [open, archivedEditions, selectedId]);

  if (!open) return null;

  const selected =
    archivedEditions.find((e) => e.id === selectedId) || archivedEditions[0] || null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#18291F]/55 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="archive-modal-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl bg-[#F8F7F2] rounded-2xl border border-[#D8E1D3] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 bg-white border-b border-[#D8E1D3] flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Archive className="w-5 h-5 text-[#4D6254]" aria-hidden="true" />
            <div>
              <h2
                id="archive-modal-title"
                className="font-display text-lg font-semibold text-[#18291F]"
              >
                Archived Harvest Editions
              </h2>
              <p className="text-xs text-[#4D6254]">
                Historical reference only · Archived lists and prices cannot be ordered
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close harvest archive"
            className="w-10 h-10 rounded-lg flex items-center justify-center text-[#4D6254] hover:bg-[#EEF2EA]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {archivedEditions.length === 0 ? (
            <div className="p-8 text-center bg-white rounded-xl border border-[#D8E1D3] space-y-2">
              <p className="font-display text-lg font-semibold text-[#18291F]">
                No archived editions yet
              </p>
              <p className="text-sm text-[#4D6254] max-w-md mx-auto">
                The current harvest edition is the first published list. When management publishes a new weekly harvest list, previous editions are automatically preserved here for historical reference.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {archivedEditions.map((ed) => {
                  const active = ed.id === selected?.id;
                  return (
                    <button
                      key={ed.id}
                      type="button"
                      onClick={() => setSelectedId(ed.id)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors text-left ${
                        active
                          ? 'bg-[#18291F] text-white border-[#18291F]'
                          : 'bg-white text-[#18291F] border-[#D8E1D3] hover:bg-[#EEF2EA]'
                      }`}
                    >
                      <span className="block font-semibold">{ed.title}</span>
                      <span className={`text-[11px] ${active ? 'text-white/75' : 'text-[#4D6254]'}`}>
                        HISTORICAL · {ed.validFrom}
                      </span>
                    </button>
                  );
                })}
              </div>

              {selected && (
                <div className="rounded-xl border border-[#D8E1D3] bg-white overflow-hidden">
                  <div className="px-5 py-4 bg-[#EEF2EA]/70 border-b border-[#D8E1D3] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-[11px] font-semibold tracking-wider uppercase text-[#4D6254]">
                        HISTORICAL EDITION · ARCHIVED REFERENCE
                      </p>
                      <h3 className="font-display text-lg font-semibold text-[#18291F] mt-0.5">
                        {selected.title}
                      </h3>
                      <p className="text-xs text-[#4D6254] mt-0.5">{selected.marketNote}</p>
                    </div>
                    <div className="text-xs text-[#4D6254] flex items-center gap-1.5 shrink-0">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        Published {selected.publishedAt ? selected.publishedAt.slice(0, 10) : selected.validFrom}
                        {selected.validUntil ? ` · Valid until ${selected.validUntil}` : ''}
                      </span>
                    </div>
                  </div>

                  <div className="divide-y divide-[#D8E1D3]">
                    {selected.items.map((item) => (
                      <div
                        key={item.productId}
                        className="px-5 py-3 flex items-center justify-between gap-4 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#18291F] truncate">
                            {item.productName}
                          </p>
                          <p className="text-[#4D6254]">
                            {item.categoryName} · {item.unit} · {availabilityLabel(item.availability)}
                            {item.onDemand ? ' · On Demand' : ''}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-mono tabular-nums font-semibold text-[#4D6254]">
                            {formatMwk(item.priceMwk)}
                          </p>
                          <p className="text-[10px] text-[#4D6254]">Historical price</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
