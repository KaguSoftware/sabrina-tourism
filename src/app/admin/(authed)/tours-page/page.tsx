import { PageHeader } from "@/components/admin/PageHeader/PageHeader";
import { ToursPageEditor } from "./ToursPageEditor";
import { getSiteContentStrict } from "@/lib/db/site-content";
import { getAdminT } from "@/lib/admin/i18n";
import { loadSiteContentTranslations } from "@/lib/translations/content-actions";

export default async function AdminToursPageEditor() {
  const { t } = await getAdminT();
  const [stored, initialTranslations] = await Promise.all([
    getSiteContentStrict("tours_hero"),
    loadSiteContentTranslations("tours_hero"),
  ]);

  const content = Object.keys(stored).length ? stored : {
    kicker: "Explore",
    page_heading: "",
    page_lede: "",
    hero_image: null,
  };

  return (
    <>
      <PageHeader
        kicker={t("pages.toursPage.kicker")}
        title={t("pages.toursPage.title")}
        description={t("pages.toursPage.description")}
      />
      <ToursPageEditor data={content} initialTranslations={initialTranslations} />
    </>
  );
}
