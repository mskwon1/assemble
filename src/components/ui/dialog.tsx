import { createContext, useContext, useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

type DialogContextValue = {
  readonly onOpenChange: (open: boolean) => void
  readonly open: boolean
}

const DialogContext = createContext<DialogContextValue | null>(null)

type DialogContentContextValue = {
  readonly descriptionId: string
  readonly titleId: string
}

const DialogContentContext = createContext<DialogContentContextValue | null>(null)

function focusableElements(dialog: HTMLDialogElement): HTMLElement[] {
  return Array.from(dialog.querySelectorAll<HTMLElement>(
    'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
  )).filter((element) => element.tabIndex >= 0 && element.getClientRects().length > 0)
}

function useDialogContext(): DialogContextValue {
  const context = useContext(DialogContext)
  if (!context) throw new Error('Dialog parts must be rendered inside Dialog.')
  return context
}

export function Dialog({
  children,
  onOpenChange,
  open,
}: {
  readonly children: ReactNode
  readonly onOpenChange: (open: boolean) => void
  readonly open: boolean
}) {
  return <DialogContext.Provider value={{ onOpenChange, open }}>{children}</DialogContext.Provider>
}

export function DialogContent({ children, className, described = true, dismissOnBackdrop = false }: { readonly children: ReactNode; readonly className?: string; readonly described?: boolean; readonly dismissOnBackdrop?: boolean }) {
  const { onOpenChange, open } = useDialogContext()
  const descriptionId = useId()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog || !open) return
    const trigger = document.activeElement
    if (!dialog.open) dialog.showModal()
    const [firstFocusable] = focusableElements(dialog)
    ;(firstFocusable ?? dialog).focus()
    return () => {
      if (dialog.open) dialog.close()
      if (trigger instanceof HTMLElement && trigger.isConnected && document.activeElement === document.body) trigger.focus()
    }
  }, [open])

  function handleKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return

    const dialog = event.currentTarget
    const focusable = focusableElements(dialog)
    if (focusable.length === 0) {
      event.preventDefault()
      dialog.focus()
      return
    }

    const first = focusable[0]
    const last = focusable.at(-1)
    const activeElement = document.activeElement
    if (event.shiftKey && (activeElement === first || activeElement === dialog)) {
      event.preventDefault()
      last?.focus()
    } else if (!event.shiftKey && activeElement === last) {
      event.preventDefault()
      first?.focus()
    }
  }

  return (
    <DialogContentContext.Provider value={{ descriptionId, titleId }}>
      <dialog
        aria-describedby={described ? descriptionId : undefined}
        aria-labelledby={titleId}
        aria-modal="true"
        className={['dialog-popup', className].filter(Boolean).join(' ')}
        onClick={dismissOnBackdrop ? event => {
          if (event.target !== event.currentTarget) return
          const rect = event.currentTarget.getBoundingClientRect()
          if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onOpenChange(false)
        } : undefined}
        onCancel={(event) => { event.preventDefault(); onOpenChange(false) }}
        onKeyDown={handleKeyDown}
        ref={dialogRef}
        tabIndex={-1}
      >
        {children}
      </dialog>
    </DialogContentContext.Provider>
  )
}

export function DialogClose({ children, className }: { readonly children: ReactNode; readonly className: string }) {
  const { onOpenChange } = useDialogContext()
  return <button className={className} onClick={() => onOpenChange(false)} type="button">{children}</button>
}

export function DialogTitle({ children, className }: { readonly children: ReactNode; readonly className: string }) {
  const context = useContext(DialogContentContext)
  if (!context) throw new Error('DialogTitle must be rendered inside DialogContent.')
  return <h2 className={className} id={context.titleId}>{children}</h2>
}

export function DialogDescription({ children, className }: { readonly children: ReactNode; readonly className: string }) {
  const context = useContext(DialogContentContext)
  if (!context) throw new Error('DialogDescription must be rendered inside DialogContent.')
  return <p className={className} id={context.descriptionId}>{children}</p>
}
