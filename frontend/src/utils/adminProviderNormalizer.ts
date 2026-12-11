/**
 * Defensive normalization utilities for Admin Provider views.
 * Prevents React Error #31 ("Objects are not valid as a React child") when
 * backend payloads return nested objects (e.g. category: { id, name, slug },
 * user: { full_name, email }, portfolios: [{ image_url }]).
 */

export interface NormalizedProviderPackage {
  id?: string;
  name: string;
  price: number;
  description: string;
  pricingModel?: string;
  durationHours?: number | null;
  features: string[];
}

function asNonEmptyString(val: unknown): string | null {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return null;
}

export function extractCategory(item: any, fallback = 'Not provided'): string {
  if (!item || typeof item !== 'object') return fallback;
  const candidates = [
    item.category,
    item.primary_category,
    item.primaryCategory,
    item.serviceCategory,
    item.categoryName,
    item.categorySlug,
  ];
  for (const raw of candidates) {
    const str = asNonEmptyString(raw);
    if (str) return str;
    if (raw && typeof raw === 'object') {
      const nested =
        asNonEmptyString(raw.name) ||
        asNonEmptyString(raw.title) ||
        asNonEmptyString(raw.label) ||
        asNonEmptyString(raw.categoryName) ||
        asNonEmptyString(raw.slug);
      if (nested) return nested;
    }
  }
  return fallback;
}

export function extractBusinessName(item: any, fallback = 'Unnamed Business'): string {
  if (!item || typeof item !== 'object') return fallback;
  const candidates = [
    item.businessName,
    item.business_name,
    item.name,
    item.fullName,
    item.full_name,
  ];
  for (const raw of candidates) {
    const str = asNonEmptyString(raw);
    if (str) return str;
    if (raw && typeof raw === 'object') {
      const nested =
        asNonEmptyString(raw.businessName) ||
        asNonEmptyString(raw.business_name) ||
        asNonEmptyString(raw.name);
      if (nested) return nested;
    }
  }
  return fallback;
}

export function extractFullName(item: any, fallback = 'Not provided'): string {
  if (!item || typeof item !== 'object') return fallback;
  const candidates = [
    item.fullName,
    item.full_name,
    item.manager,
    item.contactDemo?.manager,
    item.user?.full_name,
    item.user?.fullName,
    item.user,
  ];
  for (const raw of candidates) {
    const str = asNonEmptyString(raw);
    if (str) return str;
    if (raw && typeof raw === 'object') {
      const nested =
        asNonEmptyString(raw.fullName) ||
        asNonEmptyString(raw.full_name) ||
        asNonEmptyString(raw.name) ||
        asNonEmptyString(raw.manager);
      if (nested) return nested;
    }
  }
  return fallback;
}

export function extractEmail(item: any, fallback = 'Not provided'): string {
  if (!item || typeof item !== 'object') return fallback;
  return (
    asNonEmptyString(item.email) ||
    asNonEmptyString(item.contactDemo?.email) ||
    asNonEmptyString(item.user?.email) ||
    fallback
  );
}

export function extractPhone(item: any, fallback = 'Not provided'): string {
  if (!item || typeof item !== 'object') return fallback;
  const candidates = [item.phone, item.contactDemo?.phone, item.user?.phone];
  for (const raw of candidates) {
    if (typeof raw === 'number' && Number.isFinite(raw)) return String(raw);
    const str = asNonEmptyString(raw);
    if (str) return str;
  }
  return fallback;
}

export function extractLocation(item: any, fallback = 'Not provided'): string {
  if (!item || typeof item !== 'object') return fallback;
  const candidates = [
    item.location,
    item.city,
    item.address,
    item.contactDemo?.address,
  ];
  for (const raw of candidates) {
    const str = asNonEmptyString(raw);
    if (str) return str;
    if (raw && typeof raw === 'object') {
      const nested =
        asNonEmptyString(raw.city) ||
        asNonEmptyString(raw.address) ||
        asNonEmptyString(raw.location) ||
        asNonEmptyString(raw.name) ||
        asNonEmptyString(raw.formatted);
      if (nested) return nested;
    }
  }
  return fallback;
}

export function extractYearsExperience(item: any, fallback = 'Not provided'): string {
  if (!item || typeof item !== 'object') return fallback;
  const raw =
    item.yearsExperience ??
    item.experienceYears ??
    item.years_experience ??
    item.experience_years ??
    item.experience;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return String(raw);
  }
  const str = asNonEmptyString(raw);
  return str ?? fallback;
}

