import { createClient, SupabaseClient } from '@supabase/supabase-js';

let runtimeUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
let runtimeKey = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();

function isValidConfig(url: string, key: string) {
  const hasUrl =
    url.length > 0 &&
    !url.includes('your-project-id') &&
    (url.startsWith('https://') || url.startsWith('http://'));

  const hasKey =
    key.length > 0 &&
    !key.includes('your-anon-public-key') &&
    !key.includes('your-publishable-key');

  return {
    url,
    isConfigured: hasUrl && hasKey,
    hasUrl,
    hasKey,
  };
}

export function getSupabaseConfigStatus() {
  return isValidConfig(runtimeUrl, runtimeKey);
}

let cachedClient: SupabaseClient | null = null;

export async function ensureSupabaseConfigLoaded(): Promise<boolean> {
  if (getSupabaseConfigStatus().isConfigured) {
    return true;
  }

  try {
    const res = await fetch('/api/public-config', { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();
    const nextUrl = typeof data.supabaseUrl === 'string' ? data.supabaseUrl.trim() : '';
    const nextKey = typeof data.supabaseKey === 'string' ? data.supabaseKey.trim() : '';
    if (isValidConfig(nextUrl, nextKey).isConfigured) {
      runtimeUrl = nextUrl;
      runtimeKey = nextKey;
      cachedClient = null;
      return true;
    }
  } catch {
    // Ignora errori di rete
  }

  return getSupabaseConfigStatus().isConfigured;
}

export function getSupabase(): SupabaseClient | null {
  const { isConfigured } = getSupabaseConfigStatus();
  if (!isConfigured) {
    return null;
  }

  if (cachedClient) {
    return cachedClient;
  }

  cachedClient = createClient(runtimeUrl, runtimeKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}
