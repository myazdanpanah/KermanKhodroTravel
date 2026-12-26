import { useState, useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate, Link } from 'react-router-dom'
import { Bell, Check, CheckCheck, X, Trash2, ExternalLink } from 'lucide-react'
import api from '../api/client'
import { useToast } from './Toast'
import { playOfficeChime } from '../utils/sound'
import { dedupeGet } from '../lib/apiCache'
import { resolveNotificationRoute } from '../utils/notificationNavigation'
import MorphReveal from './MorphReveal'
import { Button } from 'glisse'
import useMediaQuery from '../lib/useMediaQuery'

function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false
  const standalone = window.matchMedia('(display-mode: standalone)').matches
  return standalone || (navigator as Navigator & { standalone?: boolean }).standalone === true
}

interface Notification {
  id: number
  type: string
  title: string
  message: string
  target_type: string
  target_id: string
  is_read: boolean
  created_at: string
}

export default function NotificationBell() {
  const [notifications, setNotifications] = useState<Notification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const { toast } = useToast()
  const navigate = useNavigate()
  const compactViewport = useMediaQuery('(max-width: 639px)')
  const directToHistory = compactViewport || isStandalonePwa()
  const ref = useRef<HTMLDivElement>(null)
  const panelWrapRef = useRef<HTMLDivElement>(null)
  const prevUnreadRef = useRef<number | null>(null)
  const baseTitleRef = useRef<string>(typeof document !== 'undefined' ? document.title.replace(/^\([۰-۹0-9]+\)\s*/, '') : '')

  useEffect(() => {
    fetchNotifications()
    // Poll every 25s
    const interval = setInterval(fetchNotifications, 25000)
    return () => clearInterval(interval)
  }, [])

  // Periodic reminder chime (every 90s) while unread notifications exist, plus tab title indicator
  useEffect(() => {
    if (typeof document !== 'undefined') {
      const cleanTitle = baseTitleRef.current || document.title.replace(/^\([۰-۹0-9]+\)\s*/, '')
      baseTitleRef.current = cleanTitle
      if (unreadCount > 0) {
        document.title = `(${unreadCount.toLocaleString('fa-IR')}) ${cleanTitle}`
      } else {
        document.title = cleanTitle
      }
    }

    if (unreadCount <= 0) return
    const reminderInterval = setInterval(() => {
      playOfficeChime()
    }, 90000)
    return () => clearInterval(reminderInterval)
  }, [unreadCount])

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      const target = e.target as Node
      // The panel lives in a portal, so it is not inside the trigger's subtree.
      if (ref.current?.contains(target) || panelWrapRef.current?.contains(target)) return
      setOpen(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const fetchNotifications = async () => {
    try {
      const res = await dedupeGet('dashboards/notifications', () => api.get('/dashboards/notifications/'))
      const list = res.data.notifications || []
      const newCount = res.data.unread_count || 0

      // Play soft chime if new unread notification arrived or on initial load with unread items
      if (
        (prevUnreadRef.current !== null && newCount > prevUnreadRef.current) ||
        (prevUnreadRef.current === null && newCount > 0)
      ) {
        playOfficeChime()
      }
      prevUnreadRef.current = newCount

      setNotifications(list)
      setUnreadCount(newCount)
    } catch {
      // ignore
    }
  }

  const markAsRead = async (id: number) => {
    try {
      await api.post(`/dashboards/notifications/${id}/read/`)
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      )
      setUnreadCount((prev) => {
        const next = Math.max(0, prev - 1)
        prevUnreadRef.current = next
        return next
      })
    } catch {
      toast('خطا در علامت‌گذاری', 'error')
    }
  }

  // Marking read is a side effect of opening; navigation must happen even if
  // the request fails, and target route is resolved via unified resolver.
  const openNotification = (notification: Notification) => {
    if (!notification.is_read) void markAsRead(notification.id)
    setOpen(false)
    const route = resolveNotificationRoute(notification)
    if (route) {
      navigate({
        pathname: route.pathname,
        search: route.search ? `?${route.search}` : undefined,
      })
    }
  }

  const markAllAsRead = async () => {
    try {
      await api.post('/dashboards/notifications/read-all/')
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
      setUnreadCount(0)
      prevUnreadRef.current = 0
      toast('همه اعلان‌ها خوانده شد', 'success')
    } catch {
      toast('خطا در علامت‌گذاری', 'error')
    }
  }

  const clearReadNotifications = async () => {
    try {
      const res = await api.post('/dashboards/notifications/clear-read/')
      setNotifications((prev) => prev.filter((n) => !n.is_read))
      toast(res.data?.detail || 'اعلان‌های خوانده‌شده پاک‌سازی شدند', 'success')
    } catch {
      toast('خطا در پاک‌سازی اعلان‌ها', 'error')
    }
  }

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'assignment_new': return '📋'
      case 'assignment_updated': return '✏️'
      case 'assignment_removed': return '🗑️'
      default: return '🔔'
    }
  }

  const timeAgo = (dateStr: string) => {
    const now = Date.now()
    const then = new Date(dateStr).getTime()
    const diff = Math.floor((now - then) / 1000)
    if (diff < 60) return 'همین الان'
    if (diff < 3600) return `${Math.floor(diff / 60)} دقیقه پیش`
    if (diff < 86400) return `${Math.floor(diff / 3600)} ساعت پیش`
    return `${Math.floor(diff / 86400)} روز پیش`
  }

  // The dropdown grows out of the bell and collapses back into it.
  const bellRef = useRef<HTMLButtonElement>(null)

  // The bar is frosted, and a backdrop-filter turns its box into the containing
  // block (and backdrop root) of everything inside it. A panel left in place
  // would therefore be clipped to the bar and would have no page behind it to
  // blur, so it is mounted on body and parked under the bell by measurement.
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(null)
  const place = () => {
    const bell = bellRef.current?.getBoundingClientRect()
    if (!bell) return
    const header = document.querySelector('header')?.getBoundingClientRect()
    const vw = window.innerWidth
    const mobile = vw < 640
    const width = mobile ? vw - 32 : 384
    const top = mobile
      ? Math.max(bell.bottom + 8, (header?.bottom ?? 0) + 6)
      : bell.bottom + 10
    const left = mobile ? 16 : Math.max(8, Math.min(bell.left, vw - width - 8))
    setPos({ top: Math.round(top), left: Math.round(left), width })
  }

  // Placed once while closed: the panel is then already mounted, so opening it
  // animates out of the bell instead of mounting in its final spot.
  useEffect(() => {
    place()
  }, [])

  useEffect(() => {
    if (!open) return
    const follow = () => place()
    window.addEventListener('resize', follow)
    window.addEventListener('scroll', follow, true)
    return () => {
      window.removeEventListener('resize', follow)
      window.removeEventListener('scroll', follow, true)
    }
  }, [open])

  const toggle = () => {
    // On a phone or in the installed PWA, open the full history page instead
    // of the desktop dropdown panel.
    if (directToHistory) {
      setOpen(false)
      navigate('/erp/notifications')
      return
    }
    const next = !open
    // Placed before the panel mounts, so it morphs from its real resting spot.
    if (next) place()
    setOpen(next)
    if (next) {
      setLoading(true)
      fetchNotifications().finally(() => setLoading(false))
    }
  }

  const panel = useMemo(
    () =>
      pos &&
      createPortal(
        <div
          ref={panelWrapRef}
          data-nx-bell-panel=""
          className="fixed z-[60]"
          dir="rtl"
          style={{ top: pos.top, left: pos.left, width: pos.width }}
        >
          <MorphReveal
            open={open}
            anchorRef={bellRef}
            scale={0.55}
            durationMs={220}
            className="w-full bg-white dark:bg-nx-navy border border-nx-border dark:border-nx-navy-border rounded-2xl shadow-2xl overflow-hidden"
          >
            <BellPanel
              loading={loading}
              notifications={notifications}
              unreadCount={unreadCount}
              onClose={() => setOpen(false)}
              onOpenNotification={openNotification}
              onMarkAll={markAllAsRead}
              onClearRead={clearReadNotifications}
              onMarkRead={markAsRead}
              timeAgo={timeAgo}
              getTypeIcon={getTypeIcon}
            />
          </MorphReveal>
        </div>,
        // Out of the bar, but still inside the app's glass/theme scope: a body
        // portal would lose the dark palette and the frost recipe.
        document.querySelector('.nx-glass-scope') ?? document.body
      ),
    [pos, open, loading, notifications, unreadCount]
  )

  return (
    <>
      <div className="relative" ref={ref}>
        <Button
          ref={bellRef}
          size="md"
          aria-label={unreadCount > 0 ? `اعلان‌ها، ${unreadCount} خوانده‌نشده` : 'اعلان‌ها'}
          title="اعلان‌ها"
          aria-expanded={directToHistory ? undefined : open}
          onClick={toggle}
          icon={<Bell aria-hidden="true" />}
        />
        {unreadCount > 0 && (
          <span className="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-nx-danger-500 px-1 text-[9px] font-bold text-white shadow-sm">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </div>
      {panel}
    </>
  )
}

interface BellPanelProps {
  loading: boolean
  notifications: Notification[]
  unreadCount: number
  onClose: () => void
  onOpenNotification: (n: Notification) => void
  onMarkAll: () => void
  onClearRead: () => void
  onMarkRead: (id: number) => void
  timeAgo: (d: string) => string
  getTypeIcon: (t: string) => string
}

function BellPanel({
  loading,
  notifications,
  unreadCount,
  onClose,
  onOpenNotification,
  onMarkAll,
  onClearRead,
  onMarkRead,
  timeAgo,
  getTypeIcon,
}: BellPanelProps) {
  return (
    <>
          <div className="flex items-center justify-between px-4 py-3 border-b border-nx-border dark:border-nx-navy-border">
            <h3 className="font-bold text-sm text-nx-navy dark:text-slate-100">اعلان‌ها</h3>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  onClick={onMarkAll}
                  className="flex items-center gap-1 text-xs text-nx-blue dark:text-blue-400 hover:underline font-medium"
                  title="علامت‌گذاری همه به‌عنوان خوانده‌شده"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  همه خوانده شد
                </button>
              )}
              {notifications.some((n) => n.is_read) && (
                <button
                  onClick={onClearRead}
                  className="flex items-center gap-1 text-xs text-slate-500 hover:text-rose-500 dark:text-nx-mist dark:hover:text-rose-400 font-medium transition"
                  title="پاک‌سازی پیام‌های خوانده‌شده"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  پاک‌سازی
                </button>
              )}
              <button aria-label="بستن اعلان‌ها" onClick={onClose} className="p-1 text-nx-muted dark:text-nx-mist hover:text-slate-700 dark:hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="max-h-96 overflow-y-auto">
            {loading ? (
              <div className="p-8 text-center text-nx-muted dark:text-nx-mist text-sm">در حال بارگذاری...</div>
            ) : notifications.length === 0 ? (
              <div className="p-8 text-center">
                <Bell className="w-10 h-10 text-nx-mist/20 dark:text-nx-mist mx-auto mb-2" />
                <p className="text-sm text-nx-muted dark:text-nx-mist">اعلانی وجود ندارد</p>
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`px-4 py-3 border-b border-nx-mist/70 dark:border-nx-navy-border hover:bg-white dark:hover:bg-nx-navy-elevated transition cursor-pointer ${
                    !n.is_read ? 'bg-nx-blue/10 dark:bg-nx-blue/20' : ''
                  }`}
                  onClick={() => onOpenNotification(n)}
                >
                  <div className="flex items-start gap-3">
                    <span className="text-lg mt-0.5">{getTypeIcon(n.type)}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-nx-navy dark:text-slate-100 truncate">{n.title}</p>
                        {!n.is_read && (
                          <span className="w-2 h-2 bg-nx-blue rounded-full flex-shrink-0" />
                        )}
                      </div>                        <p className="text-xs text-slate-600 dark:text-slate-200 mt-0.5 line-clamp-2">{n.message}</p>
                      <p className="text-[10px] text-nx-muted dark:text-nx-mist mt-1">{timeAgo(n.created_at)}</p>
                    </div>
                    {!n.is_read && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onMarkRead(n.id)
                        }}
                        className="p-1 text-nx-muted dark:text-nx-mist hover:text-nx-blue hover:bg-nx-blue/10 dark:hover:bg-nx-blue/30 rounded transition flex-shrink-0"
                        title="خوانده شد"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="p-2 border-t border-nx-border dark:border-nx-navy-border bg-slate-50/70 dark:bg-nx-navy-elevated/40 text-center">
            <Link
              to="/erp/notifications"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-nx-blue dark:text-blue-400 hover:underline py-1 px-3"
            >
              <span>مشاهده و بایگانی همه اعلانات</span>
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
    </>
  )
}
