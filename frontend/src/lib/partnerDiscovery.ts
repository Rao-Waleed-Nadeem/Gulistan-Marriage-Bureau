/**
 * Partner Discovery Client Boundary — GMB-EMM (EMM-032)
 *
 * Security & privacy invariants (Owner Decision 9.7 #3/#4, OPEN-016):
 * 1. Calls dedicated allowlisted RPC `search_partner_discovery_profiles` (Migration 00043).
 * 2. Never calls or widens staff-only `search_profiles_paginated`.
 * 3. Returns ONLY the approved safe field allowlist with neutral source label
 *    `Gulistan Network Profile` (no names, phones, emails, addresses, photos,
 *    income, family details, internal notes, or source partner identity).
 * 4. Strictly zero offline/browser storage caching (no localStorage/sessionStorage/IndexedDB).
 * 5. Fails closed when authenticated session is missing or expired.
 */

import { AuthSession, validateSession } from './auth';
import { getClientConfig } from './config';
import { getSupabaseClient } from './supabaseClient';

export interface PartnerDiscoveryProfile {
  id: string;
  referenceCode: string;
  gender: 'male' | 'female';
  age: number;
  maritalStatus: string;
  currentCity: string;
  educationLevel: string;
  occupation: string;
  sourceLabel: 'Gulistan Network Profile';
}

export interface PartnerDiscoveryFilters {
  gender?: 'male' | 'female' | '';
  city?: string;
  minAge?: number;
  maxAge?: number;
  maritalStatus?: string;
  educationLevel?: string;
  limit?: number;
  offset?: number;
}

export interface PartnerDiscoveryPage {
  items: PartnerDiscoveryProfile[];
  totalCount: number;
  limit: number;
  offset: number;
  hasMore: boolean;
}

export function clampDiscoveryLimit(limit?: number): number {
  const n = typeof limit === 'number' && Number.isFinite(limit) ? Math.floor(limit) : 20;
  return Math.min(Math.max(n, 1), 50);
}

interface RawDiscoveryRow {
  id: string;
  reference_code: string;
  gender: 'male' | 'female';
  age: number;
  marital_status: string;
  current_city: string;
  education_level: string;
  occupation: string;
  source_label?: string;
}

interface RawDiscoveryPage {
  items: RawDiscoveryRow[];
  total_count: number;
  limit: number;
  offset: number;
  has_more: boolean;
}

/**
 * Explicitly projects ONLY the owner-approved allowlist — strips any unexpected keys.
 */
export function sanitizeDiscoveryItem(raw: RawDiscoveryRow): PartnerDiscoveryProfile {
  return {
    id: String(raw.id),
    referenceCode: String(raw.reference_code),
    gender: raw.gender === 'female' ? 'female' : 'male',
    age: Number(raw.age),
    maritalStatus: String(raw.marital_status),
    currentCity: String(raw.current_city),
    educationLevel: String(raw.education_level),
    occupation: String(raw.occupation),
    sourceLabel: 'Gulistan Network Profile',
  };
}

export async function searchPartnerDiscoveryProfiles(
  session: AuthSession | null,
  filters: PartnerDiscoveryFilters = {}
): Promise<PartnerDiscoveryPage> {
  const validation = validateSession(session);
  if (!validation.valid || !session?.user) {
    throw new Error('UNAUTHENTICATED: Active authenticated session required for partner discovery.');
  }

  const limit = clampDiscoveryLimit(filters.limit);
  const offset = Math.max(Math.floor(filters.offset ?? 0), 0);

  const config = getClientConfig();
  if (config.mode !== 'backend') {
    return {
      items: [],
      totalCount: 0,
      limit,
      offset,
      hasMore: false,
    };
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }

  const { data, error } = await client.rpc('search_partner_discovery_profiles', {
    p_gender: filters.gender || null,
    p_city: filters.city?.trim() || null,
    p_min_age: typeof filters.minAge === 'number' ? filters.minAge : null,
    p_max_age: typeof filters.maxAge === 'number' ? filters.maxAge : null,
    p_marital_status: filters.maritalStatus || null,
    p_education_level: filters.educationLevel?.trim() || null,
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    throw new Error(`DISCOVERY_SEARCH_FAILED: ${error.message}`);
  }

  const payload = data as RawDiscoveryPage | null;
  const rows = Array.isArray(payload?.items) ? payload.items : [];

  return {
    items: rows.map(sanitizeDiscoveryItem),
    totalCount: Number(payload?.total_count ?? 0),
    limit: Number(payload?.limit ?? limit),
    offset: Number(payload?.offset ?? offset),
    hasMore: Boolean(payload?.has_more),
  };
}
