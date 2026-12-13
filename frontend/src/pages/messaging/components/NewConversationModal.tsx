import React, { useState, useEffect } from 'react'
import { UserPlus, Users, Megaphone, Check } from 'lucide-react'
import { messagingApi, UserSummary } from '../../../api/messaging'
import { useMessagingStore } from '../../../store/messagingStore'
import { useAuthStore } from '../../../store/authStore'
import { Button, Dialog, Field, FilterTabs, SearchInput, inputClass } from '../../../components/ui'
import UserAvatar from '../../../components/UserAvatar'

interface Props {
  isOpen: boolean
  onClose: () => void
}

const ROLE_FA_MAP: Record<string, string> = {
  admin: 'مدیر سیستم',
  ceo: 'مدیرعامل',
  deputy: 'قائم‌مقام مدیرعامل',
  vice_ceo: 'قائم‌مقام مدیرعامل',
  deputy_ceo: 'قائم‌مقام مدیرعامل',
  ghaem_magham: 'قائم‌مقام مدیرعامل',
  finance: 'امور مالی',
  financial_manager: 'مدیر بخش مالی',
  finance_manager: 'مدیر بخش مالی',
  sales: 'فروش و بازرگانی',
  chairman: 'رئیس هیئت مدیره',
  shareholder: 'سهام‌دار',
  office: 'امور اداری',
  manager: 'مدیر',
}

function getUserTitle(u: UserSummary): string {
  if (u.display_title && u.display_title.trim()) return u.display_title.trim()
  if (u.department && u.department.trim()) return u.department.trim()
  const key = (u.role || '').toLowerCase().trim()
  if (ROLE_FA_MAP[key]) return ROLE_FA_MAP[key]
  if (u.role_display && u.role_display.trim()) return u.role_display.trim()
  return u.role || `@${u.username}`
}

