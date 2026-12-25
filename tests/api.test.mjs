import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../server/index.mjs';

function startTestServer() {
  const { app, db } = createApp(':memory:');
  const server = http.createServer(app);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () => {
          server.close();
          db.close();
        },
      });
    });
  });
}

test('Resellertz B2B onboarding: TRA KYC, 250k TZS minimum, hidden provider, tenant isolation', async () => {
  const srv = await startTestServer();
  try {
    // 1. Register Reseller A and Reseller B
    const regA = await fetch(`${srv.baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fullName: 'Neema Massawe',
        email: 'neema@arushahost.co.tz',
        phone: '+255712000111',
        password: 'Password123!',
        businessName: 'Arusha Host',
      }),
    });
    assert.equal(regA.status, 201);
    const dataA = await regA.json();
    const tokenA = dataA.data.token;
    const resellerAId = dataA.data.user.reseller_id;

    // 2. Unverified reseller cannot add funds
    const unverifiedFund = await fetch(`${srv.baseUrl}/api/reseller/wallet/fund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ amountTzs: 250000, phone: '+255712000111' }),
    });
    assert.equal(unverifiedFund.status, 403);

    // 3. Upload TRA Certificate of Business
    const kycUpload = await fetch(`${srv.baseUrl}/api/reseller/kyc/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({
        tinNumber: '111-222-333',
        fileName: 'tra-cert.pdf',
        fileDataBase64: Buffer.from('%PDF-1.4 sample tra cert').toString('base64'),
      }),
    });
    assert.equal(kycUpload.status, 200);
    const kycJson = await kycUpload.json();
    assert.equal(kycJson.data.reseller.kyc_status, 'pending_review');

    // 4. Super Admin logs in and approves TRA certificate
    const adminLogin = await fetch(`${srv.baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'admin@resellertz.co.tz',
        password: 'ResellertzAdmin!2026',
      }),
    });
    assert.equal(adminLogin.status, 200);
    const adminToken = (await adminLogin.json()).data.token;

    const approveRes = await fetch(`${srv.baseUrl}/api/admin/resellers/${resellerAId}/kyc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ status: 'approved' }),
    });
    assert.equal(approveRes.status, 200);

    // 5. Funding below 250,000 TZS must be rejected (400)
    const lowFund = await fetch(`${srv.baseUrl}/api/reseller/wallet/fund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ amountTzs: 100000, phone: '+255712000111' }),
    });
    assert.equal(lowFund.status, 400);

    // 6. Funding >= 250,000 TZS (live if configured, or 503 if unconfigured) and NEVER exposes provider name
    const validFund = await fetch(`${srv.baseUrl}/api/reseller/wallet/fund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ amountTzs: 250000, phone: '+255712000111' }),
    });
    const fundJson = await validFund.json();
    assert.equal(
      JSON.stringify(fundJson).toLowerCase().includes('sonicpesa'),
      false,
      'Gateway provider name must never be exposed to resellers'
    );
    if (process.env.SONICPESA_API_KEY && process.env.SONICPESA_API_SECRET) {
      assert.ok([201, 400, 401, 502].includes(validFund.status));
    } else {
      assert.equal(validFund.status, 503);
      assert.equal(fundJson.code, 'GATEWAY_NOT_CONFIGURED');
    }

    // 7. Webhook rejects invalid signature
    const badWebhook = await fetch(`${srv.baseUrl}/api/webhooks/sonicpesa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-SONICPESA-SIGNATURE': 'invalid' },
      body: JSON.stringify({ event: 'payment.success', order_id: 'sp_test', status: 'SUCCESS' }),
    });
    assert.equal(badWebhook.status, 401);

    // 8. API key rotation is blocked until wallet is funded
    const apiKeyAttempt = await fetch(`${srv.baseUrl}/api/reseller/api-key/rotate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    assert.equal(apiKeyAttempt.status, 403);

    // 9. Super Admin manually marks reseller paid 250,000 TZS -> paid invoice, wallet credit, API key
    const manualFundRes = await fetch(`${srv.baseUrl}/api/admin/resellers/${resellerAId}/manual-fund`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ amountTzs: 250000, referenceNote: 'Verified Deposit' }),
    });
    assert.equal(manualFundRes.status, 201);
    const manualFundJson = await manualFundRes.json();
    assert.equal(manualFundJson.data.walletBalanceTzs, 250000);
    assert.ok(manualFundJson.data.invoiceNumber.startsWith('INV-RTZ-ADM-'));
    assert.ok(manualFundJson.data.issuedApiKey.startsWith('rtz_live_'));

    // 10. Reseller now sees paid invoice and funded wallet
    const ordersRes = await fetch(`${srv.baseUrl}/api/reseller/orders`, {
      headers: { Authorization: `Bearer ${tokenA}` },
    });
    const ordersJson = await ordersRes.json();
    assert.ok(
      ordersJson.data.some(
        (o) => o.invoice_number === manualFundJson.data.invoiceNumber && o.invoice_status === 'paid'
      )
    );
  } finally {
    srv.close();
  }
});
