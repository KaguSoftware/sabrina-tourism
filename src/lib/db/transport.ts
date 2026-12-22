import { unstable_cache } from 'next/cache';
import { createAnonClient, createServiceClient } from '@/lib/supabase/server';
import { tags } from '@/lib/cache/tags';
import type { TransportAirportRow, TransportVehicleRow } from '@/lib/supabase/types';

const REVALIDATE_SECONDS = 60 * 60 * 24 * 30; // 30 days

async function _getAirports(): Promise<TransportAirportRow[]> {
  const supabase = createAnonClient();

  const { data, error } = await supabase
    .from('transport_airports')
    .select('*')
    .order('sort_order');

  if (error) throw error;

  return data ?? [];
}

async function _getVehicles(): Promise<TransportVehicleRow[]> {
  const supabase = createAnonClient();

  const { data, error } = await supabase
    .from('transport_vehicles')
    .select('*')
    .order('sort_order');

  if (error) throw error;

  return (data ?? []) as TransportVehicleRow[];
}

export async function getAirports(): Promise<TransportAirportRow[]> {
  try {
    return await unstable_cache(
      _getAirports,
      ['transport:airports'],
      { tags: [tags.transport.airports()], revalidate: REVALIDATE_SECONDS },
    )();
  } catch (error) {
    console.error('[db/transport] getAirports:', error);
    return [];
  }
}

export async function getVehicles(): Promise<TransportVehicleRow[]> {
  try {
    return await unstable_cache(
      _getVehicles,
      ['transport:vehicles'],
      { tags: [tags.transport.vehicles()], revalidate: REVALIDATE_SECONDS },
    )();
  } catch (error) {
    console.error('[db/transport] getVehicles:', error);
    return [];
  }
}

/**
 * Uncached reads for the admin editor. Saving an empty list there deletes rows,
 * so a failed query must throw rather than look like an empty fleet.
 */
export async function getAirportsStrict(): Promise<TransportAirportRow[]> {
  const { data, error } = await createServiceClient()
    .from('transport_airports')
    .select('*')
    .order('sort_order');
  if (error) throw error;
  return data ?? [];
}

export async function getVehiclesStrict(): Promise<TransportVehicleRow[]> {
  const { data, error } = await createServiceClient()
    .from('transport_vehicles')
    .select('*')
    .order('sort_order');
  if (error) throw error;
  return (data ?? []) as TransportVehicleRow[];
}
