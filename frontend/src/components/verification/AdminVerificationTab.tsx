import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../common/Icon';
import { adminApi, ApiError } from '../../api/api';
import { ProviderVerification } from '../../types/verification';
import {
  normalizeBackendVerification,
  VERIFICATION_EVENT_NAME,
} from '../../utils/verificationStore';
import {
  VerificationStatusBadge,
  VerificationTypeBadge,
} from './VerificationStatusBadge';

type VerificationFilterType =
  | 'ALL'
  | 'GST_REGISTERED'
  | 'FREELANCER'
  | 'PENDING'
  | 'VERIFIED'
  | 'REJECTED'
  | 'RESUBMISSION_REQUIRED';

const FILTER_OPTIONS: { key: VerificationFilterType; label: string }[] = [
  { key: 'ALL', label: 'All' },
  { key: 'GST_REGISTERED', label: 'GST Registered' },
  { key: 'FREELANCER', label: 'Freelancers' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'VERIFIED', label: 'Verified' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'RESUBMISSION_REQUIRED', label: 'Resubmission Required' },
];

export const AdminVerificationTab: React.FC = () => {
  const [records, setRecords] = useState<ProviderVerification[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({
    ALL: 0,
    GST_REGISTERED: 0,
    FREELANCER: 0,
    PENDING: 0,
    VERIFIED: 0,
    REJECTED: 0,
    RESUBMISSION_REQUIRED: 0,
  });
  const [activeFilter, setActiveFilter] = useState<VerificationFilterType>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchVerifications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const typeParam =
        activeFilter === 'GST_REGISTERED' || activeFilter === 'FREELANCER'
          ? activeFilter
          : 'ALL';
      const statusParam =
        activeFilter === 'PENDING' ||
        activeFilter === 'VERIFIED' ||
        activeFilter === 'REJECTED' ||
        activeFilter === 'RESUBMISSION_REQUIRED'
          ? activeFilter
          : 'ALL';

      const res: any = await adminApi.getVerifications({
        status: statusParam,
        type: typeParam,
        search: searchQuery.trim() || undefined,
        page: 1,
        limit: 100,
      });

      const rawList = Array.isArray(res?.verifications)
        ? res.verifications
        : Array.isArray(res?.data?.verifications)
        ? res.data.verifications
        : Array.isArray(res?.data)
        ? res.data
        : [];

      const normalized = rawList
        .map((item: any) => normalizeBackendVerification(item))
        .filter((item: ProviderVerification | null): item is ProviderVerification => Boolean(item));

      setRecords(normalized);

      const serverCounts = res?.counts || res?.data?.counts;
      if (serverCounts && typeof serverCounts === 'object') {
        setCounts({
          ALL: Number(serverCounts.ALL ?? normalized.length),
          GST_REGISTERED: Number(serverCounts.GST_REGISTERED ?? 0),
          FREELANCER: Number(serverCounts.FREELANCER ?? 0),
          PENDING: Number(serverCounts.PENDING ?? 0),
          VERIFIED: Number(serverCounts.VERIFIED ?? 0),
          REJECTED: Number(serverCounts.REJECTED ?? 0),
          RESUBMISSION_REQUIRED: Number(serverCounts.RESUBMISSION_REQUIRED ?? 0),
        });
      }
    } catch (err: any) {
      if (err instanceof ApiError) {
        setError(err.message || 'Failed to load verification submissions from backend.');
      } else {
        setError('Network connectivity error. Could not reach admin verifications endpoint.');
      }
    } finally {
      setLoading(false);
    }
  }, [activeFilter, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchVerifications();
    }, searchQuery ? 250 : 0);
    return () => clearTimeout(timer);
  }, [fetchVerifications, searchQuery]);

  useEffect(() => {
    const handleSync = () => {
      fetchVerifications();
    };
    window.addEventListener(VERIFICATION_EVENT_NAME, handleSync);
    return () => {
      window.removeEventListener(VERIFICATION_EVENT_NAME, handleSync);
    };
  }, [fetchVerifications]);

  const formatDate = (iso?: string) => {
    if (!iso) return 'Not submitted';
    try {
      return new Date(iso).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header Banner */}
      <div className="p-5 sm:p-6 rounded-3xl bg-surface-container-high/60 backdrop-blur-xl border border-surface-container-highest/60 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Icon name="verified_user" className="text-primary text-[22px]" />
            <h2 className="font-title-lg text-lg sm:text-xl font-bold text-on-surface">
              Provider Verification
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-on-surface-variant">
            Review GST-registered businesses (via manual ClearTax check) and freelancer verification documents.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
            {counts.PENDING ?? 0} Pending
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
            {counts.VERIFIED ?? 0} Verified
          </span>
          <span className="px-3 py-1.5 rounded-xl bg-orange-500/15 text-orange-300 border border-orange-500/30 font-semibold">
            {counts.RESUBMISSION_REQUIRED ?? 0} Resubmission
          </span>
          <button
            type="button"
            onClick={fetchVerifications}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold border border-surface-container-highest/80 disabled:opacity-50"
            title="Refresh verifications from backend"
          >
            <Icon name="refresh" className={`text-[15px] ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="space-y-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {FILTER_OPTIONS.map((opt) => {
            const isActive = activeFilter === opt.key;
            return (
              <button
                key={opt.key}
                type="button"
                onClick={() => setActiveFilter(opt.key)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 ${
                  isActive
                    ? 'bg-primary text-on-primary font-bold shadow-[0_0_15px_rgba(242,202,80,0.25)]'
                    : 'bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface border border-surface-container-highest/60'
                }`}
              >
                <span>{opt.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                    isActive
                      ? 'bg-on-primary/20 text-on-primary'
                      : 'bg-surface-container-highest text-on-surface-variant'
                  }`}
                >
                  {counts[opt.key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative max-w-md">
          <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-on-surface-variant">
            <Icon name="search" className="text-[18px]" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by provider name, business name or GSTIN..."
            className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-surface-container border border-surface-container-highest/80 focus:border-primary focus:ring-1 focus:ring-primary/30 text-on-surface placeholder:text-on-surface-variant/50 text-xs sm:text-sm outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute inset-y-0 right-0 pr-3 flex items-center text-on-surface-variant hover:text-on-surface"
            >
              <Icon name="close" className="text-[16px]" />
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-5 rounded-2xl bg-error/10 border border-error/30 text-error flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Icon name="error" className="text-[22px] shrink-0 mt-0.5" />
            <div>
              <h3 className="font-title-md font-bold text-sm">Failed to load verification list</h3>
              <p className="text-xs opacity-90 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={fetchVerifications}
            className="px-4 py-2 rounded-xl bg-error text-on-error font-semibold text-xs hover:opacity-90 shrink-0"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              className="h-16 rounded-2xl bg-surface-container-high/40 border border-surface-container-highest/40 animate-pulse"
            />
          ))}
        </div>
      )}

      {/* Empty State */}
      {!loading && !error && records.length === 0 && (
        <div className="p-10 rounded-3xl bg-surface-container-high/40 border border-surface-container-highest/60 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-surface-container text-primary mx-auto flex items-center justify-center">
            <Icon name="search_off" className="text-[28px]" />
          </div>
          <h3 className="font-title-md font-bold text-on-surface">
            No matching verification submissions
          </h3>
          <p className="text-xs text-on-surface-variant max-w-md mx-auto">
            Try clearing your search query or switching verification status filters.
          </p>
          {(searchQuery || activeFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveFilter('ALL');
              }}
              className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-bright text-primary text-xs font-semibold border border-surface-container-highest"
            >
              Reset Verification Filters
            </button>
          )}
        </div>
      )}

      {/* Results */}
      {!loading && !error && records.length > 0 && (
        <>
          {/* Mobile Cards */}
          <div className="space-y-3 lg:hidden">
            {records.map((item) => (
              <div
                key={item.id || item.providerId}
                className="p-4 rounded-2xl bg-surface-container-high/60 border border-surface-container-highest/60 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-on-surface truncate">
                      {item.businessName || 'Unnamed Business'}
                    </h3>
                    <p className="text-xs text-on-surface-variant truncate">
                      {item.providerName || 'Provider'} &bull; {item.category || 'General'}
                    </p>
                  </div>
                  <VerificationStatusBadge status={item.status} />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <VerificationTypeBadge type={item.verificationType} />
                  {item.gstin && (
                    <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-surface-container text-on-surface border border-surface-container-highest/60">
                      {item.gstin}
                    </span>
                  )}
                </div>

                <div className="text-xs text-on-surface-variant space-y-1 pt-2 border-t border-surface-container">
                  <p className="truncate">
                    <span className="text-outline">Email:</span> {item.email || '—'}
                  </p>
                  <p>
                    <span className="text-outline">Submitted:</span> {formatDate(item.submittedAt)}
                  </p>
                </div>

                <Link
                  to={`/admin/providers/${item.providerId}`}
                  className="w-full py-2.5 rounded-xl bg-primary/15 hover:bg-primary text-primary hover:text-on-primary text-xs font-bold border border-primary/30 transition-all flex items-center justify-center gap-1.5"
                >
                  <span>Review Verification</span>
                  <Icon name="arrow_forward" className="text-[15px]" />
                </Link>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden lg:block rounded-3xl bg-surface-container-high/60 backdrop-blur-xl border border-surface-container-highest/60 shadow-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-surface-container/80 text-[11px] font-bold uppercase tracking-wider text-outline bg-surface-container-low/40">
                    <th className="py-3.5 px-5">Provider Name</th>
                    <th className="py-3.5 px-4">Business Name</th>
                    <th className="py-3.5 px-4">Category</th>
                    <th className="py-3.5 px-4">Email</th>
                    <th className="py-3.5 px-4">Verification Type</th>
                    <th className="py-3.5 px-4">Submission Date</th>
                    <th className="py-3.5 px-4">Verification Status</th>
                    <th className="py-3.5 px-5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container/60 text-xs">
                  {records.map((item) => (
                    <tr key={item.id || item.providerId} className="hover:bg-surface-container/40 transition-colors">
                      <td className="py-4 px-5 font-semibold text-on-surface whitespace-nowrap">
                        {item.providerName || 'Not provided'}
                      </td>
                      <td className="py-4 px-4">
                        <div className="font-bold text-on-surface">{item.businessName || 'Unnamed Business'}</div>
                        {item.gstin && (
                          <div className="font-mono text-[11px] text-primary mt-0.5">{item.gstin}</div>
                        )}
                        {item.verificationType === 'FREELANCER' && (
                          <div className="text-[11px] text-on-surface-variant mt-0.5">
                            {item.documents.length} document{item.documents.length === 1 ? '' : 's'}
                          </div>
                        )}
                      </td>
                      <td className="py-4 px-4 text-on-surface-variant whitespace-nowrap">
                        {item.category || 'General'}
                      </td>
                      <td className="py-4 px-4 text-on-surface-variant">
                        <span className="truncate block max-w-[180px]">{item.email || '—'}</span>
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <VerificationTypeBadge type={item.verificationType} />
                      </td>
                      <td className="py-4 px-4 text-on-surface-variant whitespace-nowrap">
                        {formatDate(item.submittedAt)}
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">
                        <VerificationStatusBadge status={item.status} />
                      </td>
                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <Link
                          to={`/admin/providers/${item.providerId}`}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-primary text-on-surface hover:text-on-primary font-semibold border border-surface-container-highest transition-all"
                        >
                          <span>Review</span>
                          <Icon name="arrow_forward" className="text-[14px]" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default AdminVerificationTab;
