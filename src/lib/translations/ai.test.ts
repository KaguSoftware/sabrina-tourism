import { describe, expect, it, vi } from "vitest";
import { translateContentBatch } from "./ai";

const create = vi.fn();
vi.mock("groq-sdk", () => ({
  default: class {
    chat = { completions: { create } };
  },
}));
vi.mock("@/lib/admin/auth", () => ({
  requireAdmin: async () => ({ error: "Unauthorized" }),
}));

describe("translateContentBatch", () => {
  it("rejects an anonymous caller before calling Groq", async () => {
    await expect(translateContentBatch({ name: "Hotel" }, "Hotel")).resolves.toEqual({
      error: "Unauthorized",
    });
    expect(create).not.toHaveBeenCalled();
  });
});
