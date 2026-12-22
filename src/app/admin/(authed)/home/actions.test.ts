import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("next/cache", () => ({ updateTag: mocks.updateTag, revalidatePath: mocks.revalidatePath }));
vi.mock("@/lib/db/site-content", () => ({ saveSiteContentData: mocks.save }));
vi.mock("@/lib/admin/auth", () => ({ requireAdmin: async () => ({}) }));
vi.mock("./schema", () => ({ homeContentSchema: { safeParse: (data: unknown) => ({ success: true, data }) } }));

import { saveHomeContent } from "./actions";

describe("saveHomeContent", () => {
  it("revalidates the sections written before a failure", async () => {
    mocks.save.mockResolvedValueOnce({}).mockResolvedValueOnce({}).mockResolvedValueOnce({ error: "boom" });

    const result = await saveHomeContent({} as never);

    expect(result.error).toBe("Failed to save home_how_it_works: boom");
    expect(mocks.updateTag.mock.calls).toEqual([["site-content:home_hero"], ["site-content:home_about"]]);
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/", "layout");
  });
});
