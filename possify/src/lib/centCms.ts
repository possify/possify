import { createClient } from '@supabase/supabase-js';

export interface CentCmsPaymentMethod {
  channel_code: string;
  name: string;
  category: string;
  provider: string;
  admin_fee: string;
}

export interface CentCmsProvider {
  provider: string;
  is_default: boolean;
  integration_mode: string;
  merchant_id: string;
  client_key: string;
}

export interface CentCmsFeature {
  feature_code: string;
  name: string;
  description: string;
  price: number;
  billing_type: 'one_time' | 'monthly';
  is_active?: boolean;
  status?: string;
}

export function isCmsFeatureActive(feature?: Partial<CentCmsFeature> | null): boolean {
  if (!feature) return false;
  if (feature.is_active === false) return false;
  if (typeof feature.status === 'string') {
    const s = feature.status.trim().toLowerCase();
    if (s === 'inactive' || s === 'nonaktif' || s === 'disabled') {
      return false;
    }
  }
  return true;
}

export interface CentCmsPublicConfig {
  app?: {
    slug: string;
    name: string;
    app_code: string;
    addon_discount_3m?: number;
    addon_discount_6m?: number;
    addon_discount_12m?: number;
  };
  environment: 'sandbox' | 'production';
  payment_methods: CentCmsPaymentMethod[];
  providers: CentCmsProvider[];
  features?: CentCmsFeature[];
}

const DEFAULT_CMS_API_URL = 'https://possify-cms.vercel.app';
const DEFAULT_APP_SLUG = 'possify';
const DEFAULT_APP_KEY = 'ck_live_possify_9921a8b';

export function getCentCmsSettings() {
  const rawSupabaseUrl = (process.env.CENT_CMS_SUPABASE_URL || '').trim();
  let cleanSupabaseUrl = rawSupabaseUrl;
  if (rawSupabaseUrl) {
    try {
      cleanSupabaseUrl = new URL(rawSupabaseUrl).origin;
    } catch {
      cleanSupabaseUrl = rawSupabaseUrl.replace(/\/rest\/v1\/?.*$/, '').replace(/\/$/, '');
    }
  }

  return {
    apiUrl: (process.env.CENT_CMS_API_URL || DEFAULT_CMS_API_URL).replace(/\/$/, ''),
    appSlug: process.env.CENT_CMS_APP_SLUG || DEFAULT_APP_SLUG,
    appKey: process.env.CENT_CMS_APP_KEY || DEFAULT_APP_KEY,
    supabaseUrl: cleanSupabaseUrl,
    supabaseKey: (
      process.env.CENT_CMS_SUPABASE_SERVICE_KEY ||
      process.env.CENT_CMS_SUPABASE_ANON_KEY ||
      ''
    ).trim(),
  };
}

/**
 * Mengambil konfigurasi publik (client_key, payment_methods, providers)
 * dari endpoint CentPay CMS.
 */
export async function getCentCmsPublicConfig(
  env: 'sandbox' | 'production'
): Promise<CentCmsPublicConfig | null> {
  const { apiUrl, appSlug, appKey } = getCentCmsSettings();
  const url = `${apiUrl}/api/v1/apps/${encodeURIComponent(appSlug)}/payment-config?env=${env}`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'x-app-key': appKey,
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      console.error('CentPay CMS API error:', res.status);
      return null;
    }

    const data = await res.json();
    return data as CentCmsPublicConfig;
  } catch (error) {
    console.error('Failed to fetch CentPay CMS public config:', error);
    return null;
  }
}

