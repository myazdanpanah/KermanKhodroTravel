import { useEffect, useState } from 'react'
import { X, Pin, BellOff, LogOut, Users, Trash2, Megaphone, UserPlus, ShieldCheck, ShieldOff } from 'lucide-react'
import { ConversationItem, UserSummary, messagingApi } from '../../../api/messaging'
import { useMessagingStore } from '../../../store/messagingStore'
import { useAuthStore } from '../../../store/authStore'
import { confirmAction } from '../../../components/ConfirmDialog'
import { useActionLock } from '../../../lib/useActionLock'
import UserAvatar from '../../../components/UserAvatar'
import { Button, Dialog, SearchInput, Surface } from '../../../components/ui'

interface Props {
  conversation: ConversationItem
  onClose: () => void
}

export default function ConversationDetailsDrawer({ conversation, onClose }: Props) {
  const { user: currentUser } = useAuthStore()
  const { togglePin, muteConversation, leaveConversation, fetchConversations, selectConversation } =
    useMessagingStore()

  const [loadingAction, setLoadingAction] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [directory, setDirectory] = useState<UserSummary[]>([])
  const [directoryLoading, setDirectoryLoading] = useState(false)
  const [selected, setSelected] = useState<number[]>([])
  const isDirect = conversation.kind === 'DIRECT'
  const isChannel = conversation.kind === 'CHANNEL'
  const isOwnerOrMod = conversation.members?.some(
    (m) => m.user.id === currentUser?.id && (m.role === 'OWNER' || m.role === 'MODERATOR')
  ) || currentUser?.role === 'admin'

  const peer = conversation.other_user
  const title = isDirect ? peer?.full_name || conversation.title || 'گفتگو' : conversation.title || 'گفتگو'

  // People already in the conversation cannot be added again, so the picker asks
  // for them to be left out (and filters again in case the list is stale) — the
  // list stays short and the 50-row cap goes to addable people.
  const memberKey = (conversation.members ?? []).map((m) => m.user.id).join(',')

  useEffect(() => {
    if (!addOpen) return
    let active = true
    const exclude = memberKey ? memberKey.split(',').map(Number) : []
    const term = search.trim()
    // Typing does not fire a request per keystroke: the list settles after a pause.
    const timer = window.setTimeout(() => {
      setDirectoryLoading(true)
      messagingApi
        .getUsers(term, exclude)
        .then((users) => {
          if (active) setDirectory(users.filter((u) => !exclude.includes(u.id)))
        })
        .catch(() => {
          if (active) setDirectory([])
        })
        .finally(() => {
          if (active) setDirectoryLoading(false)
        })
    }, term ? 250 : 0)
    return () => {
      active = false
      window.clearTimeout(timer)
    }
  }, [addOpen, search, memberKey])

  const refresh = async () => {
    await fetchConversations()
    await selectConversation(conversation.id)
  }

  const handleTogglePin = async () => {
    setLoadingAction(true)
    try {
      await togglePin(conversation.id)
      await fetchConversations()
    } finally {
      setLoadingAction(false)
    }
  }

  const handleMute = async (minutes: number) => {
    setLoadingAction(true)
    try {
      await muteConversation(conversation.id, minutes)
      await fetchConversations()
    } finally {
      setLoadingAction(false)
    }
  }

  const handleLeave = async () => {
    const confirmed = await confirmAction({
      title: 'خروج از گفتگو',
      message: 'از این گفتگو خارج شوید؟ پیام‌های قبلی برای دیگران باقی می‌ماند.',
      confirmText: 'خروج',
    })
    if (!confirmed) return
    setLoadingAction(true)
    try {
      await leaveConversation(conversation.id)
      await fetchConversations()
      onClose()
    } catch (e: any) {
      alert(e?.response?.data?.detail || 'خطا در خروج از گروه.')
    } finally {
      setLoadingAction(false)
    }
  }

  const { busy, runOnce } = useActionLock()
  const handleRemoveMember = (userId: number) => runOnce(async () => {
    if (!(await confirmAction({ message: 'آیا از حذف این کاربر اطمینان دارید؟' }))) return
    try {
      await messagingApi.removeMember(conversation.id, userId)
      await refresh()
    } catch (e: any) {
      alert(e?.response?.data?.detail || 'خطا در حذف عضو.')
    }
  })

  // Any member can be made an admin here — a channel's managers are its members.
  const handleToggleAdmin = (userId: number, isAdmin: boolean) => runOnce(async () => {
    try {
      await messagingApi.updateMemberRole(conversation.id, userId, isAdmin ? 'MEMBER' : 'MODERATOR')
      await refresh()
    } catch (e: any) {
      alert(e?.response?.data?.detail || 'خطا در تغییر نقش عضو.')
    }
  })

  const handleAddMembers = async () => {
    if (selected.length === 0) return
    try {
      await messagingApi.addMembers(conversation.id, selected)
      setAddOpen(false)
      setSelected([])
      setSearch('')
      await refresh()
    } catch (e: any) {
      alert(e?.response?.data?.detail || 'خطا در افزودن اعضا.')
    }
  }

  return (
    <div className="absolute inset-0 z-30 flex h-full w-full flex-col border-s border-nx-border bg-white sm:static sm:z-auto sm:w-80 dark:border-nx-navy-border dark:bg-nx-navy">
      <div className="flex items-center justify-between border-b border-nx-border p-4 dark:border-nx-navy-border">
        <h3 className="text-sm font-bold text-nx-navy dark:text-white">
          {isChannel ? 'مشخصات کانال' : 'مشخصات گفتگو'}
        </h3>
        <Button variant="ghost" size="sm" icon={X} onClick={onClose} aria-label="بستن مشخصات گفتگو" />
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {/* Identity card: the same photo the chat shows, so the drawer is recognisable */}
        <Surface padding="md" className="flex flex-col items-center text-center">
          {isDirect ? (
            <UserAvatar
              src={peer?.avatar_url || conversation.avatar}
              name={title}
              className="mb-3 h-16 w-16 text-xl"
            />
          ) : isChannel ? (
            <span className="mb-3 grid h-16 w-16 place-items-center rounded-2xl bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal dark:bg-nx-teal/20">
              <Megaphone className="h-8 w-8" />
            </span>
          ) : (
            <span className="mb-3 grid h-16 w-16 place-items-center rounded-2xl bg-nx-blue/10 text-nx-blue dark:bg-nx-blue/20 dark:text-nx-teal">
              <Users className="h-8 w-8" />
            </span>
          )}
          <h4 className="text-base font-bold text-nx-navy dark:text-white">{title}</h4>
          {isDirect && peer?.display_title ? (
            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">{peer.display_title}</p>
          ) : null}
          {!isDirect && (
            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">
              {conversation.members_count || conversation.members?.length || 0} عضو
              {isChannel ? ' · فقط مدیران پیام می‌گذارند' : ''}
            </p>
          )}
          {conversation.description && (
            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">{conversation.description}</p>
          )}
        </Surface>

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant={conversation.is_pinned ? 'primary' : 'secondary'}
            size="sm"
            icon={Pin}
            loading={loadingAction}
            onClick={handleTogglePin}
          >
            {conversation.is_pinned ? 'حذف سنجاق' : 'سنجاق'}
          </Button>
          <Button
            variant={conversation.is_muted ? 'primary' : 'secondary'}
            size="sm"
            icon={BellOff}
            loading={loadingAction}
            onClick={() => handleMute(conversation.is_muted ? 0 : 1440)}
          >
            {conversation.is_muted ? 'فعال‌سازی صدا' : 'بی‌صدا کردن'}
          </Button>
        </div>

        {!isDirect && (
          <Surface padding="sm" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-nx-navy dark:text-nx-mist">
                اعضای {isChannel ? 'کانال' : 'گروه'} ({conversation.members?.length || 0})
              </p>
              {isOwnerOrMod && (
                <Button
                  variant="ghost"
                  size="sm"
                  icon={UserPlus}
                  onClick={() => setAddOpen(true)}
                  title="افزودن عضو"
                  aria-label="افزودن عضو"
                />
              )}
            </div>
            <div className="max-h-60 space-y-1 overflow-y-auto">
              {conversation.members?.map((m) => {
                const isAdmin = m.role === 'OWNER' || m.role === 'MODERATOR'
                return (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 hover:bg-nx-cream/60 dark:hover:bg-nx-navy-elevated/50"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar
                        src={m.user.avatar_url}
                        name={m.user.full_name || m.user.username}
                        className="h-7 w-7 text-[11px]"
                      />
                      <div className="min-w-0">
                        <div className="truncate text-xs font-semibold text-nx-navy dark:text-slate-200">
                          {m.user.full_name}
                        </div>
                        <div className="text-[10px] text-nx-muted dark:text-nx-mist">
                          {m.role === 'OWNER' ? 'مالک' : m.role === 'MODERATOR' ? (isChannel ? 'مدیر کانال' : 'مدیر گروه') : 'عضو'}
                        </div>
                      </div>
                    </div>

                    {isOwnerOrMod && m.role !== 'OWNER' && m.user.id !== currentUser?.id && (
                      <div className="flex shrink-0 items-center gap-0.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={isAdmin ? ShieldOff : ShieldCheck}
                          disabled={busy}
                          onClick={() => handleToggleAdmin(m.user.id, isAdmin)}
                          title={isAdmin ? 'سلب مدیریت' : 'ادمین کن'}
                          aria-label={isAdmin ? 'سلب مدیریت' : 'ادمین کن'}
                        />
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          disabled={busy}
                          onClick={() => handleRemoveMember(m.user.id)}
                          title="حذف از گفتگو"
                          aria-label="حذف از گفتگو"
                        />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </Surface>
        )}

        {!isDirect && (
          <div className="border-t border-nx-border pt-4 dark:border-nx-navy-border">
            <Button
              variant="danger"
              size="sm"
              icon={LogOut}
              className="w-full justify-center"
              loading={loadingAction}
              onClick={handleLeave}
            >
              خروج از گفتگو
            </Button>
          </div>
        )}
      </div>

      <Dialog
        open={addOpen}
        onOpenChange={setAddOpen}
        title="افزودن عضو"
        size="md"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAddOpen(false)}>
              انصراف
            </Button>
            <Button disabled={selected.length === 0} onClick={() => void handleAddMembers()}>
              افزودن {selected.length > 0 ? `(${selected.length})` : ''}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <SearchInput value={search} onChange={setSearch} placeholder="جستجوی همکاران…" />
          {/* A fixed height keeps the dialog still while results change, and the
              list owns its scroll so a long directory never drags the page. */}
          <div className="h-72 space-y-1 overflow-y-auto overscroll-contain pe-1 [scrollbar-gutter:stable]">
            {directory.length === 0 ? (
              <p className="px-2 py-3 text-xs text-nx-muted dark:text-nx-mist">
                {directoryLoading ? 'در حال جستجو…' : search.trim() ? 'کاربری با این جستجو پیدا نشد.' : 'همهٔ همکاران عضو این گفتگو هستند.'}
              </p>
            ) : (
              directory.map((u) => {
              const checked = selected.includes(u.id)
              return (
                <div
                  key={u.id}
                  onClick={() =>
                    setSelected((prev) => (checked ? prev.filter((id) => id !== u.id) : [...prev, u.id]))
                  }
                  className="flex h-9 cursor-pointer items-center gap-2 rounded-lg px-2 text-xs hover:bg-nx-cream/60 dark:hover:bg-nx-navy-elevated/50"
                >
                  <UserAvatar src={u.avatar_url} name={u.full_name || u.username} className="h-7 w-7 text-[11px]" />
                  <span className="min-w-0 flex-1 truncate font-medium text-nx-navy dark:text-slate-200">
                    {u.full_name || u.username}
                  </span>
                  {checked && <ShieldCheck className="h-4 w-4 shrink-0 text-nx-blue" aria-hidden="true" />}
                </div>
              )
              })
            )}
          </div>
        </div>
      </Dialog>
    </div>
  )
}
