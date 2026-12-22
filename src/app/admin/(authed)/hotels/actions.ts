"use server";
import { updateTag } from "next/cache";
import { createServiceClient, createServerClient } from "@/lib/supabase/server";
import { tags } from "@/lib/cache/tags";
import { REGIONS } from "@/lib/packages/constants";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function db(): any { return createServiceClient(); }

async function requireAuth(): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };
  return {};
}

function revalidateAll(regions?: ReadonlyArray<string | null | undefined>) {
  updateTag(tags.hotels.all());
  updateTag(tags.hotels.featured());
  updateTag(tags.hotels.admin());
  const seen = new Set<string>();
  for (const r of regions ?? []) {
    if (r && !seen.has(r)) {
      seen.add(r);
      updateTag(tags.hotels.byRegion(r));
    }
  }
}

function revalidateAllRegions() {
  revalidateAll(REGIONS);
}

export async function reorderHotels(orderedIds: string[]): Promise<{ error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const supabase = db();
  // Plain UPDATEs: upsert would INSERT first and trip NOT NULL columns (slug, name, ...).
  const results = await Promise.all(
    orderedIds.map((id, i) =>
      supabase.from("hotels").update({ sort_order: i }).eq("id", id)
    )
  );
  const failed = results.find((r: { error: { message: string } | null }) => r.error);
  if (failed?.error) return { error: failed.error.message };
  revalidateAllRegions();
  return {};
}

export async function setHotelPublished(id: string, isPublished: boolean): Promise<{ error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const supabase = db();
  const { data: prev } = await supabase.from("hotels").select("region").eq("id", id).maybeSingle();
  const { error } = await supabase.from("hotels").update({ is_published: isPublished }).eq("id", id);
  if (error) return { error: error.message };
  revalidateAll([prev?.region]);
  return {};
}

export async function deleteHotel(id: string): Promise<{ error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const supabase = db();
  const { data: prev } = await supabase.from("hotels").select("region").eq("id", id).maybeSingle();
  const { error } = await supabase.from("hotels").delete().eq("id", id);
  if (error) return { error: error.message };
  revalidateAll([prev?.region]);
  return {};
}

export async function duplicateHotel(id: string): Promise<{ error?: string; newId?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const supabase = db();
  const { data: h, error: e } = await supabase
    .from("hotels")
    .select("*, hotel_amenities(*), hotel_room_types(*), hotel_images(*)")
    .eq("id", id)
    .maybeSingle();
  if (e || !h) return { error: e?.message ?? "Not found" };

  const baseSlug = `${h.slug}-copy`;
  const { data: _dupData } = await supabase.from("hotels").select("slug").like("slug", `${baseSlug}%`);
  const _dupExisting = new Set<string>((_dupData ?? []).map((r: { slug: string }) => r.slug));
  let slug = baseSlug;
  if (_dupExisting.has(baseSlug)) {
    let n = 1;
    while (_dupExisting.has(`${baseSlug}-${n}`)) n++;
    slug = `${baseSlug}-${n}`;
  }

  // The relation arrays are not columns, and id/timestamps take their defaults.
  /* eslint-disable @typescript-eslint/no-unused-vars */
  const {
    id: _id, created_at: _ca, updated_at: _ua,
    hotel_amenities, hotel_room_types, hotel_images,
    ...fields
  } = h;
  /* eslint-enable @typescript-eslint/no-unused-vars */
  const { data: newH, error: ie } = await supabase.from("hotels").insert({
    ...fields, slug, name: `${h.name} (Copy)`, is_published: false, sort_order: (h.sort_order ?? 0) + 1,
  }).select("id").single();
  if (ie || !newH) return { error: ie?.message ?? "Insert failed" };

  const newId = newH.id;
  // Omit the keys entirely: an `undefined` value in a bulk insert is written as NULL.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const strip = ({ id: _id, hotel_id: _hid, created_at: _ca, updated_at: _ua, ...rest }: Record<string, unknown>) =>
    ({ ...rest, hotel_id: newId });
  const children: Array<[string, Record<string, unknown>[] | undefined, string]> = [
    ["hotel_amenities", hotel_amenities, "Amenities"],
    ["hotel_room_types", hotel_room_types, "Room types"],
    ["hotel_images", hotel_images, "Images"],
  ];
  for (const [table, rows, label] of children) {
    if (!rows?.length) continue;
    const { error: ce } = await supabase.from(table).insert(rows.map(strip));
    if (ce) {
      await supabase.from("hotels").delete().eq("id", newId);
      return { error: `${label} copy failed: ${ce.message}` };
    }
  }

  revalidateAll([h.region]);
  return { newId };
}
