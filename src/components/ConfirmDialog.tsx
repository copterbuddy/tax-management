import { useRef } from 'react';
import { BaseDialog } from './BaseDialog';

interface ConfirmDialogProps {
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  danger?: boolean;
}

export function ConfirmDialog({
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  danger = false,
}: ConfirmDialogProps) {
  const confirmedRef = useRef(false);

  const handleConfirm = () => {
    if (confirmedRef.current) return;
    confirmedRef.current = true;
    onConfirm();
  };

  return (
    <BaseDialog
      open={true}
      onClose={onCancel}
      title={message}
      role="alertdialog"
      size="sm"
      hideCloseButton
      overlayClassName="dialog-nested"
    >
      <div className="trade-form">
        <div className="form-actions" style={{ borderTop: 'none', paddingTop: 0 }}>
          <button type="button" className="btn btn-secondary" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
            onClick={handleConfirm}
            autoFocus
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </BaseDialog>
  );
}
