import React, { useEffect, useState } from 'react';
import { Outlet, Link, useLocation, useNavigate, Navigate } from 'react-router-dom';
import Icon from '../common/Icon';
import ThemeToggle from '../common/ThemeToggle';
import { getAdminSession, isAdminAuthenticated, clearAdminSession } from '../../utils/adminAuth';

export const AdminLayout: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const [session, setSession] = useState(getAdminSession());
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    const handleUpdate = () => {
      setSession(getAdminSession());
    };
    window.addEventListener('eva_ai_admin_session_updated', handleUpdate);
    return () => window.removeEventListener('eva_ai_admin_session_updated', handleUpdate);
  }, []);

  // Protect Admin Portal
  if (!isAdminAuthenticated()) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  }

  const handleLogout = () => {
    clearAdminSession();
    navigate('/admin/login', { replace: true });
  };

  const navItems = [
    {
      to: '/admin/pending',
      label: 'Pending Requests',
      icon: 'pending_actions',
      active: location.pathname.includes('/pending'),
    },
    {
      to: '/admin/providers',
      label: 'All Providers',
      icon: 'storefront',
      active: location.pathname === '/admin/providers',
    },
    {
      to: '/admin/dashboard',
      label: 'Dashboard Stats',
      icon: 'insights',
      active: location.pathname === '/admin/dashboard',
    },
  ];

  return (
    <div className="bg-surface font-body-md text-on-surface antialiased min-h-screen flex flex-col selection:bg-primary-container selection:text-on-primary">
      {/* Admin Top Header */}
      <header className="sticky top-0 z-40 bg-surface/80 backdrop-blur-2xl border-b border-surface-container/60 shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          {/* Brand Logo & Admin Badge */}
          <div className="flex items-center gap-3">
            <Link to="/admin/pending" className="flex items-center gap-2.5 group">
              <div className="w-8 h-8 rounded-lg bg-surface-container-high flex items-center justify-center shadow-inner group-hover:scale-105 transition-transform">
                <Icon name="shield" className="text-primary text-[18px]" />
              </div>
              <div className="flex flex-col">
                <span className="font-headline-sm text-sm font-bold tracking-wider text-primary uppercase">
                  EVA-AI ADMIN
                </span>
                <span className="font-label-sm text-[10px] uppercase text-on-surface-variant -mt-0.5 tracking-widest">
                  Control Room
                </span>
              </div>
            </Link>

            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-primary/10 text-primary border border-primary/20">
              Verified Staff
            </span>
          </div>

          {/* Navigation Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-1">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all ${
                  item.active
                    ? 'bg-primary/15 text-primary'
                    : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high/50'
                }`}
              >
                <Icon name={item.icon} className="text-[16px]" />
                <span>{item.label}</span>
              </Link>
            ))}
          </nav>

          {/* Actions & Admin Profile */}
          <div className="flex items-center gap-3">
            <ThemeToggle />

            <div className="hidden sm:flex items-center gap-2 pl-2 border-l border-surface-container-highest/60">
              <div className="w-8 h-8 rounded-full bg-surface-container-highest text-primary flex items-center justify-center text-xs font-bold shadow-inner">
                A
              </div>
              <div className="flex flex-col text-left">
                <span className="text-xs font-medium text-on-surface leading-tight">
                  {session?.fullName || 'Administrator'}
                </span>
                <span className="text-[10px] text-on-surface-variant leading-tight">
                  {session?.email || 'admin@eva.ai'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container-high hover:bg-rose-500/20 text-on-surface-variant hover:text-rose-300 border border-surface-container-highest/60 text-xs font-medium transition-colors"
              title="Sign Out"
            >
              <Icon name="logout" className="text-[16px]" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>

            {/* Mobile Menu Button */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="md:hidden p-2 rounded-xl bg-surface-container text-on-surface"
              aria-label="Toggle Navigation"
            >
              <Icon name={isMobileMenuOpen ? 'close' : 'menu'} className="text-[20px]" />
            </button>
          </div>
        </div>

        {/* Mobile Navigation Dropdown */}
        {isMobileMenuOpen && (
          <div className="md:hidden border-t border-surface-container/60 bg-surface-container-high p-4 space-y-2 animate-in slide-in-from-top-2 duration-150">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                onClick={() => setIsMobileMenuOpen(false)}
                className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl text-xs font-semibold ${
                  item.active
                    ? 'bg-primary/20 text-primary'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                <Icon name={item.icon} className="text-[18px]" />
                <span>{item.label}</span>
              </Link>
            ))}
          </div>
        )}
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8">
        <Outlet />
      </main>

      {/* Admin Footer */}
      <footer className="border-t border-surface-container/40 py-6 text-center text-xs text-on-surface-variant/70">
        <p>Eva-Ai Event &amp; Wedding Atelier &bull; Administrative Operations</p>
      </footer>
    </div>
  );
};

export default AdminLayout;
