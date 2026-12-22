import { PageHeader } from "@/components/admin/PageHeader/PageHeader";
import { TransportationEditor } from "./TransportationEditor";
import { getSiteContentStrict } from "@/lib/db/site-content";
import { getAirportsStrict, getVehiclesStrict } from "@/lib/db/transport";
import { getAdminT } from "@/lib/admin/i18n";

export default async function AdminTransportationPage() {
  const { t } = await getAdminT();
  const [storedHero, airports, vehicles] = await Promise.all([
    getSiteContentStrict("transport_hero"),
    getAirportsStrict(),
    getVehiclesStrict(),
  ]);

  const hero = Object.keys(storedHero).length ? storedHero : {
    hero_heading_top: "",
    hero_heading_em: "",
    hero_sub: "",
    fleet_heading: "",
    hero_image: null,
  };

  return (
    <>
      <PageHeader
        kicker={t("pages.transportation.kicker")}
        title={t("pages.transportation.title")}
        description={t("pages.transportation.description")}
      />
      <TransportationEditor
        hero={hero}
        airports={airports}
        vehicles={vehicles}
      />
    </>
  );
}
