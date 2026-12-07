import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import {
  askOmegaBusinessQuestion,
  buildManagementAnalytics,
  buildOmegaLabReport,
} from './server/intelligence.ts';
import type { ReportingPeriod } from './server/intelligence.ts';
import { createIsolatedDemoDatabase } from './server/demoDataset.ts';
import { recommendBasketCompletion } from './server/lab/conversion.ts';
import {
  fuzzySearchProducts,
  rankLivingCatalogueIds,
  recommendRelatedProducts,
} from './server/lab/discovery.ts';
import {
  applyDocumentImport,
  createDocumentImportRecord,
  rollbackDocumentImport,
} from './server/inbox.ts';
import {
  awardOrderLoyaltyPoints,
  createOrGetReferralCode,
  createReplenishmentPreference,
  computeExperimentSummary,
  getCustomerLoyaltySummary,
  getStorefrontGrowthSignals,
  recordExperimentEvent,
  validateReferralCode,
} from './server/experiments.ts';
import {
  analyzeWithRoomCopilot,
  buildMonthlyServiceReport,
  buildRoomDiagnostics,
  dispatchOptionalAlertEmail,
  evaluatePlatformHealthAndAlerts,
  getIntegrationStatuses,
  raiseOperatorAlert,
  recordSystemError,
  runScheduledJob,
  tickDueSchedulerJobs,
} from './server/ops.ts';
import {
  appendAuditLog,
  buildEditionSnapshotItems,
  checkSlidingRateLimit,
  computeDeliveryWindowStatus,
  computeNextDeliveryDateIso,
  createTimestampedBackup,
  ensureOwnerAndManagerAccounts,
  getDataStorageMetrics,
  getStore,
  hashPassword,
  inferProductKind,
  normalizePhone,
  nowIso,
  phonesMatch,
  restoreFromVerifiedBackup,
  sanitizeAdminUser,
  sanitizeProductForPublic,
  saveStore,
  signSessionToken,
  testBackupRestoreInStaging,
  UPLOADS_DIR,
  validateStoreDatabase,
  verifyBackupIntegrity,
  verifyPassword,
  verifySessionToken,
} from './server/store.ts';
import type { SessionPayload } from './server/store.ts';
import type {
  AdminRole,
  AdminUserRecord,
  AnalyticsEventType,
  AvailabilityStatus,
  Campaign,
  DocumentImportType,
  DriverDeliveryStop,
  EnquiryStatus,
  EnquiryType,
  ExpenseRecord,
  ExperimentDefinition,
  GrowerSubmissionRecord,
  HarvestEdition,
  HarvestEditionItem,
  IncidentRecord,
  OperatorTaskItem,
  Order,
  OrderHandoffStage,
  OrderItem,
  OrderStatus,
  OutreachDispatchRecord,
  PaymentMethod,
  PaymentStatus,
  Product,
  ProductKind,
  PublicAdminUser,
  ReleaseRecord,
  SourcingRecord,
  StoreDatabase,
} from './server/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface AuthedRequest extends Request {
  adminSession?: SessionPayload;
}

function cleanString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function cleanNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return num;
}

function getEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getOperatorEnvCode(): string {
  return (process.env.ADMIN_ACCESS_CODE || process.env.OPERATOR_PASSCODE || '').trim();
}

function maskIpAddress(ip: string): string {
  const clean = ip.trim();
  if (!clean || clean === 'unknown') return 'local';
  if (clean.includes('.')) {
    const parts = clean.split('.');
    if (parts.length === 4) return `${parts[0]}.${parts[1]}.•.${parts[3]}`;
  }
  return clean.length > 16 ? `${clean.slice(0, 12)}•••` : clean;
}

function recordAdminSession(
  db: StoreDatabase,
  req: Request,
  user: PublicAdminUser,
  sessionId: string,
  ttlHours: number
): void {
  const now = Date.now();
  const timestamp = new Date(now).toISOString();
  const expiresAt = new Date(now + ttlHours * 60 * 60 * 1000).toISOString();
  const ua = cleanString(String(req.headers['user-agent'] || 'Web Browser'), 120) || 'Web Browser';
  const sessions = (db.adminSessions ??= []);
  sessions.unshift({
    sessionId,
    userId: user.id,
    userName: user.name,
    userEmail: user.email,
    role: user.role,
    ipMasked: maskIpAddress(getClientIp(req)),
    userAgent: ua,
    createdAt: timestamp,
    lastSeenAt: timestamp,
    expiresAt,
    revoked: false,
  });
  if (sessions.length > 60) {
    db.adminSessions = sessions.slice(0, 60);
  }
}

