import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  Check,
  Download,
  Edit2,
  Eye,
  FileSpreadsheet,
  Plus,
  Save,
  Search,
  Sparkles,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, availabilityLabel, formatMwk } from '../../lib/api';
import { downloadCsv } from '../../lib/csv';
import { useI18n } from '../../lib/i18n';
import type {
  AdminRole,
  AvailabilityStatus,
  HarvestEdition,
  HarvestEditionItem,
  Product,
  ProductCategory,
  ProductIntelligenceRow,
  ProductKind,
} from '../../types';
import { ResilientImage } from '../ResilientImage';

interface AdminProductsSectionProps {
  products: Product[];
  categories: ProductCategory[];
  harvestEditions: HarvestEdition[];
  productIntelligence: ProductIntelligenceRow[];
  role: AdminRole;
  onRefresh: () => Promise<void>;
  onDrilldownOrders: (orderIds: string[]) => void;
}

const PRODUCT_KIND_OPTIONS: { value: ProductKind; label: string }[] = [
  { value: 'vegetable', label: 'Orchard & Garden · Vegetable' },
  { value: 'fruit', label: 'Orchard & Garden · Fruit' },
  { value: 'herb', label: 'Orchard & Garden · Fresh Herb' },
  { value: 'poultry', label: 'The Stables · Poultry' },
  { value: 'egg', label: 'The Stables · Fresh Eggs' },
  { value: 'seedling', label: 'The Nursery · Seedlings & Trees' },
  { value: 'preserve', label: 'Farm Pantry · Juices & Preserves' },
];

const QUICK_FARM_PHOTOS: { label: string; url: string }[] = [
  { label: 'Garden Vegetables', url: '/assets/aistudio/1795672067788_1abe3687.jpg' },
  { label: 'Orchard Papaya', url: '/assets/aistudio/1795672593578_ebfe4036.jpg' },
  { label: 'Passion Juice', url: '/assets/aistudio/1795672785966_0c263b4b.jpg' },
  { label: 'Tree Tomato Jam', url: '/assets/aistudio/1795671834635_95b73d9d.jpg' },
  { label: 'Farm Eggs', url: '/assets/aistudio/1795672739289_e08efe2b.jpg' },
  { label: 'Free-Range Turkeys', url: '/assets/aistudio/1795672766963_a632e36a.jpg' },
  { label: 'Citrus Seedlings', url: '/assets/aistudio/1795672238411_b2ea177a.jpg' },
];

interface BulkRowDraft {
  id: string;
  priceMwk: string;
  unit: string;
  availability: AvailabilityStatus;
  stockQuantity: string;
  published: boolean;
  onDemand: boolean;
  foodBoxEligible: boolean;
  isNewArrival: boolean;
  featured: boolean;
  seasonal: boolean;
}

interface EditionItemDraft {
  included: boolean;
  productId: string;
  productName: string;
  categoryName: string;
  productKind: ProductKind;
  unit: string;
  priceMwk: string;
  availability: AvailabilityStatus;
  onDemand: boolean;
  foodBoxEligible: boolean;
  isNewArrival: boolean;
}

