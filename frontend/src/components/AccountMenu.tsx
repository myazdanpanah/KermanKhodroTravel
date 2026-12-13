/**
 * Toolbar account: the button *is* the avatar, and its menu carries the two
 * things an account needs — user settings and signing out. Tapping works the
 * same on a phone and with a mouse on a desktop.
 */
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Settings2 } from 'lucide-react'
import { Button, Glass } from 'glisse'
import { useAuthStore } from '../store/authStore'
import UserAvatar from './UserAvatar'
import { Button as KitButton } from './ui'

export default function AccountMenu({ onLogout }: { onLogout: () => void }) {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  const displayName =
    [user?.first_name, user?.last_name].filter(Boolean).join(' ') || user?.username || 'کاربر'

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const go = (path: string) => {
    setOpen(false)
    navigate(path)
  }

  return (
    <div ref={wrapRef} className="relative flex items-center">
      <Button
        size="md"
        aria-label={`حساب کاربری ${displayName}`}
        aria-haspopup="menu"
        aria-expanded={open}
        title={`${displayName} — تنظیمات حساب کاربری`}
        onClick={() => setOpen((value) => !value)}
        icon={<UserAvatar src={user?.avatar_url} name={displayName} className="h-7 w-7 text-[11px]" />}
      />

      {open && (
        <Glass
          role="menu"
          variant="regular"
          className="nx-glass-menu absolute left-0 top-full z-50 mt-2 w-64 max-w-[calc(100vw-1.5rem)]"
          style={{ borderRadius: 20, padding: 6 }}
        >
          <div className="mb-1 border-b border-nx-border/70 px-3 pb-2.5 pt-1.5 dark:border-nx-navy-border">
            <p className="truncate text-sm font-semibold text-nx-navy dark:text-white">{displayName}</p>
            <p className="mt-0.5 truncate text-xs text-nx-muted dark:text-nx-mist" dir="ltr">
              {user?.email || user?.username || '—'}
            </p>
          </div>
          <KitButton
            variant="ghost"
            size="md"
            icon={Settings2}
            className="min-h-11 w-full justify-start gap-2.5 text-sm"
            onClick={() => go('/erp/profile')}
          >
            تنظیمات حساب کاربری
          </KitButton>
          <KitButton
            variant="ghost"
            size="md"
            icon={LogOut}
            className="min-h-11 w-full justify-start gap-2.5 text-sm text-nx-danger-600 dark:text-nx-danger-300"
            onClick={() => {
              setOpen(false)
              onLogout()
            }}
          >
            خروج از حساب کاربری
          </KitButton>
        </Glass>
      )}
    </div>
  )
}
