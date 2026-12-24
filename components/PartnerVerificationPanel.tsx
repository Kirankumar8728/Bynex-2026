import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  RefreshCw,
  Search,
  ShieldAlert,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import {
  checkPartnerClientTags,
  ClientTagCheckResult,
  DerivApiError,
  getMarkupStatistics,
  getPartnerAnalyticsOverview,
  getPartnerAttribution,
  MarkupStatisticsData,
  OAUTH_CLIENT_ID,
  PartnerAnalyticsOverview,
} from '../src/services/derivApiService';
import { getInMemoryToken } from '../src/services/authService';

interface LocalReferralSummary {
  totalUsers: number;
  totalReferrals: number;
  totalClicks?: number;
  totalSignups?: number;
  totalTradesTracked: number;
  totalCommissionAccrued: number;
  pendingWithdrawals: number;
  clientIds: string[];
  referrals: Array<{
    referrerId: string;
    referredUserId: string;
    firstTradedAt: string;
  }>;
  storage?: {
    engine: 'mysql' | 'local';
    mysqlConfigured: boolean;
    fallbackActive: boolean;
  };
}

interface PartnerVerificationPanelProps {
  adminToken: string;
}

const toDateInput = (d: Date) => d.toISOString().slice(0, 10);

const getDefaultDates = () => {
  const end = new Date();
  const start = new Date();
  start.setUTCDate(start.getUTCDate() - 30);
  return { from: toDateInput(start), to: toDateInput(end) };
};

const formatApiError = (err: unknown, fallback: string): string => {
  if (err instanceof DerivApiError) {
    if (err.status === 403) {
      return 'Requires the "application_read" OAuth scope. Enable it in your Deriv Developer App and add it to VITE_DERIV_SCOPE, then sign in again.';
    }
    if (err.status === 401) {
      return 'Your Deriv session expired or is missing. Sign in again to query live Deriv partner endpoints.';
    }
    return err.message;
  }
  return err instanceof Error ? err.message : fallback;
};

