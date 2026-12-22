import { unstable_cache } from 'next/cache';
import { createAnonClient, createServiceClient } from '@/lib/supabase/server';
import { tags } from '@/lib/cache/tags';
import { getPublicUrl } from '@/lib/supabase/storage';

const REVALIDATE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface DailyInclusionItemPublic {
  text: string;
  icon: string | null;
}

export interface DailyPricingPublic {
  onePerson: number | null;
  twoPeople: number | null;
  baby: number | null;
  singleRoomSupplement?: number | null;
  pricePerChild?: number | null;
}

export interface DailyPackagePublic {
  id: string;
  slug: string;
  name: string;
  date: string;
  startTime: string;
  endTime: string;
  heroImage: string;
  cardImage: string;
  vehicle: string;
  driver: string;
  price: number;
  currency: string;
  shortDescription: string;
  region: string;
  season: string | null;
  stops: Array<{ time: string; place: string; description: string }>;
  included: DailyInclusionItemPublic[];
  notIncluded: DailyInclusionItemPublic[];
  groupImages: string[];
  // Tag text for each group image, index-aligned with `groupImages`.
  groupImageLabels: string[];
  pricing: DailyPricingPublic | null;
  /** Private one-day tour: guest picks the date, listed under Private Tours. */
  isPrivate: boolean;
}

/** Which daily tours to list: shared ones, private one-day tours, or both. */
export type DailyPackageKind = 'shared' | 'private' | 'all';

export interface DailyPackageRaw {
  id: string;
  slug: string;
  name: string;
  tour_date: string | null;
  is_private: boolean | null;
  start_time: string;
  end_time: string;
  hero_image: string;
  card_image: string;
  vehicle: string;
  driver: string;
  price: number;
  currency: string;
  short_description: string;
  region: string;
  season: string | null;
  is_published: boolean;
  sort_order: number;
  updated_at: string;
  price_1_person: number | null;
  price_2_people: number | null;
  price_baby: number | null;
  price_single_room_supplement: number | null;
  price_per_child: number | null;
  daily_package_stops: Array<{ id: string; stop_time: string; place: string; description: string; sort_order: number }>;
  daily_package_included: Array<{ id: string; text: string; icon: string | null; sort_order: number }>;
  daily_package_not_included: Array<{ id: string; package_id?: string; text: string; icon: string | null; text_translations?: unknown; sort_order: number }>;
  daily_package_gallery: Array<{ id: string; url: string; label?: string | null; sort_order: number }>;
}

