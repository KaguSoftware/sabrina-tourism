import { unstable_cache } from 'next/cache';
import { createAnonClient, createServiceClient } from '@/lib/supabase/server';
import { getPublicUrl } from '@/lib/supabase/storage';
import { tags } from '@/lib/cache/tags';

const REVALIDATE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface PremadeTierPublic {
  name: string;
  vehicleClass: string;
  accommodation: string;
  hotelId: string | null;
  hotel: {
    id: string;
    slug: string;
    name: string;
    region: string;
    stars: number;
    description: string;
    bedroomImage: string;
    images: string[];
  } | null;
  groupSize: string;
  guideLanguages: string[];
  mealsIncluded: string;
  highlights: string[];
  pricing: PremadePricingPublic | null;
}

export interface PremadeItineraryDayPublic {
  day: number;
  title: string;
  description: string;
}

export interface PremadeInclusionItemPublic {
  text: string;
  icon: string | null;
}

export interface PremadePricingPublic {
  onePerson: number | null;
  twoPeople: number | null;
  baby: number | null;
  singleRoomSupplement?: number | null;
  pricePerChild?: number | null;
}

export interface PremadePackagePublic {
  id: string;
  slug: string;
  name: string;
  startDate: string;
  endDate: string;
  destinations: string[];
  heroImage: string;
  cardImage: string;
  shortDescription: string;
  accommodation: { name: string; description: string; images: [string, string] };
  vehicle: { model: string; features: string[] };
  gallery: string[];
  // Tag text for each gallery image, index-aligned with `gallery`.
  galleryLabels: string[];
  dates: Array<{ startDate: string; endDate: string }>;
  // Guest picks their own start date and follows the itinerary from there;
  // `dates` is empty for these tours.
  flexibleDeparture: boolean;
  // Length of the trip in days, from the itinerary (or the duration label as a
  // fallback). Used to work out the return date for a guest-chosen departure.
  tripDays: number | null;
  // Rich fields
  region: string | null;
  season: string | null;
  duration: string | null;
  minPeople: number | null;
  maxPeople: number | null;
  availableFrom: string | null;
  availableTo: string | null;
  overview: string[] | null;
  tiers: PremadeTierPublic[];
  itinerary: PremadeItineraryDayPublic[];
  included: PremadeInclusionItemPublic[];
  notIncluded: PremadeInclusionItemPublic[];
  price: number | null;
  currency: string;
  pricing: PremadePricingPublic | null;
}

export interface PremadePackageRaw {
  id: string;
  slug: string;
  name: string;
  start_date: string;
  end_date: string;
  flexible_departure: boolean | null;
  destinations: string[];
  hero_image: string;
  card_image: string;
  short_description: string;
  accommodation_name: string;
  accommodation_description: string;
  accommodation_image_a: string;
  accommodation_image_b: string;
  vehicle_model: string;
  vehicle_features: string[];
  is_published: boolean;
  sort_order: number;
  updated_at: string;
  region: string | null;
  season: string | null;
  duration: string | null;
  min_people: number | null;
  max_people: number | null;
  available_from: string | null;
  available_to: string | null;
  overview: string | null;
  price: number | null;
  currency: string | null;
  price_1_person: number | null;
  price_2_people: number | null;
  price_baby: number | null;
  price_single_room_supplement: number | null;
  price_per_child: number | null;
  premade_package_gallery: Array<{ id: string; url: string; label?: string | null; sort_order: number }>;
  premade_package_dates: Array<{ id: string; start_date: string; end_date: string; sort_order: number }>;
  premade_package_itinerary_days: Array<{ id: string; day_number: number; title: string; description: string; sort_order: number }>;
  premade_package_tiers: Array<{ id: string; tier_name: string; vehicle_class: string; accommodation: string; hotel_id: string | null; custom_hotel_name: string | null; custom_hotel_region: string | null; custom_hotel_stars: number | null; custom_hotel_image: string | null; group_size: string; guide_languages: string[]; meals_included: string; highlights: string[]; sort_order: number; tier_name_translations: unknown; vehicle_class_translations: unknown; group_size_translations: unknown; meals_included_translations: unknown; guide_languages_translations: unknown; highlights_translations: unknown; price_2_people: number | null; price_single_room_supplement: number | null; price_per_child: number | null }>;
  premade_package_inclusions: Array<{ id: string; kind: string; text: string; icon: string | null; sort_order: number }>;
}

