import { Icon } from '@iconify/react';
import { type Lang, TRANSLATIONS } from '../i18n/translations';
import { ResellertzLogo } from './ResellertzLogo';

export type ActivePage = 'public' | 'reseller_dashboard' | 'admin_dashboard' | 'storefront';

export interface AuthUser {
  id: number;
  email: string;
  full_name: string;
  phone: string;
  role: 'super_admin' | 'reseller' | 'customer';
  preferred_lang: Lang;
  reseller_id?: number;
  business_name?: string;
  reseller_slug?: string;
}

interface NavbarProps {
  lang: Lang;
  onToggleLang: () => void;
  user: AuthUser | null;
  activePage: ActivePage;
  onNavigate: (page: ActivePage, storeSlug?: string) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function Navbar({
  lang,
  onToggleLang,
  user,
  activePage,
  onNavigate,
  onOpenAuth,
  onLogout,
}: NavbarProps) {
  const t = TRANSLATIONS[lang];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-slate-200/80">
      <div className="h-1 w-full tz-diagonal-ribbon" />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        <button
          onClick={() => onNavigate('public')}
          className="flex items-center gap-3 text-left cursor-pointer"
        >
          <ResellertzLogo size={34} />
          <div className="leading-none">
            <div className="text-base font-extrabold tracking-tight text-slate-950">
              Reseller<span className="text-[#1EB53A]">tz</span>
            </div>
            <div className="text-[10px] font-medium text-slate-500 mt-0.5">
              Tanzania Wholesale Infrastructure
            </div>
          </div>
        </button>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          <button
            onClick={() => onNavigate('public')}
            className={`hover:text-slate-950 transition-colors cursor-pointer ${
              activePage === 'public' ? 'text-slate-950 font-semibold' : ''
            }`}
          >
            {t.navHome}
          </button>
          <a
            href="#how-it-works"
            onClick={() => onNavigate('public')}
            className="hover:text-slate-950 transition-colors"
          >
            {t.howItWorks}
          </a>
          <a
            href="#calculator"
            onClick={() => onNavigate('public')}
            className="hover:text-slate-950 transition-colors"
          >
            {t.navCalculator}
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <button
            onClick={onToggleLang}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
            title="Switch Language (English / Kiswahili)"
          >
            <Icon icon="solar:global-bold-duotone" className="w-4 h-4 text-[#00A3DD]" />
            <span>{lang.toUpperCase()}</span>
          </button>

          {!user ? (
            <button
              onClick={onOpenAuth}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
            >
              <Icon icon="solar:user-check-bold-duotone" className="w-4 h-4 text-[#1EB53A]" />
              <span>{t.signIn}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              {user.role === 'super_admin' ? (
                <button
                  onClick={() => onNavigate('admin_dashboard')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-950 text-[#FCD116] text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <Icon icon="solar:shield-user-bold-duotone" className="w-4 h-4" />
                  <span>Super Admin</span>
                </button>
              ) : (
                <button
                  onClick={() => onNavigate('reseller_dashboard')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#1EB53A] hover:bg-[#17962f] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <Icon icon="solar:widget-5-bold-duotone" className="w-4 h-4" />
                  <span>{t.dashboard}</span>
                </button>
              )}

              <button
                onClick={onLogout}
                className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:text-red-600 hover:border-red-200 cursor-pointer"
                title={t.logout}
                aria-label={t.logout}
              >
                <Icon icon="solar:logout-2-bold-duotone" className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
