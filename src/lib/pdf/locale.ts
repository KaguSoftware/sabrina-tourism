import { DEFAULT_LOCALE, LOCALES, type Locale } from "@/i18n/locales";

/**
 * The `?locale=` of a public PDF URL: the default when absent, null when it is
 * not a supported locale. Each distinct value costs a cache entry and a render.
 */
export function parsePdfLocale(params: URLSearchParams): Locale | null {
  const raw = params.get("locale") ?? DEFAULT_LOCALE;
  return (LOCALES as readonly string[]).includes(raw) ? (raw as Locale) : null;
}
