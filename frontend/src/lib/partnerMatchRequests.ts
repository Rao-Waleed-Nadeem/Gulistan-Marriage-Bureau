/**
 * Partner Cross-Match Request Client Boundary — GMB-EMM (EMM-041)
 *
 * Security & business invariants:
 * 1. Backed strictly by submit_external_match_request, get_my_external_match_requests,
 *    and withdraw_my_external_match_request RPCs (Migration 00044).
 * 2. Never calls staff-only match_decisions or share_grants RPCs.
 * 3. Validates active session, canonical UUIDs, distinct pair (no self-pair),
 *    and bounded note (<= 1000 chars). Backend enforces full ownership/consent rules.
 */

import { AuthSession, validateSession } from './auth';
import { getClientConfig } from './config';
import { getSupabaseClient } from './supabaseClient';

export interface PartnerMatchRequestItem {
  id: string;
  referenceCode: string;
  ownProfileRef: string;
  networkProfileRef: string;
  networkSourceLabel: 'Gulistan Network Profile';
  status: string;
  safeFeedback: string | null;
  submittedAt: string;
  updatedAt: string;
}

export interface SubmitMatchRequestResult {
  id: string;
  referenceCode: string;
  status: string;
  submittedAt: string;
  duplicate: boolean;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(id: string): boolean {
  return UUID_REGEX.test((id || '').trim());
}

export function validateMatchRequestInput(
  ownProfileId: string,
  networkProfileId: string,
  requesterNote?: string
): { valid: boolean; error?: string } {
  if (!isValidUuid(ownProfileId) || !isValidUuid(networkProfileId)) {
    return { valid: false, error: 'INVALID_INPUT: Both profile IDs must be valid UUIDs.' };
  }
  if (ownProfileId.trim().toLowerCase() === networkProfileId.trim().toLowerCase()) {
    return { valid: false, error: 'SELF_PAIR_NOT_ALLOWED: Cannot pair a profile with itself.' };
  }
  if (requesterNote && requesterNote.trim().length > 1000) {
    return { valid: false, error: 'INVALID_INPUT: Note must be at most 1000 characters.' };
  }
  return { valid: true };
}

export async function submitPartnerMatchRequest(
  session: AuthSession | null,
  input: {
    partnerOwnedProfileId: string;
    networkProfileId: string;
    requesterNote?: string;
    idempotencyKey?: string;
  }
): Promise<SubmitMatchRequestResult> {
  const validation = validateSession(session);
  if (!validation.valid || !session?.user) {
    throw new Error('UNAUTHENTICATED: Active authenticated session required.');
  }

  const check = validateMatchRequestInput(
    input.partnerOwnedProfileId,
    input.networkProfileId,
    input.requesterNote
  );
  if (!check.valid) {
    throw new Error(check.error);
  }

  const config = getClientConfig();
  if (config.mode !== 'backend') {
    throw new Error('BACKEND_NOT_CONFIGURED: Submitting match requests requires backend mode.');
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }

  const { data, error } = await client.rpc('submit_external_match_request', {
    p_partner_owned_profile_id: input.partnerOwnedProfileId.trim(),
    p_network_profile_id: input.networkProfileId.trim(),
    p_requester_note: input.requesterNote?.trim() || null,
    p_idempotency_key: input.idempotencyKey?.trim() || null,
  });

  if (error || !data) {
    throw new Error(`MATCH_REQUEST_SUBMIT_FAILED: ${error?.message || 'Unknown error'}`);
  }

  const row = data as {
    id: string;
    reference_code: string;
    status: string;
    submitted_at: string;
    duplicate?: boolean;
  };

  return {
    id: row.id,
    referenceCode: row.reference_code,
    status: row.status,
    submittedAt: row.submitted_at,
    duplicate: Boolean(row.duplicate),
  };
}

export async function getMyPartnerMatchRequests(
  session: AuthSession | null,
  options: { limit?: number; offset?: number } = {}
): Promise<PartnerMatchRequestItem[]> {
  const validation = validateSession(session);
  if (!validation.valid || !session?.user) {
    throw new Error('UNAUTHENTICATED: Active authenticated session required.');
  }

  const limit = Math.min(Math.max(Math.floor(options.limit ?? 20), 1), 100);
  const offset = Math.max(Math.floor(options.offset ?? 0), 0);

  const config = getClientConfig();
  if (config.mode !== 'backend') {
    return [];
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }

  const { data, error } = await client.rpc('get_my_external_match_requests', {
    p_limit: limit,
    p_offset: offset,
  });

  if (error) {
    throw new Error(`MATCH_REQUESTS_FETCH_FAILED: ${error.message}`);
  }

  const payload = data as { items?: Array<Record<string, unknown>> } | null;
  const rows = Array.isArray(payload?.items) ? payload.items : [];

  return rows.map((r) => ({
    id: String(r.id),
    referenceCode: String(r.reference_code),
    ownProfileRef: String(r.own_profile_ref),
    networkProfileRef: String(r.network_profile_ref),
    networkSourceLabel: 'Gulistan Network Profile',
    status: String(r.status),
    safeFeedback: r.safe_feedback ? String(r.safe_feedback) : null,
    submittedAt: String(r.submitted_at),
    updatedAt: String(r.updated_at),
  }));
}

export async function withdrawMyPartnerMatchRequest(
  session: AuthSession | null,
  requestId: string
): Promise<{ id: string; referenceCode: string; status: string }> {
  const validation = validateSession(session);
  if (!validation.valid || !session?.user) {
    throw new Error('UNAUTHENTICATED: Active authenticated session required.');
  }

  if (!isValidUuid(requestId)) {
    throw new Error('INVALID_INPUT: requestId must be a valid UUID.');
  }

  const config = getClientConfig();
  if (config.mode !== 'backend') {
    throw new Error('BACKEND_NOT_CONFIGURED: Withdrawing match requests requires backend mode.');
  }

  const client = getSupabaseClient();
  if (!client) {
    throw new Error('BACKEND_NOT_CONFIGURED');
  }

  const { data, error } = await client.rpc('withdraw_my_external_match_request', {
    p_request_id: requestId.trim(),
  });

  if (error || !data) {
    throw new Error(`MATCH_REQUEST_WITHDRAW_FAILED: ${error?.message || 'Unknown error'}`);
  }

  const row = data as { id: string; reference_code: string; status: string };
  return {
    id: row.id,
    referenceCode: row.reference_code,
    status: row.status,
  };
}
