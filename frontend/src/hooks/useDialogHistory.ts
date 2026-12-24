import { useEffect, useRef } from 'react';

/**
 * Integrates a modal/dialog or sub-view with the browser's Back button.
 * - When opened, pushes a history state entry with a unique dialog token.
 * - When the user presses browser Back, the dialog closes cleanly without
 *   navigating away from the underlying page.
 * - When closed via a UI button (Cancel / X / Save), pops the synthetic
 *   history entry if it is still on top so history stays clean.
 */
export function useDialogHistory(
  isOpen: boolean,
  dialogKey: string,
  onClose: () => void
): void {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const pushedEntryIdRef = useRef<string | null>(null);
  const closedByPopStateRef = useRef(false);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const entryId = `${dialogKey}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const baseState =
      window.history.state && typeof window.history.state === 'object'
        ? window.history.state
        : {};

    window.history.pushState({ ...baseState, __gulistanDialog: entryId }, '');
    pushedEntryIdRef.current = entryId;
    closedByPopStateRef.current = false;

    const handlePopState = () => {
      if (
        pushedEntryIdRef.current === entryId &&
        window.history.state?.__gulistanDialog !== entryId
      ) {
        pushedEntryIdRef.current = null;
        closedByPopStateRef.current = true;
        onCloseRef.current();
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      if (pushedEntryIdRef.current === entryId && !closedByPopStateRef.current) {
        pushedEntryIdRef.current = null;
        if (window.history.state?.__gulistanDialog === entryId) {
          window.history.back();
        }
      }
    };
  }, [isOpen, dialogKey]);
}
