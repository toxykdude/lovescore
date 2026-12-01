import { useT } from '../../i18n'
import { Sheet } from './Sheet'
import { Button } from './Button'

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger,
  onConfirm,
  onClose,
}: {
  open: boolean
  title: string
  message: string
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  onConfirm: () => void
  onClose: () => void
}) {
  const { t } = useT()
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={title}
      describedBy="confirm-message"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>
            {confirmLabel ?? t('common.confirm')}
          </Button>
        </>
      }
    >
      <p id="confirm-message" className="text-[15px] leading-relaxed text-muted">
        {message}
      </p>
    </Sheet>
  )
}
