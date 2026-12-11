/**
 * Eva-Ai Frontend API Integration Foundation
 * Single Source of Truth: Unified REST API Contract
 */

import { Booking, BookingStatus } from '../types/booking';
import { EventPlanData } from '../types/event';
import { ProviderAccount, ProviderCategoryType } from '../types/provider';
import { Provider } from '../types/service';
import { GSTReviewDetails, ProviderVerification, PublicProviderVerification, VerificationStatus } from '../types/verification';

// ---------------------------------------------------------------------------
// 1. API Base URL configuration
// ---------------------------------------------------------------------------
declare global {
  interface ImportMetaEnv {
    readonly VITE_API_URL?: string;
    readonly VITE_API_BASE_URL?: string;
    [key: string]: any;
  }
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

const getBaseUrl = (): string => {
  const envUrl =
    (import.meta as any).env?.VITE_API_URL ||
    import.meta.env?.VITE_API_URL ||
    (import.meta as any).env?.VITE_API_BASE_URL ||
    import.meta.env?.VITE_API_BASE_URL;
  if (envUrl && typeof envUrl === 'string') {
    return envUrl.trim().replace(/\/+$/, '');
  }
  return '';
};

export const API_BASE_URL = getBaseUrl();

/**
 * Returns the authoritative deployed public origin for generating public guest URLs.
 * Ensures QR codes generated even on local dev contain the live public URL rather than localhost:5173.
 */
export const getPublicAppOrigin = (): string => {
  // 1. Explicit frontend app URL in env if provided (VITE_APP_URL / VITE_PUBLIC_APP_URL / VITE_FRONTEND_URL)
  const envAppUrl =
    (import.meta as any).env?.VITE_APP_URL ||
    (import.meta as any).env?.VITE_PUBLIC_APP_URL ||
    (import.meta as any).env?.VITE_FRONTEND_URL ||
    (import.meta as any).env?.VITE_PUBLIC_URL;

  if (envAppUrl && typeof envAppUrl === 'string' && envAppUrl.trim()) {
    return envAppUrl.trim().replace(/\/+$/, '');
  }

  // 2. Active frontend window origin (e.g. deployed domain or active tunnel)
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return '';
};

export const getPublicInvitationUrl = (publicToken: string): string => {
  const origin = getPublicAppOrigin();
  return `${origin}/invitation/${publicToken}`;
};

// ---------------------------------------------------------------------------
// 2. Authentication Token Storage & Session Helpers
// ---------------------------------------------------------------------------
export const AUTH_TOKEN_KEY = 'eva_ai_auth_token';
export const REFRESH_TOKEN_KEY = 'eva_ai_refresh_token';

/**
 * Safely extracts access token from localStorage across standard keys:
 * direct auth token, customer session, provider session, or Supabase keys.
 */
export function getStoredAccessToken(): string | null {
  try {
    // 1. Direct explicit token key
    const directToken =
      localStorage.getItem(AUTH_TOKEN_KEY) ||
      localStorage.getItem('access_token') ||
      localStorage.getItem('token');
    if (directToken) return directToken;

    // 2. Customer session object in localStorage
    const customerSession = localStorage.getItem('eva_ai_customer_session');
    if (customerSession) {
      const parsed = JSON.parse(customerSession);
      const token = parsed?.token || parsed?.accessToken || parsed?.access_token;
      if (token && typeof token === 'string') return token;
    }

    // 3. Provider session object in localStorage
    const providerSession = localStorage.getItem('eva_ai_provider_session');
    if (providerSession) {
      const parsed = JSON.parse(providerSession);
      const token = parsed?.token || parsed?.accessToken || parsed?.access_token;
      if (token && typeof token === 'string') return token;
    }

    // 4. Admin session object in localStorage
    const adminSession = localStorage.getItem('eva_ai_admin_session');
    if (adminSession) {
      const parsed = JSON.parse(adminSession);
      const token = parsed?.token || parsed?.accessToken || parsed?.access_token;
      if (token && typeof token === 'string') return token;
    }

    // 5. Supabase standard persisted session key (sb-*-auth-token)
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && (key.startsWith('sb-') || key.includes('supabase')) && key.endsWith('-auth-token')) {
        const item = localStorage.getItem(key);
        if (item) {
          const parsed = JSON.parse(item);
          if (parsed?.access_token) return parsed.access_token;
          if (parsed?.currentSession?.access_token) return parsed.currentSession.access_token;
        }
      }
    }
  } catch {
    // Avoid breaking if localStorage is unavailable or malformed
  }
  return null;
}

