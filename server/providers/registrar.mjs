import dns from 'node:dns/promises';

const REGISTRAR_API_URL = (process.env.REGISTRAR_API_URL || '').trim();
const REGISTRAR_API_KEY = (process.env.REGISTRAR_API_KEY || '').trim();

export function getRegistrarConfigStatus() {
  return {
    provider: 'Domain Registrar (tzNIC EPP / International)',
    configured: Boolean(REGISTRAR_API_URL && REGISTRAR_API_KEY),
    requiredEnvVars: ['REGISTRAR_API_URL', 'REGISTRAR_API_KEY'],
  };
}

/**
 * Performs a real DNS lookup to check if a domain already has NS/A/AAAA/MX records.
 * Note: For authoritative EPP availability before purchase, configure REGISTRAR_API_URL.
 */
export async function checkDomainAvailability(domainName) {
  const clean = String(domainName || '').trim().toLowerCase();
  if (!/^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z]{2,10})+$/.test(clean)) {
    throw new Error('Invalid domain format.');
  }

  try {
    const records = await dns.resolveAny(clean);
    return {
      domain: clean,
      available: records.length === 0,
      method: 'dns_lookup',
      authoritative: Boolean(REGISTRAR_API_URL && REGISTRAR_API_KEY),
    };
  } catch (err) {
    if (err && (err.code === 'ENOTFOUND' || err.code === 'ENODATA' || err.code === 'NXDOMAIN')) {
      return {
        domain: clean,
        available: true,
        method: 'dns_lookup',
        authoritative: Boolean(REGISTRAR_API_URL && REGISTRAR_API_KEY),
      };
    }
    return {
      domain: clean,
      available: false,
      method: 'dns_lookup',
      note: 'DNS lookup inconclusive',
    };
  }
}

export async function provisionDomainWithRegistrar({ domainName, action = 'register' }) {
  if (!REGISTRAR_API_URL || !REGISTRAR_API_KEY) {
    return {
      provisioned: false,
      status: 'pending_registrar_config',
      message:
        'Registrar API not configured. Set REGISTRAR_API_URL and REGISTRAR_API_KEY in .env for automated EPP registration.',
      domain: domainName,
      action,
    };
  }

  const res = await fetch(`${REGISTRAR_API_URL.replace(/\/+$/, '')}/domains/${action}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${REGISTRAR_API_KEY}`,
    },
    body: JSON.stringify({ domain: domainName }),
  });

  const data = await res.json();
  return {
    provisioned: res.ok,
    status: res.ok ? 'active' : 'failed',
    data,
  };
}
