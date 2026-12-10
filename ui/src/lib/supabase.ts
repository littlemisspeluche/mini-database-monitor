import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// No generated database types: the row shapes are written by hand in ../types/monitoring.ts.
type MonitoringClient = SupabaseClient<any, 'monitoring', 'monitoring'>;

let client: MonitoringClient | undefined;

/**
 * One shared client, reading the `monitoring` schema with the public (anon/publishable) key.
 * Created on first use, so a missing configuration shows up as a normal error state in the UI.
 */
export function getSupabase(): MonitoringClient {
  if (!client) {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
    if (!url || !key) {
      throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Copy ui/.env.example to ui/.env.local.');
    }
    client = createClient(url, key, { db: { schema: 'monitoring' } });
  }
  return client;
}
