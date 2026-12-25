import { useState } from 'react';
import { Icon } from '@iconify/react';
import { formatTzs, type Lang, TRANSLATIONS } from '../i18n/translations';

interface HostingAndProfitProps {
  lang: Lang;
  onStartReselling: () => void;
}

const FAQS = [
  {
    q: 'Why do I need to upload a TRA Certificate of Business?',
    a: 'Resellertz is a dedicated B2B wholesale infrastructure platform. Verifying your TRA TIN and certificate ensures only legitimate Tanzanian businesses, agencies, and developers access wholesale rates and API provisioning.',
  },
  {
    q: 'What is the minimum wallet deposit to activate my API key?',
    a: 'Once your TRA certificate is approved by our team, you can fund your reseller wallet with a minimum of TZS 250,000 via Mobile Money. Your Reseller API Key and PDF tax invoice are issued immediately upon payment confirmation.',
  },
  {
    q: 'Which Mobile Money networks are supported?',
    a: 'You can fund your wallet using Vodacom M-Pesa, Tigo Pesa (Mixx by Yas), Airtel Money, and Halopesa directly from your reseller dashboard.',
  },
  {
    q: 'Does Resellertz contact or market to my customers?',
    a: 'Never. Resellertz operates strictly behind the scenes as your wholesale technology partner. Your customers only see your brand, your invoices, and your support channels.',
  },
];

