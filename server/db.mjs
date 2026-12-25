import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'resellertz.db');

let dbInstance = null;

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  const [salt, hashHex] = String(stored || '').split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function getDb(customPath) {
  if (dbInstance && !customPath) return dbInstance;
  const targetPath = customPath || DB_PATH;
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }
  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  migrateSchema(db);
  seedDefaults(db);
  if (!customPath) dbInstance = db;
  return db;
}

function migrateSchema(db) {
  const cols = db.prepare('PRAGMA table_info(resellers)').all().map((c) => c.name);
  const migrations = [
    ['kyc_status', "ALTER TABLE resellers ADD COLUMN kyc_status TEXT NOT NULL DEFAULT 'unverified'"],
    ['tra_tin', 'ALTER TABLE resellers ADD COLUMN tra_tin TEXT'],
    ['tra_cert_filename', 'ALTER TABLE resellers ADD COLUMN tra_cert_filename TEXT'],
    ['tra_cert_path', 'ALTER TABLE resellers ADD COLUMN tra_cert_path TEXT'],
    ['kyc_notes', 'ALTER TABLE resellers ADD COLUMN kyc_notes TEXT'],
    ['api_key_prefix', 'ALTER TABLE resellers ADD COLUMN api_key_prefix TEXT'],
    ['api_key_hash', 'ALTER TABLE resellers ADD COLUMN api_key_hash TEXT'],
  ];
  for (const [col, sql] of migrations) {
    if (!cols.includes(col)) db.exec(sql);
  }
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('super_admin', 'reseller', 'customer')),
      preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK(preferred_lang IN ('en', 'sw')),
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS resellers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      business_name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      custom_domain TEXT,
      logo_url TEXT,
      primary_color TEXT NOT NULL DEFAULT '#1EB53A',
      accent_color TEXT NOT NULL DEFAULT '#00A3DD',
      support_email TEXT NOT NULL,
      support_phone TEXT NOT NULL,
      wallet_balance_tzs INTEGER NOT NULL DEFAULT 0,
      kyc_status TEXT NOT NULL DEFAULT 'unverified' CHECK(kyc_status IN ('unverified', 'pending_review', 'approved', 'rejected')),
      tra_tin TEXT,
      tra_cert_filename TEXT,
      tra_cert_path TEXT,
      kyc_notes TEXT,
      api_key_prefix TEXT,
      api_key_hash TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'suspended')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reseller_customers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      phone TEXT NOT NULL,
      company TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(reseller_id, email)
    );

    CREATE TABLE IF NOT EXISTS domain_tlds (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tld TEXT NOT NULL UNIQUE,
      wholesale_register_tzs INTEGER NOT NULL,
      wholesale_renew_tzs INTEGER NOT NULL,
      wholesale_transfer_tzs INTEGER NOT NULL,
      min_retail_tzs INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS reseller_domain_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      tld_id INTEGER NOT NULL REFERENCES domain_tlds(id) ON DELETE CASCADE,
      retail_register_tzs INTEGER NOT NULL,
      retail_renew_tzs INTEGER NOT NULL,
      retail_transfer_tzs INTEGER NOT NULL,
      UNIQUE(reseller_id, tld_id)
    );

    CREATE TABLE IF NOT EXISTS hosting_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      cpu_cores INTEGER NOT NULL,
      ram_gb INTEGER NOT NULL,
      nvme_gb INTEGER NOT NULL,
      bandwidth_tb INTEGER NOT NULL,
      domains_limit INTEGER NOT NULL,
      email_accounts INTEGER NOT NULL,
      cpanel_included INTEGER NOT NULL DEFAULT 1,
      wholesale_monthly_tzs INTEGER NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS reseller_hosting_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      plan_id INTEGER NOT NULL REFERENCES hosting_plans(id) ON DELETE CASCADE,
      custom_name TEXT,
      retail_monthly_tzs INTEGER NOT NULL,
      UNIQUE(reseller_id, plan_id)
    );

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT NOT NULL UNIQUE,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      customer_id INTEGER REFERENCES reseller_customers(id) ON DELETE SET NULL,
      order_type TEXT NOT NULL CHECK(order_type IN ('domain', 'hosting', 'wallet_topup')),
      item_summary TEXT NOT NULL,
      item_meta_json TEXT NOT NULL DEFAULT '{}',
      wholesale_cost_tzs INTEGER NOT NULL,
      retail_amount_tzs INTEGER NOT NULL,
      transaction_fee_tzs INTEGER NOT NULL DEFAULT 0,
      reseller_profit_tzs INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT 'TZS',
      status TEXT NOT NULL DEFAULT 'pending_payment' CHECK(status IN ('pending_payment', 'paid', 'provisioning', 'active', 'failed', 'cancelled')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      provider TEXT NOT NULL DEFAULT 'sonicpesa',
      provider_order_id TEXT UNIQUE,
      provider_trans_id TEXT,
      payment_method TEXT NOT NULL CHECK(payment_method IN ('mobile_money', 'card', 'international_mobile', 'wallet')),
      phone_or_mask TEXT,
      amount_tzs INTEGER NOT NULL,
      fee_tzs INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'PENDING' CHECK(status IN ('PENDING', 'SUCCESS', 'CANCELLED', 'REJECTED')),
      idempotency_key TEXT UNIQUE,
      raw_payload TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      verified_at TEXT
    );

    CREATE TABLE IF NOT EXISTS domains (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      customer_id INTEGER REFERENCES reseller_customers(id) ON DELETE SET NULL,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      domain_name TEXT NOT NULL,
      tld TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'active', 'expired', 'transferred')),
      nameservers_json TEXT NOT NULL DEFAULT '["ns1.resellertz.co.tz","ns2.resellertz.co.tz"]',
      dns_records_json TEXT NOT NULL DEFAULT '[]',
      whois_privacy INTEGER NOT NULL DEFAULT 0,
      auto_renew INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS hosting_services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      customer_id INTEGER REFERENCES reseller_customers(id) ON DELETE SET NULL,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      plan_id INTEGER NOT NULL REFERENCES hosting_plans(id),
      domain_name TEXT NOT NULL,
      server_ip TEXT NOT NULL DEFAULT '196.41.60.12',
      cpanel_username TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'provisioning' CHECK(status IN ('provisioning', 'active', 'suspended', 'terminated')),
      disk_used_mb INTEGER NOT NULL DEFAULT 0,
      bandwidth_used_mb INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      invoice_number TEXT NOT NULL UNIQUE,
      order_id INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      customer_id INTEGER REFERENCES reseller_customers(id) ON DELETE SET NULL,
      amount_tzs INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'paid', 'void')),
      issued_at TEXT NOT NULL DEFAULT (datetime('now')),
      paid_at TEXT
    );

    CREATE TABLE IF NOT EXISTS support_tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      reseller_id INTEGER NOT NULL REFERENCES resellers(id) ON DELETE CASCADE,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low', 'normal', 'high')),
      status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'resolved')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reseller_id INTEGER REFERENCES resellers(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function seedDefaults(db) {
  const tldCount = db.prepare('SELECT COUNT(*) AS cnt FROM domain_tlds').get().cnt;
  if (tldCount === 0) {
    const insertTld = db.prepare(`
      INSERT INTO domain_tlds (tld, wholesale_register_tzs, wholesale_renew_tzs, wholesale_transfer_tzs, min_retail_tzs)
      VALUES (?, ?, ?, ?, ?)
    `);
    const tlds = [
      ['.co.tz', 22000, 22000, 22000, 25000],
      ['.tz', 35000, 35000, 35000, 40000],
      ['.com', 28000, 29000, 28000, 32000],
      ['.net', 31000, 32000, 31000, 35000],
      ['.org', 30000, 31000, 30000, 34000],
      ['.info', 26000, 28000, 26000, 30000],
      ['.io', 95000, 98000, 95000, 105000],
    ];
    for (const row of tlds) insertTld.run(...row);
  }

  const planCount = db.prepare('SELECT COUNT(*) AS cnt FROM hosting_plans').get().cnt;
  if (planCount === 0) {
    const insertPlan = db.prepare(`
      INSERT INTO hosting_plans (slug, name, description, cpu_cores, ram_gb, nvme_gb, bandwidth_tb, domains_limit, email_accounts, cpanel_included, wholesale_monthly_tzs)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const plans = [
      ['starter-nvme', 'Starter NVMe', 'Fast SSD/NVMe hosting for personal blogs & landing pages', 1, 2, 15, 1, 1, 10, 1, 8000],
      ['business-cpanel', 'Business cPanel', 'Reliable cPanel hosting for Tanzanian SMEs & company sites', 2, 4, 40, 3, 5, 50, 1, 16000],
      ['agency-pro-nvme', 'Agency Pro NVMe', 'High-performance NVMe environment for agencies & e-commerce', 4, 8, 100, 8, 25, 200, 1, 32000],
      ['enterprise-cloud', 'Enterprise Cloud', 'Dedicated-resource cloud hosting for mission-critical apps', 8, 16, 200, 20, 100, 500, 1, 60000],
    ];
    for (const row of plans) insertPlan.run(...row);
  }

  const adminExists = db.prepare("SELECT id FROM users WHERE role = 'super_admin' LIMIT 1").get();
  if (!adminExists) {
    db.prepare(`
      INSERT INTO users (email, password_hash, full_name, phone, role, preferred_lang)
      VALUES (?, ?, ?, ?, 'super_admin', 'en')
    `).run(
      'admin@resellertz.co.tz',
      hashPassword('ResellertzAdmin!2026'),
      'Resellertz Platform Admin',
      '+255700000001'
    );
  }

  const sampleResellerUser = db.prepare("SELECT id FROM users WHERE email = 'reseller@kilimanjarocloud.co.tz'").get();
  if (!sampleResellerUser) {
    const uRes = db.prepare(`
      INSERT INTO users (email, password_hash, full_name, phone, role, preferred_lang)
      VALUES (?, ?, ?, ?, 'reseller', 'en')
    `).run(
      'reseller@kilimanjarocloud.co.tz',
      hashPassword('Kilimanjaro123!'),
      'Juma Mwakalinga',
      '+255712345678'
    );

    const rRes = db.prepare(`
      INSERT INTO resellers (owner_user_id, business_name, slug, custom_domain, primary_color, accent_color, support_email, support_phone, wallet_balance_tzs, kyc_status, tra_tin, tra_cert_filename, api_key_prefix)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'approved', '123-456-789', 'kilimanjaro-tra-cert.pdf', 'rtz_live_demo')
    `).run(
      uRes.lastInsertRowid,
      'Kilimanjaro Cloud',
      'kilimanjaro',
      'kilimanjarocloud.co.tz',
      '#1EB53A',
      '#00A3DD',
      'support@kilimanjarocloud.co.tz',
      '+255712345678',
      250000
    );

    const resellerId = rRes.lastInsertRowid;

    // Seed custom retail domain prices for Kilimanjaro Cloud
    const tlds = db.prepare('SELECT id, wholesale_register_tzs, wholesale_renew_tzs, wholesale_transfer_tzs FROM domain_tlds').all();
    const insertRdp = db.prepare(`
      INSERT INTO reseller_domain_prices (reseller_id, tld_id, retail_register_tzs, retail_renew_tzs, retail_transfer_tzs)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const t of tlds) {
      insertRdp.run(
        resellerId,
        t.id,
        t.wholesale_register_tzs + 7000,
        t.wholesale_renew_tzs + 7000,
        t.wholesale_transfer_tzs + 5000
      );
    }

    // Seed custom retail hosting prices
    const hPlans = db.prepare('SELECT id, name, wholesale_monthly_tzs FROM hosting_plans').all();
    const insertRhp = db.prepare(`
      INSERT INTO reseller_hosting_prices (reseller_id, plan_id, custom_name, retail_monthly_tzs)
      VALUES (?, ?, ?, ?)
    `);
    for (const p of hPlans) {
      insertRhp.run(resellerId, p.id, p.name, p.wholesale_monthly_tzs + 6000);
    }

    // Seed sample customer
    db.prepare(`
      INSERT INTO reseller_customers (reseller_id, full_name, email, phone, company)
      VALUES (?, ?, ?, ?, ?)
    `).run(resellerId, 'Amina Hassan', 'amina@serengetitours.co.tz', '+255754112233', 'Serengeti Tours Ltd');
  }
}

export function writeAuditLog(db, { actorUserId = null, resellerId = null, action, targetType, targetId = null, details = {}, ipAddress = null }) {
  db.prepare(`
    INSERT INTO audit_logs (actor_user_id, reseller_id, action, target_type, target_id, details_json, ip_address)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(actorUserId, resellerId, action, targetType, targetId ? String(targetId) : null, JSON.stringify(details), ipAddress);
}
