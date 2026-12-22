import { describe, expect, it } from "vitest";
import { carryTranslations } from "./carry-translations";

const old = (text: string) => ({ text, text_translations: { tr: `tr:${text}` } });

function carry(oldTexts: string[], newTexts: string[]) {
  return carryTranslations(
    oldTexts.map(old),
    newTexts.map((text) => ({ text })),
    ["text"],
    ["text_translations"],
  ).map((r) => (r.text_translations as { tr?: string }).tr);
}

describe("carryTranslations", () => {
  it("follows rows through a reorder", () => {
    expect(carry(["a", "b", "c"], ["c", "a", "b"])).toEqual(["tr:c", "tr:a", "tr:b"]);
  });

  it("follows rows through a delete", () => {
    expect(carry(["a", "b", "c"], ["b", "c"])).toEqual(["tr:b", "tr:c"]);
  });

  it("gives an inserted row nothing", () => {
    expect(carry(["a", "b"], ["new", "a", "b"])).toEqual([undefined, "tr:a", "tr:b"]);
  });

  it("keeps translations across a typo edit when the length is unchanged", () => {
    expect(carry(["a", "bb", "c"], ["a", "b", "c"])).toEqual(["tr:a", "tr:bb", "tr:c"]);
  });

  it("does not guess by position when the length changed", () => {
    expect(carry(["a", "bb"], ["a", "b", "c"])).toEqual(["tr:a", undefined, undefined]);
  });

  it("does not hand a moved row's translations to another row", () => {
    expect(carry(["a", "b"], ["b", "edited"])).toEqual(["tr:b", undefined]);
  });

  it("uses each old row at most once", () => {
    expect(carry(["a"], ["a", "a"])).toEqual(["tr:a", undefined]);
  });

  it("matches on every source field and fills each translation column", () => {
    const [row] = carryTranslations(
      [
        { place: "p", description: "one", place_translations: { tr: "1" } },
        { place: "p", description: "two", place_translations: { tr: "2" } },
      ],
      [{ place: "p", description: "two" }],
      ["place", "description"],
      ["place_translations", "description_translations"],
    );
    expect(row).toEqual({
      place: "p",
      description: "two",
      place_translations: { tr: "2" },
      description_translations: {},
    });
  });
});
