import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  createTimestampedBackup,
  getDataStorageMetrics,
  nowIso,
  testBackupRestoreInStaging,
  validateStoreDatabase,
} from './store.ts';
import type {
  OperatorAlert,
  RoomCopilotAnalysisResponse,
  RoomCopilotProposedAction,
  SchedulerJobState,
  StoreDatabase,
  SystemErrorLog,
} from './types.ts';

export function recordSystemError(
  db: StoreDatabase,
  entry: Omit<SystemErrorLog, 'id' | 'timestamp'>
): SystemErrorLog {
  const rec: SystemErrorLog = {
    id: `err-${crypto.randomUUID()}`,
    timestamp: nowIso(),
    ...entry,
    message: entry.message.slice(0, 220),
    detail: entry.detail.slice(0, 600),
  };
  const list = (db.systemErrorLogs ??= []);
  list.unshift(rec);
  if (list.length > 200) {
    db.systemErrorLogs = list.slice(0, 200);
  }
  return rec;
}

export function raiseOperatorAlert(
  db: StoreDatabase,
  input: {
    dedupeKey: string;
    severity: OperatorAlert['severity'];
    service: string;
    title: string;
    diagnosis: string;
    recommendedAction: string;
  }
): { alert: OperatorAlert; shouldNotify: boolean } {
  const now = Date.now();
  const timestamp = new Date(now).toISOString();
  const cooldownMs = Math.max(1, db.alertNotificationConfig?.cooldownMinutes ?? 30) * 60_000;
  const alerts = (db.operatorAlerts ??= []);

  const existing = alerts.find(
    (a) => a.dedupeKey === input.dedupeKey && !a.resolvedAt
  );
  if (existing) {
    const lastMs = Date.parse(existing.lastSeenAt) || 0;
    existing.count += 1;
    existing.lastSeenAt = timestamp;
    existing.diagnosis = input.diagnosis.slice(0, 300);
    existing.recommendedAction = input.recommendedAction.slice(0, 300);
    const shouldNotify = now - lastMs >= cooldownMs;
    if (shouldNotify) {
      existing.notificationDispatched = existing.notificationDispatched || false;
    }
    return { alert: existing, shouldNotify };
  }

  const created: OperatorAlert = {
    id: `alrt-${crypto.randomUUID()}`,
    dedupeKey: input.dedupeKey,
    severity: input.severity,
    service: input.service,
    title: input.title.slice(0, 120),
    diagnosis: input.diagnosis.slice(0, 300),
    recommendedAction: input.recommendedAction.slice(0, 300),
    incidentRef: `INC-${timestamp.slice(0, 10).replace(/-/g, '')}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    count: 1,
    firstSeenAt: timestamp,
    lastSeenAt: timestamp,
    acknowledgedAt: null,
    resolvedAt: null,
    notificationDispatched: false,
  };
  alerts.unshift(created);
  if (alerts.length > 150) {
    db.operatorAlerts = alerts.slice(0, 150);
  }
  return { alert: created, shouldNotify: true };
}

export async function dispatchOptionalAlertEmail(
  db: StoreDatabase,
  alert: OperatorAlert
): Promise<{ sent: boolean; status: 'sent' | 'not_configured' | 'failed'; detail: string }> {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  const fromAddr = (process.env.ALERT_EMAIL_FROM || '').trim();
  const recipients = db.alertNotificationConfig?.recipients || [];
  if (!db.alertNotificationConfig?.emailEnabled || !apiKey || !fromAddr || recipients.length === 0) {
    return {
      sent: false,
      status: 'not_configured',
      detail: 'Resend email alerting requires RESEND_API_KEY, ALERT_EMAIL_FROM, and operator recipients.',
    };
  }
  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddr,
        to: recipients,
        subject: `[Triple F ${alert.severity.toUpperCase()}] ${alert.title} (${alert.incidentRef})`,
        text: [
          `Service: ${alert.service}`,
          `Severity: ${alert.severity}`,
          `Incident Ref: ${alert.incidentRef}`,
          `First Seen: ${alert.firstSeenAt}`,
          `Diagnosis: ${alert.diagnosis}`,
          `Recommended Action: ${alert.recommendedAction}`,
          `(No customer PII included per Triple F alert policy.)`,
        ].join('\n'),
      }),
    });
    if (!resp.ok) {
      return { sent: false, status: 'failed', detail: `Resend HTTP ${resp.status}` };
    }
    alert.notificationDispatched = true;
    return { sent: true, status: 'sent', detail: `Dispatched to ${recipients.length} recipient(s)` };
  } catch (err) {
    return {
      sent: false,
      status: 'failed',
      detail: err instanceof Error ? err.message : 'Resend request error',
    };
  }
}

export function getIntegrationStatuses(db: StoreDatabase): {
  id: string;
  name: string;
  configured: boolean;
  enabled: boolean;
  statusLabel: 'Healthy' | 'Paused' | 'Not configured' | 'Degraded';
  detail: string;
}[] {
  const flags = db.featureFlags;
  const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || '').trim());
  const resendConfigured = Boolean(
    (process.env.RESEND_API_KEY || '').trim() && (process.env.ALERT_EMAIL_FROM || '').trim()
  );
  const waCloudConfigured = Boolean(
    (process.env.WHATSAPP_CLOUD_TOKEN || '').trim() &&
      (process.env.WHATSAPP_CLOUD_PHONE_ID || '').trim()
  );

  return [
    {
      id: 'store-json',
      name: 'JSON Persistence & Atomic Rolling Backup',
      configured: true,
      enabled: true,
      statusLabel: validateStoreDatabase(db).length === 0 ? 'Healthy' : 'Degraded',
      detail: 'Local atomic write + rolling backup + timestamped snapshots in data/backups/',
    },
    {
      id: 'whatsapp-handoff',
      name: 'Customer WhatsApp Order Handoff (wa.me)',
      configured: Boolean(db.deliveryConfig.whatsappNumber),
      enabled: true,
      statusLabel: db.deliveryConfig.whatsappNumber ? 'Healthy' : 'Not configured',
      detail: `Configured destination ${db.deliveryConfig.whatsappNumber || 'unset'}`,
    },
    {
      id: 'open-meteo',
      name: 'Open-Meteo Lilongwe Forecast Feed',
      configured: true,
      enabled: flags?.openMeteoWeather !== false,
      statusLabel: flags?.openMeteoWeather === false ? 'Paused' : 'Healthy',
      detail:
        flags?.openMeteoWeather === false
          ? 'Paused via Platform Control kill switch'
          : 'Free weather feed queried on demand with offline graceful fallback',
    },
    {
      id: 'gemini-api',
      name: 'Gemini Executive Grounded Analyst',
      configured: geminiConfigured,
      enabled: flags?.geminiAnalyst !== false,
      statusLabel:
        flags?.geminiAnalyst === false
          ? 'Paused'
          : geminiConfigured
            ? 'Healthy'
            : 'Not configured',
      detail: geminiConfigured
        ? 'GEMINI_API_KEY present server-side'
        : 'Not configured (GEMINI_API_KEY unset — deterministic analyst remains active)',
    },
    {
      id: 'resend-email',
      name: 'Resend Operator Email Alerts',
      configured: resendConfigured,
      enabled: Boolean(db.alertNotificationConfig?.emailEnabled),
      statusLabel: resendConfigured
        ? db.alertNotificationConfig?.emailEnabled
          ? 'Healthy'
          : 'Paused'
        : 'Not configured',
      detail: resendConfigured
        ? 'RESEND_API_KEY and ALERT_EMAIL_FROM configured'
        : 'Not configured (RESEND_API_KEY / ALERT_EMAIL_FROM unset — in-console alert inbox active)',
    },
    {
      id: 'whatsapp-cloud',
      name: 'WhatsApp Cloud API (Optional Automation)',
      configured: waCloudConfigured,
      enabled: Boolean(db.alertNotificationConfig?.whatsappEnabled),
      statusLabel: waCloudConfigured ? 'Healthy' : 'Not configured',
      detail: waCloudConfigured
        ? 'WHATSAPP_CLOUD_TOKEN configured'
        : 'Not configured (requires WHATSAPP_CLOUD_TOKEN & WHATSAPP_CLOUD_PHONE_ID)',
    },
  ];
}

export function evaluatePlatformHealthAndAlerts(db: StoreDatabase): {
  storage: ReturnType<typeof getDataStorageMetrics>;
  alertsRaised: OperatorAlert[];
} {
  const storage = getDataStorageMetrics();
  const alertsRaised: OperatorAlert[] = [];
  const now = Date.now();

  // 1. Validate store integrity
  const validationErrors = validateStoreDatabase(db);
  if (validationErrors.length > 0) {
    alertsRaised.push(
      raiseOperatorAlert(db, {
        dedupeKey: 'store-validation-error',
        severity: 'critical',
        service: 'json-persistence',
        title: 'Store Schema Validation Issue',
        diagnosis: validationErrors.join('; '),
        recommendedAction: 'Verify store integrity and restore latest verified backup if needed.',
      }).alert
    );
  }

  // 2. Check backup age policy
  const maxAgeMs = Math.max(1, db.backupPolicy?.maxBackupAgeHours ?? 24) * 3_600_000;
  const latestValid = (db.backupRecords || []).find((b) => b.integrityStatus === 'valid');
  if (!latestValid) {
    alertsRaised.push(
      raiseOperatorAlert(db, {
        dedupeKey: 'backup-missing',
        severity: 'warning',
        service: 'backup-pipeline',
        title: 'No Verified Timestamped Backup Recorded',
        diagnosis: 'No valid snapshot currently exists in data/backups/.',
        recommendedAction: 'Run "Create Verified Backup" in Platform Control or run the backup job.',
      }).alert
    );
  } else {
    const ageMs = now - (Date.parse(latestValid.createdAt) || 0);
    if (ageMs > maxAgeMs) {
      alertsRaised.push(
        raiseOperatorAlert(db, {
          dedupeKey: 'backup-age-exceeded',
          severity: 'warning',
          service: 'backup-pipeline',
          title: 'Backup Age Exceeds Policy',
          diagnosis: `Latest valid backup is ${Math.round(ageMs / 3_600_000)}h old (limit: ${db.backupPolicy?.maxBackupAgeHours ?? 24}h).`,
          recommendedAction: 'Trigger an automated backup snapshot and verify scheduler status.',
        }).alert
      );
    }
  }

  // 3. Storage threshold check
  const limitBytes = (db.backupPolicy?.storageSoftLimitMb ?? 50) * 1024 * 1024;
  if (storage.totalBytes >= limitBytes * 0.85) {
    alertsRaised.push(
      raiseOperatorAlert(db, {
        dedupeKey: 'storage-soft-limit',
        severity: storage.totalBytes >= limitBytes ? 'critical' : 'warning',
        service: 'storage-monitor',
        title: 'Data Storage Approaching Soft Limit',
        diagnosis: `Data directory uses ${(storage.totalBytes / (1024 * 1024)).toFixed(2)} MB of ${db.backupPolicy?.storageSoftLimitMb ?? 50} MB limit.`,
        recommendedAction: 'Review backup retention count or prune stale temporary uploads.',
      }).alert
    );
  }

  // 4. Dead-letter scheduler jobs
  for (const job of db.schedulerJobs || []) {
    if (job.lastStatus === 'dead_letter') {
      alertsRaised.push(
        raiseOperatorAlert(db, {
          dedupeKey: `job-dead-letter-${job.jobId}`,
          severity: 'critical',
          service: 'scheduler',
          title: `Scheduled Job Entered Dead-Letter State: ${job.name}`,
          diagnosis: job.lastError || 'Job exceeded maximum consecutive retry limit.',
          recommendedAction: 'Inspect error details and trigger manual retry from THE ROOM.',
        }).alert
      );
    }
  }

  // 5. Recent auth failures spike (last 15 min)
  const fifteenMinAgo = now - 15 * 60_000;
  const recentAuthFailures = db.auditLogs.filter(
    (l) => l.action === 'login_failed' && (Date.parse(l.createdAt) || 0) >= fifteenMinAgo
  );
  if (recentAuthFailures.length >= 5) {
    alertsRaised.push(
      raiseOperatorAlert(db, {
        dedupeKey: 'auth-failure-spike',
        severity: 'warning',
        service: 'auth-security',
        title: 'Elevated Failed Authentication Attempts',
        diagnosis: `${recentAuthFailures.length} rejected login attempts recorded in the past 15 minutes.`,
        recommendedAction: 'Review Access & Accountability logs and verify active sessions.',
      }).alert
    );
  }

  // 6. Auto-clear maintenance window if configured & safe
  if (db.maintenanceConfig?.enabled && db.maintenanceConfig.autoClearAt) {
    const clearMs = Date.parse(db.maintenanceConfig.autoClearAt);
    if (Number.isFinite(clearMs) && clearMs <= now && validationErrors.length === 0) {
      db.maintenanceConfig.enabled = false;
      db.maintenanceConfig.autoClearAt = '';
      db.maintenanceConfig.updatedAt = nowIso();
      db.maintenanceConfig.updatedBy = 'Maintenance Auto-Clear';
    }
  }

  return { storage, alertsRaised };
}

export function runScheduledJob(
  db: StoreDatabase,
  jobId: string,
  options?: { dryRun?: boolean; backupsDir?: string }
): { ok: boolean; job: SchedulerJobState | null; summary: string; dryRun: boolean } {
  const job = (db.schedulerJobs || []).find((j) => j.jobId === jobId) || null;
  if (!job) {
    return { ok: false, job: null, summary: 'Scheduler job not found.', dryRun: Boolean(options?.dryRun) };
  }

  const timestamp = nowIso();
  const dryRun = Boolean(options?.dryRun);
  job.lastRunAt = timestamp;
  job.runsCount += 1;

  try {
    let summary = '';
    if (jobId === 'backup_snapshot') {
      if (dryRun) {
        summary = `Dry run: Store valid (${db.products.length} products, ${db.orders.length} orders) — snapshot ready.`;
      } else {
        const bak = createTimestampedBackup(db, {
          reason: 'Scheduled automated backup',
          createdBy: 'Scheduler (backup_snapshot)',
          backupsDir: options?.backupsDir,
        });
        summary = `Created verified snapshot ${bak.fileName} (${Math.round(bak.sizeBytes / 1024)} KB).`;
      }
    } else if (jobId === 'backup_verify') {
      const target = (db.backupRecords || []).find((b) => b.integrityStatus === 'valid');
      if (!target) {
        summary = 'No backup snapshot available to verify yet.';
      } else if (dryRun) {
        summary = `Dry run: Would staging-test backup ${target.fileName}.`;
      } else {
        const res = testBackupRestoreInStaging(db, target.id, options?.backupsDir);
        if (!res.ok) throw new Error(res.error || 'Backup restore verification failed');
        summary = `Staging restore verified for ${target.fileName} (${res.stagedCounts?.orders ?? 0} orders).`;
      }
    } else if (jobId === 'post_delivery_reviews') {
      const threeDaysMs = 3 * 86_400_000;
      const nowMs = Date.now();
      const queue = (db.reviewQueue ??= []);
      const existingOrderIds = new Set(queue.map((q) => q.orderId));
      let added = 0;
      let suppressed = 0;
      for (const order of db.orders) {
        if (order.status !== 'delivered' || !order.deliveredAt) continue;
        if (existingOrderIds.has(order.id)) continue;
        const phoneKey = order.customerPhone.replace(/\D/g, '').slice(-9);
        const hasComplaint = db.enquiries.some(
          (e) =>
            e.type === 'customer_support' &&
            e.status !== 'archived' &&
            e.status !== 'resolved' as string &&
            e.phone.replace(/\D/g, '').slice(-9) === phoneKey
        );
        const consent = (db.customerConsents || []).find((c) => c.phoneKey.endsWith(phoneKey));
        const optedOut = consent ? !consent.marketingOptIn : false;
        const eligibleAfter = new Date(Date.parse(order.deliveredAt) + threeDaysMs).toISOString();
        const isReady = Date.parse(eligibleAfter) <= nowMs;
        if (!dryRun) {
          queue.unshift({
            id: `revq-${crypto.randomUUID()}`,
            orderId: order.id,
            orderReference: order.reference,
            phoneKey,
            customerName: order.customerName,
            deliveredAt: order.deliveredAt,
            eligibleAfter,
            status: hasComplaint
              ? 'suppressed_complaint'
              : optedOut
                ? 'suppressed_opt_out'
                : isReady
                  ? 'ready'
                  : 'scheduled',
            suppressedReason: hasComplaint
              ? 'Open customer support enquiry present'
              : optedOut
                ? 'Customer opted out of follow-ups'
                : undefined,
            createdAt: timestamp,
          });
        }
        if (hasComplaint || optedOut) suppressed += 1;
        else added += 1;
      }
      summary = `${dryRun ? 'Dry run: ' : ''}Evaluated delivered orders — ${added} queued/ready, ${suppressed} suppressed by complaint/opt-out guard.`;
    } else if (jobId === 'loyalty_expiry') {
      const nowMs = Date.now();
      let expiredCount = 0;
      const entries = (db.loyaltyEntries ??= []);
      const alreadyExpiredIds = new Set(entries.filter((e) => e.kind === 'expired').map((e) => e.orderId));
      for (const e of entries) {
        if (e.kind === 'earned' && Date.parse(e.expiresAt) < nowMs && !alreadyExpiredIds.has(e.id)) {
          expiredCount += 1;
          if (!dryRun) {
            entries.push({
              id: `loy-exp-${crypto.randomUUID()}`,
              phoneKey: e.phoneKey,
              orderId: e.id,
              points: -Math.abs(e.points),
              kind: 'expired',
              note: `Points expired after ${db.loyaltyRules?.expiryDays ?? 180} days`,
              expiresAt: e.expiresAt,
              createdAt: timestamp,
            });
          }
        }
      }
      summary = `${dryRun ? 'Dry run: ' : ''}Checked ${entries.length} loyalty entries; ${expiredCount} expired entry(ies) processed idempotently.`;
    } else if (jobId === 'stock_demand_check') {
      const lowStock = db.products.filter(
        (p) => p.published && p.stockQuantity !== null && p.stockQuantity > 0 && p.stockQuantity <= 5
      ).length;
      const outStock = db.products.filter((p) => p.published && p.availability === 'out_of_stock').length;
      summary = `Scanned ${db.products.length} products: ${lowStock} verified low-stock, ${outStock} out-of-stock.`;
    } else if (jobId === 'campaign_eval') {
      const today = timestamp.slice(0, 10);
      let autoExpired = 0;
      for (const c of db.campaigns) {
        if (c.active && c.endDate && c.endDate < today) {
          autoExpired += 1;
          if (!dryRun) {
            c.active = false;
            c.updatedAt = timestamp;
          }
        }
      }
      summary = `${dryRun ? 'Dry run: ' : ''}Checked ${db.campaigns.length} campaign(s), expired ${autoExpired} past endDate.`;
    } else if (jobId === 'daily_briefing') {
      const activeOrders = db.orders.filter((o) => o.status !== 'cancelled').length;
      summary = `Briefing computed over ${activeOrders} verified non-cancelled orders & ${db.enquiries.length} enquiries.`;
    } else if (jobId === 'reorder_scan') {
      const counts = new Map<string, number>();
      for (const o of db.orders.filter((x) => x.status !== 'cancelled')) {
        const k = o.customerPhone.replace(/\D/g, '').slice(-9);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      const repeatCount = Array.from(counts.values()).filter((c) => c >= 2).length;
      summary = `Scanned ${counts.size} customers; ${repeatCount} repeat customer(s) eligible for cadence check.`;
    } else {
      // nightly_health
      const { storage, alertsRaised } = evaluatePlatformHealthAndAlerts(db);
      summary = `Health scan complete: ${(storage.totalBytes / 1024).toFixed(1)} KB used, ${alertsRaised.length} active check(s).`;
    }

    job.lastStatus = 'ok';
    job.lastSuccessAt = timestamp;
    job.consecutiveFailures = 0;
    job.lastError = null;
    job.lastSummary = summary;
    return { ok: true, job, summary, dryRun };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Scheduled job execution failed';
    job.consecutiveFailures += 1;
    job.lastError = msg;
    job.lastStatus = job.consecutiveFailures >= job.maxRetries ? 'dead_letter' : 'error';
    job.lastSummary = `Failed (${job.consecutiveFailures}/${job.maxRetries}): ${msg}`;
    if (job.lastStatus === 'dead_letter') {
      raiseOperatorAlert(db, {
        dedupeKey: `job-dead-letter-${job.jobId}`,
        severity: 'critical',
        service: 'scheduler',
        title: `Scheduled Job Entered Dead-Letter State: ${job.name}`,
        diagnosis: msg,
        recommendedAction: 'Review job error and retry manually in THE ROOM.',
      });
    }
    return { ok: false, job, summary: msg, dryRun };
  }
}

export function tickDueSchedulerJobs(db: StoreDatabase): { ranJobIds: string[] } {
  const now = Date.now();
  const ranJobIds: string[] = [];
  for (const job of db.schedulerJobs || []) {
    if (!job.enabled || job.lastStatus === 'dead_letter') continue;
    const lastMs = job.lastRunAt ? Date.parse(job.lastRunAt) : 0;
    const intervalMs = Math.max(15, job.intervalMinutes) * 60_000;
    if (!lastMs || now - lastMs >= intervalMs) {
      const res = runScheduledJob(db, job.jobId);
      if (res.ok) ranJobIds.push(job.jobId);
    }
  }
  return { ranJobIds };
}

export function buildMonthlyServiceReport(db: StoreDatabase, periodDays = 30) {
  const generatedAt = nowIso();
  const cutoffMs = Date.now() - periodDays * 86_400_000;
  const storage = getDataStorageMetrics();

  const heartbeats = (db.uptimeHeartbeats || []).filter((h) => (Date.parse(h.timestamp) || 0) >= cutoffMs);
  const okBeats = heartbeats.filter((h) => h.ok).length;
  const uptimePct =
    heartbeats.length > 0 ? Number(((okBeats / heartbeats.length) * 100).toFixed(2)) : null;

  const periodOrders = db.orders.filter(
    (o) => o.status !== 'cancelled' && (Date.parse(o.createdAt) || 0) >= cutoffMs
  );
  const periodReleases = (db.releases || []).filter((r) => (Date.parse(r.createdAt) || 0) >= cutoffMs);
  const periodIncidents = (db.incidents || []).filter((i) => (Date.parse(i.createdAt) || 0) >= cutoffMs);
  const verifiedBackups = (db.backupRecords || []).filter((b) => b.integrityStatus === 'valid');
  const testedBackups = verifiedBackups.filter((b) => b.lastRestoreTestStatus === 'passed');

  const workLogs = (db.operatorTasks || []).filter((t) => (Date.parse(t.updatedAt) || 0) >= cutoffMs);
  const hoursLogged = workLogs.reduce((sum, t) => sum + (t.hoursLogged || 0), 0);

  return {
    generatedAt,
    periodDays,
    serviceContract: db.serviceContract,
    availability: {
      heartbeatSampleCount: heartbeats.length,
      uptimePct,
      note:
        heartbeats.length === 0
          ? 'Not enough data yet (uptime heartbeats accrue while server runs)'
          : `Measured across ${heartbeats.length} server heartbeat checks`,
    },
    backups: {
      totalSnapshots: (db.backupRecords || []).length,
      validSnapshots: verifiedBackups.length,
      restoreTestedCount: testedBackups.length,
      latestBackupAt: verifiedBackups[0]?.createdAt || null,
      latestRestoreTestAt: testedBackups[0]?.lastRestoreTestAt || null,
    },
    commerceObserved: {
      nonCancelledOrdersInPeriod: periodOrders.length,
      grossRevenueMwk: periodOrders.reduce((s, o) => s + o.totalMwk, 0),
      activePublishedProducts: db.products.filter((p) => p.published).length,
      activeAnalyticsEvents: db.analyticsEvents.length,
    },
    releasesAndMaintenance: {
      releasesCount: periodReleases.length,
      releases: periodReleases.slice(0, 10),
      incidentsCount: periodIncidents.length,
      openIncidentsCount: periodIncidents.filter((i) => i.status !== 'resolved').length,
      tasksCompleted: workLogs.filter((t) => t.status === 'done').length,
      hoursLogged: Number(hoursLogged.toFixed(1)),
    },
    experimentsAndGrowth: {
      activeGrowthModulesCount: (db.growthModules || []).filter((m) => m.enabled && !m.killSwitchTripped).length,
      experimentsCount: (db.experiments || []).length,
      eventsRecorded: (db.experimentEvents || []).length,
    },
    storage: {
      totalMb: Number((storage.totalBytes / (1024 * 1024)).toFixed(3)),
      softLimitMb: db.backupPolicy?.storageSoftLimitMb ?? 50,
    },
    recommendedNextWork: (db.operatorTasks || [])
      .filter((t) => t.status !== 'done')
      .slice(0, 5)
      .map((t) => ({ id: t.id, title: t.title, priority: t.priority, kind: t.kind })),
  };
}

function listAvailableGalleryAssets(): string[] {
  const assetsDir = path.resolve(process.cwd(), 'public', 'assets', 'aistudio');
  if (!fs.existsSync(assetsDir)) return [];
  try {
    return fs
      .readdirSync(assetsDir)
      .filter((f) => /\.(jpg|jpeg|png)$/i.test(f))
      .sort()
      .map((f) => `/assets/aistudio/${f}`);
  } catch {
    return [];
  }
}

function isProductImagePresentOnDisk(imageUrl: string): boolean {
  const clean = (imageUrl || '').trim();
  if (!clean) return false;
  if (/^https?:\/\//i.test(clean) || clean.startsWith('data:')) return true;
  if (clean.startsWith('/assets/')) {
    const rel = clean.replace(/^\/+/, '');
    const p = path.resolve(process.cwd(), 'public', rel);
    return p.startsWith(path.resolve(process.cwd(), 'public') + path.sep) && fs.existsSync(p);
  }
  if (clean.startsWith('/uploads/')) {
    const dataDir = process.env.TRIPLEF_DATA_DIR
      ? path.resolve(process.env.TRIPLEF_DATA_DIR)
      : path.resolve(process.cwd(), 'data');
    const uploadsDir = path.join(dataDir, 'uploads');
    const target = path.resolve(uploadsDir, path.basename(clean));
    return target.startsWith(uploadsDir + path.sep) && fs.existsSync(target);
  }
  return false;
}

export function buildRoomDiagnostics(
  db: StoreDatabase,
  previousVisitAt?: string
) {
  const nowMs = Date.now();
  const availableGalleryAssets = listAvailableGalleryAssets();
  const categoryNameMap = new Map(db.categories.map((c) => [c.id, c.name]));

  const catalogueItems = db.products.map((p) => {
    const imageMissing = !isProductImagePresentOnDisk(p.imageUrl);
    return {
      id: p.id,
      name: p.name,
      categoryId: p.categoryId,
      categoryName: categoryNameMap.get(p.categoryId) || p.categoryId,
      priceMwk: p.priceMwk,
      unit: p.unit,
      availability: p.availability,
      stockQuantity: p.stockQuantity,
      published: p.published,
      imageUrl: p.imageUrl,
      imageMissing,
    };
  });

  const brokenImagesCount = catalogueItems.filter((p) => p.imageMissing).length;
  const unpublishedCount = catalogueItems.filter((p) => !p.published).length;
  const outOfStockCount = catalogueItems.filter(
    (p) => p.published && p.availability === 'out_of_stock'
  ).length;

  const nonCancelled = db.orders.filter((o) => o.status !== 'cancelled');
  const pendingUnconfirmed = nonCancelled.filter((o) => o.status === 'pending');
  const stuckWhatsapp = nonCancelled.filter((o) => {
    if (o.status !== 'pending') return false;
    const stage = o.handoffStage || 'prepared';
    if (stage !== 'prepared' && stage !== 'whatsapp_opened') return false;
    const ageMin = (nowMs - (Date.parse(o.createdAt) || nowMs)) / 60_000;
    return stage === 'whatsapp_opened' || ageMin >= 30;
  });

  const recentOrders = db.orders.slice(0, 15).map((o) => ({
    id: o.id,
    reference: o.reference,
    customerName: o.customerName,
    deliveryAreaName: o.deliveryAreaName,
    totalMwk: o.totalMwk,
    status: o.status,
    handoffStage: o.handoffStage || 'prepared',
    createdAt: o.createdAt,
    ageMinutes: Math.max(0, Math.round((nowMs - (Date.parse(o.createdAt) || nowMs)) / 60_000)),
  }));

  const prevMs = previousVisitAt ? Date.parse(previousVisitAt) || 0 : 0;
  const sincePredicate = (iso?: string | null) =>
    prevMs > 0 ? Boolean(iso && (Date.parse(iso) || 0) > prevMs) : false;

  const recentAuditLogs = prevMs
    ? db.auditLogs.filter((l) => sincePredicate(l.createdAt))
    : db.auditLogs.slice(0, 5);

  const changesSinceLastVisit = {
    previousVisitAt: previousVisitAt || null,
    isFirstRecordedVisit: !previousVisitAt,
    newOrdersCount: prevMs ? db.orders.filter((o) => sincePredicate(o.createdAt)).length : db.orders.length,
    newEnquiriesCount: prevMs ? db.enquiries.filter((e) => sincePredicate(e.createdAt)).length : db.enquiries.length,
    newErrorsCount: prevMs
      ? (db.systemErrorLogs || []).filter((e) => sincePredicate(e.timestamp)).length
      : (db.systemErrorLogs || []).length,
    newAlertsCount: prevMs
      ? (db.operatorAlerts || []).filter((a) => sincePredicate(a.firstSeenAt)).length
      : (db.operatorAlerts || []).filter((a) => !a.resolvedAt).length,
    newAuditCount: prevMs ? recentAuditLogs.length : db.auditLogs.length,
    recentAuditSummaries: recentAuditLogs.slice(0, 5).map((l) => ({
      id: l.id,
      action: l.action,
      actorName: l.actorName,
      summary: l.summary,
      createdAt: l.createdAt,
    })),
  };

  const priorityActions: {
    id: string;
    severity: 'critical' | 'warning' | 'info';
    title: string;
    detail: string;
    targetSection: string;
  }[] = [];

  const schemaErrors = validateStoreDatabase(db);
  if (schemaErrors.length > 0) {
    priorityActions.push({
      id: 'prio-schema',
      severity: 'critical',
      title: 'Repair store schema validation errors',
      detail: schemaErrors[0],
      targetSection: 'platform',
    });
  }
  const openAlerts = (db.operatorAlerts || []).filter((a) => !a.resolvedAt);
  if (openAlerts.length > 0) {
    priorityActions.push({
      id: 'prio-alerts',
      severity: openAlerts.some((a) => a.severity === 'critical') ? 'critical' : 'warning',
      title: `Review ${openAlerts.length} open system alert(s)`,
      detail: openAlerts[0].title,
      targetSection: 'platform',
    });
  }
  if ((db.backupRecords || []).filter((b) => b.integrityStatus === 'valid').length === 0) {
    priorityActions.push({
      id: 'prio-backup',
      severity: 'warning',
      title: 'Create & verify initial snapshot backup',
      detail: 'No verified timestamped backup exists in data/backups/ yet.',
      targetSection: 'platform',
    });
  }
  if (brokenImagesCount > 0) {
    priorityActions.push({
      id: 'prio-images',
      severity: 'warning',
      title: `Repair ${brokenImagesCount} missing product image reference(s)`,
      detail: 'Map affected products to existing /assets/aistudio/* photos in In-Room Catalogue.',
      targetSection: 'platform',
    });
  }
  if (stuckWhatsapp.length > 0) {
    priorityActions.push({
      id: 'prio-whatsapp',
      severity: 'warning',
      title: `Follow up ${stuckWhatsapp.length} unconfirmed WhatsApp order handoff(s)`,
      detail: `Latest: ${stuckWhatsapp[0].reference} (${stuckWhatsapp[0].customerName})`,
      targetSection: 'telemetry',
    });
  }
  if (db.serviceContract?.serviceStatus === 'notice_period' || db.serviceContract?.serviceStatus === 'grace_period') {
    priorityActions.push({
      id: 'prio-contract',
      severity: 'warning',
      title: `Service contract in ${db.serviceContract.serviceStatus.replace('_', ' ')}`,
      detail: `Outstanding balance: MWK ${(db.serviceContract.outstandingBalanceMwk || 0).toLocaleString()}`,
      targetSection: 'workbench',
    });
  }
  if (priorityActions.length === 0) {
    priorityActions.push({
      id: 'prio-nominal',
      severity: 'info',
      title: 'All core subsystems nominal',
      detail: `${catalogueItems.filter((p) => p.published).length} published products · ${pendingUnconfirmed.length} pending order(s) · verified backups present.`,
      targetSection: 'command',
    });
  }

  return {
    catalogueDiagnostics: {
      totalProducts: catalogueItems.length,
      publishedCount: catalogueItems.length - unpublishedCount,
      unpublishedCount,
      outOfStockCount,
      brokenImagesCount,
      availableGalleryAssets,
      products: catalogueItems,
    },
    orderDiagnostics: {
      totalOrders: db.orders.length,
      pendingUnconfirmedCount: pendingUnconfirmed.length,
      whatsappOpenedStuckCount: stuckWhatsapp.length,
      cancelledCount: db.orders.filter((o) => o.status === 'cancelled').length,
      recentOrders,
    },
    changesSinceLastVisit,
    topPriorityActions: priorityActions.slice(0, 3),
  };
}

export async function analyzeWithRoomCopilot(
  db: StoreDatabase,
  rawQuestion: string
): Promise<RoomCopilotAnalysisResponse> {
  const question = (rawQuestion || 'Give me a platform health check and top priority actions.').trim().slice(0, 500);
  const q = question.toLowerCase();
  const diag = buildRoomDiagnostics(db, db.operatorSecurity?.lastOperatorVisitAt);
  const openAlerts = (db.operatorAlerts || []).filter((a) => !a.resolvedAt);
  const recentErrors = (db.systemErrorLogs || []).slice(0, 8);
  const validBackups = (db.backupRecords || []).filter((b) => b.integrityStatus === 'valid');
  const testedBackups = validBackups.filter((b) => b.lastRestoreTestStatus === 'passed');
  const flags = db.featureFlags!;
  const maint = db.maintenanceConfig!;
  const contract = db.serviceContract!;

  let summary = '';
  const diagnostics: string[] = [];
  const recommendedActions: string[] = [];
  let draftOutput: RoomCopilotAnalysisResponse['draftOutput'];
  let proposedAction: RoomCopilotProposedAction | null = null;

  if (q.includes('change') || q.includes('since') || q.includes('visit') || q.includes('brief')) {
    const ch = diag.changesSinceLastVisit;
    summary = ch.previousVisitAt
      ? `Since your previous visit (${ch.previousVisitAt.slice(0, 16).replace('T', ' ')} UTC): ${ch.newOrdersCount} new order(s), ${ch.newErrorsCount} new error(s), ${ch.newAlertsCount} new alert(s), and ${ch.newAuditCount} audit log event(s).`
      : `First recorded visit snapshot: ${db.orders.length} total order(s), ${openAlerts.length} open alert(s), ${recentErrors.length} error log entry(ies), and ${validBackups.length} verified backup snapshot(s).`;
    diagnostics.push(
      `Published shop products: ${diag.catalogueDiagnostics.publishedCount}/${diag.catalogueDiagnostics.totalProducts} (${diag.catalogueDiagnostics.brokenImagesCount} missing photo ref).`,
      `Pending unconfirmed orders: ${diag.orderDiagnostics.pendingUnconfirmedCount} (${diag.orderDiagnostics.whatsappOpenedStuckCount} WhatsApp handoff awaiting follow-up).`,
      `Maintenance: ${maint.enabled ? `ENABLED (${maint.mode})` : 'OFF'} · Read-Only Mode: ${flags.readOnlyMode ? 'ON' : 'OFF'}.`
    );
    for (const p of diag.topPriorityActions) {
      recommendedActions.push(`${p.title} — ${p.detail}`);
    }
  } else if (q.includes('backup') || q.includes('restore') || q.includes('snapshot')) {
    summary = validBackups.length > 0
      ? `${validBackups.length} valid snapshot(s) exist (${testedBackups.length} staging restore-tested). Latest: ${validBackups[0].fileName}.`
      : 'No valid timestamped backup snapshot exists yet in data/backups/. Creating one now is recommended.';
    diagnostics.push(
      `Retention policy: keep ${db.backupPolicy?.retentionCount ?? 15} snapshots, max age ${db.backupPolicy?.maxBackupAgeHours ?? 24}h.`
    );
    recommendedActions.push('Create a verified snapshot now and run Staging Restore Dry-Run.');
    proposedAction = {
      actionId: `prop-${crypto.randomUUID()}`,
      actionType: 'create_backup',
      label: 'Create Verified Snapshot Now',
      summary: 'Write a new SHA-256 checksummed snapshot of data/store.json to data/backups/.',
      params: { reason: 'Copilot verified snapshot request' },
      beforeState: { validBackupsCount: validBackups.length, latestFile: validBackups[0]?.fileName || 'none' },
      afterState: { validBackupsCount: validBackups.length + 1, action: 'new verified SHA-256 snapshot' },
      requiresConfirmation: true,
    };
  } else if (q.includes('read-only') || q.includes('readonly') || q.includes('read only')) {
    const nextVal = !flags.readOnlyMode;
    summary = `Storefront Read-Only Mode is currently ${flags.readOnlyMode ? 'ENABLED (checkouts blocked)' : 'DISABLED (normal ordering active)'}.`;
    diagnostics.push(
      `Browsing & basket stay available while readOnlyMode is true; write routes return HTTP 503.`,
      `Maintenance mode is ${maint.enabled ? 'ENABLED' : 'DISABLED'}.`
    );
    recommendedActions.push(
      nextVal
        ? 'Confirm below if you want to enable Read-Only Safety Mode temporarily.'
        : 'Confirm below to clear Read-Only Mode and reopen customer checkout.'
    );
    proposedAction = {
      actionId: `prop-${crypto.randomUUID()}`,
      actionType: 'toggle_feature_flag',
      label: nextVal ? 'Enable Read-Only Mode' : 'Disable Read-Only Mode',
      summary: nextVal
        ? 'Switch featureFlags.readOnlyMode to true (pauses storefront writes safely).'
        : 'Switch featureFlags.readOnlyMode to false (restores normal storefront writes).',
      params: { flagKey: 'readOnlyMode', value: nextVal },
      beforeState: { readOnlyMode: flags.readOnlyMode },
      afterState: { readOnlyMode: nextVal },
      requiresConfirmation: true,
    };
  } else if (q.includes('maint') || q.includes('pause') || q.includes('notice')) {
    const nextMaint = !maint.enabled;
    summary = maint.enabled
      ? `Maintenance mode is ACTIVE (${maint.mode}): "${maint.message}".`
      : 'Storefront maintenance mode is currently OFF; customers can browse and place orders normally.';
    diagnostics.push(
      `Public GET /api/storefront remains readable even during maintenance so the storefront never shows a broken shell.`
    );
    draftOutput = {
      title: 'Calm Customer Maintenance Notice Draft',
      body: 'Triple F Farm Shop is briefly updating weekly harvest availability. You can keep browsing produce, and ordering will resume shortly. Need help right away? Message +265 984 892 224 on WhatsApp.',
    };
    recommendedActions.push(
      nextMaint
        ? 'Review notice draft and confirm below to activate Maintenance Mode safely.'
        : 'Confirm below to restore normal checkout ordering.'
    );
    proposedAction = {
      actionId: `prop-${crypto.randomUUID()}`,
      actionType: 'update_maintenance',
      label: nextMaint ? 'Enable Maintenance Mode' : 'Clear Maintenance Mode',
      summary: nextMaint
        ? 'Enable scheduled maintenance banner on storefront checkout routes.'
        : 'Disable maintenance banner and re-enable storefront checkout.',
      params: {
        enabled: nextMaint,
        mode: 'scheduled',
        message: draftOutput.body,
      },
      beforeState: { enabled: maint.enabled, message: maint.message },
      afterState: { enabled: nextMaint, message: draftOutput.body },
      requiresConfirmation: true,
    };
  } else if (q.includes('error') || q.includes('alert') || q.includes('log') || q.includes('500')) {
    summary =
      recentErrors.length === 0 && openAlerts.length === 0
        ? 'No recent 500 server errors or unresolved system alerts are recorded.'
        : `Found ${recentErrors.length} recent error log(s) and ${openAlerts.length} open alert(s).`;
    if (recentErrors.length > 0) {
      for (const err of recentErrors.slice(0, 4)) {
        diagnostics.push(`[${err.statusCode}] ${err.method} ${err.route}: ${err.message}`);
      }
    }
    if (openAlerts.length > 0) {
      for (const al of openAlerts.slice(0, 4)) {
        diagnostics.push(`[${al.severity.toUpperCase()}] ${al.title} (${al.count}x) — ${al.diagnosis}`);
      }
      const unacked = openAlerts.filter((a) => !a.acknowledgedAt).length;
      if (unacked > 0) {
        proposedAction = {
          actionId: `prop-${crypto.randomUUID()}`,
          actionType: 'acknowledge_all_alerts',
          label: `Acknowledge ${unacked} Open Alert(s)`,
          summary: 'Mark currently open alerts as acknowledged by operator after review.',
          params: {},
          beforeState: { unacknowledgedAlerts: unacked },
          afterState: { unacknowledgedAlerts: 0 },
          requiresConfirmation: true,
        };
      }
    }
    recommendedActions.push('Verify store schema integrity and clear resolved operational alerts.');
  } else if (q.includes('order') || q.includes('whatsapp') || q.includes('handoff') || q.includes('stuck')) {
    const od = diag.orderDiagnostics;
    summary = `${od.totalOrders} total order(s), ${od.pendingUnconfirmedCount} unconfirmed pending, and ${od.whatsappOpenedStuckCount} WhatsApp handoff(s) needing follow-up.`;
    for (const o of od.recentOrders.slice(0, 5)) {
      diagnostics.push(`${o.reference} · ${o.customerName} · MWK ${o.totalMwk.toLocaleString()} · status=${o.status} · handoff=${o.handoffStage}`);
    }
    recommendedActions.push('Review unconfirmed WhatsApp handoffs in Order Diagnostics or Ueli’s Bestellungen queue.');
  } else if (q.includes('image') || q.includes('photo') || q.includes('catalogue') || q.includes('product')) {
    const cd = diag.catalogueDiagnostics;
    summary = `${cd.publishedCount} published products (${cd.outOfStockCount} out of stock, ${cd.brokenImagesCount} missing local image file). ${cd.availableGalleryAssets.length} verified photo files available in /assets/aistudio/.`;
    const brokenList = cd.products.filter((p) => p.imageMissing);
    if (brokenList.length > 0) {
      diagnostics.push(...brokenList.map((p) => `Missing photo on ${p.name} (${p.id}): ${p.imageUrl}`));
      recommendedActions.push('Use In-Room Catalogue Quick Control to map broken product photos to available /assets/aistudio/* files.');
    } else {
      diagnostics.push('Every product references an existing verified photo file.');
      recommendedActions.push('Run stock-demand scheduler check or edit availability in Platform Control.');
    }
  } else if (q.includes('contract') || q.includes('payment') || q.includes('report')) {
    const report = buildMonthlyServiceReport(db, 30);
    summary = `Service status: ${contract.serviceStatus}. Outstanding balance: MWK ${(contract.outstandingBalanceMwk || 0).toLocaleString()} (received MWK ${(contract.paymentReceivedMwk || 0).toLocaleString()}).`;
    diagnostics.push(
      `30d commerce: ${report.commerceObserved.nonCancelledOrdersInPeriod} non-cancelled order(s), MWK ${report.commerceObserved.grossRevenueMwk.toLocaleString()} gross.`,
      `Backups: ${report.backups.validSnapshots} valid snapshot(s), ${report.backups.restoreTestedCount} restore-tested.`,
      `Heartbeat availability: ${report.availability.uptimePct !== null ? `${report.availability.uptimePct}%` : 'collecting samples'}.`
    );
    draftOutput = {
      title: `Monthly Service Brief — ${contract.billingPeriodLabel || 'Current Period'}`,
      body:
        `Triple F Farm Shop Operations Summary:\n` +
        `• Service Status: ${contract.serviceStatus.toUpperCase()} · Outstanding Balance: MWK ${(contract.outstandingBalanceMwk || 0).toLocaleString()}\n` +
        `• Orders (30d): ${report.commerceObserved.nonCancelledOrdersInPeriod} · Active Catalogue Items: ${report.commerceObserved.activePublishedProducts}\n` +
        `• Verified Backups: ${report.backups.validSnapshots} (${report.backups.restoreTestedCount} restore-tested)\n` +
        `• Incidents Open: ${report.releasesAndMaintenance.openIncidentsCount}`,
    };
    recommendedActions.push('Record received payments in Workbench → Service Agreement before any status transitions.');
  } else {
    summary = `Platform core health: store schema ${validateStoreDatabase(db).length === 0 ? 'VALID' : 'ERROR'}, ${diag.catalogueDiagnostics.publishedCount} live products, ${diag.orderDiagnostics.totalOrders} orders, ${openAlerts.length} open alerts, ${validBackups.length} valid backups.`;
    diagnostics.push(
      ...diag.topPriorityActions.map((p) => `[${p.severity.toUpperCase()}] ${p.title}: ${p.detail}`)
    );
    recommendedActions.push(
      'Ask Copilot to draft a maintenance notice, check stuck WhatsApp handoffs, inspect errors, or create a verified backup.'
    );
    if (validBackups.length === 0) {
      proposedAction = {
        actionId: `prop-${crypto.randomUUID()}`,
        actionType: 'create_backup',
        label: 'Create Initial Verified Snapshot',
        summary: 'Generate your baseline SHA-256 backup in data/backups/.',
        params: { reason: 'Copilot baseline protection' },
        beforeState: { validBackupsCount: 0 },
        afterState: { validBackupsCount: 1 },
        requiresConfirmation: true,
      };
    }
  }

  let mode: 'deterministic' | 'gemini' = 'deterministic';
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (apiKey && db.featureFlags?.geminiAnalyst !== false) {
    try {
      const { GoogleGenAI } = await import('@google/genai');
      const ai = new GoogleGenAI({ apiKey });
      const grounding = {
        question,
        deterministicSummary: summary,
        diagnostics,
        openAlertsCount: openAlerts.length,
        recentErrorsCount: recentErrors.length,
        orderDiagnostics: {
          total: diag.orderDiagnostics.totalOrders,
          pendingUnconfirmed: diag.orderDiagnostics.pendingUnconfirmedCount,
          stuckWhatsapp: diag.orderDiagnostics.whatsappOpenedStuckCount,
        },
        catalogue: {
          published: diag.catalogueDiagnostics.publishedCount,
          brokenImages: diag.catalogueDiagnostics.brokenImagesCount,
        },
        contractStatus: contract.serviceStatus,
      };
      const resp = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents:
          `Question: "${question}"\nLive Telemetry JSON:\n${JSON.stringify(grounding)}\n` +
          'Rewrite a crisp, factual 2-sentence engineering operator summary strictly using ONLY figures in this JSON.',
      });
      const text = resp.text?.trim();
      if (text && text.length >= 16 && text.length <= 500) {
        summary = text;
        mode = 'gemini';
      }
    } catch {
      // Deterministic grounded output remains authoritative when Gemini is unreachable or unconfigured
    }
  }

  return {
    generatedAt: nowIso(),
    mode,
    question,
    summary,
    diagnostics,
    recommendedActions,
    draftOutput,
    proposedAction,
  };
}
