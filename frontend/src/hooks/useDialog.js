import { createContext, useContext } from 'react'

// Provided by components/DialogProvider.jsx. Replaces the browser's confirm() and alert() popups:
//   if (!(await confirm({ title, message, confirmLabel, danger }))) return
//   await alert({ title, message })
export const DialogContext = createContext(null)

export function useDialog() {
  const dialog = useContext(DialogContext)
  // Without a provider (for example a component rendered on its own) fall back to the browser popups.
  return dialog || {
    confirm: async ({ title, message }) => window.confirm([title, message].filter(Boolean).join('\n\n')),
    alert: async ({ title, message }) => window.alert([title, message].filter(Boolean).join('\n\n')),
  }
}