export function HostingAndProfit({ lang, onStartReselling }: HostingAndProfitProps) {
  const t = TRANSLATIONS[lang];
  const [wholesaleTzs, setWholesaleTzs] = useState(16000);
  const [retailTzs, setRetailTzs] = useState(28000);
  const [customers, setCustomers] = useState(25);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  const profitPerSale = Math.max(0, retailTzs - wholesaleTzs);
  const monthlyProfit = profitPerSale * customers;

  return (
    <div className="bg-[#f8fafc]">
      {/* Everything you sell, from one account */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-950 leading-tight">
            Everything you sell, from one account
          </h2>
          <p className="text-slate-600 mt-3 text-sm sm:text-base font-medium">
            Built for Tanzanian agencies, web developers, and hosting businesses who want full control over pricing and client billing.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200/90 p-7 shadow-xs">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 text-[#1EB53A] flex items-center justify-center mb-5">
              <Icon icon="solar:global-bold-duotone" className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-950 mb-2">Domain Reselling API</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Automate .co.tz, .tz, .com, .net, and .org registrations, renewals, and DNS management directly from your own platform.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 p-7 shadow-xs">
            <div className="w-11 h-11 rounded-xl bg-sky-50 text-[#00A3DD] flex items-center justify-center mb-5">
              <Icon icon="solar:server-square-bold-duotone" className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-950 mb-2">White-Label Cloud Hosting</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Provision NVMe &amp; cPanel accounts for your clients with custom retail pricing, suspension controls, and zero platform branding.
            </p>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/90 p-7 shadow-xs">
            <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-5">
              <Icon icon="solar:document-text-bold-duotone" className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-bold text-slate-950 mb-2">TZS Wallet &amp; Tax Invoices</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Fund your account in Tanzanian Shillings via Mobile Money and download clean, audit-ready PDF invoices for every transaction.
            </p>
          </div>
        </div>
      </section>

      {/* Start in three steps */}
      <section id="how-it-works" className="bg-white border-y border-slate-200/80 py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-xl mx-auto mb-12">
            <h2 className="text-2xl sm:text-4xl font-extrabold text-slate-950">
              Start in three steps
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs font-bold uppercase tracking-wider text-[#1EB53A] mb-2">Step 01</div>
              <h3 className="text-lg font-bold text-slate-950 mb-2">Register &amp; Upload TRA</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Create your reseller account and upload your TRA Certificate of Business with your TIN for verification.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs font-bold uppercase tracking-wider text-[#00A3DD] mb-2">Step 02</div>
              <h3 className="text-lg font-bold text-slate-950 mb-2">Fund Wallet (Min 250,000 TZS)</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Once approved, top up at least TZS 250,000 via Mobile Money and receive your official PDF invoice instantly.
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200/80">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-900 mb-2">Step 03</div>
              <h3 className="text-lg font-bold text-slate-950 mb-2">Get API Key &amp; Sell</h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                Your live Reseller API Key unlocks automatically so you can provision domains and hosting for your customers.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Margin Simulator */}
      <section id="calculator" className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <div className="text-center max-w-2xl mx-auto mb-10">
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950">{t.profitCalcTitle}</h2>
          <p className="text-slate-600 mt-2 text-sm sm:text-base font-medium">{t.profitCalcSubtitle}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
          <div className="space-y-5">
            <div>
              <label className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                <span>{t.wholesaleCost}</span>
                <span className="font-bold text-slate-950 tabular-nums">{formatTzs(wholesaleTzs)}</span>
              </label>
              <input
                type="range"
                min={8000}
                max={60000}
                step={2000}
                value={wholesaleTzs}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setWholesaleTzs(val);
                  if (retailTzs < val) setRetailTzs(val + 5000);
                }}
                className="w-full accent-slate-900"
              />
            </div>

            <div>
              <label className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                <span>{t.yourSellingPrice}</span>
                <span className="font-bold text-[#1EB53A] tabular-nums">{formatTzs(retailTzs)}</span>
              </label>
              <input
                type="range"
                min={wholesaleTzs}
                max={120000}
                step={1000}
                value={retailTzs}
                onChange={(e) => setRetailTzs(Number(e.target.value))}
                className="w-full accent-[#1EB53A]"
              />
            </div>

            <div>
              <label className="flex justify-between text-xs font-semibold text-slate-700 mb-1.5">
                <span>{t.monthlyCustomers}</span>
                <span className="font-bold text-slate-950 tabular-nums">{customers}</span>
              </label>
              <input
                type="range"
                min={5}
                max={250}
                step={5}
                value={customers}
                onChange={(e) => setCustomers(Number(e.target.value))}
                className="w-full accent-[#00A3DD]"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600 font-medium">{t.expectedProfit}</span>
              <span className="font-bold text-[#1EB53A] tabular-nums">{formatTzs(profitPerSale)}</span>
            </div>
            <div className="border-t border-slate-200 pt-4">
              <div className="text-xs text-slate-500 font-semibold uppercase tracking-wider">
                {t.projectedMonthlyProfit}
              </div>
              <div className="text-3xl font-extrabold text-slate-950 tabular-nums mt-1">
                {formatTzs(monthlyProfit)}
              </div>
              <p className="text-xs text-slate-500 mt-1 tabular-nums">
                Annualized: {formatTzs(monthlyProfit * 12)} / year
              </p>
            </div>
            <button
              onClick={onStartReselling}
              className="w-full py-3 rounded-xl bg-slate-950 hover:bg-slate-800 text-white font-bold text-sm cursor-pointer transition-colors"
            >
              {t.startReselling}
            </button>
          </div>
        </div>
      </section>

      {/* Pay with Mobile Money */}
      <section className="bg-slate-950 text-white py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl sm:text-3xl font-extrabold">Pay with mobile money</h2>
            <p className="text-slate-300 text-sm mt-1.5">
              Fund your reseller wallet seamlessly in TZS using Tanzania&apos;s major mobile money networks.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 text-xs font-bold">
            {['Vodacom M-Pesa', 'Tigo Pesa', 'Airtel Money', 'Halopesa'].map((net) => (
              <span
                key={net}
                className="px-4 py-2 rounded-lg bg-white/10 border border-white/15 text-white"
              >
                {net}
              </span>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 text-center mb-8">
          Frequently Asked Questions
        </h2>
        <div className="space-y-3">
          {FAQS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="bg-white rounded-xl border border-slate-200 overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 font-bold text-sm text-slate-950 cursor-pointer"
                >
                  <span>{item.q}</span>
                  <Icon
                    icon={isOpen ? 'solar:alt-arrow-up-linear' : 'solar:alt-arrow-down-linear'}
                    className="w-4 h-4 text-slate-500 shrink-0"
                  />
                </button>
                {isOpen && (
                  <div className="px-5 pb-4 text-sm text-slate-600 leading-relaxed border-t border-slate-100 pt-3">
                    {item.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