export async function getCentCmsServerKeyWithDebug(
  providerName: string,
  isProduction: boolean
): Promise<{ serverKey: string | null; debugReason?: string }> {
  const { appSlug, supabaseUrl, supabaseKey } = getCentCmsSettings();

  if (!supabaseUrl || !supabaseKey) {
    return {
      serverKey: null,
      debugReason: 'Env CENT_CMS_SUPABASE_URL atau CENT_CMS_SUPABASE_SERVICE_KEY belum terbaca di server.',
    };
  }

  try {
    const cmsSupabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });

    // 1. Cari app_id dari tabel apps jika tersedia
    let appId: string | null = null;
    try {
      const { data: appRow } = await cmsSupabase
        .from('apps')
        .select('id, slug')
        .eq('slug', appSlug)
        .maybeSingle();

      if (appRow?.id) {
        appId = String(appRow.id);
      }
    } catch {
      // Abaikan jika tabel apps tidak ada atau menggunakan app_slug langsung
    }

    // 2. Ambil baris dari tabel app_gateaway_providers (atau fallback app_gateway_providers / gateway_providers)
    let { data: rows, error } = await cmsSupabase
      .from('app_gateaway_providers')
      .select('*');

    const isMissingTableError = (msg?: string) => {
      const lower = (msg || '').toLowerCase();
      return (
        lower.includes('does not exist') ||
        lower.includes('could not find') ||
        lower.includes('schema cache')
      );
    };

    if (error && isMissingTableError(error.message)) {
      const fallback1 = await cmsSupabase
        .from('app_gateway_providers')
        .select('*');
      rows = fallback1.data;
      error = fallback1.error;

      if (error && isMissingTableError(error.message)) {
        const fallback2 = await cmsSupabase
          .from('gateway_providers')
          .select('*');
        rows = fallback2.data;
        error = fallback2.error;
      }
    }

    if (error) {
      return {
        serverKey: null,
        debugReason: `Supabase error: ${error.message}`,
      };
    }

    if (!Array.isArray(rows) || rows.length === 0) {
      return {
        serverKey: null,
        debugReason: 'Tabel app_gateaway_providers kosong atau diblokir RLS.',
      };
    }

    const targetProvider = providerName.toLowerCase();

    const matchedRow = rows.find((row: Record<string, any>) => {
      const rowProvider = String(
        row.provider_key ||
          row.provider ||
          row.provider_code ||
          row.provider_name ||
          row.provider_slug ||
          row.gateway ||
          row.gateway_code ||
          row.name ||
          ''
      ).toLowerCase();

      if (rowProvider !== targetProvider) return false;

      if (appId && row.app_id) {
        return String(row.app_id) === appId;
      }
      if (row.app_slug) {
        return String(row.app_slug).toLowerCase() === appSlug.toLowerCase();
      }
      if (row.app_code) {
        return String(row.app_code).toLowerCase() === `app-${appSlug.toLowerCase()}`;
      }
      return true;
    });

    if (!matchedRow) {
      const sampleKeys = Object.keys(rows[0] || {}).join(', ');
      return {
        serverKey: null,
        debugReason: `Baris untuk ${appSlug}/${providerName} tidak cocok (jumlah baris: ${rows.length}, kolom: ${sampleKeys}).`,
      };
    }

    const key = isProduction
      ? matchedRow.prod_server_key
      : matchedRow.sandbox_server_key;

    if (typeof key !== 'string' || key.trim() === '') {
      return {
        serverKey: null,
        debugReason: `Kolom ${isProduction ? 'prod_server_key' : 'sandbox_server_key'} kosong.`,
      };
    }

    return { serverKey: key.trim() };
  } catch (error: any) {
    return {
      serverKey: null,
      debugReason: error?.message || 'Gagal query Supabase CentPay CMS.',
    };
  }
}

/**
 * Mengambil Server Key langsung dari database Supabase milik CentPay CMS
 * pada tabel `app_gateaway_providers` (kolom `sandbox_server_key` / `prod_server_key`).
 * Hanya dijalankan di sisi server (API Route) agar Server Key tidak terekspos ke browser.
 */
export async function getCentCmsServerKey(
  providerName: string,
  isProduction: boolean
): Promise<string | null> {
  const { serverKey } = await getCentCmsServerKeyWithDebug(providerName, isProduction);
  return serverKey;
}

/**
 * Mengambil harga & detail resmi sebuah fitur langsung dari tabel `app_features`
 * di Supabase CentPay CMS (bisa menyertakan fitur nonaktif untuk keperluan perpanjangan).
 */