export function setStoredAccessToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

export function getStoredRefreshToken(): string | null {
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredRefreshToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(REFRESH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(REFRESH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

// ---------------------------------------------------------------------------
// 3. API Error & Envelope Types
// ---------------------------------------------------------------------------
export interface ApiContractResponse<T = any> {
  success: boolean;
  message?: string;
  data?: T;
  error?: string;
  missingFields?: string[];
  [key: string]: any;
}

export class ApiError extends Error {
  status: number;
  errorKey?: string;
  missingFields?: string[];
  responseBody?: any;

  constructor(
    status: number,
    message: string,
    errorKey?: string,
    missingFields?: string[],
    responseBody?: any
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errorKey = errorKey;
    this.missingFields = missingFields;
    this.responseBody = responseBody;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export interface RequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  body?: unknown;
  token?: string | null;
  params?: Record<string, string | number | boolean | undefined | null>;
  _retry?: boolean;
}

// ---------------------------------------------------------------------------
// 4. Token Refresh & Auth Invalidation Handling
// ---------------------------------------------------------------------------
let activeRefreshPromise: Promise<string | null> | null = null;

/**
 * Safely clears authentication tokens and active session without destroying
 * unrelated customer data (preserves event drafts, bookings, and selected services).
 */
export function handleAuthFailure(): void {
  try {
    setStoredAccessToken(null);
    setStoredRefreshToken(null);
    localStorage.removeItem('eva_ai_customer_session');
    localStorage.removeItem('eva_ai_provider_session');
    localStorage.removeItem('eva_ai_admin_session');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('eva_ai_customer_session_updated'));
      window.dispatchEvent(new Event('eva_ai_provider_session_updated'));
      window.dispatchEvent(new Event('eva_ai_admin_session_updated'));
    }
  } catch {
    // Ignore storage issues in restricted environments
  }
}

/**
 * Shared in-flight refresh promise to prevent duplicate concurrent refresh calls.
 */
export async function getOrStartTokenRefresh(refreshToken: string): Promise<string | null> {
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      const refreshUrl = `${API_BASE_URL}${API_ENDPOINTS.AUTH_REFRESH}`;

      const res = await fetch(refreshUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken }),
      });

      let responseData: any = null;
      try {
        responseData = await res.json();
      } catch {
        responseData = null;
      }

      if (!res.ok) {
        const errorMsg =
          responseData?.message ||
          responseData?.error ||
          `Token refresh failed with status ${res.status}`;
        throw new ApiError(
          res.status,
          errorMsg,
          responseData?.error || 'REFRESH_FAILED',
          responseData?.missingFields,
          responseData
        );
      }

      // Extract new tokens from contract response
      const newAccessToken =
        responseData?.data?.session?.access_token ||
        responseData?.data?.token ||
        responseData?.data?.accessToken ||
        responseData?.session?.access_token ||
        responseData?.token ||
        responseData?.accessToken ||
        null;

      const newRefreshToken =
        responseData?.data?.session?.refresh_token ||
        responseData?.data?.refreshToken ||
        responseData?.session?.refresh_token ||
        responseData?.refreshToken ||
        null;

      if (!newAccessToken) {
        throw new ApiError(
          401,
          'No new access token returned by refresh endpoint',
          'INVALID_REFRESH_RESPONSE'
        );
      }

      // Store new access token
      setStoredAccessToken(newAccessToken);

      // Store new refresh token if returned
      if (newRefreshToken) {
        setStoredRefreshToken(newRefreshToken);
      }

      // Also update customer session object in localStorage if present
      try {
        const sessionRaw = localStorage.getItem('eva_ai_customer_session');
        if (sessionRaw) {
          const session = JSON.parse(sessionRaw);
          session.token = newAccessToken;
          localStorage.setItem('eva_ai_customer_session', JSON.stringify(session));
        }
      } catch { }

      // Also update provider session object in localStorage if present
      try {
        const sessionRaw = localStorage.getItem('eva_ai_provider_session');
        if (sessionRaw) {
          const session = JSON.parse(sessionRaw);
          session.token = newAccessToken;
          localStorage.setItem('eva_ai_provider_session', JSON.stringify(session));
        }
      } catch { }

      return newAccessToken;
    } catch (err) {
      handleAuthFailure();
      throw err;
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

// ---------------------------------------------------------------------------
// 4. Reusable Core API Request Helper
// ---------------------------------------------------------------------------
/**
 * Safe, centralized API request wrapper that adheres strictly to contract error
 * responses, automatically includes Bearer tokens, and protects credentials.
 */
export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestOptions = {}
): Promise<ApiContractResponse<T>> {
  const method = options.method || 'GET';
  const headers: Record<string, string> = { ...options.headers };

  // Set Content-Type for JSON payloads if body is provided and not FormData
  let requestBody: BodyInit | undefined;
  if (options.body !== undefined && options.body !== null) {
    if (typeof FormData !== 'undefined' && options.body instanceof FormData) {
      requestBody = options.body;
    } else if (typeof options.body === 'string') {
      requestBody = options.body;
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
    } else {
      requestBody = JSON.stringify(options.body);
      if (!headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
      }
    }
  }

  // Attach Authorization Bearer token if not explicitly overridden
  const token = options.token !== undefined ? options.token : getStoredAccessToken();
  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // Build query string if params are provided
  let queryString = '';
  if (options.params) {
    const searchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(options.params)) {
      if (value !== undefined && value !== null && value !== '') {
        searchParams.append(key, String(value));
      }
    }
    const query = searchParams.toString();
    if (query) {
      queryString = `?${query}`;
    }
  }

  // Construct absolute request URL from API_BASE_URL
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const fullUrl = `${API_BASE_URL}${cleanEndpoint}${queryString}`;

  let response: Response;
  try {
    response = await fetch(fullUrl, {
      method,
      headers,
      body: requestBody,
    });
  } catch (networkErr: any) {
    // Network or CORS failure
    throw new ApiError(
      0,
      networkErr?.message || 'Network request failed. Please check connectivity.',
      'NETWORK_ERROR'
    );
  }

  // Parse JSON response safely
  let responseData: any = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      responseData = await response.json();
    } catch {
      responseData = null;
    }
  } else {
    try {
      const text = await response.text();
      try {
        responseData = JSON.parse(text);
      } catch {
        responseData = text ? { message: text } : null;
      }
    } catch {
      responseData = null;
    }
  }

  // Check HTTP status or contract error state
  if (!response.ok) {
    const errorMsg =
      responseData?.message ||
      responseData?.error ||
      `Request failed with status ${response.status}`;
    const errorKey = responseData?.error || `HTTP_${response.status}`;
    const missingFields = Array.isArray(responseData?.missingFields)
      ? responseData.missingFields
      : undefined;

    // Handle 401 Unauthorized for token refresh
    if (response.status === 401) {
      const isAuthEndpoint =
        cleanEndpoint === API_ENDPOINTS.AUTH_LOGIN ||
        cleanEndpoint === API_ENDPOINTS.AUTH_REGISTER ||
        cleanEndpoint === API_ENDPOINTS.AUTH_REFRESH ||
        cleanEndpoint === API_ENDPOINTS.AUTH_LOGOUT;

      if (!options._retry && !isAuthEndpoint) {
        const storedRefreshToken = getStoredRefreshToken();
        if (storedRefreshToken) {
          try {
            const newToken = await getOrStartTokenRefresh(storedRefreshToken);
            if (newToken) {
              // Retry the original failed request exactly once with the new access token
              const retryHeaders = { ...options.headers };
              retryHeaders['Authorization'] = `Bearer ${newToken}`;
              delete retryHeaders['authorization'];

              return await apiRequest<T>(endpoint, {
                ...options,
                headers: retryHeaders,
                token: newToken,
                _retry: true,
              });
            }
          } catch {
            // Token refresh failed -> handleAuthFailure() was called in getOrStartTokenRefresh
            throw new ApiError(401, errorMsg, errorKey, missingFields, responseData);
          }
        } else {
          // No refresh token available to refresh session
          handleAuthFailure();
        }
      } else if (options._retry) {
        // Retried request still failed with 401 -> session invalid
        handleAuthFailure();
      }
    }

    throw new ApiError(response.status, errorMsg, errorKey, missingFields, responseData);
  }

  // Fallback if backend returned 200 with success: false
  if (responseData && typeof responseData === 'object' && responseData.success === false) {
    const errorMsg = responseData.message || responseData.error || 'Operation failed';
    const errorKey = responseData.error || 'OPERATION_FAILED';
    const missingFields = Array.isArray(responseData.missingFields)
      ? responseData.missingFields
      : undefined;

    throw new ApiError(response.status, errorMsg, errorKey, missingFields, responseData);
  }

  return responseData as ApiContractResponse<T>;
}

