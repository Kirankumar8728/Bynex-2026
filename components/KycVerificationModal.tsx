import React, { useEffect, useMemo } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  BadgeCheck,
  AlertCircle,
  FileText,
  ExternalLink,
  Lock,
  CheckCircle2,
} from 'lucide-react';
import { useDeriv } from '../hooks/useDeriv';

interface KycVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const getStatusBadgeClasses = (status: string) => {
  const s = status.toLowerCase();
  if (s === 'verified') return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  if (s === 'pending') return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
  if (s === 'rejected' || s === 'expired' || s === 'suspected') {
    return 'bg-red-500/15 text-red-400 border-red-500/30';
  }
  return 'bg-white/5 text-gray-300 border-white/10';
};

const formatDerivStatusLabel = (status?: string) => {
  const s = String(status || 'none').toLowerCase();
  if (s === 'verified') return 'Verified';
  if (s === 'pending') return 'Pending Review';
  if (s === 'rejected') return 'Rejected';
  if (s === 'expired') return 'Expired';
  if (s === 'suspected') return 'Needs Attention';
  return 'Not Submitted';
};

export const KycVerificationModal: React.FC<KycVerificationModalProps> = ({ isOpen, onClose }) => {
  const {
    account,
    clientId,
    availableAccounts,
    kycAuthStatus,
    realKycAuthStatus,
    kycState,
    poiStatus,
    poaStatus,
    isPoiVerified,
    isPoaVerified,
    kycLinks,
    isKycLoading,
    kycError,
    refreshKycDetails,
  } = useDeriv();

  const realAccount = useMemo(
    () =>
      availableAccounts.find((a) => !a.is_virtual && a.currency === 'USD') ||
      availableAccounts.find((a) => !a.is_virtual) ||
      null,
    [availableAccounts]
  );

  const effectiveKycAuth = account?.is_virtual ? realKycAuthStatus : (realKycAuthStatus || kycAuthStatus);

  const poiRejectedReasons: string[] = Array.isArray(effectiveKycAuth?.poi?.last_rejected?.rejected_reasons)
    ? effectiveKycAuth.poi.last_rejected.rejected_reasons
    : [];
  const poaRejectedReasons: string[] = Array.isArray(effectiveKycAuth?.poa?.last_rejected?.rejected_reasons)
    ? effectiveKycAuth.poa.last_rejected.rejected_reasons
    : [];

  useEffect(() => {
    if (!isOpen) return;
    void refreshKycDetails();
  }, [isOpen, refreshKycDetails]);

  if (!isOpen) return null;

  const bothVerified = isPoiVerified && isPoaVerified;
  const showPoiCard = !isPoiVerified;
  const showPoaCard = !isPoaVerified;

  return (
    <div
      className="fixed inset-0 z-[310] bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[92vh] bg-[#141922] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-5 border-b border-white/10 flex items-center justify-between gap-3 bg-[#0f131b]">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl border flex items-center justify-center shrink-0 ${
                kycState === 'verified' || bothVerified
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                  : 'bg-red-600/15 border-red-500/30 text-red-400'
              }`}
            >
              {kycState === 'verified' || bothVerified ? (
                <ShieldCheck className="w-5 h-5" />
              ) : (
                <ShieldAlert className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-widest text-gray-400">
                  Deriv Official Verification
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${getStatusBadgeClasses(
                    kycState
                  )}`}
                >
                  {kycState === 'verified' || bothVerified
                    ? 'Verified'
                    : kycState === 'pending'
                    ? 'Pending Review'
                    : kycState === 'rejected'
                    ? 'Rejected'
                    : kycState === 'loading'
                    ? 'Checking...'
                    : 'Action Required'}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-black text-white italic uppercase truncate mt-0.5">
                {bothVerified
                  ? 'Deriv Verification Complete'
                  : showPoiCard && showPoaCard
                  ? 'Verify POI & POA on Deriv'
                  : showPoiCard
                  ? 'Verify Identity (POI) on Deriv'
                  : 'Verify Address (POA) on Deriv'}
              </h3>
              <p className="text-[11px] text-gray-400 truncate">
                Client ID:{' '}
                <span className="text-emerald-400 font-mono font-bold">
                  {clientId || realAccount?.loginid || account?.loginid || 'Not connected'}
                </span>
                {realAccount && (
                  <>
                    {' '}
                    • Real Account:{' '}
                    <span className="text-white font-mono font-bold">{realAccount.loginid}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshKycDetails()}
              disabled={isKycLoading}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-gray-300 hover:text-white transition-colors"
              title="Refresh live Deriv KYC status"
            >
              <RefreshCw className={`w-4 h-4 ${isKycLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-gray-400 hover:text-white transition-colors"
              aria-label="Close KYC modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {bothVerified ? (
            <div className="p-5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-black uppercase text-emerald-300">
                  Identity (POI) &amp; Address (POA) Verified
                </p>
                <p className="text-xs text-emerald-100/80 leading-relaxed">
                  Your Deriv Real account has completed verification. Full cashier deposits, P2P trading, and withdrawals are unlocked.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Live Unverified POI / POA Status Cards (verified side is hidden automatically) */}
              <div className={`grid gap-3 ${showPoiCard && showPoaCard ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                {showPoiCard && (
                  <div className="p-3.5 rounded-2xl bg-[#0B0E14] border border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                        Proof of Identity (POI)
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${getStatusBadgeClasses(
                          poiStatus
                        )}`}
                      >
                        {formatDerivStatusLabel(poiStatus)}
                      </span>
                    </div>
                    {poiRejectedReasons.length > 0 && (
                      <p className="text-[11px] text-red-400 leading-snug">
                        Reason: {poiRejectedReasons.join(', ')}
                      </p>
                    )}
                  </div>
                )}

                {showPoaCard && (
                  <div className="p-3.5 rounded-2xl bg-[#0B0E14] border border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                        Proof of Address (POA)
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${getStatusBadgeClasses(
                          poaStatus
                        )}`}
                      >
                        {formatDerivStatusLabel(poaStatus)}
                      </span>
                    </div>
                    {poaRejectedReasons.length > 0 && (
                      <p className="text-[11px] text-red-400 leading-snug">
                        Reason: {poaRejectedReasons.join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Demo Mode Context Banner */}
              {account?.is_virtual && (
                <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/30 flex items-start gap-2.5 text-xs text-blue-100">
                  <ShieldAlert className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-bold text-blue-300">
                      {realAccount
                        ? `Demo Mode Active — Checking Real Account (${realAccount.loginid}) KYC`
                        : 'Demo Mode Active — Create Real Account for KYC'}
                    </p>
                    <p className="text-[11px] text-blue-200/80 mt-0.5">
                      {realAccount
                        ? `You are trading on Demo (${account.loginid}), while the status above reflects your live Real account (${realAccount.loginid}).`
                        : 'Create your Real USD account first, then complete verification directly on Deriv.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Deriv-Website-Only Verification Redirect Section */}
              <div className="p-4 rounded-2xl bg-[#0B0E14] border border-white/10 space-y-3">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-gray-300 leading-relaxed">
                    <p className="font-black text-white uppercase tracking-wide text-[11px]">
                      Verification Completed Exclusively on Deriv
                    </p>
                    <p className="text-[11px] text-gray-400 mt-1">
                      For security and Deriv API compliance, identity and address documents are never uploaded inside this website. Please complete your pending verification directly on Deriv&apos;s official website below, then tap Re-check Live KYC Status.
                    </p>
                    <p className="text-[11px] text-amber-300/90 mt-1.5">
                      Note: Depending on your region and deposit/withdrawal volume, Deriv may also require completing <strong className="text-white">About You &amp; Home Address</strong>, <strong className="text-white">Financial Assessment</strong>, <strong className="text-white">Additional Information</strong>, and <strong className="text-white">Tax Information (TIN/Tax Residence)</strong> in your Deriv Profile.
                    </p>
                  </div>
                </div>

                <div className={`grid gap-2.5 ${showPoiCard && showPoaCard ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1'}`}>
                  {showPoiCard && (
                    <a
                      href={kycLinks.poiUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-3 px-4 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors shadow-lg shadow-red-600/20"
                    >
                      <BadgeCheck className="w-4 h-4 shrink-0" />
                      <span>Verify Identity (POI) on Deriv</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  )}
                  {showPoaCard && (
                    <a
                      href={kycLinks.poaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-3 px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                    >
                      <FileText className="w-4 h-4 shrink-0" />
                      <span>Verify Address (POA) on Deriv</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => void refreshKycDetails()}
                  disabled={isKycLoading}
                  className="w-full py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-50 border border-emerald-500/30 text-emerald-300 text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isKycLoading ? 'animate-spin' : ''}`} />
                  <span>{isKycLoading ? 'Refreshing Live Deriv KYC Status...' : 'Re-check Live KYC Status'}</span>
                </button>
              </div>
            </>
          )}

          {kycError && (
            <div className="p-3 rounded-2xl border bg-red-500/10 border-red-500/30 text-red-300 flex items-start gap-2.5 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{kycError}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
