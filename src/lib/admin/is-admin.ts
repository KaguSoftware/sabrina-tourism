// Anything with Supabase's `rpc` method. Typed loosely on purpose: the
// hand-written Database type in lib/supabase/types.ts declares no Functions.
type RpcCapable = {
  rpc: (fn: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/**
 * True only when the signed-in user's email is in public.admin_users.
 * Calls the `is_admin()` SQL function (supabase/migrations/20261218_admin_allowlist.sql),
 * which is also what the RLS write policies use, so the app and the database
 * share one allowlist. Fails closed: any error means "not an admin".
 */
export async function isAdminSession(supabase: unknown): Promise<boolean> {
  try {
    const { data, error } = await (supabase as RpcCapable).rpc("is_admin");
    if (error) {
      console.error("[admin] is_admin() check failed:", error.message);
      return false;
    }
    return data === true;
  } catch (err) {
    console.error("[admin] is_admin() check threw:", err);
    return false;
  }
}