// ---------------------------------------------------------------------------
// 5. Unified REST API Endpoints Contract Constants
// ---------------------------------------------------------------------------
export const API_ENDPOINTS = {
  // Auth
  AUTH_REGISTER: '/auth/register',
  AUTH_LOGIN: '/auth/login',
  AUTH_ME: '/auth/me',
  AUTH_REFRESH: '/auth/refresh',
  AUTH_LOGOUT: '/auth/logout',

  // Providers
  PROVIDERS: '/providers',
  PROVIDER_BY_ID: (id: string) => `/providers/${id}`,
  PROVIDER_PUBLIC_VERIFICATION_STATUS: (id: string) => `/providers/${id}/verification-status`,
  PROVIDER_CATEGORIES: '/providers/categories',
  PROVIDER_UNAVAILABLE_DATES: (id: string) => `/providers/${id}/unavailable-dates`,
  PROVIDER_PROFILE: '/providers/profile',
  PROVIDER_VERIFICATION: '/providers/verification',
  PROVIDER_VERIFICATION_SUBMIT: '/providers/verification/submit',
  PROVIDER_VERIFICATION_RESUBMIT: '/providers/verification/resubmit',
  PROVIDER_VERIFICATION_DOCUMENTS: '/providers/verification/documents',
  PROVIDER_VERIFICATION_DOCUMENT_BY_ID: (docId: string) =>
    `/providers/verification/documents/${docId}`,
  PROVIDER_VERIFICATION_DOCUMENT_URL: (docId: string) =>
    `/providers/verification/documents/${docId}/url`,
  PROVIDER_AVAILABILITY_SYNC: '/providers/availability/sync',
  PROVIDER_AVAILABILITY: '/providers/availability',
  PROVIDER_AVAILABILITY_BY_ID: (id: string) => `/providers/availability/${id}`,
  PROVIDER_PORTFOLIO: '/providers/portfolio',
  PROVIDER_PORTFOLIO_BY_ID: (id: string) => `/providers/portfolio/${id}`,

  // Events
  EVENTS: '/events',
  EVENT_BY_ID: (id: string) => `/events/${id}`,
  EVENT_SERVICES: (id: string) => `/events/${id}/services`,
  EVENT_SERVICE_BY_CART_ID: (id: string, cartItemId: string) =>
    `/events/${id}/services/${cartItemId}`,
  EVENT_SERVICE_BY_SERVICE_ID: (id: string, serviceId: string) =>
    `/events/${id}/services/${serviceId}`,
  EVENT_PLAN: (id: string) => `/events/${id}/plan`,
  EVENT_BOOKINGS: (id: string) => `/events/${id}/bookings`,

  // Bookings
  BOOKINGS: '/bookings',
  BOOKINGS_MY: '/bookings/my',
  BOOKINGS_PROVIDER: '/bookings/provider',
  BOOKING_STATUS: (id: string) => `/bookings/${id}/status`,

  // Services
  SERVICES: '/services',
  SERVICES_MY: '/services/my',
  SERVICE_BY_ID: (id: string) => `/services/${id}`,

  // Admin
  ADMIN_DASHBOARD_STATS: '/admin/dashboard/stats',
  ADMIN_USERS: '/admin/users',
  ADMIN_PROVIDERS: '/admin/providers',
  ADMIN_PROVIDER_BY_ID: (id: string) => `/admin/providers/${id}`,
  ADMIN_PROVIDERS_PENDING: '/admin/providers/pending',
  ADMIN_PROVIDER_STATUS: (id: string) => `/admin/providers/${id}/status`,
  ADMIN_VERIFICATIONS: '/admin/verifications',
  ADMIN_VERIFICATION_BY_PROVIDER: (providerId: string) =>
    `/admin/verifications/${providerId}`,
  ADMIN_VERIFICATION_REVIEW: (providerId: string) =>
    `/admin/verifications/${providerId}/review`,
  ADMIN_VERIFICATION_DOCUMENT_URL: (providerId: string, docId: string) =>
    `/admin/verifications/${providerId}/documents/${docId}/url`,

  // AI Recommendations & Chatbot
  RECOMMENDATIONS: '/recommendations',
  AI_CHAT: '/ai/chat',

  // Invitations & Public Guest Suite
  INVITATIONS: '/invitations',
  INVITATION_BY_ID: (id: string) => `/invitations/${id}`,
  EVENT_INVITATION: (eventId: string) => `/events/${eventId}/invitation`,
  PUBLIC_INVITATION: (publicToken: string) => `/public/invitations/${publicToken}`,
  PUBLIC_INVITATION_RSVP: (publicToken: string) => `/public/invitations/${publicToken}/rsvp`,
} as const;

