import { unstable_cache } from 'next/cache';
import { createAnonClient, createServiceClient } from '@/lib/supabase/server';
import { tags } from '@/lib/cache/tags';
import type { SiteContentKey, SiteContentDataMap } from '@/lib/supabase/types';

const REVALIDATE_SECONDS = 60 * 60 * 24 * 30; // 30 days

type RawRow = {
  data: Record<string, unknown> | null;
  data_translations: Record<string, Record<string, unknown>> | null;
};

function mergeLocale<T extends Record<string, unknown>>(
  data: Record<string, unknown> | null,
  translations: Record<string, Record<string, unknown>> | null,
  locale: string,
): T {
  const base = (data ?? {}) as Record<string, unknown>;
  if (locale === 'en' || !translations) return base as T;
  const overrides = translations[locale];
  if (!overrides || typeof overrides !== 'object') return base as T;
  const merged: Record<string, unknown> = { ...base };
  for (const [k, v] of Object.entries(overrides)) {
    if (v != null && v !== '') merged[k] = v;
  }

  // Re-apply step_N_heading / step_N_body overrides into the steps array
  if (Array.isArray(merged.steps)) {
    merged.steps = (merged.steps as Record<string, unknown>[]).map((step, i) => {
      const heading = overrides[`step_${i}_heading`];
      const body = overrides[`step_${i}_body`];
      return {
        ...step,
        ...(heading != null && heading !== '' ? { heading } : {}),
        ...(body != null && body !== '' ? { body } : {}),
      };
    });
    // Remove the flat keys so they don't pollute the shape
    for (const k of Object.keys(merged)) {
      if (/^step_\d+_(heading|body)$/.test(k)) delete merged[k];
    }
  }

  return merged as T;
}

async function fetchSiteContent<K extends SiteContentKey>(key: K, locale: string): Promise<SiteContentDataMap[K]> {
  const supabase = createAnonClient();

  const { data, error } = await supabase
    .from('site_content')
    .select('data, data_translations')
    .eq('id', key)
    .single() as unknown as { data: RawRow | null; error: unknown };

  // PGRST116: .single() matched no row. Anything else is a real failure and must
  // not be cached.
  if (error && (error as { code?: string }).code !== 'PGRST116') throw error;
  if (!data) {
    console.warn(`[db/site-content] Missing site_content row for key: ${key}`);
    return {} as SiteContentDataMap[K];
  }

  return mergeLocale<SiteContentDataMap[K] & Record<string, unknown>>(data.data, data.data_translations, locale);
}

export async function getSiteContent<K extends SiteContentKey>(key: K, locale: string = 'en'): Promise<SiteContentDataMap[K]> {
  const cached = unstable_cache(
    () => fetchSiteContent(key, locale),
    ['site-content', key, locale],
    { tags: [tags.siteContent(key)], revalidate: REVALIDATE_SECONDS },
  );
  try {
    return await cached();
  } catch (error) {
    console.error(`[db/site-content] getSiteContent(${key}):`, error);
    return {} as SiteContentDataMap[K];
  }
}

/**
 * Uncached read for the admin editors. Throws on query errors so a failed load
 * never renders an empty form that Save would write over the real content.
 * A missing row is `{}`.
 */
export async function getSiteContentStrict<K extends SiteContentKey>(key: K): Promise<SiteContentDataMap[K]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createServiceClient() as any;
  const { data, error } = await supabase
    .from('site_content')
    .select('data')
    .eq('id', key)
    .maybeSingle();
  if (error) throw error;
  return (data?.data ?? {}) as SiteContentDataMap[K];
}

async function fetchSiteContentBatch<K extends SiteContentKey>(
  keys: readonly K[],
  locale: string,
): Promise<{ [P in K]: SiteContentDataMap[P] }> {
  const supabase = createAnonClient();
  const { data, error } = await supabase
    .from('site_content')
    .select('id, data, data_translations')
    .in('id', keys as unknown as string[]) as unknown as {
      data: Array<{ id: K } & RawRow> | null;
      error: unknown;
    };

  const result = {} as { [P in K]: SiteContentDataMap[P] };
  if (error) throw error;
  const byId = new Map((data ?? []).map((r) => [r.id, r]));
  for (const k of keys) {
    const row = byId.get(k);
    result[k] = mergeLocale<SiteContentDataMap[typeof k] & Record<string, unknown>>(
      row?.data ?? null,
      row?.data_translations ?? null,
      locale,
    );
  }
  return result;
}

export async function getSiteContentBatch<K extends SiteContentKey>(
  keys: readonly K[],
  locale: string = 'en',
): Promise<{ [P in K]: SiteContentDataMap[P] }> {
  const sortedKeys = [...keys].sort() as K[];
  const cached = unstable_cache(
    () => fetchSiteContentBatch(sortedKeys, locale),
    ['site-content:batch', sortedKeys.join('|'), locale],
    { tags: sortedKeys.map((k) => tags.siteContent(k)), revalidate: REVALIDATE_SECONDS },
  );
  try {
    return await cached();
  } catch (error) {
    console.error('[db/site-content] getSiteContentBatch:', error);
    const fallback = {} as { [P in K]: SiteContentDataMap[P] };
    for (const k of sortedKeys) fallback[k] = {} as unknown as SiteContentDataMap[K];
    return fallback;
  }
}

export async function saveSiteContentData<K extends SiteContentKey>(
  key: K,
  data: SiteContentDataMap[K],
): Promise<{ error?: string }> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase = createServiceClient() as any;

  const { data: existing, error: selectError } = await supabase
    .from('site_content')
    .select('id')
    .eq('id', key)
    .maybeSingle();

  if (selectError) return { error: selectError.message };

  if (existing) {
    const { error } = await supabase
      .from('site_content')
      .update({ data })
      .eq('id', key);
    return error ? { error: error.message } : {};
  }

  const { error } = await supabase
    .from('site_content')
    .insert({ id: key, data, data_translations: {} });

  return error ? { error: error.message } : {};
}
