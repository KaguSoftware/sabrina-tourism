import { describe, expect, it, vi } from "vitest";
import { decideAdminRoute } from "./access";
import { isAdminSession } from "./is-admin";

describe("decideAdminRoute", () => {
  it("sends signed-out visitors to the login page", () => {
    expect(decideAdminRoute({ pathname: "/admin", hasUser: false, isAdmin: false }))
      .toEqual({ kind: "redirect", to: "/admin/login" });
    expect(decideAdminRoute({ pathname: "/admin/hotels/1", hasUser: false, isAdmin: false }))
      .toEqual({ kind: "redirect", to: "/admin/login" });
  });

  it("lets signed-out visitors see the login page", () => {
    expect(decideAdminRoute({ pathname: "/admin/login", hasUser: false, isAdmin: false }))
      .toEqual({ kind: "allow" });
  });

  it("refuses a signed-in account that is not an admin, on every admin page", () => {
    for (const pathname of ["/admin", "/admin/home", "/admin/vouchers", "/admin/fixed-dates/abc"]) {
      expect(decideAdminRoute({ pathname, hasUser: true, isAdmin: false }))
        .toEqual({ kind: "deny", redirect: true });
    }
  });

  it("signs a non-admin out on the login page without a redirect loop", () => {
    expect(decideAdminRoute({ pathname: "/admin/login", hasUser: true, isAdmin: false }))
      .toEqual({ kind: "deny", redirect: false });
  });

  it("lets an admin in", () => {
    expect(decideAdminRoute({ pathname: "/admin/hotels", hasUser: true, isAdmin: true }))
      .toEqual({ kind: "allow" });
  });

  it("moves a signed-in admin from the login page to the dashboard", () => {
    expect(decideAdminRoute({ pathname: "/admin/login", hasUser: true, isAdmin: true }))
      .toEqual({ kind: "redirect", to: "/admin" });
  });
});

describe("isAdminSession", () => {
  const client = (result: unknown) => ({ rpc: vi.fn().mockResolvedValue(result) });

  it("is true only when is_admin() returns true", async () => {
    const admin = client({ data: true, error: null });
    expect(await isAdminSession(admin)).toBe(true);
    expect(admin.rpc).toHaveBeenCalledWith("is_admin");

    expect(await isAdminSession(client({ data: false, error: null }))).toBe(false);
  });

  it("fails closed on errors and odd answers", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await isAdminSession(client({ data: null, error: { message: "function is_admin() does not exist" } }))).toBe(false);
    expect(await isAdminSession(client({ data: "true", error: null }))).toBe(false);
    expect(await isAdminSession({ rpc: vi.fn().mockRejectedValue(new Error("network")) })).toBe(false);
  });
});
