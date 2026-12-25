import crypto from 'node:crypto';

const SONICPESA_BASE_URL = (
  process.env.SONICPESA_BASE_URL || 'https://api.sonicpesa.com/api/v1'
).replace(/\/+$/, '');
const SONICPESA_API_KEY = (process.env.SONICPESA_API_KEY || '').trim();
const SONICPESA_API_SECRET = (process.env.SONICPESA_API_SECRET || '').trim();

export function getSonicPesaConfigStatus() {
  const configured = Boolean(SONICPESA_API_KEY && SONICPESA_API_SECRET);
  return {
    provider: 'SonicPesa',
    configured,
    baseUrl: SONICPESA_BASE_URL,
    requiredEnvVars: ['SONICPESA_API_KEY', 'SONICPESA_API_SECRET'],
  };
}

function getHeaders() {
  return {
    'Content-Type': 'application/json',
    'X-API-KEY': SONICPESA_API_KEY,
    'X-API-SECRET': SONICPESA_API_SECRET,
  };
}

export function normalizeTzPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 10) {
    return `255${digits.slice(1)}`;
  }
  return digits;
}

export async function createSonicPesaOrder({
  paymentMethod,
  buyerEmail,
  buyerName,
  buyerPhone,
  amountTzs,
  countryCode = 'TZ',
  mno = 'Mpesa',
  redirectUrl,
}) {
  if (!SONICPESA_API_KEY || !SONICPESA_API_SECRET) {
    return {
      ok: false,
      statusCode: 503,
      code: 'GATEWAY_NOT_CONFIGURED',
      message:
        'Mobile Money payment gateway is currently not configured by the platform administrator. Please try again later or contact support.',
    };
  }

  const normalizedPhone = normalizeTzPhone(buyerPhone);
  let endpoint = `${SONICPESA_BASE_URL}/payment/create_order`;
  let payload;

  if (paymentMethod === 'card') {
    endpoint = `${SONICPESA_BASE_URL}/payment/create_card_order`;
    payload = {
      buyer_email: buyerEmail,
      buyer_name: buyerName,
      buyer_phone: normalizedPhone || '255700000000',
      amount: Math.round(amountTzs),
      currency: 'TZS',
      redirect_url: redirectUrl,
      billing_country: countryCode,
    };
  } else if (paymentMethod === 'international_mobile' || countryCode !== 'TZ') {
    payload = {
      payment_method: 'international_mobile',
      buyer_email: buyerEmail,
      buyer_name: buyerName,
      buyer_phone: normalizedPhone,
      amount: Math.round(amountTzs),
      currency: 'TZS',
      country: countryCode,
      mno,
    };
  } else {
    payload = {
      buyer_email: buyerEmail,
      buyer_name: buyerName,
      buyer_phone: normalizedPhone,
      amount: Math.round(amountTzs),
      currency: 'TZS',
    };
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify(payload),
  });

  const rawText = await res.text();
  let data = {};
  try {
    data = rawText ? JSON.parse(rawText) : {};
  } catch {
    data = { status: 'error', message: rawText.slice(0, 200) };
  }

  if (!res.ok || data.status !== 'success') {
    console.error('[PaymentGateway] create_order failed:', res.status, JSON.stringify(data));
  }

  return {
    ok: res.ok && data.status === 'success',
    statusCode: res.status,
    data,
  };
}

export async function checkSonicPesaOrderStatus(orderId) {
  if (!SONICPESA_API_KEY || !SONICPESA_API_SECRET) {
    return {
      ok: false,
      statusCode: 503,
      code: 'PROVIDER_NOT_CONFIGURED',
      message: 'SonicPesa credentials are not configured.',
    };
  }

  const res = await fetch(`${SONICPESA_BASE_URL}/payment/order_status`, {
    method: 'POST',
    headers: getHeaders(),
    body: JSON.stringify({ order_id: orderId }),
  });

  const data = await res.json();
  return {
    ok: res.ok && data.status === 'success',
    statusCode: res.status,
    data,
  };
}

export function verifySonicPesaWebhookSignature(rawBody, signatureHeader) {
  if (!SONICPESA_API_SECRET || !rawBody || !signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', SONICPESA_API_SECRET)
    .update(rawBody)
    .digest('hex');

  const sigBuf = Buffer.from(String(signatureHeader));
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}
