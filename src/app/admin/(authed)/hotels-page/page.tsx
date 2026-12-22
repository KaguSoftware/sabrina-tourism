import { PageHeader } from "@/components/admin/PageHeader/PageHeader";
import { HotelsPageEditor } from "./HotelsPageEditor";
import { getSiteContentStrict } from "@/lib/db/site-content";
import { loadSiteContentTranslations } from "@/lib/translations/content-actions";

export default async function AdminHotelsPageEditor() {
  const [content, initialTranslations] = await Promise.all([
    getSiteContentStrict("hotels_page"),
    loadSiteContentTranslations("hotels_page"),
  ]);

  return (
    <>
      <PageHeader
        kicker="Properties"
        title="Hotels page"
        description="Edit the hero copy on the public hotels listing page."
      />
      <HotelsPageEditor data={content} initialTranslations={initialTranslations} />
    </>
  );
}