interface HotelLookupRow {
  id: string;
  slug: string;
  name: string;
  region: string;
  stars: number;
  description: string;
  bedroom_image: string;
  hotel_images?: Array<{ url: string; sort_order: number }>;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function byOrder(arr: any[]): any[] {
  return [...arr].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
}

// Pick translated value or fall back to the English original
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function t(translations: any, locale: string, fallback: string): string {
  if (!locale || locale === 'en') return fallback;
  return translations?.[locale] || fallback;
}

function toTierHotel(row: HotelLookupRow | undefined): PremadeTierPublic['hotel'] {
  if (!row) return null;
  const images = [...(row.hotel_images ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((i) => i.url?.trim())
    .filter((url): url is string => !!url)
    .map((url) => getPublicUrl(url));
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    region: row.region,
    stars: row.stars,
    description: row.description,
    bedroomImage: row.bedroom_image ? getPublicUrl(row.bedroom_image) : '',
    images,
  };
}

// A hotel stored on the tier itself — exists only on this tour, so it has no
// hotels-table id or public page.
function toCustomTierHotel(tier: {
  custom_hotel_name?: string | null;
  custom_hotel_region?: string | null;
  custom_hotel_stars?: number | null;
  custom_hotel_image?: string | null;
}): PremadeTierPublic['hotel'] {
  const name = tier.custom_hotel_name?.trim();
  if (!name) return null;
  const image = tier.custom_hotel_image?.trim();
  return {
    id: '',
    slug: '',
    name,
    region: tier.custom_hotel_region?.trim() ?? '',
    stars: tier.custom_hotel_stars ?? 0,
    description: '',
    bedroomImage: '',
    images: image ? [getPublicUrl(image)] : [],
  };
}

function deriveTripDays(itinerary: PremadeItineraryDayPublic[], duration: string | null): number | null {
  const lastDay = Math.max(0, ...itinerary.map((d) => d.day));
  if (lastDay > 0) return lastDay;
  const match = duration?.match(/(\d+)\s*day/i);
  return match ? Number(match[1]) : null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function assemble(row: any, locale = 'en', hotelsById: Map<string, HotelLookupRow> = new Map()): PremadePackagePublic {
  const galleryRows = byOrder(row.premade_package_gallery ?? []);
  const gallery = galleryRows.map((g: { url: string }) => getPublicUrl(g.url));
  const galleryLabels = galleryRows.map((g: { label?: string | null }) => g.label ?? "");
  const dates = byOrder(row.premade_package_dates ?? []).map((d: { start_date: string; end_date: string }) => ({ startDate: d.start_date, endDate: d.end_date }));
  const itinerary = byOrder(row.premade_package_itinerary_days ?? []).map((d: { day_number: number; title: string; description: string; title_translations: unknown; description_translations: unknown }) => ({
    day: d.day_number,
    title: t(d.title_translations, locale, d.title),
    description: t(d.description_translations, locale, d.description),
  }));
  const tiers = byOrder(row.premade_package_tiers ?? []).map((tier: { tier_name: string; vehicle_class: string; accommodation: string; hotel_id?: string | null; custom_hotel_name?: string | null; custom_hotel_region?: string | null; custom_hotel_stars?: number | null; custom_hotel_image?: string | null; group_size: string; guide_languages: string[]; meals_included: string; highlights: string[]; tier_name_translations: unknown; vehicle_class_translations: unknown; group_size_translations: unknown; meals_included_translations: unknown; guide_languages_translations: unknown; highlights_translations: unknown; price_2_people: number | null; price_single_room_supplement: number | null; price_per_child: number | null }) => ({
    name: t(tier.tier_name_translations, locale, tier.tier_name),
    vehicleClass: t(tier.vehicle_class_translations, locale, tier.vehicle_class),
    accommodation: tier.accommodation,
    hotelId: tier.hotel_id ?? null,
    hotel: tier.hotel_id ? toTierHotel(hotelsById.get(tier.hotel_id)) : toCustomTierHotel(tier),
    groupSize: t(tier.group_size_translations, locale, tier.group_size),
    guideLanguages: locale !== 'en' && tier.guide_languages_translations
      ? (t(tier.guide_languages_translations, locale, '') || '').split('\n').filter(Boolean)
      : tier.guide_languages ?? [],
    mealsIncluded: t(tier.meals_included_translations, locale, tier.meals_included),
    highlights: locale !== 'en' && tier.highlights_translations
      ? (t(tier.highlights_translations, locale, '') || '').split('\n').filter(Boolean)
      : tier.highlights ?? [],
    pricing: (tier.price_2_people != null || tier.price_single_room_supplement != null || tier.price_per_child != null)
      ? {
          onePerson: null,
          twoPeople: tier.price_2_people ?? null,
          baby: null,
          singleRoomSupplement: tier.price_single_room_supplement ?? null,
          pricePerChild: tier.price_per_child ?? null,
        }
      : null,
  }));
  const inclusions = byOrder(row.premade_package_inclusions ?? []);
  const included = inclusions
    .filter((i: { kind: string }) => i.kind === 'included')
    .map((i: { text: string; icon?: string | null; text_translations: unknown }) => ({
      text: t(i.text_translations, locale, i.text),
      icon: i.icon ?? null,
    }));
  const notIncluded = inclusions
    .filter((i: { kind: string }) => i.kind === 'not_included')
    .map((i: { text: string; icon?: string | null; text_translations: unknown }) => ({
      text: t(i.text_translations, locale, i.text),
      icon: i.icon ?? null,
    }));

  const overviewEn = row.overview ? row.overview.split('\n').filter(Boolean) : null;
  const overviewTranslated = locale !== 'en' && row.overview_translations?.[locale]
    ? row.overview_translations[locale].split('\n').filter(Boolean)
    : null;

  const tierTwoPersonPrices = tiers.map(t => t.pricing?.twoPeople).filter((v): v is number => v != null);
  const minTierPrice = tierTwoPersonPrices.length > 0 ? Math.min(...tierTwoPersonPrices) : null;
  const cheapestTier = tiers.reduce<typeof tiers[number] | null>((best, tier) => {
    const tp = tier.pricing?.twoPeople;
    if (tp == null) return best;
    if (!best || tp < (best.pricing?.twoPeople ?? Infinity)) return tier;
    return best;
  }, null);
  const derivedPricing = cheapestTier?.pricing ?? (
    (row.price_1_person ?? row.price_2_people ?? row.price_baby ?? row.price_single_room_supplement ?? row.price_per_child) != null
      ? {
          onePerson: row.price_1_person ?? null,
          twoPeople: row.price_2_people ?? null,
          baby: row.price_baby ?? null,
          singleRoomSupplement: row.price_single_room_supplement ?? null,
          pricePerChild: row.price_per_child ?? null,
        }
      : null
  );

  return {
    id: row.id,
    slug: row.slug,
    name: t(row.name_translations, locale, row.name),
    startDate: row.start_date,
    endDate: row.end_date,
    destinations: row.destinations ?? [],
    heroImage: getPublicUrl(row.hero_image),
    // Card image is optional in the editor and falls back to the hero, the same
    // way PackageCard treats it. Without this an empty card_image resolves to
    // the placeholder even when a hero was uploaded.
    cardImage: getPublicUrl(row.card_image || row.hero_image),
    shortDescription: t(row.short_description_translations, locale, row.short_description),
    accommodation: {
      name: t(row.accommodation_name_translations, locale, row.accommodation_name),
      description: t(row.accommodation_description_translations, locale, row.accommodation_description),
      images: [getPublicUrl(row.accommodation_image_a), getPublicUrl(row.accommodation_image_b)],
    },
    vehicle: { model: row.vehicle_model, features: row.vehicle_features ?? [] },
    gallery,
    galleryLabels,
    dates,
    flexibleDeparture: row.flexible_departure === true,
    tripDays: deriveTripDays(itinerary, row.duration),
    region: row.region ?? null,
    season: row.season ?? null,
    duration: row.duration ?? null,
    minPeople: row.min_people ?? null,
    maxPeople: row.max_people ?? null,
    availableFrom: row.available_from ?? null,
    availableTo: row.available_to ?? null,
    overview: overviewTranslated ?? overviewEn,
    price: minTierPrice ?? row.price ?? null,
    currency: row.currency ?? 'USD',
    pricing: derivedPricing,
    tiers,
    itinerary,
    included,
    notIncluded,
  };
}

const SELECT = '*, name_translations, short_description_translations, overview_translations, accommodation_name_translations, accommodation_description_translations, premade_package_gallery(*), premade_package_dates(*), premade_package_itinerary_days(*), premade_package_tiers(*), premade_package_inclusions(*)';

async function fetchHotelsForTiers(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: any,
  rows: Array<{ premade_package_tiers?: Array<{ hotel_id?: string | null }> }>,
): Promise<Map<string, HotelLookupRow>> {
  const ids = Array.from(new Set(rows.flatMap((row) => row.premade_package_tiers ?? []).map((tier) => tier.hotel_id).filter(Boolean))) as string[];
  if (ids.length === 0) return new Map();
  const { data, error } = await supabase
    .from('hotels')
    .select('id, slug, name, region, stars, description, bedroom_image, hotel_images(url, sort_order)')
    .in('id', ids);
  if (error) throw error;
  return new Map(((data ?? []) as HotelLookupRow[]).map((h) => [h.id, h]));
}

async function _getAllPremadePackages({ publishedOnly = true, locale = 'en' } = {}): Promise<PremadePackagePublic[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAnonClient() as any;
  let q = supabase.from('premade_packages').select(SELECT).order('sort_order');
  if (publishedOnly) q = q.eq('is_published', true);
  const { data, error } = await q;
  if (error) throw error;
  const hotelsById = await fetchHotelsForTiers(supabase, data ?? []);
  return (data ?? []).map((row: unknown) => assemble(row, locale, hotelsById));
}

async function _getPremadePackageBySlug(
  slug: string,
  locale = 'en',
  includeUnpublished = false,
): Promise<PremadePackagePublic | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAnonClient() as any;
  let q = supabase.from('premade_packages').select(SELECT).eq('slug', slug);
  // Unpublished tours must not be reachable by guessing the URL. Admin callers
  // (the voucher generator) opt back in explicitly.
  if (!includeUnpublished) q = q.eq('is_published', true);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const hotelsById = await fetchHotelsForTiers(supabase, [data]);
  return assemble(data, locale, hotelsById);
}

async function _getAllPremadeSlugs(): Promise<string[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createAnonClient() as any;
  const { data, error } = await supabase.from('premade_packages').select('slug').eq('is_published', true);
  if (error) throw error;
  return (data ?? []).map((r: { slug: string }) => r.slug);
}

export async function getAllPremadePackages(opts: { publishedOnly?: boolean; locale?: string } = {}): Promise<PremadePackagePublic[]> {
  const publishedOnly = opts.publishedOnly ?? true;
  const locale = opts.locale ?? 'en';
  try {
    return await unstable_cache(
      () => _getAllPremadePackages({ publishedOnly, locale }),
      ['premade:all', String(publishedOnly), locale],
      { tags: [tags.premade.all(), tags.hotels.all()], revalidate: REVALIDATE_SECONDS },
    )();
  } catch (error) {
    console.error('[db/premade] getAllPremadePackages:', error);
    return [];
  }
}

export async function getPremadePackageBySlug(
  slug: string,
  locale = 'en',
  opts: { includeUnpublished?: boolean } = {},
): Promise<PremadePackagePublic | null> {
  const includeUnpublished = opts.includeUnpublished ?? false;
  try {
    return await unstable_cache(
      () => _getPremadePackageBySlug(slug, locale, includeUnpublished),
      ['premade:bySlug', slug, locale, String(includeUnpublished)],
      { tags: [tags.premade.bySlug(slug), tags.premade.all(), tags.hotels.all()], revalidate: REVALIDATE_SECONDS },
    )();
  } catch (error) {
    console.error('[db/premade] getPremadePackageBySlug:', error);
    return null;
  }
}

export async function getAllPremadeSlugs(): Promise<string[]> {
  try {
    return await unstable_cache(
      _getAllPremadeSlugs,
      ['premade:slugs'],
      { tags: [tags.premade.slugs(), tags.premade.all()], revalidate: REVALIDATE_SECONDS },
    )();
  } catch (error) {
    console.error('[db/premade] getAllPremadeSlugs:', error);
    return [];
  }
}

export async function getPremadePackageRawById(id: string): Promise<PremadePackageRaw | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createServiceClient() as any;
  const { data, error } = await supabase.from('premade_packages').select(SELECT).eq('id', id).maybeSingle();
  if (error || !data) return null;
  return data as PremadePackageRaw;
}

async function _getAdminPremadePackages(): Promise<Array<{ id: string; slug: string; name: string; isPublished: boolean; sortOrder: number }>> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createServiceClient() as any;
  const { data, error } = await supabase.from('premade_packages').select('id,slug,name,is_published,sort_order').order('sort_order');
  if (error) throw error;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (data ?? []).map((r: any) => ({ id: r.id, slug: r.slug, name: r.name, isPublished: r.is_published, sortOrder: r.sort_order }));
}

export async function getAdminPremadePackages(): Promise<Array<{ id: string; slug: string; name: string; isPublished: boolean; sortOrder: number }>> {
  try {
    return await unstable_cache(
      () => _getAdminPremadePackages(),
      ['premade:admin'],
      { tags: [tags.premade.admin()], revalidate: 300 },
    )();
  } catch (error) {
    console.error('[db/premade] getAdminPremadePackages:', error);
    return [];
  }
}
