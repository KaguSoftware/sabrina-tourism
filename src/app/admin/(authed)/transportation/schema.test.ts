import { describe, expect, it } from "vitest";
import { fleetSchema } from "./schema";

const airport = (code: string) => ({ code, label: "Airport", sort_order: 0 });
const vehicle = (vehicle_id: string) => ({
  vehicle_id,
  label: "Vehicle",
  capacity: "3",
  note: "",
  from_price: "$80",
  sort_order: 0,
});

describe("fleetSchema", () => {
  it("accepts distinct codes and vehicle IDs", () => {
    const result = fleetSchema.safeParse({
      airports: [airport("IST"), airport("SAW")],
      vehicles: [vehicle("sedan"), vehicle("van")],
    });
    expect(result.success).toBe(true);
  });

  it("rejects airport codes that differ only by case", () => {
    const result = fleetSchema.safeParse({
      airports: [airport("IST"), airport("ist")],
      vehicles: [],
    });
    expect(result.error?.issues[0]?.message).toBe("Duplicate airport code: IST");
    expect(result.error?.issues[0]?.path).toEqual(["airports", 1, "code"]);
  });

  it("rejects repeated vehicle IDs", () => {
    const result = fleetSchema.safeParse({
      airports: [],
      vehicles: [vehicle("van"), vehicle("van")],
    });
    expect(result.error?.issues[0]?.message).toBe("Duplicate vehicle ID: van");
    expect(result.error?.issues[0]?.path).toEqual(["vehicles", 1, "vehicle_id"]);
  });
});
