import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import Icon from '../components/common/Icon';
import Header from '../components/layout/Header';
import Footer from '../components/layout/Footer';
import { authenticateAdmin, isAdminAuthenticated } from '../utils/adminAuth';

export const AdminLoginPage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string })?.from || '/admin/pending';

  useEffect(() => {
    if (isAdminAuthenticated()) {
      navigate('/admin/pending', { replace: true });
    }
  }, [navigate]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    if (!email.trim()) {
      setErrorMessage('Please enter your administrator email.');
      return;
    }
    if (!password) {
      setErrorMessage('Please enter your administrator password.');
      return;
    }

    setIsSubmitting(true);

    try {
      const result = await authenticateAdmin(email, password);
      if (result.success) {
        navigate(from, { replace: true });
      } else {
        setErrorMessage(result.error || 'Invalid administrator credentials.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Authentication failed. Please check your credentials.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickDemoFill = () => {
    setEmail('admin@eva.ai');
    setPassword('AdminEva2026!');
    setErrorMessage('');
  };

  return (
    <div className="bg-surface font-body-md text-on-surface antialiased min-h-screen flex flex-col selection:bg-primary-container selection:text-on-primary">
      <Header />

      <main className="flex-1 pt-28 pb-20 flex items-center justify-center relative overflow-hidden">
        {/* Ambient atmospheric lighting */}
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[350px] bg-primary/10 rounded-full blur-[140px] pointer-events-none" />
        <div className="absolute bottom-10 right-10 w-72 h-72 bg-secondary-container/15 rounded-full blur-[120px] pointer-events-none" />

        <div className="max-w-md w-full mx-auto px-4 sm:px-6 relative z-10">
          <div className="rounded-3xl bg-surface-container-high/60 backdrop-blur-2xl p-8 sm:p-10 shadow-2xl border border-surface-container-highest/60">
            {/* Header Title */}
            <div className="text-center mb-8">
              <div className="w-12 h-12 rounded-xl bg-primary/15 text-primary mx-auto flex items-center justify-center mb-3 shadow-[0_0_15px_rgba(242,202,80,0.2)]">
                <Icon name="admin_panel_settings" className="text-[26px]" />
              </div>
              <span className="font-label-sm text-xs uppercase tracking-widest text-primary font-bold">
                Administrative Operations
              </span>
              <h1 className="font-headline-sm text-2xl font-bold text-on-surface mt-1">
                Admin Sign In
              </h1>
              <p className="font-body-sm text-xs text-on-surface-variant mt-1.5">
                Sign in to manage provider verifications, catalog reviews, and system statistics.
              </p>
            </div>

            {/* Error Message */}
            {errorMessage && (
              <div className="mb-6 p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-medium flex items-center gap-2 animate-in fade-in duration-150">
                <Icon name="error" className="text-[18px] shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1.5">
                  Admin Email
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-on-surface-variant">
                    <Icon name="mail" className="text-[18px]" />
                  </div>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@eva.ai"
                    className="w-full pl-10 pr-4 py-3 rounded-xl bg-surface-container border border-surface-container-highest/80 text-on-surface text-sm placeholder:text-on-surface-variant/50 focus:outline-none focus:border-primary transition-colors"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-on-surface uppercase tracking-wider mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-on-surface-variant">
                    <Icon name="lock" className="text-[18px]" />
                  </div>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-10 py-3 rounded-xl bg-surface-container border border-surface-container-highest/80 text-on-surface text-sm placeholder:text-on-surface-variant/50 focus:outline-none focus:border-primary transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-on-surface-variant hover:text-on-surface"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Icon name={showPassword ? 'visibility_off' : 'visibility'} className="text-[18px]" />
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 rounded-xl bg-primary hover:bg-tertiary text-on-primary font-title-md text-sm font-bold transition-all shadow-[0_0_20px_rgba(242,202,80,0.25)] hover:shadow-[0_0_28px_rgba(242,202,80,0.4)] flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Icon name={isSubmitting ? 'hourglass_top' : 'login'} className={`text-[18px] ${isSubmitting ? 'animate-spin' : ''}`} />
                  <span>{isSubmitting ? 'Signing in...' : 'Sign In as Administrator'}</span>
                </button>
              </div>

              {/* Development Quick Fill button */}
              <div className="pt-3 border-t border-surface-container-highest/40 text-center">
                <button
                  type="button"
                  onClick={handleQuickDemoFill}
                  className="inline-flex items-center gap-1.5 text-xs text-primary hover:underline font-medium"
                >
                  <Icon name="key" className="text-[14px]" />
                  <span>Fill Admin Credentials (admin@eva.ai)</span>
                </button>
              </div>
            </form>
          </div>

          <div className="text-center mt-6">
            <Link to="/login" className="text-xs text-on-surface-variant hover:text-primary transition-colors">
              &larr; Return to Standard Role Login
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
};

export default AdminLoginPage;