// ---------------------------------------------------------------------------
// 6. Contract Domain Helpers (Prepared for subsequent integration phases)
// ---------------------------------------------------------------------------

export interface AIRecommendationPreferences {
  styles?: string[];
  tags?: string[];
}

export interface AIRecommendationRequest {
  eventType: string;
  eventDate: string;
  location: string;
  guestCount: number;
  budget: number;
  requiredServices: string[];
  preferences?: AIRecommendationPreferences;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
}

export interface AIRecommendationProvider {
  providerId: string;
  serviceId: string;
  providerName: string;
  serviceName: string;
  location: string;
  startingPrice: number;
  rating: number;
  reviewCount: number;
  matchScore: number;
  matchReasons: string[];
  isAvailable: boolean;
}

export interface AIRecommendationCategory {
  category: string;
  providers: AIRecommendationProvider[];
}

export interface AIRecommendationMeta {
  eventType: string;
  location: string;
  budget: number;
  guestCount: number;
}

export interface AIRecommendationResponse {
  success: boolean;
  message?: string;
  recommendations: AIRecommendationCategory[];
  meta?: AIRecommendationMeta;
  errors?: { field?: string; message: string }[];
}

/**
 * Authentication Endpoints API
 */
export const authApi = {
  register: <T = any>(payload: {
    email: string;
    password?: string;
    fullName?: string;
    role?: 'customer' | 'provider';
    phone?: string;
    location?: string;
    [key: string]: any;
  }) => apiRequest<T>(API_ENDPOINTS.AUTH_REGISTER, { method: 'POST', body: payload }),

  registerCustomer: <T = any>(payload: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    location: string;
  }) =>
    apiRequest<T>(API_ENDPOINTS.AUTH_REGISTER, {
      method: 'POST',
      body: {
        fullName: payload.fullName,
        email: payload.email,
        password: payload.password,
        phone: payload.phone,
        location: payload.location,
        role: 'customer',
      },
    }),

  login: <T = any>(payload: { email: string; password?: string;[key: string]: any }) =>
    apiRequest<T>(API_ENDPOINTS.AUTH_LOGIN, { method: 'POST', body: payload }),

  getMe: <T = any>() => apiRequest<T>(API_ENDPOINTS.AUTH_ME, { method: 'GET' }),

  me: <T = any>() => apiRequest<T>(API_ENDPOINTS.AUTH_ME, { method: 'GET' }),

  updateMe: <T = any>(payload: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.AUTH_ME, { method: 'PUT', body: payload }),

  refresh: <T = any>(refreshToken?: string) => {
    const token = refreshToken || getStoredRefreshToken();
    if (!token) {
      handleAuthFailure();
      return Promise.reject(
        new ApiError(401, 'No refresh token available', 'NO_REFRESH_TOKEN')
      );
    }
    return getOrStartTokenRefresh(token).then((newToken) => ({
      success: true,
      data: { token: newToken } as any,
    }));
  },

  logout: async <T = any>() => {
    try {
      return await apiRequest<T>(API_ENDPOINTS.AUTH_LOGOUT, { method: 'POST' });
    } catch {
      // Best effort logout on backend (e.g. token already expired or network unavailable)
      return { success: true } as ApiContractResponse<T>;
    } finally {
      handleAuthFailure();
    }
  },
};

