import { redirect } from "next/navigation";
import { Toaster } from "sonner";
import { createServerClient } from "@/lib/supabase/server";
import { isAdminSession } from "@/lib/admin/is-admin";
import { AdminSidebar } from "@/components/admin/AdminSidebar/AdminSidebar";

// Note: `force-dynamic` removed — auth is already enforced at the edge by
// src/proxy.ts (the middleware), which calls supabase.auth.getUser() and
// redirects unauthenticated visitors before they reach this layout.
// The layout still validates the session server-side to obtain the user email
// for the sidebar, but the page is now eligible for partial caching.

export default async function AuthedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/admin/login");
  }

  // Second line of defence behind src/proxy.ts: signed-in accounts that are
  // not on the admin allowlist never see the admin UI.
  if (!(await isAdminSession(supabase))) {
    redirect("/admin/login?error=not_allowed");
  }

  const email = user.email ?? "";

  return (
    <div className="min-h-screen bg-cream flex">
      <AdminSidebar email={email} />

      <main className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden md:pt-0 pt-14">
        <div className="max-w-5xl mx-auto px-4 md:px-6 py-6 md:py-10">
          {children}
        </div>
      </main>

      <Toaster
        position="top-right"
        theme="light"
        offset={72}
        toastOptions={{
          style: {
            background: "#f5ede0",
            color: "#1f1a14",
            border: "1px solid #d6cab5",
            fontFamily: "var(--font-mono)",
            fontSize: "11px",
            letterSpacing: "0.14em",
            textTransform: "uppercase",
          },
        }}
      />
    </div>
  );
}
