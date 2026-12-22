"use server";

import { updateTag } from "next/cache";
import fs from "fs/promises";
import path from "path";
import Groq from "groq-sdk";
import { createServerClient } from "@/lib/supabase/server";

async function requireAuth(): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };
  return {};
}

function extractJson(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end !== -1) return text.slice(start, end + 1);
  return text;
}

import { LOCALES, LOCALE_NAMES, type Locale } from "@/i18n/locales";
import { tags } from "@/lib/cache/tags";
import { loadAllUIMessages, saveUIMessages, saveAllUIMessages } from "@/lib/db/ui-translations";

// Keep this for seeding only
function messagesPath(locale: string) {
  return path.join(process.cwd(), "messages", `${locale}.json`);
}

export async function loadAllMessages(): Promise<{
  data?: Record<Locale, Record<string, unknown>>;
  error?: string;
}> {
  const auth = await requireAuth();
  if (auth.error) return { error: "Unauthorized" };

  // Try DB first. A failed query must not fall back to the JSON files:
  // saving those would overwrite the edits stored in the DB.
  const { data: dbData = {}, error: dbError } = await loadAllUIMessages();
  if (dbError) return { error: `Couldn't load translations: ${dbError}` };

  // Fall back to JSON files for any locale missing from DB
  const result = {} as Record<Locale, Record<string, unknown>>;
  for (const locale of LOCALES) {
    if (dbData[locale] && Object.keys(dbData[locale]).length > 0) {
      result[locale] = dbData[locale];
    } else {
      try {
        const raw = await fs.readFile(messagesPath(locale), "utf-8");
        result[locale] = JSON.parse(raw);
      } catch {
        result[locale] = {};
      }
    }
  }
  return { data: result };
}

export async function saveMessages(
  locale: Locale,
  messages: Record<string, unknown>
): Promise<{ error?: string }> {
  const auth = await requireAuth();
  if (auth.error) return auth;

  if (!LOCALES.includes(locale)) return { error: "Invalid locale" };
  const { error } = await saveUIMessages(locale, messages);
  if (error) return { error };
  updateTag(tags.ui(locale));
  return {};
}

export async function saveAllMessages(
  allMessages: Record<Locale, Record<string, unknown>>
): Promise<{ error?: string }> {
  const auth = await requireAuth();
  if (auth.error) return auth;

  const { error } = await saveAllUIMessages(allMessages);
  if (error) return { error };
  for (const locale of LOCALES) {
    updateTag(tags.ui(locale));
  }
  return {};
}

// Seed action — populates locales missing from the DB, never overwrites existing rows
export async function seedTranslationsFromFiles(): Promise<{ error?: string }> {
  const auth = await requireAuth();
  if (auth.error) return auth;

  const all: Record<string, Record<string, unknown>> = {};
  for (const locale of LOCALES) {
    try {
      const raw = await fs.readFile(messagesPath(locale), "utf-8");
      all[locale] = JSON.parse(raw);
    } catch {
      // skip
    }
  }
  const { error } = await saveAllUIMessages(all, { ignoreDuplicates: true });
  if (error) return { error };
  for (const locale of LOCALES) {
    updateTag(tags.ui(locale));
  }
  return {};
}

export async function translateWithAI(
  namespace: string,
  values: Record<string, string>,
  targetLocale: Locale
): Promise<{ result?: Record<string, string>; error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return { error: "GROQ_API_KEY is not set in .env.local" };

  const groq = new Groq({ apiKey });

  const prompt = `You are a professional translator. Translate the following JSON object values from English to ${LOCALE_NAMES[targetLocale]}.

Rules:
- Preserve all {placeholder} variables exactly as-is (e.g. {n}, {assigned}, {total})
- Preserve all ← → arrow characters exactly
- Keep the same tone: friendly, professional, boutique travel brand
- Return ONLY a valid JSON object with the same keys, no extra text
- CRITICAL: Never use double-quote characters (") inside string values — use single quotes (') instead. Your output must be valid JSON.

Namespace context: "${namespace}" (UI strings for a Turkish tourism website)

English source:
${JSON.stringify(values, null, 2)}`;

  try {
    let content: string;
    try {
      const chat = await groq.chat.completions.create({
        model: "llama-3.3-70b-versatile",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        response_format: { type: "json_object" },
      });
      content = chat.choices[0]?.message?.content ?? "{}";
    } catch {
      const chat2 = await groq.chat.completions.create({
        model: "llama-3.3-70b-versatile",
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
      });
      content = extractJson(chat2.choices[0]?.message?.content ?? "{}");
    }
    const result = JSON.parse(content) as Record<string, string>;
    return { result };
  } catch (e) {
    return { error: String(e) };
  }
}

export async function translateAllLocalesWithAI(
  namespace: string,
  values: Record<string, string>
): Promise<{
  results?: Record<Locale, Record<string, string>>;
  failed?: Locale[];
  error?: string;
}> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return { error: "GROQ_API_KEY is not set in .env.local" };

  const groq = new Groq({ apiKey });
  const nonEnglish = LOCALES.filter((l) => l !== "en") as Locale[];

  const results = {} as Record<Locale, Record<string, string>>;
  const failed: Locale[] = [];

  // Sequential — avoids blasting Groq's 12k tokens-per-minute cap
  for (const locale of nonEnglish) {
    const prompt = `You are a professional translator. Translate the following JSON object values from English to ${LOCALE_NAMES[locale]}.

Rules:
- Preserve all {placeholder} variables exactly as-is (e.g. {n}, {assigned}, {total})
- Preserve all ← → arrow characters exactly
- Keep the same tone: friendly, professional, boutique travel brand
- Return ONLY a valid JSON object with the same keys, no extra text
- CRITICAL: Never use double-quote characters (") inside string values — use single quotes (') instead. Your output must be valid JSON.

Namespace context: "${namespace}" (UI strings for a Turkish tourism website)

English source:
${JSON.stringify(values, null, 2)}`;

    try {
      let content: string;
      try {
        const chat = await groq.chat.completions.create({
          model: "llama-3.3-70b-versatile",
          messages: [{ role: "user", content: prompt }],
          temperature: 0.2,
          response_format: { type: "json_object" },
        });
        content = chat.choices[0]?.message?.content ?? "{}";
      } catch {
        const chat2 = await groq.chat.completions.create({
          model: "llama-3.3-70b-versatile",
          messages: [{ role: "user", content: prompt }],
          temperature: 0.2,
        });
        content = extractJson(chat2.choices[0]?.message?.content ?? "{}");
      }
      const parsed = JSON.parse(content) as Record<string, unknown>;
      const translated = Object.fromEntries(
        Object.keys(values)
          .filter((k) => typeof parsed[k] === "string")
          .map((k) => [k, parsed[k] as string])
      );
      results[locale] = translated;
      // A reply with keys missing is not a full success
      if (Object.keys(translated).length < Object.keys(values).length) failed.push(locale);
    } catch {
      failed.push(locale);
    }
  }

  return { results, failed };
}
