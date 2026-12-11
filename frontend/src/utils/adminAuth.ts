import { apiClient, setAuthTokens, clearAuthTokens, getAccessToken, API_BASE_URL } from './api';

export const ADMIN_SESSION_KEY = 'eva_ai_admin_session';
export const ADMIN_TOKEN_KEY = 'eva_ai_admin_token';

export interface AdminSession {
  adminId: string;
  fullName: string;
  email: string;
  role: 'admin';
  loginAt: string;
}

/**
 * Retrieve active admin session from localStorage
 */
export function getAdminSession(): AdminSession | null {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (err) {
    console.warn('Failed to parse admin session from localStorage:', err);
    return null;
  }
}

/**
 * Retrieve admin JWT token from localStorage
 */
export function getAdminToken(): string | null {
  try {
    return localStorage.getItem(ADMIN_TOKEN_KEY) || getAccessToken();
  } catch {
    return null;
  }
}

/**
 * Check if admin is currently authenticated
 */
export function isAdminAuthenticated(): boolean {
  const session = getAdminSession();
  const token = getAdminToken();
  return !!(session && session.role === 'admin' && token);
}

/**
 * Set active admin session and token in localStorage
 */
export function setAdminSession(session: AdminSession, token: string): void {
  try {
    localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
    setAuthTokens({ accessToken: token });
    window.dispatchEvent(new Event('eva_ai_admin_session_updated'));
  } catch (err) {
    console.warn('Failed to save admin session to localStorage:', err);
  }
}

/**
 * Clear admin session and JWT token
 */
export function clearAdminSession(): void {
  try {
    localStorage.removeItem(ADMIN_SESSION_KEY);
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    clearAuthTokens();
    window.dispatchEvent(new Event('eva_ai_admin_session_updated'));
  } catch (err) {
    console.warn('Failed to clear admin session from localStorage:', err);
  }
}

/**
 * Authenticate admin with credentials against POST /api/auth/login
 */
export async function authenticateAdmin(
  email: string,
  password: string
): Promise<{ success: boolean; session?: AdminSession; token?: string; error?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: email.trim(), password }),
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok || !data.token) {
      return {
        success: false,
        error: data.message || data.error || 'Invalid administrator email or password.',
      };
    }

    if (data.user?.role !== 'admin') {
      return {
        success: false,
        error: 'Access denied: this account does not possess administrator privileges.',
      };
    }

    const session: AdminSession = {
      adminId: data.user.id,
      fullName: data.user.fullName || data.user.full_name || 'System Administrator',
      email: data.user.email,
      role: 'admin',
      loginAt: new Date().toISOString(),
    };

    setAdminSession(session, data.token);

    return {
      success: true,
      session,
      token: data.token,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err?.message || 'Network error while attempting admin authentication.',
    };
  }
}
