import { useEffect, useState } from 'react';
import { type Lang, TRANSLATIONS } from './i18n/translations';
import { apiFetch, getStoredToken, setStoredToken } from './utils/api';
import { type ActivePage, type AuthUser, Navbar } from './components/Navbar';
import { HeroAndSearch } from './components/HeroAndSearch';
import { HostingAndProfit } from './components/HostingAndProfit';
import { AuthModal } from './components/AuthModal';
import { ResellerDashboard } from './components/ResellerDashboard';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';
import { StorefrontView } from './components/StorefrontView';

export function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activePage, setActivePage] = useState<ActivePage>('public');
  const [storeSlug, setStoreSlug] = useState('kilimanjaro');
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  useEffect(() => {
    if (getStoredToken()) {
      apiFetch<{ status: string; data?: { user: AuthUser } }>('/api/auth/me').then((res) => {
        if (res.ok && res.data?.data?.user) {
          setUser(res.data.data.user);
        } else {
          setStoredToken(null);
        }
      });
    }

    const params = new URLSearchParams(window.location.search);
    const s = params.get('store');
    if (s) {
      setStoreSlug(s);
      setActivePage('storefront');
    }
  }, []);

  const handleNavigate = (page: ActivePage, slug?: string) => {
    if (slug) setStoreSlug(slug);
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' });
    setStoredToken(null);
    setUser(null);
    setActivePage('public');
  };

  const t = TRANSLATIONS[lang];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <Navbar
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'sw' : 'en'))}
        user={user}
        activePage={activePage}
        onNavigate={handleNavigate}
        onOpenAuth={() => setIsAuthOpen(true)}
        onLogout={handleLogout}
      />

      <main className="flex-1">
        {activePage === 'public' && (
          <>
            <HeroAndSearch
              lang={lang}
              onStartReselling={() => {
                if (user) {
                  setActivePage(user.role === 'super_admin' ? 'admin_dashboard' : 'reseller_dashboard');
                } else {
                  setIsAuthOpen(true);
                }
              }}
            />
            <HostingAndProfit
              lang={lang}
              onStartReselling={() => {
                if (user) {
                  setActivePage(user.role === 'super_admin' ? 'admin_dashboard' : 'reseller_dashboard');
                } else {
                  setIsAuthOpen(true);
                }
              }}
            />
          </>
        )}

        {activePage === 'reseller_dashboard' && user && (
          <ResellerDashboard onOpenStorefront={(slug) => handleNavigate('storefront', slug)} />
        )}

        {activePage === 'admin_dashboard' && user?.role === 'super_admin' && (
          <SuperAdminDashboard />
        )}

        {activePage === 'storefront' && <StorefrontView slug={storeSlug} />}
      </main>

      <footer className="bg-slate-950 text-slate-400 border-t border-slate-800">
        <div className="h-1 w-full tz-diagonal-ribbon" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs">
          <div className="font-bold text-white">
            Reseller<span className="text-[#1EB53A]">tz</span> — {t.footerTagline}
          </div>
          <div>© {new Date().getFullYear()} Resellertz Tanzania. All rights reserved.</div>
        </div>
      </footer>

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onAuthenticated={(u) => {
          setUser(u);
          setActivePage(u.role === 'super_admin' ? 'admin_dashboard' : 'reseller_dashboard');
        }}
      />
    </div>
  );
}

export default App;
