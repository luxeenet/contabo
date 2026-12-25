import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CreditCard,
  Download,
  Globe2,
  Loader2,
  Search,
  Server,
  Smartphone,
  X,
} from 'lucide-react';
import { formatTzs } from '../i18n/translations';
import { apiFetch } from '../utils/api';
import { generateWhiteLabelInvoicePdf } from '../utils/generateInvoicePdf';

interface StorefrontViewProps {
  slug: string;
}

export function StorefrontView({ slug }: StorefrontViewProps) {
  const [store, setStore] = useState<any>(null);
  const [error, setError] = useState('');

  // Domain check
  const [domainQuery, setDomainQuery] = useState('');
  const [domainResult, setDomainResult] = useState<{ domain: string; available: boolean } | null>(null);
  const [checkingDomain, setCheckingDomain] = useState(false);

  // Checkout modal state
  const [checkoutItem, setCheckoutItem] = useState<{
    orderType: 'domain' | 'hosting';
    itemId: number;
    title: string;
    priceTzs: number;
    defaultDomain?: string;
  } | null>(null);

  const [domainName, setDomainName] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('+255');
  const [paymentMethod, setPaymentMethod] = useState<'mobile_money' | 'card'>('mobile_money');
  const [mno, setMno] = useState('Mpesa');
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState('');
  const [requiredEnvVars, setRequiredEnvVars] = useState<string[]>([]);
  const [pendingOrder, setPendingOrder] = useState<any>(null);
  const [paidInvoice, setPaidInvoice] = useState<any>(null);

  useEffect(() => {
    apiFetch<any>(`/api/storefront/${encodeURIComponent(slug)}`).then((res) => {
      if (!res.ok || !res.data?.data) {
        setError(res.data?.message || 'Storefront not found.');
        return;
      }
      setStore(res.data.data);
    });
  }, [slug]);

  const handleDomainCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    let clean = domainQuery.trim().toLowerCase();
    if (!clean) return;
    if (!clean.includes('.')) clean = `${clean}.co.tz`;
    setCheckingDomain(true);
    const res = await apiFetch<any>(`/api/domains/check?domain=${encodeURIComponent(clean)}`);
    setCheckingDomain(false);
    if (res.ok && res.data?.data) {
      setDomainResult(res.data.data);
    }
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutItem || !store) return;
    setCheckoutError('');
    setRequiredEnvVars([]);
    setSubmitting(true);

    const res = await apiFetch<any>('/api/orders/checkout', {
      method: 'POST',
      body: JSON.stringify({
        resellerSlug: store.reseller.slug,
        orderType: checkoutItem.orderType,
        itemId: checkoutItem.itemId,
        domainName: domainName.trim(),
        customerName,
        customerEmail,
        customerPhone,
        paymentMethod,
        mno,
        redirectUrl: window.location.href,
      }),
    });

    setSubmitting(false);

    if (!res.ok) {
      setCheckoutError(res.data?.message || 'Payment initiation failed.');
      if (Array.isArray(res.data?.requiredEnvVars)) {
        setRequiredEnvVars(res.data.requiredEnvVars);
      }
      return;
    }

    setPendingOrder(res.data.data);
  };

  const handleVerifyPayment = async () => {
    if (!pendingOrder || !store || !checkoutItem) return;
    setSubmitting(true);
    setCheckoutError('');
    const res = await apiFetch<any>('/api/orders/verify-payment', {
      method: 'POST',
      body: JSON.stringify({ providerOrderId: pendingOrder.providerOrderId }),
    });
    setSubmitting(false);

    if (!res.ok) {
      setCheckoutError(res.data?.message || 'Verification failed.');
      return;
    }

    const payStatus = res.data?.data?.payment_status;
    if (payStatus === 'SUCCESS') {
      const invData = {
        invoiceNumber: pendingOrder.invoiceNumber,
        orderNumber: pendingOrder.orderNumber,
        issueDate: new Date().toLocaleDateString('en-TZ'),
        status: 'paid' as const,
        brandName: store.reseller.business_name,
        brandEmail: store.reseller.support_email,
        brandPhone: store.reseller.support_phone,
        primaryHex: store.reseller.primary_color,
        customerName,
        customerEmail,
        customerPhone,
        itemSummary: `${checkoutItem.title} (${domainName})`,
        amountTzs: pendingOrder.amountTzs,
        transactionRef: res.data?.data?.transid || pendingOrder.providerOrderId,
      };
      setPaidInvoice(invData);
      setPendingOrder(null);
      generateWhiteLabelInvoicePdf(invData);
    } else {
      setCheckoutError(`Current payment status: ${payStatus || 'PENDING'}. Complete the prompt on your phone and try verifying again.`);
    }
  };

  if (error) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-center">
        <p className="text-red-600 font-bold">{error}</p>
      </div>
    );
  }

  if (!store) {
    return <div className="max-w-5xl mx-auto p-8 text-sm text-slate-500">Loading storefront...</div>;
  }

  const { reseller, tlds, plans } = store;

  return (
    <div className="min-h-screen bg-slate-50">
      {/* White-Label Branded Header */}
      <div
        className="text-white py-14 px-4"
        style={{ backgroundColor: '#0f172a', borderBottom: `4px solid ${reseller.primary_color}` }}
      >
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <span
              className="inline-block text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full mb-3"
              style={{ backgroundColor: reseller.primary_color }}
            >
              Official White-Label Storefront
            </span>
            <h1 className="text-3xl sm:text-4xl font-extrabold">{reseller.business_name}</h1>
            <p className="text-slate-300 text-sm mt-2">
              Domains &amp; High-Speed Cloud Hosting • Support: {reseller.support_email} • {reseller.support_phone}
            </p>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-10 space-y-12">
        {/* Domain Search */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h2 className="text-lg font-extrabold text-slate-900 mb-3 flex items-center gap-2">
            <Globe2 className="w-5 h-5" style={{ color: reseller.primary_color }} /> Search &amp; Register Your Domain
          </h2>
          <form onSubmit={handleDomainCheck} className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              value={domainQuery}
              onChange={(e) => setDomainQuery(e.target.value)}
              placeholder="yourcompany.co.tz"
              className="flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm"
            />
            <button
              type="submit"
              disabled={checkingDomain}
              className="px-6 py-3 rounded-xl text-white font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              style={{ backgroundColor: reseller.primary_color }}
            >
              {checkingDomain ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              Check Domain
            </button>
          </form>

          {domainResult && (
            <div className="mt-4 p-4 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between">
              <div className="font-bold text-sm">
                {domainResult.domain}{' '}
                <span className={domainResult.available ? 'text-emerald-600' : 'text-red-600'}>
                  — {domainResult.available ? 'Available' : 'Already Registered'}
                </span>
              </div>
              {domainResult.available && tlds[0] && (
                <button
                  onClick={() => {
                    const ext = `.${domainResult.domain.split('.').slice(1).join('.')}`;
                    const matchedTld = tlds.find((t: any) => t.tld === ext) || tlds[0];
                    setDomainName(domainResult.domain);
                    setCheckoutItem({
                      orderType: 'domain',
                      itemId: matchedTld.id,
                      title: `${matchedTld.tld} Domain Registration`,
                      priceTzs: matchedTld.retail_register_tzs,
                      defaultDomain: domainResult.domain,
                    });
                  }}
                  className="px-4 py-2 rounded-lg text-white text-xs font-bold cursor-pointer"
                  style={{ backgroundColor: reseller.primary_color }}
                >
                  Buy Now ({formatTzs(tlds[0].retail_register_tzs)})
                </button>
              )}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 mt-5">
            {tlds.map((t: any) => (
              <button
                key={t.id}
                onClick={() => {
                  setDomainName(`mybusiness${t.tld}`);
                  setCheckoutItem({
                    orderType: 'domain',
                    itemId: t.id,
                    title: `${t.tld} Domain Registration`,
                    priceTzs: t.retail_register_tzs,
                  });
                }}
                className="p-3 rounded-xl border border-slate-200 hover:border-slate-400 text-center cursor-pointer"
              >
                <div className="font-extrabold text-slate-900">{t.tld}</div>
                <div className="text-xs font-bold mt-0.5" style={{ color: reseller.primary_color }}>
                  {formatTzs(t.retail_register_tzs)}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Hosting Plans */}
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900 mb-6 flex items-center gap-2">
            <Server className="w-6 h-6" style={{ color: reseller.primary_color }} /> Web Hosting Packages
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            {plans.map((p: any) => (
              <div key={p.id} className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col justify-between">
                <div>
                  <h3 className="text-lg font-extrabold text-slate-900">{p.name}</h3>
                  <p className="text-xs text-slate-500 mt-1">{p.description}</p>
                  <div className="my-4 text-2xl font-extrabold" style={{ color: reseller.primary_color }}>
                    {formatTzs(p.retail_monthly_tzs)}
                    <span className="text-xs text-slate-500 font-normal"> / mo</span>
                  </div>
                  <ul className="text-xs text-slate-700 space-y-1.5 mb-6">
                    <li>• {p.cpu_cores} vCPU • {p.ram_gb} GB RAM</li>
                    <li>• {p.nvme_gb} GB NVMe Storage</li>
                    <li>• {p.domains_limit} Domains • {p.email_accounts} Emails</li>
                  </ul>
                </div>
                <button
                  onClick={() => {
                    setDomainName('');
                    setCheckoutItem({
                      orderType: 'hosting',
                      itemId: p.id,
                      title: `${p.name} Hosting`,
                      priceTzs: p.retail_monthly_tzs,
                    });
                  }}
                  className="w-full py-2.5 rounded-xl text-white font-bold text-sm cursor-pointer"
                  style={{ backgroundColor: reseller.primary_color }}
                >
                  Order Hosting
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Checkout Modal */}
      {checkoutItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-slate-900">{checkoutItem.title}</h3>
              <button
                onClick={() => {
                  setCheckoutItem(null);
                  setPendingOrder(null);
                  setPaidInvoice(null);
                  setCheckoutError('');
                }}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {paidInvoice ? (
              <div className="text-center py-4 space-y-3">
                <CheckCircle2 className="w-12 h-12 text-[#1EB53A] mx-auto" />
                <h4 className="text-lg font-extrabold text-slate-900">Payment Verified!</h4>
                <p className="text-xs text-slate-600">
                  Order {paidInvoice.orderNumber} is confirmed. Your {reseller.business_name} PDF invoice has been downloaded.
                </p>
                <button
                  onClick={() => generateWhiteLabelInvoicePdf(paidInvoice)}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  <Download className="w-4 h-4" /> Download Invoice PDF
                </button>
              </div>
            ) : pendingOrder ? (
              <div className="space-y-4 text-center py-2">
                <Loader2 className="w-10 h-10 animate-spin mx-auto text-[#1EB53A]" />
                <div className="text-sm font-bold text-slate-900">
                  Order {pendingOrder.orderNumber} Created ({formatTzs(pendingOrder.amountTzs)})
                </div>
                <p className="text-xs text-slate-600">
                  Complete payment on your mobile phone (or card checkout link), then click Verify Payment below.
                </p>
                {pendingOrder.paymentUrl && (
                  <a
                    href={pendingOrder.paymentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="block w-full py-2.5 rounded-xl bg-[#00A3DD] text-white text-xs font-bold"
                  >
                    Open Card Checkout
                  </a>
                )}
                {checkoutError && <p className="text-xs text-red-600">{checkoutError}</p>}
                <button
                  onClick={handleVerifyPayment}
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-[#1EB53A] text-white font-bold text-sm cursor-pointer"
                >
                  {submitting ? 'Verifying with Gateway...' : 'Verify Payment Status'}
                </button>
              </div>
            ) : (
              <form onSubmit={handleCheckoutSubmit} className="space-y-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex justify-between text-sm font-bold">
                  <span>Total Due</span>
                  <span style={{ color: reseller.primary_color }}>{formatTzs(checkoutItem.priceTzs)}</span>
                </div>

                {checkoutError && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                    <div className="font-bold flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600" /> {checkoutError}
                    </div>
                    {requiredEnvVars.length > 0 && (
                      <div className="font-mono text-[11px]">
                        Required in .env: {requiredEnvVars.join(', ')}
                      </div>
                    )}
                  </div>
                )}

                <input
                  type="text"
                  required
                  placeholder="Domain Name (e.g. myshop.co.tz)"
                  value={domainName}
                  onChange={(e) => setDomainName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="text"
                  required
                  placeholder="Full Name"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="email"
                  required
                  placeholder="Email Address"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
                <input
                  type="tel"
                  required
                  placeholder="Phone (+2557XXXXXXXX)"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('mobile_money')}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentMethod === 'mobile_money' ? 'border-[#1EB53A] bg-emerald-50' : 'border-slate-200'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" /> Mobile Money
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentMethod === 'card' ? 'border-[#00A3DD] bg-sky-50' : 'border-slate-200'
                    }`}
                  >
                    <CreditCard className="w-4 h-4" /> Card
                  </button>
                </div>

                {paymentMethod === 'mobile_money' && (
                  <select
                    value={mno}
                    onChange={(e) => setMno(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="Mpesa">Vodacom M-Pesa</option>
                    <option value="TigoPesa">Tigo Pesa (Mixx by Yas)</option>
                    <option value="AirtelMoney">Airtel Money</option>
                    <option value="Halopesa">Halopesa</option>
                  </select>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl text-white font-bold text-sm cursor-pointer"
                  style={{ backgroundColor: reseller.primary_color }}
                >
                  {submitting ? 'Initiating Payment...' : `Pay ${formatTzs(checkoutItem.priceTzs)}`}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
