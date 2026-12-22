import { describe, expect, it } from "vitest";
import { BATCH_LIMITS, translationBatchSchema } from "./batch-schema";

const parse = (fields: unknown, context = "Hotel") =>
  translationBatchSchema.safeParse({ fields, context }).success;

const many = (count: number, length: number) =>
  Object.fromEntries(Array.from({ length: count }, (_, i) => [`amenity_${i}`, "a".repeat(length)]));

describe("translationBatchSchema", () => {
  it("accepts a full hotel: 200 fields with long descriptions", () => {
    expect(parse({ ...many(200, 100), long_description: "a".repeat(10_000) })).toBe(true);
  });

  it("rejects oversized input", () => {
    expect(parse(many(BATCH_LIMITS.fields + 1, 1))).toBe(false);
    expect(parse({ name: "a".repeat(BATCH_LIMITS.valueLength + 1) })).toBe(false);
    expect(parse({ ["k".repeat(BATCH_LIMITS.keyLength + 1)]: "a" })).toBe(false);
    expect(parse(many(10, BATCH_LIMITS.valueLength))).toBe(false);
    expect(parse({ name: "a" }, "c".repeat(BATCH_LIMITS.contextLength + 1))).toBe(false);
  });

  it("rejects empty and non-string fields", () => {
    expect(parse({})).toBe(false);
    expect(parse({ name: 1 })).toBe(false);
  });
});