export async function getCentCmsFeatureByCode(
  featureCode: string,
  options?: { includeInactive?: boolean }
): Promise<CentCmsFeature | null> {
  const target = featureCode.trim().toLowerCase();
  const { appSlug, supabaseUrl, supabaseKey } = getCentCmsSettings();
  if (!target || !supabaseUrl || !supabaseKey) return null;

  try {
    const cmsSupabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });
    const { data: appRow } = await cmsSupabase
      .from('apps')
      .select('id')
      .eq('slug', appSlug)
      .maybeSingle();

    if (!appRow?.id) return null;

    let query = cmsSupabase
      .from('app_features')
      .select('feature_code, name, description, price, billing_type, is_active')
      .eq('app_id', appRow.id)
      .ilike('feature_code', target);

    if (!options?.includeInactive) {
      query = query.eq('is_active', true);
    }

    const { data: featRow } = await query.maybeSingle();
    if (!featRow) return null;
    return featRow as CentCmsFeature;
  } catch {
    return null;
  }
}

/**
 * Mengambil harga & detail resmi sebuah fitur dari CentPay CMS di sisi server
 * agar nominal pembayaran tidak bisa dimanipulasi dari sisi browser.
 */
export async function getCentCmsFeatureInfo(
  featureCode: string,
  env: 'sandbox' | 'production'
): Promise<CentCmsFeature | null> {
  const config = await getCentCmsPublicConfig(env);
  const target = featureCode.trim().toLowerCase();
  const matched = config?.features?.find(
    (f) => f.feature_code.toLowerCase() === target
  );
  if (matched) {
    return matched;
  }

  return getCentCmsFeatureByCode(target);
}

export interface CentCmsClientAddonPayload {
  addonCode: string;
  addonName?: string;
  billingType?: 'monthly' | 'permanent';
  durationMonths?: number;
  durationDays?: number;
}

export interface CentCmsClientSyncPayload {
  storeCode: string;
  storeName: string;
  ownerEmail?: string;
  addon?: CentCmsClientAddonPayload;
  addons?: CentCmsClientAddonPayload[];
}

export interface CentCmsClientAddonStatus {
  addon_code: string;
  addon_name: string;
  billing_type: 'monthly' | 'permanent';
  status: 'active' | 'expired' | 'suspended';
  is_enabled: boolean;
  requires_renewal: boolean;
  expires_at: string | null;
  reason?: string;
}

export interface CentCmsClientAddonsResponse {
  client: {
    store_code: string;
    store_name: string;
    is_active: boolean;
    subscription_status?: string;
    subscription_expires_at?: string | null;
    subscription_days_left?: number | null;
    is_subscription_expired?: boolean;
  };
  addons: CentCmsClientAddonStatus[];
}

/**
 * Sinkronkan toko client (dan opsional aktivasi/perpanjangan add-on) ke CentPay CMS.
 */
export async function syncCentCmsClient(
  payload: CentCmsClientSyncPayload
): Promise<boolean> {
  const { apiUrl, appSlug, appKey } = getCentCmsSettings();
  if (!apiUrl || !appKey || !payload.storeCode) return false;

  const url = `${apiUrl}/api/v1/apps/${encodeURIComponent(appSlug)}/clients/sync`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-app-key': appKey,
      },
      body: JSON.stringify({
        store_code: payload.storeCode,
        store_name: payload.storeName,
        owner_email: payload.ownerEmail ?? '',
        addon: payload.addon
          ? {
              addon_code: payload.addon.addonCode,
              addon_name: payload.addon.addonName ?? payload.addon.addonCode,
              billing_type: payload.addon.billingType ?? 'monthly',
              duration_months: payload.addon.durationMonths,
              duration_days: payload.addon.durationDays,
            }
          : undefined,
        addons: Array.isArray(payload.addons)
          ? payload.addons.map((a) => ({
              addon_code: a.addonCode,
              addon_name: a.addonName ?? a.addonCode,
              billing_type: a.billingType ?? 'monthly',
              duration_months: a.durationMonths,
              duration_days: a.durationDays,
            }))
          : undefined,
      }),
      cache: 'no-store',
    });
    return res.ok;
  } catch (error) {
    console.error('Failed to sync client to CentPay CMS:', error);
    return false;
  }
}

/**
 * Ambil status add-on toko client tertentu dari CentPay CMS.
 */
