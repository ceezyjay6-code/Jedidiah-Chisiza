import assert from 'node:assert/strict';
import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';

describe('Triple F Failure Laboratory & Integrated Evolution Suite (20 Scenarios)', () => {
  let tmpDataDir = '';
  let server: http.Server;
  let baseUrl = '';
  let ownerToken = '';
  let ueliToken = '';
  let staffToken = '';
  let operatorToken = '';

  const ROOM_SECRET = 'room-lab-secret-2026';

  async function reqJson<T = Record<string, unknown>>(
    urlPath: string,
    options: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> } = {}
  ): Promise<{ status: number; data: T }> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };
    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    const data = (text ? JSON.parse(text) : {}) as T;
    return { status: res.status, data };
  }

  before(async () => {
    tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'triplef-failure-lab-'));
    process.env.TRIPLEF_DATA_DIR = tmpDataDir;
    process.env.TRIPLEF_NO_AUTOSTART = '1';
    process.env.ADMIN_ACCESS_CODE = ROOM_SECRET;

    const { createApiApp } = await import('../server.ts');
    const app = createApiApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });

    // Authenticate Owner (initial owner master access code 020201)
    const ownerRes = await reqJson<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: { mode: 'owner', password: process.env.ADMIN_PASSCODE || '020201' },
    });
    assert.equal(ownerRes.status, 200);
    ownerToken = ownerRes.data.token;

    // Authenticate Manager (Ueli Müller)
    const ueliRes = await reqJson<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: {
        mode: 'team',
        email: 'ueli@triplefpermaculture.mw',
        password: process.env.UELI_MANAGER_PASSWORD || 'TripleF-Ueli#2026',
      },
    });
    assert.equal(ueliRes.status, 200);
    ueliToken = ueliRes.data.token;

    // Create a catalogue_staff account for RBAC sourcing cost-masking test
    const staffEmail = 'catalogue.tester@triplefpermaculture.mw';
    const createStaff = await reqJson('/api/admin/users', {
      method: 'POST',
      token: ownerToken,
      body: {
        name: 'Chisomo Catalogue',
        email: staffEmail,
        role: 'catalogue_staff',
        password: 'StaffPassword#2026',
      },
    });
    assert.equal(createStaff.status, 201);

    const staffLogin = await reqJson<{ token: string }>('/api/auth/login', {
      method: 'POST',
      body: { mode: 'team', email: staffEmail, password: 'StaffPassword#2026' },
    });
    assert.equal(staffLogin.status, 200);
    staffToken = staffLogin.data.token;
  });

  after(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    if (tmpDataDir && fs.existsSync(tmpDataDir)) {
      fs.rmSync(tmpDataDir, { recursive: true, force: true });
    }
  });

  it('1. Blocks creating a zero-stock product marked In Stock (available) or Limited Stock', async () => {
    const r = await reqJson<{ error: string }>('/api/admin/products', {
      method: 'POST',
      token: ueliToken,
      body: {
        name: 'Zero Stock Tomatoes',
        categoryId: 'cat-vegetables',
        priceMwk: 3500,
        unit: 'Per kg',
        availability: 'available',
        stockQuantity: 0,
      },
    });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /Zero-stock/i);
  });

  it('2. Blocks updating an existing product (single & bulk) to zero-stock while remaining available', async () => {
    const upd = await reqJson<{ error: string }>('/api/admin/products/prod-carrots', {
      method: 'PUT',
      token: ueliToken,
      body: {
        name: 'Fresh Farm Carrots',
        categoryId: 'cat-vegetables',
        priceMwk: 3000,
        availability: 'low_stock',
        stockQuantity: 0,
      },
    });
    assert.equal(upd.status, 400);

    const bulk = await reqJson<{ error: string }>('/api/admin/products/bulk', {
      method: 'POST',
      token: ueliToken,
      body: {
        updates: [{ id: 'prod-carrots', priceMwk: 3000, availability: 'available', stockQuantity: 0 }],
      },
    });
    assert.equal(bulk.status, 400);
  });

  it('3. Tracks image history cleanly when replacing a product photo', async () => {
    const prevImg = '/assets/aistudio/1795672554029_10cab04a.jpg';
    const nextImg = '/assets/aistudio/1795672067788_1abe3687.jpg';
    const res = await reqJson<{ product: { imageUrl: string; imageHistory: { url: string }[] } }>(
      '/api/admin/products/prod-carrots',
      {
        method: 'PUT',
        token: ueliToken,
        body: {
          name: 'Fresh Farm Carrots',
          categoryId: 'cat-vegetables',
          priceMwk: 3000,
          availability: 'available',
          stockQuantity: 15,
          imageUrl: nextImg,
        },
      }
    );
    assert.equal(res.status, 200);
    assert.equal(res.data.product.imageUrl, nextImg);
    assert.ok(res.data.product.imageHistory.some((h) => h.url === prevImg));
    assert.ok(res.data.product.imageHistory.some((h) => h.url === nextImg));
  });

  it('4. Strips unitCostMwk and private sourcing fields from public /api/storefront', async () => {
    await reqJson('/api/admin/products/prod-carrots', {
      method: 'PUT',
      token: ownerToken,
      body: {
        name: 'Fresh Farm Carrots',
        categoryId: 'cat-vegetables',
        priceMwk: 3000,
        unitCostMwk: 1450,
        sourcingSupplier: 'Private Farm Supplier Ltd',
        estimatedSourcingCostMwk: 1400,
        sourcingNotes: 'Confidential farm cost',
        availability: 'available',
        stockQuantity: 15,
      },
    });

    const pub = await reqJson<{ products: Record<string, unknown>[] }>('/api/storefront');
    assert.equal(pub.status, 200);
    const carrots = pub.data.products.find((p) => p.id === 'prod-carrots');
    assert.ok(carrots);
    assert.equal(carrots.unitCostMwk, undefined);
    assert.equal(carrots.sourcingSupplier, undefined);
    assert.equal(carrots.estimatedSourcingCostMwk, undefined);
    assert.equal(carrots.sourcingNotes, undefined);
  });

  it('5. CSV preview catches duplicate rows, negative prices, and zero-stock errors without mutating DB', async () => {
    const csv = [
      'id,name,categoryId,priceMwk,unit,availability,stockQuantity',
      'prod-carrots,Fresh Farm Carrots,cat-vegetables,3200,Per kg,available,12',
      'prod-carrots,Fresh Farm Carrots,cat-vegetables,3200,Per kg,available,10',
      ',Bad Item,unknown-cat,-50,kg,available,0',
    ].join('\n');

    const preview = await reqJson<{
      canCommit: boolean;
      summary: { creates: number; updates: number; errors: number };
      rows: { line: number; action: string; errors: string[] }[];
    }>('/api/admin/products/import-csv', {
      method: 'POST',
      token: ueliToken,
      body: { csvText: csv, mode: 'preview' },
    });
    assert.equal(preview.status, 200);
    assert.equal(preview.data.canCommit, false);
    assert.equal(preview.data.summary.errors, 2);

    const pub = await reqJson<{ products: { id: string; priceMwk: number }[] }>('/api/storefront');
    assert.equal(pub.data.products.find((p) => p.id === 'prod-carrots')?.priceMwk, 3000);
  });

  it('6. CSV commit atomically updates existing items and adds new items while preserving images', async () => {
    const csv = [
      'id,name,categoryId,priceMwk,unit,availability,stockQuantity',
      'prod-carrots,Fresh Farm Carrots,cat-vegetables,3400,Per kg,available,14',
      ',Organic Spinach Bunch,cat-vegetables,1800,Per bundle,available,10',
    ].join('\n');

    const commit = await reqJson<{
      ok: boolean;
      summary: { creates: number; updates: number; errors: number };
    }>('/api/admin/products/import-csv', {
      method: 'POST',
      token: ueliToken,
      body: { csvText: csv, mode: 'commit' },
    });
    assert.equal(commit.status, 200);
    assert.equal(commit.data.ok, true);
    assert.equal(commit.data.summary.updates, 1);
    assert.equal(commit.data.summary.creates, 1);

    const pub = await reqJson<{ products: { id: string; name: string; priceMwk: number; imageUrl: string }[] }>(
      '/api/storefront'
    );
    const carrots = pub.data.products.find((p) => p.id === 'prod-carrots');
    assert.equal(carrots?.priceMwk, 3400);
    assert.ok(carrots?.imageUrl);
    assert.ok(pub.data.products.some((p) => p.name === 'Organic Spinach Bunch'));
  });

  it('7. Rejects ordering unavailable or insufficient-stock products cleanly (400)', async () => {
    await reqJson('/api/admin/products/prod-kohlrabi', {
      method: 'PUT',
      token: ueliToken,
      body: {
        name: 'Purple & Green Kohlrabi',
        categoryId: 'cat-vegetables',
        priceMwk: 3000,
        availability: 'out_of_stock',
        stockQuantity: 0,
      },
    });

    const badOrder = await reqJson<{ error: string }>('/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Tadala Phiri',
        customerPhone: '+265999111222',
        deliveryMethod: 'pickup',
        items: [{ productId: 'prod-kohlrabi', quantity: 1 }],
      },
    });
    assert.equal(badOrder.status, 400);
    assert.match(badOrder.data.error, /unavailable/i);
  });

  it('8. Pre-checkout /api/orders/revalidate detects price drift, unavailable items, and low stock diff', async () => {
    const check = await reqJson<{
      valid: boolean;
      updatedSubtotalMwk: number;
      changes: { productId: string; reason: string; previousPriceMwk?: number; currentPriceMwk?: number }[];
    }>('/api/orders/revalidate', {
      method: 'POST',
      body: {
        items: [
          { productId: 'prod-carrots', quantity: 2, expectedPriceMwk: 2500 },
          { productId: 'prod-kohlrabi', quantity: 1, expectedPriceMwk: 3000 },
        ],
      },
    });
    assert.equal(check.status, 200);
    assert.equal(check.data.valid, false);
    assert.ok(check.data.changes.some((c) => c.productId === 'prod-carrots' && c.reason === 'price_changed'));
    assert.ok(check.data.changes.some((c) => c.productId === 'prod-kohlrabi' && c.reason === 'unavailable'));
    assert.equal(check.data.updatedSubtotalMwk, 6800);
  });

  let createdOrderRef = '';
  let createdOrderId = '';
  const customerPhone = '+265999888777';

  it('9. Creates order at honest initial state (handoffStage: prepared, status: pending, payment: unpaid, MWK 0 delivery)', async () => {
    const created = await reqJson<{
      order: {
        id: string;
        reference: string;
        status: string;
        paymentStatus: string;
        deliveryFeeMwk: number;
        totalMwk: number;
        handoffStage: string;
      };
    }>('/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Mphatso Banda',
        customerPhone,
        deliveryMethod: 'delivery',
        deliveryAreaId: 'area-3',
        deliveryAddress: 'Plot 18, Sector 3, near mosque',
        acceptNextCycle: true,
        orderChannel: 'whatsapp',
        idempotencyKey: 'failure-lab-idem-001',
        items: [{ productId: 'prod-carrots', quantity: 2 }],
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.order.status, 'pending');
    assert.equal(created.data.order.paymentStatus, 'unpaid');
    assert.equal(created.data.order.deliveryFeeMwk, 0);
    assert.equal(created.data.order.totalMwk, 6800);
    assert.equal(created.data.order.handoffStage, 'prepared');
    createdOrderRef = created.data.order.reference;
    createdOrderId = created.data.order.id;
  });

  it('10. Honest handoff progression enforces matching phone and NEVER auto-confirms or marks paid', async () => {
    const wrongPhone = await reqJson('/api/orders/' + createdOrderRef + '/handoff', {
      method: 'POST',
      body: { phone: '+265888000000', stage: 'whatsapp_opened' },
    });
    assert.equal(wrongPhone.status, 404);

    const opened = await reqJson<{
      order: { status: string; paymentStatus: string; handoffStage: string; whatsappOpenedAt: string };
    }>(`/api/orders/${createdOrderRef}/handoff`, {
      method: 'POST',
      body: { phone: customerPhone, stage: 'whatsapp_opened' },
    });
    assert.equal(opened.status, 200);
    assert.equal(opened.data.order.handoffStage, 'whatsapp_opened');
    assert.equal(opened.data.order.status, 'pending');
    assert.equal(opened.data.order.paymentStatus, 'unpaid');
    assert.ok(opened.data.order.whatsappOpenedAt);

    const sent = await reqJson<{
      order: { status: string; paymentStatus: string; handoffStage: string; customerSentAt: string };
    }>(`/api/orders/${createdOrderRef}/handoff`, {
      method: 'POST',
      body: { phone: customerPhone, stage: 'customer_sent_reported' },
    });
    assert.equal(sent.status, 200);
    assert.equal(sent.data.order.handoffStage, 'customer_sent_reported');
    assert.equal(sent.data.order.status, 'pending');
    assert.equal(sent.data.order.paymentStatus, 'unpaid');
    assert.ok(sent.data.order.customerSentAt);
  });

  it('11. Idempotency key deduplicates exact retries and returns 409 conflict on altered payloads', async () => {
    const retry = await reqJson<{ deduplicated: boolean; order: { reference: string } }>('/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Mphatso Banda',
        customerPhone,
        deliveryMethod: 'delivery',
        deliveryAreaId: 'area-3',
        deliveryAddress: 'Plot 18, Sector 3, near mosque',
        acceptNextCycle: true,
        orderChannel: 'whatsapp',
        idempotencyKey: 'failure-lab-idem-001',
        items: [{ productId: 'prod-carrots', quantity: 2 }],
      },
    });
    assert.equal(retry.status, 200);
    assert.equal(retry.data.deduplicated, true);
    assert.equal(retry.data.order.reference, createdOrderRef);

    const conflict = await reqJson('/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Mphatso Banda',
        customerPhone,
        deliveryMethod: 'delivery',
        deliveryAreaId: 'area-3',
        deliveryAddress: 'Plot 18, Sector 3, near mosque',
        acceptNextCycle: true,
        orderChannel: 'whatsapp',
        idempotencyKey: 'failure-lab-idem-001',
        items: [{ productId: 'prod-carrots', quantity: 5 }],
      },
    });
    assert.equal(conflict.status, 409);
  });

  it('12. Enquiry submission stores requestedQtyText and preferredTimeframe accurately', async () => {
    const enq = await reqJson<{ enquiryId: string }>('/api/enquiries', {
      method: 'POST',
      body: {
        type: 'product_request',
        productId: 'prod-kohlrabi',
        productName: 'Purple & Green Kohlrabi',
        name: 'Kondwani Mwale',
        phone: '+265999444555',
        requestedQtyText: '6 kg weekly',
        preferredTimeframe: 'Next Wednesday',
        message: 'Looking for weekly kohlrabi kitchen supply.',
      },
    });
    assert.equal(enq.status, 201);

    const overview = await reqJson<{
      enquiries: { id: string; requestedQtyText?: string; preferredTimeframe?: string }[];
    }>('/api/admin/overview', { token: ueliToken });
    const found = overview.data.enquiries.find((e) => e.id === enq.data.enquiryId);
    assert.equal(found?.requestedQtyText, '6 kg weekly');
    assert.equal(found?.preferredTimeframe, 'Next Wednesday');
  });

  it('13. Internal sourcing masks estimatedCostMwk for non-finance staff while exposing it to manager/owner', async () => {
    const createSrc = await reqJson<{ sourcingRecord: { id: string; estimatedCostMwk: number | null } }>(
      '/api/admin/sourcing',
      {
        method: 'POST',
        token: ueliToken,
        body: {
          productId: 'prod-kohlrabi',
          productName: 'Purple & Green Kohlrabi',
          supplierName: 'Dowa Highlands Grower Coop',
          estimatedCostMwk: 1850,
          expectedAvailability: 'Next Tuesday afternoon',
          targetQuantity: 25,
          unit: 'Per kg',
          status: 'sourcing',
        },
      }
    );
    assert.equal(createSrc.status, 201);
    assert.equal(createSrc.data.sourcingRecord.estimatedCostMwk, 1850);

    const staffView = await reqJson<{
      sourcingRecords: { id: string; estimatedCostMwk: number | null }[];
    }>('/api/admin/sourcing', { token: staffToken });
    assert.equal(staffView.status, 200);
    const staffRec = staffView.data.sourcingRecords.find((r) => r.id === createSrc.data.sourcingRecord.id);
    assert.equal(staffRec?.estimatedCostMwk, null);
  });

  it('14. Free Lilongwe delivery invariant cannot be bypassed when updating zones', async () => {
    const res = await reqJson<{
      deliveryConfig: { pickupFeeMwk: number; areas: { feeMwk: number; minimumOrderMwk: number }[] };
    }>('/api/admin/delivery', {
      method: 'PUT',
      token: ueliToken,
      body: {
        pickupAvailable: true,
        areas: [{ id: 'area-test', name: 'Area 10', feeMwk: 5000, minimumOrderMwk: 25000, active: true }],
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.deliveryConfig.pickupFeeMwk, 0);
    assert.equal(res.data.deliveryConfig.areas[0].feeMwk, 0);
    assert.equal(res.data.deliveryConfig.areas[0].minimumOrderMwk, 0);
  });

  it('15. Authenticates THE ROOM with server-side ADMIN_ACCESS_CODE and rejects invalid passcodes (401)', async () => {
    const bad = await reqJson('/api/operator/auth/login', {
      method: 'POST',
      body: { email: 'operator@triplefpermaculture.mw', passcode: 'wrong-passcode-123' },
    });
    assert.equal(bad.status, 401);

    const ok = await reqJson<{ token: string; user: { role: string } }>('/api/operator/auth/login', {
      method: 'POST',
      body: { email: 'operator@triplefpermaculture.mw', passcode: ROOM_SECRET },
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.user.role, 'operator');
    operatorToken = ok.data.token;
  });

  it('16. Enforces strict RBAC: Ueli (manager) and staff blocked (403) from THE ROOM & Owner Security controls', async () => {
    const r1 = await reqJson('/api/operator/overview', { token: ueliToken });
    assert.equal(r1.status, 403);

    const r2 = await reqJson('/api/admin/owner/security', { token: ueliToken });
    assert.equal(r2.status, 403);

    const r3 = await reqJson('/api/admin/users', {
      method: 'POST',
      token: staffToken,
      body: { name: 'Bad', email: 'bad@triplefpermaculture.mw', role: 'manager', password: 'Password#123' },
    });
    assert.equal(r3.status, 403);
  });

  it('17. Multilingual & Chichewa-aware search resolves kaloti, mazira, and typo queries', async () => {
    const chichewa = await reqJson<{ matches: { productId: string }[] }>('/api/search?q=kaloti');
    assert.equal(chichewa.status, 200);
    assert.ok(chichewa.data.matches.some((m) => m.productId === 'prod-carrots'));

    const eggs = await reqJson<{ matches: { productId: string }[] }>('/api/search?q=mazira');
    assert.equal(eggs.status, 200);
    assert.ok(eggs.data.matches.some((m) => m.productId === 'prod-eggs-tray'));

    const typo = await reqJson<{ matches: { productId: string }[] }>('/api/search?q=carots');
    assert.equal(typo.status, 200);
    assert.ok(typo.data.matches.some((m) => m.productId === 'prod-carrots'));
  });

  it('18. Staff confirming an order syncs handoffStage to confirmed and stamps reviewer identity', async () => {
    const res = await reqJson<{
      order: { status: string; handoffStage: string; reviewedBy?: string; reviewedAt?: string };
    }>(`/api/admin/orders/${createdOrderId}`, {
      method: 'PATCH',
      token: ueliToken,
      body: { status: 'confirmed' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.data.order.status, 'confirmed');
    assert.equal(res.data.order.handoffStage, 'confirmed');
    assert.equal(res.data.order.reviewedBy, 'Ueli Müller');
    assert.ok(res.data.order.reviewedAt);
  });

  it('19. Rejects empty basket or short customer address cleanly with 400 validation message', async () => {
    const empty = await reqJson<{ error: string }>('/api/orders', {
      method: 'POST',
      body: { customerName: 'Jane Doe', customerPhone: '+265999111222', deliveryMethod: 'pickup', items: [] },
    });
    assert.equal(empty.status, 400);

    const shortAddr = await reqJson<{ error: string }>('/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Jane Doe',
        customerPhone: '+265999111222',
        deliveryMethod: 'delivery',
        deliveryAreaId: 'area-test',
        deliveryAddress: 'A',
        acceptNextCycle: true,
        items: [{ productId: 'prod-carrots', quantity: 1 }],
      },
    });
    assert.equal(shortAddr.status, 400);
  });

  it('20. Emergency maintenance & read-only mode pause public checkout while keeping storefront & recovery intact', async () => {
    const enable = await reqJson('/api/operator/emergency/execute', {
      method: 'POST',
      token: operatorToken,
      body: {
        action: 'enable_maintenance',
        currentPasscode: ROOM_SECRET,
        confirmationPhrase: 'CONFIRM EMERGENCY',
        reason: 'Failure Lab emergency test',
      },
    });
    assert.equal(enable.status, 200);

    const blockedOrder = await reqJson<{ maintenance: boolean }>('/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Blocked Buyer',
        customerPhone: '+265999111222',
        deliveryMethod: 'pickup',
        items: [{ productId: 'prod-carrots', quantity: 1 }],
      },
    });
    assert.equal(blockedOrder.status, 503);
    assert.equal(blockedOrder.data.maintenance, true);

    const storefrontReadable = await reqJson<{ maintenance: { enabled: boolean } | null }>('/api/storefront');
    assert.equal(storefrontReadable.status, 200);
    assert.equal(storefrontReadable.data.maintenance?.enabled, true);

    // Clear maintenance before remaining tests
    const clearMaint = await reqJson('/api/operator/maintenance', {
      method: 'PUT',
      token: operatorToken,
      body: { enabled: false, mode: 'scheduled', message: 'Normal service resumed' },
    });
    assert.equal(clearMaint.status, 200);
  });

  it('21. Exposes enriched Command Centre diagnostics to operator while blocking Ueli/staff (403)', async () => {
    const ueliCopilot = await reqJson('/api/operator/copilot/analyze', {
      method: 'POST',
      token: ueliToken,
      body: { question: 'What changed?' },
    });
    assert.equal(ueliCopilot.status, 403);

    const staffContract = await reqJson('/api/operator/service-contract/payment', {
      method: 'POST',
      token: staffToken,
      body: { amountMwk: 50000 },
    });
    assert.equal(staffContract.status, 403);

    const overview = await reqJson<{
      topPriorityActions: { id: string; title: string }[];
      catalogueDiagnostics: { totalProducts: number; availableGalleryAssets: string[] };
      orderDiagnostics: { totalOrders: number };
      changesSinceLastVisit: { newOrdersCount: number; isFirstRecordedVisit: boolean };
    }>('/api/operator/overview', { token: operatorToken });
    assert.equal(overview.status, 200);
    assert.ok(Array.isArray(overview.data.topPriorityActions) && overview.data.topPriorityActions.length >= 1);
    assert.ok(overview.data.catalogueDiagnostics.totalProducts >= 16);
    assert.ok(overview.data.catalogueDiagnostics.availableGalleryAssets.length >= 10);
    assert.ok(overview.data.orderDiagnostics.totalOrders >= 1);
    assert.equal(overview.data.changesSinceLastVisit.isFirstRecordedVisit, true);
  });

  it('22. In-Room Catalogue quick control updates produce cleanly and enforces zero-stock guard', async () => {
    const badPatch = await reqJson<{ error: string }>('/api/operator/products/prod-carrots', {
      method: 'PATCH',
      token: operatorToken,
      body: { availability: 'available', stockQuantity: 0 },
    });
    assert.equal(badPatch.status, 400);

    const okPatch = await reqJson<{ product: { priceMwk: number; availability: string } }>(
      '/api/operator/products/prod-carrots',
      {
        method: 'PATCH',
        token: operatorToken,
        body: { priceMwk: 3200, availability: 'available', stockQuantity: 12 },
      }
    );
    assert.equal(okPatch.status, 200);
    assert.equal(okPatch.data.product.priceMwk, 3200);
  });

  it('23. Enforces notice + grace period + passcode before contractual suspension and preserves store data on restore', async () => {
    const setTerms = await reqJson<{ serviceContract: { monthlyAmountMwk: number; outstandingBalanceMwk: number } }>(
      '/api/operator/service-contract',
      {
        method: 'PUT',
        token: operatorToken,
        body: {
          agreementStatus: 'active',
          billingPeriodLabel: '2026-12',
          monthlyAmountMwk: 250000,
          nextDueDate: '2026-12-15',
        },
      }
    );
    assert.equal(setTerms.status, 200);
    assert.equal(setTerms.data.serviceContract.outstandingBalanceMwk, 250000);

    const payment = await reqJson<{ serviceContract: { paymentReceivedMwk: number; outstandingBalanceMwk: number } }>(
      '/api/operator/service-contract/payment',
      {
        method: 'POST',
        token: operatorToken,
        body: { amountMwk: 100000, method: 'Bank Transfer', reference: 'TX-101' },
      }
    );
    assert.equal(payment.status, 201);
    assert.equal(payment.data.serviceContract.paymentReceivedMwk, 100000);
    assert.equal(payment.data.serviceContract.outstandingBalanceMwk, 150000);

    // Must reject immediate suspension without notice & grace period
    const blockedSuspend = await reqJson<{ error: string }>('/api/operator/service-contract/transition', {
      method: 'POST',
      token: operatorToken,
      body: {
        nextStatus: 'suspended',
        reason: 'Attempted premature suspension',
        currentPasscode: ROOM_SECRET,
      },
    });
    assert.equal(blockedSuspend.status, 400);

    // Issue notice -> grace period -> suspended
    const notice = await reqJson('/api/operator/service-contract/transition', {
      method: 'POST',
      token: operatorToken,
      body: { nextStatus: 'notice_period', reason: 'Written overdue reminder sent', noticeMethod: 'Email' },
    });
    assert.equal(notice.status, 200);

    const grace = await reqJson('/api/operator/service-contract/transition', {
      method: 'POST',
      token: operatorToken,
      body: { nextStatus: 'grace_period', reason: '7-day grace window opened', gracePeriodEndsAt: '2026-12-22' },
    });
    assert.equal(grace.status, 200);

    const suspended = await reqJson<{ serviceContract: { serviceStatus: string } }>(
      '/api/operator/service-contract/transition',
      {
        method: 'POST',
        token: operatorToken,
        body: {
          nextStatus: 'suspended',
          reason: 'Grace period expired unpaid',
          currentPasscode: ROOM_SECRET,
        },
      }
    );
    assert.equal(suspended.status, 200);
    assert.equal(suspended.data.serviceContract.serviceStatus, 'suspended');

    const orderWhileSuspended = await reqJson<{ suspended: boolean }>('/api/orders', {
      method: 'POST',
      body: {
        customerName: 'Suspended Shop Buyer',
        customerPhone: '+265999111222',
        deliveryMethod: 'pickup',
        items: [{ productId: 'prod-carrots', quantity: 1 }],
      },
    });
    assert.equal(orderWhileSuspended.status, 503);
    assert.equal(orderWhileSuspended.data.suspended, true);

    // Restore cleanly and verify product catalogue & existing order data intact
    const restored = await reqJson<{ serviceContract: { serviceStatus: string } }>(
      '/api/operator/service-contract/transition',
      {
        method: 'POST',
        token: operatorToken,
        body: { nextStatus: 'restored', reason: 'Balance settled cleanly' },
      }
    );
    assert.equal(restored.status, 200);
    assert.equal(restored.data.serviceContract.serviceStatus, 'restored');

    const pub = await reqJson<{ products: unknown[] }>('/api/storefront');
    assert.equal(pub.status, 200);
    assert.ok(pub.data.products.length >= 16);
  });

  it('24. Copilot prepares before/after diff proposals, enforces confirmation gate, and stamps visit check-ins', async () => {
    const analyze = await reqJson<{
      analysis: {
        mode: string;
        summary: string;
        proposedAction: { actionType: string; requiresConfirmation: boolean; beforeState: unknown; afterState: unknown } | null;
      };
    }>('/api/operator/copilot/analyze', {
      method: 'POST',
      token: operatorToken,
      body: { question: 'Create a backup snapshot check' },
    });
    assert.equal(analyze.status, 200);
    assert.ok(analyze.data.analysis.summary.length > 10);
    assert.ok(analyze.data.analysis.proposedAction);
    assert.equal(analyze.data.analysis.proposedAction?.requiresConfirmation, true);

    // Executing without confirmed: true must fail cleanly
    const unconfirmed = await reqJson('/api/operator/copilot/execute', {
      method: 'POST',
      token: operatorToken,
      body: { proposal: analyze.data.analysis.proposedAction },
    });
    assert.equal(unconfirmed.status, 400);

    // Executing with explicit confirmation succeeds
    const confirmed = await reqJson<{ ok: boolean; outcome: string }>('/api/operator/copilot/execute', {
      method: 'POST',
      token: operatorToken,
      body: { confirmed: true, proposal: analyze.data.analysis.proposedAction },
    });
    assert.equal(confirmed.status, 200);
    assert.equal(confirmed.data.ok, true);

    const ack = await reqJson<{ ok: boolean; lastOperatorVisitAt: string }>('/api/operator/visit/ack', {
      method: 'POST',
      token: operatorToken,
    });
    assert.equal(ack.status, 200);
    assert.ok(ack.data.lastOperatorVisitAt);
  });
});
