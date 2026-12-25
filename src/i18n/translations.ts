export type Lang = 'en' | 'sw';

export function formatTzs(amount: number): string {
  return `TZS ${Math.round(amount).toLocaleString('en-TZ')}`;
}

export const TRANSLATIONS: Record<
  Lang,
  {
    brandPositioning: string;
    heroTitle: string;
    heroSubtitle: string;
    startReselling: string;
    exploreStorefront: string;
    domainSearchPlaceholder: string;
    searchDomain: string;
    available: string;
    taken: string;
    howItWorks: string;
    hostingTitle: string;
    hostingSubtitle: string;
    profitCalcTitle: string;
    profitCalcSubtitle: string;
    wholesaleCost: string;
    yourSellingPrice: string;
    expectedProfit: string;
    monthlyCustomers: string;
    projectedMonthlyProfit: string;
    navHome: string;
    navDomains: string;
    navHosting: string;
    navCalculator: string;
    navStorefront: string;
    signIn: string;
    dashboard: string;
    logout: string;
    footerTagline: string;
  }
> = {
  en: {
    brandPositioning: 'Your Business. Your Brand. Your Digital Infrastructure.',
    heroTitle: "Empowering Tanzania's Digital Entrepreneurs.",
    heroSubtitle:
      'Launch your own white-label domain and web hosting business in minutes. Set your own TZS prices, accept Mobile Money & cards, and keep every shilling of your profit.',
    startReselling: 'Start Your Reseller Business',
    exploreStorefront: 'Preview White-Label Storefront',
    domainSearchPlaceholder: 'Search a domain name (e.g. biashara.co.tz)',
    searchDomain: 'Check Availability',
    available: 'Available',
    taken: 'Registered',
    howItWorks: 'How Resellertz Works',
    hostingTitle: 'High-Speed NVMe & cPanel Hosting Plans',
    hostingSubtitle: 'Transparent wholesale rates in TZS. Brand and price them however you want.',
    profitCalcTitle: 'Transparent Reseller Profit Calculator',
    profitCalcSubtitle: 'See exactly what you pay wholesale, what you charge, and your net profit in TZS.',
    wholesaleCost: 'Wholesale Cost',
    yourSellingPrice: 'Your Selling Price',
    expectedProfit: 'Profit per Sale',
    monthlyCustomers: 'Customers / Month',
    projectedMonthlyProfit: 'Projected Monthly Profit',
    navHome: 'Platform',
    navDomains: 'Domains',
    navHosting: 'Hosting',
    navCalculator: 'Profit Calculator',
    navStorefront: 'Live Storefront',
    signIn: 'Sign In / Register',
    dashboard: 'Dashboard',
    logout: 'Sign Out',
    footerTagline: 'Built for Tanzania. Designed for Business. Powered by Technology.',
  },
  sw: {
    brandPositioning: 'Biashara Yako. Chapa Yako. Miundombinu Yako ya Kidijitali.',
    heroTitle: 'Kuwawezesha Wajasiriamali wa Kidijitali Tanzania.',
    heroSubtitle:
      'Anzisha biashara yako binafsi ya kuuza vikoa (domains) na web hosting kwa dakika chache. Weka bei zako kwa TZS, pokea malipo ya simu na kadi, na ukuze faida yako.',
    startReselling: 'Anza Biashara Yako Leo',
    exploreStorefront: 'Tazama Duka la Mfano',
    domainSearchPlaceholder: 'Tafuta jina la kikoa (mfano: biashara.co.tz)',
    searchDomain: 'Kagua Upatikanaji',
    available: 'Kinapatikana',
    taken: 'Kimesajiliwa',
    howItWorks: 'Jinsi Resellertz Inavyofanya Kazi',
    hostingTitle: 'Vifurushi vya NVMe & cPanel Hosting',
    hostingSubtitle: 'Bei za jumla zilizo wazi kwa TZS. Panga bei zako za rejareja upendavyo.',
    profitCalcTitle: 'Kikokotoo cha Faida ya Mchuuzi',
    profitCalcSubtitle: 'Ona gharama ya jumla, bei yako ya kuuza, na faida halisi kwa TZS.',
    wholesaleCost: 'Gharama ya Jumla',
    yourSellingPrice: 'Bei Yako ya Kuuza',
    expectedProfit: 'Faida kwa Mauzo',
    monthlyCustomers: 'Wateja / Mwezi',
    projectedMonthlyProfit: 'Makadirio ya Faida kwa Mwezi',
    navHome: 'Jukwaa',
    navDomains: 'Vikoa',
    navHosting: 'Hosting',
    navCalculator: 'Kikokotoo',
    navStorefront: 'Duka la Mfano',
    signIn: 'Ingia / Jisajili',
    dashboard: 'Dashibodi',
    logout: 'Ondoka',
    footerTagline: 'Imejengwa kwa Tanzania. Imeundwa kwa Biashara. Inaendeshwa na Teknolojia.',
  },
};
