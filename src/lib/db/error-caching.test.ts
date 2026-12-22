import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: unknown };

const state = vi.hoisted(() => ({
  results: {} as Record<string, { data: unknown; error: unknown }>,
  cache: new Map<string, unknown>(),
  tags: new Map<string, string[]>(),
}));

// Like the real unstable_cache: resolved values are stored, rejections are not.
vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => Promise<unknown>, key: string[], opts: { tags: string[] }) => async () => {
    const id = key.join("|");
    state.tags.set(id, opts.tags);
    if (!state.cache.has(id)) state.cache.set(id, await fn());
    return state.cache.get(id);
  },
}));

vi.mock("@/lib/supabase/server", () => {
  const client = () => ({
    from: (table: string) => {
      const query: Record<string, unknown> = {
        then: (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
          Promise.resolve(state.results[table] ?? { data: [], error: null }).then(resolve, reject),
      };
      for (const m of ["select", "eq", "in", "order", "limit", "single", "maybeSingle"]) query[m] = () => query;
      return query;
    },
  });
  return { createAnonClient: client, createServiceClient: client };
});

vi.mock("@/lib/supabase/storage", () => ({ getPublicUrl: (path: string) => path }));

import { getDailyPackageRawById } from "./daily-packages";
import { getAllHotels, getHotelBySlug } from "./hotels";
import { getAllPremadePackages, getPremadePackageBySlug } from "./premade-packages";
import { getSiteContent, getSiteContentStrict } from "./site-content";
import { getVehicles, getVehiclesStrict } from "./transport";

const failed = { data: null, error: { code: "57014", message: "timeout" } };

beforeEach(() => {
  state.results = {};
  state.cache.clear();
  state.tags.clear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("cached readers", () => {
  it("does not cache the fallback for a failed query", async () => {
    state.results = { hotels: failed, transport_vehicles: failed, site_content: failed };
    expect(await getAllHotels()).toEqual([]);
    expect(await getHotelBySlug("a")).toBeNull();
    expect(await getVehicles()).toEqual([]);
    expect(await getSiteContent("tours_hero")).toEqual({});
    expect(state.cache.size).toBe(0);

    state.results = { transport_vehicles: { data: [{ id: "v" }], error: null } };
    expect(await getVehicles()).toEqual([{ id: "v" }]);
  });

  it("treats a missing row as a normal result", async () => {
    state.results = {
      hotels: { data: null, error: null },
      site_content: { data: null, error: { code: "PGRST116" } },
    };
    expect(await getHotelBySlug("a")).toBeNull();
    expect(await getSiteContent("tours_hero")).toEqual({});
    expect(state.cache.size).toBe(2);
  });

  it("tags fixed-date tours with the hotels they embed", async () => {
    await getAllPremadePackages();
    await getPremadePackageBySlug("a");
    for (const tags of state.tags.values()) expect(tags).toContain("hotels:all");
  });
});

describe("admin editor reads", () => {
  it("throws on query errors", async () => {
    state.results = { site_content: failed, transport_vehicles: failed };
    await expect(getSiteContentStrict("tours_hero")).rejects.toEqual(failed.error);
    await expect(getVehiclesStrict()).rejects.toEqual(failed.error);
  });

  it("returns {} for a missing content row", async () => {
    state.results = { site_content: { data: null, error: null } };
    expect(await getSiteContentStrict("tours_hero")).toEqual({});
  });

  it("does not open a daily tour with its exclusions missing", async () => {
    state.results = { daily_packages: { data: { id: "d" }, error: null }, daily_package_not_included: failed };
    await expect(getDailyPackageRawById("d")).rejects.toEqual(failed.error);
  });
});