export const PartnerVerificationPanel: React.FC<PartnerVerificationPanelProps> = ({ adminToken }) => {
  const defaults = getDefaultDates();
  const partner = getPartnerAttribution();

  const [dateFrom, setDateFrom] = useState(defaults.from);
  const [dateTo, setDateTo] = useState(defaults.to);

  const [localSummary, setLocalSummary] = useState<LocalReferralSummary | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isLoadingLocal, setIsLoadingLocal] = useState(false);

  const [markup, setMarkup] = useState<MarkupStatisticsData | null>(null);
  const [markupError, setMarkupError] = useState<string | null>(null);
  const [isLoadingMarkup, setIsLoadingMarkup] = useState(false);

  const [overview, setOverview] = useState<PartnerAnalyticsOverview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [clientIdsInput, setClientIdsInput] = useState('');
  const [tagResult, setTagResult] = useState<ClientTagCheckResult | null>(null);
  const [tagError, setTagError] = useState<string | null>(null);
  const [isCheckingTags, setIsCheckingTags] = useState(false);

  const loadLocalSummary = useCallback(async () => {
    if (!adminToken) return;
    setIsLoadingLocal(true);
    setLocalError(null);
    try {
      const res = await fetch(`/api/admin/referrals?t=${Date.now()}`, {
        headers: {
          'Cache-Control': 'no-cache',
          'Authorization': `Bearer ${adminToken}`,
        },
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Could not load referral database');
      }
      setLocalSummary(json as LocalReferralSummary);
      if (!clientIdsInput && Array.isArray(json.clientIds) && json.clientIds.length > 0) {
        setClientIdsInput(json.clientIds.join('\n'));
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to load local stats');
    } finally {
      setIsLoadingLocal(false);
    }
  }, [adminToken, clientIdsInput]);

  const loadLiveDerivStats = useCallback(async () => {
    const token = getInMemoryToken().accessToken;
    if (!token) {
      const msg = 'Sign in with your Deriv account first to load live markup and partner stats.';
      setMarkupError(msg);
      setOverviewError(msg);
      return;
    }

    setIsLoadingMarkup(true);
    setMarkupError(null);
    setOverviewError(null);

    const [markupRes, overviewRes] = await Promise.allSettled([
      getMarkupStatistics(token, dateFrom, dateTo),
      getPartnerAnalyticsOverview(token, dateFrom, dateTo),
    ]);

    if (markupRes.status === 'fulfilled') {
      setMarkup(markupRes.value);
    } else {
      setMarkup(null);
      setMarkupError(formatApiError(markupRes.reason, 'Failed to load markup statistics'));
    }

    if (overviewRes.status === 'fulfilled') {
      setOverview(overviewRes.value);
    } else {
      setOverview(null);
      setOverviewError(formatApiError(overviewRes.reason, 'Failed to load partner overview'));
    }

    setIsLoadingMarkup(false);
  }, [dateFrom, dateTo]);

  useEffect(() => {
    void loadLocalSummary();
  }, [loadLocalSummary]);

  const handleCheckTags = async () => {
    const token = getInMemoryToken().accessToken;
    if (!token) {
      setTagError('Sign in with your Deriv account first to check client tags.');
      return;
    }

    const parsedIds = clientIdsInput
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);

    if (parsedIds.length === 0) {
      setTagError('Enter at least one client or account ID.');
      return;
    }

    setIsCheckingTags(true);
    setTagError(null);
    try {
      const result = await checkPartnerClientTags(token, parsedIds);
      setTagResult(result);
    } catch (err) {
      setTagResult(null);
      setTagError(formatApiError(err, 'Failed to verify client tags'));
    } finally {
      setIsCheckingTags(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Active Config Summary */}
      <div className="bg-white/5 border border-white/10 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">App / Client ID</p>
          <p className="text-xs font-mono text-white break-all mt-1">{OAUTH_CLIENT_ID}</p>
        </div>
        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Active Partner Tag</p>
          <p className="text-xs font-mono text-emerald-400 mt-1">
            {partner.param}={partner.value}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Active Database Engine</p>
          <p className="text-xs font-bold text-white mt-1 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-emerald-400" />
            {localSummary?.storage?.engine === 'mysql' ? 'Hostinger MySQL Active' : 'Local Server Storage Active'}
          </p>
        </div>
      </div>

      {/* Database Summary */}
      <div className="bg-[#141922] border border-white/10 rounded-2xl p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-emerald-400" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white">Referral Database Summary</h3>
          </div>
          <button
            onClick={() => void loadLocalSummary()}
            disabled={isLoadingLocal}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white/5 hover:bg-white/10 border border-white/10 rounded-lg text-[10px] font-bold uppercase text-white transition-colors disabled:opacity-50"
          >
            <RefreshCw className={`w-3 h-3 ${isLoadingLocal ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {localError && (
          <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-xl p-3">
            {localError}
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white/5 rounded-xl p-3 border border-white/5">
            <p className="text-[10px] font-bold text-gray-400 uppercase">Tracked Users</p>
            <p className="text-xl font-black text-white mt-0.5 tabular-nums">{localSummary?.totalUsers ?? 0}</p>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/5">
            <p className="text-[10px] font-bold text-gray-400 uppercase">Referrals</p>
            <p className="text-xl font-black text-emerald-400 mt-0.5 tabular-nums">{localSummary?.totalReferrals ?? 0}</p>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/5">
            <p className="text-[10px] font-bold text-gray-400 uppercase">Bynex Trades</p>
            <p className="text-xl font-black text-white mt-0.5 tabular-nums">{localSummary?.totalTradesTracked ?? 0}</p>
          </div>
          <div className="bg-white/5 rounded-xl p-3 border border-white/5">
            <p className="text-[10px] font-bold text-gray-400 uppercase">2% Accrued</p>
            <p className="text-xl font-black text-yellow-400 mt-0.5 tabular-nums">
              ${(localSummary?.totalCommissionAccrued ?? 0).toFixed(2)}
            </p>
          </div>
        </div>
      </div>

      {/* Live Deriv Markup Statistics & Partner Overview */}
      <div className="bg-[#141922] border border-white/10 rounded-2xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-red-500" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white">Live Deriv Markup & Partner Stats</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="bg-black/30 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-white outline-none focus:border-red-500/60"
            />
            <span className="text-[10px] text-gray-500 uppercase font-bold">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="bg-black/30 border border-white/10 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-white outline-none focus:border-red-500/60"
            />
            <button
              onClick={() => void loadLiveDerivStats()}
              disabled={isLoadingMarkup}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 hover:bg-red-500 rounded-lg text-[10px] font-black uppercase text-white transition-colors disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${isLoadingMarkup ? 'animate-spin' : ''}`} />
              Load Live Stats
            </button>
          </div>
        </div>

        {(markupError || overviewError) && (
          <div className="flex items-start gap-2.5 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <div className="space-y-1">
              {markupError && <p>{markupError}</p>}
              {overviewError && overviewError !== markupError && <p>{overviewError}</p>}
            </div>
          </div>
        )}

        {markup && (
          <div className="space-y-3">
            <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">App Markup Statistics</p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Markup Earned</p>
                <p className="text-lg font-black text-emerald-400 mt-0.5 tabular-nums">
                  ${Number(markup.total_app_markup_usd || 0).toFixed(2)}
                </p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Volume</p>
                <p className="text-lg font-black text-white mt-0.5 tabular-nums">
                  ${Number(markup.total_volume_usd || 0).toFixed(2)}
                </p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Contracts</p>
                <p className="text-lg font-black text-white mt-0.5 tabular-nums">
                  {Number(markup.total_contract_count || 0)}
                </p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Clients</p>
                <p className="text-lg font-black text-white mt-0.5 tabular-nums">
                  {Number(markup.total_client_count || 0)}
                </p>
              </div>
            </div>

            {Array.isArray(markup.breakdown) && markup.breakdown.length > 0 && (
              <div className="overflow-x-auto border border-white/5 rounded-xl">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-white/5 text-gray-400 uppercase font-bold">
                    <tr>
                      <th className="px-3 py-2">App ID</th>
                      <th className="px-3 py-2 text-right">Markup (USD)</th>
                      <th className="px-3 py-2 text-right">Volume</th>
                      <th className="px-3 py-2 text-right">Contracts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {markup.breakdown.map((row, idx) => (
                      <tr key={String(row.app_id ?? idx)} className="text-white">
                        <td className="px-3 py-2 font-mono">{String(row.app_id ?? '—')}</td>
                        <td className="px-3 py-2 text-right text-emerald-400 font-bold tabular-nums">
                          ${Number(row.total_app_markup_usd || 0).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          ${Number(row.total_volume_usd || 0).toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {Number(row.total_contract_count || 0)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {overview && (
          <div className="space-y-3 pt-2 border-t border-white/5">
            <div className="flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-emerald-400" />
              <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Partner Analytics Overview</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Signups</p>
                <p className="text-lg font-black text-white mt-0.5 tabular-nums">{overview.signups.total}</p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Real / FTD</p>
                <p className="text-lg font-black text-white mt-0.5 tabular-nums">
                  {overview.signups.real_accounts} / {overview.signups.first_time_depositors}
                </p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Paid (USD)</p>
                <p className="text-lg font-black text-emerald-400 mt-0.5 tabular-nums">
                  ${Number(overview.activity.paid || 0).toFixed(2)}
                </p>
              </div>
              <div className="bg-white/5 rounded-xl p-3 border border-white/5">
                <p className="text-[10px] font-bold text-gray-400 uppercase">Pending (USD)</p>
                <p className="text-lg font-black text-yellow-400 mt-0.5 tabular-nums">
                  ${Number(overview.activity.pending || 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Live Client Tag Checker */}
      <div className="bg-[#141922] border border-white/10 rounded-2xl p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-red-500" />
            <h3 className="text-xs font-black uppercase tracking-wider text-white">Verify Client Partner Tags</h3>
          </div>
          {localSummary && localSummary.clientIds.length > 0 && (
            <button
              onClick={() => setClientIdsInput(localSummary.clientIds.join('\n'))}
              className="text-[10px] font-bold text-emerald-400 hover:text-emerald-300 uppercase"
            >
              Load {localSummary.clientIds.length} Tracked IDs
            </button>
          )}
        </div>

        <p className="text-[11px] text-gray-400">
          Paste up to 100 client IDs (one per line or comma-separated) to verify with Deriv whether they are tagged directly to your partner account.
        </p>

        <textarea
          rows={4}
          value={clientIdsInput}
          onChange={(e) => setClientIdsInput(e.target.value)}
          placeholder="ROT91831900&#10;12345678"
          className="w-full bg-black/30 border border-white/10 rounded-xl px-3 py-2.5 text-xs font-mono text-white placeholder-gray-600 outline-none focus:border-red-500/60"
        />

        <button
          onClick={() => void handleCheckTags()}
          disabled={isCheckingTags}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-5 py-2.5 bg-red-600 hover:bg-red-500 rounded-xl text-xs font-black uppercase text-white transition-colors disabled:opacity-50"
        >
          {isCheckingTags ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          Verify Tagged Clients
        </button>

        {tagError && (
          <div className="flex items-start gap-2 text-xs text-amber-300 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <p>{tagError}</p>
          </div>
        )}

        {tagResult && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-4 text-xs bg-white/5 border border-white/10 rounded-xl px-3 py-2">
              <span className="text-gray-400">
                Partner ID: <strong className="text-white font-mono">{tagResult.partner_id}</strong>
              </span>
              <span className="text-gray-400">
                Checked: <strong className="text-white">{tagResult.total_checked}</strong>
              </span>
              <span className="text-emerald-400 font-bold">
                Tagged: {tagResult.tagged_count} / {tagResult.total_checked}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {tagResult.clients.map((c) => (
                <div
                  key={c.client_id}
                  className="flex items-center justify-between bg-white/5 border border-white/5 rounded-xl px-3 py-2"
                >
                  <span className="text-xs font-mono text-white break-all">{c.client_id}</span>
                  {c.is_tagged ? (
                    <span className="flex items-center gap-1 text-[10px] font-black uppercase text-emerald-400 shrink-0 ml-2">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Tagged
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-[10px] font-black uppercase text-red-400 shrink-0 ml-2">
                      <XCircle className="w-3.5 h-3.5" />
                      Not Tagged
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PartnerVerificationPanel;