export default function NewConversationModal({ isOpen, onClose }: Props) {
  const [tab, setTab] = useState<'direct' | 'group' | 'channel'>('direct')
  const [search, setSearch] = useState('')
  const [users, setUsers] = useState<UserSummary[]>([])
  const [loading, setLoading] = useState(false)

  // Group / channel state
  const [groupTitle, setGroupTitle] = useState('')
  const [groupDesc, setGroupDesc] = useState('')
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([])
  const [submitting, setSubmitting] = useState(false)

  const { selectConversation, fetchConversations } = useMessagingStore()
  const { user: currentUser } = useAuthStore()
  // Only managers open an announcement channel; the API enforces it too.
  const canCreateChannel =
    currentUser?.role === 'admin' || currentUser?.role === 'ceo'

  useEffect(() => {
    if (!isOpen) return
    let active = true
    setLoading(true)
    messagingApi
      .getUsers(search)
      .then((data) => {
        if (active) setUsers(data)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [isOpen, search])

  const handleStartDirect = async (user: UserSummary) => {
    try {
      setSubmitting(true)
      const conv = await messagingApi.createDirectConversation(user.id)
      await fetchConversations()
      await selectConversation(conv.id)
      onClose()
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!groupTitle.trim()) return

    try {
      setSubmitting(true)
      const conv = await messagingApi.createGroupConversation({
        title: groupTitle.trim(),
        description: groupDesc.trim(),
        member_ids: selectedUserIds,
        kind: tab === 'channel' ? 'CHANNEL' : 'GROUP',
      })
      await fetchConversations()
      await selectConversation(conv.id)
      onClose()
      setGroupTitle('')
      setGroupDesc('')
      setSelectedUserIds([])
    } finally {
      setSubmitting(false)
    }
  }

  const toggleUserSelect = (uid: number) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    )
  }

  const isChannel = tab === 'channel'

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title="گفتگوی جدید"
      size="md"
    >
      <div className="px-6 pt-2">
        <FilterTabs
          label="نوع گفتگو"
          value={tab}
          onChange={(next) => setTab(next as typeof tab)}
          items={[
            { value: 'direct', label: <><UserPlus className="h-3.5 w-3.5" /> پیام خصوصی</>, searchLabel: 'پیام خصوصی' },
            { value: 'group', label: <><Users className="h-3.5 w-3.5" /> گروه</>, searchLabel: 'ایجاد گروه' },
            ...(canCreateChannel
              ? [{ value: 'channel', label: <><Megaphone className="h-3.5 w-3.5" /> کانال اطلاع‌رسانی</>, searchLabel: 'کانال اطلاع‌رسانی' }]
              : []),
          ]}
        />
      </div>

      <div className="flex-1 overflow-y-auto p-6">
        {tab === 'direct' ? (
          <div className="space-y-4">
            <SearchInput value={search} onChange={setSearch} placeholder="جستجوی همکاران بر اساس نام، نام خانوادگی، دپارتمان..." />

            <div className="divide-y divide-slate-100 dark:divide-nx-navy-border/60">
              {loading ? (
                <div className="py-8 text-center text-sm text-slate-400">در حال بارگذاری...</div>
              ) : users.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-400">همکاری یافت نشد.</div>
              ) : (
                users.map((u) => (
                  <div
                    key={u.id}
                    onClick={() => handleStartDirect(u)}
                    className="flex cursor-pointer items-center justify-between gap-3 py-3 px-2 rounded-xl transition-colors hover:bg-slate-50/80 dark:hover:bg-nx-navy-elevated/50"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="relative shrink-0">
                        <UserAvatar src={u.avatar_url} name={u.full_name || u.username} className="h-10 w-10 text-sm" />
                        {u.presence === 'online' && (
                          <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-nx-navy" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-slate-800 dark:text-slate-200">
                          {u.full_name}
                        </div>
                        <div className="truncate text-xs text-slate-400 dark:text-nx-mist">
                          {getUserTitle(u)}
                        </div>
                      </div>
                    </div>
                    <Button size="sm" variant="secondary" disabled={submitting}>
                      شروع گفتگو
                    </Button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreate} className="space-y-4">
            {isChannel && (
              <p className="rounded-lg bg-nx-teal/10 px-3 py-2 text-[11px] leading-5 text-nx-teal-ink dark:text-nx-teal">
                کانال اطلاع‌رسانی یک‌طرفه است: فقط مدیران کانال پیام منتشر می‌کنند و بقیهٔ اعضا آن را می‌خوانند.
                هر عضو را می‌توانید بعداً از «مشخصات گفتگو» به مدیر کانال ارتقا دهید.
              </p>
            )}

            <Field label={isChannel ? 'نام کانال' : 'نام گروه'} required htmlFor="new-conv-title">
              <input
                id="new-conv-title"
                type="text"
                required
                placeholder={isChannel ? 'مثال: اطلاعیه‌های منابع انسانی' : 'مثال: تیم بازاریابی و فروش'}
                value={groupTitle}
                onChange={(e) => setGroupTitle(e.target.value)}
                className={inputClass}
              />
            </Field>

            <Field label="توضیحات (اختیاری)" htmlFor="new-conv-desc">
              <textarea
                id="new-conv-desc"
                rows={2}
                placeholder={isChannel ? 'موضوع و دامنهٔ اطلاع‌رسانی…' : 'هدف و حوزه کاری گروه...'}
                value={groupDesc}
                onChange={(e) => setGroupDesc(e.target.value)}
                className={`${inputClass} resize-y`}
              />
            </Field>

            <div>
              <p className="mb-2 text-xs font-medium text-nx-navy dark:text-nx-mist">
                انتخاب اعضای اولیه ({selectedUserIds.length} نفر انتخاب شده)
              </p>
              <div className="max-h-48 space-y-1 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-nx-navy-border">
                {users.map((u) => {
                  const selected = selectedUserIds.includes(u.id)
                  return (
                    <div
                      key={u.id}
                      onClick={() => toggleUserSelect(u.id)}
                      className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg p-2 text-xs transition-colors ${
                        selected
                          ? 'bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20 dark:text-nx-teal'
                          : 'text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-nx-navy-elevated'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <UserAvatar src={u.avatar_url} name={u.full_name || u.username} className="h-6 w-6 text-[10px]" />
                        <span className="truncate font-medium">{u.full_name}</span>
                        <span className="truncate text-[11px] text-slate-400 dark:text-nx-mist">({getUserTitle(u)})</span>
                      </div>
                      {selected && <Check className="h-4 w-4 shrink-0 text-nx-blue dark:text-nx-teal" />}
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={onClose}>
                انصراف
              </Button>
              <Button type="submit" disabled={submitting || !groupTitle.trim()} loading={submitting}>
                {isChannel ? 'ایجاد کانال' : 'ایجاد گروه'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Dialog>
  )
}
