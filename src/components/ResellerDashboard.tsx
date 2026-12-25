import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { formatTzs } from '../i18n/translations';
import { apiFetch } from '../utils/api';
import { generateWhiteLabelInvoicePdf } from '../utils/generateInvoicePdf';

type Tab = 'overview' | 'wallet' | 'api' | 'pricing' | 'customers' | 'services' | 'orders' | 'branding' | 'support';

interface ResellerProfile {
  id: number;
  business_name: string;
  slug: string;
  custom_domain: string | null;
  logo_url: string | null;
  primary_color: string;
  accent_color: string;
  support_email: string;
  support_phone: string;
  wallet_balance_tzs: number;
  kyc_status: 'unverified' | 'pending_review' | 'approved' | 'rejected';
  tra_tin: string | null;
  tra_cert_filename: string | null;
  kyc_notes: string | null;
  api_key_prefix: string | null;
}

interface ResellerDashboardProps {
  onOpenStorefront: (slug: string) => void;
}

export function ResellerDashboard({ onOpenStorefront }: ResellerDashboardProps) {
  const [tab, setTab] = useState<Tab>('overview');
  const [reseller, setReseller] = useState<ResellerProfile | null>(null);
  const [metrics, setMetrics] = useState({
    total_orders: 0,
    total_revenue_tzs: 0,
    total_profit_tzs: 0,
    customers_count: 0,
    domains_count: 0,
    hosting_count: 0,
  });

  const [domainPrices, setDomainPrices] = useState<any[]>([]);
  const [hostingPrices, setHostingPrices] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [domains, setDomains] = useState<any[]>([]);
  const [hostingServices, setHostingServices] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [tickets, setTickets] = useState<any[]>([]);
  const [notice, setNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  // TRA KYC Upload state
  const [tinNumber, setTinNumber] = useState('');
  const [traFile, setTraFile] = useState<{ name: string; base64: string } | null>(null);
  const [uploadingKyc, setUploadingKyc] = useState(false);

  // Wallet Top-Up state (Min 250,000 TZS, Mobile Money)
  const [topupAmount, setTopupAmount] = useState(250000);
  const [topupPhone, setTopupPhone] = useState('+255');
  const [fundingBusy, setFundingBusy] = useState(false);
  const [pendingTopup, setPendingTopup] = useState<{
    providerOrderId: string;
    orderNumber: string;
    invoiceNumber: string;
    amountTzs: number;
  } | null>(null);
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);

  // New Customer form
  const [custName, setCustName] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custPhone, setCustPhone] = useState('+255');
  const [custCompany, setCustCompany] = useState('');

  // New Ticket form
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketMessage, setTicketMessage] = useState('');

  const loadAll = async () => {
    const [ov, pr, cu, dm, hs, or, tk] = await Promise.all([
      apiFetch<any>('/api/reseller/overview'),
      apiFetch<any>('/api/reseller/pricing'),
      apiFetch<any>('/api/reseller/customers'),
      apiFetch<any>('/api/reseller/domains'),
      apiFetch<any>('/api/reseller/hosting'),
      apiFetch<any>('/api/reseller/orders'),
      apiFetch<any>('/api/reseller/tickets'),
    ]);

    if (ov.ok && ov.data?.data) {
      setReseller(ov.data.data.reseller);
      setMetrics(ov.data.data.metrics);
      if (ov.data.data.reseller?.support_phone && topupPhone === '+255') {
        setTopupPhone(ov.data.data.reseller.support_phone);
      }
    }
    if (pr.ok && pr.data?.data) {
      setDomainPrices(pr.data.data.domainPrices || []);
      setHostingPrices(pr.data.data.hostingPrices || []);
    }
    if (cu.ok) setCustomers(cu.data?.data || []);
    if (dm.ok) setDomains(dm.data?.data || []);
    if (hs.ok) setHostingServices(hs.data?.data || []);
    if (or.ok) setOrders(or.data?.data || []);
    if (tk.ok) setTickets(tk.data?.data || []);
  };

  useEffect(() => {
    loadAll();
  }, []);

  const flash = (msg: string) => {
    setErrorMsg('');
    setNotice(msg);
    setTimeout(() => setNotice(''), 4000);
  };

  const flashError = (msg: string) => {
    setNotice('');
    setErrorMsg(msg);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setTraFile({ name: file.name, base64: String(reader.result || '') });
    };
    reader.readAsDataURL(file);
  };

  const handleUploadKyc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!traFile) return flashError('Please select your TRA Business Certificate file (PDF, PNG, or JPG).');
    setUploadingKyc(true);
    const res = await apiFetch<any>('/api/reseller/kyc/upload', {
      method: 'POST',
      body: JSON.stringify({
        tinNumber,
        fileName: traFile.name,
        fileDataBase64: traFile.base64,
      }),
    });
    setUploadingKyc(false);
    if (!res.ok) return flashError(res.data?.message || 'Failed to upload TRA certificate.');
    flash('TRA Certificate submitted! Your account is now pending administrator verification.');
    loadAll();
  };

  const handleInitiateTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (topupAmount < 250000) {
      return flashError('Minimum wallet funding amount is TZS 250,000.');
    }
    setFundingBusy(true);
    const res = await apiFetch<any>('/api/reseller/wallet/fund', {
      method: 'POST',
      body: JSON.stringify({ amountTzs: topupAmount, phone: topupPhone }),
    });
    setFundingBusy(false);

    if (!res.ok || !res.data?.data) {
      return flashError(res.data?.message || 'Unable to initiate Mobile Money payment.');
    }
    setPendingTopup(res.data.data);
    flash(res.data.data.message || 'Mobile Money prompt sent to your phone.');
  };

  const handleVerifyTopup = async () => {
    if (!pendingTopup || !reseller) return;
    setFundingBusy(true);
    const res = await apiFetch<any>('/api/reseller/wallet/verify', {
      method: 'POST',
      body: JSON.stringify({ providerOrderId: pendingTopup.providerOrderId }),
    });
    setFundingBusy(false);

    if (!res.ok) return flashError(res.data?.message || 'Verification failed.');

    const payStatus = res.data?.data?.payment_status;
    if (payStatus === 'SUCCESS') {
      if (res.data.data.issuedApiKey) {
        setRevealedApiKey(res.data.data.issuedApiKey);
      }
      generateWhiteLabelInvoicePdf({
        invoiceNumber: pendingTopup.invoiceNumber,
        orderNumber: pendingTopup.orderNumber,
        issueDate: new Date().toLocaleDateString('en-TZ'),
        status: 'paid',
        brandName: 'Resellertz',
        brandEmail: 'billing@resellertz.space',
        brandPhone: '+255 700 000 001',
        primaryHex: '#1EB53A',
        customerName: `${reseller.business_name} (TIN: ${reseller.tra_tin || 'N/A'})`,
        customerEmail: reseller.support_email,
        customerPhone: topupPhone,
        itemSummary: `Reseller Wallet Funding (${formatTzs(pendingTopup.amountTzs)})`,
        amountTzs: pendingTopup.amountTzs,
        transactionRef: res.data.data.transid || pendingTopup.providerOrderId,
      });
      setPendingTopup(null);
      flash('Payment verified! Wallet credited, PDF invoice downloaded, and API key activated.');
      loadAll();
    } else {
      flashError(`Payment status is ${payStatus || 'PENDING'}. Complete the Mobile Money prompt on your phone and verify again.`);
    }
  };

  const handleRotateApiKey = async () => {
    const res = await apiFetch<any>('/api/reseller/api-key/rotate', { method: 'POST' });
    if (!res.ok) return flashError(res.data?.message || 'Unable to generate API key.');
    setRevealedApiKey(res.data.data.apiKey);
    flash('New API key generated. Copy and store it securely!');
    loadAll();
  };

  const handleSaveDomainPrice = async (tldId: number, retailRegisterTzs: number, retailRenewTzs: number) => {
    const res = await apiFetch<any>('/api/reseller/pricing/domain', {
      method: 'PUT',
      body: JSON.stringify({ tldId, retailRegisterTzs, retailRenewTzs }),
    });
    if (!res.ok) return flashError(res.data?.message || 'Error updating domain price.');
    flash('Domain retail price updated.');
    loadAll();
  };

  const handleSaveHostingPrice = async (planId: number, customName: string, retailMonthlyTzs: number) => {
    const res = await apiFetch<any>('/api/reseller/pricing/hosting', {
      method: 'PUT',
      body: JSON.stringify({ planId, customName, retailMonthlyTzs }),
    });
    if (!res.ok) return flashError(res.data?.message || 'Error updating hosting price.');
    flash('Hosting retail price updated.');
    loadAll();
  };

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<any>('/api/reseller/customers', {
      method: 'POST',
      body: JSON.stringify({ fullName: custName, email: custEmail, phone: custPhone, company: custCompany }),
    });
    if (!res.ok) return flashError(res.data?.message || 'Failed to add customer.');
    setCustName('');
    setCustEmail('');
    setCustPhone('+255');
    setCustCompany('');
    flash('Customer added.');
    loadAll();
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reseller) return;
    const res = await apiFetch<any>('/api/reseller/branding', {
      method: 'PUT',
      body: JSON.stringify({
        businessName: reseller.business_name,
        customDomain: reseller.custom_domain,
        logoUrl: reseller.logo_url,
        primaryColor: reseller.primary_color,
        accentColor: reseller.accent_color,
        supportEmail: reseller.support_email,
        supportPhone: reseller.support_phone,
      }),
    });
    if (!res.ok) return flashError(res.data?.message || 'Failed to update branding.');
    flash('White-label branding saved.');
    loadAll();
  };

  const handleToggleHosting = async (id: number, currentStatus: string) => {
    const next = currentStatus === 'active' ? 'suspended' : 'active';
    await apiFetch(`/api/reseller/hosting/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status: next }),
    });
    flash(`Hosting service marked ${next}.`);
    loadAll();
  };

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiFetch<any>('/api/reseller/tickets', {
      method: 'POST',
      body: JSON.stringify({ subject: ticketSubject, message: ticketMessage }),
    });
    if (res.ok) {
      setTicketSubject('');
      setTicketMessage('');
      flash('Support ticket submitted.');
      loadAll();
    }
  };

  const navItems: { id: Tab; label: string; icon: string }[] = [
    { id: 'overview', label: 'Overview', icon: 'solar:chart-square-bold-duotone' },
    { id: 'wallet', label: 'Add Funds (Wallet)', icon: 'solar:wallet-money-bold-duotone' },
    { id: 'api', label: 'API Key & Docs', icon: 'solar:key-minimalistic-square-bold-duotone' },
    { id: 'pricing', label: 'Pricing & Margins', icon: 'solar:tag-price-bold-duotone' },
    { id: 'customers', label: 'Customers', icon: 'solar:users-group-rounded-bold-duotone' },
    { id: 'services', label: 'Domains & Hosting', icon: 'solar:server-square-bold-duotone' },
    { id: 'orders', label: 'Invoices & Orders', icon: 'solar:document-text-bold-duotone' },
    { id: 'branding', label: 'White-Label Brand', icon: 'solar:palette-bold-duotone' },
    { id: 'support', label: 'Support', icon: 'solar:headphones-round-bold-duotone' },
  ];

  const isApproved = reseller?.kyc_status === 'approved';
  const isFunded = (reseller?.wallet_balance_tzs || 0) > 0 || Boolean(reseller?.api_key_prefix);

  return (
    <div className="min-h-[calc(100vh-4.25rem)] flex flex-col lg:flex-row bg-slate-50">
      {/* Dark SaaS Left Sidebar */}
      <aside className="w-full lg:w-64 bg-slate-950 text-slate-300 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-800">
        <div className="p-5 border-b border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Reseller Portal
          </div>
          <div className="text-sm font-bold text-white mt-1 truncate">
            {reseller?.business_name || 'Loading...'}
          </div>
          {reseller && (
            <div className="mt-2">
              <span
                className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  reseller.kyc_status === 'approved'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : reseller.kyc_status === 'pending_review'
                    ? 'bg-amber-500/20 text-amber-300'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                TRA KYC: {reseller.kyc_status.replace('_', ' ').toUpperCase()}
              </span>
            </div>
          )}
        </div>

        <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#1EB53A] text-white'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon icon={item.icon} className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {reseller && isApproved && isFunded && (
          <div className="p-4 border-t border-slate-800 hidden lg:block">
            <button
              onClick={() => onOpenStorefront(reseller.slug)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-[#FCD116] text-xs font-bold cursor-pointer"
            >
              <Icon icon="solar:shop-bold-duotone" className="w-4 h-4" />
              Open Storefront
            </button>
          </div>
        )}
      </aside>

      {/* Light Content Area */}
      <div className="flex-1 p-5 sm:p-8 max-w-6xl">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-950">
            {navItems.find((n) => n.id === tab)?.label}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {reseller?.business_name} • Storefront: <span className="font-mono text-[#00A3DD]">?store={reseller?.slug}</span>
          </p>
        </div>
      </div>

      {/* TRA Verification Gate Banner */}
      {reseller && reseller.kyc_status !== 'approved' && (
        <div className="mb-6 bg-white rounded-2xl border-2 border-[#FCD116] p-6 shadow-sm">
          {reseller.kyc_status === 'pending_review' ? (
            <div className="flex items-start gap-3">
              <Icon icon="solar:clock-circle-bold-duotone" className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-extrabold text-slate-900">
                  TRA Business Certificate Under Review
                </h2>
                <p className="text-sm text-slate-600 mt-1">
                  We received your TRA certificate (<strong>{reseller.tra_cert_filename}</strong>, TIN:{' '}
                  <strong>{reseller.tra_tin}</strong>). Once an administrator approves your business, you can add funds (min {formatTzs(250000)}) and receive your API key.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleUploadKyc} className="space-y-4">
              <div className="flex items-start gap-3">
                <Icon icon="solar:document-add-bold-duotone" className="w-6 h-6 text-[#1EB53A] shrink-0 mt-0.5" />
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    Step 1: Verify Your Business (Upload TRA Certificate)
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    To activate wallet funding and receive your Reseller API Key, please upload your Tanzania Revenue Authority (TRA) Certificate of Business.
                  </p>
                  {reseller.kyc_status === 'rejected' && reseller.kyc_notes && (
                    <p className="text-xs font-bold text-red-600 mt-1">
                      Previous submission rejected: {reseller.kyc_notes}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">TRA TIN Number</label>
                  <input
                    type="text"
                    required
                    value={tinNumber}
                    onChange={(e) => setTinNumber(e.target.value)}
                    placeholder="e.g. 123-456-789"
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    TRA Certificate File (PDF, PNG, JPG)
                  </label>
                  <input
                    type="file"
                    accept=".pdf,.png,.jpg,.jpeg"
                    required
                    onChange={handleFileSelect}
                    className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-sm bg-slate-50"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={uploadingKyc}
                className="px-6 py-2.5 rounded-xl bg-[#1EB53A] hover:bg-[#17962f] text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Icon icon={uploadingKyc ? 'solar:refresh-bold' : 'solar:upload-bold-duotone'} className={`w-4 h-4 ${uploadingKyc ? 'animate-spin' : ''}`} />
                Submit TRA Certificate for Approval
              </button>
            </form>
          )}
        </div>
      )}

      {notice && (
        <div className="mb-5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
          <Icon icon="solar:check-circle-bold-duotone" className="w-4 h-4 text-[#1EB53A]" /> {notice}
        </div>
      )}

      {errorMsg && (
        <div className="mb-5 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
          <Icon icon="solar:danger-triangle-bold-duotone" className="w-4 h-4" /> {errorMsg}
        </div>
      )}

      {/* Newly Issued API Key Banner */}
      {revealedApiKey && (
        <div className="mb-6 p-5 rounded-2xl bg-slate-900 text-white border border-[#1EB53A] space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold text-[#FCD116] flex items-center gap-2">
              <Icon icon="solar:key-minimalistic-square-bold-duotone" className="w-4 h-4" /> Your Reseller API Key (Save this now!)
            </span>
            <button
              onClick={() => {
                navigator.clipboard.writeText(revealedApiKey);
                flash('API Key copied to clipboard.');
              }}
              className="px-3 py-1 rounded-lg bg-[#1EB53A] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <Icon icon="solar:copy-bold-duotone" className="w-3.5 h-3.5" /> Copy
            </button>
          </div>
          <div className="font-mono text-xs sm:text-sm bg-black/50 p-3 rounded-xl border border-slate-700 break-all">
            {revealedApiKey}
          </div>
        </div>
      )}

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Wallet Balance</span>
              <Icon icon="solar:wallet-money-bold-duotone" className="w-5 h-5 text-[#1EB53A]" />
            </div>
            <div className="text-2xl font-extrabold text-slate-900 tabular-nums mt-2">
              {formatTzs(reseller?.wallet_balance_tzs || 0)}
            </div>
            {isApproved && (
              <button
                onClick={() => setTab('wallet')}
                className="mt-3 text-xs font-bold text-[#1EB53A] hover:underline cursor-pointer"
              >
                + Add Funds (Min 250,000 TZS)
              </button>
            )}
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>API Key Status</span>
              <Icon icon="solar:key-minimalistic-square-bold-duotone" className="w-5 h-5 text-[#00A3DD]" />
            </div>
            <div className="text-base font-extrabold text-slate-900 mt-2">
              {reseller?.api_key_prefix ? `${reseller.api_key_prefix}••••••••` : 'Locked until funded'}
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Net Reseller Profit</span>
              <Icon icon="solar:tag-price-bold-duotone" className="w-5 h-5 text-[#1EB53A]" />
            </div>
            <div className="text-2xl font-extrabold text-[#1EB53A] tabular-nums mt-2">
              {formatTzs(metrics.total_profit_tzs)}
            </div>
          </div>

          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs">
            <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
              <span>Active Services</span>
              <Icon icon="solar:users-group-rounded-bold-duotone" className="w-5 h-5 text-slate-600" />
            </div>
            <div className="text-sm font-extrabold text-slate-900 mt-2">
              {metrics.customers_count} Customers • {metrics.domains_count} Domains • {metrics.hosting_count} Hosting
            </div>
          </div>
        </div>
      )}

      {/* WALLET / ADD FUNDS */}
      {tab === 'wallet' && (
        <div className="max-w-xl bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">Add Funds to Reseller Wallet</h2>
              <p className="text-xs text-slate-500">
                Minimum deposit: <strong>TZS 250,000</strong> • Instant Mobile Money Push USSD
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] text-slate-500">Current Balance</div>
              <div className="text-lg font-extrabold text-[#1EB53A]">
                {formatTzs(reseller?.wallet_balance_tzs || 0)}
              </div>
            </div>
          </div>

          {!isApproved ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
              Your TRA Business Certificate must be approved before you can add funds to your wallet.
            </div>
          ) : pendingTopup ? (
            <div className="p-5 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-3">
              <Icon icon="solar:refresh-bold" className="w-9 h-9 animate-spin text-[#1EB53A] mx-auto" />
              <div className="text-sm font-bold text-slate-900">
                Confirm {formatTzs(pendingTopup.amountTzs)} on your phone ({topupPhone})
              </div>
              <p className="text-xs text-slate-600">
                Enter your Mobile Money PIN on the prompt sent to your handset, then click Verify Payment below to credit your wallet, download your PDF invoice, and activate your API key.
              </p>
              <button
                onClick={handleVerifyTopup}
                disabled={fundingBusy}
                className="w-full py-3 rounded-xl bg-[#1EB53A] hover:bg-[#17962f] text-white font-bold text-sm cursor-pointer"
              >
                {fundingBusy ? 'Verifying Payment...' : 'Verify Payment & Credit Wallet'}
              </button>
            </div>
          ) : (
            <form onSubmit={handleInitiateTopup} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Amount (TZS — Minimum 250,000)
                </label>
                <input
                  type="number"
                  min={250000}
                  step={5000}
                  required
                  value={topupAmount}
                  onChange={(e) => setTopupAmount(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mobile Money Phone Number (+255)
                </label>
                <div className="relative">
                  <Icon icon="solar:smartphone-bold-duotone" className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    required
                    value={topupPhone}
                    onChange={(e) => setTopupPhone(e.target.value)}
                    placeholder="+255712345678"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Supports M-Pesa, Tigo Pesa (Mixx by Yas), Airtel Money, and Halopesa.
                </p>
              </div>

              <button
                type="submit"
                disabled={fundingBusy}
                className="w-full py-3 rounded-xl bg-[#1EB53A] hover:bg-[#17962f] text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {fundingBusy && <Icon icon="solar:refresh-bold" className="w-4 h-4 animate-spin" />}
                <span>Pay {formatTzs(topupAmount)} via Mobile Money</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* API KEY & INTEGRATION */}
      {tab === 'api' && (
        <div className="max-w-2xl bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
          <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
            <Icon icon="solar:key-minimalistic-square-bold-duotone" className="w-5 h-5 text-[#00A3DD]" /> Reseller API Credentials
          </h2>

          {!isApproved || !isFunded ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 font-semibold">
              Your API Key is issued automatically once your TRA Certificate is approved and you fund your wallet (min {formatTzs(250000)}).
            </div>
          ) : (
            <>
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between">
                <div>
                  <div className="text-xs text-slate-500">Active Key Prefix</div>
                  <div className="font-mono text-sm font-bold text-slate-900">
                    {reseller?.api_key_prefix || 'rtz_live_...'}••••••••••••
                  </div>
                </div>
                <button
                  onClick={handleRotateApiKey}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-[#1EB53A] cursor-pointer"
                >
                  <Icon icon="solar:refresh-bold" className="w-3.5 h-3.5" /> Generate / Rotate Key
                </button>
              </div>

              <div className="text-xs text-slate-600 space-y-2">
                <div className="font-bold text-slate-800">Example Authenticated Request:</div>
                <pre className="p-3 rounded-xl bg-slate-950 text-emerald-400 font-mono text-[11px] overflow-x-auto">
{`Authorization: Bearer ${revealedApiKey || `${reseller?.api_key_prefix || 'rtz_live_'}...`}`}
                </pre>
              </div>
            </>
          )}
        </div>
      )}

      {/* PRICING & MARGINS */}
      {tab === 'pricing' && (
        <div className="space-y-8">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs overflow-x-auto">
            <h2 className="text-base font-extrabold text-slate-900 mb-4">Domain Retail Pricing (TZS / Year)</h2>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="py-2">TLD</th>
                  <th className="py-2">Wholesale</th>
                  <th className="py-2">Min Retail</th>
                  <th className="py-2">Your Retail (TZS)</th>
                  <th className="py-2">Expected Profit</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {domainPrices.map((d) => {
                  const profit = d.retail_register_tzs - d.wholesale_register_tzs;
                  return (
                    <tr key={d.tld_id}>
                      <td className="py-3 font-bold text-slate-900">{d.tld}</td>
                      <td className="py-3 text-slate-600">{formatTzs(d.wholesale_register_tzs)}</td>
                      <td className="py-3 text-slate-500">{formatTzs(d.min_retail_tzs)}</td>
                      <td className="py-3">
                        <input
                          type="number"
                          value={d.retail_register_tzs}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setDomainPrices((prev) =>
                              prev.map((row) =>
                                row.tld_id === d.tld_id
                                  ? { ...row, retail_register_tzs: val, retail_renew_tzs: val }
                                  : row
                              )
                            );
                          }}
                          className="w-32 rounded-lg border border-slate-300 px-2.5 py-1 text-sm font-semibold"
                        />
                      </td>
                      <td className="py-3 font-bold text-[#1EB53A]">{formatTzs(profit)}</td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => handleSaveDomainPrice(d.tld_id, d.retail_register_tzs, d.retail_renew_tzs)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-[#1EB53A] cursor-pointer"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs overflow-x-auto">
            <h2 className="text-base font-extrabold text-slate-900 mb-4">Hosting Retail Pricing (TZS / Month)</h2>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="py-2">Plan</th>
                  <th className="py-2">Your Custom Name</th>
                  <th className="py-2">Wholesale</th>
                  <th className="py-2">Your Retail (TZS)</th>
                  <th className="py-2">Profit / Mo</th>
                  <th className="py-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {hostingPrices.map((p) => {
                  const profit = p.retail_monthly_tzs - p.wholesale_monthly_tzs;
                  return (
                    <tr key={p.plan_id}>
                      <td className="py-3 font-semibold text-slate-700">{p.name}</td>
                      <td className="py-3">
                        <input
                          type="text"
                          value={p.custom_name}
                          onChange={(e) => {
                            const val = e.target.value;
                            setHostingPrices((prev) =>
                              prev.map((row) => (row.plan_id === p.plan_id ? { ...row, custom_name: val } : row))
                            );
                          }}
                          className="w-44 rounded-lg border border-slate-300 px-2.5 py-1 text-sm"
                        />
                      </td>
                      <td className="py-3 text-slate-600">{formatTzs(p.wholesale_monthly_tzs)}</td>
                      <td className="py-3">
                        <input
                          type="number"
                          value={p.retail_monthly_tzs}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setHostingPrices((prev) =>
                              prev.map((row) => (row.plan_id === p.plan_id ? { ...row, retail_monthly_tzs: val } : row))
                            );
                          }}
                          className="w-32 rounded-lg border border-slate-300 px-2.5 py-1 text-sm font-semibold"
                        />
                      </td>
                      <td className="py-3 font-bold text-[#1EB53A]">{formatTzs(profit)}</td>
                      <td className="py-3 text-right">
                        <button
                          onClick={() => handleSaveHostingPrice(p.plan_id, p.custom_name, p.retail_monthly_tzs)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold hover:bg-[#1EB53A] cursor-pointer"
                        >
                          Save
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* CUSTOMERS */}
      {tab === 'customers' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleAddCustomer} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3 h-fit">
            <h2 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Icon icon="solar:user-plus-bold-duotone" className="w-4 h-4 text-[#1EB53A]" /> Add Customer
            </h2>
            <input
              type="text"
              required
              placeholder="Full Name"
              value={custName}
              onChange={(e) => setCustName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="email"
              required
              placeholder="Email Address"
              value={custEmail}
              onChange={(e) => setCustEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="tel"
              required
              placeholder="+2557XXXXXXXX"
              value={custPhone}
              onChange={(e) => setCustPhone(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              placeholder="Company (Optional)"
              value={custCompany}
              onChange={(e) => setCustCompany(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button className="w-full py-2.5 rounded-xl bg-[#1EB53A] text-white text-sm font-bold cursor-pointer">
              Save Customer
            </button>
          </form>

          <div className="lg:col-span-2 bg-white p-6 rounded-2xl border border-slate-200 overflow-x-auto">
            <h2 className="text-base font-extrabold text-slate-900 mb-4">Your Customers ({customers.length})</h2>
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="py-2">Name</th>
                  <th className="py-2">Email</th>
                  <th className="py-2">Phone</th>
                  <th className="py-2">Company</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 font-bold text-slate-900">{c.full_name}</td>
                    <td className="py-3 text-slate-600">{c.email}</td>
                    <td className="py-3 text-slate-600">{c.phone}</td>
                    <td className="py-3 text-slate-500">{c.company || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* DOMAINS & HOSTING */}
      {tab === 'services' && (
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-2xl border border-slate-200">
            <h2 className="text-base font-extrabold text-slate-900 mb-3">Registered Domains ({domains.length})</h2>
            {domains.length === 0 ? (
              <p className="text-xs text-slate-500">No domains provisioned yet.</p>
            ) : (
              <div className="space-y-2">
                {domains.map((d) => (
                  <div key={d.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-sm">
                    <span className="font-bold text-slate-900">{d.domain_name}</span>
                    <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      {d.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white p-6 rounded-2xl border border-slate-200">
            <h2 className="text-base font-extrabold text-slate-900 mb-3">Hosting Accounts ({hostingServices.length})</h2>
            {hostingServices.length === 0 ? (
              <p className="text-xs text-slate-500">No hosting services provisioned yet.</p>
            ) : (
              <div className="space-y-2">
                {hostingServices.map((h) => (
                  <div key={h.id} className="p-3 rounded-xl border border-slate-200 flex items-center justify-between text-sm">
                    <div>
                      <span className="font-bold text-slate-900">{h.domain_name}</span>
                      <span className="ml-2 text-xs text-slate-500">{h.plan_name}</span>
                    </div>
                    <button
                      onClick={() => handleToggleHosting(h.id, h.status)}
                      className="px-3 py-1 rounded-lg border border-slate-300 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                    >
                      {h.status === 'active' ? 'Suspend' : 'Activate'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDERS & INVOICES */}
      {tab === 'orders' && (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 overflow-x-auto">
          <h2 className="text-base font-extrabold text-slate-900 mb-4">Invoices &amp; Orders ({orders.length})</h2>
          {orders.length === 0 ? (
            <p className="text-xs text-slate-500">No invoices yet.</p>
          ) : (
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-slate-500 uppercase border-b border-slate-200">
                <tr>
                  <th className="py-2">Order #</th>
                  <th className="py-2">Description</th>
                  <th className="py-2">Amount</th>
                  <th className="py-2">Status</th>
                  <th className="py-2">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td className="py-3 font-mono text-xs font-bold">{o.order_number}</td>
                    <td className="py-3 text-slate-700">{o.item_summary}</td>
                    <td className="py-3 font-bold">{formatTzs(o.retail_amount_tzs)}</td>
                    <td className="py-3">
                      <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                        {o.status}
                      </span>
                    </td>
                    <td className="py-3">
                      {o.invoice_number && reseller && (
                        <button
                          onClick={() =>
                            generateWhiteLabelInvoicePdf({
                              invoiceNumber: o.invoice_number,
                              orderNumber: o.order_number,
                              issueDate: new Date(o.created_at).toLocaleDateString('en-TZ'),
                              status: o.invoice_status || 'unpaid',
                              brandName: o.order_type === 'wallet_topup' ? 'Resellertz' : reseller.business_name,
                              brandEmail: o.order_type === 'wallet_topup' ? 'billing@resellertz.space' : reseller.support_email,
                              brandPhone: o.order_type === 'wallet_topup' ? '+255 700 000 001' : reseller.support_phone,
                              primaryHex: o.order_type === 'wallet_topup' ? '#1EB53A' : reseller.primary_color,
                              customerName: o.customer_name || reseller.business_name,
                              customerEmail: o.customer_email || reseller.support_email,
                              customerPhone: reseller.support_phone,
                              itemSummary: o.item_summary,
                              amountTzs: o.retail_amount_tzs,
                            })
                          }
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#00A3DD] hover:underline cursor-pointer"
                        >
                          <Icon icon="solar:download-minimalistic-bold-duotone" className="w-3.5 h-3.5" /> PDF
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* WHITE-LABEL BRANDING */}
      {tab === 'branding' && reseller && (
        <form onSubmit={handleSaveBranding} className="bg-white p-6 rounded-2xl border border-slate-200 max-w-2xl space-y-4">
          <h2 className="text-base font-extrabold text-slate-900">White-Label Storefront &amp; Invoice Branding</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Business Name</label>
              <input
                type="text"
                required
                value={reseller.business_name}
                onChange={(e) => setReseller({ ...reseller, business_name: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Custom Domain (Optional)</label>
              <input
                type="text"
                value={reseller.custom_domain || ''}
                onChange={(e) => setReseller({ ...reseller, custom_domain: e.target.value })}
                placeholder="hosting.yourbrand.co.tz"
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Support Email</label>
              <input
                type="email"
                required
                value={reseller.support_email}
                onChange={(e) => setReseller({ ...reseller, support_email: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Support Phone (+255)</label>
              <input
                type="tel"
                required
                value={reseller.support_phone}
                onChange={(e) => setReseller({ ...reseller, support_phone: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Primary Brand Color</label>
              <input
                type="color"
                value={reseller.primary_color}
                onChange={(e) => setReseller({ ...reseller, primary_color: e.target.value })}
                className="h-10 w-24 rounded-lg border border-slate-300 cursor-pointer"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Logo URL (Optional)</label>
              <input
                type="url"
                value={reseller.logo_url || ''}
                onChange={(e) => setReseller({ ...reseller, logo_url: e.target.value })}
                placeholder="https://..."
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button className="px-6 py-2.5 rounded-xl bg-[#1EB53A] text-white text-sm font-bold cursor-pointer">
            Save Branding Settings
          </button>
        </form>
      )}

      {/* SUPPORT */}
      {tab === 'support' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleCreateTicket} className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3 h-fit">
            <h2 className="text-base font-extrabold text-slate-900">Open Support Ticket</h2>
            <input
              type="text"
              required
              placeholder="Subject"
              value={ticketSubject}
              onChange={(e) => setTicketSubject(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              required
              rows={4}
              placeholder="Describe your issue..."
              value={ticketMessage}
              onChange={(e) => setTicketMessage(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
            />
            <button className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer">
              Submit Ticket
            </button>
          </form>

          <div className="bg-white p-6 rounded-2xl border border-slate-200 space-y-3">
            <h2 className="text-base font-extrabold text-slate-900">Your Tickets ({tickets.length})</h2>
            {tickets.map((t) => (
              <div key={t.id} className="p-3 rounded-xl border border-slate-200">
                <div className="flex justify-between text-sm font-bold">
                  <span>{t.subject}</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{t.status}</span>
                </div>
                <p className="text-xs text-slate-600 mt-1">{t.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
