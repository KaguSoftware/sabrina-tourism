import { renderPremadePdf } from "@/lib/pdf/render";
import { parsePdfLocale } from "@/lib/pdf/locale";
import { WA_PHONE } from "@/lib/whatsapp/constants";

export const runtime = "nodejs";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const url = new URL(req.url);
  const baseUrl = url.origin;
  const waPhone = WA_PHONE;
  const locale = parsePdfLocale(url.searchParams);
  if (!locale) return new Response("Unsupported locale", { status: 400 });

  let bytes: ArrayBuffer | null;
  try {
    bytes = await renderPremadePdf(slug, baseUrl, waPhone, locale);
  } catch (err) {
    console.error("[pdf/premade] render error:", err);
    return new Response("PDF generation failed", { status: 500 });
  }
  if (!bytes) return new Response("Package not found", { status: 404 });

  const safeSlug = slug.replace(/[^A-Za-z0-9-_]/g, "_");
  return new Response(new Blob([bytes], { type: "application/pdf" }), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeSlug}.pdf"`,
      "Cache-Control": "public, max-age=300, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
