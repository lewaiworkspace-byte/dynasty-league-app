import { createSupabaseServerClient } from './supabaseServerClient';

// ONE READ of a Player Agency screen (UI test batch 46, December 5, 2026).
// Every screen reads one public.edfl_agency_* function through the SESSION client, so the
// function sees the owner's auth.uid() and returns only what his team may see. A failed read is
// returned as { ok: false } and the page shows that it could not answer (ui-patterns.md: a read
// that IS the panel fails closed). No role check here: the caller gates (database-boundary.md).
export async function agencyRead(fn, args) {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc(fn, args || {});
  if (error) return { ok: false, data: null, message: error.message };
  return { ok: true, data };
}
