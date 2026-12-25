# RESELLERTZ_MASTER_SPEC.md
**Platform Name:** Resellertz  
**Positioning:** *"Your Business. Your Brand. Your Digital Infrastructure."*  
**Tagline:** *"Empowering Tanzania's Digital Entrepreneurs."*  
**Primary Market:** Tanzania 🇹🇿 (Currency: `TZS`, Languages: English `en` & Swahili `sw`, Phone: `+255`)

---

## 1. Visual Identity & Brand System
Inspired by the Tanzanian national flag without overusing raw flag imagery:
- **Tanzanian Green:** `#1EB53A` (Primary growth, active states, profit badges, primary CTAs)
- **Tanzanian Yellow:** `#FCD116` (Accent highlights, diagonal border stripe, key badges)
- **Tanzanian Black:** `#000000` (High-contrast typography, diagonal structural stripe, dark headers)
- **Tanzanian Blue:** `#00A3DD` (Cloud infrastructure, links, technology accents)
- **Neutrals:** `#FFFFFF`, `#F8FAFC`, `#F1F5F9`, `#0F172A`, `#475569`

A signature **diagonal black-and-gold stripe accent** (`linear-gradient(135deg, ...)`) is used subtly in hero dividers, cards, and branded PDF invoices.

---

## 2. System & Multi-Tenant Architecture
- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 + Lucide Icons + jsPDF (branded invoices)
- **Backend:** Express 5 (`server/index.mjs`) + modular route/provider architecture (`server/`)
- **Database:** SQLite via Node 22 built-in `node:sqlite` (`DatabaseSync`) stored in `data/resellertz.db` with `WAL` mode and `FOREIGN KEYS = ON`
- **Multi-Tenant Isolation:**
  - Every reseller owns a `resellers` tenant record (`id`, `owner_user_id`, `slug`, `custom_domain`, `logo_url`, `primary_color`, `accent_color`).
  - All `reseller_customers`, `reseller_domain_prices`, `reseller_hosting_prices`, `orders`, `transactions`, `domains`, `hosting_services`, `invoices`, and `support_tickets` are scoped by `reseller_id`.
  - Server-side middleware enforces RBAC (`super_admin`, `reseller`, `customer`) and tenant ownership checks on every query and mutation.

---

## 3. Database Schema
1. `users` — Accounts (`id`, `email`, `password_hash`, `full_name`, `phone`, `role`, `preferred_lang`, `created_at`)
2. `sessions` — Hashed bearer/cookie sessions (`id`, `user_id`, `token_hash`, `expires_at`, `created_at`)
3. `resellers` — White-label tenant businesses (`id`, `owner_user_id`, `business_name`, `slug`, `custom_domain`, `logo_url`, `primary_color`, `accent_color`, `support_email`, `support_phone`, `wallet_balance_tzs`, `status`, `created_at`)
4. `reseller_customers` — End-customers per reseller (`id`, `reseller_id`, `user_id`, `full_name`, `email`, `phone`, `company`, `created_at`)
5. `domain_tlds` — Wholesale TLD catalog (`.co.tz`, `.tz`, `.com`, `.net`, `.org`, `.info`, `.io`)
6. `reseller_domain_prices` — Per-reseller retail TZS overrides
7. `hosting_plans` — Wholesale hosting tiers (NVMe / cPanel)
8. `reseller_hosting_prices` — Per-reseller retail TZS overrides & custom plan names
9. `orders` — Server-computed financial records (`wholesale_cost_tzs`, `retail_amount_tzs`, `transaction_fee_tzs`, `reseller_profit_tzs`, `status`)
10. `transactions` — Payment gateway records with `idempotency_key`, `provider_order_id`, `provider_trans_id`, `status`, `verified_at`
11. `domains` — Provisioned domains, nameservers, DNS records JSON, expiry, auto-renew
12. `hosting_services` — Provisioned hosting accounts, cPanel username, IP, disk/bandwidth usage, suspension state
13. `invoices` — White-label invoices linked to orders & resellers
14. `support_tickets` — Tenant-scoped support tickets
15. `audit_logs` — Immutable security & financial audit trail

---

## 4. External Provider Integrations (No Mocked Confirmations)
- **Payments (`server/providers/sonicpesa.mjs`):**
  - Uses SonicPesa REST API v1.0 (`SONICPESA_BASE_URL`, `SONICPESA_API_KEY`, `SONICPESA_API_SECRET`) strictly server-side. The provider name is never exposed to resellers in the UI.
  - Supports Mobile Money Push USSD (`/payment/create_order`), Status Polling (`/payment/order_status`), and HMAC-SHA256 Webhook verification (`X-SONICPESA-SIGNATURE`).
  - **Strict Rule:** If credentials are missing, returns HTTP `503 GATEWAY_NOT_CONFIGURED`. Orders are **never** marked `paid` without verified provider confirmation.
- **Reseller Onboarding & KYC Gate:**
  - Resellers register -> upload **TRA Certificate of Business** + TIN -> Super Admin approves -> Reseller funds wallet (minimum **250,000 TZS**) via Mobile Money -> Wallet credited, PDF Invoice generated, and **Reseller API Key** (`rtz_live_...`) issued.
- **Domain Registrar (`server/providers/registrar.mjs`):**
  - Performs real DNS availability checks via `node:dns/promises`.
  - Live registration/transfer/EPP operations require `REGISTRAR_API_URL` and `REGISTRAR_API_KEY` (e.g., tzNIC EPP / ResellerClub / NameSilo adapter); otherwise reports `PROVIDER_NOT_CONFIGURED`.
- **Hosting Provisioning (`server/providers/hosting.mjs`):**
  - cPanel / WHM JSON API adapter requiring `WHM_API_URL` and `WHM_API_TOKEN`.

---

## 5. Implementation Roadmap
1. **Phase 1 (Core Foundation):** `RESELLERTZ_MASTER_SPEC.md`, SQLite schema & seed data, scrypt auth + RBAC + rate limiting.
2. **Phase 2 (Providers & API):** SonicPesa, Registrar, Hosting adapters, Reseller/Storefront/SuperAdmin REST endpoints, server-side TZS margin engine, audit logging.
3. **Phase 3 (Frontend & White-Label):** Bilingual (`en`/`sw`) Public Website, Domain Search, Profit Calculator, Reseller Dashboard, White-Label Storefront (`/store/:slug`), Super Admin Dashboard, Branded PDF Invoices.
4. **Phase 4 (Verification):** Automated backend API & security isolation tests (`node --test`), TypeScript & Vite production build verification.
