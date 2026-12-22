"use server";
import { updateTag } from "next/cache";
import { createServiceClient, createServerClient } from "@/lib/supabase/server";
import { tags } from "@/lib/cache/tags";

function revalidateAll(slug?: string) {
  updateTag(tags.daily.admin());
  updateTag(tags.daily.all());
  if (slug) updateTag(tags.daily.bySlug(slug));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return createServiceClient(); }

async function requireAuth(): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };
  return {};
}

export async function reorderDailyPackages(orderedIds: string[]): Promise<{ error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const supabase = db();
  // Plain UPDATEs: upsert would INSERT first and trip NOT NULL columns (slug, name, ...).
  const results = await Promise.all(
    orderedIds.map((id, i) =>
      supabase.from("daily_packages").update({ sort_order: i }).eq("id", id)
    )
  );
  const failed = results.find((r: { error: { message: string } | null }) => r.error);
  if (failed?.error) return { error: failed.error.message };
  revalidateAll();
  return {};
}

export async function setDailyPublished(id: string, isPublished: boolean): Promise<{ error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const supabase = db();
  const { error } = await supabase.from("daily_packages").update({ is_published: isPublished }).eq("id", id);
  if (error) return { error: error.message };
  revalidateAll();
  return {};
}

export async function deleteDailyPackage(id: string): Promise<{ error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const supabase = db();
  const { error } = await supabase.from("daily_packages").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidateAll();
  return {};
}

export async function duplicateDailyPackage(id: string): Promise<{ error?: string; newId?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const supabase = db();
  const { data: pkg, error: pkgErr } = await supabase
    .from("daily_packages")
    .select("*, daily_package_stops(*), daily_package_included(*), daily_package_gallery(*)")
    .eq("id", id)
    .maybeSingle();
  if (pkgErr || !pkg) return { error: pkgErr?.message ?? "Not found" };

  const { data: notIncluded, error: niErr } = await supabase
    .from("daily_package_not_included")
    .select("*")
    .eq("package_id", id);
  if (niErr) return { error: `Exclusions could not be read: ${niErr.message}` };

  const baseSlug = `${pkg.slug}-copy`;
  const { data: _dupData } = await supabase.from("daily_packages").select("slug").like("slug", `${baseSlug}%`);
  const _dupExisting = new Set<string>((_dupData ?? []).map((r: { slug: string }) => r.slug));
  let newSlug = baseSlug;
  if (_dupExisting.has(baseSlug)) {
    let n = 1;
    while (_dupExisting.has(`${baseSlug}-${n}`)) n++;
    newSlug = `${baseSlug}-${n}`;
  }

  // The relation arrays are not columns, and id/timestamps take their defaults.
  /* eslint-disable @typescript-eslint/no-unused-vars */
  const {
    id: _id, created_at: _ca, updated_at: _ua,
    daily_package_stops, daily_package_included, daily_package_gallery,
    ...fields
  } = pkg;
  /* eslint-enable @typescript-eslint/no-unused-vars */
  const { data: newPkg, error: insertErr } = await supabase.from("daily_packages").insert({
    ...fields, slug: newSlug, name: `${pkg.name} (Copy)`,
    is_published: false, sort_order: (pkg.sort_order ?? 0) + 1,
  }).select("id").single();
  if (insertErr || !newPkg) return { error: insertErr?.message ?? "Insert failed" };

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const strip = ({ id: _id, package_id: _pid, created_at: _ca, updated_at: _ua, ...rest }: Record<string, unknown>) =>
    ({ ...rest, package_id: newPkg.id });
  const children: Array<[string, Record<string, unknown>[] | null | undefined, string]> = [
    ["daily_package_stops", daily_package_stops, "Stops"],
    ["daily_package_included", daily_package_included, "Inclusions"],
    ["daily_package_not_included", notIncluded, "Exclusions"],
    ["daily_package_gallery", daily_package_gallery, "Gallery"],
  ];
  for (const [table, rows, label] of children) {
    if (!rows?.length) continue;
    const { error: ce } = await supabase.from(table).insert(rows.map(strip));
    if (ce) {
      await supabase.from("daily_packages").delete().eq("id", newPkg.id);
      return { error: `${label} copy failed: ${ce.message}` };
    }
  }

  revalidateAll();
  return { newId: newPkg.id };
}
