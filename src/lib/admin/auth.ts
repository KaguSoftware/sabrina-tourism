import { createServerClient } from "@/lib/supabase/server";
import { isAdminSession } from "@/lib/admin/is-admin";

export async function requireAdmin(): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { error: "Unauthorized" };
  if (!(await isAdminSession(supabase))) return { error: "Unauthorized" };
  return {};
}
