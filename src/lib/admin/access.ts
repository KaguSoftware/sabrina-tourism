// Pure decision logic for the /admin route guard in src/proxy.ts.
// Kept free of Next.js and Supabase imports so it can be unit tested on its own.

export type AdminRouteDecision =
  | { kind: "allow" }
  | { kind: "redirect"; to: "/admin/login" | "/admin" }
  // Signed in but not on the admin allowlist: sign the session out.
  // `redirect` is false when the request is already for the login page.
  | { kind: "deny"; redirect: boolean };

export function decideAdminRoute(input: {
  pathname: string;
  hasUser: boolean;
  isAdmin: boolean;
}): AdminRouteDecision {
  const onLogin = input.pathname === "/admin/login";

  if (!input.hasUser) {
    return onLogin ? { kind: "allow" } : { kind: "redirect", to: "/admin/login" };
  }

  if (!input.isAdmin) {
    return { kind: "deny", redirect: !onLogin };
  }

  return onLogin ? { kind: "redirect", to: "/admin" } : { kind: "allow" };
}
