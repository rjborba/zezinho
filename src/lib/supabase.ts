import { createClient } from "@supabase/supabase-js";

function getSupabaseSettings() {
  const localUrl = process.env.ZEZINHO_LOCAL_SUPABASE_URL;
  if (localUrl) {
    return { url: localUrl, key: process.env.ZEZINHO_LOCAL_SUPABASE_KEY };
  }

  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}

export function isSupabaseConfigured() {
  const { url, key } = getSupabaseSettings();
  return Boolean(url && key);
}

export function getSupabase() {
  const { url, key } = getSupabaseSettings();

  if (!url || !key) {
    throw new Error("Supabase não configurado.");
  }

  return createClient(url, key, {
    // getInventory owns caching and the "inventory" invalidation tag. A
    // separate Next fetch cache can otherwise return old stock after a save.
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
