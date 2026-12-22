import { z } from "zod";

// Limits for one AI translation request. Generous enough for a full hotel or tour.
export const BATCH_LIMITS = {
  fields: 300,
  keyLength: 100,
  valueLength: 20_000,
  contextLength: 1_000,
  totalLength: 150_000,
} as const;

export const translationBatchSchema = z.object({
  fields: z
    .record(
      z.string().max(BATCH_LIMITS.keyLength),
      z.string().max(BATCH_LIMITS.valueLength, "A field is too long to translate")
    )
    .refine((f) => Object.keys(f).length > 0, "Nothing to translate")
    .refine((f) => Object.keys(f).length <= BATCH_LIMITS.fields, "Too many fields to translate")
    .refine(
      (f) => Object.entries(f).reduce((n, [k, v]) => n + k.length + v.length, 0) <= BATCH_LIMITS.totalLength,
      "Content is too large to translate at once"
    ),
  context: z.string().max(BATCH_LIMITS.contextLength, "Context is too long"),
});
