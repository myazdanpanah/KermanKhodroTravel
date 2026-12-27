import { useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  MessageSquare,
  Users,
  Building,
  Info,
  Megaphone,
  ChevronRight,
  Pin,
  BellOff,
  Archive,
} from 'lucide-react'
import { useMessagingStore } from '../../store/messagingStore'
import { useAuthStore } from '../../store/authStore'
import { formatLastSeen } from './presenceUtils'
import ConversationSidebar from './components/ConversationSidebar'
import MessageTimeline from './components/MessageTimeline'
import MessageComposer from './components/MessageComposer'
import ConversationDetailsDrawer from './components/ConversationDetailsDrawer'
import NewConversationModal from './components/NewConversationModal'
import AnnouncementModal from './components/AnnouncementModal'
import UserAvatar from '../../components/UserAvatar'
import { Button, ContextMenuArea } from '../../components/ui'
import AccountMenu from '../../components/AccountMenu'
import NotificationBell from '../../components/NotificationBell'
import { useLogout } from '../../hooks/useLogout'
import { useToast } from '../../components/Toast'

export default function MessagingPage() {
  const {
    activeConversationId,
    activeConversation,
    messages,
    fetchConversations,
    selectConversation,
    initWebSocket,
    closeWebSocket,
    typingMap,
    presenceMap,
    lastSeenMap,
    togglePin,
    toggleArchive,
    muteConversation,
  } = useMessagingStore()

  const { conversationId } = useParams<{ conversationId?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useAuthStore()
  const [newModalOpen, setNewModalOpen] = useState(false)
  const [announcementModalOpen, setAnnouncementModalOpen] = useState(false)
  const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false)
  // The app bar is hidden while a conversation is open on a phone, so the
  // account avatar has to live in the chat's own header there.
  const handleLogout = useLogout()
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(true)

  // Auto-open new conversation modal when navigated via ?new=1
  useEffect(() => {
    if (searchParams.get('new') === '1') {
      setNewModalOpen(true)
      const nextParams = new URLSearchParams(searchParams)
      nextParams.delete('new')
      setSearchParams(nextParams, { replace: true })
    }
  }, [searchParams, setSearchParams])

  useEffect(() => {
    fetchConversations().then(() => {
      if (conversationId) {
        selectConversation(conversationId)
      }
    })
    initWebSocket()
    return () => {
      closeWebSocket()
    }
  }, [conversationId])

  // Auto-close mobile sidebar when conversation is picked
  useEffect(() => {
    if (activeConversationId) {
      setMobileSidebarOpen(false)
    }
  }, [activeConversationId])

  const handleArchive = async (convId: string, isArchived: boolean) => {
    try {
      await toggleArchive(convId)
      toast(isArchived ? 'گفتگو از آرشیو بازگردانده شد' : 'گفتگو به آرشیو رفت', 'success')
      // The archived chat leaves the open pane; the URL must follow it.
      if (!isArchived && conversationId === convId) navigate('/orbit')
    } catch {
      toast('تغییر وضعیت آرشیو ناموفق بود', 'error')
    }
  }

  const currentMessages = activeConversationId ? messages[activeConversationId] || [] : []
  const isDirect = activeConversation?.kind === 'DIRECT'
  const isOnline = isDirect && activeConversation?.other_user && presenceMap[activeConversation.other_user.id] === 'online'
  const activeTypingUserIds = activeConversationId ? typingMap[activeConversationId] || [] : []

  // A channel broadcasts: only its managers (or a company admin) write in it.
  const isChannel = activeConversation?.kind === 'CHANNEL'
  const isChannelAdmin =
    !isChannel ||
    user?.role === 'admin' ||
    user?.role === 'ceo' ||
    Boolean(
      activeConversation?.members?.some(
        (m) => m.user.id === user?.id && (m.role === 'OWNER' || m.role === 'MODERATOR')
      )
    )

  return (
    <div className={`relative flex h-full w-full overflow-hidden bg-slate-50 dark:bg-nx-navy ${
      activeConversation ? 'pb-0' : 'pb-16 lg:pb-0'
    }`}>
      {/* Sidebar (Responsive full-width on mobile list view) */}
      <div
        className={`${
          mobileSidebarOpen && !activeConversationId ? 'flex' : 'hidden'
        } md:flex h-full shrink-0 z-30 transition-all w-full md:w-80 lg:w-96`}
      >
        <ConversationSidebar onOpenNewModal={() => setNewModalOpen(true)} />
      </div>

      {/* Main Conversation View */}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-slate-50/80 dark:bg-nx-navy border-e border-slate-200 dark:border-nx-navy-border">
        {activeConversation ? (
          <>
            {/* Conversation Header — with Notch safe-area on mobile */}
            <div className="nx-chat-header sticky top-0 z-40 flex shrink-0 items-center justify-between border-b border-slate-200 px-3 sm:px-4 dark:border-nx-navy-border bg-white dark:bg-nx-navy-elevated h-[calc(3.75rem+env(safe-area-inset-top,0px))] pt-[env(safe-area-inset-top,0px)] md:h-16 md:pt-0">
              {/* The chat's own summary gets the same menu as its row in the list */}
              <ContextMenuArea
                label={`گزینه‌های ${activeConversation.title || 'گفتگو'}`}
                className="min-w-0 flex-1"
                items={[
                  {
                    label: activeConversation.is_pinned ? 'حذف سنجاق' : 'سنجاق به بالای فهرست',
                    icon: Pin,
                    onSelect: () => void togglePin(activeConversation.id),
                  },
                  {
                    label: activeConversation.is_muted ? 'فعال‌کردن اعلان‌ها' : 'بی‌صدا کردن',
                    icon: BellOff,
                    onSelect: () => void muteConversation(activeConversation.id, activeConversation.is_muted ? 0 : 1440),
                  },
                  {
                    label: activeConversation.is_archived ? 'بازگردانی از آرشیو' : 'ارسال به آرشیو',
                    icon: Archive,
                    onSelect: () => void handleArchive(activeConversation.id, activeConversation.is_archived),
                  },
                ]}
              >
              <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                {/* Mobile Back / Exit Conversation Button */}
                <Button
                  variant="ghost"
                  size="sm"
                  icon={ChevronRight}
                  className="md:hidden"
                  onClick={() => {
                    setMobileSidebarOpen(true)
                    selectConversation(null)
                  }}
                  aria-label="بازگشت به لیست گفتگوها"
                />

                <div className="relative shrink-0">
                  {isDirect ? (
                    <UserAvatar
                      src={activeConversation.other_user?.avatar_url || activeConversation.avatar}
                      name={activeConversation.other_user?.full_name || activeConversation.title}
                      className="h-10 w-10 text-sm"
                    />
                  ) : activeConversation.kind === 'DEPARTMENT' ? (
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600 dark:bg-amber-500/20 dark:text-amber-400">
                      <Building className="h-5 w-5" />
                    </div>
                  ) : activeConversation.kind === 'CHANNEL' ? (
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal dark:bg-nx-teal/20">
                      <Megaphone className="h-5 w-5" />
                    </div>
                  ) : (
                    <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20 dark:text-nx-teal">
                      <Users className="h-5 w-5" />
                    </div>
                  )}

                  {isOnline && (
                    <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-nx-navy" />
                  )}
                </div>

                <div className="min-w-0">
                  <h3 className="flex min-w-0 items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100">
                    <span className="truncate">
                      {(() => {
                        if (!isDirect) return activeConversation.title
                        const raw = activeConversation.other_user?.full_name || activeConversation.title
                        if (raw && raw.includes(' & ')) {
                          const parts = raw.split(' & ')
                          const myName = (user ? user.full_name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username : '').trim()
                          if (parts.length === 2 && myName) {
                            return parts[0].trim() === myName ? parts[1].trim() : parts[0].trim()
                          }
                          if (parts.length === 2) return parts[1].trim()
                        }
                        return raw
                      })()}
                    </span>
                    {activeConversation.kind !== 'DIRECT' && (
                      <span className="hidden shrink-0 rounded-md bg-nx-blue/10 px-1.5 py-0.5 text-[10px] font-medium text-nx-blue dark:bg-nx-blue/20 dark:text-nx-teal sm:inline">
                        {activeConversation.kind === 'DEPARTMENT'
                          ? 'دپارتمان'
                          : activeConversation.kind === 'CHANNEL'
                            ? 'کانال'
                            : 'گروه'}
                      </span>
                    )}
                  </h3>
                  <div className="flex items-center gap-2 text-[11px] text-slate-400 dark:text-nx-mist">
                    {isDirect && activeConversation.other_user ? (
                      <span className={isOnline ? 'text-emerald-600 dark:text-emerald-400 font-medium' : ''}>
                        {formatLastSeen(
                          lastSeenMap[activeConversation.other_user.id] || activeConversation.other_user.last_seen_at,
                          isOnline
                        )}
                      </span>
                    ) : (
                      <span>{activeConversation.members_count} عضو</span>
                    )}
                    {activeTypingUserIds.length > 0 && (
                      <span className="text-nx-blue dark:text-nx-teal animate-pulse font-medium">
                        در حال نوشتن...
                      </span>
                    )}
                  </div>
                </div>
              </div>
              </ContextMenuArea>

              {/* Action Buttons */}
              <div className="flex shrink-0 items-center gap-2">
                {!isDirect && (
                  <Button
                    variant="secondary"
                    size="sm"
                    icon={Megaphone}
                    onClick={() => setAnnouncementModalOpen(true)}
                    title="انتشار اطلاعیه رسمی"
                    aria-label="انتشار اطلاعیه رسمی"
                  >
                    {/* On a phone the label would squeeze the title to nothing */}
                    <span className="hidden sm:inline">اطلاعیه رسمی</span>
                  </Button>
                )}

                <span className="md:hidden">
                  <NotificationBell />
                </span>

                <Button
                  variant={detailsDrawerOpen ? 'primary' : 'ghost'}
                  size="sm"
                  icon={Info}
                  onClick={() => setDetailsDrawerOpen(!detailsDrawerOpen)}
                  title="مشخصات گفتگو"
                  aria-label="مشخصات گفتگو"
                />

                <span className="md:hidden">
                  <AccountMenu onLogout={handleLogout} />
                </span>
              </div>
            </div>

            {/* Timeline */}
            <MessageTimeline messages={currentMessages} />

            {/* Composer — a channel's readers get a note instead of a field */}
            {isChannel && !isChannelAdmin ? (
              <div className="flex shrink-0 items-center justify-center gap-2 border-t border-slate-200 bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-500 dark:border-nx-navy-border dark:bg-nx-navy-elevated dark:text-nx-mist">
                <Megaphone className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                این کانال اطلاع‌رسانی است و فقط مدیران آن پیام منتشر می‌کنند.
              </div>
            ) : (
              <MessageComposer conversationId={activeConversation.id} />
            )}
          </>
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-8 text-center text-slate-400">
            <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20 dark:text-nx-teal mb-4 shadow-sm">
              <MessageSquare className="h-10 w-10" />
            </div>
            <h3 className="text-base font-bold text-slate-800 dark:text-slate-100">
              به پیام‌رسان سازمانی Nexivo Orbit خوش آمدید
            </h3>
            <p className="mt-1 max-w-sm text-xs text-slate-400 dark:text-nx-mist leading-relaxed">
              یک گفتگو را از نوار کناری انتخاب کنید یا با کلیک روی «گفتگوی جدید»، گفتگوی خصوصی یا گروهی جدیدی را آغاز نمایید.
            </p>
            <Button className="mt-4" icon={MessageSquare} onClick={() => setNewModalOpen(true)}>
              شروع گفتگوی جدید
            </Button>
          </div>
        )}
      </div>

      {/* Details Drawer */}
      {detailsDrawerOpen && activeConversation && (
        <ConversationDetailsDrawer
          conversation={activeConversation}
          onClose={() => setDetailsDrawerOpen(false)}
        />
      )}

      {/* Modals */}
      <NewConversationModal
        isOpen={newModalOpen}
        onClose={() => setNewModalOpen(false)}
      />

      {activeConversation && (
        <AnnouncementModal
          conversationId={activeConversation.id}
          isOpen={announcementModalOpen}
          onClose={() => setAnnouncementModalOpen(false)}
        />
      )}
    </div>
  )
}
