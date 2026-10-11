import { useEffect, useId, useRef, useState } from 'react';

export function ConfirmationDialog({ open, title, children, confirmLabel, onConfirm, onCancel, busy = false, error = null, tone = 'danger' }) {
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const pendingRef = useRef(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState(null);
  const id = useId();
  const locked = busy || pending;
  const canCancel = !pending && (!busy || tone === 'unsaved');

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    const previousFocus = document.activeElement;
    setFailure(null);
    dialog.showModal();
    cancelRef.current.focus();
    return () => {
      dialog.close();
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);

  async function confirm() {
    if (busy || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setFailure(null);
    try { await onConfirm(); }
    catch (cause) { setFailure(cause.message || 'The action could not be completed. Please try again.'); }
    finally { pendingRef.current = false; setPending(false); }
  }

  return <dialog ref={dialogRef} className="confirmation-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-body`} aria-busy={locked} onCancel={(event) => { event.preventDefault(); if (canCancel && !pendingRef.current) onCancel(); }}>
    <h2 id={`${id}-title`}>{title}</h2>
    <div id={`${id}-body`} className="confirmation-dialog-body">{children}</div>
    {(error || failure) && <div className="form-error" role="alert">{error || failure}</div>}
    <div className="confirmation-dialog-actions">
      <button ref={cancelRef} className="button button-secondary" type="button" disabled={!canCancel} onClick={() => { if (!pendingRef.current) onCancel(); }}> {tone === 'unsaved' ? 'Keep editing' : 'Cancel'}</button>
      {!(tone === 'unsaved' && busy) && <button className={`button ${tone === 'danger' ? 'button-danger' : 'button-primary'}`} type="button" disabled={locked} onClick={confirm}>{locked ? 'Please wait...' : confirmLabel}</button>}
    </div>
  </dialog>;
}

export default ConfirmationDialog;