function verifyOwnerMasterSecret(db: StoreDatabase, candidateCode: string): boolean {
  if (!candidateCode) return false;
  if (db.ownerSecurity?.masterCodeHash && db.ownerSecurity?.masterCodeSalt) {
    if (verifyPassword(candidateCode, db.ownerSecurity.masterCodeHash, db.ownerSecurity.masterCodeSalt)) {
      return true;
    }
  }
  const envPasscode = getEnvPasscode();
  if (
    envPasscode.length >= 6 &&
    (!db.ownerSecurity || db.ownerSecurity.masterCodeVersion === 1)
  ) {
    const a = Buffer.from(candidateCode);
    const b = Buffer.from(envPasscode);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

function verifyOperatorSecret(db: StoreDatabase, candidateCode: string): boolean {
  if (!candidateCode) return false;
  if (db.operatorSecurity?.passcodeHash && db.operatorSecurity?.passcodeSalt) {
    if (verifyPassword(candidateCode, db.operatorSecurity.passcodeHash, db.operatorSecurity.passcodeSalt)) {
      return true;
    }
  }
  const envOp = getOperatorEnvCode();
  if (envOp.length >= 6 && (!db.operatorSecurity || db.operatorSecurity.passcodeVersion === 1)) {
    const a = Buffer.from(candidateCode);
    const b = Buffer.from(envOp);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }
  return false;
}

const SESSION_COOKIE_NAME = 'triplef_session';

function parseSessionCookie(req: Request): string {
  const rawCookie = req.headers.cookie || '';
  for (const part of rawCookie.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === SESSION_COOKIE_NAME) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return '';
}

function setSessionCookie(req: Request, res: Response, token: string, ttlHours: number): void {
  const maxAgeSec = Math.max(3600, Math.round(ttlHours * 3600));
  const isHttps = req.secure || String(req.headers['x-forwarded-proto'] || '').includes('https');
  const flags = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`,
  ];
  if (isProduction && isHttps) {
    flags.push('Secure');
  }
  res.setHeader('Set-Cookie', flags.join('; '));
}

function clearSessionCookie(res: Response): void {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function requireAuth(allowedRoles?: AdminRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization || '';
    let token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
    let usingCookieOnly = false;
    if (!token) {
      token = parseSessionCookie(req);
      usingCookieOnly = Boolean(token);
    }
    if (!token) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (usingCookieOnly && !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())) {
      const host = req.get('host');
      const origin = req.get('origin') || req.get('referer');
      if (origin && host) {
        try {
          const parsedOrigin = new URL(origin);
          if (parsedOrigin.host !== host) {
            res.status(403).json({ error: 'Cross-origin session mutation blocked.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Invalid request origin.' });
          return;
        }
      }
    }
    const session = verifySessionToken(token);
    if (!session) {
      res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
      return;
    }

    const db = getStore();
    ensureOwnerAndManagerAccounts(db);

    if (session.jti) {
      const sessionRec = (db.adminSessions || []).find((s) => s.sessionId === session.jti);
      if (sessionRec?.revoked) {
        res.status(401).json({ error: 'Session has been signed out or revoked. Please sign in again.' });
        return;
      }
      if (sessionRec) {
        sessionRec.lastSeenAt = nowIso();
      }
    }

    if (session.userId === 'platform-operator') {
      const envConfigured = getOperatorEnvCode().length >= 6;
      if (session.role !== 'operator' || (!db.operatorSecurity?.passcodeHash && !envConfigured)) {
        res.status(403).json({ error: 'Invalid operator session.' });
        return;
      }
      const currentVersion = db.operatorSecurity?.passcodeVersion ?? 1;
      if (session.mcv !== undefined && session.mcv !== currentVersion) {
        res.status(401).json({
          error: 'Operator passcode was rotated. Please sign in again.',
        });
        return;
      }
    } else if (session.userId === 'master-owner' || session.userId === 'env-owner') {
      if (session.role !== 'owner') {
        res.status(403).json({ error: 'Invalid owner session.' });
        return;
      }
      if (
        session.mcv !== undefined &&
        db.ownerSecurity &&
        session.mcv !== db.ownerSecurity.masterCodeVersion
      ) {
        res.status(401).json({
          error: 'Owner master access code was updated. Please sign in with the current code.',
        });
        return;
      }
    } else {
      const user = db.adminUsers.find((u) => u.id === session.userId);
      if (!user || !user.active) {
        res.status(403).json({ error: 'Administrator account is inactive or removed.' });
        return;
      }
      session.role = user.role;
    }

    if (allowedRoles && !allowedRoles.includes(session.role)) {
      res.status(403).json({ error: 'Insufficient permissions for this action.' });
      return;
    }

    req.adminSession = session;
    next();
  };
}

function detectImageExtension(buffer: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'png';
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'jpg';
  }
  if (
    buffer.length >= 12 &&
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw = Array.isArray(fwd) ? fwd[0] : typeof fwd === 'string' ? fwd.split(',')[0] : '';
  return cleanString(raw || req.ip || 'unknown', 80) || 'unknown';
}

function enforceRateLimit(
  req: Request,
  res: Response,
  scope: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const key = `${scope}:${getClientIp(req)}`;
  const check = checkSlidingRateLimit(key, maxRequests, windowMs);
  if (!check.allowed) {
    res.setHeader('Retry-After', String(check.retryAfterSec));
    res.status(429).json({
      error: `Too many requests. Please wait ${check.retryAfterSec}s before trying again.`,
    });
    return false;
  }
  return true;
}

function sanitizeOrderForCustomer(order: Order): Order {
  return {
    ...order,
    adminNotes: '',
    items: order.items.map((item) => ({
      ...item,
      unitCostMwk: null,
    })),
  };
}

function buildOrderPayloadHash(input: {
  customerName: string;
  customerPhone: string;
  deliveryMethod: 'delivery' | 'pickup';
  deliveryAreaId: string;
  deliveryAddress: string;
  paymentMethod: PaymentMethod;
  items: { productId: string; quantity: number }[];
}): string {
  const aggregated = new Map<string, number>();
  for (const item of input.items) {
    aggregated.set(item.productId, (aggregated.get(item.productId) || 0) + item.quantity);
  }
  const canonicalItems = Array.from(aggregated.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([productId, quantity]) => `${productId}:${quantity}`);
  const raw = JSON.stringify({
    n: input.customerName.trim().toLowerCase(),
    p: normalizePhone(input.customerPhone),
    m: input.deliveryMethod,
    a: input.deliveryMethod === 'pickup' ? 'pickup' : input.deliveryAreaId,
    d: input.deliveryMethod === 'pickup' ? '' : input.deliveryAddress.trim().toLowerCase(),
    pm: input.paymentMethod,
    items: canonicalItems,
  });
  return crypto.createHash('sha256').update(raw).digest('hex').slice(0, 24);
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function injectStorefrontSocialMeta(html: string, reqPath: string, origin: string): string {
  const db = getStore();
  const productMatch = reqPath.match(/^\/product\/([^/?#]+)/);
  const baseUrl = origin || 'https://triplefpermaculture.mw';
  const defaultTitle = 'Triple F Permaculture · Fresh From The Farm (Lilongwe, Malawi)';
  const defaultDesc =
    'Explore this week’s harvest from Triple F Permaculture at Airwing Old Airport, Lilongwe. Free Wednesday Lilongwe delivery & zero minimum spend.';

  let title = defaultTitle;
  let description = defaultDesc;
  let ogType = 'website';
  let imageUrl = `${baseUrl}/og-triple-f-farm.png`;
  let imageAlt = 'Triple F Permaculture Farm Shop — Fresh From The Farm in Lilongwe, Malawi';
  let jsonLd: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    name: 'Triple F Permaculture LTD',
    description: defaultDesc,
    image: imageUrl,
    address: {
      '@type': 'PostalAddress',
      streetAddress: 'Airwing Old Airport',
      addressLocality: 'Lilongwe',
      addressCountry: 'MW',
    },
    telephone: db.deliveryConfig.whatsappNumber || '+265984892224',
    url: baseUrl,
  };

  if (productMatch) {
    const productId = decodeURIComponent(productMatch[1]);
    const prod = db.products.find((p) => p.id === productId && p.published);
    if (prod) {
      title = `${prod.name} (MWK ${prod.priceMwk.toLocaleString()} / ${prod.unit}) · Triple F Permaculture`;
      description = `${prod.description || 'Fresh farm harvest from Airwing Old Airport, Lilongwe.'} Free Wednesday Lilongwe delivery.`;
      ogType = 'product';
      imageUrl = prod.imageUrl.startsWith('http')
        ? prod.imageUrl
        : `${baseUrl}${prod.imageUrl.startsWith('/') ? '' : '/'}${prod.imageUrl}`;
      imageAlt = `${prod.name} — Triple F Permaculture Lilongwe`;
      jsonLd = {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: prod.name,
        description,
        image: imageUrl,
        brand: {
          '@type': 'Brand',
          name: 'Triple F Permaculture',
        },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'MWK',
          price: String(prod.priceMwk),
          availability:
            prod.availability === 'out_of_stock'
              ? 'https://schema.org/OutOfStock'
              : 'https://schema.org/InStock',
          url: `${baseUrl}/product/${encodeURIComponent(prod.id)}`,
        },
      };
    }
  }

  const canonicalUrl = `${baseUrl}${reqPath === '/index.php' ? '/' : reqPath}`;
  const metaTags = [
    `<link rel="canonical" href="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta property="og:site_name" content="Triple F Permaculture" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta property="og:type" content="${ogType}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(imageUrl)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(canonicalUrl)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(imageUrl)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(imageAlt)}" />`,
    `<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ');

  let updated = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(title)}</title>`);
  if (/<meta\s+name="description"/i.test(updated)) {
    updated = updated.replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="description" content="${escapeHtmlAttr(description)}" />`
    );
  }
  return updated.replace('</head>', `    ${metaTags}\n  </head>`);
}

function buildDriverStops(db: StoreDatabase, actor?: SessionPayload): DriverDeliveryStop[] {
  return db.orders
    .filter((o) =>
      ['confirmed', 'preparing', 'dispatched', 'delivered'].includes(o.status)
    )
    .filter((o) => {
      if (!actor || actor.role !== 'driver') return true;
      if (o.assignedDriverId) return o.assignedDriverId === actor.userId;
      if (!o.assignedDriver.trim()) return true;
      return o.assignedDriver.toLowerCase().includes(actor.name.split(' ')[0].toLowerCase());
    })
    .map((o) => ({
      orderId: o.id,
      reference: o.reference,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      deliveryMethod: o.deliveryMethod,
      deliveryAreaName: o.deliveryAreaName,
      deliveryAddress: o.deliveryAddress,
      deliveryInstructions: o.deliveryInstructions,
      scheduledDeliveryDate: o.scheduledDeliveryDate,
      status: o.status,
      paymentStatus: o.paymentStatus,
      paymentMethod: o.paymentMethod,
      totalMwk: o.totalMwk,
      paidAmountMwk: o.paidAmountMwk,
      assignedDriver: o.assignedDriver,
      assignedDriverId: o.assignedDriverId,
      failedDeliveryReason: o.failedDeliveryReason,
      deliveryProofNote: o.deliveryProofNote,
      itemsSummary: o.items.map((i) => `${i.quantity}x ${i.productName}`).join(', '),
    }));
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '4mb' }));

  getStore();

  // Maintenance & Read-Only Mode Guard Middleware (always keeps public storefront GET, /api/health, /api/auth/*, and /api/operator/* operational)
  app.use((req, res, next) => {
    const reqPath = req.path;
    const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
    if (!isMutating) {
      next();
      return;
    }
    if (reqPath.startsWith('/api/operator/') || reqPath.startsWith('/api/auth/')) {
      next();
      return;
    }
    const db = getStore();
    if (db.serviceContract?.serviceStatus === 'suspended') {
      const publicWritePaths = new Set([
        '/api/orders',
        '/api/enquiries',
        '/api/feedback',
        '/api/product-follows',
        '/api/referrals/create',
        '/api/customer/replenishment',
      ]);
      if (publicWritePaths.has(reqPath) || reqPath.startsWith('/api/customer/replenishment/')) {
        res.status(503).json({
          suspended: true,
          maintenance: true,
          error:
            db.maintenanceConfig?.message ||
            'Online ordering is temporarily paused pending platform service account renewal. Storefront records remain safely preserved.',
          expectedReturnAt: '',
        });
        return;
      }
    }
    if (db.maintenanceConfig?.enabled) {
      const publicWritePaths = new Set([
        '/api/orders',
        '/api/enquiries',
        '/api/feedback',
        '/api/product-follows',
        '/api/referrals/create',
        '/api/customer/replenishment',
      ]);
      if (publicWritePaths.has(reqPath) || reqPath.startsWith('/api/customer/replenishment/')) {
        res.status(503).json({
          maintenance: true,
          error:
            db.maintenanceConfig.message ||
            'Storefront checkout is temporarily paused for maintenance.',
          expectedReturnAt: db.maintenanceConfig.expectedReturnAt || '',
        });
        return;
      }
    }
    if (db.featureFlags?.readOnlyMode && reqPath.startsWith('/api/')) {
      res.status(503).json({
        readOnlyMode: true,
        error: 'Platform is temporarily in operator read-only safety mode. Please try again shortly.',
      });
      return;
    }
    next();
  });

  // Safe uploaded image serving with strict path confinement
  app.get('/uploads/:filename', (req, res) => {
    const safeName = path.basename(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(png|jpg|webp)$/.test(safeName)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const targetPath = path.resolve(UPLOADS_DIR, safeName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.sendFile(targetPath);
  });

  // ---------------------------------------------------------------------------
  // PUBLIC CUSTOMER STOREFRONT API (Strict separation — never leaks admin/cost/PII)
  // ---------------------------------------------------------------------------
  app.get('/api/storefront', (_req, res) => {
    const db = getStore();
    const deliveryWindow = computeDeliveryWindowStatus(db.deliveryConfig);

    const publishedProducts = db.products
      .filter((p) => p.published)
      .map((p) => sanitizeProductForPublic(p));

    const availableIds = new Set(
      publishedProducts
        .filter((p) => p.availability !== 'out_of_stock')
        .map((p) => p.id)
    );

    const todayStr = new Date().toISOString().slice(0, 10);
    const activeCampaignRaw = db.campaigns.find(
      (c) =>
        c.active &&
        (!c.startDate || c.startDate <= todayStr) &&
        (!c.endDate || c.endDate >= todayStr)
    );

    const activeCampaign = activeCampaignRaw
      ? {
          id: activeCampaignRaw.id,
          name: activeCampaignRaw.name,
          code: activeCampaignRaw.code,
          seasonTag: activeCampaignRaw.seasonTag,
          headline: activeCampaignRaw.headline,
          description: activeCampaignRaw.description,
          featuredProductIds: activeCampaignRaw.featuredProductIds.filter((id) =>
            availableIds.has(id)
          ),
        }
      : null;

    const sortedEditions = [...(db.harvestEditions || [])].sort((a, b) =>
      b.publishedAt.localeCompare(a.publishedAt)
    );
    const activeEdition = sortedEditions.find((e) => e.status === 'active') || null;
    const archivedEditions = sortedEditions
      .filter((e) => e.status === 'archived')
      .slice(0, 12);

    res.json({
      categories: db.categories
        .filter((c) => c.active)
        .sort((a, b) => a.sortOrder - b.sortOrder),
      products: publishedProducts,
      activeEdition,
      archivedEditions,
      deliveryConfig: db.deliveryConfig,
      deliveryWindow,
      activeCampaign,
      siteContent: db.siteContent,
      recentFeedback: db.feedbacks.slice(0, 6),
      intelligenceConfig: db.intelligenceConfig,
      smartRankingOrder: rankLivingCatalogueIds(db),
      maintenance: db.maintenanceConfig?.enabled ? db.maintenanceConfig : null,
      featureFlags: {
        farmBoxBuilder: db.featureFlags?.farmBoxBuilder !== false,
        productFollows: db.featureFlags?.productFollows !== false,
        growthEngine: db.featureFlags?.growthEngine !== false,
        readOnlyMode: Boolean(db.featureFlags?.readOnlyMode),
      },
    });
  });

  // Live Health & Uptime Endpoint
  app.get('/api/health', (_req, res) => {
    const startMs = Date.now();
    const db = getStore();
    const issues = validateStoreDatabase(db);
    const latencyMs = Math.max(1, Date.now() - startMs);
    const ok = issues.length === 0;
    const beats = (db.uptimeHeartbeats ??= []);
    const lastBeat = beats[0];
    if (!lastBeat || Date.now() - Date.parse(lastBeat.timestamp) >= 60_000) {
      beats.unshift({ timestamp: nowIso(), ok, latencyMs });
      if (beats.length > 288) db.uptimeHeartbeats = beats.slice(0, 288);
    }
    const okCount = beats.filter((b) => b.ok).length;
    res.status(ok ? 200 : 503).json({
      status: ok ? 'ok' : 'degraded',
      timestamp: nowIso(),
      latencyMs,
      maintenanceEnabled: Boolean(db.maintenanceConfig?.enabled),
      readOnlyMode: Boolean(db.featureFlags?.readOnlyMode),
      uptimePct: beats.length > 0 ? Number(((okCount / beats.length) * 100).toFixed(2)) : null,
      backupsCount: (db.backupRecords || []).length,
      activeGrowthModulesCount: (db.growthModules || []).filter((m) => m.enabled && !m.killSwitchTripped).length,
    });
  });

  // Open Graph Verification Helper
  app.get('/api/og-check', (req, res) => {
    const origin = `${req.protocol}://${req.get('host') || 'triplefpermaculture.mw'}`;
    const ogPublicPath = path.resolve(process.cwd(), 'public', 'og-triple-f-farm.png');
    const ogDistPath = path.resolve(process.cwd(), 'dist', 'og-triple-f-farm.png');
    const target = fs.existsSync(ogPublicPath) ? ogPublicPath : fs.existsSync(ogDistPath) ? ogDistPath : null;
    let width = 0;
    let height = 0;
    let sizeBytes = 0;
    if (target) {
      const buf = fs.readFileSync(target);
      sizeBytes = buf.length;
      if (buf.length >= 24 && buf.toString('ascii', 12, 16) === 'IHDR') {
        width = buf.readUInt32BE(16);
        height = buf.readUInt32BE(20);
      }
    }
    res.json({
      exists: Boolean(target),
      imageUrl: `${origin}/og-triple-f-farm.png`,
      width,
      height,
      sizeBytes,
      expectedDimensions: '1200x630',
      dimensionsValid: width === 1200 && height === 630,
      title: 'Triple F Permaculture · Fresh From The Farm (Lilongwe, Malawi)',
      description:
        'Explore this week’s harvest from Triple F Permaculture at Airwing Old Airport, Lilongwe. Free Wednesday Lilongwe delivery & zero minimum spend.',
      twitterCard: 'summary_large_image',
    });
  });

  // Public Growth Engine Signals & Experiments
  app.get('/api/growth/signals', (req, res) => {
    const db = getStore();
    const areaId = cleanString(req.query.areaId, 80) || undefined;
    const sessionId = cleanString(req.query.sessionId, 80) || undefined;
    res.json(getStorefrontGrowthSignals(db, { areaId, sessionId }));
  });

  app.post('/api/experiments/exposure', (req, res) => {
    if (!enforceRateLimit(req, res, 'exp-exposure', 60, 60_000)) return;
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const experimentId = cleanString(body.experimentId, 80);
    const moduleId = cleanString(body.moduleId, 40) || 'EXP';
    const variantId = cleanString(body.variantId, 60) || 'control_holdout';
    const sessionId = cleanString(body.sessionId, 80);
    const eventType =
      body.eventType === 'conversion' || body.eventType === 'complaint' || body.eventType === 'cancellation'
        ? body.eventType
        : 'eligible_exposure';
    if (!experimentId || !sessionId) {
      res.status(400).json({ error: 'experimentId and sessionId required.' });
      return;
    }
    const result = recordExperimentEvent(db, {
      experimentId,
      moduleId,
      variantId,
      subjectKey: cleanString(body.subjectKey, 80) || sessionId,
      sessionId,
      eventType,
      valueMwk: cleanNumber(body.valueMwk, 0),
    });
    if (result.recorded) saveStore(db);
    res.status(result.recorded ? 201 : 200).json(result);
  });

  app.post('/api/referrals/create', (req, res) => {
    if (!enforceRateLimit(req, res, 'referral-create', 10, 60_000)) return;
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    try {
      const record = createOrGetReferralCode(db, {
        name: cleanString(body.name, 80),
        phone: cleanString(body.phone, 40),
      });
      saveStore(db);
      res.status(201).json({ referral: record });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Could not create referral code.' });
    }
  });

  app.post('/api/referrals/validate', (req, res) => {
    if (!enforceRateLimit(req, res, 'referral-validate', 20, 60_000)) return;
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const out = validateReferralCode(
      db,
      cleanString(body.code, 40),
      cleanString(body.phone, 40)
    );
    res.json(out);
  });

  app.get('/api/customer/loyalty', (req, res) => {
    const db = getStore();
    const ref = cleanString(req.query.ref, 40).toUpperCase();
    const phone = cleanString(req.query.phone, 40);
    if (!ref || normalizePhone(phone).length < 7) {
      res.status(400).json({ error: 'Provide your order reference and phone number to check loyalty & replenishment.' });
      return;
    }
    const orderMatch = db.orders.find(
      (o) => o.reference.toUpperCase() === ref && phonesMatch(o.customerPhone, phone)
    );
    if (!orderMatch) {
      res.status(404).json({ error: 'Order verification failed.' });
      return;
    }
    const phoneKey = normalizePhone(phone);
    const replenishments = (db.replenishmentPreferences || []).filter((r) => r.phoneKey === phoneKey);
    res.json({
      loyalty: getCustomerLoyaltySummary(db, phone),
      replenishments,
    });
  });

  app.post('/api/customer/replenishment', (req, res) => {
    if (!enforceRateLimit(req, res, 'replenishment-create', 10, 60_000)) return;
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    try {
      const cadence = Number(body.cadenceDays) === 14 ? 14 : Number(body.cadenceDays) === 30 ? 30 : 7;
      const pref = createReplenishmentPreference(db, {
        customerName: cleanString(body.customerName, 100),
        phone: cleanString(body.phone, 40),
        productIds: Array.isArray(body.productIds)
          ? body.productIds.map((p) => cleanString(p, 80)).filter(Boolean)
          : [],
        cadenceDays: cadence,
        explicitOptIn: body.explicitOptIn === true,
      });
      saveStore(db);
      res.status(201).json({ replenishment: pref });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to save preference.' });
    }
  });

  app.patch('/api/customer/replenishment/:id', (req, res) => {
    const db = getStore();
    const pref = (db.replenishmentPreferences || []).find((r) => r.id === req.params.id);
    if (!pref) {
      res.status(404).json({ error: 'Replenishment schedule not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const phone = cleanString(body.phone, 40);
    if (!phone || normalizePhone(phone) !== pref.phoneKey) {
      res.status(403).json({ error: 'Phone verification failed for replenishment update.' });
      return;
    }
    if (body.status === 'active' || body.status === 'paused' || body.status === 'cancelled') {
      pref.status = body.status;
    }
    if (body.cadenceDays === 7 || body.cadenceDays === 14 || body.cadenceDays === 30) {
      pref.cadenceDays = body.cadenceDays;
    }
    if (typeof body.pauseReason === 'string') pref.pauseReason = cleanString(body.pauseReason, 200);
    if (typeof body.cancelReason === 'string') pref.cancelReason = cleanString(body.cancelReason, 200);
    pref.updatedAt = nowIso();
    saveStore(db);
    res.json({ replenishment: pref });
  });

  // Smart Typo-Tolerant & Chichewa-Aware Search Endpoint
  app.get('/api/search', (req, res) => {
    const query = cleanString(req.query.q, 80);
    const db = getStore();
    if (!query) {
      res.json({ query: '', matches: [] });
      return;
    }
    const matches = fuzzySearchProducts(db.products, db.categories, query, 18).map((m) => ({
      productId: m.product.id,
      score: m.score,
    }));
    res.json({ query, matches });
  });

  // Smart Basket & Product Recommendations (Hybrid Co-Occurrence + Threshold Completion)
  app.get('/api/recommendations', (req, res) => {
    const db = getStore();
    const rawIds = cleanString(req.query.productIds, 600);
    const anchorIds = rawIds
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    const subtotalMwk = Math.max(0, Math.round(cleanNumber(req.query.subtotalMwk, 0)));
    const areaId = cleanString(req.query.areaId, 80);
    const deliveryMethod = req.query.deliveryMethod === 'pickup' ? 'pickup' : 'delivery';
    const mode = req.query.mode === 'basket' ? 'basket' : 'related';

    if (!db.intelligenceConfig.basketRecommendationsEnabled) {
      res.json({
        enabled: false,
        gapType: 'none',
        gapAmountMwk: 0,
        targetAreaName: 'Lilongwe',
        recommendations: [],
      });
      return;
    }

    if (mode === 'basket') {
      const result = recommendBasketCompletion(db, anchorIds, subtotalMwk, areaId, deliveryMethod);
      res.json({ enabled: true, ...result });
      return;
    }

    const recommendations = recommendRelatedProducts(db, anchorIds, 3, 0);
    res.json({
      enabled: true,
      gapType: 'none',
      gapAmountMwk: 0,
      targetAreaName: 'Lilongwe',
      recommendations,
    });
  });

  // Seasonal Availability Waitlist ("Notify Me When Ready")
  app.post('/api/product-follows', (req, res) => {
    if (!enforceRateLimit(req, res, 'product-follows', 10, 60_000)) return;
    const body = req.body as Record<string, unknown>;
    const productId = cleanString(body.productId, 80);
    const contact = cleanString(body.contact, 140);
    const channel: 'whatsapp' | 'email' = body.channel === 'email' ? 'email' : 'whatsapp';
    const preferredArea = cleanString(body.preferredArea, 100);
    const sessionId = cleanString(body.sessionId, 80);

    const db = getStore();
    const product = db.products.find((p) => p.id === productId && p.published);
    if (!product) {
      res.status(404).json({ error: 'Selected product was not found.' });
      return;
    }
    if (channel === 'email' && !contact.includes('@')) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (channel === 'whatsapp' && contact.replace(/\D/g, '').length < 7) {
      res.status(400).json({ error: 'Please enter a valid WhatsApp phone number.' });
      return;
    }

    const normalizedContact = contact.toLowerCase();
    const duplicate = db.productFollows.find(
      (f) =>
        f.productId === product.id &&
        f.contact.toLowerCase() === normalizedContact &&
        f.status === 'active'
    );
    if (duplicate) {
      res.status(200).json({ follow: duplicate, alreadyRegistered: true });
      return;
    }

    const timestamp = nowIso();
    const record = {
      id: `fol-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      productName: product.name,
      contact,
      channel,
      preferredArea,
      status: 'active' as const,
      createdAt: timestamp,
    };
    db.productFollows.unshift(record);
    if (sessionId) {
      db.analyticsEvents.push({
        id: `evt-${crypto.randomUUID()}`,
        sessionId,
        eventType: 'product_follow',
        productId: product.id,
        categoryId: product.categoryId,
        createdAt: timestamp,
      });
    }
    saveStore(db);
    res.status(201).json({ follow: record, alreadyRegistered: false });
  });

  // First-party funnel & intelligence event tracking (privacy-preserving, deduplicated)
  app.post('/api/analytics/event', (req, res) => {
    if (!enforceRateLimit(req, res, 'analytics-event', 90, 60_000)) return;
    const body = req.body as Record<string, unknown>;
    const validTypes: AnalyticsEventType[] = [
      'visit',
      'product_view',
      'catalogue_filter',
      'search',
      'search_zero_results',
      'add_to_cart',
      'remove_from_cart',
      'checkout_start',
      'whatsapp_checkout',
      'enquiry_submitted',
      'order_completed',
      'reorder',
      'product_follow',
      'campaign_interaction',
      'notification_interaction',
    ];
    const eventType = body.eventType as AnalyticsEventType;
    if (!validTypes.includes(eventType)) {
      res.status(400).json({ error: 'Invalid event type.' });
      return;
    }
    const sessionId = cleanString(body.sessionId, 80);
    if (!sessionId) {
      res.status(400).json({ error: 'Session ID required.' });
      return;
    }
    const productId = cleanString(body.productId, 80) || undefined;
    const categoryId = cleanString(body.categoryId, 80) || undefined;
    const campaignCode = cleanString(body.campaignCode, 40) || undefined;
    const searchQuery = cleanString(body.searchQuery, 80) || undefined;
    const sourceChannel = cleanString(body.sourceChannel, 40) || undefined;
    const rawVal = cleanNumber(body.valueMwk, -1);
    const valueMwk = rawVal >= 0 ? Math.round(rawVal) : undefined;

    const db = getStore();
    const cutoffMs = Date.now() - 5000;
    const isRecentDup = db.analyticsEvents
      .slice(-25)
      .some(
        (ev) =>
          ev.sessionId === sessionId &&
          ev.eventType === eventType &&
          ev.productId === productId &&
          ev.searchQuery === searchQuery &&
          new Date(ev.createdAt).getTime() >= cutoffMs
      );
    if (isRecentDup) {
      res.status(200).json({ ok: true, deduplicated: true });
      return;
    }

    db.analyticsEvents.push({
      id: `evt-${crypto.randomUUID()}`,
      sessionId,
      eventType,
      productId,
      categoryId,
      campaignCode,
      searchQuery,
      sourceChannel,
      valueMwk,
      createdAt: nowIso(),
    });
    if (db.analyticsEvents.length > 5000) {
      db.analyticsEvents = db.analyticsEvents.slice(-5000);
    }
    saveStore(db);
    res.status(201).json({ ok: true });
  });

  // Customer Marketing Consent Opt-In / Self-Service Opt-Out
  app.post('/api/customers/consent', (req, res) => {
    if (!enforceRateLimit(req, res, 'customer-consent', 20, 60_000)) return;
    const body = req.body as Record<string, unknown>;
    const rawPhone = cleanString(body.phone, 40);
    const phoneKey = normalizePhone(rawPhone);
    if (phoneKey.length < 7) {
      res.status(400).json({ error: 'Please provide a valid phone number.' });
      return;
    }
    const customerName = cleanString(body.customerName, 120) || 'Triple F Customer';
    const marketingOptIn = Boolean(body.marketingOptIn);
    const source =
      body.source === 'checkout' || body.source === 'self_service' ? body.source : 'self_service';

    const db = getStore();
    const consents = (db.customerConsents ??= []);
    const timestamp = nowIso();
    const existing = consents.find((c) => c.phoneKey === phoneKey);
    if (existing) {
      existing.rawPhone = rawPhone;
      if (customerName !== 'Triple F Customer') existing.customerName = customerName;
      existing.marketingOptIn = marketingOptIn;
      existing.consentSource = source;
      if (marketingOptIn) {
        existing.consentedAt = timestamp;
        existing.optedOutAt = null;
      } else {
        existing.optedOutAt = timestamp;
      }
      existing.updatedAt = timestamp;
    } else {
      consents.unshift({
        phoneKey,
        rawPhone,
        customerName,
        marketingOptIn,
        consentSource: source,
        consentedAt: marketingOptIn ? timestamp : '',
        optedOutAt: marketingOptIn ? null : timestamp,
        updatedAt: timestamp,
      });
    }

    db.analyticsEvents.push({
      id: `evt-${crypto.randomUUID()}`,
      sessionId: cleanString(body.sessionId, 80) || 'consent-self-service',
      eventType: 'consent_update',
      createdAt: timestamp,
    });
    saveStore(db);

    res.json({
      ok: true,
      phoneKey,
      marketingOptIn,
      updatedAt: timestamp,
    });
  });

  // Verified Customer Order Lookup (requires BOTH matching Order Reference and canonical Phone digits)
  app.get('/api/orders/lookup', (req, res) => {
    const ref = cleanString(req.query.ref, 40).toUpperCase();
    const phoneRaw = cleanString(req.query.phone, 40);
    if (!ref || normalizePhone(phoneRaw).length < 7) {
      res.status(400).json({ error: 'Enter both your order reference and phone number.' });
      return;
    }
    const db = getStore();
    const match = db.orders.find(
      (o) => o.reference.toUpperCase() === ref && phonesMatch(o.customerPhone, phoneRaw)
    );
    if (!match) {
      res.status(404).json({
        error: 'No matching order found. Please check your reference and phone number.',
      });
      return;
    }

    // Also return verified customer's previous orders for convenient reordering (cost/notes stripped)
    const customerHistory = db.orders
      .filter((o) => phonesMatch(o.customerPhone, phoneRaw))
      .slice(0, 5)
      .map((o) => ({
        id: o.id,
        reference: o.reference,
        customerName: o.customerName,
        deliveryMethod: o.deliveryMethod,
        deliveryAreaName: o.deliveryAreaName,
        scheduledCycleNote: o.scheduledCycleNote,
        items: o.items.map((item) => ({ ...item, unitCostMwk: null })),
        subtotalMwk: o.subtotalMwk,
        deliveryFeeMwk: o.deliveryFeeMwk,
        totalMwk: o.totalMwk,
        status: o.status,
        createdAt: o.createdAt,
      }));

    res.json({ order: sanitizeOrderForCustomer(match), customerHistory });
  });

  // Live pre-checkout basket revalidation (never allows silent price/stock drift)
  app.post('/api/orders/revalidate', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const rawItems = Array.isArray(body.items) ? body.items : [];
    const db = getStore();

    const changes: {
      productId: string;
      productName: string;
      reason: 'missing' | 'unavailable' | 'insufficient_stock' | 'price_changed';
      previousPriceMwk?: number;
      currentPriceMwk?: number;
      availableStock?: number | null;
      message: string;
    }[] = [];

    const validatedItems: {
      productId: string;
      productName: string;
      priceMwk: number;
      quantity: number;
      availability: AvailabilityStatus;
      stockQuantity: number | null;
      lineTotalMwk: number;
    }[] = [];

    let updatedSubtotalMwk = 0;

    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const entry = raw as Record<string, unknown>;
      const productId = cleanString(entry.productId, 80);
      const quantity = Math.max(1, Math.floor(cleanNumber(entry.quantity, 1)));
      const expectedPriceMwk =
        entry.expectedPriceMwk !== undefined ? Math.round(cleanNumber(entry.expectedPriceMwk, -1)) : undefined;

      const prod = db.products.find((p) => p.id === productId && p.published);
      if (!prod) {
        changes.push({
          productId,
          productName: cleanString(entry.productName, 120) || 'Harvest item',
          reason: 'missing',
          message: 'This item is no longer published on today’s harvest list.',
        });
        continue;
      }

      if (prod.availability === 'out_of_stock' || prod.stockQuantity === 0) {
        changes.push({
          productId: prod.id,
          productName: prod.name,
          reason: 'unavailable',
          currentPriceMwk: prod.priceMwk,
          availableStock: prod.stockQuantity,
          message: `"${prod.name}" is currently unavailable.`,
        });
        continue;
      }

      if (prod.stockQuantity !== null && prod.stockQuantity < quantity) {
        changes.push({
          productId: prod.id,
          productName: prod.name,
          reason: 'insufficient_stock',
          currentPriceMwk: prod.priceMwk,
          availableStock: prod.stockQuantity,
          message: `Only ${prod.stockQuantity} unit(s) available for "${prod.name}" (requested ${quantity}).`,
        });
      }

      if (expectedPriceMwk !== undefined && expectedPriceMwk >= 0 && expectedPriceMwk !== prod.priceMwk) {
        changes.push({
          productId: prod.id,
          productName: prod.name,
          reason: 'price_changed',
          previousPriceMwk: expectedPriceMwk,
          currentPriceMwk: prod.priceMwk,
          message: `"${prod.name}" price updated from MWK ${expectedPriceMwk.toLocaleString()} to MWK ${prod.priceMwk.toLocaleString()}.`,
        });
      }

      const effectiveQty =
        prod.stockQuantity !== null ? Math.max(0, Math.min(quantity, prod.stockQuantity)) : quantity;
      const lineTotalMwk = prod.priceMwk * effectiveQty;
      updatedSubtotalMwk += lineTotalMwk;
      validatedItems.push({
        productId: prod.id,
        productName: prod.name,
        priceMwk: prod.priceMwk,
        quantity: effectiveQty,
        availability: prod.availability,
        stockQuantity: prod.stockQuantity,
        lineTotalMwk,
      });
    }

    const deliveryWindow = computeDeliveryWindowStatus(db.deliveryConfig);
    res.json({
      valid: changes.length === 0 && validatedItems.length > 0,
      changes,
      updatedSubtotalMwk,
      items: validatedItems,
      deliveryWindow,
    });
  });

  // Honest WhatsApp Handoff Stage Recording (opening WhatsApp != sent or confirmed)
  app.post('/api/orders/:reference/handoff', (req, res) => {
    if (!enforceRateLimit(req, res, 'order-handoff', 25, 60_000)) return;
    const reference = cleanString(req.params.reference, 40).toUpperCase();
    const body = req.body as Record<string, unknown>;
    const phone = cleanString(body.phone, 40);
    const stage = body.stage === 'customer_sent_reported' ? 'customer_sent_reported' : body.stage === 'whatsapp_opened' ? 'whatsapp_opened' : null;

    if (!reference || normalizePhone(phone).length < 7 || !stage) {
      res.status(400).json({ error: 'Valid order reference, phone, and handoff stage are required.' });
      return;
    }

    const db = getStore();
    const order = db.orders.find(
      (o) => o.reference.toUpperCase() === reference && phonesMatch(o.customerPhone, phone)
    );
    if (!order) {
      res.status(404).json({ error: 'Order verification failed.' });
      return;
    }

    const timestamp = nowIso();
    if (stage === 'whatsapp_opened') {
      if (!order.whatsappOpenedAt) order.whatsappOpenedAt = timestamp;
      if (!order.handoffStage || order.handoffStage === 'prepared') {
        order.handoffStage = 'whatsapp_opened';
      }
    } else if (stage === 'customer_sent_reported') {
      if (!order.customerSentAt) order.customerSentAt = timestamp;
      if (
        !order.handoffStage ||
        order.handoffStage === 'prepared' ||
        order.handoffStage === 'whatsapp_opened'
      ) {
        order.handoffStage = 'customer_sent_reported';
        order.statusHistory.push({
          status: order.status,
          changedAt: timestamp,
          changedBy: 'Customer Self-Report',
          note: 'Customer reported sending WhatsApp message; awaiting farm team confirmation.',
        });
      }
    }
    order.updatedAt = timestamp;
    saveStore(db);
    res.json({ order: sanitizeOrderForCustomer(order) });
  });

  // Customer Order Submission (server-authoritative prices, duplicate line aggregation, stock, idempotency, & consent)
  app.post('/api/orders', (req, res) => {
    if (!enforceRateLimit(req, res, 'orders-create', 15, 60_000)) return;
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const idempotencyKey =
      cleanString(req.headers['idempotency-key'], 100) ||
      cleanString(body.idempotencyKey, 100);

    const customerName = cleanString(body.customerName, 120);
    const customerPhone = cleanString(body.customerPhone, 40);
    const deliveryMethod = body.deliveryMethod === 'pickup' ? 'pickup' : 'delivery';
    const deliveryAreaId = cleanString(body.deliveryAreaId, 80);
    const deliveryAddress = cleanString(body.deliveryAddress, 300);
    const deliveryInstructions = cleanString(body.deliveryInstructions, 400);
    const preferredDeliveryWindow = cleanString(body.preferredDeliveryWindow, 120);
    const acceptNextCycle = Boolean(body.acceptNextCycle);
    const marketingOptIn = body.marketingOptIn === true;
    const sessionId = cleanString(body.sessionId, 80);
    const campaignCode = cleanString(body.campaignCode, 40);
    const orderChannel: 'whatsapp' | 'web' = body.orderChannel === 'whatsapp' ? 'whatsapp' : 'web';
    const rawItems = Array.isArray(body.items) ? body.items : [];

    const validPaymentMethods: PaymentMethod[] = [
      'cash_on_delivery',
      'airtel_money',
      'tnm_mpamba',
      'bank_transfer',
      'farm_cash',
    ];
    const paymentMethod: PaymentMethod = validPaymentMethods.includes(
      body.paymentMethod as PaymentMethod
    )
      ? (body.paymentMethod as PaymentMethod)
      : deliveryMethod === 'pickup'
        ? 'farm_cash'
        : 'cash_on_delivery';

    if (customerName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    if (normalizePhone(customerPhone).length < 7) {
      res.status(400).json({ error: 'Please enter a valid Malawi or international phone number.' });
      return;
    }
    if (rawItems.length === 0 || rawItems.length > 50) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    // Aggregate duplicate productId entries BEFORE stock & total validation
    const aggregatedQuantities = new Map<string, number>();
    for (const rawItem of rawItems) {
      if (!rawItem || typeof rawItem !== 'object') {
        res.status(400).json({ error: 'Invalid cart item payload.' });
        return;
      }
      const itemObj = rawItem as Record<string, unknown>;
      const productId = cleanString(itemObj.productId, 80);
      const quantity = Math.floor(cleanNumber(itemObj.quantity, 0));
      if (!productId || quantity < 1 || quantity > 100) {
        res.status(400).json({ error: 'Invalid product quantity.' });
        return;
      }
      aggregatedQuantities.set(productId, (aggregatedQuantities.get(productId) || 0) + quantity);
    }

    if (idempotencyKey) {
      const existingOrder = db.orders.find((o) => o.idempotencyKey === idempotencyKey);
      if (existingOrder) {
        const incomingHash = buildOrderPayloadHash({
          customerName,
          customerPhone,
          deliveryMethod,
          deliveryAreaId,
          deliveryAddress,
          paymentMethod,
          items: Array.from(aggregatedQuantities.entries()).map(([productId, quantity]) => ({
            productId,
            quantity,
          })),
        });
        const existingHash = buildOrderPayloadHash({
          customerName: existingOrder.customerName,
          customerPhone: existingOrder.customerPhone,
          deliveryMethod: existingOrder.deliveryMethod,
          deliveryAreaId: existingOrder.deliveryAreaId,
          deliveryAddress: existingOrder.deliveryAddress,
          paymentMethod: existingOrder.paymentMethod,
          items: existingOrder.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        });
        if (incomingHash !== existingHash) {
          res.status(409).json({
            error: 'Idempotency key has already been used for a different order payload.',
          });
          return;
        }
        res.status(200).json({ order: sanitizeOrderForCustomer(existingOrder), deduplicated: true });
        return;
      }
    }

    const deliveryWindow = computeDeliveryWindowStatus(db.deliveryConfig);

    if (deliveryMethod === 'delivery') {
      if (!deliveryWindow.currentCycleOpen && !db.deliveryConfig.allowNextCycleQueueing) {
        res.status(400).json({
          error: `${deliveryWindow.bannerMessage} Please choose Farm Pickup or check back for the next Wednesday run.`,
        });
        return;
      }
      if (!deliveryWindow.currentCycleOpen && db.deliveryConfig.allowNextCycleQueueing && !acceptNextCycle) {
        res.status(400).json({
          error: 'Please confirm that your order will be delivered on the next scheduled Wednesday run.',
        });
        return;
      }
    } else if (!db.deliveryConfig.pickupAvailable) {
      res.status(400).json({ error: 'Farm pickup is currently unavailable.' });
      return;
    }

    let deliveryAreaName = 'Farm Pickup (Airwing Old Airport)';
    // Triple F Free Delivery Policy: MWK 0 across all served Lilongwe zones & pickup, with no minimum order
    const deliveryFeeMwk = 0;

    if (deliveryMethod === 'delivery') {
      const area = db.deliveryConfig.areas.find((a) => a.id === deliveryAreaId && a.active);
      if (!area) {
        res.status(400).json({ error: 'Please select a Lilongwe delivery area.' });
        return;
      }
      if (deliveryAddress.length < 4) {
        res.status(400).json({ error: 'Please provide your plot, road, or nearby landmark.' });
        return;
      }
      deliveryAreaName = area.name;
    }

    const validatedItems: OrderItem[] = [];
    let subtotalMwk = 0;

    for (const [productId, quantity] of aggregatedQuantities.entries()) {
      const product = db.products.find((p) => p.id === productId && p.published);
      if (!product) {
        res.status(400).json({ error: 'One or more products in your cart are unavailable.' });
        return;
      }
      if (product.availability === 'out_of_stock' || product.stockQuantity === 0) {
        res.status(400).json({
          error: `"${product.name}" is currently unavailable. Please remove it from your cart.`,
        });
        return;
      }
      if (product.stockQuantity !== null && product.stockQuantity < quantity) {
        res.status(400).json({
          error: `Only ${product.stockQuantity} unit(s) available for "${product.name}".`,
        });
        return;
      }

      const lineTotalMwk = product.priceMwk * quantity;
      subtotalMwk += lineTotalMwk;
      validatedItems.push({
        productId: product.id,
        productName: product.name,
        categoryId: product.categoryId,
        unit: product.unit,
        unitPriceMwk: product.priceMwk,
        unitCostMwk: product.unitCostMwk,
        quantity,
        lineTotalMwk,
      });
    }

    const timestamp = nowIso();
    for (const ordered of validatedItems) {
      const prod = db.products.find((p) => p.id === ordered.productId);
      if (prod && prod.stockQuantity !== null) {
        const prevAvail = prod.availability;
        prod.stockQuantity = Math.max(0, prod.stockQuantity - ordered.quantity);
        if (prod.stockQuantity === 0) {
          prod.availability = 'out_of_stock';
        } else if (prod.stockQuantity <= 3 && prod.availability === 'available') {
          prod.availability = 'low_stock';
        }
        if (prod.availability !== prevAvail) {
          prod.availabilityHistory.push({
            status: prod.availability,
            stockQuantity: prod.stockQuantity,
            changedAt: timestamp,
            changedBy: 'Order Stock Deduction',
          });
        }
        prod.updatedAt = timestamp;
      }
    }

    const referralCode = cleanString(body.referralCode, 40).toUpperCase();
    let appliedDiscountMwk = 0;
    if (referralCode) {
      const refCheck = validateReferralCode(db, referralCode, customerPhone);
      if (refCheck.valid) {
        appliedDiscountMwk = Math.min(subtotalMwk, refCheck.discountMwk);
        const rec = (db.referralRecords || []).find((r) => r.code.toUpperCase() === referralCode);
        if (rec) rec.usesCount += 1;
      }
    }

    db.orderSequence += 1;
    const seqStr = String(db.orderSequence).padStart(4, '0');
    const year = new Date().getFullYear();
    const reference = `TF-${year}-${seqStr}`;
    const isNextCycleOrder = deliveryMethod === 'delivery' && !deliveryWindow.currentCycleOpen;
    const scheduledDeliveryDate = computeNextDeliveryDateIso(db.deliveryConfig, isNextCycleOrder);

    const scheduledCycleNote =
      deliveryMethod === 'pickup'
        ? `Farm Pickup — ${db.deliveryConfig.pickupLocation}`
        : deliveryWindow.currentCycleOpen
          ? `Scheduled for ${scheduledDeliveryDate} (${db.deliveryConfig.deliveryDays.join(', ')})`
          : `Scheduled for next cycle (${scheduledDeliveryDate})`;

    const newOrder: Order = {
      id: `ord-${crypto.randomUUID()}`,
      reference,
      customerName,
      customerPhone,
      deliveryMethod,
      deliveryAreaId: deliveryMethod === 'pickup' ? 'pickup' : deliveryAreaId,
      deliveryAreaName,
      deliveryAddress: deliveryMethod === 'pickup' ? db.deliveryConfig.pickupLocation : deliveryAddress,
      deliveryInstructions,
      preferredDeliveryWindow: preferredDeliveryWindow || 'Wednesday route',
      scheduledCycleNote,
      scheduledDeliveryDate,
      isNextCycleOrder,
      items: validatedItems,
      subtotalMwk,
      deliveryFeeMwk,
      discountMwk: appliedDiscountMwk,
      refundedMwk: 0,
      totalMwk: Math.max(0, subtotalMwk + deliveryFeeMwk - appliedDiscountMwk),
      paymentStatus: 'unpaid',
      paymentMethod,
      paidAmountMwk: 0,
      campaignCode: campaignCode || (referralCode ? `REF:${referralCode}` : ''),
      assignedDriver: '',
      marketingOptIn,
      status: 'pending',
      orderChannel,
      handoffStage: orderChannel === 'whatsapp' ? 'prepared' : 'awaiting_review',
      idempotencyKey: idempotencyKey || undefined,
      statusHistory: [
        {
          status: 'pending',
          changedAt: timestamp,
          changedBy: orderChannel === 'whatsapp' ? 'WhatsApp Basket Prepared' : 'Customer Checkout',
        },
      ],
      adminNotes: '',
      dispatchedAt: null,
      deliveredAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    db.orders.unshift(newOrder);

    if (sessionId && db.featureFlags?.experiments !== false) {
      for (const exp of db.experiments || []) {
        if (exp.status === 'active') {
          recordExperimentEvent(db, {
            experimentId: exp.id,
            moduleId: exp.moduleId,
            variantId: cleanString(body.experimentVariantId, 60) || 'control_holdout',
            subjectKey: sessionId,
            sessionId,
            eventType: 'order_completed',
            orderId: newOrder.id,
            valueMwk: newOrder.totalMwk,
          });
        }
      }
    }

    if (marketingOptIn) {
      const consents = (db.customerConsents ??= []);
      const phoneKey = normalizePhone(customerPhone);
      if (phoneKey) {
        const existingConsent = consents.find((c) => c.phoneKey === phoneKey);
        if (existingConsent) {
          existingConsent.rawPhone = customerPhone;
          existingConsent.customerName = customerName;
          existingConsent.marketingOptIn = true;
          existingConsent.consentSource = 'checkout';
          existingConsent.consentedAt = timestamp;
          existingConsent.optedOutAt = null;
          existingConsent.updatedAt = timestamp;
        } else {
          consents.unshift({
            phoneKey,
            rawPhone: customerPhone,
            customerName,
            marketingOptIn: true,
            consentSource: 'checkout',
            consentedAt: timestamp,
            optedOutAt: null,
            updatedAt: timestamp,
          });
        }
      }
    }

    if (sessionId) {
      db.analyticsEvents.push({
        id: `evt-${crypto.randomUUID()}`,
        sessionId,
        eventType: orderChannel === 'whatsapp' ? 'whatsapp_checkout' : 'order_completed',
        campaignCode: campaignCode || undefined,
        createdAt: timestamp,
      });
    }
    saveStore(db);

    res.status(201).json({ order: sanitizeOrderForCustomer(newOrder) });
  });

  // Customer feedback submission
  app.post('/api/feedback', (req, res) => {
    if (!enforceRateLimit(req, res, 'feedback-create', 10, 60_000)) return;
    const body = req.body as Record<string, unknown>;
    const orderReference = cleanString(body.orderReference, 40).toUpperCase();
    const customerName = cleanString(body.customerName, 100);
    const comment = cleanString(body.comment, 800);
    const rating = Math.min(5, Math.max(1, Math.round(cleanNumber(body.rating, 5))));

    if (customerName.length < 2) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }
    if (comment.length < 5) {
      res.status(400).json({ error: 'Please share a short comment (at least 5 characters).' });
      return;
    }

    const db = getStore();
    const feedback = {
      id: `fb-${crypto.randomUUID()}`,
      orderReference,
      customerName,
      rating,
      comment,
      createdAt: nowIso(),
    };
    db.feedbacks.unshift(feedback);
    saveStore(db);
    res.status(201).json({ feedback });
  });

  // Customer / Grower Enquiry Submission
  app.post('/api/enquiries', (req, res) => {
    if (!enforceRateLimit(req, res, 'enquiries-create', 12, 60_000)) return;
    const body = req.body as Record<string, unknown>;
    const validTypes: EnquiryType[] = [
      'product_request',
      'grower_supply',
      'customer_support',
      'partnership',
    ];
    const type: EnquiryType = validTypes.includes(body.type as EnquiryType)
      ? (body.type as EnquiryType)
      : 'product_request';

    const validMethods = ['whatsapp', 'phone', 'email'] as const;
    const preferredContactMethod = validMethods.includes(
      body.preferredContactMethod as (typeof validMethods)[number]
    )
      ? (body.preferredContactMethod as 'whatsapp' | 'phone' | 'email')
      : 'whatsapp';

    const productId = cleanString(body.productId, 80) || undefined;
    const productName = cleanString(body.productName, 140) || undefined;
    const name = cleanString(body.name, 120);
    const phone = cleanString(body.phone, 40);
    const email = cleanString(body.email, 140);
    const location = cleanString(body.location, 160);
    const produceOrTopic = cleanString(body.produceOrTopic, 200) || productName || '';
    const estimatedVolume = cleanString(body.estimatedVolume, 120);
    const requestedQtyText = cleanString(body.requestedQtyText, 120) || estimatedVolume;
    const preferredTimeframe = cleanString(body.preferredTimeframe, 120);
    const message = cleanString(body.message, 1500);
    const sessionId = cleanString(body.sessionId, 80);

    if (name.length < 2) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }
    if (phone.replace(/\D/g, '').length < 7 && !email.includes('@')) {
      res.status(400).json({ error: 'Please provide a valid phone number or email address.' });
      return;
    }
    if (message.length < 5) {
      res.status(400).json({ error: 'Please share a brief note (at least 5 characters).' });
      return;
    }

    const db = getStore();
    const timestamp = nowIso();
    const enquiry = {
      id: `enq-${crypto.randomUUID()}`,
      type,
      productId,
      productName,
      preferredContactMethod,
      name,
      phone,
      email,
      location,
      produceOrTopic,
      estimatedVolume,
      requestedQtyText,
      preferredTimeframe,
      message,
      status: 'new' as EnquiryStatus,
      adminNotes: '',
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    db.enquiries.unshift(enquiry);
    if (sessionId) {
      db.analyticsEvents.push({
        id: `evt-${crypto.randomUUID()}`,
        sessionId,
        eventType: 'enquiry_submitted',
        productId,
        createdAt: timestamp,
      });
    }
    saveStore(db);

    res.status(201).json({ enquiryId: enquiry.id, submittedAt: timestamp });
  });

  // ---------------------------------------------------------------------------
  // AUTHENTICATION API (Owner Master Access + Individual Team Accounts + RBAC)
  // ---------------------------------------------------------------------------
  app.get('/api/auth/status', (_req, res) => {
    const db = getStore();
    ensureOwnerAndManagerAccounts(db);
    const ownerClaimed = Boolean(
      db.ownerSecurity?.masterCodeHash || db.adminUsers.some((u) => u.role === 'owner' && u.active)
    );
    const envPasscodeConfigured = getEnvPasscode().length >= 6;
    res.json({
      ownerClaimed,
      ownerSecurityInitialized: Boolean(db.ownerSecurity?.masterCodeHash),
      envPasscodeConfigured,
    });
  });

  app.post('/api/auth/claim-owner', (req, res) => {
    if (!enforceRateLimit(req, res, 'auth-claim', 8, 60_000)) return;
    const db = getStore();
    ensureOwnerAndManagerAccounts(db);
    if (db.ownerSecurity?.masterCodeHash || db.adminUsers.some((u) => u.role === 'owner')) {
      res.status(409).json({
        error: 'Owner access is already initialized. Please sign in via Owner Access or Team Sign In.',
      });
      return;
    }
    res.status(403).json({
      error: 'Owner master access is configured server-side. Sign in via Owner Access.',
    });
  });

  app.post('/api/auth/login', (req, res) => {
    if (!enforceRateLimit(req, res, 'auth-login', 12, 60_000)) return;
    const body = req.body as Record<string, unknown>;
    const email = cleanString(body.email, 140).toLowerCase();
    const password = typeof body.password === 'string' ? body.password : '';
    const requestedMode = body.mode === 'owner' ? 'owner' : body.mode === 'team' ? 'team' : 'auto';

    const db = getStore();
    if (ensureOwnerAndManagerAccounts(db)) {
      saveStore(db);
    }

    const ttlHours = db.ownerSecurity?.ownerSettings?.sessionTimeoutHours ?? 12;
    const ownerEmail = (db.ownerSecurity?.ownerEmail || 'owner@triplefpermaculture.mw').toLowerCase();
    const isOwnerAttempt =
      requestedMode === 'owner' ||
      (requestedMode === 'auto' && (!email || email === ownerEmail));

    if (isOwnerAttempt) {
      if (!verifyOwnerMasterSecret(db, password)) {
        appendAuditLog(db, {
          actorId: 'anonymous',
          actorName: email || 'Owner Access',
          actorRole: 'owner',
          action: 'login_failed',
          entityType: 'security',
          entityId: 'owner-auth',
          summary: `Rejected owner master access attempt from ${maskIpAddress(getClientIp(req))}`,
        });
        saveStore(db);
        res.status(401).json({ error: 'Invalid owner master access code.' });
        return;
      }

      const timestamp = nowIso();
      const sessionId = crypto.randomUUID();
      const ownerUser: PublicAdminUser = {
        id: 'master-owner',
        name: db.ownerSecurity?.ownerName || 'Triple F Owner',
        email: ownerEmail,
        role: 'owner',
        active: true,
        createdAt: db.ownerSecurity?.masterCodeUpdatedAt || timestamp,
        lastLoginAt: timestamp,
      };
      const token = signSessionToken(ownerUser, {
        jti: sessionId,
        mcv: db.ownerSecurity?.masterCodeVersion ?? 1,
        ttlHours,
      });
      recordAdminSession(db, req, ownerUser, sessionId, ttlHours);
      appendAuditLog(db, {
        actorId: ownerUser.id,
        actorName: ownerUser.name,
        actorRole: 'owner',
        action: 'owner_login',
        entityType: 'security',
        entityId: sessionId,
        summary: `Owner authenticated via master access (${maskIpAddress(getClientIp(req))})`,
      });
      saveStore(db);
      setSessionCookie(req, res, token, ttlHours);
      res.json({ token, user: ownerUser });
      return;
    }

    if (!email || !password) {
      res.status(400).json({ error: 'Work email and personal password are required.' });
      return;
    }

    const user = db.adminUsers.find((u) => u.email.toLowerCase() === email);
    if (!user || !user.active || !verifyPassword(password, user.passwordHash, user.passwordSalt)) {
      appendAuditLog(db, {
        actorId: user?.id || 'anonymous',
        actorName: email,
        actorRole: user?.role || 'staff',
        action: 'login_failed',
        entityType: 'security',
        entityId: user?.id || 'team-auth',
        summary: `Rejected team sign-in for ${email} from ${maskIpAddress(getClientIp(req))}`,
      });
      saveStore(db);
      res.status(401).json({ error: 'Invalid work email or password.' });
      return;
    }

    const timestamp = nowIso();
    const sessionId = crypto.randomUUID();
    user.lastLoginAt = timestamp;
    const publicUser = sanitizeAdminUser(user);
    const token = signSessionToken(publicUser, { jti: sessionId, ttlHours });
    recordAdminSession(db, req, publicUser, sessionId, ttlHours);
    appendAuditLog(db, {
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      action: 'team_login',
      entityType: 'session',
      entityId: sessionId,
      summary: `${user.name} (${user.role}) signed in (${maskIpAddress(getClientIp(req))})`,
    });
    saveStore(db);
    setSessionCookie(req, res, token, ttlHours);
    res.json({ token, user: publicUser });
  });

  app.post('/api/auth/logout', requireAuth(), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    if (actor.jti && Array.isArray(db.adminSessions)) {
      const rec = db.adminSessions.find((s) => s.sessionId === actor.jti);
      if (rec && !rec.revoked) {
        rec.revoked = true;
        rec.revokedAt = nowIso();
        rec.revokedBy = actor.name;
        appendAuditLog(db, {
          actorId: actor.userId,
          actorName: actor.name,
          actorRole: actor.role,
          action: 'session_signed_out',
          entityType: 'session',
          entityId: rec.sessionId,
          summary: `${actor.name} signed out`,
        });
        saveStore(db);
      }
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth(), (req: AuthedRequest, res) => {
    res.json({ user: req.adminSession });
  });

  // ---------------------------------------------------------------------------
  // PROTECTED MANAGEMENT COMMAND CENTRE API (Server-Verified 7-Role RBAC)
  // ---------------------------------------------------------------------------
  app.get(
    '/api/admin/overview',
    requireAuth(['owner', 'manager', 'operations_staff', 'catalogue_staff', 'grower', 'driver', 'staff']),
    async (req: AuthedRequest, res) => {
      const liveDb = getStore();
      const actor = req.adminSession!;
      const role = actor.role;
      const isFinanceAllowed = role === 'owner' || role === 'manager';
      const isDemoMode = isFinanceAllowed && (req.query.demo === '1' || req.query.demo === 'true');
      const activeDb = isDemoMode ? createIsolatedDemoDatabase(liveDb) : liveDb;
      const rawPeriod = cleanString(req.query.period, 10) as ReportingPeriod;
      const period: ReportingPeriod = ['7d', '30d', '90d', 'all'].includes(rawPeriod)
        ? rawPeriod
        : '30d';

      const baseAnalytics = buildManagementAnalytics(activeDb, period);
      const omegaLab = isFinanceAllowed
        ? await buildOmegaLabReport(activeDb, baseAnalytics)
        : undefined;
      const analytics = { ...baseAnalytics, isDemoMode, omegaLab };
      const deliveryWindow = computeDeliveryWindowStatus(activeDb.deliveryConfig);

      // Strictly scope returned collections and sensitive fields by role
      const canSeeCatalogueCosts = role === 'owner' || role === 'manager';
      const scopedProducts = activeDb.products.map((p) =>
        canSeeCatalogueCosts ? p : { ...p, unitCostMwk: null }
      );
      const canSeeOrders = ['owner', 'manager', 'operations_staff', 'staff'].includes(role);
      const scopedOrders = canSeeOrders
        ? activeDb.orders.map((o) =>
            canSeeCatalogueCosts
              ? o
              : { ...o, items: o.items.map((item) => ({ ...item, unitCostMwk: null })) }
          )
        : [];
      const canSeeDriverStops = ['owner', 'manager', 'operations_staff', 'driver'].includes(role);
      const canSeeGrowerSubs = ['owner', 'manager', 'operations_staff', 'catalogue_staff', 'grower'].includes(role);
      const scopedGrowerSubs = canSeeGrowerSubs
        ? (liveDb.growerSubmissions || []).filter((s) =>
            role === 'grower' ? s.growerUserId === actor.userId : true
          )
        : [];
      const canSeeInbox = ['owner', 'manager', 'catalogue_staff'].includes(role);
      const scopedImports = canSeeInbox
        ? (liveDb.documentImports || []).map((d) => ({
            ...d,
            rollbackSnapshot: undefined,
          }))
        : [];

      const safeAnalytics = isFinanceAllowed
        ? analytics
        : {
            ...analytics,
            financials: {
              ...analytics.financials,
              verifiedCostOfGoodsMwk: null,
              verifiedGrossProfitMwk: null,
              verifiedGrossMarginPct: null,
              estimatedOperatingProfitMwk: null,
            },
            customerIntelligence:
              role === 'driver' || role === 'grower' || role === 'catalogue_staff'
                ? {
                    ...analytics.customerIntelligence,
                    customers: [],
                    cohorts: [],
                  }
                : analytics.customerIntelligence,
          };

      res.json({
        isDemoMode,
        roleScope: role,
        analytics: safeAnalytics,
        categories: [...activeDb.categories].sort((a, b) => a.sortOrder - b.sortOrder),
        products: scopedProducts,
        harvestEditions: [...(activeDb.harvestEditions || [])].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt)
        ),
        orders: scopedOrders,
        deliveryConfig: activeDb.deliveryConfig,
        deliveryWindow,
        enquiries: ['owner', 'manager', 'operations_staff', 'staff'].includes(role)
          ? activeDb.enquiries
          : [],
        feedbacks: isFinanceAllowed || role === 'operations_staff' ? activeDb.feedbacks : [],
        productFollows: ['owner', 'manager', 'operations_staff', 'catalogue_staff', 'staff'].includes(role)
          ? activeDb.productFollows
          : [],
        intelligenceConfig: activeDb.intelligenceConfig,
        campaigns: isFinanceAllowed ? activeDb.campaigns : [],
        expenses: isFinanceAllowed ? activeDb.expenses : [],
        auditLogs:
          role === 'owner'
            ? liveDb.auditLogs.slice(0, 120)
            : isFinanceAllowed
              ? liveDb.auditLogs
                  .filter(
                    (l) =>
                      l.entityType !== 'security' &&
                      l.action !== 'owner_login' &&
                      l.action !== 'owner_master_code_changed' &&
                      l.action !== 'owner_settings_updated'
                  )
                  .slice(0, 100)
              : [],
        siteContent: activeDb.siteContent,
        adminUsers: role === 'owner' ? liveDb.adminUsers.map(sanitizeAdminUser) : [],
        customerConsents: isFinanceAllowed ? liveDb.customerConsents || [] : [],
        outreachLogs: isFinanceAllowed ? liveDb.outreachLogs || [] : [],
        documentImports: scopedImports,
        growerSubmissions: scopedGrowerSubs,
        driverDeliveries: canSeeDriverStops ? buildDriverStops(liveDb, actor) : [],
        sourcingRecords: ['owner', 'manager', 'operations_staff', 'catalogue_staff'].includes(role)
          ? (liveDb.sourcingRecords || []).map((s) =>
              isFinanceAllowed ? s : { ...s, estimatedCostMwk: null }
            )
          : [],
        ownerSettings: liveDb.ownerSecurity?.ownerSettings,
      });
    }
  );

  // Intelligence Engine Q&A (Grounded Gemini + Deterministic Fallback, Rate-Limited & Audited)
  app.post(
    '/api/admin/intelligence/ask',
    requireAuth(['owner', 'manager', 'staff']),
    async (req: AuthedRequest, res) => {
      if (!enforceRateLimit(req, res, 'admin-intel-ask', 15, 60_000)) return;
      const body = req.body as Record<string, unknown>;
      const question = cleanString(body.question, 300);
      const isDemoMode = Boolean(body.demo);
      if (question.length < 3) {
        res.status(400).json({ error: 'Please enter a management question.' });
        return;
      }
      const liveDb = getStore();
      const targetDb = isDemoMode ? createIsolatedDemoDatabase(liveDb) : liveDb;
      const answer = await askOmegaBusinessQuestion(targetDb, question);
      const actor = req.adminSession!;
      appendAuditLog(liveDb, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'intelligence_queried',
        entityType: 'intelligence',
        entityId: answer.id,
        summary: `Queried AI/BI engine (${answer.analysisMode || 'deterministic'}${isDemoMode ? ', Demo Mode' : ''}): "${question.slice(0, 80)}"`,
      });
      saveStore(liveDb);
      res.json({ answer });
    }
  );

  // Intelligence Lab Governance Overrides (Smart Ranking, Basket Suggestions, Pin/Suppress)
  app.put(
    '/api/admin/intelligence/config',
    requireAuth(['owner', 'manager']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const body = req.body as Record<string, unknown>;
      const validIds = new Set(db.products.map((p) => p.id));

      const nextConfig = {
        smartRankingEnabled:
          body.smartRankingEnabled !== undefined
            ? Boolean(body.smartRankingEnabled)
            : db.intelligenceConfig.smartRankingEnabled,
        basketRecommendationsEnabled:
          body.basketRecommendationsEnabled !== undefined
            ? Boolean(body.basketRecommendationsEnabled)
            : db.intelligenceConfig.basketRecommendationsEnabled,
        pinnedProductIds: Array.isArray(body.pinnedProductIds)
          ? body.pinnedProductIds
              .map((id) => cleanString(id, 80))
              .filter((id) => validIds.has(id))
          : db.intelligenceConfig.pinnedProductIds,
        suppressedProductIds: Array.isArray(body.suppressedProductIds)
          ? body.suppressedProductIds
              .map((id) => cleanString(id, 80))
              .filter((id) => validIds.has(id))
          : db.intelligenceConfig.suppressedProductIds,
        updatedAt: nowIso(),
      };

      const actor = req.adminSession!;
      db.intelligenceConfig = nextConfig;
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'intelligence_config_updated',
        entityType: 'intelligence',
        entityId: 'omega-lab-config',
        summary: `Updated Intelligence Lab controls (smartRanking=${nextConfig.smartRankingEnabled}, basketRecs=${nextConfig.basketRecommendationsEnabled}, pinned=${nextConfig.pinnedProductIds.length}, suppressed=${nextConfig.suppressedProductIds.length})`,
      });
      saveStore(db);
      res.json({ intelligenceConfig: db.intelligenceConfig });
    }
  );

  // Seasonal Availability Waitlist Management
  app.patch(
    '/api/admin/product-follows/:id',
    requireAuth(['owner', 'manager', 'operations_staff', 'catalogue_staff', 'staff']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const follow = db.productFollows.find((f) => f.id === req.params.id);
      if (!follow) {
        res.status(404).json({ error: 'Waitlist entry not found.' });
        return;
      }
      const body = req.body as Record<string, unknown>;
      if (body.status === 'active' || body.status === 'notified') {
        follow.status = body.status;
      }
      const actor = req.adminSession!;
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'product_follow_updated',
        entityType: 'intelligence',
        entityId: follow.id,
        summary: `Marked waitlist request for "${follow.productName}" as ${follow.status}`,
      });
      saveStore(db);
      res.json({ follow });
    }
  );

  // Upload product photograph (owner/manager/catalogue_staff)
  app.post('/api/admin/uploads', requireAuth(['owner', 'manager', 'catalogue_staff']), (req, res) => {
    const body = req.body as Record<string, unknown>;
    const dataUrl = typeof body.dataUrl === 'string' ? body.dataUrl : '';
    const match = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if (!match) {
      res.status(400).json({ error: 'Please upload a valid PNG, JPEG, or WebP image.' });
      return;
    }
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 2.5 * 1024 * 1024) {
      res.status(400).json({ error: 'Image file must be under 2.5 MB.' });
      return;
    }
    const ext = detectImageExtension(buffer);
    if (!ext) {
      res.status(400).json({ error: 'Unsupported or corrupted image binary.' });
      return;
    }
    const filename = `farm-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
    const destPath = path.resolve(UPLOADS_DIR, filename);
    if (!destPath.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(400).json({ error: 'Invalid upload destination.' });
      return;
    }
    if (!fs.existsSync(UPLOADS_DIR)) {
      fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
    fs.writeFileSync(destPath, buffer);
    res.status(201).json({ imageUrl: `/uploads/${filename}` });
  });

  // Product CRUD (owner/manager/catalogue_staff)
  app.post('/api/admin/products', requireAuth(['owner', 'manager', 'catalogue_staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const name = cleanString(body.name, 140);
    const categoryId = cleanString(body.categoryId, 80);
    const priceMwk = Math.round(cleanNumber(body.priceMwk, -1));
    const unitCostMwk =
      body.unitCostMwk === null || body.unitCostMwk === '' || body.unitCostMwk === undefined
        ? null
        : Math.max(0, Math.round(cleanNumber(body.unitCostMwk, 0)));
    const unit = cleanString(body.unit, 80) || 'Per unit';
    const description = cleanString(body.description, 1000);
    const growingNotes = cleanString(body.growingNotes, 500);
    const imageUrl = cleanString(body.imageUrl, 500);
    const validAvailability: AvailabilityStatus[] = [
      'available',
      'seasonal',
      'low_stock',
      'out_of_stock',
    ];
    const availability: AvailabilityStatus = validAvailability.includes(
      body.availability as AvailabilityStatus
    )
      ? (body.availability as AvailabilityStatus)
      : 'available';
    const stockQuantity =
      body.stockQuantity === null || body.stockQuantity === '' || body.stockQuantity === undefined
        ? null
        : Math.max(0, Math.floor(cleanNumber(body.stockQuantity, 0)));
    const published = body.published !== undefined ? Boolean(body.published) : true;

    if (name.length < 2) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    if (!db.categories.some((c) => c.id === categoryId)) {
      res.status(400).json({ error: 'Please select a valid category.' });
      return;
    }
    if (priceMwk <= 0) {
      res.status(400).json({ error: 'Price in MWK must be greater than zero.' });
      return;
    }
    if (stockQuantity === 0 && (availability === 'available' || availability === 'low_stock')) {
      res.status(400).json({
        error: 'Zero-stock items cannot be marked In Stock or Limited Stock. Update stock above 0 or set Currently Unavailable.',
      });
      return;
    }

    const validKinds: ProductKind[] = [
      'vegetable',
      'fruit',
      'herb',
      'poultry',
      'egg',
      'seedling',
      'preserve',
    ];
    const productKind: ProductKind = validKinds.includes(body.productKind as ProductKind)
      ? (body.productKind as ProductKind)
      : inferProductKind({ id: '', name, categoryId, unit });
    const orderingConditions = cleanString(body.orderingConditions, 400);
    const aliases = Array.isArray(body.aliases)
      ? body.aliases.map((a) => cleanString(a, 60)).filter(Boolean).slice(0, 12)
      : typeof body.aliases === 'string'
        ? body.aliases.split(',').map((a) => cleanString(a, 60)).filter(Boolean).slice(0, 12)
        : [];
    const additionalImages = Array.isArray(body.additionalImages)
      ? body.additionalImages.map((u) => cleanString(u, 500)).filter(Boolean).slice(0, 6)
      : [];

    const timestamp = nowIso();
    const actor = req.adminSession!;
    const resolvedImage = imageUrl || '/assets/aistudio/1795672067788_1abe3687.jpg';
    const product: Product = {
      id: `prod-${crypto.randomUUID()}`,
      name,
      categoryId,
      productKind,
      priceMwk,
      unitCostMwk,
      unit,
      description,
      growingNotes,
      orderingConditions,
      aliases,
      imageUrl: resolvedImage,
      additionalImages,
      imageHistory: [{ url: resolvedImage, changedAt: timestamp, changedBy: actor.name }],
      availability,
      stockQuantity,
      lowStockThreshold: Math.max(1, Math.floor(cleanNumber(body.lowStockThreshold, 3))),
      lastStockVerifiedAt: timestamp,
      featured: Boolean(body.featured),
      seasonal: Boolean(body.seasonal),
      onDemand: Boolean(body.onDemand),
      foodBoxEligible: body.foodBoxEligible !== undefined ? Boolean(body.foodBoxEligible) : true,
      isNewArrival: Boolean(body.isNewArrival),
      published,
      availabilityHistory: [
        {
          status: availability,
          stockQuantity,
          changedAt: timestamp,
          changedBy: actor.name,
        },
      ],
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    db.products.unshift(product);
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'product_created',
      entityType: 'product',
      entityId: product.id,
      summary: `Added product "${product.name}" (MWK ${product.priceMwk.toLocaleString()})`,
      newValue: `${product.availability}, published=${product.published}`,
    });
    saveStore(db);
    res.status(201).json({ product });
  });

  app.put('/api/admin/products/:id', requireAuth(['owner', 'manager', 'catalogue_staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const name = cleanString(body.name, 140);
    const categoryId = cleanString(body.categoryId, 80);
    const priceMwk = Math.round(cleanNumber(body.priceMwk, -1));
    if (name.length < 2 || priceMwk <= 0 || !db.categories.some((c) => c.id === categoryId)) {
      res.status(400).json({ error: 'Valid name, category, and positive MWK price are required.' });
      return;
    }

    const validAvailability: AvailabilityStatus[] = [
      'available',
      'seasonal',
      'low_stock',
      'out_of_stock',
    ];
    const availability: AvailabilityStatus = validAvailability.includes(
      body.availability as AvailabilityStatus
    )
      ? (body.availability as AvailabilityStatus)
      : product.availability;

    const newStock =
      body.stockQuantity === null || body.stockQuantity === '' || body.stockQuantity === undefined
        ? null
        : Math.max(0, Math.floor(cleanNumber(body.stockQuantity, 0)));

    if (newStock === 0 && (availability === 'available' || availability === 'low_stock')) {
      res.status(400).json({
        error: 'Zero-stock items cannot be marked In Stock or Limited Stock. Update stock above 0 or set Currently Unavailable.',
      });
      return;
    }

    const prevSummary = `MWK ${product.priceMwk}, ${product.availability}, stock=${product.stockQuantity ?? 'untracked'}, published=${product.published}`;
    const actor = req.adminSession!;
    const timestamp = nowIso();

    if (product.availability !== availability || product.stockQuantity !== newStock) {
      product.availabilityHistory.push({
        status: availability,
        stockQuantity: newStock,
        changedAt: timestamp,
        changedBy: actor.name,
      });
      product.lastStockVerifiedAt = timestamp;
    }

    const validKinds: ProductKind[] = [
      'vegetable',
      'fruit',
      'herb',
      'poultry',
      'egg',
      'seedling',
      'preserve',
    ];
    if (validKinds.includes(body.productKind as ProductKind)) {
      product.productKind = body.productKind as ProductKind;
    } else if (!product.productKind) {
      product.productKind = inferProductKind({ id: product.id, name, categoryId, unit: product.unit });
    }
    product.name = name;
    product.categoryId = categoryId;
    product.priceMwk = priceMwk;
    product.unitCostMwk =
      body.unitCostMwk === null || body.unitCostMwk === '' || body.unitCostMwk === undefined
        ? null
        : Math.max(0, Math.round(cleanNumber(body.unitCostMwk, 0)));
    product.unit = cleanString(body.unit, 80) || product.unit;
    product.description = cleanString(body.description, 1000);
    product.growingNotes = cleanString(body.growingNotes, 500);
    if (body.orderingConditions !== undefined) {
      product.orderingConditions = cleanString(body.orderingConditions, 400);
    }
    if (body.aliases !== undefined) {
      product.aliases = Array.isArray(body.aliases)
        ? body.aliases.map((a) => cleanString(a, 60)).filter(Boolean).slice(0, 12)
        : typeof body.aliases === 'string'
          ? body.aliases.split(',').map((a) => cleanString(a, 60)).filter(Boolean).slice(0, 12)
          : product.aliases;
    }
    if (typeof body.imageUrl === 'string' && body.imageUrl.trim()) {
      const nextImg = cleanString(body.imageUrl, 500);
      if (nextImg !== product.imageUrl) {
        const hist = [...(product.imageHistory || [])];
        if (product.imageUrl && !hist.some((h) => h.url === product.imageUrl)) {
          hist.push({ url: product.imageUrl, changedAt: timestamp, changedBy: actor.name });
        }
        if (!hist.some((h) => h.url === nextImg)) {
          hist.push({ url: nextImg, changedAt: timestamp, changedBy: actor.name });
        }
        product.imageHistory = hist.slice(0, 12);
        product.imageUrl = nextImg;
      }
    }
    if (Array.isArray(body.additionalImages)) {
      product.additionalImages = body.additionalImages
        .map((u) => cleanString(u, 500))
        .filter(Boolean)
        .slice(0, 6);
    }
    if (body.lowStockThreshold !== undefined) {
      product.lowStockThreshold = Math.max(1, Math.floor(cleanNumber(body.lowStockThreshold, 3)));
    }
    if (body.sourcingSupplier !== undefined) {
      product.sourcingSupplier = cleanString(body.sourcingSupplier, 140) || undefined;
    }
    if (body.estimatedSourcingCostMwk !== undefined) {
      product.estimatedSourcingCostMwk =
        body.estimatedSourcingCostMwk === null || body.estimatedSourcingCostMwk === ''
          ? null
          : Math.max(0, Math.round(cleanNumber(body.estimatedSourcingCostMwk, 0)));
    }
    if (body.sourcingNotes !== undefined) {
      product.sourcingNotes = cleanString(body.sourcingNotes, 300) || undefined;
    }
    if (body.sourcingExpectedDate !== undefined) {
      product.sourcingExpectedDate = cleanString(body.sourcingExpectedDate, 30) || undefined;
    }
    product.availability = availability;
    product.stockQuantity = newStock;
    product.featured = Boolean(body.featured);
    product.seasonal = Boolean(body.seasonal);
    if (body.onDemand !== undefined) product.onDemand = Boolean(body.onDemand);
    if (body.foodBoxEligible !== undefined) product.foodBoxEligible = Boolean(body.foodBoxEligible);
    if (body.isNewArrival !== undefined) product.isNewArrival = Boolean(body.isNewArrival);
    product.published = body.published !== undefined ? Boolean(body.published) : product.published;
    product.updatedAt = timestamp;

    const newSummary = `MWK ${product.priceMwk}, ${product.availability}, stock=${product.stockQuantity ?? 'untracked'}, published=${product.published}`;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'product_updated',
      entityType: 'product',
      entityId: product.id,
      summary: `Updated "${product.name}"`,
      previousValue: prevSummary,
      newValue: newSummary,
    });

    saveStore(db);
    res.json({ product });
  });

  // Bulk Catalogue Update (owner/manager/catalogue_staff) — spreadsheet editing mode
  app.post('/api/admin/products/bulk', requireAuth(['owner', 'manager', 'catalogue_staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const updates = Array.isArray(body.updates) ? body.updates : [];
    if (updates.length === 0 || updates.length > 200) {
      res.status(400).json({ error: 'Provide between 1 and 200 product updates.' });
      return;
    }

    const validAvailability: AvailabilityStatus[] = [
      'available',
      'seasonal',
      'low_stock',
      'out_of_stock',
    ];
    const actor = req.adminSession!;
    const timestamp = nowIso();
    let updatedCount = 0;

    for (const raw of updates) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>;
      const id = cleanString(item.id, 80);
      const product = db.products.find((p) => p.id === id);
      if (!product) continue;

      const nextPrice = Math.round(cleanNumber(item.priceMwk, product.priceMwk));
      if (nextPrice <= 0) continue;

      const nextAvail = validAvailability.includes(item.availability as AvailabilityStatus)
        ? (item.availability as AvailabilityStatus)
        : product.availability;
      const nextStock =
        item.stockQuantity === null || item.stockQuantity === '' || item.stockQuantity === undefined
          ? null
          : Math.max(0, Math.floor(cleanNumber(item.stockQuantity, 0)));

      if (nextStock === 0 && (nextAvail === 'available' || nextAvail === 'low_stock')) {
        res.status(400).json({
          error: `Product "${product.name}" has 0 stock and cannot be marked In Stock or Limited Stock.`,
        });
        return;
      }

      if (product.availability !== nextAvail || product.stockQuantity !== nextStock) {
        product.availabilityHistory.push({
          status: nextAvail,
          stockQuantity: nextStock,
          changedAt: timestamp,
          changedBy: `${actor.name} (Bulk Studio)`,
        });
        product.lastStockVerifiedAt = timestamp;
      }

      product.priceMwk = nextPrice;
      if (typeof item.unit === 'string' && item.unit.trim()) {
        product.unit = cleanString(item.unit, 80);
      }
      product.availability = nextAvail;
      product.stockQuantity = nextStock;
      if (item.published !== undefined) product.published = Boolean(item.published);
      if (item.onDemand !== undefined) product.onDemand = Boolean(item.onDemand);
      if (item.foodBoxEligible !== undefined) product.foodBoxEligible = Boolean(item.foodBoxEligible);
      if (item.isNewArrival !== undefined) product.isNewArrival = Boolean(item.isNewArrival);
      if (item.featured !== undefined) product.featured = Boolean(item.featured);
      if (item.seasonal !== undefined) product.seasonal = Boolean(item.seasonal);
      product.updatedAt = timestamp;
      updatedCount += 1;
    }

    if (updatedCount === 0) {
      res.status(400).json({ error: 'No valid product updates found.' });
      return;
    }

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'catalogue_bulk_updated',
      entityType: 'product',
      entityId: 'bulk-catalogue',
      summary: `Bulk updated ${updatedCount} harvest product(s) in Catalogue Studio`,
    });
    saveStore(db);
    res.json({ updatedCount, products: db.products });
  });

  // Validated CSV Catalogue Import (preview + duplicate checks + atomic non-destructive commit)
  app.post(
    '/api/admin/products/import-csv',
    requireAuth(['owner', 'manager', 'catalogue_staff']),
    (req: AuthedRequest, res) => {
      const body = req.body as Record<string, unknown>;
      const csvText = typeof body.csvText === 'string' ? body.csvText.slice(0, 300_000) : '';
      const mode = body.mode === 'commit' ? 'commit' : 'preview';

      if (!csvText.trim()) {
        res.status(400).json({ error: 'Please paste or upload a CSV file with headers.' });
        return;
      }

      const parseCsvMatrix = (text: string): string[][] => {
        const cleanText = text.replace(/^\uFEFF/, '');
        const rows: string[][] = [];
        let row: string[] = [];
        let field = '';
        let inQuotes = false;
        for (let i = 0; i < cleanText.length; i++) {
          const ch = cleanText[i];
          if (inQuotes) {
            if (ch === '"') {
              if (cleanText[i + 1] === '"') {
                field += '"';
                i += 1;
              } else {
                inQuotes = false;
              }
            } else {
              field += ch;
            }
          } else if (ch === '"') {
            inQuotes = true;
          } else if (ch === ',') {
            row.push(field.trim());
            field = '';
          } else if (ch === '\r' || ch === '\n') {
            if (ch === '\r' && cleanText[i + 1] === '\n') i += 1;
            row.push(field.trim());
            if (row.some((c) => c !== '')) rows.push(row);
            row = [];
            field = '';
          } else {
            field += ch;
          }
        }
        row.push(field.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        return rows;
      };

      const matrix = parseCsvMatrix(csvText);
      if (matrix.length < 2 || matrix.length > 301) {
        res.status(400).json({ error: 'CSV must contain a header row and 1 to 300 data rows.' });
        return;
      }

      const db = getStore();
      const rawHeaders = matrix[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
      const findCol = (...candidates: string[]): number =>
        rawHeaders.findIndex((h) => candidates.includes(h));

      const colIdx = {
        id: findCol('id', 'productid'),
        name: findCol('name', 'product', 'productname', 'title'),
        categoryId: findCol('categoryid', 'category', 'cat'),
        priceMwk: findCol('pricemwk', 'price', 'mwk'),
        unit: findCol('unit', 'pack', 'unitformat'),
        availability: findCol('availability', 'status'),
        stockQuantity: findCol('stockquantity', 'stock', 'qty', 'quantity'),
        published: findCol('published', 'visible'),
        onDemand: findCol('ondemand', 'madetoorder'),
        description: findCol('description', 'notes'),
        imageUrl: findCol('imageurl', 'image', 'photo'),
      };

      if (colIdx.name === -1 || colIdx.priceMwk === -1) {
        res.status(400).json({
          error: 'CSV header must include at least "name" and "priceMwk" (or "price") columns.',
        });
        return;
      }

      const categoryByNameOrId = new Map<string, string>();
      for (const c of db.categories) {
        categoryByNameOrId.set(c.id.toLowerCase(), c.id);
        categoryByNameOrId.set(c.name.toLowerCase(), c.id);
        categoryByNameOrId.set(c.slug.toLowerCase(), c.id);
      }

      const existingById = new Map(db.products.map((p) => [p.id.toLowerCase(), p]));
      const existingByName = new Map(db.products.map((p) => [p.name.trim().toLowerCase(), p]));
      const seenKeys = new Set<string>();
      const validAvailability: AvailabilityStatus[] = [
        'available',
        'seasonal',
        'low_stock',
        'out_of_stock',
      ];

      interface CsvPreviewRow {
        line: number;
        action: 'create' | 'update' | 'error';
        matchedId?: string;
        name: string;
        categoryId: string;
        priceMwk: number;
        unit: string;
        availability: AvailabilityStatus;
        stockQuantity: number | null;
        published: boolean;
        onDemand: boolean;
        description: string;
        imageUrl?: string;
        errors: string[];
      }

      const parsedRows: CsvPreviewRow[] = [];

      for (let r = 1; r < matrix.length; r++) {
        const lineNum = r + 1;
        const cells = matrix[r];
        const cell = (idx: number) => (idx >= 0 && idx < cells.length ? cells[idx] : '');
        const errors: string[] = [];

        const rawId = cleanString(cell(colIdx.id), 80);
        const name = cleanString(cell(colIdx.name), 140);
        if (name.length < 2) errors.push('Missing or too-short product name.');

        const matchedProduct =
          (rawId && existingById.get(rawId.toLowerCase())) ||
          existingByName.get(name.toLowerCase());

        const dupKey = matchedProduct ? `id:${matchedProduct.id}` : `name:${name.toLowerCase()}`;
        if (name && seenKeys.has(dupKey)) {
          errors.push(`Duplicate row for "${name}" inside CSV.`);
        }
        seenKeys.add(dupKey);

        const rawPrice = cell(colIdx.priceMwk).replace(/[^\d.-]/g, '');
        const priceMwk = Math.round(Number(rawPrice));
        if (!Number.isFinite(priceMwk) || priceMwk <= 0) {
          errors.push('Invalid MWK price (must be > 0).');
        }

        const rawCat = cell(colIdx.categoryId).toLowerCase();
        const resolvedCategoryId =
          categoryByNameOrId.get(rawCat) ||
          matchedProduct?.categoryId ||
          (rawCat ? '' : db.categories[0]?.id || '');
        if (!resolvedCategoryId) {
          errors.push(`Unknown category "${cell(colIdx.categoryId)}".`);
        }

        const rawAvail = cell(colIdx.availability).toLowerCase().replace(/\s+/g, '_');
        const availMap: Record<string, AvailabilityStatus> = {
          available: 'available',
          in_stock: 'available',
          instock: 'available',
          low_stock: 'low_stock',
          limited: 'low_stock',
          seasonal: 'seasonal',
          out_of_stock: 'out_of_stock',
          unavailable: 'out_of_stock',
          request_only: 'out_of_stock',
        };
        const availability: AvailabilityStatus =
          availMap[rawAvail] ||
          (validAvailability.includes(rawAvail as AvailabilityStatus)
            ? (rawAvail as AvailabilityStatus)
            : matchedProduct?.availability || 'available');

        const rawStock = cell(colIdx.stockQuantity);
        let stockQuantity: number | null = matchedProduct ? matchedProduct.stockQuantity : null;
        if (colIdx.stockQuantity >= 0) {
          if (rawStock === '' || rawStock.toLowerCase() === 'untracked') {
            stockQuantity = null;
          } else {
            const num = Math.floor(Number(rawStock));
            if (!Number.isFinite(num) || num < 0) {
              errors.push('Stock quantity must be a whole number >= 0 or empty.');
            } else {
              stockQuantity = num;
            }
          }
        }

        if (stockQuantity === 0 && (availability === 'available' || availability === 'low_stock')) {
          errors.push('Zero-stock item cannot be marked available or low_stock.');
        }

        const rawPub = cell(colIdx.published).toLowerCase();
        const published =
          colIdx.published >= 0 && rawPub
            ? !['false', '0', 'no', 'hidden'].includes(rawPub)
            : matchedProduct?.published ?? true;

        const rawOnDemand = cell(colIdx.onDemand).toLowerCase();
        const onDemand =
          colIdx.onDemand >= 0 && rawOnDemand
            ? ['true', '1', 'yes'].includes(rawOnDemand)
            : Boolean(matchedProduct?.onDemand);

        const unit = cleanString(cell(colIdx.unit), 80) || matchedProduct?.unit || 'Per kg';
        const description =
          cleanString(cell(colIdx.description), 1000) || matchedProduct?.description || '';
        const rawImage = cleanString(cell(colIdx.imageUrl), 500);
        if (
          rawImage &&
          !rawImage.startsWith('/assets/') &&
          !rawImage.startsWith('/uploads/') &&
          !rawImage.startsWith('https://')
        ) {
          errors.push('Image URL must start with /assets/, /uploads/, or https://.');
        }

        parsedRows.push({
          line: lineNum,
          action: errors.length > 0 ? 'error' : matchedProduct ? 'update' : 'create',
          matchedId: matchedProduct?.id,
          name,
          categoryId: resolvedCategoryId,
          priceMwk: Number.isFinite(priceMwk) ? priceMwk : 0,
          unit,
          availability,
          stockQuantity,
          published,
          onDemand,
          description,
          imageUrl: rawImage || undefined,
          errors,
        });
      }

      const errorCount = parsedRows.filter((r) => r.action === 'error').length;
      const creates = parsedRows.filter((r) => r.action === 'create').length;
      const updates = parsedRows.filter((r) => r.action === 'update').length;

      if (mode === 'preview') {
        res.json({
          canCommit: errorCount === 0 && creates + updates > 0,
          summary: {
            total: parsedRows.length,
            creates,
            updates,
            errors: errorCount,
          },
          rows: parsedRows,
        });
        return;
      }

      if (errorCount > 0 || creates + updates === 0) {
        res.status(400).json({
          error: `Fix ${errorCount} validation error(s) in CSV before importing.`,
          summary: { total: parsedRows.length, creates, updates, errors: errorCount },
          rows: parsedRows,
        });
        return;
      }

      const actor = req.adminSession!;
      const timestamp = nowIso();
      for (const row of parsedRows) {
        if (row.action === 'update' && row.matchedId) {
          const prod = db.products.find((p) => p.id === row.matchedId);
          if (!prod) continue;
          if (prod.availability !== row.availability || prod.stockQuantity !== row.stockQuantity) {
            prod.availabilityHistory.push({
              status: row.availability,
              stockQuantity: row.stockQuantity,
              changedAt: timestamp,
              changedBy: `${actor.name} (CSV Import)`,
            });
            prod.lastStockVerifiedAt = timestamp;
          }
          prod.name = row.name;
          prod.categoryId = row.categoryId;
          prod.priceMwk = row.priceMwk;
          prod.unit = row.unit;
          prod.availability = row.availability;
          prod.stockQuantity = row.stockQuantity;
          prod.published = row.published;
          prod.onDemand = row.onDemand;
          if (row.description) prod.description = row.description;
          if (row.imageUrl && row.imageUrl !== prod.imageUrl) {
            const hist = [...(prod.imageHistory || [])];
            if (prod.imageUrl && !hist.some((h) => h.url === prod.imageUrl)) {
              hist.push({ url: prod.imageUrl, changedAt: timestamp, changedBy: `${actor.name} (CSV Import)` });
            }
            if (!hist.some((h) => h.url === row.imageUrl)) {
              hist.push({ url: row.imageUrl, changedAt: timestamp, changedBy: `${actor.name} (CSV Import)` });
            }
            prod.imageHistory = hist.slice(0, 12);
            prod.imageUrl = row.imageUrl;
          }
          prod.updatedAt = timestamp;
        } else if (row.action === 'create') {
          const fallbackImg = row.imageUrl || '/assets/aistudio/1795672067788_1abe3687.jpg';
          db.products.unshift({
            id: `prod-${crypto.randomUUID().slice(0, 8)}`,
            name: row.name,
            categoryId: row.categoryId,
            productKind: inferProductKind({ id: '', name: row.name, categoryId: row.categoryId, unit: row.unit }),
            priceMwk: row.priceMwk,
            unitCostMwk: null,
            unit: row.unit,
            description: row.description,
            growingNotes: '',
            imageUrl: fallbackImg,
            imageHistory: [{ url: fallbackImg, changedAt: timestamp, changedBy: `${actor.name} (CSV Import)` }],
            availability: row.availability,
            stockQuantity: row.stockQuantity,
            lowStockThreshold: 3,
            lastStockVerifiedAt: timestamp,
            featured: false,
            seasonal: row.availability === 'seasonal',
            onDemand: row.onDemand,
            foodBoxEligible: true,
            isNewArrival: true,
            published: row.published,
            availabilityHistory: [
              {
                status: row.availability,
                stockQuantity: row.stockQuantity,
                changedAt: timestamp,
                changedBy: `${actor.name} (CSV Import)`,
              },
            ],
            createdAt: timestamp,
            updatedAt: timestamp,
          });
        }
      }

      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'catalogue_csv_imported',
        entityType: 'product',
        entityId: 'csv-import',
        summary: `CSV imported ${updates} updated and ${creates} new product(s)`,
      });
      saveStore(db);
      res.json({
        ok: true,
        summary: { total: parsedRows.length, creates, updates, errors: 0 },
        products: db.products,
      });
    }
  );

  // Weekly Harvest Editions & Historical Archive (owner/manager/catalogue_staff)
  app.post('/api/admin/editions', requireAuth(['owner', 'manager', 'catalogue_staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const title = cleanString(body.title, 140);
    const editionCode = cleanString(body.editionCode, 40) || nowIso().slice(0, 10);
    const validFrom = cleanString(body.validFrom, 20) || nowIso().slice(0, 10);
    const validUntil = cleanString(body.validUntil, 20);
    const marketNote = cleanString(body.marketNote, 240);
    const orderCutoffNote = cleanString(body.orderCutoffNote, 200);
    const publishImmediately = Boolean(body.publishImmediately);
    const syncToLiveCatalogue = Boolean(body.syncToLiveCatalogue);
    const rawItems = Array.isArray(body.items) ? body.items : null;

    if (title.length < 3) {
      res.status(400).json({ error: 'Please provide a publication title for this harvest edition.' });
      return;
    }

    const validAvailability: AvailabilityStatus[] = [
      'available',
      'seasonal',
      'low_stock',
      'out_of_stock',
    ];
    const catMap = new Map(db.categories.map((c) => [c.id, c.name]));
    const items: HarvestEditionItem[] = [];

    if (rawItems && rawItems.length > 0) {
      for (const raw of rawItems) {
        if (!raw || typeof raw !== 'object') continue;
        const row = raw as Record<string, unknown>;
        const prod = db.products.find((p) => p.id === cleanString(row.productId, 80));
        if (!prod) continue;
        const priceMwk = Math.max(1, Math.round(cleanNumber(row.priceMwk, prod.priceMwk)));
        const availability = validAvailability.includes(row.availability as AvailabilityStatus)
          ? (row.availability as AvailabilityStatus)
          : prod.availability;
        items.push({
          productId: prod.id,
          productName: prod.name,
          categoryName: catMap.get(prod.categoryId) || prod.categoryId,
          productKind: prod.productKind || inferProductKind(prod),
          unit: cleanString(row.unit, 80) || prod.unit,
          priceMwk,
          availability,
          onDemand: row.onDemand !== undefined ? Boolean(row.onDemand) : Boolean(prod.onDemand),
          foodBoxEligible:
            row.foodBoxEligible !== undefined
              ? Boolean(row.foodBoxEligible)
              : prod.foodBoxEligible !== undefined
                ? Boolean(prod.foodBoxEligible)
                : true,
          isNewArrival: Boolean(row.isNewArrival),
        });
      }
    } else {
      items.push(...buildEditionSnapshotItems(db.products, db.categories));
    }

    if (items.length === 0) {
      res.status(400).json({ error: 'Select at least one product for this harvest edition.' });
      return;
    }

    const timestamp = nowIso();
    const actor = req.adminSession!;

    if (publishImmediately) {
      db.harvestEditions.forEach((ed) => {
        if (ed.status === 'active') {
          ed.status = 'archived';
          ed.updatedAt = timestamp;
        }
      });

      if (syncToLiveCatalogue) {
        const selectedIds = new Set(items.map((i) => i.productId));
        for (const prod of db.products) {
          const entry = items.find((i) => i.productId === prod.id);
          if (entry) {
            prod.priceMwk = entry.priceMwk;
            prod.availability = entry.availability;
            prod.onDemand = entry.onDemand;
            prod.foodBoxEligible = entry.foodBoxEligible;
            prod.isNewArrival = entry.isNewArrival;
            prod.published = true;
            prod.updatedAt = timestamp;
          } else if (selectedIds.size > 0) {
            prod.isNewArrival = false;
          }
        }
      }
    }

    const edition: HarvestEdition = {
      id: `ed-${crypto.randomUUID().slice(0, 8)}`,
      title,
      editionCode,
      status: publishImmediately ? 'active' : 'draft',
      publishedAt: publishImmediately ? timestamp : '',
      validFrom,
      validUntil,
      marketNote:
        marketNote || 'Wednesday Lilongwe Food Boxes · Airwing Farm Gate Collection',
      orderCutoffNote:
        orderCutoffNote ||
        `Order until ${db.deliveryConfig.cutoffDayLabel} ${String(db.deliveryConfig.cutoffHourLocal).padStart(2, '0')}:${String(db.deliveryConfig.cutoffMinuteLocal).padStart(2, '0')} CAT`,
      items,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: actor.name,
    };

    db.harvestEditions.unshift(edition);
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: publishImmediately ? 'edition_published' : 'edition_created',
      entityType: 'edition',
      entityId: edition.id,
      summary: `${publishImmediately ? 'Published' : 'Created draft'} harvest edition "${edition.title}" (${items.length} products)`,
    });

    saveStore(db);
    res.status(201).json({ edition, harvestEditions: db.harvestEditions });
  });

  app.patch('/api/admin/editions/:id', requireAuth(['owner', 'manager', 'catalogue_staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const edition = db.harvestEditions.find((e) => e.id === req.params.id);
    if (!edition) {
      res.status(404).json({ error: 'Harvest edition not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const actor = req.adminSession!;
    const timestamp = nowIso();

    // Never allow silently altering an archived edition's historical snapshot
    if (edition.status === 'archived' && body.status !== 'active') {
      res.status(400).json({ error: 'Archived historical editions are immutable for audit integrity.' });
      return;
    }

    const nextStatus =
      body.status === 'active' || body.status === 'draft' || body.status === 'archived'
        ? body.status
        : edition.status;

    if (nextStatus === 'active') {
      db.harvestEditions.forEach((ed) => {
        if (ed.id !== edition.id && ed.status === 'active') {
          ed.status = 'archived';
          ed.updatedAt = timestamp;
        }
      });
      if (!edition.publishedAt) {
        edition.publishedAt = timestamp;
      }
      if (Boolean(body.syncToLiveCatalogue)) {
        for (const entry of edition.items) {
          const prod = db.products.find((p) => p.id === entry.productId);
          if (prod) {
            prod.priceMwk = entry.priceMwk;
            prod.availability = entry.availability;
            prod.onDemand = entry.onDemand;
            prod.foodBoxEligible = entry.foodBoxEligible;
            prod.isNewArrival = entry.isNewArrival;
            prod.published = true;
            prod.updatedAt = timestamp;
          }
        }
      }
    }

    if (edition.status === 'draft') {
      if (typeof body.title === 'string' && body.title.trim()) {
        edition.title = cleanString(body.title, 140);
      }
      if (typeof body.validFrom === 'string') {
        edition.validFrom = cleanString(body.validFrom, 20);
      }
      if (typeof body.validUntil === 'string') {
        edition.validUntil = cleanString(body.validUntil, 20);
      }
      if (typeof body.marketNote === 'string') {
        edition.marketNote = cleanString(body.marketNote, 240);
      }
    }

    edition.status = nextStatus;
    edition.updatedAt = timestamp;

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: `edition_${nextStatus}`,
      entityType: 'edition',
      entityId: edition.id,
      summary: `Set harvest edition "${edition.title}" to ${nextStatus}`,
    });
    saveStore(db);
    res.json({ edition, harvestEditions: db.harvestEditions });
  });

  app.delete('/api/admin/products/:id', requireAuth(['owner', 'manager']), (req: AuthedRequest, res) => {
    const db = getStore();
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const removed = db.products[idx];
    db.products.splice(idx, 1);
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'product_deleted',
      entityType: 'product',
      entityId: removed.id,
      summary: `Deleted product "${removed.name}"`,
    });
    saveStore(db);
    res.json({ ok: true });
  });

  // Categories CRUD (owner/manager/catalogue_staff)
  app.post('/api/admin/categories', requireAuth(['owner', 'manager', 'catalogue_staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const name = cleanString(body.name, 80);
    const description = cleanString(body.description, 300);
    if (name.length < 2) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const cat = {
      id: `cat-${crypto.randomUUID().slice(0, 8)}`,
      name,
      slug,
      description,
      sortOrder: db.categories.length + 1,
      active: true,
    };
    db.categories.push(cat);
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'category_created',
      entityType: 'category',
      entityId: cat.id,
      summary: `Added category "${cat.name}"`,
    });
    saveStore(db);
    res.status(201).json({ category: cat });
  });

  app.put('/api/admin/categories/:id', requireAuth(['owner', 'manager', 'catalogue_staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const cat = db.categories.find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const name = cleanString(body.name, 80);
    if (name.length < 2) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const prevName = cat.name;
    cat.name = name;
    cat.description = cleanString(body.description, 300);
    cat.active = body.active !== undefined ? Boolean(body.active) : cat.active;
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'category_updated',
      entityType: 'category',
      entityId: cat.id,
      summary: `Updated category "${cat.name}"`,
      previousValue: prevName,
      newValue: `${cat.name} (active=${cat.active})`,
    });
    saveStore(db);
    res.json({ category: cat });
  });

  // Order Lifecycle, Payment & Assignment Updates (owner/manager/operations_staff/staff)
  app.patch('/api/admin/orders/:id', requireAuth(['owner', 'manager', 'operations_staff', 'staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const actor = req.adminSession!;
    const timestamp = nowIso();
    const prevStatus = order.status;
    const canModifyMoneyFields = actor.role === 'owner' || actor.role === 'manager';

    if (!canModifyMoneyFields) {
      const triesPaymentStatus =
        body.paymentStatus !== undefined && body.paymentStatus !== order.paymentStatus;
      const triesPaidAmount =
        body.paidAmountMwk !== undefined &&
        Math.max(0, Math.round(cleanNumber(body.paidAmountMwk, 0))) !== order.paidAmountMwk;
      const triesPaymentRef =
        typeof body.paymentReference === 'string' &&
        cleanString(body.paymentReference, 120) !== (order.paymentReference || '');
      const triesPaymentMethod =
        body.paymentMethod !== undefined && body.paymentMethod !== order.paymentMethod;
      if (
        body.verifyPayment === true ||
        body.discountMwk !== undefined ||
        body.refundedMwk !== undefined ||
        triesPaymentStatus ||
        triesPaidAmount ||
        triesPaymentRef ||
        triesPaymentMethod
      ) {
        res.status(403).json({
          error: 'Only owner or manager roles can reconcile or modify payment, discount, or refund fields.',
        });
        return;
      }
    }

    const validStatuses: OrderStatus[] = [
      'pending',
      'confirmed',
      'preparing',
      'dispatched',
      'delivered',
      'cancelled',
    ];
    if (body.status !== undefined) {
      if (!validStatuses.includes(body.status as OrderStatus)) {
        res.status(400).json({ error: 'Invalid order status.' });
        return;
      }
      const nextStatus = body.status as OrderStatus;
      if (nextStatus !== order.status) {
        order.status = nextStatus;
        order.statusHistory.push({
          status: nextStatus,
          changedAt: timestamp,
          changedBy: actor.name,
        });
        const syncMap: Record<OrderStatus, OrderHandoffStage> = {
          pending: 'awaiting_review',
          confirmed: 'confirmed',
          preparing: 'processing',
          dispatched: 'dispatched',
          delivered: 'completed',
          cancelled: 'cancelled',
        };
        order.handoffStage = syncMap[nextStatus];
        if (!order.reviewedAt && nextStatus !== 'pending') {
          order.reviewedAt = timestamp;
          order.reviewedBy = actor.name;
        }
        if (nextStatus === 'dispatched' && !order.dispatchedAt) {
          order.dispatchedAt = timestamp;
        }
        // Explicitly do NOT auto-mark delivered orders as paid; payment requires verification
        if (nextStatus === 'delivered' && !order.deliveredAt) {
          order.deliveredAt = timestamp;
        }
      }
    }

    const validHandoffStages: OrderHandoffStage[] = [
      'prepared',
      'whatsapp_opened',
      'customer_sent_reported',
      'awaiting_review',
      'confirmed',
      'processing',
      'ready',
      'dispatched',
      'completed',
      'cancelled',
    ];
    if (
      body.handoffStage !== undefined &&
      validHandoffStages.includes(body.handoffStage as OrderHandoffStage)
    ) {
      order.handoffStage = body.handoffStage as OrderHandoffStage;
      if (!order.reviewedAt) {
        order.reviewedAt = timestamp;
        order.reviewedBy = actor.name;
      }
    }

    const validPaymentStatuses: PaymentStatus[] = ['unpaid', 'partial', 'paid', 'refunded'];
    if (
      canModifyMoneyFields &&
      body.paymentStatus !== undefined &&
      validPaymentStatuses.includes(body.paymentStatus as PaymentStatus)
    ) {
      order.paymentStatus = body.paymentStatus as PaymentStatus;
    }

    const validPaymentMethods: PaymentMethod[] = [
      'cash_on_delivery',
      'airtel_money',
      'tnm_mpamba',
      'bank_transfer',
      'farm_cash',
    ];
    if (
      canModifyMoneyFields &&
      body.paymentMethod !== undefined &&
      validPaymentMethods.includes(body.paymentMethod as PaymentMethod)
    ) {
      order.paymentMethod = body.paymentMethod as PaymentMethod;
    }

    if (canModifyMoneyFields && body.paidAmountMwk !== undefined) {
      order.paidAmountMwk = Math.max(0, Math.round(cleanNumber(body.paidAmountMwk, 0)));
    }
    if (canModifyMoneyFields && typeof body.paymentReference === 'string') {
      order.paymentReference = cleanString(body.paymentReference, 120);
    }
    if (body.verifyPayment === true && canModifyMoneyFields) {
      order.paymentVerifiedBy = actor.name;
      order.paymentVerifiedAt = timestamp;
      if (order.paymentStatus === 'unpaid') {
        order.paymentStatus = 'paid';
      }
      if (order.paidAmountMwk <= 0) {
        order.paidAmountMwk = order.totalMwk;
      }
    }
    if (body.discountMwk !== undefined && canModifyMoneyFields) {
      order.discountMwk = Math.max(0, Math.round(cleanNumber(body.discountMwk, 0)));
      order.totalMwk = Math.max(0, order.subtotalMwk + order.deliveryFeeMwk - order.discountMwk);
    }
    if (body.refundedMwk !== undefined && canModifyMoneyFields) {
      order.refundedMwk = Math.max(0, Math.round(cleanNumber(body.refundedMwk, 0)));
    }
    if (typeof body.assignedDriver === 'string') {
      order.assignedDriver = cleanString(body.assignedDriver, 120);
    }
    if (typeof body.assignedDriverId === 'string') {
      order.assignedDriverId = cleanString(body.assignedDriverId, 80) || undefined;
    }
    if (typeof body.failedDeliveryReason === 'string') {
      order.failedDeliveryReason = cleanString(body.failedDeliveryReason, 240) || undefined;
    }
    if (typeof body.deliveryProofNote === 'string') {
      order.deliveryProofNote = cleanString(body.deliveryProofNote, 240) || undefined;
    }
    if (typeof body.adminNotes === 'string') {
      order.adminNotes = cleanString(body.adminNotes, 500);
    }
    if (typeof body.scheduledDeliveryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.scheduledDeliveryDate)) {
      order.scheduledDeliveryDate = body.scheduledDeliveryDate;
    }

    if (order.status === 'delivered' && order.paymentStatus === 'paid') {
      awardOrderLoyaltyPoints(db, order);
    }

    order.updatedAt = timestamp;

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'order_updated',
      entityType: 'order',
      entityId: order.id,
      summary: `Updated order ${order.reference}`,
      previousValue: `status=${prevStatus}`,
      newValue: `status=${order.status}, payment=${order.paymentStatus}${order.paymentVerifiedBy ? ' (verified)' : ''}`,
    });

    saveStore(db);
    res.json({ order });
  });

  // Delivery configuration (owner/manager/operations_staff)
  app.put('/api/admin/delivery', requireAuth(['owner', 'manager', 'operations_staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const rawAreas = Array.isArray(body.areas) ? body.areas : db.deliveryConfig.areas;

    const cleanAreas = rawAreas
      .filter((a): a is Record<string, unknown> => Boolean(a && typeof a === 'object'))
      .map((a, index) => ({
        id: cleanString(a.id, 60) || `area-${index + 1}-${Date.now()}`,
        name: cleanString(a.name, 100) || `Delivery Zone ${index + 1}`,
        // Free Delivery Mandate: zones cannot impose delivery charges or minimum spend
        feeMwk: 0,
        freeDeliveryThresholdMwk: null,
        minimumOrderMwk: 0,
        active: Boolean(a.active),
        notes: cleanString(a.notes, 160),
      }));

    db.deliveryConfig = {
      scheduleSummary: cleanString(body.scheduleSummary, 240) || db.deliveryConfig.scheduleSummary,
      deliveryDays: Array.isArray(body.deliveryDays)
        ? body.deliveryDays.map((d) => cleanString(d, 20)).filter(Boolean)
        : db.deliveryConfig.deliveryDays,
      cutoffDayLabel: cleanString(body.cutoffDayLabel, 20) || 'Tuesday',
      cutoffHourLocal: Math.min(23, Math.max(0, Math.floor(cleanNumber(body.cutoffHourLocal, 18)))),
      cutoffMinuteLocal: Math.min(59, Math.max(0, Math.floor(cleanNumber(body.cutoffMinuteLocal, 0)))),
      vehicleDispatched: Boolean(body.vehicleDispatched),
      allowNextCycleQueueing: Boolean(body.allowNextCycleQueueing),
      nextDeliveryDateText:
        cleanString(body.nextDeliveryDateText, 140) || db.deliveryConfig.nextDeliveryDateText,
      dispatchedNotice:
        cleanString(body.dispatchedNotice, 300) || db.deliveryConfig.dispatchedNotice,
      pickupAvailable: Boolean(body.pickupAvailable),
      pickupLocation: cleanString(body.pickupLocation, 200) || db.deliveryConfig.pickupLocation,
      pickupFeeMwk: 0,
      whatsappNumber:
        cleanString(body.whatsappNumber, 30) || db.deliveryConfig.whatsappNumber || '+265984892224',
      areas: cleanAreas,
      updatedAt: nowIso(),
    };

    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'delivery_updated',
      entityType: 'delivery',
      entityId: 'delivery-config',
      summary: `Updated Lilongwe delivery schedule & ${cleanAreas.length} zone(s)`,
    });

    saveStore(db);
    res.json({
      deliveryConfig: db.deliveryConfig,
      deliveryWindow: computeDeliveryWindowStatus(db.deliveryConfig),
    });
  });

  // Campaigns (owner/manager) — filters out unavailable/unpublished products
  app.post('/api/admin/campaigns', requireAuth(['owner', 'manager']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const name = cleanString(body.name, 140);
    const code = cleanString(body.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const headline = cleanString(body.headline, 220);
    const description = cleanString(body.description, 600);
    if (name.length < 2 || code.length < 2) {
      res.status(400).json({ error: 'Campaign name and code are required.' });
      return;
    }
    const availableIds = new Set(
      db.products
        .filter((p) => p.published && p.availability !== 'out_of_stock')
        .map((p) => p.id)
    );
    const featuredProductIds = Array.isArray(body.featuredProductIds)
      ? body.featuredProductIds.map((id) => cleanString(id, 80)).filter((id) => availableIds.has(id))
      : [];

    const timestamp = nowIso();
    const seasonTag =
      body.seasonTag === 'festive' || body.seasonTag === 'harvest' ? body.seasonTag : 'rainy';
    const campaign: Campaign = {
      id: `camp-${crypto.randomUUID().slice(0, 8)}`,
      name,
      code,
      seasonTag,
      active: Boolean(body.active),
      startDate: cleanString(body.startDate, 20) || timestamp.slice(0, 10),
      endDate: cleanString(body.endDate, 20),
      headline: headline || name,
      description,
      featuredProductIds,
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    if (campaign.active) {
      db.campaigns.forEach((c) => {
        c.active = false;
      });
    }
    db.campaigns.unshift(campaign);
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'campaign_created',
      entityType: 'campaign',
      entityId: campaign.id,
      summary: `Created campaign "${campaign.name}" (${campaign.code})`,
    });
    saveStore(db);
    res.status(201).json({ campaign });
  });

  app.put('/api/admin/campaigns/:id', requireAuth(['owner', 'manager']), (req: AuthedRequest, res) => {
    const db = getStore();
    const campaign = db.campaigns.find((c) => c.id === req.params.id);
    if (!campaign) {
      res.status(404).json({ error: 'Campaign not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const availableIds = new Set(
      db.products
        .filter((p) => p.published && p.availability !== 'out_of_stock')
        .map((p) => p.id)
    );
    const nextActive = Boolean(body.active);
    if (nextActive) {
      db.campaigns.forEach((c) => {
        if (c.id !== campaign.id) c.active = false;
      });
    }
    campaign.name = cleanString(body.name, 140) || campaign.name;
    campaign.code =
      cleanString(body.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '') || campaign.code;
    campaign.seasonTag =
      body.seasonTag === 'festive' || body.seasonTag === 'harvest' || body.seasonTag === 'rainy'
        ? body.seasonTag
        : campaign.seasonTag;
    campaign.active = nextActive;
    campaign.startDate = cleanString(body.startDate, 20);
    campaign.endDate = cleanString(body.endDate, 20);
    campaign.headline = cleanString(body.headline, 220) || campaign.name;
    campaign.description = cleanString(body.description, 600);
    if (Array.isArray(body.featuredProductIds)) {
      campaign.featuredProductIds = body.featuredProductIds
        .map((id) => cleanString(id, 80))
        .filter((id) => availableIds.has(id));
    }
    campaign.updatedAt = nowIso();

    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'campaign_updated',
      entityType: 'campaign',
      entityId: campaign.id,
      summary: `Updated campaign "${campaign.name}" (active=${campaign.active})`,
    });
    saveStore(db);
    res.json({ campaign });
  });

  // Financial Expense Ledger (owner/manager)
  app.post('/api/admin/expenses', requireAuth(['owner', 'manager']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const validCategories: ExpenseRecord['category'][] = [
      'procurement',
      'delivery_fuel',
      'nursery_inputs',
      'labour',
      'operations',
    ];
    const category = validCategories.includes(body.category as ExpenseRecord['category'])
      ? (body.category as ExpenseRecord['category'])
      : 'operations';
    const description = cleanString(body.description, 240);
    const amountMwk = Math.round(cleanNumber(body.amountMwk, 0));
    const date = cleanString(body.date, 20) || nowIso().slice(0, 10);

    if (description.length < 2 || amountMwk <= 0) {
      res.status(400).json({ error: 'Description and positive MWK amount are required.' });
      return;
    }

    const actor = req.adminSession!;
    const expense: ExpenseRecord = {
      id: `exp-${crypto.randomUUID().slice(0, 8)}`,
      date,
      category,
      description,
      amountMwk,
      createdBy: actor.name,
      createdAt: nowIso(),
    };
    db.expenses.unshift(expense);
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'expense_recorded',
      entityType: 'expense',
      entityId: expense.id,
      summary: `Recorded ${expense.category} expense: ${expense.description} (MWK ${expense.amountMwk.toLocaleString()})`,
    });
    saveStore(db);
    res.status(201).json({ expense });
  });

  app.delete('/api/admin/expenses/:id', requireAuth(['owner']), (req: AuthedRequest, res) => {
    const db = getStore();
    const idx = db.expenses.findIndex((e) => e.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Expense not found.' });
      return;
    }
    const removed = db.expenses[idx];
    db.expenses.splice(idx, 1);
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'expense_deleted',
      entityType: 'expense',
      entityId: removed.id,
      summary: `Deleted expense "${removed.description}"`,
    });
    saveStore(db);
    res.json({ ok: true });
  });

  // Enquiry management (owner/manager/operations_staff/staff)
  app.patch('/api/admin/enquiries/:id', requireAuth(['owner', 'manager', 'operations_staff', 'staff']), (req: AuthedRequest, res) => {
    const db = getStore();
    const enquiry = db.enquiries.find((e) => e.id === req.params.id);
    if (!enquiry) {
      res.status(404).json({ error: 'Enquiry not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const validStatuses: EnquiryStatus[] = [
      'new',
      'under_review',
      'awaiting_customer',
      'accepted',
      'declined',
      'fulfilled',
      'reviewed',
      'responded',
      'archived',
    ];
    if (validStatuses.includes(body.status as EnquiryStatus)) {
      enquiry.status = body.status as EnquiryStatus;
    }
    if (typeof body.adminNotes === 'string') {
      enquiry.adminNotes = cleanString(body.adminNotes, 500);
    }
    enquiry.updatedAt = nowIso();
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'enquiry_updated',
      entityType: 'enquiry',
      entityId: enquiry.id,
      summary: `Updated enquiry from ${enquiry.name} to ${enquiry.status}`,
    });
    saveStore(db);
    res.json({ enquiry });
  });

  // Internal Sourcing & Production Planning Records (strictly private — never leaked publicly)
  app.get(
    '/api/admin/sourcing',
    requireAuth(['owner', 'manager', 'operations_staff', 'catalogue_staff']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const canSeeCost = req.adminSession?.role === 'owner' || req.adminSession?.role === 'manager';
      const records = (db.sourcingRecords || []).map((r) =>
        canSeeCost ? r : { ...r, estimatedCostMwk: null }
      );
      res.json({ sourcingRecords: records });
    }
  );

  app.post(
    '/api/admin/sourcing',
    requireAuth(['owner', 'manager', 'operations_staff', 'catalogue_staff']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const body = req.body as Record<string, unknown>;
      const productName = cleanString(body.productName, 140);
      const supplierName = cleanString(body.supplierName, 140);
      if (productName.length < 2 || supplierName.length < 2) {
        res.status(400).json({ error: 'Product name and supplier/source name are required.' });
        return;
      }
      const actor = req.adminSession!;
      const canSetCost = actor.role === 'owner' || actor.role === 'manager';
      const validStatuses: SourcingRecord['status'][] = [
        'planned',
        'sourcing',
        'ordered',
        'arrived',
        'cancelled',
      ];
      const timestamp = nowIso();
      const rec: SourcingRecord = {
        id: `src-${crypto.randomUUID().slice(0, 8)}`,
        productId: cleanString(body.productId, 80) || undefined,
        productName,
        supplierName,
        estimatedCostMwk:
          canSetCost && body.estimatedCostMwk !== null && body.estimatedCostMwk !== '' && body.estimatedCostMwk !== undefined
            ? Math.max(0, Math.round(cleanNumber(body.estimatedCostMwk, 0)))
            : null,
        expectedAvailability: cleanString(body.expectedAvailability, 80) || 'Next harvest cycle',
        targetQuantity:
          body.targetQuantity === null || body.targetQuantity === '' || body.targetQuantity === undefined
            ? null
            : Math.max(1, Math.round(cleanNumber(body.targetQuantity, 1))),
        unit: cleanString(body.unit, 60) || 'Per kg',
        status: validStatuses.includes(body.status as SourcingRecord['status'])
          ? (body.status as SourcingRecord['status'])
          : 'planned',
        linkedRequestCount: Math.max(0, Math.floor(cleanNumber(body.linkedRequestCount, 0))),
        notes: cleanString(body.notes, 400),
        createdBy: actor.name,
        createdAt: timestamp,
        updatedAt: timestamp,
        updatedBy: actor.name,
      };
      (db.sourcingRecords ??= []).unshift(rec);
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'sourcing_created',
        entityType: 'sourcing',
        entityId: rec.id,
        summary: `Added sourcing plan for "${rec.productName}" via ${rec.supplierName}`,
      });
      saveStore(db);
      res.status(201).json({ sourcingRecord: canSetCost ? rec : { ...rec, estimatedCostMwk: null } });
    }
  );

  app.patch(
    '/api/admin/sourcing/:id',
    requireAuth(['owner', 'manager', 'operations_staff', 'catalogue_staff']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const rec = (db.sourcingRecords ??= []).find((r) => r.id === req.params.id);
      if (!rec) {
        res.status(404).json({ error: 'Sourcing record not found.' });
        return;
      }
      const actor = req.adminSession!;
      const canSetCost = actor.role === 'owner' || actor.role === 'manager';
      const body = req.body as Record<string, unknown>;
      const validStatuses: SourcingRecord['status'][] = [
        'planned',
        'sourcing',
        'ordered',
        'arrived',
        'cancelled',
      ];
      if (validStatuses.includes(body.status as SourcingRecord['status'])) {
        rec.status = body.status as SourcingRecord['status'];
      }
      if (typeof body.supplierName === 'string' && body.supplierName.trim()) {
        rec.supplierName = cleanString(body.supplierName, 140);
      }
      if (typeof body.expectedAvailability === 'string') {
        rec.expectedAvailability = cleanString(body.expectedAvailability, 80);
      }
      if (canSetCost && body.estimatedCostMwk !== undefined) {
        rec.estimatedCostMwk =
          body.estimatedCostMwk === null || body.estimatedCostMwk === ''
            ? null
            : Math.max(0, Math.round(cleanNumber(body.estimatedCostMwk, 0)));
      }
      if (typeof body.notes === 'string') {
        rec.notes = cleanString(body.notes, 400);
      }
      rec.updatedAt = nowIso();
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'sourcing_updated',
        entityType: 'sourcing',
        entityId: rec.id,
        summary: `Updated sourcing record for "${rec.productName}" to ${rec.status}`,
      });
      saveStore(db);
      res.json({ sourcingRecord: canSetCost ? rec : { ...rec, estimatedCostMwk: null } });
    }
  );

  // Storefront content settings (owner/manager)
  app.put('/api/admin/content', requireAuth(['owner', 'manager']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    db.siteContent = {
      heroTitle: cleanString(body.heroTitle, 160) || db.siteContent.heroTitle,
      heroSubtitle: cleanString(body.heroSubtitle, 400) || db.siteContent.heroSubtitle,
      heroPhilosophy: cleanString(body.heroPhilosophy, 240) || db.siteContent.heroPhilosophy,
      growerSectionIntro:
        cleanString(body.growerSectionIntro, 500) || db.siteContent.growerSectionIntro,
      updatedAt: nowIso(),
    };
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'content_updated',
      entityType: 'content',
      entityId: 'site-content',
      summary: 'Updated storefront homepage copy',
    });
    saveStore(db);
    res.json({ siteContent: db.siteContent });
  });

  // RBAC User Management (Owner only — supports all 6 team roles)
  app.post('/api/admin/users', requireAuth(['owner']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const name = cleanString(body.name, 100);
    const email = cleanString(body.email, 140).toLowerCase();
    const validTeamRoles: AdminRole[] = [
      'manager',
      'operations_staff',
      'catalogue_staff',
      'grower',
      'driver',
      'staff',
    ];
    const role: AdminRole = validTeamRoles.includes(body.role as AdminRole)
      ? (body.role as AdminRole)
      : 'staff';
    const password = typeof body.password === 'string' ? body.password : '';

    if (name.length < 2 || !email.includes('@')) {
      res.status(400).json({ error: 'Name and valid email are required.' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Initial password must be at least 8 characters.' });
      return;
    }
    if (db.adminUsers.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An administrator with this email already exists.' });
      return;
    }
    if (verifyOwnerMasterSecret(db, password)) {
      res.status(400).json({
        error: 'Team passwords must be unique and cannot match the Owner Master Access Code.',
      });
      return;
    }

    const { hash, salt } = hashPassword(password);
    const newUser: AdminUserRecord = {
      id: `usr-${crypto.randomUUID()}`,
      name,
      email,
      role,
      active: true,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: nowIso(),
      lastLoginAt: null,
    };

    db.adminUsers.push(newUser);
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'user_created',
      entityType: 'user',
      entityId: newUser.id,
      summary: `Created ${newUser.role} account for ${newUser.name} (${newUser.email})`,
    });
    saveStore(db);
    res.status(201).json({ user: sanitizeAdminUser(newUser) });
  });

  app.patch('/api/admin/users/:id', requireAuth(['owner']), (req: AuthedRequest, res) => {
    const db = getStore();
    const target = db.adminUsers.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Admin user not found.' });
      return;
    }
    if (target.id === req.adminSession?.userId) {
      res.status(400).json({
        error: 'You cannot deactivate or demote your own active owner account.',
      });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const prev = `role=${target.role}, active=${target.active}`;
    const validTeamRoles: AdminRole[] = [
      'manager',
      'operations_staff',
      'catalogue_staff',
      'grower',
      'driver',
      'staff',
    ];
    if (validTeamRoles.includes(body.role as AdminRole)) {
      target.role = body.role as AdminRole;
    }
    if (body.active !== undefined) {
      target.active = Boolean(body.active);
      if (!target.active && Array.isArray(db.adminSessions)) {
        const revAt = nowIso();
        db.adminSessions.forEach((s) => {
          if (s.userId === target.id && !s.revoked) {
            s.revoked = true;
            s.revokedAt = revAt;
            s.revokedBy = req.adminSession!.name;
          }
        });
      }
    }
    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'user_updated',
      entityType: 'user',
      entityId: target.id,
      summary: `Updated account permissions for ${target.name}`,
      previousValue: prev,
      newValue: `role=${target.role}, active=${target.active}`,
    });
    saveStore(db);
    res.json({ user: sanitizeAdminUser(target) });
  });

  app.post('/api/admin/users/:id/reset-password', requireAuth(['owner']), (req: AuthedRequest, res) => {
    const db = getStore();
    const target = db.adminUsers.find((u) => u.id === req.params.id);
    if (!target) {
      res.status(404).json({ error: 'Team member not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (newPassword.length < 8 || newPassword.length > 128) {
      res.status(400).json({ error: 'Team password must be between 8 and 128 characters.' });
      return;
    }
    if (verifyOwnerMasterSecret(db, newPassword)) {
      res.status(400).json({
        error: 'Team passwords cannot match the Owner Master Access Code.',
      });
      return;
    }

    const { hash, salt } = hashPassword(newPassword);
    target.passwordHash = hash;
    target.passwordSalt = salt;

    const timestamp = nowIso();
    if (Array.isArray(db.adminSessions)) {
      db.adminSessions.forEach((s) => {
        if (s.userId === target.id && !s.revoked) {
          s.revoked = true;
          s.revokedAt = timestamp;
          s.revokedBy = req.adminSession!.name;
        }
      });
    }

    const actor = req.adminSession!;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: actor.role,
      action: 'user_password_reset',
      entityType: 'security',
      entityId: target.id,
      summary: `Reset personal password and revoked active sessions for ${target.name} (${target.email})`,
    });
    saveStore(db);
    res.json({ user: sanitizeAdminUser(target) });
  });

  // ---------------------------------------------------------------------------
  // OWNER CONTROL CENTRE & SECURITY OVERSIGHT API (Strictly Owner-Only)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/owner/security', requireAuth(['owner']), (req: AuthedRequest, res) => {
    const db = getStore();
    ensureOwnerAndManagerAccounts(db);
    const sec = db.ownerSecurity!;
    const currentJti = req.adminSession?.jti;
    const nowMs = Date.now();

    const sessions = (db.adminSessions || [])
      .filter((s) => Date.parse(s.expiresAt) > nowMs - 86_400_000)
      .slice(0, 30)
      .map((s) => ({
        ...s,
        isCurrent: Boolean(currentJti && s.sessionId === currentJti),
      }));

    const securityAuditLogs = db.auditLogs
      .filter(
        (l) =>
          l.entityType === 'security' ||
          l.entityType === 'session' ||
          l.entityType === 'user' ||
          l.action.startsWith('owner_')
      )
      .slice(0, 50);

    const rolePermissionsMatrix = [
      {
        role: 'owner',
        label: 'Owner (Master Control)',
        workspaces: [
          'Dashboard',
          'Orders',
          'Farm Operations',
          'Customers',
          'Delivery',
          'Business Insights',
          'Owner Settings',
        ],
        capabilities: [
          'Change owner master access code & owner policies',
          'Create/suspend team accounts, reset passwords, assign roles',
          'Monitor & revoke active portal sessions',
          'Full orders, finance, catalogue, delivery & intelligence control',
        ],
        restricted: [],
      },
      {
        role: 'manager',
        label: 'Manager (e.g. Ueli Müller)',
        workspaces: [
          'Dashboard',
          'Orders',
          'Farm Operations',
          'Customers',
          'Delivery',
          'Business Insights',
        ],
        capabilities: [
          'Full orders, payment verification, enquiries & fulfilment',
          'Catalogue Studio, Harvest Editions, Farm Inbox & Inventory',
          'Customers CRM, WhatsApp outreach, Delivery zones & Insights',
        ],
        restricted: [
          'Cannot view, modify or reset Owner Master Access Code',
          'Cannot access Owner Control Centre, team creation or session revocation',
        ],
      },
      {
        role: 'operations_staff',
        label: 'Operations Staff',
        workspaces: ['Orders', 'Farm Operations (Inventory & Grower)', 'Delivery'],
        capabilities: ['Order workflow', 'Delivery zones & routes', 'Enquiries & stock alerts'],
        restricted: ['Payment reconciliation', 'Financials', 'Owner Settings'],
      },
      {
        role: 'catalogue_staff',
        label: 'Catalogue Staff',
        workspaces: ['Farm Operations (Catalogue, Inbox, Stock & Grower)'],
        capabilities: ['Edit products & harvest editions', 'Stage Farm Inbox documents'],
        restricted: ['Orders, customers, financials & Owner Settings'],
      },
      {
        role: 'grower',
        label: 'Grower Partner',
        workspaces: ['Farm Operations (Grower Supply)'],
        capabilities: ['Submit seasonal harvest lots', 'Track own submission status'],
        restricted: ['Storefront orders, financials & other growers’ lots'],
      },
      {
        role: 'driver',
        label: 'Delivery Driver',
        workspaces: ['Delivery (Route Stop Sheet)'],
        capabilities: ['View assigned Lilongwe stops', 'Update dispatch & delivery proof'],
        restricted: ['Margins, CRM & settings'],
      },
      {
        role: 'staff',
        label: 'Frontline Staff',
        workspaces: ['Orders & Enquiries'],
        capabilities: ['View & advance customer orders', 'Respond to enquiries'],
        restricted: ['Payment verification, catalogue edits, financials & settings'],
      },
    ];

    res.json({
      masterCodeUpdatedAt: sec.masterCodeUpdatedAt,
      masterCodeUpdatedBy: sec.masterCodeUpdatedBy,
      masterCodeVersion: sec.masterCodeVersion,
      ownerName: sec.ownerName,
      ownerEmail: sec.ownerEmail,
      ownerSettings: sec.ownerSettings,
      activeSessions: sessions,
      securityAuditLogs,
      rolePermissionsMatrix,
    });
  });

  app.post('/api/admin/owner/master-code', requireAuth(['owner']), (req: AuthedRequest, res) => {
    if (!enforceRateLimit(req, res, 'owner-master-code', 6, 60_000)) return;
    const db = getStore();
    ensureOwnerAndManagerAccounts(db);
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const currentCode = typeof body.currentCode === 'string' ? body.currentCode.trim() : '';
    const newCode = typeof body.newCode === 'string' ? body.newCode.trim() : '';
    const confirmCode = typeof body.confirmCode === 'string' ? body.confirmCode.trim() : '';

    if (!currentCode || !verifyOwnerMasterSecret(db, currentCode)) {
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: 'owner',
        action: 'owner_master_code_change_failed',
        entityType: 'security',
        entityId: 'owner-master-code',
        summary: 'Owner master code change rejected (incorrect current code)',
      });
      saveStore(db);
      res.status(403).json({ error: 'Current owner master access code is incorrect.' });
      return;
    }

    if (newCode.length < 6 || newCode.length > 64) {
      res.status(400).json({ error: 'New owner master code must be between 6 and 64 characters.' });
      return;
    }
    if (newCode !== confirmCode) {
      res.status(400).json({ error: 'New access code and confirmation do not match.' });
      return;
    }
    if (newCode === currentCode) {
      res.status(400).json({ error: 'Please choose a new master code different from the current one.' });
      return;
    }

    const { hash, salt } = hashPassword(newCode);
    const timestamp = nowIso();
    const sec = db.ownerSecurity!;
    sec.masterCodeHash = hash;
    sec.masterCodeSalt = salt;
    sec.masterCodeVersion = (sec.masterCodeVersion || 1) + 1;
    sec.masterCodeUpdatedAt = timestamp;
    sec.masterCodeUpdatedBy = actor.name;

    if (Array.isArray(db.adminSessions)) {
      db.adminSessions.forEach((s) => {
        if (s.role === 'owner' && s.sessionId !== actor.jti && !s.revoked) {
          s.revoked = true;
          s.revokedAt = timestamp;
          s.revokedBy = `${actor.name} (Master Code Rotation)`;
        }
      });
    }

    const freshSessionId = actor.jti || crypto.randomUUID();
    const ownerUser: PublicAdminUser = {
      id: 'master-owner',
      name: sec.ownerName,
      email: sec.ownerEmail,
      role: 'owner',
      active: true,
      createdAt: sec.masterCodeUpdatedAt,
      lastLoginAt: timestamp,
    };
    const token = signSessionToken(ownerUser, {
      jti: freshSessionId,
      mcv: sec.masterCodeVersion,
      ttlHours: sec.ownerSettings.sessionTimeoutHours,
    });

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'owner',
      action: 'owner_master_code_changed',
      entityType: 'security',
      entityId: 'owner-master-code',
      summary: `Owner master access code rotated (version ${sec.masterCodeVersion}); prior owner sessions revoked`,
    });
    saveStore(db);

    res.json({
      ok: true,
      masterCodeUpdatedAt: sec.masterCodeUpdatedAt,
      masterCodeVersion: sec.masterCodeVersion,
      token,
    });
  });

  app.patch('/api/admin/owner/settings', requireAuth(['owner']), (req: AuthedRequest, res) => {
    const db = getStore();
    ensureOwnerAndManagerAccounts(db);
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const sec = db.ownerSecurity!;

    if (typeof body.ownerName === 'string' && body.ownerName.trim().length >= 2) {
      sec.ownerName = cleanString(body.ownerName, 100);
    }
    if (typeof body.ownerEmail === 'string' && body.ownerEmail.includes('@')) {
      sec.ownerEmail = cleanString(body.ownerEmail, 140).toLowerCase();
    }
    const rawSettings = (body.ownerSettings || body) as Record<string, unknown>;
    if (rawSettings.sessionTimeoutHours !== undefined) {
      const h = Math.round(cleanNumber(rawSettings.sessionTimeoutHours, sec.ownerSettings.sessionTimeoutHours));
      sec.ownerSettings.sessionTimeoutHours = Math.min(72, Math.max(1, h));
    }
    if (rawSettings.requireConfirmOnInboxApply !== undefined) {
      sec.ownerSettings.requireConfirmOnInboxApply = Boolean(rawSettings.requireConfirmOnInboxApply);
    }
    if (rawSettings.allowDemoDatasetToggle !== undefined) {
      sec.ownerSettings.allowDemoDatasetToggle = Boolean(rawSettings.allowDemoDatasetToggle);
    }

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'owner',
      action: 'owner_settings_updated',
      entityType: 'security',
      entityId: 'owner-settings',
      summary: `Updated owner security configuration (session timeout ${sec.ownerSettings.sessionTimeoutHours}h, demo toggle=${sec.ownerSettings.allowDemoDatasetToggle})`,
    });
    saveStore(db);
    res.json({
      ownerName: sec.ownerName,
      ownerEmail: sec.ownerEmail,
      ownerSettings: sec.ownerSettings,
    });
  });

  app.post(
    '/api/admin/owner/sessions/:sessionId/revoke',
    requireAuth(['owner']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const actor = req.adminSession!;
      const session = (db.adminSessions || []).find((s) => s.sessionId === req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: 'Session record not found.' });
        return;
      }
      if (actor.jti && session.sessionId === actor.jti) {
        res.status(400).json({ error: 'Use Sign Out to end your own active browser session.' });
        return;
      }
      session.revoked = true;
      session.revokedAt = nowIso();
      session.revokedBy = actor.name;

      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: 'owner',
        action: 'session_revoked',
        entityType: 'session',
        entityId: session.sessionId,
        summary: `Owner revoked active session for ${session.userName} (${session.role})`,
      });
      saveStore(db);
      res.json({ ok: true, session });
    }
  );

  // ---------------------------------------------------------------------------
  // DRIVER ROUTE WORKSPACE API
  // ---------------------------------------------------------------------------
  app.get(
    '/api/admin/driver/deliveries',
    requireAuth(['owner', 'manager', 'operations_staff', 'driver']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      res.json({ deliveries: buildDriverStops(db, req.adminSession) });
    }
  );

  app.patch(
    '/api/admin/driver/deliveries/:orderId',
    requireAuth(['owner', 'manager', 'operations_staff', 'driver']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const order = db.orders.find((o) => o.id === req.params.orderId);
      if (!order) {
        res.status(404).json({ error: 'Delivery stop order not found.' });
        return;
      }
      const actor = req.adminSession!;
      if (actor.role === 'driver' && order.assignedDriverId && order.assignedDriverId !== actor.userId) {
        res.status(403).json({ error: 'This stop is assigned to another driver.' });
        return;
      }
      const body = req.body as Record<string, unknown>;
      const timestamp = nowIso();
      if (!order.assignedDriverId && actor.role === 'driver') {
        order.assignedDriverId = actor.userId;
        if (!order.assignedDriver) order.assignedDriver = actor.name;
      }
      if (body.status === 'dispatched' || body.status === 'delivered') {
        order.status = body.status;
        if (body.status === 'dispatched' && !order.dispatchedAt) order.dispatchedAt = timestamp;
        if (body.status === 'delivered' && !order.deliveredAt) order.deliveredAt = timestamp;
        order.statusHistory.push({
          status: body.status,
          changedAt: timestamp,
          changedBy: `Driver (${actor.name})`,
          note: cleanString(body.deliveryProofNote, 200) || undefined,
        });
      }
      if (typeof body.failedDeliveryReason === 'string') {
        order.failedDeliveryReason = cleanString(body.failedDeliveryReason, 240) || undefined;
      }
      if (typeof body.deliveryProofNote === 'string') {
        order.deliveryProofNote = cleanString(body.deliveryProofNote, 240) || undefined;
      }
      if (body.paidAmountMwk !== undefined) {
        const collected = Math.max(0, Math.round(cleanNumber(body.paidAmountMwk, 0)));
        order.paidAmountMwk = collected;
        if (collected > 0) {
          order.paymentStatus = collected >= order.totalMwk ? 'paid' : 'partial';
        }
      }
      if (typeof body.paymentReference === 'string') {
        order.paymentReference = cleanString(body.paymentReference, 120);
      }
      order.updatedAt = timestamp;
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'driver_stop_updated',
        entityType: 'delivery',
        entityId: order.id,
        summary: `Driver update on ${order.reference}: status=${order.status}`,
      });
      saveStore(db);
      res.json({ deliveries: buildDriverStops(db, actor) });
    }
  );

  // ---------------------------------------------------------------------------
  // GROWER SUPPLY & WAITLIST WORKSPACE API
  // ---------------------------------------------------------------------------
  app.get(
    '/api/admin/grower/submissions',
    requireAuth(['owner', 'manager', 'operations_staff', 'catalogue_staff', 'grower']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const actor = req.adminSession!;
      const list = (db.growerSubmissions || []).filter((s) =>
        actor.role === 'grower' ? s.growerUserId === actor.userId : true
      );
      res.json({ submissions: list });
    }
  );

  app.post(
    '/api/admin/grower/submissions',
    requireAuth(['owner', 'manager', 'operations_staff', 'grower']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const actor = req.adminSession!;
      const body = req.body as Record<string, unknown>;
      const produceName = cleanString(body.produceName, 140);
      const categoryId = cleanString(body.categoryId, 80) || db.categories[0]?.id || 'cat-veg';
      const unit = cleanString(body.unit, 60) || '1 kg';
      const estimatedQuantity = Math.max(1, Math.round(cleanNumber(body.estimatedQuantity, 0)));
      const targetPriceMwk = Math.max(0, Math.round(cleanNumber(body.targetPriceMwk, 0)));
      const harvestWindow = cleanString(body.harvestWindow, 120) || 'This Wednesday';
      const growerPhone = cleanString(body.growerPhone, 40);
      const notes = cleanString(body.notes, 500);

      if (produceName.length < 2) {
        res.status(400).json({ error: 'Produce name is required.' });
        return;
      }
      const timestamp = nowIso();
      const submission: GrowerSubmissionRecord = {
        id: `grw-${crypto.randomUUID().slice(0, 8)}`,
        growerUserId: actor.userId,
        growerName: actor.name,
        growerPhone,
        produceName,
        categoryId,
        unit,
        estimatedQuantity,
        targetPriceMwk,
        harvestWindow,
        notes,
        status: 'submitted',
        createdAt: timestamp,
        updatedAt: timestamp,
      };
      (db.growerSubmissions ??= []).unshift(submission);
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'grower_submission_created',
        entityType: 'grower_submission',
        entityId: submission.id,
        summary: `Submitted grower harvest lot "${submission.produceName}" (${submission.estimatedQuantity} × ${submission.unit})`,
      });
      saveStore(db);
      res.status(201).json({ submission });
    }
  );

  app.patch(
    '/api/admin/grower/submissions/:id',
    requireAuth(['owner', 'manager', 'operations_staff', 'catalogue_staff']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const list = (db.growerSubmissions ??= []);
      const sub = list.find((s) => s.id === req.params.id);
      if (!sub) {
        res.status(404).json({ error: 'Grower submission not found.' });
        return;
      }
      const actor = req.adminSession!;
      const body = req.body as Record<string, unknown>;
      const validStatuses: GrowerSubmissionRecord['status'][] = [
        'submitted',
        'under_review',
        'approved',
        'declined',
        'converted_to_stock',
      ];
      if (validStatuses.includes(body.status as GrowerSubmissionRecord['status'])) {
        sub.status = body.status as GrowerSubmissionRecord['status'];
      }
      if (typeof body.reviewerNote === 'string') {
        sub.reviewerNote = cleanString(body.reviewerNote, 300);
      }
      const timestamp = nowIso();
      sub.reviewedBy = actor.name;
      sub.reviewedAt = timestamp;
      sub.updatedAt = timestamp;
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'grower_submission_reviewed',
        entityType: 'grower_submission',
        entityId: sub.id,
        summary: `Updated grower submission "${sub.produceName}" to ${sub.status}`,
      });
      saveStore(db);
      res.json({ submission: sub });
    }
  );

  // ---------------------------------------------------------------------------
  // FARM INTELLIGENCE INBOX API (Stage -> Diff Preview -> Guardrails -> Apply -> Rollback)
  // ---------------------------------------------------------------------------
  app.get(
    '/api/admin/inbox',
    requireAuth(['owner', 'manager', 'catalogue_staff']),
    (_req, res) => {
      const db = getStore();
      res.json({
        imports: (db.documentImports || []).map((d) => ({
          ...d,
          rollbackSnapshot: undefined,
        })),
      });
    }
  );

  app.post(
    '/api/admin/inbox/ingest',
    requireAuth(['owner', 'manager', 'catalogue_staff']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const actor = req.adminSession!;
      const body = req.body as Record<string, unknown>;
      const fileName = cleanString(body.fileName, 160) || 'pasted-document.txt';
      const mimeType = cleanString(body.mimeType, 80) || 'text/plain';
      const textContent = typeof body.textContent === 'string' ? body.textContent.slice(0, 120_000) : '';
      const isBinary = Boolean(body.isBinary);
      const validDocTypes: DocumentImportType[] = [
        'weekly_price_list',
        'harvest_report',
        'supplier_invoice',
        'receipt',
        'delivery_report',
        'unknown',
      ];
      const explicitType = validDocTypes.includes(body.documentType as DocumentImportType)
        ? (body.documentType as DocumentImportType)
        : undefined;

      if (!textContent.trim() && !isBinary) {
        res.status(400).json({ error: 'Paste document rows or upload a file to stage.' });
        return;
      }

      const record = createDocumentImportRecord(db, {
        fileName,
        mimeType,
        textContent,
        isBinary,
        explicitType,
        uploadedBy: actor.name,
      });

      (db.documentImports ??= []).unshift(record);
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'inbox_staged',
        entityType: 'inbox',
        entityId: record.id,
        summary: `Staged ${record.documentType} "${record.fileName}" (${record.proposedActions.length} proposed action(s))`,
      });
      saveStore(db);
      res.status(201).json({ importRecord: { ...record, rollbackSnapshot: undefined } });
    }
  );

  app.post(
    '/api/admin/inbox/:id/apply',
    requireAuth(['owner', 'manager']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const list = (db.documentImports ??= []);
      const record = list.find((d) => d.id === req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Import record not found.' });
        return;
      }
      if (record.status === 'applied' || record.status === 'rolled_back') {
        res.status(409).json({ error: `Import has already been ${record.status}.` });
        return;
      }
      const body = req.body as Record<string, unknown>;
      const approvedActionIds = Array.isArray(body.approvedActionIds)
        ? body.approvedActionIds.map((id) => cleanString(id, 120)).filter(Boolean)
        : undefined;

      const actor = req.adminSession!;
      const result = applyDocumentImport(db, record, approvedActionIds, actor.name);
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'inbox_applied',
        entityType: 'inbox',
        entityId: record.id,
        summary: `Applied ${result.appliedCount} action(s) from "${record.fileName}"`,
      });
      saveStore(db);
      res.json({
        appliedCount: result.appliedCount,
        importRecord: { ...result.record, rollbackSnapshot: undefined },
      });
    }
  );

  app.post(
    '/api/admin/inbox/:id/rollback',
    requireAuth(['owner', 'manager']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const list = (db.documentImports ??= []);
      const record = list.find((d) => d.id === req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Import record not found.' });
        return;
      }
      const resRollback = rollbackDocumentImport(db, record);
      if (!resRollback.restored) {
        res.status(400).json({ error: 'No rollback snapshot is available for this import.' });
        return;
      }
      const actor = req.adminSession!;
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'inbox_rolled_back',
        entityType: 'inbox',
        entityId: record.id,
        summary: `Rolled back import "${record.fileName}"`,
      });
      saveStore(db);
      res.json({ importRecord: { ...record, rollbackSnapshot: undefined } });
    }
  );

  // ---------------------------------------------------------------------------
  // CONSENT-GATED WHATSAPP OUTREACH & PULSE DECISION ENDPOINTS
  // ---------------------------------------------------------------------------
  app.post(
    '/api/admin/outreach/draft',
    requireAuth(['owner', 'manager']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const actor = req.adminSession!;
      const body = req.body as Record<string, unknown>;
      const templateKey = cleanString(body.templateKey, 60) || 'weekly_harvest';
      const customMessage = cleanString(body.message, 600);
      const targetPhones = Array.isArray(body.phones)
        ? body.phones.map((p) => cleanString(p, 40)).filter(Boolean)
        : [];

      const consents = db.customerConsents || [];
      const consentByKey = new Map(consents.map((c) => [c.phoneKey, c]));
      const optedInRecords = consents.filter((c) => c.marketingOptIn && !c.optedOutAt);

      const candidatePhones =
        targetPhones.length > 0
          ? targetPhones
          : optedInRecords.map((c) => c.rawPhone);

      const drafts: OutreachDispatchRecord[] = [];
      let suppressedCount = 0;
      const timestamp = nowIso();
      const logs = (db.outreachLogs ??= []);

      for (const rawPhone of candidatePhones) {
        const key = normalizePhone(rawPhone);
        const consent = consentByKey.get(key);
        if (!consent || !consent.marketingOptIn || consent.optedOutAt) {
          suppressedCount += 1;
          continue;
        }
        const masked =
          rawPhone.length > 6 ? `${rawPhone.slice(0, 5)}•••${rawPhone.slice(-3)}` : '***';
        const msg =
          customMessage ||
          `Hello ${consent.customerName}, fresh harvest produce from Triple F Permaculture (Airwing, Lilongwe) is open for Wednesday free delivery.`;
        const draft: OutreachDispatchRecord = {
          id: `out-${crypto.randomUUID().slice(0, 8)}`,
          channel: 'whatsapp',
          recipientKey: key,
          recipientName: consent.customerName,
          recipientPhone: consent.rawPhone,
          maskedPhone: masked,
          message: msg,
          templateKey,
          status: 'draft',
          createdBy: actor.name,
          createdAt: timestamp,
        };
        logs.unshift(draft);
        drafts.push(draft);
      }

      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: 'outreach_drafted',
        entityType: 'crm',
        entityId: templateKey,
        summary: `Drafted ${drafts.length} consented WhatsApp message(s) (suppressed ${suppressedCount} unconsented/opted-out contact(s))`,
      });
      saveStore(db);
      res.status(201).json({
        drafts,
        suppressedCount,
        totalRequested: candidatePhones.length,
      });
    }
  );

  app.patch(
    '/api/admin/outreach/:id/mark-sent',
    requireAuth(['owner', 'manager']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const logs = (db.outreachLogs ??= []);
      const record = logs.find((r) => r.id === req.params.id);
      if (!record) {
        res.status(404).json({ error: 'Outreach draft not found.' });
        return;
      }
      const consent = (db.customerConsents || []).find((c) => c.phoneKey === record.recipientKey);
      if (!consent || !consent.marketingOptIn || consent.optedOutAt) {
        record.status = 'suppressed';
        saveStore(db);
        res.status(409).json({
          error: 'Customer opted out before dispatch. Draft has been suppressed.',
        });
        return;
      }
      record.status = 'marked_sent';
      record.sentAt = nowIso();
      saveStore(db);
      res.json({ record });
    }
  );

  app.post(
    '/api/admin/pulse/:actionId/decision',
    requireAuth(['owner', 'manager', 'operations_staff', 'catalogue_staff']),
    (req: AuthedRequest, res) => {
      const db = getStore();
      const actor = req.adminSession!;
      const actionId = cleanString(req.params.actionId, 100);
      const body = req.body as Record<string, unknown>;
      const status =
        body.status === 'approved' || body.status === 'rejected' || body.status === 'executed'
          ? body.status
          : null;
      if (!actionId || !status) {
        res.status(400).json({ error: 'Valid actionId and status (approved, rejected, executed) are required.' });
        return;
      }
      const timestamp = nowIso();
      const states = (db.pulseActionStates ??= {});
      states[actionId] = {
        actionId,
        status,
        decidedBy: actor.name,
        decidedAt: timestamp,
        note: cleanString(body.note, 240) || undefined,
      };
      appendAuditLog(db, {
        actorId: actor.userId,
        actorName: actor.name,
        actorRole: actor.role,
        action: `pulse_${status}`,
        entityType: 'pulse',
        entityId: actionId,
        summary: `Marked Pulse action "${actionId}" as ${status}`,
      });
      saveStore(db);
      res.json({ actionState: states[actionId] });
    }
  );

  // ---------------------------------------------------------------------------
  // THE ROOM — OPERATOR TECHNICAL HEADQUARTERS API (Strictly 'operator' role)
  // ---------------------------------------------------------------------------
  app.get('/api/operator/auth/status', (_req, res) => {
    const db = getStore();
    ensureOwnerAndManagerAccounts(db);
    const envConfigured = getOperatorEnvCode().length >= 6;
    const initialized = Boolean(db.operatorSecurity?.passcodeHash) || envConfigured;
    res.json({
      initialized,
      envConfigured,
      passcodeVersion: db.operatorSecurity?.passcodeVersion ?? (envConfigured ? 1 : 0),
      operatorEmail: db.operatorSecurity?.passcodeHash ? db.operatorSecurity?.operatorEmail : undefined,
    });
  });

  app.post('/api/operator/auth/setup', (req, res) => {
    if (!enforceRateLimit(req, res, 'operator-setup', 6, 60_000)) return;
    const db = getStore();
    ensureOwnerAndManagerAccounts(db);
    if (db.operatorSecurity?.passcodeHash) {
      res.status(409).json({
        error: 'Operator headquarters access is already initialized. Please sign in or ask the current operator to rotate.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const ownerMasterCode = typeof body.ownerMasterCode === 'string' ? body.ownerMasterCode.trim() : '';
    const operatorName = cleanString(body.operatorName, 100) || 'Platform Operator';
    const operatorEmail = cleanString(body.operatorEmail, 140).toLowerCase() || 'operator@triplefpermaculture.mw';
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';

    if (!verifyOwnerMasterSecret(db, ownerMasterCode)) {
      appendAuditLog(db, {
        actorId: 'anonymous',
        actorName: 'Operator Setup Gate',
        actorRole: 'operator',
        action: 'operator_setup_rejected',
        entityType: 'security',
        entityId: 'the-room',
        summary: `Rejected operator initialization attempt (invalid Owner Master Code) from ${maskIpAddress(getClientIp(req))}`,
      });
      saveStore(db);
      res.status(403).json({
        error: 'Initial operator setup requires the Owner Master Access Code for authorization.',
      });
      return;
    }

    if (passcode.length < 8 || passcode.length > 64) {
      res.status(400).json({ error: 'Operator passcode must be between 8 and 64 characters.' });
      return;
    }
    if (verifyOwnerMasterSecret(db, passcode)) {
      res.status(400).json({ error: 'Operator passcode must be distinct from the Owner Master Access Code.' });
      return;
    }

    const { hash, salt } = hashPassword(passcode);
    const timestamp = nowIso();
    db.operatorSecurity = {
      operatorId: 'platform-operator',
      operatorName,
      operatorEmail,
      passcodeHash: hash,
      passcodeSalt: salt,
      passcodeVersion: 1,
      passcodeUpdatedAt: timestamp,
      recoveryNote: 'Initialized by authorized Owner verification inside THE ROOM.',
    };

    const sessionId = crypto.randomUUID();
    const ttlHours = 12;
    const operatorUser: PublicAdminUser = {
      id: 'platform-operator',
      name: operatorName,
      email: operatorEmail,
      role: 'operator',
      active: true,
      createdAt: timestamp,
      lastLoginAt: timestamp,
    };
    const token = signSessionToken(operatorUser, { jti: sessionId, mcv: 1, ttlHours });
    recordAdminSession(db, req, operatorUser, sessionId, ttlHours);
    appendAuditLog(db, {
      actorId: 'platform-operator',
      actorName: operatorName,
      actorRole: 'operator',
      action: 'operator_initialized',
      entityType: 'operator',
      entityId: 'the-room',
      summary: `Initialized THE ROOM operator headquarters (${operatorEmail})`,
    });
    saveStore(db);
    setSessionCookie(req, res, token, ttlHours);
    res.status(201).json({ token, user: operatorUser });
  });

  app.post('/api/operator/auth/login', (req, res) => {
    if (!enforceRateLimit(req, res, 'operator-login', 10, 60_000)) return;
    const db = getStore();
    ensureOwnerAndManagerAccounts(db);
    const envConfigured = getOperatorEnvCode().length >= 6;
    if (!db.operatorSecurity?.passcodeHash && !envConfigured) {
      res.status(412).json({
        error: 'Operator access has not been initialized yet. Complete first-time Owner-verified setup.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const email = cleanString(body.email, 140).toLowerCase();
    const passcode = typeof body.passcode === 'string' ? body.passcode : typeof body.password === 'string' ? body.password : '';
    const expectedEmail = (db.operatorSecurity?.operatorEmail || 'operator@triplefpermaculture.mw').toLowerCase();

    if (db.operatorSecurity?.passcodeHash && email && email !== expectedEmail) {
      appendAuditLog(db, {
        actorId: 'anonymous',
        actorName: email,
        actorRole: 'operator',
        action: 'login_failed',
        entityType: 'security',
        entityId: 'the-room',
        summary: `Rejected operator login email mismatch (${maskIpAddress(getClientIp(req))})`,
      });
      saveStore(db);
      res.status(401).json({ error: 'Invalid operator credentials.' });
      return;
    }

    if (!verifyOperatorSecret(db, passcode)) {
      appendAuditLog(db, {
        actorId: 'anonymous',
        actorName: email || 'THE ROOM Gate',
        actorRole: 'operator',
        action: 'login_failed',
        entityType: 'security',
        entityId: 'the-room',
        summary: `Rejected operator login passcode (${maskIpAddress(getClientIp(req))})`,
      });
      saveStore(db);
      res.status(401).json({ error: 'Invalid operator credentials.' });
      return;
    }

    const timestamp = nowIso();
    const sessionId = crypto.randomUUID();
    const ttlHours = 12;
    const opName = db.operatorSecurity?.operatorName || 'Platform Operator';
    const opUpdated = db.operatorSecurity?.passcodeUpdatedAt || timestamp;
    const opVersion = db.operatorSecurity?.passcodeVersion ?? 1;
    const operatorUser: PublicAdminUser = {
      id: 'platform-operator',
      name: opName,
      email: expectedEmail,
      role: 'operator',
      active: true,
      createdAt: opUpdated,
      lastLoginAt: timestamp,
    };
    const token = signSessionToken(operatorUser, {
      jti: sessionId,
      mcv: opVersion,
      ttlHours,
    });
    recordAdminSession(db, req, operatorUser, sessionId, ttlHours);
    appendAuditLog(db, {
      actorId: operatorUser.id,
      actorName: operatorUser.name,
      actorRole: 'operator',
      action: 'operator_login',
      entityType: 'operator',
      entityId: sessionId,
      summary: `Operator entered THE ROOM (${maskIpAddress(getClientIp(req))})`,
    });
    saveStore(db);
    setSessionCookie(req, res, token, ttlHours);
    res.json({ token, user: operatorUser });
  });

  app.post('/api/operator/auth/rotate', requireAuth(['operator']), (req: AuthedRequest, res) => {
    if (!enforceRateLimit(req, res, 'operator-rotate', 6, 60_000)) return;
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode.trim() : '';
    const newPasscode = typeof body.newPasscode === 'string' ? body.newPasscode.trim() : '';
    if (!verifyOperatorSecret(db, currentPasscode)) {
      res.status(403).json({ error: 'Current operator passcode is incorrect.' });
      return;
    }
    if (newPasscode.length < 8 || newPasscode.length > 64 || newPasscode === currentPasscode) {
      res.status(400).json({ error: 'Provide a different passcode between 8 and 64 characters.' });
      return;
    }
    const { hash, salt } = hashPassword(newPasscode);
    const timestamp = nowIso();
    let sec = db.operatorSecurity;
    if (!sec) {
      sec = {
        operatorId: 'platform-operator',
        operatorName: 'Platform Operator',
        operatorEmail: 'operator@triplefpermaculture.mw',
        passcodeHash: hash,
        passcodeSalt: salt,
        passcodeVersion: 2,
        passcodeUpdatedAt: timestamp,
        recoveryNote: 'Rotated inside THE ROOM.',
      };
      db.operatorSecurity = sec;
    } else {
      sec.passcodeHash = hash;
      sec.passcodeSalt = salt;
      sec.passcodeVersion += 1;
      sec.passcodeUpdatedAt = timestamp;
    }

    const actor = req.adminSession!;
    (db.adminSessions || []).forEach((s) => {
      if (s.role === 'operator' && s.sessionId !== actor.jti && !s.revoked) {
        s.revoked = true;
        s.revokedAt = timestamp;
        s.revokedBy = `${actor.name} (Passcode Rotation)`;
      }
    });

    const operatorUser: PublicAdminUser = {
      id: 'platform-operator',
      name: sec.operatorName,
      email: sec.operatorEmail,
      role: 'operator',
      active: true,
      createdAt: sec.passcodeUpdatedAt,
      lastLoginAt: timestamp,
    };
    const token = signSessionToken(operatorUser, {
      jti: actor.jti,
      mcv: sec.passcodeVersion,
      ttlHours: 12,
    });
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'operator_passcode_rotated',
      entityType: 'security',
      entityId: 'the-room',
      summary: `Operator passcode rotated (v${sec.passcodeVersion})`,
    });
    saveStore(db);
    setSessionCookie(req, res, token, 12);
    res.json({ ok: true, passcodeVersion: sec.passcodeVersion, token });
  });

  app.get('/api/operator/overview', requireAuth(['operator']), async (req: AuthedRequest, res) => {
    const db = getStore();
    const { storage, alertsRaised } = evaluatePlatformHealthAndAlerts(db);
    if (alertsRaised.length > 0) saveStore(db);

    const analytics = buildManagementAnalytics(db, '30d');
    const omegaLab = await buildOmegaLabReport(db, analytics);
    const currentJti = req.adminSession?.jti;

    const softLimitMb = Math.max(1, db.backupPolicy?.storageSoftLimitMb ?? 50);
    const totalMb = Number((storage.totalBytes / (1024 * 1024)).toFixed(2));
    const percentOfLimit = Number(((totalMb / softLimitMb) * 100).toFixed(1));
    const backupsBytes = storage.rollingBackupBytes + storage.backupsDirBytes;
    const previousVisitAt = db.operatorSecurity?.lastOperatorVisitAt;
    const roomDiag = buildRoomDiagnostics(db, previousVisitAt);
    const mappedIntegrations = getIntegrationStatuses(db).map((item) => ({
      id: item.id,
      label: item.name,
      name: item.name,
      status:
        item.statusLabel === 'Healthy'
          ? ('healthy' as const)
          : item.statusLabel === 'Paused'
            ? ('paused' as const)
            : ('not_configured' as const),
      statusLabel: item.statusLabel,
      detail: item.detail,
    }));

    res.json({
      generatedAt: nowIso(),
      lastOperatorVisitAt: previousVisitAt || null,
      changesSinceLastVisit: roomDiag.changesSinceLastVisit,
      topPriorityActions: roomDiag.topPriorityActions,
      catalogueDiagnostics: roomDiag.catalogueDiagnostics,
      orderDiagnostics: roomDiag.orderDiagnostics,
      health: {
        storeValid: validateStoreDatabase(db).length === 0,
        validationErrors: validateStoreDatabase(db),
        storage: {
          storeBytes: storage.storeBytes,
          backupsBytes,
          totalBytes: storage.totalBytes,
          totalMb,
          softLimitMb,
          percentOfLimit,
        },
        maintenanceConfig: db.maintenanceConfig,
        featureFlags: db.featureFlags,
        integrations: mappedIntegrations,
        heartbeats: (db.uptimeHeartbeats || []).slice(0, 60),
      },
      security: {
        operatorEmail: db.operatorSecurity?.operatorEmail,
        operatorName: db.operatorSecurity?.operatorName,
        passcodeVersion: db.operatorSecurity?.passcodeVersion,
        passcodeUpdatedAt: db.operatorSecurity?.passcodeUpdatedAt,
        adminUsers: db.adminUsers.map(sanitizeAdminUser),
        activeSessions: (db.adminSessions || []).slice(0, 50).map((s) => ({
          ...s,
          isCurrent: Boolean(currentJti && s.sessionId === currentJti),
        })),
        auditLogs: db.auditLogs.slice(0, 150),
      },
      backups: {
        policy: db.backupPolicy,
        records: db.backupRecords || [],
      },
      alerts: db.operatorAlerts || [],
      alertNotificationConfig: db.alertNotificationConfig,
      errors: (db.systemErrorLogs || []).slice(0, 80),
      releases: db.releases || [],
      configHistory: (db.configHistory || []).slice(0, 25),
      schedulerJobs: db.schedulerJobs || [],
      algorithms: omegaLab.algorithmRegistry,
      algorithmConfigs: db.algorithmConfigs || {},
      algorithmConfigHistory: (db.algorithmConfigHistory || []).slice(0, 40),
      growthModules: db.growthModules || [],
      experiments: (db.experiments || []).map((exp) => ({
        ...exp,
        summary: computeExperimentSummary(db, exp.id),
      })),
      experimentEventsCount: (db.experimentEvents || []).length,
      tasks: db.operatorTasks || [],
      incidents: db.incidents || [],
      serviceContract: db.serviceContract,
      reviewQueue: (db.reviewQueue || []).slice(0, 40),
      businessSummary: {
        overview: analytics.overview,
        funnel: analytics.marketing.funnel,
        topProducts: analytics.sales.topProducts.slice(0, 5),
        zeroResultQueries: omegaLab.discovery.zeroResultQueries.slice(0, 8),
        atRiskCustomersCount: omegaLab.retention.atRiskCustomers.length,
        corridors: omegaLab.operations.corridors,
      },
      monthlyReport: buildMonthlyServiceReport(db, 30),
    });
  });

  app.post('/api/operator/sessions/:sessionId/revoke', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const session = (db.adminSessions || []).find((s) => s.sessionId === req.params.sessionId);
    if (!session) {
      res.status(404).json({ error: 'Session record not found.' });
      return;
    }
    if (actor.jti && session.sessionId === actor.jti) {
      res.status(400).json({ error: 'Use Exit THE ROOM to end your own active session.' });
      return;
    }
    session.revoked = true;
    session.revokedAt = nowIso();
    session.revokedBy = actor.name;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'session_revoked',
      entityType: 'session',
      entityId: session.sessionId,
      summary: `Operator revoked session for ${session.userName} (${session.role})`,
    });
    saveStore(db);
    res.json({ ok: true, session });
  });

  app.post('/api/operator/backups/create', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const reason = cleanString(body.reason, 180) || 'Manual verified snapshot from THE ROOM';
    const record = createTimestampedBackup(db, {
      reason,
      createdBy: actor.name,
    });
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'backup_created',
      entityType: 'backup',
      entityId: record.id,
      summary: `Created verified backup ${record.fileName} (${Math.round(record.sizeBytes / 1024)} KB)`,
    });
    saveStore(db);
    res.status(201).json({ backup: record, records: db.backupRecords });
  });

  app.post('/api/operator/backups/:id/verify', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const result = verifyBackupIntegrity(db, req.params.id);
    saveStore(db);
    res.json(result);
  });

  app.post('/api/operator/backups/:id/test-restore', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const result = testBackupRestoreInStaging(db, req.params.id);
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'backup_restore_tested',
      entityType: 'backup',
      entityId: req.params.id,
      summary: result.ok
        ? `Dry-run staging restore PASSED for backup ${req.params.id}`
        : `Dry-run staging restore FAILED for backup ${req.params.id}: ${result.error}`,
    });
    saveStore(db);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.post('/api/operator/backups/:id/restore', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode.trim() : '';
    const confirmation = cleanString(body.confirmation, 40).toUpperCase();
    const reason = cleanString(body.reason, 240);

    if (!verifyOperatorSecret(db, currentPasscode)) {
      res.status(403).json({ error: 'Fresh operator passcode verification required before restore.' });
      return;
    }
    if (confirmation !== 'RESTORE' || reason.length < 4) {
      res.status(400).json({ error: 'Confirmation phrase "RESTORE" and a written reason (>= 4 chars) are required.' });
      return;
    }

    const result = restoreFromVerifiedBackup(
      db,
      req.params.id,
      { id: actor.userId, name: actor.name, role: 'operator' },
      reason
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ ok: true, safetyBackup: result.safetyBackup });
  });

  app.put('/api/operator/feature-flags', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const prev = db.featureFlags!;
    const timestamp = nowIso();
    const nextVersion = (prev.version || 1) + 1;

    (db.configHistory ??= []).unshift({
      id: `cfgsnap-${crypto.randomUUID().slice(0, 8)}`,
      version: prev.version,
      summary: cleanString(body.note, 200) || `Config v${prev.version} saved before update to v${nextVersion}`,
      changedBy: actor.name,
      changedAt: timestamp,
      featureFlags: { ...prev },
      maintenanceConfig: { ...db.maintenanceConfig! },
    });
    if (db.configHistory.length > 30) db.configHistory = db.configHistory.slice(0, 30);

    db.featureFlags = {
      smartRanking: body.smartRanking !== undefined ? Boolean(body.smartRanking) : prev.smartRanking,
      basketRecommendations:
        body.basketRecommendations !== undefined ? Boolean(body.basketRecommendations) : prev.basketRecommendations,
      growthEngine: body.growthEngine !== undefined ? Boolean(body.growthEngine) : prev.growthEngine,
      experiments: body.experiments !== undefined ? Boolean(body.experiments) : prev.experiments,
      farmBoxBuilder: body.farmBoxBuilder !== undefined ? Boolean(body.farmBoxBuilder) : prev.farmBoxBuilder,
      productFollows: body.productFollows !== undefined ? Boolean(body.productFollows) : prev.productFollows,
      openMeteoWeather:
        body.openMeteoWeather !== undefined ? Boolean(body.openMeteoWeather) : prev.openMeteoWeather,
      geminiAnalyst: body.geminiAnalyst !== undefined ? Boolean(body.geminiAnalyst) : prev.geminiAnalyst,
      inboxIngest: body.inboxIngest !== undefined ? Boolean(body.inboxIngest) : prev.inboxIngest,
      outreach: body.outreach !== undefined ? Boolean(body.outreach) : prev.outreach,
      readOnlyMode: body.readOnlyMode !== undefined ? Boolean(body.readOnlyMode) : prev.readOnlyMode,
      updatedAt: timestamp,
      updatedBy: actor.name,
      version: nextVersion,
    };
    db.intelligenceConfig.smartRankingEnabled = db.featureFlags.smartRanking;
    db.intelligenceConfig.basketRecommendationsEnabled = db.featureFlags.basketRecommendations;

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'feature_flags_updated',
      entityType: 'feature_flag',
      entityId: `v${nextVersion}`,
      summary: `Updated platform feature flags to v${nextVersion} (readOnlyMode=${db.featureFlags.readOnlyMode})`,
    });
    saveStore(db);
    res.json({ featureFlags: db.featureFlags, configHistory: db.configHistory });
  });

  app.post('/api/operator/config/rollback/:version', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const targetVersion = Number(req.params.version);
    const snap = (db.configHistory || []).find((c) => c.version === targetVersion);
    if (!snap) {
      res.status(404).json({ error: `Configuration snapshot v${req.params.version} not found.` });
      return;
    }
    const timestamp = nowIso();
    const nextVersion = (db.featureFlags?.version || 1) + 1;
    db.featureFlags = {
      ...snap.featureFlags,
      version: nextVersion,
      updatedAt: timestamp,
      updatedBy: `${actor.name} (Rollback to v${targetVersion})`,
    };
    db.maintenanceConfig = {
      ...snap.maintenanceConfig,
      updatedAt: timestamp,
      updatedBy: `${actor.name} (Rollback to v${targetVersion})`,
    };
    db.intelligenceConfig.smartRankingEnabled = db.featureFlags.smartRanking;
    db.intelligenceConfig.basketRecommendationsEnabled = db.featureFlags.basketRecommendations;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'config_rolled_back',
      entityType: 'feature_flag',
      entityId: `v${nextVersion}`,
      summary: `Rolled back platform config to snapshot v${targetVersion} (now v${nextVersion})`,
    });
    saveStore(db);
    res.json({ featureFlags: db.featureFlags, maintenanceConfig: db.maintenanceConfig });
  });

  app.put('/api/operator/maintenance', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const timestamp = nowIso();
    db.maintenanceConfig = {
      enabled: Boolean(body.enabled),
      mode: body.mode === 'emergency' ? 'emergency' : 'scheduled',
      message: cleanString(body.message, 400) || db.maintenanceConfig!.message,
      expectedReturnAt: cleanString(body.expectedReturnAt, 80),
      autoClearAt: cleanString(body.autoClearAt, 80),
      updatedAt: timestamp,
      updatedBy: actor.name,
    };
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'maintenance_toggled',
      entityType: 'maintenance',
      entityId: 'maintenance',
      summary: `${db.maintenanceConfig.enabled ? 'Enabled' : 'Disabled'} ${db.maintenanceConfig.mode} maintenance mode`,
    });
    saveStore(db);
    res.json({ maintenanceConfig: db.maintenanceConfig });
  });

  app.post('/api/operator/alerts/:id/ack', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const alert = (db.operatorAlerts || []).find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    alert.acknowledgedAt = nowIso();
    saveStore(db);
    res.json({ alert });
  });

  app.post('/api/operator/alerts/:id/resolve', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const alert = (db.operatorAlerts || []).find((a) => a.id === req.params.id);
    if (!alert) {
      res.status(404).json({ error: 'Alert not found.' });
      return;
    }
    const timestamp = nowIso();
    if (!alert.acknowledgedAt) alert.acknowledgedAt = timestamp;
    alert.resolvedAt = timestamp;
    saveStore(db);
    res.json({ alert });
  });

  app.put('/api/operator/alert-config', requireAuth(['operator']), async (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    db.alertNotificationConfig = {
      recipients: Array.isArray(body.recipients)
        ? body.recipients.map((r) => cleanString(r, 140)).filter((r) => r.includes('@')).slice(0, 10)
        : db.alertNotificationConfig?.recipients || [],
      cooldownMinutes: Math.min(240, Math.max(5, Math.round(cleanNumber(body.cooldownMinutes, 30)))),
      emailEnabled: Boolean(body.emailEnabled),
      whatsappEnabled: Boolean(body.whatsappEnabled),
      updatedAt: nowIso(),
    };
    saveStore(db);
    if (body.sendTest === true && db.operatorAlerts?.[0]) {
      const dispatch = await dispatchOptionalAlertEmail(db, db.operatorAlerts[0]);
      res.json({ alertNotificationConfig: db.alertNotificationConfig, testDispatch: dispatch });
      return;
    }
    res.json({ alertNotificationConfig: db.alertNotificationConfig });
  });

  app.post('/api/operator/scheduler/:jobId/run', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = (req.body || {}) as Record<string, unknown>;
    const result = runScheduledJob(db, req.params.jobId, { dryRun: Boolean(body.dryRun) });
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'scheduler_job_run',
      entityType: 'scheduler',
      entityId: req.params.jobId,
      summary: `${result.dryRun ? '[Dry Run] ' : ''}${result.job?.name || req.params.jobId}: ${result.summary}`,
    });
    saveStore(db);
    res.status(result.ok ? 200 : 400).json(result);
  });

  app.patch('/api/operator/scheduler/:jobId', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const job = (db.schedulerJobs || []).find((j) => j.jobId === req.params.jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (body.enabled !== undefined) job.enabled = Boolean(body.enabled);
    if (body.resetDeadLetter === true && job.lastStatus === 'dead_letter') {
      job.lastStatus = 'idle';
      job.consecutiveFailures = 0;
      job.lastError = null;
    }
    saveStore(db);
    res.json({ job });
  });

  app.post('/api/operator/releases', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const version = cleanString(body.version, 40);
    const title = cleanString(body.title, 140);
    if (!version || !title) {
      res.status(400).json({ error: 'Release version and title are required.' });
      return;
    }
    const timestamp = nowIso();
    const rel: ReleaseRecord = {
      id: `rel-${crypto.randomUUID().slice(0, 8)}`,
      version,
      title,
      changeNotes: cleanString(body.changeNotes, 600),
      environment: 'staging',
      gates: {
        testsPassed: Boolean((body.gates as Record<string, unknown>)?.testsPassed),
        typecheckPassed: Boolean((body.gates as Record<string, unknown>)?.typecheckPassed),
        buildPassed: Boolean((body.gates as Record<string, unknown>)?.buildPassed),
        backupVerified: Boolean((body.gates as Record<string, unknown>)?.backupVerified),
      },
      preparedBy: actor.name,
      approvedBy: null,
      deployedAt: null,
      rolledBackAt: null,
      createdAt: timestamp,
    };
    (db.releases ??= []).unshift(rel);
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'release_staged',
      entityType: 'release',
      entityId: rel.id,
      summary: `Staged release ${rel.version}: ${rel.title}`,
    });
    saveStore(db);
    res.status(201).json({ release: rel });
  });

  app.post('/api/operator/releases/:id/promote', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const rel = (db.releases || []).find((r) => r.id === req.params.id);
    if (!rel) {
      res.status(404).json({ error: 'Release record not found.' });
      return;
    }
    const { testsPassed, typecheckPassed, buildPassed, backupVerified } = rel.gates;
    if (!testsPassed || !typecheckPassed || !buildPassed || !backupVerified) {
      res.status(400).json({
        error: 'All 4 readiness gates (Tests, Typecheck, Build, Verified Backup) must pass before production promotion.',
      });
      return;
    }
    rel.environment = 'production';
    rel.approvedBy = actor.name;
    rel.deployedAt = nowIso();
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'release_promoted',
      entityType: 'release',
      entityId: rel.id,
      summary: `Promoted release ${rel.version} to production`,
    });
    saveStore(db);
    res.json({ release: rel });
  });

  app.post('/api/operator/releases/:id/rollback', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode.trim() : '';
    const reason = cleanString(body.reason, 240);
    if (!verifyOperatorSecret(db, currentPasscode) || reason.length < 4) {
      res.status(403).json({ error: 'Fresh operator passcode and written rollback reason required.' });
      return;
    }
    const rel = (db.releases || []).find((r) => r.id === req.params.id);
    if (!rel) {
      res.status(404).json({ error: 'Release record not found.' });
      return;
    }
    rel.environment = 'rolled_back';
    rel.rolledBackAt = nowIso();
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'release_rolled_back',
      entityType: 'release',
      entityId: rel.id,
      summary: `Rolled back release ${rel.version}: ${reason}`,
    });
    saveStore(db);
    res.json({ release: rel });
  });

  app.patch('/api/operator/algorithms/:id', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const configs = (db.algorithmConfigs ??= {});
    const prev = configs[req.params.id] || {
      enabled: true,
      version: '1.0.0',
      updatedAt: nowIso(),
      updatedBy: actor.name,
      params: {},
    };
    const timestamp = nowIso();
    const next = {
      enabled: body.enabled !== undefined ? Boolean(body.enabled) : prev.enabled,
      version: cleanString(body.version, 30) || prev.version,
      updatedAt: timestamp,
      updatedBy: actor.name,
      params:
        body.params && typeof body.params === 'object'
          ? { ...prev.params, ...(body.params as Record<string, string | number | boolean>) }
          : prev.params,
      notes: typeof body.notes === 'string' ? cleanString(body.notes, 200) : prev.notes,
    };
    configs[req.params.id] = next;
    (db.algorithmConfigHistory ??= []).unshift({
      id: `alghist-${crypto.randomUUID().slice(0, 8)}`,
      algorithmId: req.params.id,
      version: next.version,
      changedBy: actor.name,
      changedAt: timestamp,
      summary: `enabled=${next.enabled}, v=${next.version}${next.notes ? ` (${next.notes})` : ''}`,
      params: next.params,
    });
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'algorithm_updated',
      entityType: 'intelligence',
      entityId: req.params.id,
      summary: `Updated algorithm ${req.params.id}: enabled=${next.enabled}, v${next.version}`,
    });
    saveStore(db);
    res.json({ config: next });
  });

  app.patch('/api/operator/growth-modules/:moduleId', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const mod = (db.growthModules || []).find((m) => m.moduleId === req.params.moduleId);
    if (!mod) {
      res.status(404).json({ error: 'Growth module not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (body.enabled !== undefined) mod.enabled = Boolean(body.enabled);
    if (body.killSwitchTripped !== undefined) mod.killSwitchTripped = Boolean(body.killSwitchTripped);
    if (body.holdoutPct !== undefined) mod.holdoutPct = Math.min(50, Math.max(0, Math.round(cleanNumber(body.holdoutPct, 10))));
    if (body.frequencyCapPerSession !== undefined) mod.frequencyCapPerSession = Math.min(10, Math.max(1, Math.round(cleanNumber(body.frequencyCapPerSession, 2))));
    if (body.dailyCapPerCustomer !== undefined) mod.dailyCapPerCustomer = Math.min(10, Math.max(1, Math.round(cleanNumber(body.dailyCapPerCustomer, 1))));
    if (body.config && typeof body.config === 'object') {
      mod.config = { ...mod.config, ...(body.config as Record<string, string | number | boolean>) };
    }
    mod.updatedAt = nowIso();
    mod.updatedBy = actor.name;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'growth_module_updated',
      entityType: 'growth_module',
      entityId: mod.moduleId,
      summary: `Updated growth module ${mod.moduleId} (enabled=${mod.enabled}, killSwitch=${mod.killSwitchTripped}, holdout=${mod.holdoutPct}%)`,
    });
    saveStore(db);
    res.json({ growthModule: mod });
  });

  app.post('/api/operator/experiments', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const name = cleanString(body.name, 140);
    const moduleId = cleanString(body.moduleId, 40) || 'ACQ-01';
    if (name.length < 3) {
      res.status(400).json({ error: 'Experiment name is required.' });
      return;
    }
    const timestamp = nowIso();
    const exp: ExperimentDefinition = {
      id: `exp-${crypto.randomUUID().slice(0, 8)}`,
      moduleId,
      name,
      hypothesis: cleanString(body.hypothesis, 400) || 'Measure conversion and margin safety against holdout.',
      status: body.status === 'active' ? 'active' : 'draft',
      holdoutPct: Math.min(50, Math.max(5, Math.round(cleanNumber(body.holdoutPct, 10)))),
      variants: Array.isArray(body.variants) && body.variants.length > 0
        ? (body.variants as ExperimentDefinition['variants'])
        : [
            { id: 'control', label: 'Control', weightPct: 50 },
            { id: 'variant_a', label: 'Treatment A', weightPct: 50 },
          ],
      minSamplePerVariant: Math.max(10, Math.round(cleanNumber(body.minSamplePerVariant, 30))),
      frequencyCapPerSession: Math.max(1, Math.round(cleanNumber(body.frequencyCapPerSession, 2))),
      startDate: cleanString(body.startDate, 20) || timestamp.slice(0, 10),
      endDate: cleanString(body.endDate, 20),
      guardrails: {
        minMarginPct: null,
        maxDiscountPct: Math.min(35, Math.max(0, cleanNumber((body.guardrails as Record<string, unknown>)?.maxDiscountPct, 15))),
        maxCancellationRatePct: Math.min(50, Math.max(2, cleanNumber((body.guardrails as Record<string, unknown>)?.maxCancellationRatePct, 15))),
        maxComplaintCount: Math.max(1, Math.round(cleanNumber((body.guardrails as Record<string, unknown>)?.maxComplaintCount, 3))),
      },
      guardrailBreachNote: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    (db.experiments ??= []).unshift(exp);
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'experiment_created',
      entityType: 'experiment',
      entityId: exp.id,
      summary: `Created experiment "${exp.name}" on ${exp.moduleId} (${exp.holdoutPct}% holdout)`,
    });
    saveStore(db);
    res.status(201).json({ experiment: exp, summary: computeExperimentSummary(db, exp.id) });
  });

  app.patch('/api/operator/experiments/:id', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const exp = (db.experiments || []).find((e) => e.id === req.params.id);
    if (!exp) {
      res.status(404).json({ error: 'Experiment not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const validStatuses: ExperimentDefinition['status'][] = [
      'draft',
      'active',
      'paused',
      'stopped_guardrail',
      'completed',
    ];
    if (validStatuses.includes(body.status as ExperimentDefinition['status'])) {
      exp.status = body.status as ExperimentDefinition['status'];
      if (exp.status === 'active') exp.guardrailBreachNote = null;
    }
    exp.updatedAt = nowIso();
    saveStore(db);
    res.json({ experiment: exp, summary: computeExperimentSummary(db, exp.id) });
  });

  app.get('/api/operator/experiments/:id/summary', requireAuth(['operator']), (req, res) => {
    const db = getStore();
    res.json({ summary: computeExperimentSummary(db, req.params.id) });
  });

  app.post('/api/operator/tasks', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const title = cleanString(body.title, 160);
    if (title.length < 2) {
      res.status(400).json({ error: 'Task title is required.' });
      return;
    }
    const timestamp = nowIso();
    const task: OperatorTaskItem = {
      id: `tsk-${crypto.randomUUID().slice(0, 8)}`,
      kind:
        body.kind === 'bug' ||
        body.kind === 'improvement' ||
        body.kind === 'client_decision' ||
        body.kind === 'maintenance_schedule'
          ? body.kind
          : 'task',
      title,
      description: cleanString(body.description, 600),
      status: body.status === 'in_progress' || body.status === 'done' ? body.status : 'open',
      priority: body.priority === 'high' || body.priority === 'low' ? body.priority : 'medium',
      dueDate: cleanString(body.dueDate, 20),
      hoursLogged: Math.max(0, cleanNumber(body.hoursLogged, 0)),
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    (db.operatorTasks ??= []).unshift(task);
    saveStore(db);
    res.status(201).json({ task });
  });

  app.patch('/api/operator/tasks/:id', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const task = (db.operatorTasks || []).find((t) => t.id === req.params.id);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (body.status === 'open' || body.status === 'in_progress' || body.status === 'done') {
      task.status = body.status;
    }
    if (body.hoursLogged !== undefined) {
      task.hoursLogged = Math.max(0, cleanNumber(body.hoursLogged, task.hoursLogged));
    }
    if (typeof body.description === 'string') task.description = cleanString(body.description, 600);
    task.updatedAt = nowIso();
    saveStore(db);
    res.json({ task });
  });

  app.post('/api/operator/incidents', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const title = cleanString(body.title, 160);
    if (title.length < 3) {
      res.status(400).json({ error: 'Incident title is required.' });
      return;
    }
    const timestamp = nowIso();
    const incident: IncidentRecord = {
      id: `inc-${crypto.randomUUID().slice(0, 8)}`,
      title,
      severity:
        body.severity === 'critical' || body.severity === 'high' || body.severity === 'low'
          ? body.severity
          : 'medium',
      status: body.status === 'investigating' || body.status === 'resolved' ? body.status : 'open',
      summary: cleanString(body.summary, 600),
      resolutionNotes: cleanString(body.resolutionNotes, 600),
      createdAt: timestamp,
      updatedAt: timestamp,
      resolvedAt: body.status === 'resolved' ? timestamp : null,
    };
    (db.incidents ??= []).unshift(incident);
    saveStore(db);
    res.status(201).json({ incident });
  });

  app.patch('/api/operator/incidents/:id', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const incident = (db.incidents || []).find((i) => i.id === req.params.id);
    if (!incident) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }
    const body = req.body as Record<string, unknown>;
    if (body.status === 'open' || body.status === 'investigating' || body.status === 'resolved') {
      incident.status = body.status;
      if (body.status === 'resolved' && !incident.resolvedAt) incident.resolvedAt = nowIso();
    }
    if (typeof body.resolutionNotes === 'string') {
      incident.resolutionNotes = cleanString(body.resolutionNotes, 600);
    }
    incident.updatedAt = nowIso();
    saveStore(db);
    res.json({ incident });
  });

  app.put('/api/operator/service-contract', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const prev = db.serviceContract!;
    const monthlyAmountMwk =
      body.monthlyAmountMwk !== undefined
        ? Math.max(0, Math.round(cleanNumber(body.monthlyAmountMwk, prev.monthlyAmountMwk || 0)))
        : prev.monthlyAmountMwk || 0;
    const paymentReceivedMwk =
      body.paymentReceivedMwk !== undefined
        ? Math.max(0, Math.round(cleanNumber(body.paymentReceivedMwk, prev.paymentReceivedMwk || 0)))
        : prev.paymentReceivedMwk || 0;
    const outstandingBalanceMwk =
      body.outstandingBalanceMwk !== undefined
        ? Math.max(0, Math.round(cleanNumber(body.outstandingBalanceMwk, 0)))
        : Math.max(0, monthlyAmountMwk - paymentReceivedMwk);
    const agreementStatus = body.agreementStatus === 'active' ? 'active' : 'draft_unconfigured';

    db.serviceContract = {
      ...prev,
      clientName: cleanString(body.clientName, 140) || prev.clientName,
      operatorName: cleanString(body.operatorName, 140) || prev.operatorName,
      servicePeriodStart: cleanString(body.servicePeriodStart, 20) || prev.servicePeriodStart,
      servicePeriodEnd:
        body.servicePeriodEnd !== undefined ? cleanString(body.servicePeriodEnd, 20) : prev.servicePeriodEnd,
      monthlyRetainerLabel: cleanString(body.monthlyRetainerLabel, 140) || prev.monthlyRetainerLabel,
      responseSlaLabel: cleanString(body.responseSlaLabel, 140) || prev.responseSlaLabel,
      includedWorkAllowanceLabel:
        cleanString(body.includedWorkAllowanceLabel, 140) || prev.includedWorkAllowanceLabel,
      paymentTermsLabel: cleanString(body.paymentTermsLabel, 140) || prev.paymentTermsLabel,
      nextRenewalReminderDate:
        body.nextRenewalReminderDate !== undefined
          ? cleanString(body.nextRenewalReminderDate, 20)
          : prev.nextRenewalReminderDate,
      agreementStatus,
      billingPeriodLabel:
        body.billingPeriodLabel !== undefined
          ? cleanString(body.billingPeriodLabel, 40)
          : prev.billingPeriodLabel,
      monthlyAmountMwk,
      nextDueDate: body.nextDueDate !== undefined ? cleanString(body.nextDueDate, 20) : prev.nextDueDate,
      paymentReceivedMwk,
      outstandingBalanceMwk,
      serviceStatus:
        prev.serviceStatus === 'draft_unconfigured' && agreementStatus === 'active'
          ? 'active'
          : prev.serviceStatus,
      noticeMethod:
        body.noticeMethod !== undefined ? cleanString(body.noticeMethod, 80) : prev.noticeMethod,
      updatedAt: nowIso(),
    };
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'service_contract_updated',
      entityType: 'service_contract',
      entityId: 'contract-meta',
      summary: `Updated service contract (${db.serviceContract.billingPeriodLabel}, balance MWK ${db.serviceContract.outstandingBalanceMwk.toLocaleString()})`,
    });
    saveStore(db);
    res.json({ serviceContract: db.serviceContract });
  });

  app.post('/api/operator/visit/ack', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const timestamp = nowIso();
    if (db.operatorSecurity) {
      db.operatorSecurity.lastOperatorVisitAt = timestamp;
      saveStore(db);
    }
    res.json({ ok: true, lastOperatorVisitAt: timestamp });
  });

  app.post('/api/operator/service-contract/payment', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const amountMwk = Math.round(cleanNumber(body.amountMwk, 0));
    if (amountMwk <= 0) {
      res.status(400).json({ error: 'Payment amount in MWK must be greater than 0.' });
      return;
    }
    const method = cleanString(body.method, 60) || 'Bank Transfer';
    const reference = cleanString(body.reference, 80);
    const note = cleanString(body.note, 240);
    const billingPeriod = cleanString(body.billingPeriod, 40) || db.serviceContract!.billingPeriodLabel;
    const timestamp = nowIso();
    const contract = db.serviceContract!;
    const entry = {
      id: `pay-${crypto.randomUUID()}`,
      amountMwk,
      method,
      reference,
      billingPeriod,
      note,
      recordedAt: timestamp,
      recordedBy: actor.name,
    };
    contract.paymentHistory = [entry, ...(contract.paymentHistory || [])].slice(0, 60);
    contract.paymentReceivedMwk = (contract.paymentReceivedMwk || 0) + amountMwk;
    contract.outstandingBalanceMwk = Math.max(0, (contract.outstandingBalanceMwk || 0) - amountMwk);
    contract.updatedAt = timestamp;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'service_payment_recorded',
      entityType: 'service_contract',
      entityId: entry.id,
      summary: `Recorded payment of MWK ${amountMwk.toLocaleString()} (${method}${reference ? ` · ${reference}` : ''})`,
    });
    saveStore(db);
    res.status(201).json({ serviceContract: contract, payment: entry });
  });

  app.post('/api/operator/service-contract/transition', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const nextStatus = cleanString(body.nextStatus, 40) as
      | 'active'
      | 'notice_period'
      | 'grace_period'
      | 'suspended'
      | 'restored';
    const allowed = new Set(['active', 'notice_period', 'grace_period', 'suspended', 'restored']);
    if (!allowed.has(nextStatus)) {
      res.status(400).json({ error: 'Invalid contractual status transition.' });
      return;
    }

    const contract = db.serviceContract!;
    const prevStatus = contract.serviceStatus;
    const reason = cleanString(body.reason, 300);
    const noticeMethod = cleanString(body.noticeMethod, 80);
    const gracePeriodEndsAt = cleanString(body.gracePeriodEndsAt, 20);
    const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode.trim() : '';
    const timestamp = nowIso();

    if (reason.length < 4) {
      res.status(400).json({ error: 'Enter a clear written contractual reason (at least 4 characters).' });
      return;
    }

    if (nextStatus === 'suspended') {
      if (!verifyOperatorSecret(db, currentPasscode)) {
        res.status(403).json({ error: 'Fresh operator passcode verification is required before service suspension.' });
        return;
      }
      if (!contract.noticeSentAt || !contract.gracePeriodEndsAt) {
        res.status(400).json({
          error: 'Contractual guard: Record written notice and grace period end date before suspending service.',
        });
        return;
      }
    }

    if (nextStatus === 'notice_period') {
      contract.noticeSentAt = timestamp;
      if (noticeMethod) contract.noticeMethod = noticeMethod;
    }
    if (nextStatus === 'grace_period') {
      if (!contract.noticeSentAt) contract.noticeSentAt = timestamp;
      contract.gracePeriodEndsAt =
        gracePeriodEndsAt || new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    }
    if (nextStatus === 'restored' || nextStatus === 'active') {
      contract.agreementStatus = 'active';
      if (prevStatus === 'suspended' && db.maintenanceConfig?.enabled) {
        db.maintenanceConfig.enabled = false;
        db.maintenanceConfig.updatedAt = timestamp;
        db.maintenanceConfig.updatedBy = `${actor.name} (Service Restored)`;
      }
    }
    if (nextStatus === 'suspended') {
      db.maintenanceConfig!.enabled = true;
      db.maintenanceConfig!.mode = 'scheduled';
      db.maintenanceConfig!.message =
        'Online ordering is temporarily paused pending platform service account renewal. Storefront records and orders remain safely preserved.';
      db.maintenanceConfig!.updatedAt = timestamp;
      db.maintenanceConfig!.updatedBy = `${actor.name} (Service Suspension)`;
    }

    contract.serviceStatus = nextStatus;
    contract.statusReason = reason;
    contract.updatedAt = timestamp;
    contract.statusHistory = [
      {
        id: `sc-${crypto.randomUUID()}`,
        fromStatus: prevStatus,
        toStatus: nextStatus,
        reason,
        changedAt: timestamp,
        changedBy: actor.name,
      },
      ...(contract.statusHistory || []),
    ].slice(0, 50);

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: `service_contract_${nextStatus}`,
      entityType: 'service_contract',
      entityId: 'contract-lifecycle',
      summary: `Service status ${prevStatus} → ${nextStatus}. Reason: ${reason}`,
    });
    saveStore(db);
    res.json({ serviceContract: contract, maintenanceConfig: db.maintenanceConfig });
  });

  app.patch('/api/operator/products/:id', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const validAvailability: AvailabilityStatus[] = ['available', 'low_stock', 'seasonal', 'out_of_stock'];
    const nextAvailability =
      body.availability !== undefined && validAvailability.includes(body.availability as AvailabilityStatus)
        ? (body.availability as AvailabilityStatus)
        : product.availability;
    const nextStock =
      body.stockQuantity === undefined
        ? product.stockQuantity
        : body.stockQuantity === null || body.stockQuantity === ''
          ? null
          : Math.max(0, Math.floor(cleanNumber(body.stockQuantity, 0)));

    if (nextStock === 0 && (nextAvailability === 'available' || nextAvailability === 'low_stock')) {
      res.status(400).json({
        error: 'Zero-stock items cannot be marked available or low_stock. Set out_of_stock or stock > 0.',
      });
      return;
    }

    const timestamp = nowIso();
    if (body.priceMwk !== undefined) {
      const priceMwk = Math.round(cleanNumber(body.priceMwk, -1));
      if (priceMwk <= 0) {
        res.status(400).json({ error: 'Price MWK must be positive.' });
        return;
      }
      product.priceMwk = priceMwk;
    }
    if (body.published !== undefined) {
      product.published = Boolean(body.published);
    }
    if (nextAvailability !== product.availability || nextStock !== product.stockQuantity) {
      product.availability = nextAvailability;
      product.stockQuantity = nextStock;
      product.availabilityHistory.push({
        status: nextAvailability,
        stockQuantity: nextStock,
        changedAt: timestamp,
        changedBy: actor.name,
      });
      product.lastStockVerifiedAt = timestamp;
    }
    if (typeof body.imageUrl === 'string' && body.imageUrl.trim()) {
      const nextImg = cleanString(body.imageUrl, 500);
      if (nextImg !== product.imageUrl) {
        const hist = [...(product.imageHistory || [])];
        if (product.imageUrl && !hist.some((h) => h.url === product.imageUrl)) {
          hist.push({ url: product.imageUrl, changedAt: timestamp, changedBy: actor.name });
        }
        if (!hist.some((h) => h.url === nextImg)) {
          hist.push({ url: nextImg, changedAt: timestamp, changedBy: actor.name });
        }
        product.imageHistory = hist.slice(0, 12);
        product.imageUrl = nextImg;
      }
    }
    product.updatedAt = timestamp;
    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: 'operator_product_updated',
      entityType: 'product',
      entityId: product.id,
      summary: `Operator updated ${product.name} (${product.availability}, published=${product.published}, MWK ${product.priceMwk})`,
    });
    saveStore(db);
    res.json({ product: sanitizeProductForPublic(product) });
  });

  app.post('/api/operator/copilot/analyze', requireAuth(['operator']), async (req: AuthedRequest, res) => {
    const db = getStore();
    const body = req.body as Record<string, unknown>;
    const prompt = cleanString(body.question || body.prompt, 500);
    const analysis = await analyzeWithRoomCopilot(db, prompt);
    res.json({ analysis });
  });

  app.post('/api/operator/copilot/execute', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    if (body.confirmed !== true) {
      res.status(400).json({ error: 'Explicit operator confirmation (confirmed: true) is required before executing any Copilot proposal.' });
      return;
    }
    const proposal = body.proposal as Record<string, unknown> | undefined;
    if (!proposal || typeof proposal !== 'object') {
      res.status(400).json({ error: 'Missing proposedAction payload.' });
      return;
    }
    const actionType = cleanString(proposal.actionType, 60);
    const params = (proposal.params && typeof proposal.params === 'object'
      ? proposal.params
      : {}) as Record<string, unknown>;
    const timestamp = nowIso();
    let outcome = '';

    if (actionType === 'create_backup') {
      const bak = createTimestampedBackup(db, {
        reason: cleanString(params.reason, 120) || 'Copilot confirmed snapshot',
        createdBy: `${actor.name} (Copilot)`,
      });
      outcome = `Created verified snapshot ${bak.fileName} (${Math.round(bak.sizeBytes / 1024)} KB).`;
    } else if (actionType === 'toggle_feature_flag') {
      const flagKey = cleanString(params.flagKey, 40);
      const allowedFlags = new Set([
        'smartRanking',
        'basketRecommendations',
        'growthEngine',
        'experiments',
        'farmBoxBuilder',
        'productFollows',
        'openMeteoWeather',
        'geminiAnalyst',
        'inboxIngest',
        'outreach',
        'readOnlyMode',
      ]);
      if (!allowedFlags.has(flagKey) || typeof params.value !== 'boolean') {
        res.status(400).json({ error: 'Invalid feature flag target in Copilot proposal.' });
        return;
      }
      const prev = db.featureFlags!;
      const nextFlags = {
        ...prev,
        [flagKey]: params.value,
        updatedAt: timestamp,
        updatedBy: `${actor.name} (Copilot)`,
        version: prev.version + 1,
      };
      db.featureFlags = nextFlags;
      (db.configHistory ??= []).unshift({
        id: `cfg-${crypto.randomUUID()}`,
        version: nextFlags.version,
        summary: `Copilot toggle ${flagKey}=${params.value}`,
        changedBy: actor.name,
        changedAt: timestamp,
        featureFlags: nextFlags,
        maintenanceConfig: db.maintenanceConfig!,
      });
      outcome = `Updated feature flag ${flagKey} to ${String(params.value)} (v${nextFlags.version}).`;
    } else if (actionType === 'update_maintenance') {
      const nextEnabled = Boolean(params.enabled);
      const nextMode = params.mode === 'emergency' ? 'emergency' : 'scheduled';
      const nextMessage = cleanString(params.message, 400) || db.maintenanceConfig!.message;
      db.maintenanceConfig = {
        ...db.maintenanceConfig!,
        enabled: nextEnabled,
        mode: nextMode,
        message: nextMessage,
        updatedAt: timestamp,
        updatedBy: `${actor.name} (Copilot)`,
      };
      outcome = nextEnabled ? 'Activated storefront maintenance mode.' : 'Cleared storefront maintenance mode.';
    } else if (actionType === 'acknowledge_all_alerts') {
      let acked = 0;
      for (const al of db.operatorAlerts || []) {
        if (!al.resolvedAt && !al.acknowledgedAt) {
          al.acknowledgedAt = timestamp;
          acked += 1;
        }
      }
      outcome = `Acknowledged ${acked} open alert(s).`;
    } else if (actionType === 'run_scheduler_job') {
      const jobId = cleanString(params.jobId, 60);
      const jobRes = runScheduledJob(db, jobId);
      if (!jobRes.ok) {
        res.status(400).json({ error: jobRes.summary });
        return;
      }
      outcome = jobRes.summary;
    } else {
      res.status(400).json({ error: 'Unsupported Copilot proposal actionType.' });
      return;
    }

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: `copilot_executed_${actionType}`,
      entityType: 'copilot',
      entityId: cleanString(proposal.actionId, 80) || actionType,
      summary: outcome,
    });
    saveStore(db);
    res.json({ ok: true, outcome });
  });

  app.get('/api/operator/monthly-report', requireAuth(['operator']), (req, res) => {
    const db = getStore();
    const days = Math.min(90, Math.max(7, Math.round(cleanNumber(req.query.days, 30))));
    res.json({ report: buildMonthlyServiceReport(db, days) });
  });

  app.post('/api/operator/emergency/execute', requireAuth(['operator']), (req: AuthedRequest, res) => {
    const db = getStore();
    const actor = req.adminSession!;
    const body = req.body as Record<string, unknown>;
    const action = cleanString(body.action, 60);
    const currentPasscode = typeof body.currentPasscode === 'string' ? body.currentPasscode.trim() : '';
    const confirmationPhrase = cleanString(body.confirmationPhrase, 60).toUpperCase();
    const reason = cleanString(body.reason, 240);

    if (!verifyOperatorSecret(db, currentPasscode)) {
      res.status(403).json({ error: 'Fresh operator passcode verification failed.' });
      return;
    }
    if (confirmationPhrase !== 'CONFIRM EMERGENCY' || reason.length < 4) {
      res.status(400).json({ error: 'Type "CONFIRM EMERGENCY" and enter a written reason (>= 4 chars).' });
      return;
    }

    const timestamp = nowIso();
    let outcome = '';
    if (action === 'enable_read_only') {
      db.featureFlags!.readOnlyMode = true;
      db.featureFlags!.updatedAt = timestamp;
      db.featureFlags!.updatedBy = `${actor.name} (Emergency)`;
      outcome = 'Enabled platform read-only safety mode.';
    } else if (action === 'disable_read_only') {
      db.featureFlags!.readOnlyMode = false;
      db.featureFlags!.updatedAt = timestamp;
      db.featureFlags!.updatedBy = `${actor.name} (Emergency Clear)`;
      outcome = 'Cleared platform read-only safety mode.';
    } else if (action === 'enable_maintenance') {
      db.maintenanceConfig!.enabled = true;
      db.maintenanceConfig!.mode = 'emergency';
      db.maintenanceConfig!.updatedAt = timestamp;
      db.maintenanceConfig!.updatedBy = `${actor.name} (Emergency)`;
      outcome = 'Enabled emergency customer maintenance banner.';
    } else if (action === 'pause_growth_engine') {
      db.featureFlags!.growthEngine = false;
      db.featureFlags!.experiments = false;
      (db.growthModules || []).forEach((m) => {
        m.killSwitchTripped = true;
      });
      outcome = 'Tripped global growth engine & experiments kill switch.';
    } else if (action === 'revoke_non_operator_sessions') {
      let revokedCount = 0;
      (db.adminSessions || []).forEach((s) => {
        if (s.role !== 'operator' && !s.revoked) {
          s.revoked = true;
          s.revokedAt = timestamp;
          s.revokedBy = `${actor.name} (Emergency Lock)`;
          revokedCount += 1;
        }
      });
      outcome = `Revoked ${revokedCount} non-operator portal session(s).`;
    } else {
      res.status(400).json({ error: 'Unknown emergency action.' });
      return;
    }

    appendAuditLog(db, {
      actorId: actor.userId,
      actorName: actor.name,
      actorRole: 'operator',
      action: `emergency_${action}`,
      entityType: 'security',
      entityId: 'emergency-control',
      summary: `${outcome} Reason: ${reason}`,
    });
    saveStore(db);
    res.json({ ok: true, outcome, featureFlags: db.featureFlags, maintenanceConfig: db.maintenanceConfig });
  });

  // Safe Express error logging handler
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const db = getStore();
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    recordSystemError(db, {
      level: 'error',
      route: req.path,
      method: req.method,
      statusCode: 500,
      message,
      detail: req.originalUrl,
    });
    raiseOperatorAlert(db, {
      dedupeKey: `server-500-${req.path}`,
      severity: 'warning',
      service: 'api-server',
      title: `API Error on ${req.method} ${req.path}`,
      diagnosis: message,
      recommendedAction: 'Inspect error details in THE ROOM Command Centre.',
    });
    try {
      saveStore(db);
    } catch {
      // avoid throwing inside error boundary
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}

