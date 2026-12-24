import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ShieldCheck,
  ShieldAlert,
  RefreshCw,
  UploadCloud,
  FileCheck2,
  UserCheck,
  BadgeCheck,
  AlertCircle,
  CheckCircle2,
  Loader2,
  FileText,
  ExternalLink,
  ChevronDown,
  Lock,
} from 'lucide-react';
import { useDeriv } from '../hooks/useDeriv';
import {
  MAX_KYC_FILE_BYTES,
  DerivDocumentFormat,
  computeMd5Hex,
  detectDerivDocumentFormat,
} from '../src/services/derivDocumentUploader';

interface KycVerificationModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type KycTab = 'profile' | 'idv' | 'documents';

const POI_DOCUMENT_TYPES = [
  { value: 'passport', label: 'Passport', needsBack: false },
  { value: 'national_id', label: 'National ID Card', needsBack: true },
  { value: 'driving_licence', label: 'Driving Licence', needsBack: true },
  { value: 'proof_of_age', label: 'Proof of Age Card', needsBack: false },
];

const POA_DOCUMENT_TYPES = [
  { value: 'utility_bill', label: 'Utility Bill (Electricity / Water / Gas)' },
  { value: 'bankstatement', label: 'Bank / Credit Card Statement' },
  { value: 'tax_identification', label: 'Government Tax Assessment / Notice' },
  { value: 'affidavit', label: 'Signed Residence Affidavit' },
  { value: 'other', label: 'Other Official Proof of Address' },
];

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
    accountStatus,
    realAccountStatus,
    kycAuthStatus,
    realKycAuthStatus,
    kycState,
    kycLinks,
    accountSettings,
    residenceList,
    isKycLoading,
    kycError,
    kycErrorCode,
    refreshKycDetails,
    updateKycSettings,
    submitIdentityVerificationDocument,
    uploadKycDocument,
  } = useDeriv();

  const realAccount = useMemo(
    () =>
      availableAccounts.find((a) => !a.is_virtual && a.currency === 'USD') ||
      availableAccounts.find((a) => !a.is_virtual) ||
      null,
    [availableAccounts]
  );

  const effectiveStatus = account?.is_virtual ? realAccountStatus : (realAccountStatus || accountStatus);
  const effectiveKycAuth = account?.is_virtual ? realKycAuthStatus : (realKycAuthStatus || kycAuthStatus);

  const [activeTab, setActiveTab] = useState<KycTab>('profile');
  const [showLegacyWsTools, setShowLegacyWsTools] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Step 1: Personal & Address Settings (`set_settings`)
  const [profileForm, setProfileForm] = useState({
    first_name: '',
    last_name: '',
    date_of_birth: '',
    residence: '',
    citizen: '',
    phone: '',
    address_line_1: '',
    address_line_2: '',
    address_city: '',
    address_state: '',
    address_postcode: '',
  });

  // Step 2: Electronic IDV (`identity_verification_document_add`)
  const [idvCountry, setIdvCountry] = useState('');
  const [idvDocType, setIdvDocType] = useState('');
  const [idvDocNumber, setIdvDocNumber] = useState('');
  const [idvAdditionalNumber, setIdvAdditionalNumber] = useState('');

  // Step 3: Binary Document Upload (`document_upload`)
  const [uploadCategory, setUploadCategory] = useState<'poi' | 'poa'>('poi');
  const [docType, setDocType] = useState<string>('passport');
  const [pageType, setPageType] = useState<'front' | 'back'>('front');
  const [documentId, setDocumentId] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [lifetimeValid, setLifetimeValid] = useState(false);
  const [issuingCountry, setIssuingCountry] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [detectedFormat, setDetectedFormat] = useState<DerivDocumentFormat | null>(null);
  const [fileChecksum, setFileChecksum] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setFeedback(null);
    void refreshKycDetails();
  }, [isOpen, refreshKycDetails]);

  useEffect(() => {
    if (!accountSettings) return;
    const dob = accountSettings.date_of_birth
      ? new Date(Number(accountSettings.date_of_birth) * 1000).toISOString().slice(0, 10)
      : '';
    const defaultCountry = String(accountSettings.country_code || accountSettings.residence || '').toLowerCase();
    setProfileForm((prev) => ({
      first_name: accountSettings.first_name ?? prev.first_name,
      last_name: accountSettings.last_name ?? prev.last_name,
      date_of_birth: dob || prev.date_of_birth,
      residence: defaultCountry || prev.residence,
      citizen: String(accountSettings.citizen || defaultCountry || prev.citizen).toLowerCase(),
      phone: accountSettings.phone ?? prev.phone,
      address_line_1: accountSettings.address_line_1 ?? prev.address_line_1,
      address_line_2: accountSettings.address_line_2 ?? prev.address_line_2,
      address_city: accountSettings.address_city ?? prev.address_city,
      address_state: accountSettings.address_state ?? prev.address_state,
      address_postcode: accountSettings.address_postcode ?? prev.address_postcode,
    }));
    if (defaultCountry) {
      setIdvCountry((prev) => prev || defaultCountry);
      setIssuingCountry((prev) => prev || defaultCountry);
    }
  }, [accountSettings]);

  const sortedCountries = useMemo(() => {
    return [...residenceList]
      .filter((c) => c && c.value && c.text)
      .sort((a, b) => String(a.text).localeCompare(String(b.text)));
  }, [residenceList]);

  const selectedIdvCountryObj = useMemo(() => {
    return sortedCountries.find(
      (c) => String(c.value).toLowerCase() === idvCountry.toLowerCase()
    );
  }, [idvCountry, sortedCountries]);

  const supportedIdvDocs = useMemo(() => {
    const docsObj = selectedIdvCountryObj?.identity?.services?.idv?.documents_supported;
    if (!docsObj || typeof docsObj !== 'object') return [];
    return Object.entries(docsObj).map(([key, meta]: [string, any]) => ({
      key,
      displayName: String(meta?.display_name || key.replace(/_/g, ' ')),
      additionalDisplay: meta?.additional?.display_name ? String(meta.additional.display_name) : null,
    }));
  }, [selectedIdvCountryObj]);

  useEffect(() => {
    if (supportedIdvDocs.length > 0 && !supportedIdvDocs.some((d) => d.key === idvDocType)) {
      setIdvDocType(supportedIdvDocs[0].key);
    } else if (supportedIdvDocs.length === 0 && !idvDocType) {
      setIdvDocType('national_id');
    }
  }, [supportedIdvDocs, idvDocType]);

  const selectedIdvDocMeta = useMemo(() => {
    return supportedIdvDocs.find((d) => d.key === idvDocType) || null;
  }, [supportedIdvDocs, idvDocType]);

  const poiStatus = String(
    effectiveKycAuth?.poi?.status ||
    effectiveKycAuth?.identity?.status ||
    effectiveStatus?.authentication?.identity?.status ||
    'none'
  );
  const poaStatus = String(
    effectiveKycAuth?.poa?.status ||
    effectiveKycAuth?.document?.status ||
    effectiveStatus?.authentication?.document?.status ||
    'none'
  );
  const poiRejectedReasons: string[] = Array.isArray(effectiveKycAuth?.poi?.last_rejected?.rejected_reasons)
    ? effectiveKycAuth.poi.last_rejected.rejected_reasons
    : [];
  const poaRejectedReasons: string[] = Array.isArray(effectiveKycAuth?.poa?.last_rejected?.rejected_reasons)
    ? effectiveKycAuth.poa.last_rejected.rejected_reasons
    : [];

  const kycEndpointRestricted = useMemo(() => {
    const code = String(kycErrorCode || '').toLowerCase();
    const msg = String(kycError || feedback?.message || '').toLowerCase();
    return (
      code === 'authorizationrequired' ||
      code === 'permissiondenied' ||
      code === 'unrecognizedrequest' ||
      msg.includes('admin') ||
      msg.includes('scope') ||
      msg.includes('permission') ||
      msg.includes('not authorized') ||
      msg.includes('unrecognized')
    );
  }, [feedback?.message, kycError, kycErrorCode]);

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!profileForm.first_name.trim() || !profileForm.last_name.trim()) {
      setFeedback({ type: 'error', message: 'First name and last name are required by Deriv.' });
      return;
    }
    if (profileForm.address_line_1.trim().length > 70) {
      setFeedback({ type: 'error', message: 'Address Line 1 must be 70 characters or fewer.' });
      return;
    }

    try {
      await updateKycSettings({
        first_name: profileForm.first_name.trim(),
        last_name: profileForm.last_name.trim(),
        ...(profileForm.date_of_birth ? { date_of_birth: profileForm.date_of_birth } : {}),
        ...(profileForm.citizen ? { citizen: profileForm.citizen.trim().toLowerCase() } : {}),
        ...(profileForm.phone ? { phone: profileForm.phone.trim() } : {}),
        address_line_1: profileForm.address_line_1.trim(),
        ...(profileForm.address_line_2.trim() ? { address_line_2: profileForm.address_line_2.trim() } : {}),
        address_city: profileForm.address_city.trim(),
        ...(profileForm.address_state.trim() ? { address_state: profileForm.address_state.trim() } : {}),
        ...(profileForm.address_postcode.trim() ? { address_postcode: profileForm.address_postcode.trim() } : {}),
      });
      setFeedback({
        type: 'success',
        message: 'Personal & address profile saved directly to Deriv. Proceed to ID verification or document upload.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save Deriv profile settings.',
      });
    }
  };

  const handleIdvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!idvCountry.trim() || !idvDocType.trim() || !idvDocNumber.trim()) {
      setFeedback({
        type: 'error',
        message: 'Select issuing country, document type, and enter your document number.',
      });
      return;
    }

    try {
      await submitIdentityVerificationDocument({
        issuingCountry: idvCountry,
        documentType: idvDocType,
        documentNumber: idvDocNumber,
        additionalNumber: idvAdditionalNumber,
      });
      setIdvDocNumber('');
      setIdvAdditionalNumber('');
      setFeedback({
        type: 'success',
        message: 'Identity verification number submitted to Deriv API. Live verification status refreshed.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Electronic IDV verification failed.',
      });
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFeedback(null);
    setSelectedFile(file);
    setFileChecksum(null);
    setDetectedFormat(null);

    if (!file) return;
    if (file.size > MAX_KYC_FILE_BYTES) {
      setFeedback({
        type: 'error',
        message: `File is ${(file.size / (1024 * 1024)).toFixed(2)} MB. Deriv allows up to 8 MB per document.`,
      });
      return;
    }
    const format = detectDerivDocumentFormat(file);
    if (!format) {
      setFeedback({
        type: 'error',
        message: 'Unsupported file format. Choose a PNG, JPG, JPEG, or PDF document.',
      });
      return;
    }
    setDetectedFormat(format);
    try {
      const buf = await file.arrayBuffer();
      setFileChecksum(computeMd5Hex(new Uint8Array(buf)));
    } catch {
      // Checksum will still be computed cleanly inside uploadKycDocument
    }
  };

  const handleDocumentUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!selectedFile) {
      setFeedback({ type: 'error', message: 'Select a document image or PDF file to upload.' });
      return;
    }
    if (!detectedFormat) {
      setFeedback({ type: 'error', message: 'File must be PNG, JPG, JPEG, or PDF.' });
      return;
    }

    const activePoiConfig = POI_DOCUMENT_TYPES.find((d) => d.value === docType);
    const includePageType = uploadCategory === 'poi' && Boolean(activePoiConfig?.needsBack);

    try {
      const result = await uploadKycDocument(selectedFile, {
        documentType: docType,
        documentFormat: detectedFormat,
        documentId: documentId.trim() || undefined,
        expirationDate: !lifetimeValid && expirationDate ? expirationDate : undefined,
        lifetimeValid: lifetimeValid || undefined,
        pageType: includePageType ? pageType : undefined,
        documentIssuingCountry: issuingCountry.trim() || undefined,
      });

      setSelectedFile(null);
      setFileChecksum(null);
      setDetectedFormat(null);
      setFeedback({
        type: 'success',
        message: `Document uploaded & verified by Deriv (Checksum ${result.checksum.slice(0, 10)}...). Status updated.`,
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Document upload to Deriv failed.',
      });
    }
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/85 backdrop-blur-md z-[320] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-[#141922] border border-white/10 rounded-3xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3 shrink-0 bg-[#0F131A]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-red-600/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black uppercase tracking-tight text-white">
                  Deriv KYC Status &amp; Verification
                </h2>
                <span
                  className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase border ${getStatusBadgeClasses(
                    kycState
                  )}`}
                >
                  {kycState === 'verified'
                    ? 'Verified'
                    : kycState === 'pending'
                    ? 'Pending'
                    : kycState === 'rejected'
                    ? 'Rejected'
                    : kycState === 'loading'
                    ? 'Checking...'
                    : 'Incomplete'}
                </span>
              </div>
              <p className="text-[11px] text-gray-400">
                Client ID <span className="font-mono text-gray-200">{clientId || account?.loginid || 'Not Connected'}</span> • Real Account KYC Status
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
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

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Live POI & POA Status Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-3.5 rounded-2xl bg-[#0B0E14] border border-white/10 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Proof of Identity (POI)
                </span>
                <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${getStatusBadgeClasses(poiStatus)}`}>
                  {formatDerivStatusLabel(poiStatus)}
                </span>
              </div>
              {poiRejectedReasons.length > 0 && (
                <p className="text-[11px] text-red-400 leading-snug">
                  Reason: {poiRejectedReasons.join(', ')}
                </p>
              )}
            </div>

            <div className="p-3.5 rounded-2xl bg-[#0B0E14] border border-white/10 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-gray-400">
                  Proof of Address (POA)
                </span>
                <span className={`px-2 py-0.5 rounded text-[9px] font-black uppercase border ${getStatusBadgeClasses(poaStatus)}`}>
                  {formatDerivStatusLabel(poaStatus)}
                </span>
              </div>
              {poaRejectedReasons.length > 0 && (
                <p className="text-[11px] text-red-400 leading-snug">
                  Reason: {poaRejectedReasons.join(', ')}
                </p>
              )}
            </div>
          </div>

          {/* Demo Mode Context Banner (Always showing Real Account KYC) */}
          {account?.is_virtual && (
            <div className="p-3.5 rounded-2xl bg-blue-500/10 border border-blue-500/30 flex items-start gap-2.5 text-xs text-blue-100">
              <ShieldAlert className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-blue-300">
                  {realAccount
                    ? `Demo Mode Active — Showing Real Account (${realAccount.loginid}) KYC`
                    : 'Demo Mode Active — Create Real Account for KYC'}
                </p>
                <p className="text-[11px] text-blue-200/80 mt-0.5">
                  {realAccount
                    ? `You are trading on Demo (${account.loginid}), while the status above reflects your live Real account (${realAccount.loginid}) POI/POA verification.`
                    : 'You only have a Demo account right now. Create your Real USD account first, then complete POI and POA verification.'}
                </p>
              </div>
            </div>
          )}

          {/* Official Deriv API Compliance Notice & Direct Portal Verification */}
          <div className="p-4 rounded-2xl bg-[#0B0E14] border border-white/10 space-y-3">
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div className="text-xs text-gray-300 leading-relaxed">
                <p className="font-black text-white uppercase tracking-wide text-[11px]">
                  Official Deriv API Security Policy
                </p>
                <p className="text-[11px] text-gray-400 mt-1">
                  Per Deriv&apos;s official Trading API documentation, third-party OAuth apps use <code className="text-gray-200">trade</code> / <code className="text-gray-200">account_manage</code> / <code className="text-gray-200">payment</code> scopes and monitor your verification state live, while full Proof of Identity (POI) and Proof of Address (POA) documents must be submitted directly on Deriv&apos;s encrypted verification portal.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <a
                href={kycLinks.poiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-3.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors shadow-lg shadow-red-600/20"
              >
                <BadgeCheck className="w-4 h-4 shrink-0" />
                <span>Verify Identity (POI)</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
              <a
                href={kycLinks.poaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="py-2.5 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                <FileText className="w-4 h-4 shrink-0" />
                <span>Verify Address (POA)</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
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

          {/* Inline Feedback / API Errors */}
          {(feedback || kycError) && (
            <div
              className={`p-3 rounded-2xl border flex items-start gap-2.5 text-xs ${
                feedback?.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-red-500/10 border-red-500/30 text-red-300'
              }`}
            >
              {feedback?.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{feedback?.message || kycError}</span>
            </div>
          )}

          {/* Optional Direct WebSocket Form Section (Hidden by default unless user/admin token expands it) */}
          <div className="rounded-2xl border border-white/10 bg-[#0B0E14]/60 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowLegacyWsTools((prev) => !prev)}
              className="w-full px-4 py-3 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors"
            >
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-gray-300">
                  Direct WebSocket KYC Submission (Admin-Scoped Tokens Only)
                </p>
                <p className="text-[10px] text-gray-500 mt-0.5">
                  {kycEndpointRestricted
                    ? 'Current OAuth session uses standard trade/account scopes — use Deriv Portal links above.'
                    : 'Optional legacy profile/ID/document WebSocket endpoints if supported by your token.'}
                </p>
              </div>
              <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${showLegacyWsTools ? 'rotate-180' : ''}`} />
            </button>

            {showLegacyWsTools && (
              <div className="p-4 pt-1 space-y-3 border-t border-white/10">
                <div className="grid grid-cols-3 gap-2 p-1 bg-[#0B0E14] rounded-2xl border border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('profile');
                      setFeedback(null);
                    }}
                    className={`py-2.5 px-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
                      activeTab === 'profile'
                        ? 'bg-red-600 text-white shadow-lg shadow-red-600/20'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">1. Profile</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('idv');
                      setFeedback(null);
                    }}
                    className={`py-2.5 px-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
                      activeTab === 'idv'
                        ? 'bg-red-600 text-white shadow-lg shadow-red-600/20'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">2. ID Check</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('documents');
                      setFeedback(null);
                    }}
                    className={`py-2.5 px-2 rounded-xl text-[11px] font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors ${
                      activeTab === 'documents'
                        ? 'bg-red-600 text-white shadow-lg shadow-red-600/20'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    <UploadCloud className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">3. Upload Docs</span>
                  </button>
                </div>

          {/* Tab 1: Personal & Address Details (`set_settings`) */}
          {activeTab === 'profile' && (
            <form onSubmit={handleProfileSubmit} className="space-y-3 bg-[#0B0E14] p-4 rounded-2xl border border-white/10">
              <div className="text-xs text-gray-400">
                Deriv requires accurate legal name, date of birth, and residential address matching your verification documents.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">First Name</label>
                  <input
                    type="text"
                    required
                    value={profileForm.first_name}
                    onChange={(e) => setProfileForm((p) => ({ ...p, first_name: e.target.value }))}
                    placeholder="Legal first name"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Last Name</label>
                  <input
                    type="text"
                    required
                    value={profileForm.last_name}
                    onChange={(e) => setProfileForm((p) => ({ ...p, last_name: e.target.value }))}
                    placeholder="Legal last name"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={profileForm.date_of_birth}
                    onChange={(e) => setProfileForm((p) => ({ ...p, date_of_birth: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Citizenship</label>
                  <select
                    value={profileForm.citizen}
                    onChange={(e) => setProfileForm((p) => ({ ...p, citizen: e.target.value }))}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="">Select Country</option>
                    {sortedCountries.map((c) => (
                      <option key={c.value} value={String(c.value).toLowerCase()}>
                        {c.text}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                    Address Line 1 (Max 70 chars)
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={70}
                    value={profileForm.address_line_1}
                    onChange={(e) => setProfileForm((p) => ({ ...p, address_line_1: e.target.value }))}
                    placeholder="House / Flat, Street Name"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">City / Town</label>
                  <input
                    type="text"
                    required
                    value={profileForm.address_city}
                    onChange={(e) => setProfileForm((p) => ({ ...p, address_city: e.target.value }))}
                    placeholder="City"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">State / Province</label>
                  <input
                    type="text"
                    value={profileForm.address_state}
                    onChange={(e) => setProfileForm((p) => ({ ...p, address_state: e.target.value }))}
                    placeholder="State or Province"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Postal / ZIP Code</label>
                  <input
                    type="text"
                    value={profileForm.address_postcode}
                    onChange={(e) => setProfileForm((p) => ({ ...p, address_postcode: e.target.value }))}
                    placeholder="Postal code"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+1234567890"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isKycLoading}
                  className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                >
                  {isKycLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                  <span>{isKycLoading ? 'Saving to Deriv...' : 'Save Profile to Deriv'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('idv')}
                  className="px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-black uppercase text-gray-200 transition-colors"
                >
                  Next: ID Check
                </button>
              </div>
            </form>
          )}

          {/* Tab 2: Electronic IDV (`identity_verification_document_add`) */}
          {activeTab === 'idv' && (
            <form onSubmit={handleIdvSubmit} className="space-y-3 bg-[#0B0E14] p-4 rounded-2xl border border-white/10">
              <div className="text-xs text-gray-400 leading-relaxed">
                Submit an official government ID number for instant electronic verification via Deriv&apos;s IDV check. If your country requires photo uploads instead, continue to Tab 3.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Issuing Country</label>
                  <select
                    required
                    value={idvCountry}
                    onChange={(e) => setIdvCountry(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="">Select Country</option>
                    {sortedCountries.map((c) => (
                      <option key={c.value} value={String(c.value).toLowerCase()}>
                        {c.text}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Document Type</label>
                  <select
                    required
                    value={idvDocType}
                    onChange={(e) => setIdvDocType(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  >
                    {supportedIdvDocs.length > 0 ? (
                      supportedIdvDocs.map((doc) => (
                        <option key={doc.key} value={doc.key}>
                          {doc.displayName}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="national_id">National ID</option>
                        <option value="passport">Passport</option>
                        <option value="drivers_license">Driver&apos;s License</option>
                        <option value="tax_id">Tax ID / TIN</option>
                      </>
                    )}
                  </select>
                </div>

                <div className={selectedIdvDocMeta?.additionalDisplay ? '' : 'sm:col-span-2'}>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Document Number</label>
                  <input
                    type="text"
                    required
                    value={idvDocNumber}
                    onChange={(e) => setIdvDocNumber(e.target.value)}
                    placeholder="Enter ID / Passport number"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-red-500"
                  />
                </div>

                {selectedIdvDocMeta?.additionalDisplay && (
                  <div>
                    <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                      {selectedIdvDocMeta.additionalDisplay}
                    </label>
                    <input
                      type="text"
                      value={idvAdditionalNumber}
                      onChange={(e) => setIdvAdditionalNumber(e.target.value)}
                      placeholder="Additional document number"
                      className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-red-500"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <button
                  type="submit"
                  disabled={isKycLoading}
                  className="flex-1 py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                >
                  {isKycLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <BadgeCheck className="w-4 h-4" />}
                  <span>{isKycLoading ? 'Submitting ID Check...' : 'Submit Electronic ID Check'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('documents')}
                  className="px-4 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-black uppercase text-gray-200 transition-colors"
                >
                  Next: Upload Docs
                </button>
              </div>
            </form>
          )}

          {/* Tab 3: Binary Document Upload (`document_upload`) */}
          {activeTab === 'documents' && (
            <form onSubmit={handleDocumentUploadSubmit} className="space-y-3 bg-[#0B0E14] p-4 rounded-2xl border border-white/10">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setUploadCategory('poi');
                    setDocType('passport');
                  }}
                  className={`py-2 px-3 rounded-xl border text-[11px] font-black uppercase transition-colors ${
                    uploadCategory === 'poi'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#141922] border-white/10 text-gray-400 hover:text-white'
                  }`}
                >
                  Proof of Identity (POI)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUploadCategory('poa');
                    setDocType('utility_bill');
                  }}
                  className={`py-2 px-3 rounded-xl border text-[11px] font-black uppercase transition-colors ${
                    uploadCategory === 'poa'
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#141922] border-white/10 text-gray-400 hover:text-white'
                  }`}
                >
                  Proof of Address (POA)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Document Type</label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  >
                    {(uploadCategory === 'poi' ? POI_DOCUMENT_TYPES : POA_DOCUMENT_TYPES).map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Issuing Country</label>
                  <select
                    value={issuingCountry}
                    onChange={(e) => setIssuingCountry(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                  >
                    <option value="">Select Country</option>
                    {sortedCountries.map((c) => (
                      <option key={c.value} value={String(c.value).toLowerCase()}>
                        {c.text}
                      </option>
                    ))}
                  </select>
                </div>

                {uploadCategory === 'poi' && POI_DOCUMENT_TYPES.find((d) => d.value === docType)?.needsBack && (
                  <div>
                    <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">Document Side</label>
                    <select
                      value={pageType}
                      onChange={(e) => setPageType(e.target.value as 'front' | 'back')}
                      className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white focus:outline-none focus:border-red-500"
                    >
                      <option value="front">Front Side</option>
                      <option value="back">Back Side</option>
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                    Document ID / Number (Optional)
                  </label>
                  <input
                    type="text"
                    value={documentId}
                    onChange={(e) => setDocumentId(e.target.value)}
                    placeholder="Passport / Bill ID"
                    className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs font-mono text-white focus:outline-none focus:border-red-500"
                  />
                </div>

                {uploadCategory === 'poi' && (
                  <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center gap-3">
                    <div className="flex-1">
                      <label className="block text-[10px] font-black uppercase text-gray-400 mb-1">
                        Expiration Date
                      </label>
                      <input
                        type="date"
                        disabled={lifetimeValid}
                        value={expirationDate}
                        onChange={(e) => setExpirationDate(e.target.value)}
                        className="w-full px-3 py-2.5 rounded-xl bg-[#141922] border border-white/10 text-xs text-white disabled:opacity-40 focus:outline-none focus:border-red-500"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-gray-300 pt-4 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={lifetimeValid}
                        onChange={(e) => setLifetimeValid(e.target.checked)}
                        className="rounded border-white/20 bg-[#141922] text-red-600 focus:ring-red-500"
                      />
                      <span>Document has no expiry date</span>
                    </label>
                  </div>
                )}
              </div>

              {/* File Picker */}
              <label className="block p-4 rounded-2xl border-2 border-dashed border-white/15 hover:border-red-500/50 bg-[#141922] cursor-pointer transition-colors">
                <input
                  type="file"
                  accept=".png,.jpg,.jpeg,.pdf,image/png,image/jpeg,application/pdf"
                  onChange={handleFileSelected}
                  className="hidden"
                />
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-white/5 flex items-center justify-center text-gray-300 shrink-0">
                    {selectedFile ? <FileCheck2 className="w-5 h-5 text-emerald-400" /> : <FileText className="w-5 h-5" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-white truncate">
                      {selectedFile ? selectedFile.name : 'Choose PNG, JPG, JPEG, or PDF document'}
                    </p>
                    <p className="text-[10px] text-gray-400 mt-0.5">
                      {selectedFile
                        ? `${(selectedFile.size / 1024).toFixed(1)} KB • Format: ${detectedFormat || 'Unsupported'}${
                            fileChecksum ? ` • MD5: ${fileChecksum.slice(0, 12)}...` : ''
                          }`
                        : 'Max 8 MB per file • Streamed securely over Deriv encrypted WebSocket'}
                    </p>
                  </div>
                </div>
              </label>

              <button
                type="submit"
                disabled={isKycLoading || !selectedFile || !detectedFormat}
                className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
              >
                {isKycLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
                <span>{isKycLoading ? 'Uploading Encrypted Chunks...' : 'Upload Document to Deriv'}</span>
              </button>
            </form>
          )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
