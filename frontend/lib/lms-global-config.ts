import { get } from '@vercel/global-config';

export type LmsMaintenanceConfig = {
  enabled: boolean;
  message: string;
  allow_admin: boolean;
};

export type LmsFeatureFlags = {
  stripe_checkout: boolean;
  new_enrollments: boolean;
};

export type LmsGlobalConfig = {
  maintenance: LmsMaintenanceConfig;
  catalog_cache_version: string;
  catalog_poll_seconds: number;
  client_cache_ttl_seconds: number;
  features: LmsFeatureFlags;
};

export type LmsPublicRuntimeConfig = LmsGlobalConfig;

const DEFAULT_LMS_CONFIG: LmsGlobalConfig = {
  maintenance: {
    enabled: false,
    message: 'We are performing scheduled maintenance. Please check back shortly.',
    allow_admin: true,
  },
  catalog_cache_version: '1',
  catalog_poll_seconds: 30,
  client_cache_ttl_seconds: 300,
  features: {
    stripe_checkout: true,
    new_enrollments: true,
  },
};

export function isGlobalConfigConfigured(): boolean {
  return Boolean(process.env.GLOBAL_CONFIG || process.env.EDGE_CONFIG);
}

function mergeLmsConfig(partial: Partial<LmsGlobalConfig> | null | undefined): LmsGlobalConfig {
  if (!partial || typeof partial !== 'object') {
    return DEFAULT_LMS_CONFIG;
  }

  return {
    maintenance: {
      enabled: partial.maintenance?.enabled ?? DEFAULT_LMS_CONFIG.maintenance.enabled,
      message: partial.maintenance?.message?.trim() || DEFAULT_LMS_CONFIG.maintenance.message,
      allow_admin: partial.maintenance?.allow_admin ?? DEFAULT_LMS_CONFIG.maintenance.allow_admin,
    },
    catalog_cache_version:
      partial.catalog_cache_version?.trim() || DEFAULT_LMS_CONFIG.catalog_cache_version,
    catalog_poll_seconds:
      typeof partial.catalog_poll_seconds === 'number' && partial.catalog_poll_seconds > 0
        ? partial.catalog_poll_seconds
        : DEFAULT_LMS_CONFIG.catalog_poll_seconds,
    client_cache_ttl_seconds:
      typeof partial.client_cache_ttl_seconds === 'number' &&
      partial.client_cache_ttl_seconds > 0
        ? partial.client_cache_ttl_seconds
        : DEFAULT_LMS_CONFIG.client_cache_ttl_seconds,
    features: {
      stripe_checkout:
        partial.features?.stripe_checkout ?? DEFAULT_LMS_CONFIG.features.stripe_checkout,
      new_enrollments:
        partial.features?.new_enrollments ?? DEFAULT_LMS_CONFIG.features.new_enrollments,
    },
  };
}

/** Read LMS runtime config from Vercel Global Config (~1ms at the edge). */
export async function getLmsGlobalConfig(): Promise<LmsGlobalConfig> {
  if (!isGlobalConfigConfigured()) {
    return DEFAULT_LMS_CONFIG;
  }

  try {
    const lms = await get<Partial<LmsGlobalConfig>>('lms');
    return mergeLmsConfig(lms);
  } catch {
    return DEFAULT_LMS_CONFIG;
  }
}

export function toPublicRuntimeConfig(config: LmsGlobalConfig): LmsPublicRuntimeConfig {
  return config;
}
