import { useState } from 'react'
import { Plus, Pin, BellOff, Users, Building, Archive, Megaphone } from 'lucide-react'
import { useMessagingStore } from '../../../store/messagingStore'
import { useAuthStore } from '../../../store/authStore'
import { formatLastSeen, formatConversationTime, toPersianDigits } from '../presenceUtils'
import { Button, ContextMenuArea, FilterTabs, SearchInput } from '../../../components/ui'
import UserAvatar from '../../../components/UserAvatar'
import { useToast } from '../../../components/Toast'

interface Props {
  onOpenNewModal: () => void
}

export default function ConversationSidebar({ onOpenNewModal }: Props) {
  const { user } = useAuthStore()
  const {
    conversations,
    activeConversationId,
    selectConversation,
    searchQuery,
    setSearchQuery,
    presenceMap,
    lastSeenMap,
    togglePin,
    toggleArchive,
    muteConversation,
  } = useMessagingStore()

  // No pinned tab: which chats a person keeps at the top is their own choice,
  // made from the row's menu, not a separate list of the same chats.
  const [filterTab, setFilterTab] = useState<'all' | 'direct' | 'group' | 'archived'>('all')
  const { toast } = useToast()

  const filteredConversations = conversations.filter((c) => {
    // Search match
    const titleMatch = (c.title || c.other_user?.full_name || '').toLowerCase().includes(searchQuery.toLowerCase())
    if (searchQuery && !titleMatch) return false

    // Archived chats live only in their own tab, so archiving moves the row.
    if (filterTab === 'archived') return c.is_archived
    if (c.is_archived) return false

    // Tab filter
    if (filterTab === 'direct') return c.kind === 'DIRECT'
    if (filterTab === 'group') return c.kind !== 'DIRECT'
    return true
  })

  const handleArchive = async (convId: string, isArchived: boolean) => {
    try {
      await toggleArchive(convId)
      toast(isArchived ? 'گفتگو از آرشیو بازگردانده شد' : 'گفتگو به آرشیو رفت', 'success')
    } catch {
      toast('تغییر وضعیت آرشیو ناموفق بود', 'error')
    }
  }

  return (
    <div className="flex h-full w-full flex-col border-e border-slate-200 bg-white dark:border-nx-navy-border dark:bg-nx-navy md:w-80 lg:w-96">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 p-4 dark:border-nx-navy-border">
        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100">
          پیام‌رسان
        </h2>
        <Button size="sm" icon={Plus} onClick={onOpenNewModal}>
          گفتگوی جدید
        </Button>
      </div>

      {/* Search Input */}
      <div className="p-3">
        <SearchInput value={searchQuery} onChange={setSearchQuery} placeholder="جستجوی گفتگوها و پیام‌ها..." />
      </div>

      {/* Filter Tabs */}
      <div className="border-b border-slate-100 px-3 pb-2 dark:border-nx-navy-border">
        <FilterTabs
          label="نمایش گفتگوها"
          value={filterTab}
          onChange={(next) => setFilterTab(next as typeof filterTab)}
          /* Four buckets share a 360px column, so each segment is narrower
             than the 112px default; otherwise the first tab is clipped. */
          tabWidth={84}
          items={[
            { value: 'all', label: 'همه' },
            { value: 'direct', label: 'مستقیم' },
            { value: 'group', label: 'گروه‌ها' },
            { value: 'archived', label: 'آرشیو' },
          ]}
        />
      </div>

      {/* Conversation List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-nx-navy-border/50 pb-20 md:pb-2 overscroll-contain">
        {filteredConversations.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            {filterTab === 'archived' ? 'گفتگوی آرشیوشده‌ای نیست.' : 'گفتگویی یافت نشد.'}
          </div>
        ) : (
          filteredConversations.map((c) => {
            const isActive = c.id === activeConversationId
            const isDirect = c.kind === 'DIRECT'
            const isChannel = c.kind === 'CHANNEL'
            const otherUser = c.other_user
            const isOnline = isDirect && otherUser && presenceMap[otherUser.id] === 'online'
            const rawTitle = isDirect ? otherUser?.full_name || c.title : c.title
            let title = rawTitle
            if (isDirect && rawTitle && rawTitle.includes(' & ')) {
              const parts = rawTitle.split(' & ')
              const myName = (user ? user.full_name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username : '').trim()
              if (parts.length === 2 && myName) {
                title = parts[0].trim() === myName ? parts[1].trim() : parts[0].trim()
              } else if (parts.length === 2) {
                title = parts[1].trim()
              }
            }

            return (
              <ContextMenuArea
                key={c.id}
                label={`گزینه‌های ${title || 'گفتگو'}`}
                items={[
                  {
                    label: c.is_pinned ? 'حذف سنجاق' : 'سنجاق به بالای فهرست',
                    icon: Pin,
                    onSelect: () => void togglePin(c.id),
                  },
                  {
                    label: c.is_muted ? 'فعال‌کردن اعلان‌ها' : 'بی‌صدا کردن',
                    icon: BellOff,
                    onSelect: () => void muteConversation(c.id, c.is_muted ? 0 : 1440),
                  },
                  {
                    label: c.is_archived ? 'بازگردانی از آرشیو' : 'ارسال به آرشیو',
                    icon: Archive,
                    onSelect: () => void handleArchive(c.id, c.is_archived),
                  },
                ]}
              >
                <div
                  onClick={() => selectConversation(c.id)}
                  className={`flex cursor-pointer items-start gap-3 p-3 transition-colors ${
                    isActive
                      ? 'bg-nx-blue/10 dark:bg-nx-blue/20 border-r-4 border-nx-blue dark:border-nx-teal'
                      : 'hover:bg-slate-50 dark:hover:bg-nx-navy-elevated/40'
                  }`}
                >
                  {/* Avatar / Icon */}
                  <div className="relative shrink-0">
                    {isDirect ? (
                      <UserAvatar
                        src={otherUser?.avatar_url || c.avatar}
                        name={otherUser?.full_name || title}
                        className="h-11 w-11 text-sm"
                      />
                    ) : c.kind === 'DEPARTMENT' ? (
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400">
                        <Building className="h-5 w-5" />
                      </div>
                    ) : c.kind === 'CHANNEL' ? (
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal dark:bg-nx-teal/20">
                        <Megaphone className="h-5 w-5" />
                      </div>
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20 dark:text-nx-teal">
                        <Users className="h-5 w-5" />
                      </div>
                    )}

                    {isOnline && (
                      <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-nx-navy" />
                    )}
                  </div>

                  {/* Info & Last Message */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between">
                      <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                        {title}
                      </span>
                      <span className="shrink-0 text-[10px] text-slate-400 dark:text-nx-mist">
                        {formatConversationTime(c.last_message_at)}
                      </span>
                    </div>

                    {isDirect && otherUser ? (
                      <div className="mt-0.5 text-[10px]">
                        <span className={isOnline ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400 dark:text-nx-mist'}>
                          {formatLastSeen(lastSeenMap[otherUser.id] || otherUser.last_seen_at, isOnline)}
                        </span>
                      </div>
                    ) : (
                      /* A group or channel has no last-seen; the same line carries
                         its channel badge and member count, on one clipped row so a
                         narrow phone width cannot stretch the row. */
                      <div className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-[10px] text-slate-400 dark:text-nx-mist">
                        {isChannel && (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-nx-teal/10 px-1.5 font-medium text-nx-teal-ink dark:text-nx-teal dark:bg-nx-teal/20">
                            <Megaphone className="h-2.5 w-2.5" aria-hidden="true" />
                            کانال
                          </span>
                        )}
                        <span className="truncate">{toPersianDigits(c.members_count)} عضو</span>
                      </div>
                    )}

                    <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <p className="truncate pe-2">
                        {c.last_message_preview || 'بدون پیام'}
                      </p>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {c.is_muted && <BellOff className="h-3 w-3 text-slate-400" />}
                        {c.is_pinned && <Pin className="h-3 w-3 text-nx-blue dark:text-nx-teal" />}
                        {c.unread_count > 0 && (
                          <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold text-white shadow-xs">
                            {c.unread_count}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </ContextMenuArea>
            )
          })
        )}
      </div>
    </div>
  )
}
