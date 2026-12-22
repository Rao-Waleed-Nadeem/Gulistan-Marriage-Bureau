import type { ProfileRecord } from '../types';

export interface DisclosureDraftState {
  pendingValue: boolean | null;
  isSaving: boolean;
  error: string | null;
}

export const INITIAL_DISCLOSURE_DRAFT: DisclosureDraftState = {
  pendingValue: null,
  isSaving: false,
  error: null,
};

export function stageDisclosureChange(
  persistedValue: boolean | undefined,
  nextValue: boolean
): DisclosureDraftState {
  const current = Boolean(persistedValue);
  if (nextValue === current) {
    return INITIAL_DISCLOSURE_DRAFT;
  }
  return {
    pendingValue: nextValue,
    isSaving: false,
    error: null,
  };
}

export function cancelDisclosureChange(): DisclosureDraftState {
  return INITIAL_DISCLOSURE_DRAFT;
}

export async function commitDisclosureChange(
  profile: ProfileRecord,
  draft: DisclosureDraftState,
  persistFn: (profile: ProfileRecord, nextDisclosed: boolean) => Promise<void> | void
): Promise<{ committed: boolean; nextState: DisclosureDraftState }> {
  if (draft.isSaving || draft.pendingValue === null) {
    return { committed: false, nextState: draft };
  }

  const persisted = Boolean(profile.monthlyIncomeDisclosed);
  if (draft.pendingValue === persisted) {
    return { committed: false, nextState: INITIAL_DISCLOSURE_DRAFT };
  }

  try {
    await persistFn(profile, draft.pendingValue);
    return { committed: true, nextState: INITIAL_DISCLOSURE_DRAFT };
  } catch (err: unknown) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : 'Failed to save salary disclosure status. Please retry.';
    return {
      committed: false,
      nextState: {
        pendingValue: draft.pendingValue,
        isSaving: false,
        error: message,
      },
    };
  }
}
