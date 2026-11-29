import { createClient, SupabaseClient } from '@supabase/supabase-js';

const ENV_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const ENV_KEY = (
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  ''
).trim();

export function getSupabaseConfigStatus() {
  const hasUrl =
    ENV_URL.length > 0 &&
    !ENV_URL.includes('your-project-id') &&
    (ENV_URL.startsWith('https://') || ENV_URL.startsWith('http://'));

  const hasKey =
    ENV_KEY.length > 0 &&
    !ENV_KEY.includes('your-anon-public-key') &&
    !ENV_KEY.includes('your-publishable-key');

  return {
    url: ENV_URL,
    isConfigured: hasUrl && hasKey,
    hasUrl,
    hasKey,
  };
}

let cachedClient: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient | null {
  const { isConfigured } = getSupabaseConfigStatus();
  if (!isConfigured) {
    return null;
  }

  if (cachedClient) {
    return cachedClient;
  }

  cachedClient = createClient(ENV_URL, ENV_KEY, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}
