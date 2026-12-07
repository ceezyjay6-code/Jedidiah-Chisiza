import crypto from 'node:crypto';
import type {
  AvailabilityStatus,
  DocumentImportActionItem,
  DocumentImportRecord,
  DocumentImportType,
  ExpenseRecord,
  OrderStatus,
  Product,
  StoreDatabase,
} from './types.ts';

function normalizeToken(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function classifyDocumentType(input: {
  fileName?: string;
  textContent?: string;
  explicitType?: DocumentImportType;
}): { documentType: DocumentImportType; confidence: 'high' | 'medium' | 'low' } {
  if (input.explicitType && input.explicitType !== 'unknown') {
    return { documentType: input.explicitType, confidence: 'high' };
  }
  const combined = `${input.fileName || ''} ${input.textContent || ''}`.toLowerCase();

  if (/\b(receipt|petty cash|diesel|fuel|airtel money receipt|paid to|cash sale)\b/.test(combined)) {
    return { documentType: 'receipt', confidence: 'high' };
  }
  if (/\b(invoice|supplier|wholesale cost|unit cost|cogs|bill to|po-)\b/.test(combined)) {
    return { documentType: 'supplier_invoice', confidence: 'high' };
  }
  if (/\b(delivery|driver|dispatched|delivered|route|tf-20\d{2}-)\b/.test(combined)) {
    return { documentType: 'delivery_report', confidence: 'high' };
  }
  if (/\b(price|mwk|catalogue|pricelist|price list)\b/.test(combined)) {
    return { documentType: 'weekly_price_list', confidence: 'medium' };
  }
  if (/\b(harvest|stock|picked|crates|trays|availability|out_of_stock|low_stock)\b/.test(combined)) {
    return { documentType: 'harvest_report', confidence: 'medium' };
  }
  return { documentType: 'unknown', confidence: 'low' };
}

function findMatchingProduct(products: Product[], query: string): Product | undefined {
  const normQuery = normalizeToken(query);
  if (!normQuery) return undefined;
  const exact = products.find((p) => normalizeToken(p.name) === normQuery || p.id.toLowerCase() === query.trim().toLowerCase());
  if (exact) return exact;
  return products.find((p) => {
    const pNorm = normalizeToken(p.name);
    if (pNorm.includes(normQuery) || normQuery.includes(pNorm)) return true;
    return (p.aliases || []).some((a) => normalizeToken(a) === normQuery);
  });
}

function parseNumberValue(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const beforeSlash = String(raw || '').split('/')[0];
  const str = beforeSlash.replace(/mwk|mk|,|\s/gi, '');
  if (!str) return null;
  const n = Number(str);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseCsvRows(text: string): Record<string, string>[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const splitLine = (line: string): string[] => {
    const out: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if ((ch === ',' || ch === ';' || ch === '\t') && !inQuotes) {
        out.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    out.push(current.trim());
    return out;
  };

  const firstRow = splitLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  const looksLikeHeader =
    firstRow.some((h) =>
      ['product', 'name', 'item', 'price', 'cost', 'unit_cost', 'stock', 'availability', 'reference', 'status', 'amount', 'description', 'category'].includes(h)
    ) && lines.length >= 2;

  if (!looksLikeHeader) {
    return [];
  }

  const rows: Record<string, string>[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitLine(lines[i]);
    if (cols.every((c) => !c)) continue;
    const rec: Record<string, string> = {};
    firstRow.forEach((h, idx) => {
      rec[h] = cols[idx] ?? '';
    });
    rows.push(rec);
  }
  return rows;
}

export function createDocumentImportRecord(
  db: StoreDatabase,
  input: {
    fileName: string;
    mimeType: string;
    textContent?: string;
    isBinary?: boolean;
    explicitType?: DocumentImportType;
    uploadedBy: string;
  }
): DocumentImportRecord {
  const now = new Date().toISOString();
  const rawText = String(input.textContent || '').trim();
  const contentHash = crypto
    .createHash('sha256')
    .update(rawText ? rawText : `${input.fileName}|${input.isBinary ? 'binary' : 'empty'}`)
    .digest('hex')
    .slice(0, 16);

  const classification = classifyDocumentType({
    fileName: input.fileName,
    textContent: rawText,
    explicitType: input.explicitType,
  });

  const existingDuplicate = (db.documentImports || []).find(
    (d) =>
      d.status !== 'rolled_back' &&
      ((rawText && d.contentHash === contentHash) ||
        (d.fileName.toLowerCase() === input.fileName.toLowerCase() &&
          d.documentType === classification.documentType))
  );

  const warnings: string[] = [];
  if (existingDuplicate) {
    warnings.push(
      `Possible duplicate upload of ${existingDuplicate.fileName} (staged ${existingDuplicate.uploadedAt.slice(0, 10)}). Review carefully before applying.`
    );
  }

  if (input.isBinary || (!rawText && /\.(png|jpe?g|webp|pdf)$/i.test(input.fileName))) {
    warnings.push(
      'Binary image/PDF uploaded without text layer. Triple F does not fabricate OCR text—enter or paste structured line items in the editor before applying.'
    );
    return {
      id: `imp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      fileName: input.fileName,
      mimeType: input.mimeType,
      contentHash,
      documentType: classification.documentType,
      classificationConfidence: classification.confidence,
      duplicateOfId: existingDuplicate?.id,
      requiresManualTranscription: true,
      summary: `Uploaded ${input.fileName} (${classification.documentType.replace(/_/g, ' ')}) awaiting manual line-item transcription.`,
      warnings,
      proposedActions: [],
      status: 'staged',
      uploadedBy: input.uploadedBy,
      uploadedAt: now,
    };
  }

  const proposedActions: DocumentImportActionItem[] = [];
  let structuredRows: Record<string, unknown>[] = [];

  if (rawText.startsWith('{') || rawText.startsWith('[')) {
    try {
      const parsed = JSON.parse(rawText) as unknown;
      if (Array.isArray(parsed)) {
        structuredRows = parsed.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'));
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.items)) {
          structuredRows = obj.items.filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'));
        } else {
          structuredRows = [obj];
        }
      }
    } catch {
      // Fall back to line/CSV parser
    }
  }

  if (structuredRows.length === 0) {
    const csvRows = parseCsvRows(rawText);
    if (csvRows.length > 0) {
      structuredRows = csvRows;
    } else {
      // Parse plain lines like "Carrots - 4800" or "Carrots: stock 20" or "Diesel receipt 35000"
      const lines = rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      for (const line of lines) {
        if (classification.documentType === 'receipt') {
          const amtMatch = line.match(/([0-9][0-9,]{2,})/);
          if (amtMatch) {
            const amt = parseNumberValue(amtMatch[1]);
            const desc = line.replace(amtMatch[0], '').replace(/mwk|mk|[:\-–]+/gi, ' ').trim() || line;
            if (amt && amt > 0) {
              structuredRows.push({ description: desc, amount: amt, category: 'operations' });
            }
          }
          continue;
        }
        if (classification.documentType === 'delivery_report') {
          const refMatch = line.match(/(TF-20\d{2}-\d{3,})/i);
          if (refMatch) {
            const statusMatch = line.match(/\b(pending|confirmed|preparing|dispatched|delivered|cancelled)\b/i);
            structuredRows.push({
              reference: refMatch[1].toUpperCase(),
              status: statusMatch ? statusMatch[1].toLowerCase() : 'delivered',
              note: line,
            });
          }
          continue;
        }
        const parts = line.split(/[:\-–|,]/).map((p) => p.trim()).filter(Boolean);
        if (parts.length >= 2) {
          const numericVal = parseNumberValue(parts[parts.length - 1]);
          if (numericVal !== null) {
            if (classification.documentType === 'supplier_invoice') {
              structuredRows.push({ product: parts[0], unit_cost: numericVal });
            } else if (classification.documentType === 'harvest_report') {
              structuredRows.push({ product: parts[0], stock: numericVal });
            } else {
              structuredRows.push({ product: parts[0], price: numericVal });
            }
          } else {
            const availMatch = parts[parts.length - 1].toLowerCase();
            if (['available', 'seasonal', 'low_stock', 'out_of_stock'].includes(availMatch)) {
              structuredRows.push({ product: parts[0], availability: availMatch });
            }
          }
        }
      }
    }
  }

  structuredRows.forEach((row, idx) => {
    const rowId = `act-${Date.now()}-${idx}`;
    const docType = classification.documentType;

    if (docType === 'receipt') {
      const amount = parseNumberValue(row.amount ?? row.amount_mwk ?? row.total);
      const description = String(row.description ?? row.item ?? row.memo ?? '').trim();
      const rawCat = String(row.category ?? 'operations').toLowerCase();
      const validCats: ExpenseRecord['category'][] = [
        'procurement',
        'delivery_fuel',
        'nursery_inputs',
        'labour',
        'operations',
      ];
      const category = (validCats.includes(rawCat as ExpenseRecord['category'])
        ? rawCat
        : /fuel|diesel|van/.test(description.toLowerCase())
          ? 'delivery_fuel'
          : /seed|nursery/.test(description.toLowerCase())
            ? 'nursery_inputs'
            : /labour|wage/.test(description.toLowerCase())
              ? 'labour'
              : /harvest|procure/.test(description.toLowerCase())
                ? 'procurement'
                : 'operations') as ExpenseRecord['category'];
      const date = String(row.date || now.slice(0, 10)).slice(0, 10);

      if (amount && amount > 0 && description) {
        proposedActions.push({
          id: rowId,
          actionType: 'create_expense',
          targetName: description,
          summary: `Log ${category.replace(/_/g, ' ')} expense: ${description} (MWK ${amount.toLocaleString()})`,
          beforeValue: 'New ledger entry',
          afterValue: `MWK ${amount.toLocaleString()} on ${date}`,
          approved: !existingDuplicate,
          payload: { date, category, description, amountMwk: Math.round(amount) },
        });
      }
      return;
    }

    if (docType === 'delivery_report') {
      const reference = String(row.reference ?? row.order_reference ?? '').trim().toUpperCase();
      const order = db.orders.find((o) => o.reference.toUpperCase() === reference);
      const nextStatus = String(row.status ?? '').toLowerCase() as OrderStatus;
      const validStatuses: OrderStatus[] = [
        'pending',
        'confirmed',
        'preparing',
        'dispatched',
        'delivered',
        'cancelled',
      ];
      if (order && validStatuses.includes(nextStatus)) {
        proposedActions.push({
          id: rowId,
          actionType: 'update_order_status',
          targetId: order.id,
          targetName: order.reference,
          summary: `Update order ${order.reference} status to "${nextStatus}"`,
          beforeValue: order.status,
          afterValue: nextStatus,
          approved: !existingDuplicate,
          payload: {
            status: nextStatus,
            note: String(row.note ?? row.delivery_proof_note ?? 'Imported from delivery report').slice(0, 240),
          },
        });
      } else if (reference) {
        warnings.push(`Delivery row ${reference}: matching active order or valid status not found.`);
      }
      return;
    }

    // Catalogue / Harvest / Supplier Invoice rows match a Product
    const productNameRaw = String(row.product ?? row.name ?? row.item ?? '').trim();
    if (!productNameRaw) return;
    const matched = findMatchingProduct(db.products, productNameRaw);
    if (!matched) {
      warnings.push(`Unmatched product "${productNameRaw}" — requires manual selection in Catalogue.`);
      proposedActions.push({
        id: rowId,
        actionType: 'flag_warning',
        targetName: productNameRaw,
        summary: `No matching product found for "${productNameRaw}"`,
        approved: false,
        warning: 'Unmatched SKU',
      });
      return;
    }

    if (docType === 'supplier_invoice') {
      // CRITICAL GUARDRAIL: Supplier invoices update COGS (unitCostMwk) ONLY, NEVER retail priceMwk
      const newCost = parseNumberValue(row.unit_cost ?? row.cost ?? row.unit_cost_mwk ?? row.price);
      if (newCost !== null && newCost > 0) {
        const oldCost = matched.unitCostMwk;
        const pctJump =
          oldCost && oldCost > 0 ? Math.abs(newCost - oldCost) / oldCost : 0;
        const largeJump = oldCost !== null && oldCost > 0 && pctJump > 0.4;
        if (largeJump) {
          warnings.push(
            `${matched.name}: unit cost change exceeds 40% (MWK ${oldCost} → MWK ${newCost}). Requires explicit approval.`
          );
        }
        proposedActions.push({
          id: `${rowId}-cost`,
          actionType: 'update_cost',
          targetId: matched.id,
          targetName: matched.name,
          summary: `Update supplier unit cost (COGS) for ${matched.name} — retail price stays MWK ${matched.priceMwk.toLocaleString()}`,
          beforeValue: oldCost !== null ? `MWK ${oldCost.toLocaleString()}` : 'Unset',
          afterValue: `MWK ${Math.round(newCost).toLocaleString()}`,
          approved: !largeJump && !existingDuplicate,
          warning: largeJump ? 'Cost jump >40% requires manual review' : undefined,
          payload: { unitCostMwk: Math.round(newCost) },
        });
      }
      return;
    }

    // Weekly price list & Harvest report checks
    const nextPrice = parseNumberValue(row.price ?? row.price_mwk);
    if (nextPrice !== null && nextPrice > 0 && docType !== 'harvest_report') {
      const delta = matched.priceMwk > 0 ? Math.abs(nextPrice - matched.priceMwk) / matched.priceMwk : 0;
      const largeJump = delta > 0.4;
      if (largeJump) {
        warnings.push(
          `${matched.name}: proposed price change >40% (MWK ${matched.priceMwk} → MWK ${Math.round(nextPrice)}). Blocked from auto-approval.`
        );
      }
      proposedActions.push({
        id: `${rowId}-price`,
        actionType: 'update_price',
        targetId: matched.id,
        targetName: matched.name,
        summary: `Update retail price for ${matched.name}`,
        beforeValue: `MWK ${matched.priceMwk.toLocaleString()}`,
        afterValue: `MWK ${Math.round(nextPrice).toLocaleString()}`,
        approved: !largeJump && !existingDuplicate,
        warning: largeJump ? 'Price jump >40% flagged' : undefined,
        payload: { priceMwk: Math.round(nextPrice) },
      });
    }

    const nextStock = parseNumberValue(row.stock ?? row.stock_quantity ?? row.quantity);
    if (nextStock !== null) {
      proposedActions.push({
        id: `${rowId}-stock`,
        actionType: 'update_stock',
        targetId: matched.id,
        targetName: matched.name,
        summary: `Set tracked stock count for ${matched.name}`,
        beforeValue: matched.stockQuantity === null ? 'Untracked' : String(matched.stockQuantity),
        afterValue: String(Math.round(nextStock)),
        approved: !existingDuplicate,
        payload: { stockQuantity: Math.round(nextStock) },
      });
    }

    const rawAvail = String(row.availability ?? '').toLowerCase().trim() as AvailabilityStatus;
    if (['available', 'seasonal', 'low_stock', 'out_of_stock'].includes(rawAvail)) {
      proposedActions.push({
        id: `${rowId}-avail`,
        actionType: 'update_availability',
        targetId: matched.id,
        targetName: matched.name,
        summary: `Set availability for ${matched.name}`,
        beforeValue: matched.availability,
        afterValue: rawAvail,
        approved: !existingDuplicate,
        payload: { availability: rawAvail },
      });
    }
  });

  if (proposedActions.length === 0 && warnings.length === 0) {
    warnings.push('No structured product, cost, expense, or order rows could be parsed from this document.');
  }

  return {
    id: `imp-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    fileName: input.fileName,
    mimeType: input.mimeType,
    contentHash,
    documentType: classification.documentType,
    classificationConfidence: classification.confidence,
    duplicateOfId: existingDuplicate?.id,
    requiresManualTranscription: false,
    summary: `Staged ${proposedActions.length} proposed change(s) from ${input.fileName} (${classification.documentType.replace(/_/g, ' ')}).`,
    warnings,
    proposedActions,
    status: 'staged',
    uploadedBy: input.uploadedBy,
    uploadedAt: now,
  };
}

export function applyDocumentImport(
  db: StoreDatabase,
  record: DocumentImportRecord,
  approvedActionIds: string[] | undefined,
  actorName: string
): { appliedCount: number; record: DocumentImportRecord } {
  const approvedSet = approvedActionIds ? new Set(approvedActionIds) : null;
  const targetActions = record.proposedActions.filter(
    (a) =>
      a.actionType !== 'flag_warning' &&
      (approvedSet ? approvedSet.has(a.id) : a.approved)
  );

  const productSnapshot = JSON.parse(JSON.stringify(db.products)) as Product[];
  const orderSnapshots = JSON.parse(
    JSON.stringify(
      db.orders.filter((o) => targetActions.some((a) => a.actionType === 'update_order_status' && a.targetId === o.id))
    )
  ) as DocumentImportRecord['rollbackSnapshot'] extends infer T
    ? T extends { orderSnapshots: infer O }
      ? O
      : never
    : never;
  const expenseIdsAdded: string[] = [];

  const now = new Date().toISOString();
  let appliedCount = 0;

  for (const action of targetActions) {
    action.approved = true;
    if (action.actionType === 'update_price' && action.targetId) {
      const prod = db.products.find((p) => p.id === action.targetId);
      const priceMwk = Number(action.payload?.priceMwk || 0);
      if (prod && priceMwk > 0) {
        prod.priceMwk = priceMwk;
        prod.updatedAt = now;
        appliedCount += 1;
      }
    } else if (action.actionType === 'update_cost' && action.targetId) {
      const prod = db.products.find((p) => p.id === action.targetId);
      const unitCostMwk = Number(action.payload?.unitCostMwk || 0);
      if (prod && unitCostMwk >= 0) {
        prod.unitCostMwk = unitCostMwk;
        prod.updatedAt = now;
        appliedCount += 1;
      }
    } else if (action.actionType === 'update_stock' && action.targetId) {
      const prod = db.products.find((p) => p.id === action.targetId);
      const stockQty = Number(action.payload?.stockQuantity);
      if (prod && Number.isFinite(stockQty) && stockQty >= 0) {
        prod.stockQuantity = Math.round(stockQty);
        prod.availability =
          prod.stockQuantity === 0
            ? 'out_of_stock'
            : prod.stockQuantity <= 3
              ? 'low_stock'
              : 'available';
        prod.availabilityHistory.push({
          status: prod.availability,
          stockQuantity: prod.stockQuantity,
          changedAt: now,
          changedBy: `Inbox (${actorName})`,
        });
        prod.updatedAt = now;
        appliedCount += 1;
      }
    } else if (action.actionType === 'update_availability' && action.targetId) {
      const prod = db.products.find((p) => p.id === action.targetId);
      const availability = action.payload?.availability as AvailabilityStatus | undefined;
      if (prod && availability) {
        prod.availability = availability;
        prod.availabilityHistory.push({
          status: availability,
          stockQuantity: prod.stockQuantity,
          changedAt: now,
          changedBy: `Inbox (${actorName})`,
        });
        prod.updatedAt = now;
        appliedCount += 1;
      }
    } else if (action.actionType === 'create_expense') {
      const amountMwk = Number(action.payload?.amountMwk || 0);
      const description = String(action.payload?.description || action.targetName).trim();
      const category = (action.payload?.category as ExpenseRecord['category']) || 'operations';
      const date = String(action.payload?.date || now.slice(0, 10));
      if (amountMwk > 0 && description) {
        const expId = `exp-imp-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
        db.expenses.push({
          id: expId,
          date,
          category,
          description,
          amountMwk,
          createdBy: `Inbox (${actorName})`,
          createdAt: now,
        });
        expenseIdsAdded.push(expId);
        appliedCount += 1;
      }
    } else if (action.actionType === 'update_order_status' && action.targetId) {
      const order = db.orders.find((o) => o.id === action.targetId);
      const nextStatus = action.payload?.status as OrderStatus | undefined;
      if (order && nextStatus) {
        order.status = nextStatus;
        if (nextStatus === 'dispatched' && !order.dispatchedAt) order.dispatchedAt = now;
        if (nextStatus === 'delivered' && !order.deliveredAt) order.deliveredAt = now;
        order.statusHistory.push({
          status: nextStatus,
          changedAt: now,
          changedBy: `Inbox (${actorName})`,
          note: String(action.payload?.note || 'Updated via delivery report import'),
        });
        order.updatedAt = now;
        appliedCount += 1;
      }
    }
  }

  record.rollbackSnapshot = {
    products: productSnapshot,
    expenseIdsAdded,
    orderSnapshots,
  };
  record.appliedBy = actorName;
  record.appliedAt = now;
  const applicableTotal = record.proposedActions.filter((a) => a.actionType !== 'flag_warning').length;
  record.status =
    appliedCount > 0 && appliedCount < applicableTotal ? 'partially_applied' : 'applied';

  return { appliedCount, record };
}

export function rollbackDocumentImport(
  db: StoreDatabase,
  record: DocumentImportRecord
): { restored: boolean; record: DocumentImportRecord } {
  if (!record.rollbackSnapshot || record.status === 'rolled_back') {
    return { restored: false, record };
  }
  const snap = record.rollbackSnapshot;
  const affectedProductIds = new Set(
    record.proposedActions
      .filter((a) => a.targetId && ['update_price', 'update_cost', 'update_stock', 'update_availability'].includes(a.actionType))
      .map((a) => a.targetId as string)
  );
  if (affectedProductIds.size > 0) {
    db.products = db.products.map((current) => {
      if (!affectedProductIds.has(current.id)) return current;
      return snap.products.find((p) => p.id === current.id) || current;
    });
  }
  if (snap.expenseIdsAdded.length > 0) {
    const removeSet = new Set(snap.expenseIdsAdded);
    db.expenses = db.expenses.filter((e) => !removeSet.has(e.id));
  }
  if (snap.orderSnapshots.length > 0) {
    for (const oldOrder of snap.orderSnapshots) {
      const idx = db.orders.findIndex((o) => o.id === oldOrder.id);
      if (idx >= 0) db.orders[idx] = oldOrder;
    }
  }
  record.status = 'rolled_back';
  record.rolledBackAt = new Date().toISOString();
  return { restored: true, record };
}
