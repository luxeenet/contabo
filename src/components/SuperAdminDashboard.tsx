import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { formatTzs } from '../i18n/translations';
import { apiFetch } from '../utils/api';
import { generateWhiteLabelInvoicePdf } from '../utils/generateInvoicePdf';

export function SuperAdminDashboard() {
  const [data, setData] = useState<any>(null);
  const [fundingResellerId, setFundingResellerId] = useState<number | null>(null);
  const [fundResult, setFundResult] = useState<any>(null);

  const load = async () => {
    const res = await apiFetch<any>('/api/admin/overview');
    if (res.ok && res.data?.data) setData(res.data.data);
  };

  useEffect(() => {
    load();
  }, []);

  const toggleReseller = async (id: number, currentStatus: string) => {
    const status = currentStatus === 'active' ? 'suspended' : 'active';
    await apiFetch(`/api/admin/resellers/${id}/status`, {
      method: 'POST',
      body: JSON.stringify({ status }),
    });
    load();
  };

  const reviewKyc = async (id: number, status: 'approved' | 'rejected') => {
    const notes =
      status === 'rejected' ? prompt('Reason for rejecting TRA certificate:') || 'Invalid certificate' : 'Verified';
    await apiFetch(`/api/admin/resellers/${id}/kyc`, {
      method: 'POST',
      body: JSON.stringify({ status, notes }),
    });
    load();
  };

  const handleManualMarkPaid = async (reseller: any) => {
    const rawAmount = prompt(
      `Confirm manual payment amount in TZS for ${reseller.business_name} (min 250,000):`,
      '250000'
    );
    if (!rawAmount) return;
    const amountTzs = Number(rawAmount);
    if (!Number.isFinite(amountTzs) || amountTzs < 250000) {
      alert('Minimum amount is 250,000 TZS.');
      return;
    }

    setFundingResellerId(reseller.id);
    const res = await apiFetch<any>(`/api/admin/resellers/${reseller.id}/manual-fund`, {
      method: 'POST',
      body: JSON.stringify({ amountTzs, referenceNote: 'Admin Verified Payment' }),
    });
    setFundingResellerId(null);

    if (!res.ok || !res.data?.data) {
      alert(res.data?.message || 'Failed to mark payment.');
      return;
    }

    const result = res.data.data;
    setFundResult({ ...result, reseller });
    generateWhiteLabelInvoicePdf({
      invoiceNumber: result.invoiceNumber,
      orderNumber: result.orderNumber,
      issueDate: new Date().toLocaleDateString('en-TZ'),
      status: 'paid',
      brandName: 'Resellertz',
      brandEmail: 'billing@resellertz.space',
      brandPhone: '',
      primaryHex: '#1EB53A',
      customerName: `${reseller.business_name} (TIN: ${reseller.tra_tin || 'N/A'})`,
      customerEmail: reseller.support_email,
      customerPhone: reseller.support_phone,
      itemSummary: `Reseller Wallet Top-Up (${formatTzs(result.amountTzs)})`,
      amountTzs: result.amountTzs,
      transactionRef: result.orderNumber,
    });
    load();
  };

  if (!data) {
    return <div className="max-w-7xl mx-auto p-8 text-sm text-slate-500">Loading Super Admin console...</div>;
  }

  const providers = Object.values(data.providers || {}) as any[];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900">Resellertz Super Admin Console</h1>
        <p className="text-xs text-slate-500">Centralized platform governance, provider configuration &amp; audit trail</p>
      </div>

      {fundResult && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 text-xs text-emerald-900">
            <div className="font-extrabold text-sm text-emerald-950">
              Payment Recorded for {fundResult.reseller.business_name}: {formatTzs(fundResult.amountTzs)}
            </div>
            <div>
              Invoice: <span className="font-mono font-bold">{fundResult.invoiceNumber}</span> • New Balance:{' '}
              <strong>{formatTzs(fundResult.walletBalanceTzs)}</strong>
            </div>
            {fundResult.issuedApiKey && (
              <div className="font-mono text-[11px] bg-white px-2.5 py-1 rounded border border-emerald-200 w-fit">
                Issued API Key: {fundResult.issuedApiKey}
              </div>
            )}
          </div>
          <button
            onClick={() => setFundResult(null)}
            className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-bold cursor-pointer w-fit"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <div className="text-xs font-semibold text-slate-500">Total Reseller Businesses</div>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">{data.resellers.length}</div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <div className="text-xs font-semibold text-slate-500">Platform Gross Merchandise Value</div>
          <div className="text-2xl font-extrabold text-[#1EB53A] mt-1">{formatTzs(data.totals.gmv_tzs)}</div>
        </div>
        <div className="bg-white p-5 rounded-2xl border border-slate-200">
          <div className="text-xs font-semibold text-slate-500">Wholesale Volume</div>
          <div className="text-2xl font-extrabold text-[#00A3DD] mt-1">{formatTzs(data.totals.wholesale_tzs)}</div>
        </div>
      </div>

      {/* External Provider Status */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200">
        <h2 className="text-base font-extrabold text-slate-900 mb-4 flex items-center gap-2">
          <Icon icon="solar:shield-warning-bold-duotone" className="w-5 h-5 text-[#00A3DD]" /> External Provider Integration Status
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {providers.map((p) => (
            <div key={p.provider} className="p-4 rounded-xl border border-slate-200 bg-slate-50">
              <div className="flex items-center justify-between mb-2">
                <span className="font-bold text-sm text-slate-900">{p.provider}</span>
                {p.configured ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                    <Icon icon="solar:check-circle-bold-duotone" className="w-3.5 h-3.5" /> Configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                    <Icon icon="solar:danger-triangle-bold-duotone" className="w-3.5 h-3.5" /> Needs Env Keys
                  </span>
                )}
              </div>
              <div className="text-[11px] text-slate-600 font-mono">
                Required: {p.requiredEnvVars.join(', ')}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Resellers Table */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200 overflow-x-auto">
        <h2 className="text-base font-extrabold text-slate-900 mb-4 flex items-center gap-2">
          <Icon icon="solar:users-group-rounded-bold-duotone" className="w-5 h-5 text-[#1EB53A]" /> Reseller Accounts
        </h2>
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-slate-500 uppercase border-b border-slate-200">
            <tr>
              <th className="py-2">Business</th>
              <th className="py-2">TRA TIN / Cert</th>
              <th className="py-2">KYC Status</th>
              <th className="py-2">Wallet</th>
              <th className="py-2">Account</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.resellers.map((r: any) => (
              <tr key={r.id}>
                <td className="py-3">
                  <div className="font-bold text-slate-900">{r.business_name}</div>
                  <div className="text-xs text-slate-500">{r.owner_email}</div>
                </td>
                <td className="py-3 text-xs">
                  <div className="font-mono">{r.tra_tin || '—'}</div>
                  <div className="text-slate-500">{r.tra_cert_filename || 'Not uploaded'}</div>
                </td>
                <td className="py-3">
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      r.kyc_status === 'approved'
                        ? 'bg-emerald-100 text-emerald-800'
                        : r.kyc_status === 'pending_review'
                        ? 'bg-amber-100 text-amber-800'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {r.kyc_status}
                  </span>
                </td>
                <td className="py-3 font-semibold">{formatTzs(r.wallet_balance_tzs)}</td>
                <td className="py-3">
                  <span
                    className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                      r.status === 'active' ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
                    }`}
                  >
                    {r.status}
                  </span>
                </td>
                <td className="py-3 text-right space-x-2">
                  {r.kyc_status !== 'approved' && (
                    <button
                      onClick={() => reviewKyc(r.id, 'approved')}
                      className="px-2.5 py-1 rounded-lg bg-[#1EB53A] text-white text-xs font-bold cursor-pointer"
                    >
                      Approve TRA
                    </button>
                  )}
                  {r.kyc_status === 'pending_review' && (
                    <button
                      onClick={() => reviewKyc(r.id, 'rejected')}
                      className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Reject
                    </button>
                  )}
                  <button
                    onClick={() => handleManualMarkPaid(r)}
                    disabled={fundingResellerId === r.id}
                    className="px-2.5 py-1 rounded-lg bg-[#00A3DD] hover:bg-[#008ec2] text-white text-xs font-bold cursor-pointer"
                  >
                    {fundingResellerId === r.id ? 'Processing...' : 'Mark Paid (250k)'}
                  </button>
                  <button
                    onClick={() => toggleReseller(r.id, r.status)}
                    className="px-2.5 py-1 rounded-lg border border-slate-300 text-xs font-bold hover:bg-slate-100 cursor-pointer"
                  >
                    {r.status === 'active' ? 'Suspend' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Audit Logs */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200">
        <h2 className="text-base font-extrabold text-slate-900 mb-3 flex items-center gap-2">
          <Icon icon="solar:pulse-2-bold-duotone" className="w-5 h-5 text-slate-600" /> Recent Security &amp; Financial Audit Logs
        </h2>
        <div className="space-y-1.5 text-xs font-mono text-slate-600">
          {data.auditLogs.map((l: any) => (
            <div key={l.id} className="p-2 rounded-lg bg-slate-50 border border-slate-100 flex justify-between gap-4">
              <span>
                <strong>{l.action}</strong> ({l.target_type} #{l.target_id})
              </span>
              <span className="text-slate-400">{l.created_at}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
