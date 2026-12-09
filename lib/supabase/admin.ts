import "server-only";
import { createClient } from "@supabase/supabase-js";

// Servis-rol istemcisi: RLS'i atlar. YALNIZ sunucuda (ör. gelen e-posta webhook'u).
// service_role anahtarı istemciye asla sızmamalı.
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
