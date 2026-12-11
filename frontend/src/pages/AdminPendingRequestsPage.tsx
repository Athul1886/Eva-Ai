import React, { useState, useEffect, useCallback } from 'react';
import Icon from '../components/common/Icon';
import { API_BASE_URL } from '../utils/api';
import { getAdminToken, getAdminSession } from '../utils/adminAuth';

export interface PendingProvider {
  id: string;
  userId: string;
  businessName: string;
  fullName: string;
  email: string;
  phone?: string | null;
  location?: string | null;
  approvalStatus: string;
  status?: string;
  experienceYears?: number;
  startingPrice?: number;
  category?: {
    id: string;
    name: string;
    slug: string;
  } | null;
  createdAt?: string;
}

export const AdminPendingRequestsPage: React.FC = () => {
  const [providers, setProviders] = useState<PendingProvider[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  const adminSession = getAdminSession();

  const fetchPendingProviders = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const token = getAdminToken();
    const endpoint = '/admin/providers/pending';
    const url = `${API_BASE_URL}${endpoint}`;

    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      const data = await res.json().catch(() => ({}));

      // Temporary diagnostic logging
      console.log('[Admin Pending] URL:', url);
      console.log('[Admin Pending] Status:', res.status);
      console.log('[Admin Pending] Data:', data);
      console.log('[Admin Pending] Length:', Array.isArray(data.providers) ? data.providers.length : 0);

      if (!res.ok) {
        throw new Error(data.message || data.error || `Failed to fetch pending providers (${res.status})`);
      }

      // Read response.providers correctly
      const rawProviders: PendingProvider[] = Array.isArray(data.providers)
        ? data.providers
        : Array.isArray(data)
        ? data
        : [];

      // Filter using the exact required field: provider.approvalStatus === 'PENDING'
      const pendingOnly = rawProviders.filter((p) => {
        const status = (p.approvalStatus || p.status || '').toUpperCase();
        return status === 'PENDING';
      });

      // No mock/fallback pending-provider data: render real providers directly
      setProviders(pendingOnly);
    } catch (err: any) {
      console.error('[Admin Pending] Fetch Error:', err);
      setError(err?.message || 'Failed to connect to backend service.');
      setProviders([]);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPendingProviders();
  }, [fetchPendingProviders]);

  const handleStatusUpdate = async (providerId: string, newStatus: 'APPROVED' | 'REJECTED') => {
    setActionLoadingId(providerId);
    setFeedback(null);

    const token = getAdminToken();
    const url = `${API_BASE_URL}/admin/providers/${providerId}/status`;

    try {
      const res = await fetch(url, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ status: newStatus }),
      });

      const data = await res.json().catch(() => ({}));

      console.log(`[Admin Pending] PATCH /status response (${newStatus}):`, res.status, data);

      if (!res.ok) {
        throw new Error(data.message || data.error || `Failed to update provider status (${res.status})`);
      }

      // Immediately remove approved/rejected provider from pending list
      setProviders((prev) => prev.filter((p) => p.id !== providerId));

      setFeedback({
        type: 'success',
        message: `Provider successfully ${newStatus === 'APPROVED' ? 'approved' : 'rejected'}.`,
      });

      // Auto-clear notification after 4s
      setTimeout(() => {
        setFeedback((f) => (f?.message.includes(newStatus.toLowerCase()) ? null : f));
      }, 4000);
    } catch (err: any) {
      console.error('[Admin Pending] Status update error:', err);
      setFeedback({
        type: 'error',
        message: err?.message || `Failed to update provider status.`,
      });
    } finally {
      setActionLoadingId(null);
    }
  };

  const filteredProviders = providers.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.businessName?.toLowerCase().includes(q) ||
      p.fullName?.toLowerCase().includes(q) ||
      p.email?.toLowerCase().includes(q) ||
      p.location?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      {/* Header section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="font-label-sm text-label-sm uppercase tracking-widest text-primary font-bold">
            Administrator Verification Atelier
          </span>
          <h1 className="font-display-hero text-2xl sm:text-3xl font-normal text-on-surface mt-1">
            Pending Provider Requests
          </h1>
          <p className="font-body-md text-sm text-on-surface-variant mt-1">
            Review newly registered vendor applications, examine their profiles, and grant or decline catalog clearance.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={fetchPendingProviders}
            disabled={isLoading}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface border border-surface-container-highest/60 text-xs font-semibold transition-all hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50"
          >
            <Icon name="refresh" className={`text-[16px] ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-2xl flex items-center justify-between text-xs font-medium border animate-in fade-in slide-in-from-top-2 duration-200 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            <Icon name={feedback.type === 'success' ? 'check_circle' : 'error'} className="text-[18px]" />
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-on-surface-variant hover:text-on-surface"
          >
            <Icon name="close" className="text-[16px]" />
          </button>
        </div>
      )}

      {/* Metric & Search Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* Count Card */}
        <div className="p-5 rounded-2xl bg-surface-container-high/60 backdrop-blur-xl border border-surface-container-highest/60 shadow-lg flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-outline">
              Pending Clearances
            </span>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-extrabold text-on-surface">
                {isLoading ? '...' : providers.length}
              </span>
              <span className="text-xs text-amber-400 font-medium">Awaiting action</span>
            </div>
          </div>
          <div className="w-12 h-12 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center shrink-0">
            <Icon name="pending_actions" className="text-[24px]" />
          </div>
        </div>

        {/* Search Input Filter */}
        <div className="md:col-span-2 p-2 rounded-2xl bg-surface-container-high/60 backdrop-blur-xl border border-surface-container-highest/60 flex items-center gap-3 px-4">
          <Icon name="search" className="text-on-surface-variant text-[20px]" />
          <input
            type="text"
            placeholder="Search pending providers by business name, contact name, email, or city..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant/60 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="text-on-surface-variant hover:text-on-surface text-xs"
            >
              <Icon name="close" className="text-[16px]" />
            </button>
          )}
        </div>
      </div>

      {/* Provider List / Table */}
      {isLoading ? (
        <div className="p-16 rounded-3xl bg-surface-container-high/30 backdrop-blur-xl border border-surface-container-highest/40 flex flex-col items-center justify-center text-center">
          <div className="w-10 h-10 border-2 border-primary border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-sm font-semibold text-on-surface">Loading pending providers...</p>
          <p className="text-xs text-on-surface-variant mt-1">Connecting to {API_BASE_URL}/admin/providers/pending</p>
        </div>
      ) : error ? (
        <div className="p-12 rounded-3xl bg-rose-500/10 border border-rose-500/20 text-center">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/20 text-rose-300 mx-auto flex items-center justify-center mb-3">
            <Icon name="warning" className="text-[24px]" />
          </div>
          <h3 className="font-title-md text-base font-bold text-rose-300">Failed to Load Requests</h3>
          <p className="text-xs text-on-surface-variant mt-1 max-w-md mx-auto">{error}</p>
          <button
            type="button"
            onClick={fetchPendingProviders}
            className="mt-4 px-4 py-2 rounded-xl bg-surface-container-highest hover:bg-surface-bright text-xs font-semibold text-on-surface"
          >
            Try Again
          </button>
        </div>
      ) : filteredProviders.length === 0 ? (
        <div className="p-16 rounded-3xl bg-surface-container-high/30 backdrop-blur-xl border border-surface-container-highest/40 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-2xl bg-surface-container-high flex items-center justify-center text-primary mb-4 shadow-inner">
            <Icon name="check_circle" className="text-[32px]" />
          </div>
          <h3 className="font-headline-sm text-lg font-semibold text-on-surface">
            {searchQuery ? 'No Matching Providers Found' : 'No Pending Provider Requests'}
          </h3>
          <p className="font-body-md text-xs text-on-surface-variant mt-1.5 max-w-md">
            {searchQuery
              ? `No pending providers matched your search query "${searchQuery}".`
              : 'All provider applications have been reviewed. New provider registrations will appear here for verification.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {filteredProviders.map((provider) => {
            const isActing = actionLoadingId === provider.id;

            return (
              <div
                key={provider.id}
                className="p-6 rounded-3xl bg-surface-container-high/60 backdrop-blur-xl border border-surface-container-highest/60 hover:border-primary/40 transition-all duration-200 shadow-xl flex flex-col lg:flex-row lg:items-center justify-between gap-6"
              >
                {/* Provider Information */}
                <div className="flex-1 min-w-0 space-y-3">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-title-md text-lg font-bold text-on-surface truncate">
                      {provider.businessName || 'Unnamed Business'}
                    </span>

                    {/* Status Badge */}
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wider uppercase bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                      {provider.approvalStatus || 'PENDING'}
                    </span>

                    {/* Category */}
                    {provider.category?.name && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-surface-container-highest/80 text-on-surface-variant">
                        {provider.category.name}
                      </span>
                    )}
                  </div>

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs text-on-surface-variant">
                    {/* Full Name */}
                    <div className="flex items-center gap-2">
                      <Icon name="person" className="text-[16px] text-primary shrink-0" />
                      <span className="truncate">
                        <strong className="text-on-surface font-medium">Owner:</strong> {provider.fullName || '—'}
                      </span>
                    </div>

                    {/* Email */}
                    <div className="flex items-center gap-2">
                      <Icon name="mail" className="text-[16px] text-secondary shrink-0" />
                      <span className="truncate">
                        <strong className="text-on-surface font-medium">Email:</strong> {provider.email || '—'}
                      </span>
                    </div>

                    {/* Phone */}
                    <div className="flex items-center gap-2">
                      <Icon name="call" className="text-[16px] text-emerald-400 shrink-0" />
                      <span className="truncate">
                        <strong className="text-on-surface font-medium">Phone:</strong> {provider.phone || '—'}
                      </span>
                    </div>

                    {/* Location */}
                    <div className="flex items-center gap-2">
                      <Icon name="location_on" className="text-[16px] text-amber-400 shrink-0" />
                      <span className="truncate">
                        <strong className="text-on-surface font-medium">City:</strong> {provider.location || '—'}
                      </span>
                    </div>
                  </div>

                  {/* Pricing & Experience Details */}
                  {(provider.startingPrice !== undefined || provider.experienceYears !== undefined || provider.createdAt) && (
                    <div className="flex flex-wrap items-center gap-4 pt-1 text-[11px] text-on-surface-variant/80 border-t border-surface-container-highest/30">
                      {provider.startingPrice ? (
                        <span>
                          Starting Price: <span className="text-primary font-bold">₹{provider.startingPrice.toLocaleString()}</span>
                        </span>
                      ) : null}
                      {provider.experienceYears ? (
                        <span>
                          Experience: <span className="text-on-surface font-medium">{provider.experienceYears} Years</span>
                        </span>
                      ) : null}
                      {provider.createdAt ? (
                        <span>
                          Submitted: <span className="text-on-surface font-medium">{new Date(provider.createdAt).toLocaleDateString()}</span>
                        </span>
                      ) : null}
                      <span className="font-mono text-[10px] text-outline/70">
                        ID: {provider.id}
                      </span>
                    </div>
                  )}
                </div>

                {/* Approve / Reject Action Buttons */}
                <div className="flex items-center gap-3 shrink-0 self-end lg:self-center">
                  {/* Reject Button */}
                  <button
                    type="button"
                    disabled={isActing}
                    onClick={() => handleStatusUpdate(provider.id, 'REJECTED')}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-rose-500/20 text-rose-300 hover:text-rose-200 border border-surface-container-highest hover:border-rose-500/40 text-xs font-bold transition-all disabled:opacity-50"
                  >
                    <Icon name="close" className="text-[16px]" />
                    <span>Reject</span>
                  </button>

                  {/* Approve Button */}
                  <button
                    type="button"
                    disabled={isActing}
                    onClick={() => handleStatusUpdate(provider.id, 'APPROVED')}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-primary hover:bg-tertiary text-on-primary text-xs font-bold transition-all shadow-[0_0_15px_rgba(242,202,80,0.25)] hover:shadow-[0_0_25px_rgba(242,202,80,0.45)] disabled:opacity-50"
                  >
                    <Icon name={isActing ? 'hourglass_top' : 'check'} className={`text-[16px] ${isActing ? 'animate-spin' : ''}`} />
                    <span>Approve</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AdminPendingRequestsPage;