export function AdminProductsSection({
  products,
  categories,
  harvestEditions,
  productIntelligence,
  role,
  onRefresh,
  onDrilldownOrders,
}: AdminProductsSectionProps) {
  const { lang, localizeAvailability, t } = useI18n();
  const isDe = lang === 'de';
  const canEdit = role === 'owner' || role === 'manager' || role === 'catalogue_staff';
  const canSeeCost = role === 'owner' || role === 'manager';
  const [subTab, setSubTab] = useState<
    'catalogue' | 'bulk' | 'editions' | 'intelligence' | 'categories'
  >('catalogue');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [creating, setCreating] = useState(false);

  // Single Product modal form state
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [productKind, setProductKind] = useState<ProductKind>('vegetable');
  const [priceMwk, setPriceMwk] = useState('');
  const [unitCostMwk, setUnitCostMwk] = useState('');
  const [unit, setUnit] = useState('Per kg');
  const [description, setDescription] = useState('');
  const [growingNotes, setGrowingNotes] = useState('');
  const [orderingConditions, setOrderingConditions] = useState('');
  const [aliasesInput, setAliasesInput] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [additionalImagesInput, setAdditionalImagesInput] = useState('');
  const [availability, setAvailability] = useState<AvailabilityStatus>('available');
  const [stockQuantity, setStockQuantity] = useState('');
  const [featured, setFeatured] = useState(false);
  const [seasonal, setSeasonal] = useState(false);
  const [onDemand, setOnDemand] = useState(false);
  const [foodBoxEligible, setFoodBoxEligible] = useState(true);
  const [isNewArrival, setIsNewArrival] = useState(false);
  const [published, setPublished] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState('');

  // CSV Import/Export modal state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvText, setCsvText] = useState('');
  const [csvPreview, setCsvPreview] = useState<Awaited<ReturnType<typeof api.importProductsCsv>> | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [csvError, setCsvError] = useState('');

  // Bulk editor state
  const [bulkSearch, setBulkSearch] = useState('');
  const [bulkCategoryFilter, setBulkCategoryFilter] = useState('all');
  const [bulkRows, setBulkRows] = useState<Record<string, BulkRowDraft>>({});
  const [bulkSaving, setBulkSaving] = useState(false);

  // Edition builder state
  const [edTitle, setEdTitle] = useState('');
  const [edCode, setEdCode] = useState(() => new Date().toISOString().slice(0, 10));
  const [edValidFrom, setEdValidFrom] = useState(() => new Date().toISOString().slice(0, 10));
  const [edValidUntil, setEdValidUntil] = useState('');
  const [edMarketNote, setEdMarketNote] = useState(
    'Wednesday Lilongwe Food Boxes · Airwing Farm Gate Collection'
  );
  const [edCutoffNote, setEdCutoffNote] = useState('Order until Tuesday 16:00 CAT');
  const [edPublishNow, setEdPublishNow] = useState(true);
  const [edSyncLive, setEdSyncLive] = useState(true);
  const [edShowPreview, setEdShowPreview] = useState(false);
  const [edItems, setEdItems] = useState<EditionItemDraft[]>([]);
  const [edSaving, setEdSaving] = useState(false);
  const [inspectedEditionId, setInspectedEditionId] = useState<string>('');

  // Category form state
  const [newCatName, setNewCatName] = useState('');
  const [newCatDesc, setNewCatDesc] = useState('');
  const [catSaving, setCatSaving] = useState(false);

  const categoryMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name])),
    [categories]
  );

  // Sync bulk draft rows whenever products list refreshes
  useEffect(() => {
    const next: Record<string, BulkRowDraft> = {};
    for (const p of products) {
      next[p.id] = {
        id: p.id,
        priceMwk: String(p.priceMwk),
        unit: p.unit,
        availability: p.availability,
        stockQuantity: p.stockQuantity !== null ? String(p.stockQuantity) : '',
        published: p.published,
        onDemand: Boolean(p.onDemand),
        foodBoxEligible: p.foodBoxEligible !== false,
        isNewArrival: Boolean(p.isNewArrival),
        featured: p.featured,
        seasonal: p.seasonal,
      };
    }
    setBulkRows(next);
  }, [products]);

  // Sync edition draft items whenever products refresh
  useEffect(() => {
    setEdItems(
      products.map((p) => ({
        included: p.published,
        productId: p.id,
        productName: p.name,
        categoryName: categoryMap.get(p.categoryId) || p.categoryId,
        productKind: p.productKind || 'vegetable',
        unit: p.unit,
        priceMwk: String(p.priceMwk),
        availability: p.availability,
        onDemand: Boolean(p.onDemand),
        foodBoxEligible: p.foodBoxEligible !== false,
        isNewArrival: Boolean(p.isNewArrival),
      }))
    );
  }, [products, categoryMap]);

  const activeEdition = useMemo(
    () => harvestEditions.find((e) => e.status === 'active') || null,
    [harvestEditions]
  );

  const inspectedEdition = useMemo(
    () =>
      harvestEditions.find((e) => e.id === inspectedEditionId) ||
      harvestEditions.find((e) => e.status === 'archived') ||
      null,
    [harvestEditions, inspectedEditionId]
  );

  const bulkFilteredProducts = useMemo(() => {
    const q = bulkSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (bulkCategoryFilter !== 'all' && p.categoryId !== bulkCategoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q) ||
        (p.aliases || []).join(' ').toLowerCase().includes(q)
      );
    });
  }, [products, bulkSearch, bulkCategoryFilter]);

  const dirtyBulkCount = useMemo(() => {
    let count = 0;
    for (const p of products) {
      const row = bulkRows[p.id];
      if (!row) continue;
      const origStock = p.stockQuantity !== null ? String(p.stockQuantity) : '';
      if (
        row.priceMwk !== String(p.priceMwk) ||
        row.unit !== p.unit ||
        row.availability !== p.availability ||
        row.stockQuantity !== origStock ||
        row.published !== p.published ||
        row.onDemand !== Boolean(p.onDemand) ||
        row.foodBoxEligible !== (p.foodBoxEligible !== false) ||
        row.isNewArrival !== Boolean(p.isNewArrival) ||
        row.featured !== p.featured ||
        row.seasonal !== p.seasonal
      ) {
        count += 1;
      }
    }
    return count;
  }, [products, bulkRows]);

  const showSuccessBanner = (msg: string) => {
    setBannerSuccess(msg);
    setTimeout(() => {
      setBannerSuccess((prev) => (prev === msg ? '' : prev));
    }, 3600);
  };

  const openCreateModal = () => {
    setEditingProduct(null);
    setCreating(true);
    setName('');
    setCategoryId(categories[0]?.id || '');
    setProductKind('vegetable');
    setPriceMwk('');
    setUnitCostMwk('');
    setUnit('Per kg');
    setDescription('');
    setGrowingNotes('');
    setOrderingConditions('');
    setAliasesInput('');
    setImageUrl('/assets/aistudio/1795672067788_1abe3687.jpg');
    setAdditionalImagesInput('');
    setAvailability('available');
    setStockQuantity('');
    setFeatured(false);
    setSeasonal(false);
    setOnDemand(false);
    setFoodBoxEligible(true);
    setIsNewArrival(true);
    setPublished(true);
    setError('');
  };

  const openEditModal = (p: Product) => {
    setCreating(false);
    setEditingProduct(p);
    setName(p.name);
    setCategoryId(p.categoryId);
    setProductKind(p.productKind || 'vegetable');
    setPriceMwk(String(p.priceMwk));
    setUnitCostMwk(p.unitCostMwk !== null && p.unitCostMwk !== undefined ? String(p.unitCostMwk) : '');
    setUnit(p.unit);
    setDescription(p.description);
    setGrowingNotes(p.growingNotes);
    setOrderingConditions(p.orderingConditions || '');
    setAliasesInput((p.aliases || []).join(', '));
    setImageUrl(p.imageUrl);
    setAdditionalImagesInput((p.additionalImages || []).join(', '));
    setAvailability(p.availability);
    setStockQuantity(p.stockQuantity !== null ? String(p.stockQuantity) : '');
    setFeatured(p.featured);
    setSeasonal(p.seasonal);
    setOnDemand(Boolean(p.onDemand));
    setFoodBoxEligible(p.foodBoxEligible !== false);
    setIsNewArrival(Boolean(p.isNewArrival));
    setPublished(p.published);
    setError('');
  };

  const closeModal = () => {
    setCreating(false);
    setEditingProduct(null);
  };

  const handleImageUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      setUploading(true);
      setError('');
      try {
        const res = await api.uploadImage(reader.result);
        setImageUrl(res.imageUrl);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Image upload failed.');
      } finally {
        setUploading(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveProduct = async () => {
    const parsedStock = stockQuantity.trim() === '' ? null : Number(stockQuantity);
    if (parsedStock === 0 && (availability === 'available' || availability === 'low_stock')) {
      setError(
        isDe
          ? 'Artikel mit Bestand 0 dürfen nicht als vorrätig oder begrenzt markiert werden.'
          : 'Zero-stock products cannot be saved as In Stock or Limited Stock.'
      );
      return;
    }
    setSaving(true);
    setError('');
    try {
      const aliases = aliasesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const additionalImages = additionalImagesInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload: Partial<Product> = {
        name: name.trim(),
        categoryId,
        productKind,
        priceMwk: Number(priceMwk),
        ...(canSeeCost
          ? { unitCostMwk: unitCostMwk.trim() === '' ? null : Number(unitCostMwk) }
          : {}),
        unit: unit.trim() || 'Per unit',
        description: description.trim(),
        growingNotes: growingNotes.trim(),
        orderingConditions: orderingConditions.trim(),
        aliases,
        imageUrl: imageUrl.trim(),
        additionalImages,
        availability,
        stockQuantity: parsedStock,
        featured,
        seasonal,
        onDemand,
        foodBoxEligible,
        isNewArrival,
        published,
      };
      if (editingProduct) {
        await api.updateProduct(editingProduct.id, payload);
        showSuccessBanner(`Saved changes to "${payload.name}".`);
      } else {
        await api.createProduct(payload);
        showSuccessBanner(`Added "${payload.name}" to the harvest catalogue.`);
      }
      await onRefresh();
      closeModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleExportMasterCsv = () => {
    const rows = products.map((p) => [
      p.id,
      p.name,
      p.categoryId,
      p.priceMwk,
      p.unit,
      p.availability,
      p.stockQuantity ?? '',
      p.published ? 'true' : 'false',
      p.onDemand ? 'true' : 'false',
      p.imageUrl,
      p.description,
    ]);
    downloadCsv(
      `triple-f-master-catalogue-${new Date().toISOString().slice(0, 10)}.csv`,
      [
        'id',
        'name',
        'categoryId',
        'priceMwk',
        'unit',
        'availability',
        'stockQuantity',
        'published',
        'onDemand',
        'imageUrl',
        'description',
      ],
      rows
    );
  };

  const handlePreviewCsv = async () => {
    setCsvError('');
    setCsvPreview(null);
    setCsvBusy(true);
    try {
      const preview = await api.importProductsCsv(csvText, 'preview');
      setCsvPreview(preview);
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'CSV preview failed.');
    } finally {
      setCsvBusy(false);
    }
  };

  const handleCommitCsv = async () => {
    setCsvError('');
    setCsvBusy(true);
    try {
      const committed = await api.importProductsCsv(csvText, 'commit');
      await onRefresh();
      setCsvModalOpen(false);
      setCsvText('');
      setCsvPreview(null);
      showSuccessBanner(
        isDe
          ? `CSV-Import übernommen: ${committed.summary.creates} neu, ${committed.summary.updates} aktualisiert.`
          : `CSV import committed: ${committed.summary.creates} created, ${committed.summary.updates} updated.`
      );
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'CSV commit failed.');
    } finally {
      setCsvBusy(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    try {
      await api.deleteProduct(p.id);
      await onRefresh();
      showSuccessBanner(`Removed "${p.name}".`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete product.');
    }
  };

  const updateBulkRow = (id: string, patch: Partial<BulkRowDraft>) => {
    setBulkRows((prev) => {
      const existing = prev[id];
      if (!existing) return prev;
      return { ...prev, [id]: { ...existing, ...patch } };
    });
  };

  const handleSaveBulk = async () => {
    setBulkSaving(true);
    setError('');
    try {
      const updates = Object.values(bulkRows).map((row) => ({
        id: row.id,
        priceMwk: Math.max(1, Math.round(Number(row.priceMwk) || 0)),
        unit: row.unit.trim() || 'Per unit',
        availability: row.availability,
        stockQuantity: row.stockQuantity.trim() === '' ? null : Math.max(0, Math.floor(Number(row.stockQuantity) || 0)),
        published: row.published,
        onDemand: row.onDemand,
        foodBoxEligible: row.foodBoxEligible,
        isNewArrival: row.isNewArrival,
        featured: row.featured,
        seasonal: row.seasonal,
      }));
      const res = await api.bulkUpdateProducts(updates);
      await onRefresh();
      showSuccessBanner(`Updated ${res.updatedCount} harvest products simultaneously.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save bulk updates.');
    } finally {
      setBulkSaving(false);
    }
  };

  const handleCreateEdition = async () => {
    if (!edTitle.trim()) {
      setError('Enter a Weekly Harvest Edition title before saving.');
      return;
    }
    const selectedItems = edItems.filter((item) => item.included);
    if (selectedItems.length === 0) {
      setError('Include at least one product in this harvest edition.');
      return;
    }
    setEdSaving(true);
    setError('');
    try {
      const itemsPayload: Partial<HarvestEditionItem>[] = selectedItems.map((item) => ({
        productId: item.productId,
        unit: item.unit,
        priceMwk: Math.max(1, Math.round(Number(item.priceMwk) || 0)),
        availability: item.availability,
        onDemand: item.onDemand,
        foodBoxEligible: item.foodBoxEligible,
        isNewArrival: item.isNewArrival,
      }));
      const res = await api.createHarvestEdition({
        title: edTitle.trim(),
        editionCode: edCode.trim() || new Date().toISOString().slice(0, 10),
        validFrom: edValidFrom.trim() || new Date().toISOString().slice(0, 10),
        validUntil: edValidUntil.trim(),
        marketNote: edMarketNote.trim(),
        orderCutoffNote: edCutoffNote.trim(),
        publishImmediately: edPublishNow,
        syncToLiveCatalogue: edSyncLive,
        items: itemsPayload,
      });
      setEdTitle('');
      setInspectedEditionId(res.edition.id);
      await onRefresh();
      showSuccessBanner(
        edPublishNow
          ? `Published "${res.edition.title}" as current harvest and archived prior active list.`
          : `Saved draft edition "${res.edition.title}".`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create harvest edition.');
    } finally {
      setEdSaving(false);
    }
  };

  const handlePublishDraftEdition = async (edition: HarvestEdition) => {
    setError('');
    try {
      await api.updateHarvestEdition(edition.id, {
        status: 'active',
        syncToLiveCatalogue: true,
      });
      await onRefresh();
      showSuccessBanner(`Published "${edition.title}" as the live weekly harvest.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish draft edition.');
    }
  };

  const handleCreateCategory = async () => {
    if (!newCatName.trim()) return;
    setCatSaving(true);
    try {
      await api.createCategory({ name: newCatName.trim(), description: newCatDesc.trim() });
      setNewCatName('');
      setNewCatDesc('');
      await onRefresh();
      showSuccessBanner('Created new produce category.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create category.');
    } finally {
      setCatSaving(false);
    }
  };

  const handleToggleCategory = async (cat: ProductCategory) => {
    try {
      await api.updateCategory(cat.id, {
        name: cat.name,
        description: cat.description,
        active: !cat.active,
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update category.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-semibold text-[#18291F]">
            {isDe ? 'Sortiment, Preise & CSV-Verwaltung' : 'Master Inventory & Catalogue Studio'}
          </h2>
          <p className="text-xs text-[#4D6254]">
            {isDe
              ? 'Verwalten Sie wöchentliche Erntelisten, CSV-Import/Export, Nullbestand-Schutz und Produktfotos.'
              : 'Manage master products, weekly harvest lists, CSV import/export, zero-stock protection, and image history.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportMasterCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#D8E1D3] bg-white text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{t('admin.csv.exportBtn')}</span>
          </button>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => {
                  setCsvError('');
                  setCsvPreview(null);
                  setCsvModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-[#045D2B] bg-white text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA]"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{isDe ? 'CSV Import' : 'Import CSV'}</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0A8830] text-white text-xs font-semibold hover:bg-[#045D2B]"
              >
                <Plus className="w-4 h-4" />
                <span>{isDe ? 'Produkt hinzufügen' : 'Add Product'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {bannerSuccess && (
        <div className="rounded-xl border border-[#0A8830]/35 bg-[#EEF2EA] px-4 py-2.5 text-xs text-[#045D2B] font-medium flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            {bannerSuccess}
          </span>
          <button
            type="button"
            onClick={() => setBannerSuccess('')}
            className="text-[#4D6254] hover:text-[#18291F]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {error && !creating && !editingProduct && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-700 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button type="button" onClick={() => setError('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#EEF2EA] w-fit max-w-full overflow-x-auto">
        {[
          { key: 'catalogue', label: `${isDe ? 'Sortiment' : 'Catalogue'} (${products.length})` },
          { key: 'bulk', label: isDe ? 'Tabellen-Editor' : 'Bulk Harvest Editor' },
          {
            key: 'editions',
            label: `${isDe ? 'Wochenlisten' : 'Weekly Editions'} (${harvestEditions.length})`,
          },
          { key: 'intelligence', label: isDe ? 'Leistungsanalyse' : 'Performance Intelligence' },
          { key: 'categories', label: `${isDe ? 'Kategorien' : 'Categories'} (${categories.length})` },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setSubTab(tab.key as typeof subTab)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              subTab === tab.key
                ? 'bg-white text-[#045D2B] shadow-sm'
                : 'text-[#4D6254] hover:text-[#18291F]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: INDIVIDUAL PRODUCT CATALOGUE */}
      {subTab === 'catalogue' && (
        <div className="rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#EEF2EA] text-[#18291F] font-semibold">
                <tr>
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4">Department / Kind</th>
                  <th className="py-2.5 px-4 text-right">Price</th>
                  {canSeeCost && <th className="py-2.5 px-4 text-right">Unit Cost</th>}
                  <th className="py-2.5 px-4">Availability</th>
                  <th className="py-2.5 px-4">Flags</th>
                  <th className="py-2.5 px-4">Status</th>
                  {canEdit && <th className="py-2.5 px-4 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E1D3]">
                {products.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F8F7F2]">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-2.5">
                        <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#EEF2EA] shrink-0">
                          <ResilientImage
                            src={p.imageUrl}
                            alt={p.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <p className="font-semibold text-[#18291F]">{p.name}</p>
                          <p className="text-[11px] text-[#4D6254]">{p.unit}</p>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-[#4D6254]">
                      <p>{categoryMap.get(p.categoryId) || p.categoryId}</p>
                      <p className="text-[10px] font-mono uppercase text-[#045D2B]">
                        {p.productKind || 'vegetable'}
                      </p>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#045D2B]">
                      {formatMwk(p.priceMwk)}
                    </td>
                    {canSeeCost && (
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#4D6254]">
                        {p.unitCostMwk !== null && p.unitCostMwk !== undefined
                          ? formatMwk(p.unitCostMwk)
                          : 'Not set'}
                      </td>
                    )}
                    <td className="py-2.5 px-4">
                      <p className="font-semibold text-[#18291F]">{localizeAvailability(p).label}</p>
                      {p.stockQuantity !== null && (
                        <p className="text-[11px] font-mono text-[#4D6254]">
                          Qty: {p.stockQuantity}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-[#4D6254]">
                      <div className="flex flex-wrap gap-1">
                        {p.foodBoxEligible !== false && (
                          <span className="px-1.5 py-0.5 rounded bg-[#EEF2EA] text-[#045D2B]">
                            Box
                          </span>
                        )}
                        {p.onDemand && (
                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                            On demand
                          </span>
                        )}
                        {p.isNewArrival && (
                          <span className="px-1.5 py-0.5 rounded bg-[#88BE10]/20 text-[#045D2B]">
                            New
                          </span>
                        )}
                        {p.featured && (
                          <span className="px-1.5 py-0.5 rounded bg-[#F8F7F2] border border-[#D8E1D3]">
                            Featured
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-4">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                          p.published
                            ? 'bg-[#EEF2EA] text-[#045D2B]'
                            : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {p.published ? 'Published' : 'Hidden'}
                      </span>
                    </td>
                    {canEdit && (
                      <td className="py-2.5 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          className="p-1.5 rounded-lg text-[#045D2B] hover:bg-[#EEF2EA] mr-1"
                          title="Edit product"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteProduct(p)}
                          className="p-1.5 rounded-lg text-red-700 hover:bg-red-50"
                          title="Delete product"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: BULK SPREADSHEET HARVEST EDITOR */}
      {subTab === 'bulk' && (
        <div className="rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden space-y-0">
          <div className="p-4 bg-[#EEF2EA]/75 border-b border-[#D8E1D3] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Table2 className="w-4 h-4 text-[#045D2B]" />
              <div>
                <p className="text-xs font-semibold text-[#18291F]">
                  Bulk Weekly Price & Availability Spreadsheet
                </p>
                <p className="text-[11px] text-[#4D6254]">
                  Adjust multiple MWK prices, units, stock, and harvest flags, then save once.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#4D6254] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={bulkSearch}
                  onChange={(e) => setBulkSearch(e.target.value)}
                  placeholder="Filter rows..."
                  className="pl-8 pr-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-white text-xs min-h-[36px]"
                />
              </div>

              <select
                value={bulkCategoryFilter}
                onChange={(e) => setBulkCategoryFilter(e.target.value)}
                className="px-2.5 py-1.5 rounded-lg border border-[#D8E1D3] bg-white text-xs min-h-[36px]"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              {canEdit && (
                <button
                  type="button"
                  disabled={bulkSaving}
                  onClick={handleSaveBulk}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-[#0A8830] text-white text-xs font-semibold hover:bg-[#045D2B] disabled:opacity-60 min-h-[36px]"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>
                    {bulkSaving
                      ? 'Saving...'
                      : dirtyBulkCount > 0
                        ? `Save All Changes (${dirtyBulkCount} edited)`
                        : 'Save All Changes'}
                  </span>
                </button>
              )}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8F7F2] text-[#4D6254] border-b border-[#D8E1D3]">
                <tr>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">Price (MWK)</th>
                  <th className="py-2.5 px-3">Selling Unit</th>
                  <th className="py-2.5 px-3">Availability</th>
                  <th className="py-2.5 px-3">Stock Qty</th>
                  <th className="py-2.5 px-2 text-center">Live</th>
                  <th className="py-2.5 px-2 text-center">Box</th>
                  <th className="py-2.5 px-2 text-center">On Demand</th>
                  <th className="py-2.5 px-2 text-center">New</th>
                  <th className="py-2.5 px-2 text-center">Featured</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E1D3]">
                {bulkFilteredProducts.map((p) => {
                  const row = bulkRows[p.id];
                  if (!row) return null;
                  return (
                    <tr key={p.id} className="hover:bg-[#F8F7F2]/70">
                      <td className="py-2 px-3 font-medium text-[#18291F] whitespace-nowrap">
                        {p.name}
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={1}
                          disabled={!canEdit}
                          value={row.priceMwk}
                          onChange={(e) => updateBulkRow(p.id, { priceMwk: e.target.value })}
                          className="w-24 px-2 py-1 rounded border border-[#D8E1D3] bg-white font-mono text-xs"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="text"
                          disabled={!canEdit}
                          value={row.unit}
                          onChange={(e) => updateBulkRow(p.id, { unit: e.target.value })}
                          className="w-36 px-2 py-1 rounded border border-[#D8E1D3] bg-white text-xs"
                        />
                      </td>
                      <td className="py-2 px-3">
                        <select
                          disabled={!canEdit}
                          value={row.availability}
                          onChange={(e) =>
                            updateBulkRow(p.id, {
                              availability: e.target.value as AvailabilityStatus,
                            })
                          }
                          className="px-2 py-1 rounded border border-[#D8E1D3] bg-white text-xs"
                        >
                          <option value="available">In Stock</option>
                          <option value="seasonal">Seasonal</option>
                          <option value="low_stock">Limited</option>
                          <option value="out_of_stock">Out of Stock</option>
                        </select>
                      </td>
                      <td className="py-2 px-3">
                        <input
                          type="number"
                          min={0}
                          disabled={!canEdit}
                          placeholder="—"
                          value={row.stockQuantity}
                          onChange={(e) => updateBulkRow(p.id, { stockQuantity: e.target.value })}
                          className="w-16 px-2 py-1 rounded border border-[#D8E1D3] bg-white font-mono text-xs"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={row.published}
                          onChange={(e) => updateBulkRow(p.id, { published: e.target.checked })}
                          className="accent-[#045D2B]"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={row.foodBoxEligible}
                          onChange={(e) =>
                            updateBulkRow(p.id, { foodBoxEligible: e.target.checked })
                          }
                          className="accent-[#045D2B]"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={row.onDemand}
                          onChange={(e) => updateBulkRow(p.id, { onDemand: e.target.checked })}
                          className="accent-[#045D2B]"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={row.isNewArrival}
                          onChange={(e) => updateBulkRow(p.id, { isNewArrival: e.target.checked })}
                          className="accent-[#045D2B]"
                        />
                      </td>
                      <td className="py-2 px-2 text-center">
                        <input
                          type="checkbox"
                          disabled={!canEdit}
                          checked={row.featured}
                          onChange={(e) => updateBulkRow(p.id, { featured: e.target.checked })}
                          className="accent-[#045D2B]"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: WEEKLY HARVEST EDITIONS & ARCHIVE */}
      {subTab === 'editions' && (
        <div className="space-y-6">
          {/* Active Edition Summary */}
          {activeEdition && (
            <div className="rounded-2xl border border-[#0A8830]/40 bg-[#EEF2EA] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-mono uppercase text-[#045D2B] font-semibold">
                  <Calendar className="w-4 h-4" />
                  <span>CURRENTLY LIVE HARVEST EDITION · {activeEdition.editionCode}</span>
                </div>
                <h3 className="font-display text-xl font-semibold text-[#18291F]">
                  {activeEdition.title}
                </h3>
                <p className="text-xs text-[#4D6254]">
                  {activeEdition.items.length} listed products · {activeEdition.marketNote} ·{' '}
                  {activeEdition.orderCutoffNote}
                </p>
              </div>
              <div className="text-xs text-[#4D6254] font-mono">
                Published{' '}
                {activeEdition.publishedAt
                  ? new Date(activeEdition.publishedAt).toLocaleDateString('en-GB', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '—'}
              </div>
            </div>
          )}

          {/* Create New Weekly Edition */}
          {canEdit && (
            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#D8E1D3] pb-3">
                <div>
                  <h3 className="font-display text-lg font-semibold text-[#18291F]">
                    Publish New Weekly Harvest List
                  </h3>
                  <p className="text-xs text-[#4D6254]">
                    Publishing immediately archives the current edition as read-only history while keeping historical prices intact.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEdShowPreview((p) => !p)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] text-xs font-semibold text-[#045D2B] hover:bg-[#EEF2EA]"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{edShowPreview ? 'Hide Customer Preview' : 'Preview Customer View'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                <div className="sm:col-span-2 lg:col-span-1">
                  <label className="block font-medium text-[#18291F] mb-1">Edition Title</label>
                  <input
                    type="text"
                    value={edTitle}
                    onChange={(e) => setEdTitle(e.target.value)}
                    placeholder="e.g. Early December Harvest List"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Edition Code</label>
                  <input
                    type="text"
                    value={edCode}
                    onChange={(e) => setEdCode(e.target.value)}
                    placeholder="2026-W49"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Valid From</label>
                  <input
                    type="date"
                    value={edValidFrom}
                    onChange={(e) => setEdValidFrom(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">
                    Valid Until (optional)
                  </label>
                  <input
                    type="date"
                    value={edValidUntil}
                    onChange={(e) => setEdValidUntil(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2] font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Market Note</label>
                  <input
                    type="text"
                    value={edMarketNote}
                    onChange={(e) => setEdMarketNote(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Order Cutoff Note</label>
                  <input
                    type="text"
                    value={edCutoffNote}
                    onChange={(e) => setEdCutoffNote(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-4 text-xs">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={edPublishNow}
                    onChange={(e) => setEdPublishNow(e.target.checked)}
                    className="accent-[#045D2B]"
                  />
                  <span>Publish immediately (archive current active edition)</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={edSyncLive}
                    onChange={(e) => setEdSyncLive(e.target.checked)}
                    className="accent-[#045D2B]"
                  />
                  <span>Sync edited prices, availability & New badges to live storefront</span>
                </label>
              </div>

              {edShowPreview ? (
                <div className="rounded-xl border border-[#D8E1D3] bg-[#F8F7F2] p-4 space-y-3">
                  <p className="text-xs font-mono uppercase text-[#045D2B] font-semibold">
                    PREVIEW · {edTitle || 'Untitled Harvest Edition'} ({edCode})
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {edItems
                      .filter((i) => i.included)
                      .map((item) => (
                        <div
                          key={item.productId}
                          className="rounded-lg border border-[#D8E1D3] bg-white p-3 text-xs flex items-center justify-between gap-2"
                        >
                          <div>
                            <p className="font-semibold text-[#18291F]">
                              {item.productName}
                              {item.isNewArrival && (
                                <span className="ml-1.5 text-[10px] font-mono text-[#045D2B]">
                                  · NEW
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-[#4D6254]">
                              {availabilityLabel(item.availability)} · {item.unit}
                            </p>
                          </div>
                          <span className="font-mono font-semibold text-[#045D2B]">
                            {formatMwk(Number(item.priceMwk) || 0)}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>
              ) : (
                <div className="border border-[#D8E1D3] rounded-xl overflow-x-auto max-h-80 overflow-y-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-[#EEF2EA] text-[#18291F] sticky top-0">
                      <tr>
                        <th className="py-2 px-3">Include</th>
                        <th className="py-2 px-3">Product</th>
                        <th className="py-2 px-3">Edition Price</th>
                        <th className="py-2 px-3">Availability</th>
                        <th className="py-2 px-3 text-center">Food Box</th>
                        <th className="py-2 px-3 text-center">New Arrival</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#D8E1D3]">
                      {edItems.map((item, idx) => (
                        <tr key={item.productId} className="hover:bg-[#F8F7F2]">
                          <td className="py-2 px-3">
                            <input
                              type="checkbox"
                              checked={item.included}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setEdItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, included: checked } : row
                                  )
                                );
                              }}
                              className="accent-[#045D2B]"
                            />
                          </td>
                          <td className="py-2 px-3 font-medium text-[#18291F]">
                            {item.productName}
                            <span className="text-[11px] text-[#4D6254] ml-1.5">({item.unit})</span>
                          </td>
                          <td className="py-2 px-3">
                            <input
                              type="number"
                              min={1}
                              value={item.priceMwk}
                              onChange={(e) => {
                                const val = e.target.value;
                                setEdItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, priceMwk: val } : row
                                  )
                                );
                              }}
                              className="w-24 px-2 py-1 rounded border border-[#D8E1D3] bg-white font-mono"
                            />
                          </td>
                          <td className="py-2 px-3">
                            <select
                              value={item.availability}
                              onChange={(e) => {
                                const val = e.target.value as AvailabilityStatus;
                                setEdItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, availability: val } : row
                                  )
                                );
                              }}
                              className="px-2 py-1 rounded border border-[#D8E1D3] bg-white"
                            >
                              <option value="available">In Stock</option>
                              <option value="seasonal">Seasonal</option>
                              <option value="low_stock">Limited</option>
                              <option value="out_of_stock">Out of Stock</option>
                            </select>
                          </td>
                          <td className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={item.foodBoxEligible}
                              onChange={(e) => {
                                const val = e.target.checked;
                                setEdItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, foodBoxEligible: val } : row
                                  )
                                );
                              }}
                              className="accent-[#045D2B]"
                            />
                          </td>
                          <td className="py-2 px-3 text-center">
                            <input
                              type="checkbox"
                              checked={item.isNewArrival}
                              onChange={(e) => {
                                const val = e.target.checked;
                                setEdItems((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, isNewArrival: val } : row
                                  )
                                );
                              }}
                              className="accent-[#045D2B]"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={edSaving}
                  onClick={handleCreateEdition}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0A8830] text-white text-xs font-semibold hover:bg-[#045D2B] disabled:opacity-60"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {edSaving
                      ? 'Saving Edition...'
                      : edPublishNow
                        ? 'Publish Harvest Edition Now'
                        : 'Save Draft Edition'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* Edition History & Archive Viewer */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 rounded-2xl border border-[#D8E1D3] bg-white p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#18291F]">
                <Archive className="w-4 h-4 text-[#045D2B]" />
                <span>Editions Ledger (Active, Draft & Historical Archive)</span>
              </div>
              <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-xl">
                {harvestEditions.map((ed) => (
                  <div
                    key={ed.id}
                    className={`p-3 text-xs flex items-start justify-between gap-2 ${
                      inspectedEdition?.id === ed.id ? 'bg-[#EEF2EA]/70' : 'bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setInspectedEditionId(ed.id)}
                      className="text-left flex-1 min-w-0"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-1.5 py-0.5 rounded font-mono text-[10px] uppercase font-semibold ${
                            ed.status === 'active'
                              ? 'bg-[#045D2B] text-white'
                              : ed.status === 'draft'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-[#EEF2EA] text-[#4D6254]'
                          }`}
                        >
                          {ed.status}
                        </span>
                        <span className="font-mono text-[11px] text-[#4D6254]">
                          {ed.editionCode}
                        </span>
                      </div>
                      <p className="font-semibold text-[#18291F] mt-1 truncate">{ed.title}</p>
                      <p className="text-[11px] text-[#4D6254]">
                        {ed.items.length} products · {ed.validFrom || 'No date'}
                      </p>
                    </button>

                    {canEdit && ed.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => handlePublishDraftEdition(ed)}
                        className="px-2.5 py-1.5 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] shrink-0"
                      >
                        Publish
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-7 rounded-2xl border border-[#D8E1D3] bg-white p-4 space-y-3">
              {inspectedEdition ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D8E1D3] pb-2.5">
                    <div>
                      <p className="text-[11px] font-mono uppercase text-[#4D6254]">
                        {inspectedEdition.status === 'archived'
                          ? 'HISTORICAL SNAPSHOT · READ-ONLY ARCHIVE'
                          : `${inspectedEdition.status.toUpperCase()} EDITION`}
                      </p>
                      <h4 className="font-display text-base font-semibold text-[#18291F]">
                        {inspectedEdition.title}
                      </h4>
                    </div>
                    <span className="text-[11px] font-mono text-[#4D6254]">
                      {inspectedEdition.items.length} items
                    </span>
                  </div>

                  <div className="overflow-x-auto max-h-72 overflow-y-auto border border-[#D8E1D3] rounded-xl">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#F8F7F2] text-[#4D6254] sticky top-0">
                        <tr>
                          <th className="py-2 px-3">Product</th>
                          <th className="py-2 px-3">Unit</th>
                          <th className="py-2 px-3">Availability</th>
                          <th className="py-2 px-3 text-right">Snapshot Price</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#D8E1D3]">
                        {inspectedEdition.items.map((item) => (
                          <tr key={item.productId}>
                            <td className="py-2 px-3 font-medium text-[#18291F]">
                              {item.productName}
                            </td>
                            <td className="py-2 px-3 text-[#4D6254]">{item.unit}</td>
                            <td className="py-2 px-3 text-[#4D6254]">
                              {availabilityLabel(item.availability)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-semibold text-[#045D2B]">
                              {formatMwk(item.priceMwk)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className="py-10 text-center text-xs text-[#4D6254]">
                  Select any edition on the left to inspect its frozen price and harvest snapshot.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PERFORMANCE INTELLIGENCE */}
      {subTab === 'intelligence' && (
        <div className="rounded-2xl border border-[#D8E1D3] bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#D8E1D3] bg-[#EEF2EA]/70 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#045D2B]" />
            <p className="text-xs font-semibold text-[#18291F]">
              Product Opportunity Ranking, Velocity & Verified Margin (Margins shown only where unit cost is recorded)
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F8F7F2] text-[#4D6254] border-b border-[#D8E1D3]">
                <tr>
                  <th className="py-2.5 px-4">Product</th>
                  <th className="py-2.5 px-4 text-right">Units Sold</th>
                  <th className="py-2.5 px-4 text-right">Revenue</th>
                  <th className="py-2.5 px-4 text-right">Velocity/Day</th>
                  <th className="py-2.5 px-4 text-right">Repeat %</th>
                  <th className="py-2.5 px-4">Trend</th>
                  <th className="py-2.5 px-4 text-right">Verified Margin</th>
                  <th className="py-2.5 px-4">Opportunity Signal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D8E1D3]">
                {productIntelligence.map((row) => (
                  <tr key={row.productId} className="hover:bg-[#F8F7F2]">
                    <td className="py-2.5 px-4">
                      <button
                        type="button"
                        disabled={row.orderIds.length === 0}
                        onClick={() => row.orderIds.length > 0 && onDrilldownOrders(row.orderIds)}
                        className="font-semibold text-[#18291F] hover:text-[#045D2B] text-left disabled:cursor-default"
                      >
                        {row.productName}
                      </button>
                      <p className="text-[11px] text-[#4D6254]">{row.categoryName}</p>
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">{row.unitsSold}</td>
                    <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#045D2B]">
                      {formatMwk(row.revenueMwk)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {row.salesVelocityPerDay}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {row.repeatPurchaseRatePct !== null ? `${row.repeatPurchaseRatePct}%` : '—'}
                    </td>
                    <td className="py-2.5 px-4">{row.demandTrendLabel}</td>
                    <td className="py-2.5 px-4 text-right font-mono">
                      {row.verifiedGrossMarginPct !== null
                        ? `${row.verifiedGrossMarginPct}%`
                        : 'No cost'}
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-[#4D6254] max-w-xs">
                      <span className="font-mono font-semibold text-[#045D2B] mr-1.5">
                        [{row.opportunityScore}]
                      </span>
                      {row.opportunityReason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 5: CATEGORIES */}
      {subTab === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3">
            <h3 className="font-display text-base font-semibold text-[#18291F]">
              Active & Archived Categories
            </h3>
            <div className="divide-y divide-[#D8E1D3] border border-[#D8E1D3] rounded-xl">
              {categories.map((cat) => (
                <div key={cat.id} className="p-3 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#18291F]">{cat.name}</p>
                    <p className="text-[11px] text-[#4D6254]">{cat.description}</p>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => handleToggleCategory(cat)}
                      className={`px-2.5 py-1 rounded-lg font-semibold ${
                        cat.active
                          ? 'bg-[#EEF2EA] text-[#045D2B]'
                          : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {cat.active ? 'Active' : 'Inactive'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {canEdit && (
            <div className="rounded-2xl border border-[#D8E1D3] bg-white p-5 space-y-3 h-fit">
              <h3 className="font-display text-base font-semibold text-[#18291F]">
                Add Produce Category
              </h3>
              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Category Name</label>
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="e.g. Farm Preserves & Honey"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Description</label>
                  <input
                    type="text"
                    value={newCatDesc}
                    onChange={(e) => setNewCatDesc(e.target.value)}
                    placeholder="Short category summary"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-[#F8F7F2]"
                  />
                </div>
                <button
                  type="button"
                  disabled={catSaving || !newCatName.trim()}
                  onClick={handleCreateCategory}
                  className="px-4 py-2 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] disabled:opacity-60"
                >
                  {catSaving ? 'Creating...' : 'Create Category'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {(creating || editingProduct) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18291F]/50 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F8F7F2] border border-[#D8E1D3] rounded-2xl max-w-2xl w-full max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-[#D8E1D3] px-5 py-4 flex items-center justify-between z-10">
              <h3 className="font-display text-lg font-semibold text-[#045D2B]">
                {editingProduct ? `Edit "${editingProduct.name}"` : 'Add New Harvest Product'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="p-2 rounded-lg text-[#4D6254] hover:bg-[#EEF2EA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-medium text-[#18291F] mb-1">Product Name</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Category</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#18291F] mb-1">
                    Editorial Department (Product Kind)
                  </label>
                  <select
                    value={productKind}
                    onChange={(e) => setProductKind(e.target.value as ProductKind)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  >
                    {PRODUCT_KIND_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Selling Unit</label>
                  <input
                    type="text"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="Per kg / 1L Bottle / Tray (30 eggs)"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#18291F] mb-1">
                    Selling Price (MWK)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={priceMwk}
                    onChange={(e) => setPriceMwk(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white font-mono"
                  />
                </div>

                {canSeeCost && (
                  <div>
                    <label className="block font-medium text-[#18291F] mb-1">
                      Unit Cost (MWK — optional)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={unitCostMwk}
                      onChange={(e) => setUnitCostMwk(e.target.value)}
                      placeholder="Leave blank if unknown"
                      className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white font-mono"
                    />
                  </div>
                )}

                <div>
                  <label className="block font-medium text-[#18291F] mb-1">Availability</label>
                  <select
                    value={availability}
                    onChange={(e) => setAvailability(e.target.value as AvailabilityStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  >
                    <option value="available">In Stock</option>
                    <option value="seasonal">Seasonal Harvest</option>
                    <option value="low_stock">Limited Stock</option>
                    <option value="out_of_stock">Out of Stock</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-[#18291F] mb-1">
                    Tracked Stock Quantity (optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={stockQuantity}
                    onChange={(e) => setStockQuantity(e.target.value)}
                    placeholder="Unlimited if blank"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white font-mono"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#18291F] mb-1">
                    Search Aliases (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={aliasesInput}
                    onChange={(e) => setAliasesInput(e.target.value)}
                    placeholder="e.g. dhania, cilantro"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#18291F] mb-1">
                  {isDe ? 'Produktfoto' : 'Product Photo'}
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="text"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  />
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white font-semibold text-[#045D2B] cursor-pointer hover:bg-[#EEF2EA]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploading ? '...' : isDe ? 'Hochladen' : 'Upload'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleImageUpload(file);
                      }}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {QUICK_FARM_PHOTOS.map((preset) => (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => setImageUrl(preset.url)}
                      className={`px-2 py-1 rounded text-[11px] border ${
                        imageUrl === preset.url
                          ? 'border-[#045D2B] bg-[#EEF2EA] text-[#045D2B] font-semibold'
                          : 'border-[#D8E1D3] bg-white text-[#4D6254]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {editingProduct?.imageHistory && editingProduct.imageHistory.length > 0 && (
                  <div className="mt-2.5 p-2.5 rounded-lg border border-[#D8E1D3] bg-white space-y-1.5">
                    <p className="text-[11px] font-semibold text-[#4D6254]">
                      {isDe
                        ? 'Gespeicherte Foto-Historie (klicken zum Wiederherstellen):'
                        : 'Saved Image History (click to restore):'}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {editingProduct.imageHistory.map((entry, idx) => {
                        const oldUrl = typeof entry === 'string' ? entry : entry.url;
                        return (
                          <button
                            key={`${oldUrl}-${idx}`}
                            type="button"
                            onClick={() => setImageUrl(oldUrl)}
                            className="inline-flex items-center gap-1.5 px-2 py-1 rounded border border-[#D8E1D3] bg-[#F8F7F2] text-[10px] hover:border-[#045D2B]"
                          >
                            <img src={oldUrl} alt="" className="w-5 h-5 rounded object-cover" />
                            <span className="truncate max-w-[140px]">{oldUrl.split('/').pop()}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="mt-2">
                  <label className="block font-medium text-[#18291F] mb-1">
                    {isDe
                      ? 'Zusätzliche Galerie-Bilder (Kommagetrennte URLs, optional)'
                      : 'Additional Gallery Image URLs (comma-separated, optional)'}
                  </label>
                  <input
                    type="text"
                    value={additionalImagesInput}
                    onChange={(e) => setAdditionalImagesInput(e.target.value)}
                    placeholder="/assets/aistudio/..."
                    className="w-full px-3 py-1.5 rounded-lg border border-[#D8E1D3] bg-white font-mono text-[11px]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#18291F] mb-1">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">
                    Growing / Harvest Notes
                  </label>
                  <input
                    type="text"
                    value={growingNotes}
                    onChange={(e) => setGrowingNotes(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#18291F] mb-1">
                    Ordering Conditions (optional)
                  </label>
                  <input
                    type="text"
                    value={orderingConditions}
                    onChange={(e) => setOrderingConditions(e.target.value)}
                    placeholder="e.g. Prepared to order · Confirm weight on dispatch"
                    className="w-full px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-x-5 gap-y-2.5 pt-1">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={published}
                    onChange={(e) => setPublished(e.target.checked)}
                    className="accent-[#045D2B]"
                  />
                  <span>Published to Storefront</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={foodBoxEligible}
                    onChange={(e) => setFoodBoxEligible(e.target.checked)}
                    className="accent-[#045D2B]"
                  />
                  <span>Food-Box Eligible</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={onDemand}
                    onChange={(e) => setOnDemand(e.target.checked)}
                    className="accent-[#045D2B]"
                  />
                  <span>Available on Demand</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={isNewArrival}
                    onChange={(e) => setIsNewArrival(e.target.checked)}
                    className="accent-[#045D2B]"
                  />
                  <span>New Arrival</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={featured}
                    onChange={(e) => setFeatured(e.target.checked)}
                    className="accent-[#045D2B]"
                  />
                  <span>Featured Spotlight</span>
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={seasonal}
                    onChange={(e) => setSeasonal(e.target.checked)}
                    className="accent-[#045D2B]"
                  />
                  <span>Seasonal Crop</span>
                </label>
              </div>

              {error && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 rounded-lg border border-[#D8E1D3] text-[#4D6254] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSaveProduct}
                  className="px-4 py-2 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* CSV Import Validation & Commit Modal */}
      {csvModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#18291F]/55 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F8F7F2] border border-[#D8E1D3] rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-[#D8E1D3] px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#045D2B]">
                  {t('admin.csv.title')}
                </h3>
                <p className="text-xs text-[#4D6254]">
                  {isDe
                    ? 'Vorschau prüft Duplikate, ungültige Preise, Nullbestand-Regeln und bewahrt Produktbilder.'
                    : 'Preview checks duplicates, pricing, zero-stock safety, and preserves image links.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="p-2 rounded-lg text-[#4D6254] hover:bg-[#EEF2EA]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#D8E1D3] bg-white font-semibold text-[#045D2B] cursor-pointer hover:bg-[#EEF2EA]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isDe ? 'CSV-Datei laden' : 'Load .csv file'}</span>
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          setCsvText(reader.result);
                          setCsvPreview(null);
                        }
                      };
                      reader.readAsText(file);
                    }}
                  />
                </label>
                <span className="font-mono text-[11px] text-[#4D6254]">
                  Headers: id, name, categoryId, priceMwk, unit, availability, stockQuantity, published
                </span>
              </div>

              <textarea
                rows={7}
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setCsvPreview(null);
                }}
                placeholder={'name,categoryId,priceMwk,unit,availability,stockQuantity,published\nOrganic Carrots,cat-vegetables,2900,Per kg,available,12,true'}
                className="w-full px-3 py-2.5 rounded-xl border border-[#D8E1D3] bg-white font-mono text-[11px]"
              />

              {csvError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  {csvError}
                </p>
              )}

              {csvPreview && (
                <div className="space-y-3 rounded-xl border border-[#D8E1D3] bg-white p-4">
                  <div className="flex flex-wrap items-center gap-3 font-semibold">
                    <span className="text-[#18291F]">Rows: {csvPreview.summary.total}</span>
                    <span className="text-[#0A8830]">Create: {csvPreview.summary.creates}</span>
                    <span className="text-[#045D2B]">Update: {csvPreview.summary.updates}</span>
                    <span className={csvPreview.summary.errors > 0 ? 'text-red-700' : 'text-[#4D6254]'}>
                      Errors: {csvPreview.summary.errors}
                    </span>
                  </div>

                  {csvPreview.rows && csvPreview.rows.length > 0 && (
                    <div className="max-h-56 overflow-y-auto border border-[#D8E1D3] rounded-lg">
                      <table className="w-full text-left text-[11px] border-collapse">
                        <thead className="bg-[#EEF2EA] sticky top-0">
                          <tr>
                            <th className="py-1.5 px-2">Line</th>
                            <th className="py-1.5 px-2">Action</th>
                            <th className="py-1.5 px-2">Product</th>
                            <th className="py-1.5 px-2 text-right">Price</th>
                            <th className="py-1.5 px-2">Status / Issues</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#D8E1D3]">
                          {csvPreview.rows.map((r) => (
                            <tr
                              key={r.line}
                              className={r.action === 'error' ? 'bg-red-50/70' : ''}
                            >
                              <td className="py-1.5 px-2 font-mono">{r.line}</td>
                              <td className="py-1.5 px-2 uppercase font-semibold">{r.action}</td>
                              <td className="py-1.5 px-2 font-medium">{r.name}</td>
                              <td className="py-1.5 px-2 text-right font-mono">
                                {formatMwk(r.priceMwk)}
                              </td>
                              <td className="py-1.5 px-2">
                                {r.errors.length > 0 ? (
                                  <span className="text-red-700 font-medium">
                                    {r.errors.join(' ')}
                                  </span>
                                ) : (
                                  <span className="text-[#045D2B]">
                                    {r.availability} · Stock: {r.stockQuantity ?? 'Untracked'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCsvModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[#D8E1D3] text-[#4D6254] font-semibold"
                >
                  {isDe ? 'Schließen' : 'Close'}
                </button>
                <button
                  type="button"
                  disabled={csvBusy || !csvText.trim()}
                  onClick={handlePreviewCsv}
                  className="px-4 py-2 rounded-lg border border-[#045D2B] bg-white text-[#045D2B] font-semibold hover:bg-[#EEF2EA] disabled:opacity-50"
                >
                  {csvBusy ? '...' : t('admin.csv.previewBtn')}
                </button>
                <button
                  type="button"
                  disabled={csvBusy || !csvPreview?.canCommit}
                  onClick={handleCommitCsv}
                  className="px-4 py-2 rounded-lg bg-[#0A8830] text-white font-semibold hover:bg-[#045D2B] disabled:opacity-50"
                >
                  {t('admin.csv.commitBtn')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
