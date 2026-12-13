import { useState, useEffect, useCallback, useRef, createContext, useContext } from 'react'
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react'

interface Toast {
  id: string
  message: string
  type: 'success' | 'error' | 'info'
}

interface ToastContextType {
  toast: (message: string, type?: 'success' | 'error' | 'info') => void
}

const ToastContext = createContext<ToastContextType>({ toast: () => {} })

export function useToast() {
  return useContext(ToastContext)
}

type PopoverLayer = HTMLDivElement & {
  showPopover?: () => void
  hidePopover?: () => void
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map())
  const layerRef = useRef<HTMLDivElement>(null)

  const removeToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id)
    if (timer) {
      clearTimeout(timer)
      timersRef.current.delete(id)
    }
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const toast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'error') => {
    const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    setToasts((prev) => [...prev, { id, message, type }])
    // Auto-dismiss after 4 seconds per toast
    const timer = setTimeout(() => removeToast(id), 4000)
    timersRef.current.set(id, timer)
  }, [removeToast])

  // Cleanup all timers on unmount
  useEffect(() => {
    return () => {
      timersRef.current.forEach((timer) => clearTimeout(timer))
      timersRef.current.clear()
    }
  }, [])

  // An error must stay readable while a dialog is open. Glisse's Modal is a
  // native <dialog> in the top layer, so a plain fixed layer sits behind its
  // scrim and gets dimmed and blurred. The toast stack is a popover, which is
  // painted in the same top layer, so it shows over the dialog.
  useEffect(() => {
    const el = layerRef.current as PopoverLayer | null
    if (!el) return
    if (!el.showPopover) {
      // No popover support: no attribute, so the plain fixed layer still shows.
      el.removeAttribute('popover')
      return
    }
    if (toasts.length > 0) {
      if (!el.hasAttribute('popover')) el.setAttribute('popover', 'manual')
      if (!el.matches(':popover-open')) el.showPopover()
    } else if (el.hasAttribute('popover') && el.matches(':popover-open')) {
      el.hidePopover?.()
    }
  }, [toasts.length])

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      {/* Toast stack — clears the quick-add (+ / chat) buttons in the corner */}
      <div ref={layerRef} className="nx-toast-layer" dir="rtl">
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.type === 'error' ? 'alert' : 'status'}
            className={`flex items-center gap-2 px-4 py-3 rounded-xl shadow-lg text-sm font-medium text-white animate-slide-in ${
              t.type === 'error' ? 'bg-nx-danger-600' : t.type === 'success' ? 'bg-nx-teal-ink' : 'bg-nx-blue'
            }`}
          >
            {t.type === 'error' && <AlertCircle className="w-4 h-4 flex-shrink-0" />}
            {t.type === 'success' && <CheckCircle className="w-4 h-4 flex-shrink-0" />}
            {t.type === 'info' && <Info className="w-4 h-4 flex-shrink-0" />}
            <span className="flex-1">{t.message}</span>
            <button
              type="button"
              onClick={() => removeToast(t.id)}
              aria-label="بستن پیام"
              className="p-0.5 hover:opacity-70 flex-shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}