/**
 * Providers Endpoints API
 */
export const providersApi = {
  getAll: <T = Provider[]>(params?: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDERS, { method: 'GET', params }),

  getById: <T = Provider>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_BY_ID(id), { method: 'GET' }),

  getCategories: <T = string[] | { id: string; name: string; icon?: string }[]>() =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_CATEGORIES, { method: 'GET' }),

  getUnavailableDates: <T = string[]>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_UNAVAILABLE_DATES(id), { method: 'GET' }),

  getProfile: <T = ProviderAccount>() =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_PROFILE, { method: 'GET' }),

  updateProfile: <T = ProviderAccount>(data: Partial<ProviderAccount> | Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_PROFILE, { method: 'PUT', body: data }),

  syncAvailability: <T = any>(data: { dates?: string[];[key: string]: any }) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_AVAILABILITY_SYNC, { method: 'PUT', body: data }),

  getAvailability: <T = any>() =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_AVAILABILITY, { method: 'GET' }),

  addAvailability: <T = any>(data: { date: string; reason?: string;[key: string]: any }) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_AVAILABILITY, { method: 'POST', body: data }),

  deleteAvailability: <T = any>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_AVAILABILITY_BY_ID(id), { method: 'DELETE' }),

  getPortfolio: <T = any[]>() =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_PORTFOLIO, { method: 'GET' }),

  addPortfolio: <T = any>(data: FormData | Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_PORTFOLIO, { method: 'POST', body: data }),

  updatePortfolio: <T = any>(id: string, data: FormData | Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_PORTFOLIO_BY_ID(id), { method: 'PUT', body: data }),

  deletePortfolio: <T = any>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_PORTFOLIO_BY_ID(id), { method: 'DELETE' }),

  getVerification: <T = { verification: ProviderVerification }>() =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_VERIFICATION, { method: 'GET' }),

  submitVerification: <T = { verification: ProviderVerification }>(
    data: FormData | { verificationType: 'GST_REGISTERED' | 'FREELANCER'; gstin?: string },
    tokenOverride?: string | null
  ) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_VERIFICATION_SUBMIT, {
      method: 'POST',
      body: data,
      ...(tokenOverride ? { token: tokenOverride } : {}),
    }),

  resubmitVerification: <T = { verification: ProviderVerification }>(
    data:
      | FormData
      | {
          verificationType: 'GST_REGISTERED' | 'FREELANCER';
          gstin?: string;
          replaceDocumentIds?: string[];
        }
  ) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_VERIFICATION_RESUBMIT, {
      method: 'POST',
      body: data,
    }),

  uploadVerificationDocuments: <T = { documents: any[] }>(formData: FormData) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_VERIFICATION_DOCUMENTS, {
      method: 'POST',
      body: formData,
    }),

  replaceVerificationDocument: <T = { document: any }>(docId: string, formData: FormData) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_VERIFICATION_DOCUMENT_BY_ID(docId), {
      method: 'PUT',
      body: formData,
    }),

  deleteVerificationDocument: <T = any>(docId: string) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_VERIFICATION_DOCUMENT_BY_ID(docId), {
      method: 'DELETE',
    }),

  getVerificationDocumentUrl: <
    T = { documentId: string; fileName: string; mimeType: string; signedUrl: string; expiresIn: number },
  >(
    docId: string
  ) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_VERIFICATION_DOCUMENT_URL(docId), {
      method: 'GET',
    }),

  getPublicVerificationStatus: <T = { verification: PublicProviderVerification }>(providerId: string) =>
    apiRequest<T>(API_ENDPOINTS.PROVIDER_PUBLIC_VERIFICATION_STATUS(providerId), {
      method: 'GET',
    }),
};

