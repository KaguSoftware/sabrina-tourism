import { createServerClient } from "@/lib/supabase/server";
import { isAdmin } from "@/lib/admin/is-admin";

export async function requireAdmin(): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!isAdmin(user)) return { error: "Unauthorized" };
  return {};
}
