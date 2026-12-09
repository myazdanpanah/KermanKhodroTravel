/**
 * The one confirmation dialog of the system.
 *
 * Two ways in, one look:
 *   • `ConfirmDialog` — declarative, for a screen that already tracks the
 *     pending item in state.
 *   • `confirmAction({ message })` — an imperative `window.confirm` stand-in
 *     that resolves to true/false, for the dozens of delete handlers that just
 *     need a yes/no before calling the API.
 *
 * `confirmWithNote` is the same dialog with one small text field (an optional
 * "why" for the action). It resolves to `{ ok, value }` so the caller can send
 * the typed note along with the request.
 *
 * Both render a Glisse Modal portalled to the body, so the backdrop dims the
 * whole page instead of the card the button sits in. `ConfirmHost` is mounted
 * once in `main.tsx` and serves every `confirmAction` call.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { create } from 'zustand'
import { Modal } from 'glisse'
import { Button } from './ui'

export interface ConfirmInputOptions {
  /** Small caption above the field; keep it a noun phrase. */
  label?: string
  placeholder?: string
  defaultValue?: string
}

export interface ConfirmActionOptions {
  /** Defaults to «تأیید حذف». */
  title?: string
  message: ReactNode
  /** Defaults to «حذف». */
  confirmText?: string
  /** Defaults to «انصراف». */
  cancelText?: string
  /** `danger` paints the confirm button red; `primary` uses the accent. */
  tone?: 'danger' | 'primary'
  /** Adds a single-line text field; its text comes back in `value`. */
  input?: ConfirmInputOptions
}

export interface ConfirmResult {
  ok: boolean
  value: string
}

interface ConfirmRequest {
  id: number
  options: ConfirmActionOptions
  resolve: (result: ConfirmResult) => void
}

interface ConfirmStore {
  queue: ConfirmRequest[]
  request: (options: ConfirmActionOptions) => Promise<ConfirmResult>
  /** Settles only if `id` is still the request at the head of the queue. */
  settle: (id: number, ok: boolean, value?: string) => void
}

let nextId = 1

const useConfirmStore = create<ConfirmStore>((set, get) => ({
  queue: [],
  request: (options) =>
    new Promise<ConfirmResult>((resolve) => {
      set((state) => ({ queue: [...state.queue, { id: nextId++, options, resolve }] }))
    }),
  settle: (id, ok, value = '') => {
    const [top, ...rest] = get().queue
    // A second click (or Escape right after a click) carries the id of a
    // request that is already gone; acting on it would answer the *next*
    // queued confirmation instead, so stale settles are dropped.
    if (!top || top.id !== id) return
    set({ queue: rest })
    top.resolve({ ok, value })
  },
}))

/** Ask for a yes/no before a destructive action; resolves to the answer. */
export function confirmAction(options: ConfirmActionOptions): Promise<boolean> {
  return useConfirmStore.getState().request(options).then((result) => result.ok)
}

/** Ask a yes/no and, when `input` is given, collect one line of text too. */
export function confirmWithNote(options: ConfirmActionOptions): Promise<ConfirmResult> {
  return useConfirmStore.getState().request(options)
}

export interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onConfirm: (value: string) => void
  title?: string
  confirmText?: string
  cancelText?: string
  tone?: 'danger' | 'primary'
  /** Disables both buttons while the API call runs. */
  busy?: boolean
  input?: ConfirmInputOptions
  children: ReactNode
}

export function ConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
  title = 'تأیید حذف',
  confirmText = 'حذف',
  cancelText = 'انصراف',
  tone = 'danger',
  busy = false,
  input,
  children,
}: ConfirmDialogProps) {
  // A synchronous latch: state-based `busy` only reaches the button on the next
  // render, so three fast presses would otherwise all call the handler. The
  // latch clears when the dialog closes or the caller reports it is idle again.
  const confirming = useRef(false)
  const [value, setValue] = useState(input?.defaultValue ?? '')
  useEffect(() => {
    if (!open || !busy) confirming.current = false
  }, [open, busy])
  // A new question starts with an empty (or default) field, not the text of the
  // previous one.
  useEffect(() => {
    if (open) setValue(input?.defaultValue ?? '')
  }, [open, input?.defaultValue])

  const handleConfirm = () => {
    if (busy || confirming.current) return
    confirming.current = true
    onConfirm(value.trim())
  }

  return createPortal(
    <Modal
      open={open}
      onOpenChange={(next) => {
        // While the action is in flight the dialog stays put: closing it then
        // would let a second press answer the wrong request.
        if (busy && !next) return
        onOpenChange(next)
      }}
      title={title}
      size="sm"
      className="nx-confirm-modal"
      /* No icon or close glyph: the sentence and the two buttons are enough. */
      closeButton={false}
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {cancelText}
          </Button>
          <Button
            variant={tone === 'danger' ? 'danger' : 'primary'}
            size="sm"
            loading={busy}
            onClick={handleConfirm}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      {/* Text only: these dialogs carry no icon or graphic. */}
      <div className="space-y-3 text-[13.5px] leading-6 text-black dark:text-white">
        {children}
        {input && (
          <label className="block space-y-1.5">
            {input.label && (
              <span className="block text-xs text-nx-muted dark:text-nx-mist">{input.label}</span>
            )}
            <input
              type="text"
              autoFocus
              value={value}
              onChange={(event) => setValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  handleConfirm()
                }
              }}
              placeholder={input.placeholder}
              className="w-full rounded-lg border border-nx-border bg-white px-3 py-2 text-base text-nx-navy outline-none focus:border-nx-blue dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
            />
          </label>
        )}
      </div>
    </Modal>,
    document.body
  )
}

/** Serves every queued `confirmAction` call. Mounted once, in `main.tsx`. */
export function ConfirmHost() {
  const top = useConfirmStore((state) => state.queue[0])
  const settle = useConfirmStore((state) => state.settle)

  if (!top) return null

  return (
    <ConfirmDialog
      open
      onOpenChange={(next) => {
        if (!next) settle(top.id, false)
      }}
      onConfirm={(value) => settle(top.id, true, value)}
      title={top.options.title}
      confirmText={top.options.confirmText}
      cancelText={top.options.cancelText}
      tone={top.options.tone}
      input={top.options.input}
    >
      {top.options.message}
    </ConfirmDialog>
  )
}