/**
 * Events Endpoints API
 */
export const eventsApi = {
  create: <T = any>(eventData: Partial<EventPlanData> | Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.EVENTS, { method: 'POST', body: eventData }),

  getAll: <T = any[]>() => apiRequest<T>(API_ENDPOINTS.EVENTS, { method: 'GET' }),

  getById: <T = any>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_BY_ID(id), { method: 'GET' }),

  update: <T = any>(id: string, eventData: Partial<EventPlanData> | Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_BY_ID(id), { method: 'PUT', body: eventData }),

  delete: <T = any>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_BY_ID(id), { method: 'DELETE' }),

  addService: <T = any>(eventId: string, serviceData: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_SERVICES(eventId), { method: 'POST', body: serviceData }),

  updateService: <T = any>(eventId: string, cartItemId: string, serviceData: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_SERVICE_BY_CART_ID(eventId, cartItemId), {
      method: 'PUT',
      body: serviceData,
    }),

  removeService: <T = any>(eventId: string, serviceId: string) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_SERVICE_BY_SERVICE_ID(eventId, serviceId), {
      method: 'DELETE',
    }),

  getPlan: <T = any>(eventId: string) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_PLAN(eventId), { method: 'GET' }),

  createBookings: <T = any>(eventId: string, bookingData?: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_BOOKINGS(eventId), {
      method: 'POST',
      body: bookingData || {},
    }),
};

