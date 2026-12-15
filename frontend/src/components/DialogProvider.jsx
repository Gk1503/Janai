import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, CircleAlert } from 'lucide-react'
import { DialogContext } from '../hooks/useDialog'
import { Modal } from './UI'

export function DialogProvider({ children }) {
  const [dialog, setDialog] = useState(null)
  const resolver = useRef(null)

  const open = useCallback((options) => new Promise((resolve) => {
    resolver.current?.(false) // a second dialog while one is open cancels the first
    resolver.current = resolve
    setDialog(options)
  }), [])
  const close = useCallback((result) => {
    resolver.current?.(result)
    resolver.current = null
    setDialog(null)
  }, [])

  const api = useMemo(() => ({
    confirm: (options) => open({ ...options, kind: 'confirm' }),
    alert: (options) => open({ ...options, kind: 'alert' }),
  }), [open])

  // Escape closes only this dialog, not a form modal that is open underneath it.
  useEffect(() => {
    if (!dialog) return undefined
    function onKeyDown(event) {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      close(false)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [dialog, close])

  const isConfirm = dialog?.kind === 'confirm'
  return <DialogContext.Provider value={api}>
    {children}
    {dialog && <Modal title={dialog.title || (isConfirm ? 'Are you sure?' : 'Something went wrong')} onClose={() => close(false)}>
      <div className="app-dialog-body">
        <span className={`app-dialog-icon${dialog.danger || !isConfirm ? ' is-danger' : ''}`}>{isConfirm ? <AlertTriangle size={20} /> : <CircleAlert size={20} />}</span>
        <div>{String(dialog.message || '').split('\n\n').map((paragraph) => <p key={paragraph} className="adm-modal-text">{paragraph}</p>)}</div>
      </div>
      <div className="adm-modal-foot">
        {isConfirm && <button type="button" className="button button-outline" autoFocus={Boolean(dialog.danger)} onClick={() => close(false)}>{dialog.cancelLabel || 'Cancel'}</button>}
        <button type="button" className={`button ${dialog.danger ? 'button-danger' : 'button-primary'}`} autoFocus={!dialog.danger} onClick={() => close(true)}>{dialog.confirmLabel || (isConfirm ? 'Confirm' : 'OK')}</button>
      </div>
    </Modal>}
  </DialogContext.Provider>
}
