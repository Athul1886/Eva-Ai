import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/common/Icon';
import { API_BASE_URL } from '../utils/api';
import { getAdminToken } from '../utils/adminAuth';

interface DashboardStats {
  totalCustomers: number;
  totalProviders: number;
  pendingProviders: number;
  approvedProviders: number;
  rejectedProviders: number;
}

export const AdminDashboardPage: React.FC = () => {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = async () => {
    setIsLoading(true);
    setError(null);
    const token = getAdminToken();

    try {
      const res = await fetch(`${API_BASE_URL}/admin/dashboard/stats`, {
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.message || data.error || 'Failed to fetch dashboard stats.');
      }

      setStats(data);
    } catch (err: any) {
      setError(err?.message || 'Error connecting to admin statistics service.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="font-label-sm text-label-sm uppercase tracking-widest text-primary font-bold">
            Platform Intelligence
          </span>
          <h1 className="font-display-hero text-2xl sm:text-3xl font-normal text-on-surface mt-1">
            Admin Dashboard
          </h1>
          <p className="font-body-md text-sm text-on-surface-variant mt-1">
            Real-time platform metrics, user registry counts, and vendor verification telemetry.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchStats}
          disabled={isLoading}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-surface-container-high hover:bg-surface-bright text-on-surface border border-surface-container-highest/60 text-xs font-semibold self-start sm:self-auto transition-all"
        >
          <Icon name="refresh" className={`text-[16px] ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh Stats</span>
        </button>
      </div>

      {isLoading ? (
        <div className="p-16 rounded-3xl bg-surface-container-high/30 backdrop-blur-xl border border-surface-container-highest/40 flex flex-col items-center justify-center">
          <div className="w-10 h-10 border-2 border-primary border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-sm font-semibold text-on-surface">Loading platform statistics...</p>
        </div>
      ) : error ? (
        <div className="p-8 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-center">
          <p className="text-sm font-semibold">{error}</p>
        </div>
      ) : stats ? (
        <div className="space-y-6">
          {/* Main Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {/* Card 1: Pending Providers (Critical Action) */}
            <Link
              to="/admin/pending"
              className="p-6 rounded-3xl bg-surface-container-high/70 backdrop-blur-xl border border-amber-500/30 hover:border-amber-400/60 shadow-xl transition-all group flex flex-col justify-between"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-amber-300">
                  Pending Provider Requests
                </span>
                <div className="w-10 h-10 rounded-xl bg-amber-500/15 text-amber-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Icon name="hourglass_top" className="text-[20px]" />
                </div>
              </div>
              <div className="mt-4 flex items-baseline justify-between">
                <span className="text-4xl font-black text-on-surface">
                  {stats.pendingProviders}
                </span>
                <span className="text-xs text-amber-400 font-semibold group-hover:underline flex items-center gap-1">
                  <span>Review now</span>
                  <Icon name="arrow_forward" className="text-[14px]" />
                </span>
              </div>
            </Link>

            {/* Card 2: Approved Providers */}
            <div className="p-6 rounded-3xl bg-surface-container-high/60 backdrop-blur-xl border border-surface-container-highest/60 shadow-lg flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Approved Active Providers
                </span>
                <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-300 flex items-center justify-center">
                  <Icon name="verified" className="text-[20px]" />
                </div>
              </div>
              <div className="mt-4">
                <span className="text-4xl font-black text-on-surface">
                  {stats.approvedProviders}
                </span>
              </div>
            </div>

            {/* Card 3: Total Customers */}
            <div className="p-6 rounded-3xl bg-surface-container-high/60 backdrop-blur-xl border border-surface-container-highest/60 shadow-lg flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-primary">
                  Registered Clients
                </span>
                <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center">
                  <Icon name="people" className="text-[20px]" />
                </div>
              </div>
              <div className="mt-4">
                <span className="text-4xl font-black text-on-surface">
                  {stats.totalCustomers}
                </span>
              </div>
            </div>
          </div>

          {/* Secondary Metric Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-surface-container/60 border border-surface-container-highest/60 flex items-center justify-between">
              <div>
                <span className="text-xs text-on-surface-variant font-medium">Total Registered Providers</span>
                <h4 className="text-2xl font-bold text-on-surface mt-1">{stats.totalProviders}</h4>
              </div>
              <Icon name="storefront" className="text-on-surface-variant text-[24px]" />
            </div>

            <div className="p-5 rounded-2xl bg-surface-container/60 border border-surface-container-highest/60 flex items-center justify-between">
              <div>
                <span className="text-xs text-on-surface-variant font-medium">Rejected Vendor Applications</span>
                <h4 className="text-2xl font-bold text-on-surface mt-1">{stats.rejectedProviders}</h4>
              </div>
              <Icon name="cancel" className="text-rose-400 text-[24px]" />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default AdminDashboardPage;