/**
 * Bookings Endpoints API
 */
export const bookingsApi = {
  create: <T = Booking>(bookingData: Partial<Booking> | Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.BOOKINGS, { method: 'POST', body: bookingData }),

  getMyBookings: <T = Booking[]>() =>
    apiRequest<T>(API_ENDPOINTS.BOOKINGS_MY, { method: 'GET' }),

  getProviderBookings: <T = Booking[]>() =>
    apiRequest<T>(API_ENDPOINTS.BOOKINGS_PROVIDER, { method: 'GET' }),

  updateStatus: <T = Booking>(
    bookingId: string,
    status: BookingStatus | string,
    extra?: Record<string, any>
  ) =>
    apiRequest<T>(API_ENDPOINTS.BOOKING_STATUS(bookingId), {
      method: 'PATCH',
      body: { status, ...extra },
    }),
};

/**
 * Services Endpoints API
 */
export const servicesApi = {
  create: <T = any>(data: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.SERVICES, { method: 'POST', body: data }),

  getMyServices: <T = any[]>() =>
    apiRequest<T>(API_ENDPOINTS.SERVICES_MY, { method: 'GET' }),

  update: <T = any>(id: string, data: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.SERVICE_BY_ID(id), { method: 'PUT', body: data }),

  delete: <T = any>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.SERVICE_BY_ID(id), { method: 'DELETE' }),
};

/**
 * Admin Endpoints Types & API
 */
export interface AdminDashboardStats {
  totalCustomers: number;
  totalProviders: number;
  pendingProviders: number;
  approvedProviders: number;
  rejectedProviders: number;
}

export interface AdminCustomerUser {
  id: string;
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  isActive: boolean;
  createdAt: string;
}

export interface AdminUsersResponse {
  customers: AdminCustomerUser[];
}