export async function getCentCmsClientAddons(
  storeCode: string
): Promise<CentCmsClientAddonsResponse | null> {
  const { apiUrl, appSlug, appKey } = getCentCmsSettings();
  if (!apiUrl || !appKey || !storeCode) return null;

  const url = `${apiUrl}/api/v1/apps/${encodeURIComponent(appSlug)}/clients/${encodeURIComponent(
    storeCode.trim().toUpperCase()
  )}/addons`;

  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'x-app-key': appKey,
      },
      cache: 'no-store',
    });

    if (!res.ok) {
      return null;
    }

    return (await res.json()) as CentCmsClientAddonsResponse;
  } catch (error) {
    console.error('Failed to fetch client add-ons from CentPay CMS:', error);
    return null;
  }
}

export interface CentCmsClientLoginPayload {
  storeCode: string;
  userName?: string;
  role?: string;
  mode?: string;
}

/**
 * Laporkan aktivitas login toko ke CentPay CMS secara ringan & aman (timeout 3 detik).
 * Tidak melempar error agar proses login CentPOS tidak pernah terhambat.
 */
export async function reportCentCmsClientLogin(
  payload: CentCmsClientLoginPayload
): Promise<boolean> {
  const { apiUrl, appSlug, appKey } = getCentCmsSettings();
  const normalizedStoreCode = payload.storeCode
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '-');

  if (!apiUrl || !appKey || !normalizedStoreCode) return false;

  const url = `${apiUrl}/api/v1/apps/${encodeURIComponent(appSlug)}/clients/${encodeURIComponent(
    normalizedStoreCode
  )}/login`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-app-key': appKey,
      },
      body: JSON.stringify({
        user_name: payload.userName ?? '',
        role: payload.role ?? '',
        mode: payload.mode ?? '',
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface ResolvedCentCmsAddonGateway {
  environment: 'production' | 'sandbox';
  isProduction: boolean;
  publicConfig: CentCmsPublicConfig | null;
  serverKey: string | null;
  serverKeyDebug?: string;
}

/**
 * Menentukan kredensial Midtrans Add-On langsung dari CentPay CMS:
 * 1. Cek `production` terlebih dahulu (`client_key` + `prod_server_key`).
 * 2. Jika keduanya tersedia, gunakan `production`.
 * 3. Jika salah satu/keduanya kosong, fallback ke `sandbox` (kecuali MIDTRANS_ADDON_FORCE_PRODUCTION=true).
 */
export async function resolveCentCmsAddonGateway(): Promise<ResolvedCentCmsAddonGateway> {
  const [prodPublicConfig, prodServerKeyResult] = await Promise.all([
    getCentCmsPublicConfig('production'),
    getCentCmsServerKeyWithDebug('midtrans', true),
  ]);

  const prodMidtransProvider = prodPublicConfig?.providers?.find(
    (p) => p.provider.toLowerCase() === 'midtrans'
  );
  const prodClientKey = prodMidtransProvider?.client_key?.trim() || '';
  const prodServerKey = prodServerKeyResult.serverKey?.trim() || '';

  if (prodClientKey && prodServerKey) {
    return {
      environment: 'production',
      isProduction: true,
      publicConfig: prodPublicConfig,
      serverKey: prodServerKey,
    };
  }

  if (process.env.MIDTRANS_ADDON_FORCE_PRODUCTION === 'true') {
    return {
      environment: 'production',
      isProduction: true,
      publicConfig: prodPublicConfig,
      serverKey: prodServerKey || null,
      serverKeyDebug:
        prodServerKeyResult.debugReason ||
        (!prodClientKey
          ? 'Client Key Midtrans Production di CentPay CMS belum diisi.'
          : 'Server Key Midtrans Production di CentPay CMS belum diisi.'),
    };
  }

  const [sbPublicConfig, sbServerKeyResult] = await Promise.all([
    getCentCmsPublicConfig('sandbox'),
    getCentCmsServerKeyWithDebug('midtrans', false),
  ]);

  const sbServerKey =
    sbServerKeyResult.serverKey?.trim() ||
    (process.env.MIDTRANS_SERVER_KEY || '').trim() ||
    null;

  return {
    environment: 'sandbox',
    isProduction: false,
    publicConfig: sbPublicConfig,
    serverKey: sbServerKey,
    serverKeyDebug: sbServerKey ? undefined : sbServerKeyResult.debugReason,
  };
}
