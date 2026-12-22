import { describe, expect, it } from "vitest";
import { LOCALES } from "@/i18n/locales";
import { parsePdfLocale } from "./locale";

const parse = (query: string) => parsePdfLocale(new URLSearchParams(query));

describe("parsePdfLocale", () => {
  it("defaults to en when absent", () => {
    expect(parse("")).toBe("en");
  });

  it("accepts every supported locale", () => {
    for (const locale of LOCALES) expect(parse(`locale=${locale}`)).toBe(locale);
  });

  it("rejects anything else", () => {
    for (const bad of ["", "xx", "EN", "en-US", " en", "en,tr", "../en"]) {
      expect(parse(new URLSearchParams({ locale: bad }).toString())).toBeNull();
    }
  });
});