function sortBy<T extends { sort_order: number }>(arr: T[]): T[] { return [...arr].sort((a, b) => a.sort_order - b.sort_order); }

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function tr(translations: any, locale: string, fallback: string): string {
  if (!locale || locale === 'en') return fallback;
  return translations?.[locale] || fallback;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function assemble(row: any, locale = 'en'): DailyPackagePublic {
  return {
    id: row.id,
    slug: row.slug,
    name: tr(row.name_translations, locale, row.name),
    date: row.tour_date ?? '',
    startTime: row.start_time,
    endTime: row.end_time,
    heroImage: getPublicUrl(row.hero_image),
    // Card image is optional in the editor and falls back to the hero, the same
    // way PackageCard treats it. Without this an empty card_image resolves to
    // the placeholder even when a hero was uploaded.
    cardImage: getPublicUrl(row.card_image || row.hero_image),
    vehicle: row.vehicle,
    driver: row.driver,
    price: row.price,
    currency: row.currency,
    shortDescription: tr(row.short_description_translations, locale, row.short_description),
    region: row.region,
    season: row.season ?? null,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    stops: sortBy(row.daily_package_stops ?? []).map((s: any) => ({
      time: s.stop_time,
      place: tr(s.place_translations, locale, s.place),
      description: tr(s.description_translations, locale, s.description),
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    included: sortBy(row.daily_package_included ?? []).map((i: any) => ({
      text: tr(i.text_translations, locale, i.text),
      icon: i.icon ?? null,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    notIncluded: sortBy(row.daily_package_not_included ?? []).map((i: any) => ({
      text: tr(i.text_translations, locale, i.text),
      icon: i.icon ?? null,
    })),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    groupImages: sortBy(row.daily_package_gallery ?? []).map((g: any) => getPublicUrl(g.url)),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    groupImageLabels: sortBy(row.daily_package_gallery ?? []).map((g: any) => g.label ?? ""),
    pricing: (row.price_1_person ?? row.price_2_people ?? row.price_baby ?? row.price_single_room_supplement ?? row.price_per_child) != null ? {
      onePerson: row.price_1_person ?? null,
      twoPeople: row.price_2_people ?? null,
      baby: row.price_baby ?? null,
      singleRoomSupplement: row.price_single_room_supplement ?? null,
      pricePerChild: row.price_per_child ?? null,
    } : null,
    isPrivate: row.is_private === true,
  };
}

const SELECT = '*, name_translations, short_description_translations, daily_package_stops(*, place_translations, description_translations), daily_package_included(*, text_translations), daily_package_gallery(*)';

async function fetchNotIncludedByPackageIds(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  packageIds: string[],
): Promise<Map<string, DailyPackageRaw['daily_package_not_included']>> {
  const ids = Array.from(new Set(packageIds.filter(Boolean)));
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from('daily_package_not_included')
    .select('id, package_id, text, icon, text_translations, sort_order')
    .in('package_id', ids)
    .order('sort_order');
  if (error) throw error;
  const grouped = new Map<string, DailyPackageRaw['daily_package_not_included']>();
  for (const item of (data ?? []) as DailyPackageRaw['daily_package_not_included']) {
    if (!item.package_id) continue;
    grouped.set(item.package_id, [...(grouped.get(item.package_id) ?? []), item]);
  }
  return grouped;
}

async function _getAllDailyPackages({
  publishedOnly = true,
  locale = 'en',
  kind = 'shared' as DailyPackageKind,
} = {}): Promise<DailyPackagePublic[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAnonClient() as any;
  let q = supabase.from('daily_packages').select(SELECT).order('sort_order');
  if (publishedOnly) q = q.eq('is_published', true);
  const { data, error } = await q;

  if (error) throw error;
  // Filtered here rather than in the query so listings keep working before the
  // is_private migration has been applied (every tour then counts as shared).
  const rows = (data ?? []).filter((row: DailyPackageRaw) =>
    kind === 'all' || (kind === 'private') === (row.is_private === true),
  );
  const notIncludedById = await fetchNotIncludedByPackageIds(supabase, rows.map((row: { id: string }) => row.id));
  return rows.map((row: DailyPackageRaw) => assemble({ ...row, daily_package_not_included: notIncludedById.get(row.id) ?? [] }, locale));
}

async function _getDailyPackageBySlug(
  slug: string,
  locale = 'en',
  includeUnpublished = false,
): Promise<DailyPackagePublic | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAnonClient() as any;
  let q = supabase.from('daily_packages').select(SELECT).eq('slug', slug);
  // Unpublished tours must not be reachable by guessing the URL. Admin callers
  // (the voucher generator) opt back in explicitly.
  if (!includeUnpublished) q = q.eq('is_published', true);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const notIncludedById = await fetchNotIncludedByPackageIds(supabase, [data.id]);
  return assemble({ ...data, daily_package_not_included: notIncludedById.get(data.id) ?? [] }, locale);
}

/** Defaults to shared tours only; pass `kind` for private one-day tours or both. */
export async function getAllDailyPackages(opts?: { publishedOnly?: boolean; locale?: string; kind?: DailyPackageKind }): Promise<DailyPackagePublic[]> {
  const publishedOnly = opts?.publishedOnly ?? true;
  const locale = opts?.locale ?? 'en';
  const kind = opts?.kind ?? 'shared';
  try {
    return await unstable_cache(
      () => _getAllDailyPackages({ publishedOnly, locale, kind }),
      ['daily:all:v3', String(publishedOnly), locale, kind],
      { tags: [tags.daily.all()], revalidate: REVALIDATE_SECONDS },
    )();
  } catch (error) {
    console.error('[db/daily] getAllDailyPackages:', error);
    return [];
  }
}

export async function getDailyPackageBySlug(
  slug: string,
  locale = 'en',
  opts: { includeUnpublished?: boolean } = {},
): Promise<DailyPackagePublic | null> {
  const includeUnpublished = opts.includeUnpublished ?? false;
  try {
    return await unstable_cache(
      () => _getDailyPackageBySlug(slug, locale, includeUnpublished),
      ['daily:bySlug', slug, locale, String(includeUnpublished)],
      { tags: [tags.daily.bySlug(slug), tags.daily.all()], revalidate: REVALIDATE_SECONDS },
    )();
  } catch (error) {
    console.error('[db/daily] getDailyPackageBySlug:', error);
    return null;
  }
}

export async function getDailyPackageRawById(id: string): Promise<DailyPackageRaw | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createServiceClient() as any;
  const { data, error } = await supabase.from('daily_packages').select(SELECT).eq('id', id).maybeSingle();
  if (error || !data) return null;
  const notIncludedById = await fetchNotIncludedByPackageIds(supabase, [id]);
  return { ...data, daily_package_not_included: notIncludedById.get(id) ?? [] } as DailyPackageRaw;
}

type AdminDailyRow = { id: string; slug: string; name: string; region: string; isPublished: boolean; isPrivate: boolean; sortOrder: number };

async function _getAdminDailyPackages(): Promise<AdminDailyRow[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createServiceClient() as any;
  const { data, error } = await supabase.from('daily_packages').select('*').order('sort_order');
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((r: any) => ({ id: r.id, slug: r.slug, name: r.name, region: r.region, isPublished: r.is_published, isPrivate: r.is_private === true, sortOrder: r.sort_order }));
}

export async function getAdminDailyPackages(): Promise<AdminDailyRow[]> {
  try {
    return await unstable_cache(
      () => _getAdminDailyPackages(),
      ['daily:admin:v2'],
      { tags: [tags.daily.admin()], revalidate: 300 },
    )();
  } catch (error) {
    console.error('[db/daily] getAdminDailyPackages:', error);
    return [];
  }
}
