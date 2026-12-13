import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, Check, Trash2, RefreshCw, ExternalLink, Inbox, User } from 'lucide-react'
import api from '../api/client'
import { useToast } from '../components/Toast'
import { useAuthStore } from '../store/authStore'
import { resolveNotificationRoute } from '../utils/notificationNavigation'
import { toPersianDigits } from '../utils/kpiFormat'
import {
  Button,
  EmptyState,
  FilterTabs,
  PageHeader,
  SearchInput,
  Skeleton,
  StatusPill,
  Surface,
} from '../components/ui'

interface NotificationItem {
  id: number
  type: string
  title: string
  message: string
  target_type: string
  target_id: string
  is_read: boolean
  created_at: string
  recipient_id?: number
  recipient_username?: string
  recipient_name?: string
}

type PillTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger'

export default function NotificationsPage() {
  const user = useAuthStore((s) => s.user)
  const isSystemAdmin = user?.role === 'admin' || Boolean(user?.is_superuser)
  const [notifications, setNotifications] = useState<NotificationItem[]>([])
  const [systemLogs, setSystemLogs] = useState<NotificationItem[]>([])
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<'all' | 'unread' | 'read' | 'system_log'>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const { toast } = useToast()
  const navigate = useNavigate()

  const fetchNotifications = async () => {
    setLoading(true)
    try {
      const res = await api.get('/dashboards/notifications/')
      setNotifications(res.data.notifications || [])
      if (isSystemAdmin) {
        const logRes = await api.get('/dashboards/notifications/system-log/')
        setSystemLogs(logRes.data.logs || [])
      }
    } catch {
      toast('خطا در دریافت فهرست اعلانات', 'error')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchNotifications()
  }, [])

  const markAsRead = async (id: number) => {
    try {
      await api.post(`/dashboards/notifications/${id}/read/`)
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, is_read: true } : n))
      )
    } catch {
      toast('خطا در علامت‌گذاری اعلان', 'error')
    }
  }

  const markAllAsRead = async () => {
    try {
      await api.post('/dashboards/notifications/read-all/')
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })))
      toast('همه اعلانات به‌عنوان خوانده‌شده علامت‌گذاری شدند', 'success')
    } catch {
      toast('خطا در علامت‌گذاری اعلانات', 'error')
    }
  }

  const clearRead = async () => {
    try {
      const res = await api.post('/dashboards/notifications/clear-read/')
      setNotifications((prev) => prev.filter((n) => !n.is_read))
      toast(res.data?.detail || 'پیام‌های خوانده‌شده پاک‌سازی شدند', 'success')
    } catch {
      toast('خطا در پاک‌سازی اعلانات', 'error')
    }
  }

  const deleteNotification = async (id: number) => {
    try {
      await api.delete(`/dashboards/notifications/${id}/delete/`)
      setNotifications((prev) => prev.filter((n) => n.id !== id))
      toast('اعلان با موفقیت حذف شد', 'success')
    } catch {
      toast('خطا در حذف اعلان', 'error')
    }
  }

  const openTarget = (n: NotificationItem) => {
    if (!n.is_read) void markAsRead(n.id)
    const route = resolveNotificationRoute(n)
    if (route) {
      navigate({
        pathname: route.pathname,
        search: route.search ? `?${route.search}` : undefined,
      })
    }
  }

  const unreadCount = useMemo(() => notifications.filter((n) => !n.is_read).length, [notifications])
  const readCount = useMemo(() => notifications.filter((n) => n.is_read).length, [notifications])

  const filteredNotifications = useMemo(() => {
    const source = activeTab === 'system_log' ? systemLogs : notifications
    return source.filter((n) => {
      if (activeTab === 'unread' && n.is_read) return false
      if (activeTab === 'read' && !n.is_read) return false
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase()
        const titleMatch = (n.title || '').toLowerCase().includes(q)
        const msgMatch = (n.message || '').toLowerCase().includes(q)
        const recMatch = (n.recipient_name || n.recipient_username || '').toLowerCase().includes(q)
        if (!titleMatch && !msgMatch && !recMatch) return false
      }
      return true
    })
  }, [notifications, systemLogs, activeTab, searchQuery])

  const getTypeBadge = (n: NotificationItem): { label: string; tone: PillTone } => {
    const type = (n.target_type || n.type || '').toLowerCase()
    switch (type) {
      case 'assignment_new':
        return { label: 'تخصیص داشبورد', tone: 'info' }
      case 'assignment_updated':
        return { label: 'ویرایش دسترسی', tone: 'warning' }
      case 'assignment_removed':
        return { label: 'حذف دسترسی', tone: 'danger' }
      case 'dashboard':
        return { label: 'داشبورد هوش تجاری', tone: 'info' }
      case 'billing_request':
        return { label: 'درخواست صورت‌حساب', tone: 'success' }
      case 'office_correspondence':
      case 'correspondence':
      case 'letter':
        return { label: 'مکاتبات اداری', tone: 'info' }
      case 'messaging':
      case 'new_message':
        return { label: 'پیام‌رسان سازمانی', tone: 'info' }
      case 'invoice':
      case 'billing_invoice':
        return { label: 'فاکتور مالی', tone: 'success' }
      default:
        return { label: 'اطلاعیه سیستم', tone: 'neutral' }
    }
  }

  const timeAgo = (dateStr: string) => {
    const now = Date.now()
    const then = new Date(dateStr).getTime()
    const diff = Math.floor((now - then) / 1000)
    if (diff < 60) return 'همین الان'
    if (diff < 3600) return `${toPersianDigits(Math.floor(diff / 60))} دقیقه پیش`
    if (diff < 86400) return `${toPersianDigits(Math.floor(diff / 3600))} ساعت پیش`
    return `${toPersianDigits(Math.floor(diff / 86400))} روز پیش`
  }

  const tabs = [
    { value: 'all', label: `همه (${toPersianDigits(notifications.length)})`, searchLabel: 'همه' },
    { value: 'unread', label: `خوانده‌نشده (${toPersianDigits(unreadCount)})`, searchLabel: 'خوانده‌نشده' },
    { value: 'read', label: `خوانده‌شده (${toPersianDigits(readCount)})`, searchLabel: 'خوانده‌شده' },
    ...(isSystemAdmin
      ? [
          {
            value: 'system_log',
            label: `لاگ اعلانات کل سیستم (${toPersianDigits(systemLogs.length)})`,
            searchLabel: 'لاگ اعلانات کل سیستم',
          },
        ]
      : []),
  ]

  return (
    <div className="space-y-5" dir="rtl">
      <PageHeader
        icon={Bell}
        title="اعلانات و پیام‌ها"
        subtitle={
          <>
            ثبت وقایع، انتساب داشبوردها و اعلانات درون‌سازمانی (
            {unreadCount > 0 ? (
              <span className="font-bold text-nx-blue">{toPersianDigits(unreadCount)} پیام جدید</span>
            ) : (
              'همه پیام‌ها خوانده شده است'
            )}
            )
          </>
        }
        actions={
          <>
            {unreadCount > 0 && (
              <Button variant="secondary" size="sm" icon={Check} onClick={markAllAsRead}>
                همه خوانده شد
              </Button>
            )}
            {readCount > 0 && (
              <Button variant="danger" size="sm" icon={Trash2} onClick={clearRead}>
                پاک‌سازی خوانده‌شده‌ها
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              icon={loading ? undefined : RefreshCw}
              loading={loading}
              onClick={fetchNotifications}
              aria-label="بروزرسانی اعلانات"
            >
              بروزرسانی
            </Button>
          </>
        }
      />

      <Surface padding="sm" className="flex flex-wrap items-center justify-between gap-3">
        <FilterTabs
          label="فیلتر اعلانات"
          value={activeTab}
          onChange={(value) => setActiveTab(value as typeof activeTab)}
          items={tabs}
        />
        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="جستجو در اعلانات..."
          className="w-full sm:w-64"
        />
      </Surface>

      {loading ? (
        <div className="space-y-3" aria-busy="true" aria-label="در حال بارگذاری اعلانات">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
      ) : filteredNotifications.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="اعلانی یافت نشد"
          description={
            searchQuery
              ? 'هیچ پیامی با عبارت جستجو شده تطابق ندارد.'
              : 'صندوق اعلانات شما خالی است.'
          }
        />
      ) : (
        <div className="space-y-3">
          {filteredNotifications.map((n) => {
            const badge = getTypeBadge(n)
            const targetRoute = resolveNotificationRoute(n)
            return (
              <Surface
                key={n.id}
                as="article"
                padding="md"
                className="cursor-pointer transition-shadow hover:shadow-sm"
                onClick={() => openTarget(n)}
              >
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <span
                      className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                        !n.is_read ? 'bg-nx-blue' : 'bg-transparent'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <StatusPill tone={badge.tone}>{badge.label}</StatusPill>
                        {activeTab === 'system_log' && n.recipient_name && (
                          <StatusPill tone="neutral">
                            <User className="h-3 w-3" aria-hidden="true" />
                            {n.recipient_name}
                          </StatusPill>
                        )}
                        <h3 className="truncate text-sm font-bold text-nx-navy dark:text-white">{n.title}</h3>
                        <span className="text-[11px] text-nx-muted dark:text-nx-mist">{timeAgo(n.created_at)}</span>
                      </div>
                      <p className="break-words text-xs leading-6 text-nx-muted dark:text-nx-mist">
                        {n.message}
                      </p>
                    </div>
                  </div>

                  {activeTab !== 'system_log' ? (
                    <div className="flex shrink-0 items-center gap-1.5 self-end sm:self-center">
                      {(targetRoute || n.target_id) && (
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={ExternalLink}
                          onClick={(e) => {
                            e.stopPropagation()
                            openTarget(n)
                          }}
                        >
                          مشاهده
                        </Button>
                      )}

                      {!n.is_read && (
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={Check}
                          aria-label="علامت‌گذاری به‌عنوان خوانده‌شده"
                          onClick={(e) => {
                            e.stopPropagation()
                            markAsRead(n.id)
                          }}
                        />
                      )}

                      <Button
                        size="sm"
                        variant="ghost"
                        icon={Trash2}
                        aria-label="حذف اعلان"
                        onClick={(e) => {
                          e.stopPropagation()
                          deleteNotification(n.id)
                        }}
                      />
                    </div>
                  ) : (
                    <StatusPill tone={n.is_read ? 'neutral' : 'info'}>
                      {n.is_read ? 'خوانده‌شده' : 'خوانده‌نشده'}
                    </StatusPill>
                  )}
                </div>
              </Surface>
            )
          })}
        </div>
      )}
    </div>
  )
}
