import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';

let openDialog = null;

// Pengganti window.confirm: `if (!(await confirmAction({ title, message }))) return;`
export const confirmAction = (options) => new Promise((resolve) => openDialog({ ...options, resolve }));

// Dipasang sekali di main.jsx.
export function ConfirmHost() {
  const [request, setRequest] = useState(null);

  useEffect(() => {
    openDialog = setRequest;
    return () => { openDialog = null; };
  }, []);

  const answer = (value) => {
    request?.resolve(value);
    setRequest(null);
  };

  return (
    <Modal isOpen={Boolean(request)} onClose={() => answer(false)} title={request?.title} size="sm" showCloseButton={false}>
      <p className="text-sm leading-relaxed text-ink-muted">{request?.message}</p>
      <div className="mt-5 flex justify-end gap-2.5">
        <Button variant="outline" onClick={() => answer(false)}>Batal</Button>
        <Button variant={request?.variant} onClick={() => answer(true)}>{request?.confirmLabel || 'Lanjutkan'}</Button>
      </div>
    </Modal>
  );
}
