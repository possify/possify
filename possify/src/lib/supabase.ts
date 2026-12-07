import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL ||
  process.env.SUPABASE_URL ||
  '';

const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

function isServiceRoleSecretKey(key: string): boolean {
  if (!key || key.includes('your-service-role-key')) return false;
  if (key.startsWith('sb_publishable_')) return false;
  if (key.split('.').length === 3) {
    try {
      const payload = JSON.parse(
        Buffer.from(key.split('.')[1], 'base64url').toString('utf8')
      );
      if (payload?.role && payload.role !== 'service_role') {
        return false;
      }
    } catch {
      // ignore non-JWT format
    }
  }
  return true;
}

const supabaseKey =
  serviceRoleKey ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  process.env.SUPABASE_PUBLISHABLE_KEY ||
  process.env.SUPABASE_KEY ||
  '';

export const isUsingServiceRole = isServiceRoleSecretKey(serviceRoleKey);

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
  supabaseKey &&
  !supabaseUrl.includes('your-project-id') &&
  !supabaseKey.includes('your-anon-key-here')
);

export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;
