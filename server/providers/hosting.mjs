const WHM_API_URL = (process.env.WHM_API_URL || '').trim();
const WHM_API_TOKEN = (process.env.WHM_API_TOKEN || '').trim();

export function getHostingConfigStatus() {
  return {
    provider: 'cPanel / WHM Provisioning Engine',
    configured: Boolean(WHM_API_URL && WHM_API_TOKEN),
    requiredEnvVars: ['WHM_API_URL', 'WHM_API_TOKEN'],
  };
}

export async function provisionHostingAccount({ domainName, username, planSlug }) {
  if (!WHM_API_URL || !WHM_API_TOKEN) {
    return {
      provisioned: false,
      status: 'pending_whm_config',
      message:
        'WHM/cPanel provisioning API not configured. Set WHM_API_URL and WHM_API_TOKEN in .env for automated cPanel account creation.',
      cpanelUsername: username,
      domain: domainName,
      planSlug,
    };
  }

  const url = `${WHM_API_URL.replace(/\/+$/, '')}/json-api/createacct?api.version=1&username=${encodeURIComponent(
    username
  )}&domain=${encodeURIComponent(domainName)}&plan=${encodeURIComponent(planSlug)}`;

  const res = await fetch(url, {
    headers: {
      Authorization: `whm root:${WHM_API_TOKEN}`,
    },
  });

  const data = await res.json();
  return {
    provisioned: res.ok && data?.metadata?.result === 1,
    status: res.ok && data?.metadata?.result === 1 ? 'active' : 'failed',
    data,
  };
}
