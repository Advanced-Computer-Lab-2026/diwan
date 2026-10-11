import ConfirmationDialog from './confirmation-dialog.jsx';
import { useUnsavedChanges } from '../hooks/use-unsaved-changes.js';

export function UnsavedChangesGuard({ dirty, busy = false, onDiscard }) {
  const blocker = useUnsavedChanges(dirty || busy);
  return <ConfirmationDialog open={blocker.state === 'blocked'} title={busy ? 'Save in progress' : 'Discard unsaved changes?'} confirmLabel="Discard changes" tone="unsaved" busy={busy} onCancel={() => blocker.reset()} onConfirm={() => { if (busy) return; onDiscard?.(); blocker.proceed(); }}>
    <p>{busy ? 'A save is in progress. Stay on this page until it finishes. Leaving or refreshing does not cancel a request already sent to the server.' : 'Your changes have not been saved. Keep editing to retain them, or discard them and leave this page.'}</p>
  </ConfirmationDialog>;
}

export default UnsavedChangesGuard;
