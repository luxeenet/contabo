import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import { getDb, hashPassword, verifyPassword, writeAuditLog } from './db.mjs';
import { createRateLimiter, createSession, hashToken, requireAuth, requireRole } from './auth.mjs';
import {
  checkSonicPesaOrderStatus,
  createSonicPesaOrder,
  getSonicPesaConfigStatus,
  verifySonicPesaWebhookSignature,
} from './providers/sonicpesa.mjs';
import {
  checkDomainAvailability,
  getRegistrarConfigStatus,
  provisionDomainWithRegistrar,
} from './providers/registrar.mjs';
import { getHostingConfigStatus, provisionHostingAccount } from './providers/hosting.mjs';

export function createApp(customDbPath) {
  const db = getDb(customDbPath);
  const app = express();

  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });
  const paymentLimiter = createRateLimiter({ windowMs: 60_000, max: 20 });

  app.use(
    express.json({
      limit: '10mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    })
  );

  // -------------------- HEALTH & PROVIDERS --------------------
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      platform: 'Resellertz',
      currency: 'TZS',
      providers: {
        sonicpesa: getSonicPesaConfigStatus(),
        registrar: getRegistrarConfigStatus(),
        hosting: getHostingConfigStatus(),
      },
    });
  });

  // -------------------- PUBLIC CATALOG & DOMAIN SEARCH --------------------
  app.get('/api/public/catalog', (_req, res) => {
    const tlds = db
      .prepare('SELECT id, tld, wholesale_register_tzs, wholesale_renew_tzs, wholesale_transfer_tzs, min_retail_tzs FROM domain_tlds WHERE is_active = 1 ORDER BY id')
      .all();
    const plans = db
      .prepare('SELECT id, slug, name, description, cpu_cores, ram_gb, nvme_gb, bandwidth_tb, domains_limit, email_accounts, cpanel_included, wholesale_monthly_tzs FROM hosting_plans WHERE is_active = 1 ORDER BY wholesale_monthly_tzs')
      .all();
    res.json({ status: 'success', data: { tlds, plans } });
  });

  app.get('/api/domains/check', async (req, res) => {
    try {
      const domain = String(req.query.domain || '').trim().toLowerCase();
      if (!domain) {
        return res.status(400).json({ status: 'error', message: 'domain query parameter is required.' });
      }
      const result = await checkDomainAvailability(domain);
      res.json({ status: 'success', data: result });
    } catch (err) {
      res.status(400).json({ status: 'error', message: err.message || 'Invalid domain.' });
    }
  });

  // -------------------- WHITE-LABEL STOREFRONT (PUBLIC) --------------------
  app.get('/api/storefront/:slug', (req, res) => {
    const reseller = db
      .prepare(`
        SELECT id, business_name, slug, custom_domain, logo_url, primary_color, accent_color, support_email, support_phone, status
        FROM resellers
        WHERE slug = ? AND status = 'active'
      `)
      .get(req.params.slug);

    if (!reseller) {
      return res.status(404).json({ status: 'error', message: 'Reseller storefront not found.' });
    }

    const tlds = db
      .prepare(`
        SELECT dt.id, dt.tld,
               COALESCE(rdp.retail_register_tzs, dt.min_retail_tzs) AS retail_register_tzs,
               COALESCE(rdp.retail_renew_tzs, dt.min_retail_tzs) AS retail_renew_tzs,
               COALESCE(rdp.retail_transfer_tzs, dt.min_retail_tzs) AS retail_transfer_tzs
        FROM domain_tlds dt
        LEFT JOIN reseller_domain_prices rdp ON rdp.tld_id = dt.id AND rdp.reseller_id = ?
        WHERE dt.is_active = 1
        ORDER BY dt.id
      `)
      .all(reseller.id);

    const plans = db
      .prepare(`
        SELECT hp.id, hp.slug,
               COALESCE(rhp.custom_name, hp.name) AS name,
               hp.description, hp.cpu_cores, hp.ram_gb, hp.nvme_gb, hp.bandwidth_tb,
               hp.domains_limit, hp.email_accounts, hp.cpanel_included,
               COALESCE(rhp.retail_monthly_tzs, hp.wholesale_monthly_tzs + 5000) AS retail_monthly_tzs
        FROM hosting_plans hp
        LEFT JOIN reseller_hosting_prices rhp ON rhp.plan_id = hp.id AND rhp.reseller_id = ?
        WHERE hp.is_active = 1
        ORDER BY hp.wholesale_monthly_tzs
      `)
      .all(reseller.id);

    res.json({ status: 'success', data: { reseller, tlds, plans } });
  });

  // -------------------- AUTHENTICATION --------------------
  app.post('/api/auth/register', authLimiter, (req, res) => {
    const { fullName, email, phone, password, businessName, slug, preferredLang = 'en' } = req.body || {};
    if (!fullName || !email || !phone || !password || !businessName) {
      return res.status(400).json({
        status: 'error',
        message: 'fullName, email, phone, password, and businessName are required.',
      });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ status: 'error', message: 'Password must be at least 8 characters.' });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanSlug = (slug || businessName)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');

    if (!cleanSlug || cleanSlug.length < 3) {
      return res.status(400).json({ status: 'error', message: 'Business slug must be at least 3 characters.' });
    }

    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail);
    if (existingEmail) {
      return res.status(409).json({ status: 'error', message: 'Email is already registered.' });
    }

    const existingSlug = db.prepare('SELECT id FROM resellers WHERE slug = ?').get(cleanSlug);
    if (existingSlug) {
      return res.status(409).json({ status: 'error', message: 'Business slug is already taken.' });
    }

    let userId;
    db.exec('BEGIN');
    try {
      const u = db
        .prepare(`
          INSERT INTO users (email, password_hash, full_name, phone, role, preferred_lang)
          VALUES (?, ?, ?, ?, 'reseller', ?)
        `)
        .run(cleanEmail, hashPassword(password), fullName.trim(), phone.trim(), preferredLang === 'sw' ? 'sw' : 'en');

      const r = db
        .prepare(`
          INSERT INTO resellers (owner_user_id, business_name, slug, support_email, support_phone)
          VALUES (?, ?, ?, ?, ?)
        `)
        .run(u.lastInsertRowid, businessName.trim(), cleanSlug, cleanEmail, phone.trim());

      // Initialize default retail prices (wholesale + default margin)
      const tlds = db.prepare('SELECT id, min_retail_tzs FROM domain_tlds').all();
      const insTld = db.prepare(`
        INSERT INTO reseller_domain_prices (reseller_id, tld_id, retail_register_tzs, retail_renew_tzs, retail_transfer_tzs)
        VALUES (?, ?, ?, ?, ?)
      `);
      for (const t of tlds) {
        insTld.run(r.lastInsertRowid, t.id, t.min_retail_tzs + 3000, t.min_retail_tzs + 3000, t.min_retail_tzs + 2000);
      }

      const plans = db.prepare('SELECT id, name, wholesale_monthly_tzs FROM hosting_plans').all();
      const insPlan = db.prepare(`
        INSERT INTO reseller_hosting_prices (reseller_id, plan_id, custom_name, retail_monthly_tzs)
        VALUES (?, ?, ?, ?)
      `);
      for (const p of plans) {
        insPlan.run(r.lastInsertRowid, p.id, p.name, p.wholesale_monthly_tzs + 5000);
      }

      writeAuditLog(db, {
        actorUserId: u.lastInsertRowid,
        resellerId: r.lastInsertRowid,
        action: 'reseller.registered',
        targetType: 'reseller',
        targetId: r.lastInsertRowid,
        details: { businessName, slug: cleanSlug },
        ipAddress: req.ip,
      });

      db.exec('COMMIT');
      userId = u.lastInsertRowid;
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
    const session = createSession(db, userId);
    const user = db
      .prepare(`
        SELECT u.id, u.email, u.full_name, u.phone, u.role, u.preferred_lang,
               r.id AS reseller_id, r.business_name, r.slug AS reseller_slug
        FROM users u
        LEFT JOIN resellers r ON r.owner_user_id = u.id
        WHERE u.id = ?
      `)
      .get(userId);

    res.status(201).json({ status: 'success', data: { token: session.token, user } });
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ status: 'error', message: 'Email and password are required.' });
    }

    const user = db
      .prepare(`
        SELECT u.id, u.email, u.password_hash, u.full_name, u.phone, u.role, u.preferred_lang, u.is_active,
               r.id AS reseller_id, r.business_name, r.slug AS reseller_slug
        FROM users u
        LEFT JOIN resellers r ON r.owner_user_id = u.id
        WHERE u.email = ?
      `)
      .get(String(email).trim().toLowerCase());

    if (!user || !user.is_active || !verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ status: 'error', message: 'Invalid email or password.' });
    }

    const session = createSession(db, user.id);
    const { password_hash: _ph, ...safeUser } = user;

    writeAuditLog(db, {
      actorUserId: user.id,
      resellerId: user.reseller_id,
      action: 'auth.login',
      targetType: 'user',
      targetId: user.id,
      ipAddress: req.ip,
    });

    res.json({ status: 'success', data: { token: session.token, user: safeUser } });
  });

  app.get('/api/auth/me', requireAuth(db), (req, res) => {
    res.json({ status: 'success', data: { user: req.user } });
  });

  app.post('/api/auth/logout', requireAuth(db), (req, res) => {
    const authHeader = req.get('authorization') || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) {
      db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(token));
    }
    res.json({ status: 'success' });
  });

  // -------------------- RESELLER DASHBOARD (TENANT-ISOLATED) --------------------
  app.get('/api/reseller/overview', requireAuth(db), requireRole('reseller', 'super_admin'), (req, res) => {
    const resellerId = req.user.reseller_id;
    if (!resellerId) {
      return res.status(404).json({ status: 'error', message: 'No reseller business profile found.' });
    }

    const reseller = db.prepare('SELECT * FROM resellers WHERE id = ?').get(resellerId);
    const stats = db
      .prepare(`
        SELECT
          COUNT(*) AS total_orders,
          COALESCE(SUM(CASE WHEN status IN ('paid', 'provisioning', 'active') THEN retail_amount_tzs ELSE 0 END), 0) AS total_revenue_tzs,
          COALESCE(SUM(CASE WHEN status IN ('paid', 'provisioning', 'active') THEN reseller_profit_tzs ELSE 0 END), 0) AS total_profit_tzs
        FROM orders
        WHERE reseller_id = ?
      `)
      .get(resellerId);

    const customersCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM reseller_customers WHERE reseller_id = ?')
      .get(resellerId).cnt;
    const domainsCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM domains WHERE reseller_id = ?')
      .get(resellerId).cnt;
    const hostingCount = db
      .prepare('SELECT COUNT(*) AS cnt FROM hosting_services WHERE reseller_id = ?')
      .get(resellerId).cnt;

    res.json({
      status: 'success',
      data: {
        reseller,
        metrics: {
          ...stats,
          customers_count: customersCount,
          domains_count: domainsCount,
          hosting_count: hostingCount,
        },
      },
    });
  });

  app.put('/api/reseller/branding', requireAuth(db), requireRole('reseller'), (req, res) => {
    const resellerId = req.user.reseller_id;
    const { businessName, customDomain, logoUrl, primaryColor, accentColor, supportEmail, supportPhone } = req.body || {};

    if (!businessName || !supportEmail || !supportPhone) {
      return res.status(400).json({ status: 'error', message: 'businessName, supportEmail, and supportPhone are required.' });
    }

    db.prepare(`
      UPDATE resellers
      SET business_name = ?, custom_domain = ?, logo_url = ?, primary_color = ?, accent_color = ?, support_email = ?, support_phone = ?
      WHERE id = ?
    `).run(
      businessName.trim(),
      customDomain ? customDomain.trim() : null,
      logoUrl ? logoUrl.trim() : null,
      primaryColor || '#1EB53A',
      accentColor || '#00A3DD',
      supportEmail.trim(),
      supportPhone.trim(),
      resellerId
    );

    writeAuditLog(db, {
      actorUserId: req.user.id,
      resellerId,
      action: 'reseller.branding_updated',
      targetType: 'reseller',
      targetId: resellerId,
      ipAddress: req.ip,
    });

    const updated = db.prepare('SELECT * FROM resellers WHERE id = ?').get(resellerId);
    res.json({ status: 'success', data: { reseller: updated } });
  });

  app.get('/api/reseller/pricing', requireAuth(db), requireRole('reseller'), (req, res) => {
    const resellerId = req.user.reseller_id;
    const domainPrices = db
      .prepare(`
        SELECT dt.id AS tld_id, dt.tld, dt.wholesale_register_tzs, dt.wholesale_renew_tzs, dt.min_retail_tzs,
               COALESCE(rdp.retail_register_tzs, dt.min_retail_tzs) AS retail_register_tzs,
               COALESCE(rdp.retail_renew_tzs, dt.min_retail_tzs) AS retail_renew_tzs
        FROM domain_tlds dt
        LEFT JOIN reseller_domain_prices rdp ON rdp.tld_id = dt.id AND rdp.reseller_id = ?
        WHERE dt.is_active = 1
      `)
      .all(resellerId);

    const hostingPrices = db
      .prepare(`
        SELECT hp.id AS plan_id, hp.slug, hp.name, hp.wholesale_monthly_tzs,
               COALESCE(rhp.custom_name, hp.name) AS custom_name,
               COALESCE(rhp.retail_monthly_tzs, hp.wholesale_monthly_tzs + 5000) AS retail_monthly_tzs
        FROM hosting_plans hp
        LEFT JOIN reseller_hosting_prices rhp ON rhp.plan_id = hp.id AND rhp.reseller_id = ?
        WHERE hp.is_active = 1
      `)
      .all(resellerId);

    res.json({ status: 'success', data: { domainPrices, hostingPrices } });
  });

  app.put('/api/reseller/pricing/domain', requireAuth(db), requireRole('reseller'), (req, res) => {
    const resellerId = req.user.reseller_id;
    const { tldId, retailRegisterTzs, retailRenewTzs } = req.body || {};
    const tld = db.prepare('SELECT * FROM domain_tlds WHERE id = ?').get(tldId);
    if (!tld) return res.status(404).json({ status: 'error', message: 'TLD not found.' });

    const reg = Math.round(Number(retailRegisterTzs));
    const ren = Math.round(Number(retailRenewTzs));
    if (reg < tld.min_retail_tzs || ren < tld.min_retail_tzs) {
      return res.status(400).json({
        status: 'error',
        message: `Retail price cannot be below platform minimum (${tld.min_retail_tzs.toLocaleString()} TZS).`,
      });
    }

    db.prepare(`
      INSERT INTO reseller_domain_prices (reseller_id, tld_id, retail_register_tzs, retail_renew_tzs, retail_transfer_tzs)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(reseller_id, tld_id) DO UPDATE SET
        retail_register_tzs = excluded.retail_register_tzs,
        retail_renew_tzs = excluded.retail_renew_tzs
    `).run(resellerId, tld.id, reg, ren, reg);

    res.json({ status: 'success' });
  });

  app.put('/api/reseller/pricing/hosting', requireAuth(db), requireRole('reseller'), (req, res) => {
    const resellerId = req.user.reseller_id;
    const { planId, customName, retailMonthlyTzs } = req.body || {};
    const plan = db.prepare('SELECT * FROM hosting_plans WHERE id = ?').get(planId);
    if (!plan) return res.status(404).json({ status: 'error', message: 'Hosting plan not found.' });

    const retail = Math.round(Number(retailMonthlyTzs));
    if (retail < plan.wholesale_monthly_tzs) {
      return res.status(400).json({
        status: 'error',
        message: `Retail monthly price cannot be below wholesale cost (${plan.wholesale_monthly_tzs.toLocaleString()} TZS).`,
      });
    }

    db.prepare(`
      INSERT INTO reseller_hosting_prices (reseller_id, plan_id, custom_name, retail_monthly_tzs)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(reseller_id, plan_id) DO UPDATE SET
        custom_name = excluded.custom_name,
        retail_monthly_tzs = excluded.retail_monthly_tzs
    `).run(resellerId, plan.id, (customName || plan.name).trim(), retail);

    res.json({ status: 'success' });
  });

  // Customers, Domains, Hosting, Orders, Transactions, Invoices (strictly scoped by reseller_id)
  app.get('/api/reseller/customers', requireAuth(db), requireRole('reseller'), (req, res) => {
    const rows = db
      .prepare('SELECT * FROM reseller_customers WHERE reseller_id = ? ORDER BY created_at DESC')
      .all(req.user.reseller_id);
    res.json({ status: 'success', data: rows });
  });

  app.post('/api/reseller/customers', requireAuth(db), requireRole('reseller'), (req, res) => {
    const { fullName, email, phone, company } = req.body || {};
    if (!fullName || !email || !phone) {
      return res.status(400).json({ status: 'error', message: 'fullName, email, and phone are required.' });
    }
    try {
      const result = db
        .prepare(`
          INSERT INTO reseller_customers (reseller_id, full_name, email, phone, company)
          VALUES (?, ?, ?, ?, ?)
        `)
        .run(req.user.reseller_id, fullName.trim(), email.trim().toLowerCase(), phone.trim(), company ? company.trim() : null);

      const customer = db.prepare('SELECT * FROM reseller_customers WHERE id = ?').get(result.lastInsertRowid);
      res.status(201).json({ status: 'success', data: customer });
    } catch {
      res.status(409).json({ status: 'error', message: 'Customer email already exists in your business.' });
    }
  });

  app.get('/api/reseller/domains', requireAuth(db), requireRole('reseller'), (req, res) => {
    const rows = db
      .prepare(`
        SELECT d.*, c.full_name AS customer_name, c.email AS customer_email
        FROM domains d
        LEFT JOIN reseller_customers c ON c.id = d.customer_id
        WHERE d.reseller_id = ?
        ORDER BY d.created_at DESC
      `)
      .all(req.user.reseller_id);
    res.json({ status: 'success', data: rows });
  });

  app.put('/api/reseller/domains/:id/nameservers', requireAuth(db), requireRole('reseller'), (req, res) => {
    const domain = db
      .prepare('SELECT * FROM domains WHERE id = ? AND reseller_id = ?')
      .get(req.params.id, req.user.reseller_id);
    if (!domain) return res.status(404).json({ status: 'error', message: 'Domain not found.' });

    const { nameservers } = req.body || {};
    if (!Array.isArray(nameservers) || nameservers.length < 2) {
      return res.status(400).json({ status: 'error', message: 'At least 2 nameservers are required.' });
    }
    db.prepare('UPDATE domains SET nameservers_json = ? WHERE id = ?').run(JSON.stringify(nameservers), domain.id);
    res.json({ status: 'success' });
  });

  app.get('/api/reseller/hosting', requireAuth(db), requireRole('reseller'), (req, res) => {
    const rows = db
      .prepare(`
        SELECT hs.*, hp.name AS plan_name, hp.nvme_gb, hp.ram_gb, c.full_name AS customer_name
        FROM hosting_services hs
        JOIN hosting_plans hp ON hp.id = hs.plan_id
        LEFT JOIN reseller_customers c ON c.id = hs.customer_id
        WHERE hs.reseller_id = ?
        ORDER BY hs.created_at DESC
      `)
      .all(req.user.reseller_id);
    res.json({ status: 'success', data: rows });
  });

  app.post('/api/reseller/hosting/:id/status', requireAuth(db), requireRole('reseller'), (req, res) => {
    const svc = db
      .prepare('SELECT * FROM hosting_services WHERE id = ? AND reseller_id = ?')
      .get(req.params.id, req.user.reseller_id);
    if (!svc) return res.status(404).json({ status: 'error', message: 'Hosting service not found.' });

    const { status } = req.body || {};
    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ status: 'error', message: 'Status must be active or suspended.' });
    }
    db.prepare('UPDATE hosting_services SET status = ? WHERE id = ?').run(status, svc.id);
    writeAuditLog(db, {
      actorUserId: req.user.id,
      resellerId: req.user.reseller_id,
      action: `hosting.${status}`,
      targetType: 'hosting_service',
      targetId: svc.id,
      ipAddress: req.ip,
    });
    res.json({ status: 'success' });
  });

  app.get('/api/reseller/orders', requireAuth(db), requireRole('reseller'), (req, res) => {
    const rows = db
      .prepare(`
        SELECT o.*, c.full_name AS customer_name, c.email AS customer_email, i.invoice_number, i.status AS invoice_status
        FROM orders o
        LEFT JOIN reseller_customers c ON c.id = o.customer_id
        LEFT JOIN invoices i ON i.order_id = o.id
        WHERE o.reseller_id = ?
        ORDER BY o.created_at DESC
      `)
      .all(req.user.reseller_id);
    res.json({ status: 'success', data: rows });
  });

  app.get('/api/reseller/transactions', requireAuth(db), requireRole('reseller'), (req, res) => {
    const rows = db
      .prepare(`
        SELECT t.*, o.order_number, o.item_summary
        FROM transactions t
        JOIN orders o ON o.id = t.order_id
        WHERE t.reseller_id = ?
        ORDER BY t.created_at DESC
      `)
      .all(req.user.reseller_id);
    res.json({ status: 'success', data: rows });
  });

  app.get('/api/reseller/tickets', requireAuth(db), requireRole('reseller'), (req, res) => {
    const rows = db
      .prepare('SELECT * FROM support_tickets WHERE reseller_id = ? ORDER BY created_at DESC')
      .all(req.user.reseller_id);
    res.json({ status: 'success', data: rows });
  });

  app.post('/api/reseller/tickets', requireAuth(db), requireRole('reseller'), (req, res) => {
    const { subject, message, priority = 'normal' } = req.body || {};
    if (!subject || !message) {
      return res.status(400).json({ status: 'error', message: 'subject and message are required.' });
    }
    const r = db
      .prepare(`
        INSERT INTO support_tickets (reseller_id, user_id, subject, message, priority)
        VALUES (?, ?, ?, ?, ?)
      `)
      .run(req.user.reseller_id, req.user.id, subject.trim(), message.trim(), priority);
    const ticket = db.prepare('SELECT * FROM support_tickets WHERE id = ?').get(r.lastInsertRowid);
    res.status(201).json({ status: 'success', data: ticket });
  });

  // -------------------- RESELLER KYC (TRA CERTIFICATE), WALLET FUNDING & API KEY --------------------
  app.post('/api/reseller/kyc/upload', requireAuth(db), requireRole('reseller'), (req, res) => {
    const resellerId = req.user.reseller_id;
    const { tinNumber, fileName, fileDataBase64 } = req.body || {};

    if (!tinNumber || !fileName || !fileDataBase64) {
      return res.status(400).json({
        status: 'error',
        message: 'TRA TIN number and certificate file (PDF/PNG/JPG) are required.',
      });
    }

    const ext = path.extname(String(fileName)).toLowerCase();
    if (!['.pdf', '.png', '.jpg', '.jpeg'].includes(ext)) {
      return res.status(400).json({
        status: 'error',
        message: 'Only PDF, PNG, or JPG TRA certificate files are accepted.',
      });
    }

    const cleanBase64 = String(fileDataBase64).replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 6 * 1024 * 1024) {
      return res.status(400).json({
        status: 'error',
        message: 'Certificate file must be non-empty and under 6 MB.',
      });
    }

    const uploadDir = path.resolve(process.cwd(), 'data', 'uploads', 'tra');
    fs.mkdirSync(uploadDir, { recursive: true });
    const safeName = `tra-${resellerId}-${Date.now()}${ext}`;
    const targetPath = path.join(uploadDir, safeName);
    fs.writeFileSync(targetPath, buffer);

    db.prepare(`
      UPDATE resellers
      SET kyc_status = 'pending_review', tra_tin = ?, tra_cert_filename = ?, tra_cert_path = ?, kyc_notes = NULL
      WHERE id = ?
    `).run(String(tinNumber).trim(), String(fileName).trim(), targetPath, resellerId);

    writeAuditLog(db, {
      actorUserId: req.user.id,
      resellerId,
      action: 'reseller.kyc_uploaded',
      targetType: 'reseller',
      targetId: resellerId,
      details: { tinNumber, fileName },
      ipAddress: req.ip,
    });

    const updated = db.prepare('SELECT * FROM resellers WHERE id = ?').get(resellerId);
    res.json({ status: 'success', data: { reseller: updated } });
  });

  function issueResellerApiKey(resellerId) {
    const rawKey = `rtz_live_${crypto.randomBytes(24).toString('hex')}`;
    const prefix = rawKey.slice(0, 14);
    const keyHash = hashToken(rawKey);
    db.prepare('UPDATE resellers SET api_key_prefix = ?, api_key_hash = ? WHERE id = ?').run(
      prefix,
      keyHash,
      resellerId
    );
    return { rawKey, prefix };
  }

  app.post('/api/reseller/wallet/fund', paymentLimiter, requireAuth(db), requireRole('reseller'), async (req, res) => {
    const resellerId = req.user.reseller_id;
    const reseller = db.prepare('SELECT * FROM resellers WHERE id = ?').get(resellerId);
    if (!reseller) return res.status(404).json({ status: 'error', message: 'Reseller not found.' });

    if (reseller.kyc_status !== 'approved') {
      return res.status(403).json({
        status: 'error',
        message: 'Your TRA Business Certificate must be approved by an administrator before adding funds.',
      });
    }

    const amountTzs = Math.round(Number(req.body?.amountTzs || 0));
    const phone = String(req.body?.phone || '').trim();
    if (amountTzs < 250000) {
      return res.status(400).json({
        status: 'error',
        message: 'Minimum wallet funding amount is TZS 250,000.',
      });
    }
    if (!phone || phone.replace(/\D/g, '').length < 9) {
      return res.status(400).json({
        status: 'error',
        message: 'A valid Tanzanian mobile money phone number (+255...) is required.',
      });
    }

    const orderNumber = `RTZ-TOPUP-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const invoiceNumber = `INV-${orderNumber}`;
    const idempotencyKey = crypto.randomUUID();

    const oRes = db.prepare(`
      INSERT INTO orders (order_number, reseller_id, order_type, item_summary, item_meta_json, wholesale_cost_tzs, retail_amount_tzs, transaction_fee_tzs, reseller_profit_tzs, status)
      VALUES (?, ?, 'wallet_topup', ?, ?, ?, ?, 0, 0, 'pending_payment')
    `).run(
      orderNumber,
      resellerId,
      `Reseller Wallet Top-Up (${amountTzs.toLocaleString()} TZS)`,
      JSON.stringify({ phone }),
      amountTzs,
      amountTzs
    );

    const orderId = oRes.lastInsertRowid;
    db.prepare(`
      INSERT INTO invoices (invoice_number, order_id, reseller_id, amount_tzs, status)
      VALUES (?, ?, ?, ?, 'unpaid')
    `).run(invoiceNumber, orderId, resellerId, amountTzs);

    const gatewayResult = await createSonicPesaOrder({
      paymentMethod: 'mobile_money',
      buyerEmail: req.user.email,
      buyerName: req.user.full_name,
      buyerPhone: phone,
      amountTzs,
      countryCode: 'TZ',
    });

    if (!gatewayResult.ok) {
      db.prepare("UPDATE orders SET status = 'failed' WHERE id = ?").run(orderId);
      const safeMsg = String(
        gatewayResult.message || gatewayResult.data?.message || 'Mobile Money prompt could not be initiated.'
      ).replace(/sonicpesa/gi, 'payment gateway');
      return res.status(gatewayResult.statusCode || 502).json({
        status: 'error',
        code: gatewayResult.code || 'GATEWAY_ERROR',
        message: safeMsg,
      });
    }

    const providerOrderId = gatewayResult.data?.data?.order_id;
    db.prepare(`
      INSERT INTO transactions (order_id, reseller_id, provider, provider_order_id, payment_method, phone_or_mask, amount_tzs, fee_tzs, status, idempotency_key, raw_payload)
      VALUES (?, ?, 'mobile_money_gateway', ?, 'mobile_money', ?, ?, 0, 'PENDING', ?, ?)
    `).run(
      orderId,
      resellerId,
      providerOrderId,
      phone,
      amountTzs,
      idempotencyKey,
      JSON.stringify(gatewayResult.data)
    );

    res.status(201).json({
      status: 'success',
      data: {
        orderId,
        orderNumber,
        invoiceNumber,
        providerOrderId,
        amountTzs,
        paymentStatus: 'PENDING',
        message: 'Mobile Money prompt sent to your phone. Enter your PIN to confirm.',
      },
    });
  });

  app.post('/api/reseller/wallet/verify', paymentLimiter, requireAuth(db), requireRole('reseller'), async (req, res) => {
    const { providerOrderId } = req.body || {};
    if (!providerOrderId) {
      return res.status(400).json({ status: 'error', message: 'providerOrderId is required.' });
    }

    const txRow = db
      .prepare('SELECT * FROM transactions WHERE provider_order_id = ? AND reseller_id = ?')
      .get(providerOrderId, req.user.reseller_id);
    if (!txRow) {
      return res.status(404).json({ status: 'error', message: 'Transaction not found.' });
    }

    const statusRes = await checkSonicPesaOrderStatus(providerOrderId);
    if (!statusRes.ok) {
      return res.status(statusRes.statusCode || 502).json({
        status: 'error',
        message: 'Could not verify Mobile Money payment status.',
      });
    }

    const payStatus = statusRes.data?.data?.payment_status;
    let issuedApiKey = null;

    if (payStatus === 'SUCCESS') {
      const outcome = await confirmVerifiedPayment(
        providerOrderId,
        statusRes.data?.data?.transid,
        statusRes.data
      );
      issuedApiKey = outcome.issuedApiKey || null;
    } else if (payStatus === 'CANCELLED' || payStatus === 'REJECTED') {
      db.prepare('UPDATE transactions SET status = ? WHERE id = ?').run(payStatus, txRow.id);
    }

    const updatedReseller = db.prepare('SELECT * FROM resellers WHERE id = ?').get(req.user.reseller_id);
    res.json({
      status: 'success',
      data: {
        payment_status: payStatus,
        transid: statusRes.data?.data?.transid,
        wallet_balance_tzs: updatedReseller.wallet_balance_tzs,
        issuedApiKey,
      },
    });
  });

  app.post('/api/reseller/api-key/rotate', requireAuth(db), requireRole('reseller'), (req, res) => {
    const reseller = db.prepare('SELECT * FROM resellers WHERE id = ?').get(req.user.reseller_id);
    if (!reseller || reseller.kyc_status !== 'approved' || reseller.wallet_balance_tzs <= 0) {
      return res.status(403).json({
        status: 'error',
        message: 'API keys are only available after TRA approval and wallet funding.',
      });
    }
    const { rawKey, prefix } = issueResellerApiKey(reseller.id);
    writeAuditLog(db, {
      actorUserId: req.user.id,
      resellerId: reseller.id,
      action: 'reseller.api_key_rotated',
      targetType: 'reseller',
      targetId: reseller.id,
      ipAddress: req.ip,
    });
    res.json({ status: 'success', data: { apiKey: rawKey, prefix } });
  });

  app.post('/api/admin/resellers/:id/kyc', requireAuth(db), requireRole('super_admin'), (req, res) => {
    const { status, notes } = req.body || {};
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ status: 'error', message: 'Status must be approved or rejected.' });
    }
    db.prepare('UPDATE resellers SET kyc_status = ?, kyc_notes = ? WHERE id = ?').run(
      status,
      notes ? String(notes).trim() : null,
      req.params.id
    );
    writeAuditLog(db, {
      actorUserId: req.user.id,
      resellerId: Number(req.params.id),
      action: `admin.kyc_${status}`,
      targetType: 'reseller',
      targetId: req.params.id,
      details: { notes },
      ipAddress: req.ip,
    });
    res.json({ status: 'success' });
  });

  app.post('/api/admin/resellers/:id/manual-fund', requireAuth(db), requireRole('super_admin'), (req, res) => {
    const resellerId = Number(req.params.id);
    const reseller = db.prepare('SELECT * FROM resellers WHERE id = ?').get(resellerId);
    if (!reseller) {
      return res.status(404).json({ status: 'error', message: 'Reseller not found.' });
    }

    const amountTzs = Math.round(Number(req.body?.amountTzs ?? 250000));
    const referenceNote = String(req.body?.referenceNote || 'Admin Verified Payment').trim();
    if (amountTzs < 250000) {
      return res.status(400).json({
        status: 'error',
        message: 'Minimum manual funding amount is TZS 250,000.',
      });
    }

    const orderNumber = `RTZ-ADM-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const invoiceNumber = `INV-${orderNumber}`;
    let issuedApiKey = null;

    db.exec('BEGIN');
    try {
      const oRes = db.prepare(`
        INSERT INTO orders (order_number, reseller_id, order_type, item_summary, item_meta_json, wholesale_cost_tzs, retail_amount_tzs, transaction_fee_tzs, reseller_profit_tzs, status)
        VALUES (?, ?, 'wallet_topup', ?, ?, ?, ?, 0, 0, 'paid')
      `).run(
        orderNumber,
        resellerId,
        `Reseller Wallet Top-Up (${amountTzs.toLocaleString()} TZS)`,
        JSON.stringify({ referenceNote, adminId: req.user.id }),
        amountTzs,
        amountTzs
      );

      const orderId = oRes.lastInsertRowid;

      db.prepare(`
        INSERT INTO invoices (invoice_number, order_id, reseller_id, amount_tzs, status, paid_at)
        VALUES (?, ?, ?, ?, 'paid', datetime('now'))
      `).run(invoiceNumber, orderId, resellerId, amountTzs);

      db.prepare(`
        INSERT INTO transactions (order_id, reseller_id, provider, provider_order_id, provider_trans_id, payment_method, phone_or_mask, amount_tzs, fee_tzs, status, idempotency_key, verified_at)
        VALUES (?, ?, 'admin_manual', ?, ?, 'wallet', ?, ?, 0, 'SUCCESS', ?, datetime('now'))
      `).run(
        orderId,
        resellerId,
        orderNumber,
        referenceNote,
        reseller.support_phone,
        amountTzs,
        crypto.randomUUID()
      );

      db.prepare('UPDATE resellers SET wallet_balance_tzs = wallet_balance_tzs + ? WHERE id = ?').run(
        amountTzs,
        resellerId
      );

      if (!reseller.api_key_hash) {
        const keyInfo = issueResellerApiKey(resellerId);
        issuedApiKey = keyInfo.rawKey;
      }

      writeAuditLog(db, {
        actorUserId: req.user.id,
        resellerId,
        action: 'admin.manual_fund',
        targetType: 'order',
        targetId: orderId,
        details: { orderNumber, invoiceNumber, amountTzs, referenceNote },
        ipAddress: req.ip,
      });

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const updated = db.prepare('SELECT * FROM resellers WHERE id = ?').get(resellerId);
    res.status(201).json({
      status: 'success',
      data: {
        orderNumber,
        invoiceNumber,
        amountTzs,
        walletBalanceTzs: updated.wallet_balance_tzs,
        apiKeyPrefix: updated.api_key_prefix,
        issuedApiKey,
      },
    });
  });

  // -------------------- STOREFRONT ORDER CREATION & VERIFIED PAYMENT --------------------
  app.post('/api/orders/checkout', paymentLimiter, async (req, res) => {
    const {
      resellerSlug,
      orderType, // 'domain' | 'hosting'
      itemId, // tld_id or plan_id
      domainName,
      customerName,
      customerEmail,
      customerPhone,
      company,
      paymentMethod = 'mobile_money',
      countryCode = 'TZ',
      mno = 'Mpesa',
      redirectUrl,
    } = req.body || {};

    if (!resellerSlug || !orderType || !itemId || !domainName || !customerName || !customerEmail || !customerPhone) {
      return res.status(400).json({ status: 'error', message: 'Missing required checkout fields.' });
    }

    const reseller = db
      .prepare("SELECT * FROM resellers WHERE slug = ? AND status = 'active'")
      .get(resellerSlug);
    if (!reseller) {
      return res.status(404).json({ status: 'error', message: 'Reseller storefront not found.' });
    }

    // Server-side financial calculation (never trust client-sent prices)
    let wholesaleCostTzs = 0;
    let retailAmountTzs = 0;
    let itemSummary = '';
    const cleanDomain = String(domainName).trim().toLowerCase();

    if (orderType === 'domain') {
      const tldRow = db
        .prepare(`
          SELECT dt.*, COALESCE(rdp.retail_register_tzs, dt.min_retail_tzs) AS retail_register_tzs
          FROM domain_tlds dt
          LEFT JOIN reseller_domain_prices rdp ON rdp.tld_id = dt.id AND rdp.reseller_id = ?
          WHERE dt.id = ? AND dt.is_active = 1
        `)
        .get(reseller.id, itemId);
      if (!tldRow) return res.status(404).json({ status: 'error', message: 'Domain TLD not found.' });

      wholesaleCostTzs = tldRow.wholesale_register_tzs;
      retailAmountTzs = tldRow.retail_register_tzs;
      itemSummary = `Domain Registration: ${cleanDomain} (1 Year)`;
    } else if (orderType === 'hosting') {
      const planRow = db
        .prepare(`
          SELECT hp.*, COALESCE(rhp.custom_name, hp.name) AS display_name,
                 COALESCE(rhp.retail_monthly_tzs, hp.wholesale_monthly_tzs + 5000) AS retail_monthly_tzs
          FROM hosting_plans hp
          LEFT JOIN reseller_hosting_prices rhp ON rhp.plan_id = hp.id AND rhp.reseller_id = ?
          WHERE hp.id = ? AND hp.is_active = 1
        `)
        .get(reseller.id, itemId);
      if (!planRow) return res.status(404).json({ status: 'error', message: 'Hosting plan not found.' });

      wholesaleCostTzs = planRow.wholesale_monthly_tzs;
      retailAmountTzs = planRow.retail_monthly_tzs;
      itemSummary = `${planRow.display_name} Hosting (${cleanDomain} — 1 Month)`;
    } else {
      return res.status(400).json({ status: 'error', message: 'Invalid orderType.' });
    }

    const transactionFeeTzs = Math.round(retailAmountTzs * 0.025);
    const resellerProfitTzs = retailAmountTzs - wholesaleCostTzs - transactionFeeTzs;

    // Upsert customer under this reseller
    let customer = db
      .prepare('SELECT * FROM reseller_customers WHERE reseller_id = ? AND email = ?')
      .get(reseller.id, customerEmail.trim().toLowerCase());

    if (!customer) {
      const cRes = db
        .prepare(`
          INSERT INTO reseller_customers (reseller_id, full_name, email, phone, company)
          VALUES (?, ?, ?, ?, ?)
        `)
        .run(reseller.id, customerName.trim(), customerEmail.trim().toLowerCase(), customerPhone.trim(), company || null);
      customer = db.prepare('SELECT * FROM reseller_customers WHERE id = ?').get(cRes.lastInsertRowid);
    }

    const orderNumber = `RTZ-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const invoiceNumber = `INV-${orderNumber}`;
    const idempotencyKey = crypto.randomUUID();

    const oRes = db
      .prepare(`
        INSERT INTO orders (order_number, reseller_id, customer_id, order_type, item_summary, item_meta_json, wholesale_cost_tzs, retail_amount_tzs, transaction_fee_tzs, reseller_profit_tzs, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment')
      `)
      .run(
        orderNumber,
        reseller.id,
        customer.id,
        orderType,
        itemSummary,
        JSON.stringify({ itemId, domainName: cleanDomain }),
        wholesaleCostTzs,
        retailAmountTzs,
        transactionFeeTzs,
        resellerProfitTzs
      );

    const orderId = oRes.lastInsertRowid;

    db.prepare(`
      INSERT INTO invoices (invoice_number, order_id, reseller_id, customer_id, amount_tzs, status)
      VALUES (?, ?, ?, ?, ?, 'unpaid')
    `).run(invoiceNumber, orderId, reseller.id, customer.id, retailAmountTzs);

    // Call real SonicPesa API (never fake payment confirmation)
    const gatewayResult = await createSonicPesaOrder({
      paymentMethod,
      buyerEmail: customerEmail.trim(),
      buyerName: customerName.trim(),
      buyerPhone: customerPhone.trim(),
      amountTzs: retailAmountTzs,
      countryCode,
      mno,
      redirectUrl,
    });

    if (!gatewayResult.ok) {
      db.prepare("UPDATE orders SET status = 'failed' WHERE id = ?").run(orderId);
      return res.status(gatewayResult.statusCode || 502).json({
        status: 'error',
        code: gatewayResult.code || 'GATEWAY_ERROR',
        message: gatewayResult.message || gatewayResult.data?.message || 'Payment initiation failed.',
        requiredEnvVars: gatewayResult.requiredEnvVars,
        orderNumber,
        invoiceNumber,
        retailAmountTzs,
      });
    }

    const providerOrderId = gatewayResult.data?.data?.order_id;
    db.prepare(`
      INSERT INTO transactions (order_id, reseller_id, provider, provider_order_id, payment_method, phone_or_mask, amount_tzs, fee_tzs, status, idempotency_key, raw_payload)
      VALUES (?, ?, 'sonicpesa', ?, ?, ?, ?, ?, 'PENDING', ?, ?)
    `).run(
      orderId,
      reseller.id,
      providerOrderId,
      paymentMethod,
      customerPhone.trim(),
      retailAmountTzs,
      transactionFeeTzs,
      idempotencyKey,
      JSON.stringify(gatewayResult.data)
    );

    res.status(201).json({
      status: 'success',
      data: {
        orderId,
        orderNumber,
        invoiceNumber,
        providerOrderId,
        paymentUrl: gatewayResult.data?.data?.payment_url || null,
        amountTzs: retailAmountTzs,
        paymentStatus: 'PENDING',
      },
    });
  });

  // Helper to idempotently mark order paid & trigger provisioning ONLY after verified payment
  async function confirmVerifiedPayment(providerOrderId, transId, rawPayload) {
    const txRow = db
      .prepare('SELECT * FROM transactions WHERE provider_order_id = ?')
      .get(providerOrderId);
    if (!txRow) return { found: false };
    if (txRow.status === 'SUCCESS') return { found: true, alreadyProcessed: true };

    const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(txRow.order_id);
    const meta = JSON.parse(order.item_meta_json || '{}');
    let issuedApiKey = null;

    db.exec('BEGIN');
    try {
      db.prepare(`
        UPDATE transactions
        SET status = 'SUCCESS', provider_trans_id = ?, raw_payload = ?, verified_at = datetime('now')
        WHERE id = ?
      `).run(transId || providerOrderId, JSON.stringify(rawPayload || {}), txRow.id);

      db.prepare("UPDATE orders SET status = 'paid' WHERE id = ?").run(order.id);
      db.prepare("UPDATE invoices SET status = 'paid', paid_at = datetime('now') WHERE order_id = ?").run(order.id);

      const creditAmount =
        order.order_type === 'wallet_topup' ? order.retail_amount_tzs : order.reseller_profit_tzs;

      db.prepare('UPDATE resellers SET wallet_balance_tzs = wallet_balance_tzs + ? WHERE id = ?').run(
        creditAmount,
        order.reseller_id
      );

      if (order.order_type === 'wallet_topup') {
        const resRow = db.prepare('SELECT api_key_hash FROM resellers WHERE id = ?').get(order.reseller_id);
        if (!resRow?.api_key_hash) {
          const rawKey = `rtz_live_${crypto.randomBytes(24).toString('hex')}`;
          const prefix = rawKey.slice(0, 14);
          db.prepare('UPDATE resellers SET api_key_prefix = ?, api_key_hash = ? WHERE id = ?').run(
            prefix,
            hashToken(rawKey),
            order.reseller_id
          );
          issuedApiKey = rawKey;
        }
      }

      writeAuditLog(db, {
        resellerId: order.reseller_id,
        action: 'payment.verified',
        targetType: 'order',
        targetId: order.id,
        details: { providerOrderId, transId, amountTzs: order.retail_amount_tzs, orderType: order.order_type },
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    // Attempt automated provisioning with configured external provider
    if (order.order_type === 'domain') {
      const prov = await provisionDomainWithRegistrar({ domainName: meta.domainName });
      const expiresAt = new Date(Date.now() + 365 * 24 * 3600 * 1000).toISOString();
      const tld = `.${String(meta.domainName).split('.').slice(1).join('.')}`;
      db.prepare(`
        INSERT INTO domains (reseller_id, customer_id, order_id, domain_name, tld, status, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(order.reseller_id, order.customer_id, order.id, meta.domainName, tld, prov.provisioned ? 'active' : 'pending', expiresAt);
    } else if (order.order_type === 'hosting') {
      const plan = db.prepare('SELECT slug FROM hosting_plans WHERE id = ?').get(meta.itemId);
      const username = `rtz${order.id}${Math.floor(10 + Math.random() * 89)}`;
      const prov = await provisionHostingAccount({
        domainName: meta.domainName,
        username,
        planSlug: plan?.slug || 'starter-nvme',
      });
      const expiresAt = new Date(Date.now() + 30 * 24 * 3600 * 1000).toISOString();
      db.prepare(`
        INSERT INTO hosting_services (reseller_id, customer_id, order_id, plan_id, domain_name, cpanel_username, status, expires_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        order.reseller_id,
        order.customer_id,
        order.id,
        meta.itemId,
        meta.domainName,
        username,
        prov.provisioned ? 'active' : 'provisioning',
        expiresAt
      );
    }

    return { found: true, alreadyProcessed: false, issuedApiKey };
  }

  app.post('/api/orders/verify-payment', paymentLimiter, async (req, res) => {
    const { providerOrderId } = req.body || {};
    if (!providerOrderId) {
      return res.status(400).json({ status: 'error', message: 'providerOrderId is required.' });
    }

    const statusRes = await checkSonicPesaOrderStatus(providerOrderId);
    if (!statusRes.ok) {
      return res.status(statusRes.statusCode || 502).json({
        status: 'error',
        code: statusRes.code,
        message: statusRes.message || 'Could not verify payment status with SonicPesa.',
      });
    }

    const payStatus = statusRes.data?.data?.payment_status;
    if (payStatus === 'SUCCESS') {
      await confirmVerifiedPayment(providerOrderId, statusRes.data?.data?.transid, statusRes.data);
    } else if (payStatus === 'CANCELLED' || payStatus === 'REJECTED') {
      db.prepare('UPDATE transactions SET status = ? WHERE provider_order_id = ?').run(payStatus, providerOrderId);
    }

    res.json({ status: 'success', data: statusRes.data?.data });
  });

  app.post('/api/webhooks/sonicpesa', async (req, res) => {
    const signature = req.get('X-SONICPESA-SIGNATURE') || '';
    if (!verifySonicPesaWebhookSignature(req.rawBody, signature)) {
      return res.status(401).json({ status: 'error', message: 'Invalid webhook signature.' });
    }

    const payload = req.body || {};
    const providerOrderId = payload.order_id || payload.data?.order_id;
    const status = payload.status || payload.data?.status;
    const transid = payload.transid || payload.data?.transid;

    if ((payload.event === 'payment.success' || status === 'SUCCESS') && providerOrderId) {
      await confirmVerifiedPayment(providerOrderId, transid, payload);
    }
    res.json({ status: 'received' });
  });

  // -------------------- SUPER ADMIN ROUTES --------------------
  app.get('/api/admin/overview', requireAuth(db), requireRole('super_admin'), (_req, res) => {
    const resellers = db
      .prepare(`
        SELECT r.*, u.email AS owner_email, u.full_name AS owner_name
        FROM resellers r
        JOIN users u ON u.id = r.owner_user_id
        ORDER BY r.created_at DESC
      `)
      .all();
    const totals = db
      .prepare(`
        SELECT
          COUNT(*) AS total_orders,
          COALESCE(SUM(CASE WHEN status IN ('paid', 'provisioning', 'active') THEN retail_amount_tzs ELSE 0 END), 0) AS gmv_tzs,
          COALESCE(SUM(CASE WHEN status IN ('paid', 'provisioning', 'active') THEN wholesale_cost_tzs ELSE 0 END), 0) AS wholesale_tzs
        FROM orders
      `)
      .get();
    const auditLogs = db
      .prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 30')
      .all();

    res.json({
      status: 'success',
      data: {
        resellers,
        totals,
        auditLogs,
        providers: {
          sonicpesa: getSonicPesaConfigStatus(),
          registrar: getRegistrarConfigStatus(),
          hosting: getHostingConfigStatus(),
        },
      },
    });
  });

  app.post('/api/admin/resellers/:id/status', requireAuth(db), requireRole('super_admin'), (req, res) => {
    const { status } = req.body || {};
    if (!['active', 'suspended'].includes(status)) {
      return res.status(400).json({ status: 'error', message: 'Invalid status.' });
    }
    db.prepare('UPDATE resellers SET status = ? WHERE id = ?').run(status, req.params.id);
    writeAuditLog(db, {
      actorUserId: req.user.id,
      resellerId: Number(req.params.id),
      action: `admin.reseller_${status}`,
      targetType: 'reseller',
      targetId: req.params.id,
      ipAddress: req.ip,
    });
    res.json({ status: 'success' });
  });

  return { app, db };
}

// Start server when run directly
const isDirectRun = process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/'));
if (isDirectRun || process.argv[1]?.endsWith('index.mjs')) {
  const PORT = Number(process.env.PORT) || 3001;
  const { app } = createApp();
  app.listen(PORT, () => {
    const sp = getSonicPesaConfigStatus();
    console.log(
      `[Resellertz API] Listening on http://localhost:${PORT} | SonicPesa: ${
        sp.configured ? 'CONFIGURED' : 'NOT CONFIGURED (set SONICPESA_API_KEY & SONICPESA_API_SECRET)'
      }`
    );
  });
}