export function extractStartingPrice(item: any, fallback = 'Not provided'): string {
  if (!item || typeof item !== 'object') return fallback;
  const raw =
    item.startingPrice ??
    item.starting_price ??
    item.price ??
    item.basePrice;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return String(raw);
  }
  const str = asNonEmptyString(raw);
  if (str && !Number.isNaN(Number(str))) {
    return str;
  }
  return fallback;
}

export function extractDescription(item: any, fallback = 'Not provided'): string {
  if (!item || typeof item !== 'object') return fallback;
  return (
    asNonEmptyString(item.description) ||
    asNonEmptyString(item.bio) ||
    asNonEmptyString(item.about) ||
    fallback
  );
}

export function extractApprovalStatus(item: any, fallback = 'PENDING'): string {
  if (!item || typeof item !== 'object') return fallback;
  const raw = item.approvalStatus || item.approval_status || item.status;
  const str = asNonEmptyString(raw);
  if (str) return str.toUpperCase();
  if (raw && typeof raw === 'object') {
    const nested =
      asNonEmptyString(raw.status) ||
      asNonEmptyString(raw.approvalStatus) ||
      asNonEmptyString(raw.name);
    if (nested) return nested.toUpperCase();
  }
  return fallback;
}

export function extractProfileImage(item: any): string | undefined {
  if (!item || typeof item !== 'object') return undefined;
  return (
    asNonEmptyString(item.profileImage) ||
    asNonEmptyString(item.profile_image) ||
    asNonEmptyString(item.image) ||
    asNonEmptyString(item.avatar) ||
    asNonEmptyString(item.avatarUrl) ||
    asNonEmptyString(item.avatar_url) ||
    asNonEmptyString(item.user?.avatarUrl) ||
    asNonEmptyString(item.user?.avatar_url) ||
    undefined
  );
}

export function extractPortfolioImages(item: any): string[] {
  if (!item || typeof item !== 'object') return [];

  const urls = new Set<string>();
  const collect = (list: unknown) => {
    if (!Array.isArray(list)) return;
    for (const entry of list) {
      if (typeof entry === 'string') {
        const clean = entry.trim();
        if (clean) urls.add(clean);
      } else if (entry && typeof entry === 'object') {
        const obj = entry as Record<string, unknown>;
        const url =
          asNonEmptyString(obj.image_url) ||
          asNonEmptyString(obj.imageUrl) ||
          asNonEmptyString(obj.url);
        if (url) urls.add(url);
      }
    }
  };

  collect(item.portfolios);
  collect(item.portfolioImages);
  collect(item.portfolio_images);
  collect(item.images);
  collect(item.categoryData?.portfolioImages);

  return Array.from(urls);
}

export function extractPackages(item: any): NormalizedProviderPackage[] {
  if (!item || typeof item !== 'object') return [];

  const rawList = Array.isArray(item.packages) && item.packages.length > 0
    ? item.packages
    : Array.isArray(item.services) && item.services.length > 0
    ? item.services
    : Array.isArray(item.categoryData?.packageInfo)
    ? item.categoryData.packageInfo
    : [];

  return rawList
    .filter((entry: any) => entry !== null && entry !== undefined)
    .map((entry: any, idx: number): NormalizedProviderPackage => {
      if (typeof entry === 'string') {
        return {
          name: entry.trim() || `Package #${idx + 1}`,
          price: 0,
          description: '',
          features: [],
        };
      }
      if (typeof entry !== 'object') {
        return {
          name: `Package #${idx + 1}`,
          price: 0,
          description: '',
          features: [],
        };
      }

      const rawPrice = Number(entry.price);
      const features = Array.isArray(entry.features)
        ? entry.features
            .map((f: unknown) =>
              typeof f === 'string'
                ? f.trim()
                : f && typeof f === 'object'
                ? asNonEmptyString((f as any).name || (f as any).label || (f as any).title) || ''
                : ''
            )
            .filter(Boolean)
        : [];

      return {
        id: typeof entry.id === 'string' ? entry.id : undefined,
        name:
          asNonEmptyString(entry.name) ||
          asNonEmptyString(entry.title) ||
          asNonEmptyString(entry.serviceName) ||
          `Package #${idx + 1}`,
        price: Number.isFinite(rawPrice) && rawPrice >= 0 ? rawPrice : 0,
        description: asNonEmptyString(entry.description) || '',
        pricingModel: asNonEmptyString(entry.pricingModel || entry.pricing_model) || undefined,
        durationHours:
          entry.durationHours !== undefined || entry.duration_hours !== undefined
            ? Number(entry.durationHours ?? entry.duration_hours) || null
            : null,
        features,
      };
    });
}
