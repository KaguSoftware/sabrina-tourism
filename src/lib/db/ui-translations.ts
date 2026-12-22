import { unstable_cache } from "next/cache";
import { createAnonClient, createServiceClient } from "@/lib/supabase/server";
import { tags } from "@/lib/cache/tags";
import type { Locale } from "@/i18n/locales";

// ui_translations is not in the generated Database types yet; cast to any to bypass
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyClient = any;

async function _getUIMessages(locale: string): Promise<Record<string, unknown> | null> {
  const sb = createAnonClient() as AnyClient;
  const { data, error } = await sb
    .from("ui_translations")
    .select("data")
    .eq("locale", locale)
    .single();
  if (error && error.code !== "PGRST116") {
    console.error("[db/ui-translations] _getUIMessages:", error);
  }
  return (data?.data as Record<string, unknown>) ?? null;
}

export const getUIMessages = (locale: string) =>
  unstable_cache(
    () => _getUIMessages(locale),
    ["ui-messages", locale],
    { tags: [tags.ui(locale)], revalidate: 3600 }
  )();

export async function loadAllUIMessages(): Promise<{
  data?: Record<string, Record<string, unknown>>;
  error?: string;
}> {
  const sb = createAnonClient() as AnyClient;
  const { data, error } = await sb.from("ui_translations").select("locale, data");
  if (error) {
    console.error("[db/ui-translations] loadAllUIMessages:", error);
    return { error: (error as { message: string }).message };
  }
  const result: Record<string, Record<string, unknown>> = {};
  for (const row of ((data ?? []) as Array<{ locale: string; data: unknown }>)) {
    result[row.locale] = row.data as Record<string, unknown>;
  }
  return { data: result };
}

export async function saveUIMessages(
  locale: Locale,
  messages: Record<string, unknown>
): Promise<{ error?: string }> {
  const sb = createServiceClient() as AnyClient;
  const { error } = await sb
    .from("ui_translations")
    .upsert({ locale, data: messages }, { onConflict: "locale" });
  if (error) return { error: (error as { message: string }).message };
  return {};
}

export async function saveAllUIMessages(
  allMessages: Record<string, Record<string, unknown>>,
  // ignoreDuplicates: only insert missing locales, leave existing rows untouched
  { ignoreDuplicates = false }: { ignoreDuplicates?: boolean } = {}
): Promise<{ error?: string }> {
  const sb = createServiceClient() as AnyClient;
  const rows = Object.entries(allMessages).map(([locale, data]) => ({ locale, data }));
  const { error } = await sb
    .from("ui_translations")
    .upsert(rows, { onConflict: "locale", ignoreDuplicates });
  if (error) return { error: (error as { message: string }).message };
  return {};
}
