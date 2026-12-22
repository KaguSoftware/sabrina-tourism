"use server";

import { updateTag } from "next/cache";
import { createServiceClient, createServerClient } from "@/lib/supabase/server";

async function requireAuth(): Promise<{ error?: string }> {
  const supabase = await createServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Unauthorized" };
  return {};
}
import { saveSiteContentData } from "@/lib/db/site-content";
import { tags } from "@/lib/cache/tags";
import {
  transportHeroSchema,
  fleetSchema,
  type TransportHeroFormValues,
  type FleetFormValues,
} from "./schema";

export async function saveTransportHero(raw: TransportHeroFormValues): Promise<{ error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const parsed = transportHeroSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Validation failed" };

  const { error } = await saveSiteContentData("transport_hero", parsed.data);
  if (error) return { error };

  updateTag(tags.siteContent("transport_hero"));
  return {};
}

export async function saveFleet(raw: FleetFormValues): Promise<{ error?: string }> {
  const auth = await requireAuth(); if (auth.error) return auth;
  const parsed = fleetSchema.safeParse(raw);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Validation failed" };

  const { airports, vehicles } = parsed.data;
  const supabase = (createServiceClient()) as any;

  // Fetch current IDs before writing anything, so a failed read changes nothing.
  const { data: existingAirports, error: airportsReadError } = await supabase
    .from("transport_airports")
    .select("id");
  if (airportsReadError) return { error: airportsReadError.message };

  const { data: existingVehicles, error: vehiclesReadError } = await supabase
    .from("transport_vehicles")
    .select("id");
  if (vehiclesReadError) return { error: vehiclesReadError.message };

  // There is no transaction: a failure part-way leaves earlier writes committed,
  // so the caches are expired however this block exits.
  try {
    // ── Airports ─────────────────────────────────────────────────────────────
    const submittedAirportIds = new Set(airports.map((a) => a.id).filter(Boolean));
    const toDeleteAirports = (existingAirports ?? [])
      .map((r: any) => r.id)
      .filter((id: string) => !submittedAirportIds.has(id));

    if (toDeleteAirports.length > 0) {
      const { error } = await supabase
        .from("transport_airports")
        .delete()
        .in("id", toDeleteAirports);
      if (error) return { error: error.message };
    }

    for (const airport of airports) {
      const payload: any = {
        code: airport.code,
        label: airport.label,
        sort_order: airport.sort_order,
      };
      if (airport.id) {
        const { error } = await supabase
          .from("transport_airports")
          .update(payload)
          .eq("id", airport.id);
        if (error) return { error: error.message };
      } else {
        const { error } = await supabase
          .from("transport_airports")
          .insert(payload);
        if (error) return { error: error.message };
      }
    }

    // ── Vehicles ─────────────────────────────────────────────────────────────
    const submittedVehicleIds = new Set(vehicles.map((v) => v.id).filter(Boolean));
    const toDeleteVehicles = (existingVehicles ?? [])
      .map((r: any) => r.id)
      .filter((id: string) => !submittedVehicleIds.has(id));

    if (toDeleteVehicles.length > 0) {
      const { error } = await supabase
        .from("transport_vehicles")
        .delete()
        .in("id", toDeleteVehicles);
      if (error) return { error: error.message };
    }

    for (const vehicle of vehicles) {
      const payload: any = {
        vehicle_id: vehicle.vehicle_id,
        label: vehicle.label,
        capacity: vehicle.capacity,
        note: vehicle.note,
        from_price: vehicle.from_price,
        sort_order: vehicle.sort_order,
      };
      if (vehicle.id) {
        const { error } = await supabase
          .from("transport_vehicles")
          .update(payload)
          .eq("id", vehicle.id);
        if (error) return { error: error.message };
      } else {
        const { error } = await supabase
          .from("transport_vehicles")
          .insert(payload);
        if (error) return { error: error.message };
      }
    }

    return {};
  } finally {
    updateTag(tags.transport.airports());
    updateTag(tags.transport.vehicles());
  }
}
