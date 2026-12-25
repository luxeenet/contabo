const rawName = (import.meta.env.VITE_BRAND_NAME as string | undefined)?.trim() || 'SpaceHost';

export const BRAND = {
  name: rawName,
  slug: rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'spacehost',
  tagline: (import.meta.env.VITE_BRAND_TAGLINE as string | undefined)?.trim() || 'Cloud & Bare Metal',
  supportEmail:
    (import.meta.env.VITE_SUPPORT_EMAIL as string | undefined)?.trim() ||
    `support@${rawName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'spacehost'}.cloud`,
  domain:
    (import.meta.env.VITE_BRAND_DOMAIN as string | undefined)?.trim() ||
    `${rawName.toLowerCase().replace(/[^a-z0-9]/g, '') || 'spacehost'}.cloud`,
  usdToTzsRate: Number(import.meta.env.VITE_USD_TO_TZS_RATE) || 2650,
};
