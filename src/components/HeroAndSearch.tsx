import { Icon } from '@iconify/react';
import { formatTzs, type Lang, TRANSLATIONS } from '../i18n/translations';

interface HeroAndSearchProps {
  lang: Lang;
  onStartReselling: () => void;
}

export function HeroAndSearch({ lang, onStartReselling }: HeroAndSearchProps) {
  const t = TRANSLATIONS[lang];

  return (
    <section className="bg-white border-b border-slate-200/80">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          {/* Left Column */}
          <div className="lg:col-span-7 space-y-6">
            <h1 className="text-4xl sm:text-5xl lg:text-[52px] font-extrabold text-slate-950 leading-[1.1]">
              Start selling domains and hosting under your own brand
            </h1>

            <p className="text-slate-600 text-base sm:text-[17px] leading-relaxed max-w-xl font-medium">
              Resellertz gives Tanzanian agencies, developers, and IT companies wholesale access to .co.tz &amp; global domains, cloud hosting, and automated API provisioning — billed transparently in TZS.
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                onClick={onStartReselling}
                className="px-6 py-3.5 rounded-xl bg-[#1EB53A] hover:bg-[#17962f] text-white font-bold text-sm inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
              >
                <span>{t.startReselling}</span>
                <Icon icon="solar:arrow-right-linear" className="w-4 h-4" />
              </button>

              <a
                href="#how-it-works"
                className="px-6 py-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-colors"
              >
                See how it works
              </a>
            </div>

            <div className="pt-5 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs font-medium text-slate-600">
              <div className="flex items-center gap-2">
                <Icon icon="solar:verified-check-bold-duotone" className="w-4 h-4 text-[#1EB53A] shrink-0" />
                <span>TRA Certificate Verified</span>
              </div>
              <div className="flex items-center gap-2">
                <Icon icon="solar:wallet-money-bold-duotone" className="w-4 h-4 text-[#00A3DD] shrink-0" />
                <span>Min TZS 250,000 Wallet</span>
              </div>
              <div className="flex items-center gap-2">
                <Icon icon="solar:key-minimalistic-square-bold-duotone" className="w-4 h-4 text-slate-800 shrink-0" />
                <span>Instant API Key &amp; PDF Invoices</span>
              </div>
            </div>
          </div>

          {/* Right Glass SaaS Portal Preview Card */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-slate-200/90 bg-white/90 backdrop-blur-md p-6 shadow-xl shadow-slate-200/60 space-y-5">
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Reseller Portal
                  </div>
                  <div className="text-base font-bold text-slate-950 mt-0.5">
                    Kilimanjaro Cloud Ltd
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold bg-emerald-50 text-[#1EB53A] border border-emerald-200 px-2.5 py-1 rounded-full">
                  <Icon icon="solar:shield-check-bold-duotone" className="w-3.5 h-3.5" />
                  TRA Verified
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                  <div className="text-[11px] text-slate-500 font-semibold">Wallet Balance</div>
                  <div className="text-lg font-extrabold text-slate-950 tabular-nums mt-1">
                    {formatTzs(250000)}
                  </div>
                </div>
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200/70">
                  <div className="text-[11px] text-slate-500 font-semibold">Live API Key</div>
                  <div className="text-xs font-mono font-bold text-[#00A3DD] mt-2">
                    rtz_live_98f2••••
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between text-slate-500 font-semibold">
                  <span>Account Activity</span>
                  <span>Amount</span>
                </div>
                <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/70">
                  <div>
                    <div className="font-semibold text-slate-900">Mobile Money Deposit</div>
                    <div className="text-[11px] text-slate-500 font-mono">INV-RTZ-TOPUP-4821</div>
                  </div>
                  <span className="font-bold text-[#1EB53A] tabular-nums">+{formatTzs(250000)}</span>
                </div>
                <div className="flex items-center justify-between pt-2.5 border-t border-slate-200/70">
                  <div>
                    <div className="font-semibold text-slate-900">TRA Business Certificate</div>
                    <div className="text-[11px] text-slate-500">TIN 123-456-789</div>
                  </div>
                  <span className="font-semibold text-slate-700">Approved</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