async function startServer() {
  const app = createApiApp();

  // Frontend Vite Dev Middleware or Static Production Serving with SSR OG/JSON-LD Meta
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.get(['/', '/index.php', '/shop', '/basket', '/product/:id'], async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const template = fs.readFileSync(indexPath, 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, template);
        const origin = `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
        const html = injectStorefrontSocialMeta(transformed, req.path, origin);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(html);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      const rawHtml = fs.readFileSync(indexPath, 'utf-8');
      const origin = `${req.protocol}://${req.get('host') || 'triplefpermaculture.mw'}`;
      const html = injectStorefrontSocialMeta(rawHtml, req.path, origin);
      res.status(200).set({ 'Content-Type': 'text/html' }).send(html);
    });
  }

  // Record initial startup heartbeat & start lightweight non-blocking background scheduler loop
  {
    const db = getStore();
    (db.uptimeHeartbeats ??= []).unshift({ timestamp: nowIso(), ok: true, latencyMs: 1, note: 'server_boot' });
    if (db.uptimeHeartbeats.length > 288) db.uptimeHeartbeats = db.uptimeHeartbeats.slice(0, 288);
    const tick = tickDueSchedulerJobs(db);
    if (tick.ranJobIds.length > 0 || db.uptimeHeartbeats.length === 1) {
      saveStore(db);
    }
  }
  const schedulerTimer = setInterval(() => {
    try {
      const db = getStore();
      (db.uptimeHeartbeats ??= []).unshift({ timestamp: nowIso(), ok: true, latencyMs: 1 });
      if (db.uptimeHeartbeats.length > 288) db.uptimeHeartbeats = db.uptimeHeartbeats.slice(0, 288);
      const { ranJobIds } = tickDueSchedulerJobs(db);
      if (ranJobIds.length > 0) saveStore(db);
    } catch {
      // background tick resilient
    }
  }, 5 * 60_000);
  schedulerTimer.unref();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Triple F Permaculture platform listening on http://0.0.0.0:${PORT}`);
  });
}

if (process.env.TRIPLEF_NO_AUTOSTART !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start Triple F Permaculture server:', err);
    process.exit(1);
  });
}