export const adminApi = {
  getDashboardStats: <T = AdminDashboardStats>() =>
    apiRequest<T>(API_ENDPOINTS.ADMIN_DASHBOARD_STATS, { method: 'GET' }),

  getUsers: <T = AdminUsersResponse>() =>
    apiRequest<T>(API_ENDPOINTS.ADMIN_USERS, { method: 'GET' }),

  getPendingProviders: <T = any>() =>
    apiRequest<T>(API_ENDPOINTS.ADMIN_PROVIDERS_PENDING, { method: 'GET' }),

  getProviderById: <T = any>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.ADMIN_PROVIDER_BY_ID(id), { method: 'GET' }),

  updateProviderStatus: <T = any>(
    providerId: string,
    status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED' | string
  ) =>
    apiRequest<T>(API_ENDPOINTS.ADMIN_PROVIDER_STATUS(providerId), {
      method: 'PATCH',
      body: { status },
    }),

  getVerifications: <T = any>(params?: {
    status?: string;
    type?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<T>(API_ENDPOINTS.ADMIN_VERIFICATIONS, { method: 'GET', params }),

  getVerificationByProviderId: <T = { verification: ProviderVerification }>(providerId: string) =>
    apiRequest<T>(API_ENDPOINTS.ADMIN_VERIFICATION_BY_PROVIDER(providerId), { method: 'GET' }),

  reviewVerification: <T = { verification: ProviderVerification }>(
    providerId: string,
    payload: {
      status: Extract<VerificationStatus, 'VERIFIED' | 'REJECTED' | 'RESUBMISSION_REQUIRED'>;
      rejectionReason?: string;
      resubmissionInstructions?: string;
      adminRemarks?: string;
      gstReviewDetails?: GSTReviewDetails;
    }
  ) =>
    apiRequest<T>(API_ENDPOINTS.ADMIN_VERIFICATION_REVIEW(providerId), {
      method: 'PATCH',
      body: payload,
    }),

  getVerificationDocumentUrl: <
    T = {
      documentId: string;
      providerId: string;
      fileName: string;
      mimeType: string;
      signedUrl: string;
      expiresIn: number;
    },
  >(
    providerId: string,
    docId: string
  ) =>
    apiRequest<T>(API_ENDPOINTS.ADMIN_VERIFICATION_DOCUMENT_URL(providerId, docId), {
      method: 'GET',
    }),
};

/**
 * AI Recommendations Endpoints API
 */
export const recommendationsApi = {
  getRecommendations: <T = AIRecommendationResponse>(payload: AIRecommendationRequest) =>
    apiRequest<T>(API_ENDPOINTS.RECOMMENDATIONS, { method: 'POST', body: payload }),
};

/**
 * AI Chatbot Types & API
 */
export interface AiChatRecommendation {
  providerId: string;
  serviceId?: string;
  providerName?: string;
  serviceName?: string;
  category?: string;
  location?: string;
  startingPrice?: number;
  rating?: number;
  experience?: number;
}

export interface AiChatAction {
  type: string;
  providerId?: string;
  [key: string]: any;
}

export interface AiChatResponse {
  success: boolean;
  message: string;
  recommendations?: AiChatRecommendation[];
  actions?: AiChatAction[];
}

export interface AiChatRequest {
  message: string;
  eventId?: string;
  conversationId?: string;
}

export const aiApi = {
  chat: <T = AiChatResponse>(payload: AiChatRequest) =>
    apiRequest<T>(API_ENDPOINTS.AI_CHAT, { method: 'POST', body: payload }),
};

/**
 * Invitations Endpoints API
 */
export const invitationsApi = {
  create: <T = any>(data: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.INVITATIONS, { method: 'POST', body: data }),

  createForEvent: <T = any>(eventId: string, data: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_INVITATION(eventId), { method: 'POST', body: data }),

  getByEventId: <T = any>(eventId: string) =>
    apiRequest<T>(API_ENDPOINTS.EVENT_INVITATION(eventId), { method: 'GET' }),

  getById: <T = any>(id: string) =>
    apiRequest<T>(API_ENDPOINTS.INVITATION_BY_ID(id), { method: 'GET' }),

  getMy: <T = any>() =>
    apiRequest<T>(API_ENDPOINTS.INVITATIONS, { method: 'GET' }),

  update: <T = any>(id: string, data: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.INVITATION_BY_ID(id), { method: 'PUT', body: data }),

  getPublicByToken: <T = any>(publicToken: string) =>
    apiRequest<T>(API_ENDPOINTS.PUBLIC_INVITATION(publicToken), { method: 'GET', token: null }),

  submitRsvp: <T = any>(publicToken: string, rsvpData: Record<string, any>) =>
    apiRequest<T>(API_ENDPOINTS.PUBLIC_INVITATION_RSVP(publicToken), {
      method: 'POST',
      body: rsvpData,
      token: null,
    }),
};

export default {
  API_BASE_URL,
  API_ENDPOINTS,
  apiRequest,
  getStoredAccessToken,
  setStoredAccessToken,
  getStoredRefreshToken,
  setStoredRefreshToken,
  auth: authApi,
  providers: providersApi,
  events: eventsApi,
  bookings: bookingsApi,
  services: servicesApi,
  admin: adminApi,
  recommendations: recommendationsApi,
  ai: aiApi,
  invitations: invitationsApi,
};
