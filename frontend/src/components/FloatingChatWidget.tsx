import React, { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  MessageSquare,
  X,
  Maximize2,
  Send,
  Search,
  ChevronRight,
  Hash,
  Users,
  Sparkles,
  Receipt,
  CreditCard,
  FileText,
  Eye,
  Paperclip,
  Download,
  File as FileIcon,
} from 'lucide-react'
import { useMessagingStore } from '../store/messagingStore'
import { useAuthStore } from '../store/authStore'
import { AttachmentItem, ConversationItem, MessageItem, messagingApi } from '../api/messaging'
import api from '../api/client'
import { formatLastSeen } from '../pages/messaging/presenceUtils'
import InvoiceDetailModal from './InvoiceDetailModal'
import PaymentDetailModal from './PaymentDetailModal'
import DocumentPreviewModal from './document-preview/DocumentPreviewModal'
import type { PreviewSource } from './document-preview/types'

const toPersianDigits = (n: number | string) =>
  String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

const formatRials = (val: number | string) => {
  const num = Number(val) || 0
  return toPersianDigits(num.toLocaleString('fa-IR')) + ' ریال'
}

interface FloatingChatWidgetProps {
  positionClass?: string // e.g. 'bottom-7 left-24' for ERP, 'bottom-7 left-8' for Dashboards
}

export default function FloatingChatWidget({
  positionClass = 'bottom-7 left-24',
}: FloatingChatWidgetProps) {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const {
    conversations,
    activeConversationId,
    activeConversation,
    messages,
    fetchConversations,
    selectConversation,
    sendMessage,
    initWebSocket,
    presenceMap,
    lastSeenMap,
  } = useMessagingStore()

  const [open, setOpen] = useState(false)
  const [view, setView] = useState<'list' | 'chat'>('list')
  const [search, setSearch] = useState('')
  const [inputText, setInputText] = useState('')
  const [sending, setSending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentItem[]>([])
  const [previewSource, setPreviewSource] = useState<PreviewSource | null>(null)
  const [previewInvoice, setPreviewInvoice] = useState<{ id: string | number; initial?: any } | null>(null)
  const [previewPayment, setPreviewPayment] = useState<{ id: string | number; initial?: any } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const messagesEndRef = useRef<HTMLDivElement>(null)

  const handleAttachmentClick = (metadata: any) => {
    if (!metadata) return
    const entityType = String(metadata.entity_type || metadata.type || '').toLowerCase()
    const title = String(metadata.title || '').toLowerCase()
    const badge = String(metadata.badge || '').toLowerCase()

    if (
      entityType === 'invoice' ||
      title.includes('صورت‌حساب') ||
      badge.includes('صورت‌حساب') ||
      title.includes('فاکتور')
    ) {
      setPreviewInvoice({
        id: metadata.entity_id || metadata.code || metadata.letter_number,
        initial: metadata,
      })
    } else if (
      entityType === 'payment' ||
      title.includes('پرداخت') ||
      badge.includes('پرداخت')
    ) {
      setPreviewPayment({
        id: metadata.entity_id || metadata.code || metadata.tracking_number,
        initial: metadata,
      })
    } else if (
      entityType === 'correspondence' ||
      title.includes('نامه') ||
      badge.includes('نامه')
    ) {
      if (metadata.entity_id) {
        navigate(`/erp/office/correspondence/${metadata.entity_id}`)
        setOpen(false)
      }
    } else if (entityType === 'lead') {
      navigate('/erp/crm/leads')
      setOpen(false)
    } else if (entityType === 'opportunity') {
      navigate('/erp/crm/opportunities')
      setOpen(false)
    } else if (entityType === 'activity') {
      navigate('/erp/crm/activities')
      setOpen(false)
    }
  }

  const isOrbitEnabled =
    user?.is_superuser ||
    user?.role === 'admin' ||
    Boolean(user?.accessible_modules?.some((m) => m === 'orbit' || m === 'messaging'))

  // Initialize conversations and websocket connection (only if orbit is enabled)
  useEffect(() => {
    if (!isOrbitEnabled) return
    fetchConversations()
    initWebSocket()
  }, [isOrbitEnabled])

  // Auto-scroll on new messages in chat view
  useEffect(() => {
    if (view === 'chat' && open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
    }
  }, [messages, view, open, activeConversationId])

  // Total unread count
  const totalUnread = conversations.reduce(
    (acc, c) => acc + (c.unread_count || 0),
    0
  )

  const handleOpenConversation = async (conv: ConversationItem) => {
    await selectConversation(conv.id)
    setView('chat')
  }

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !activeConversationId) return
    setUploading(true)
    try {
      const att = await messagingApi.uploadAttachment(activeConversationId, file)
      setPendingAttachments((prev) => [...prev, att])
    } catch {
      // ignore upload error silently or keep UI clean
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const openAttachmentPreview = (att: AttachmentItem) => {
    setPreviewSource({
      file: {
        name: att.original_filename,
        mimeType: att.mime_type || 'application/octet-stream',
        sizeBytes: att.file_size,
      },
      getBlob: () => api.get(att.download_url, { responseType: 'blob' }).then((r) => r.data),
    })
  }

  const handleDownloadAttachment = async (att: AttachmentItem) => {
    try {
      const res = await api.get(att.download_url, { responseType: 'blob' })
      const url = URL.createObjectURL(res.data)
      const a = document.createElement('a')
      a.href = url
      a.download = att.original_filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1500)
    } catch {
      // ignore
    }
  }

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    const trimmed = inputText.trim()
    if ((!trimmed && pendingAttachments.length === 0) || sending) return
    setSending(true)
    setInputText('')
    const attIds = pendingAttachments.map((a) => a.id)
    setPendingAttachments([])
    try {
      await sendMessage(trimmed || 'فایل پیوست', attIds)
    } finally {
      setSending(false)
    }
  }

  const handleOpenFullOrbit = () => {
    setOpen(false)
    if (activeConversationId) {
      navigate(`/orbit/${activeConversationId}`)
    } else {
      navigate('/orbit')
    }
  }

  const getConversationTitle = (c: ConversationItem | null | undefined) => {
    if (!c) return 'گفتگو'
    if (c.kind === 'DIRECT') {
      if (c.other_user?.full_name) return c.other_user.full_name
      if (c.title && c.title.includes(' & ')) {
        const parts = c.title.split(' & ')
        const myName = (user ? user.full_name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username : '').trim()
        if (parts.length === 2 && myName) {
          return parts[0].trim() === myName ? parts[1].trim() : parts[0].trim()
        }
        if (parts.length === 2) {
          return parts[1].trim()
        }
      }
    }
    return c.title || c.other_user?.full_name || 'گفتگو'
  }

  const filteredConversations = conversations.filter((c) => {
    if (!search.trim()) return true
    const term = search.trim().toLowerCase()
    const convTitle = getConversationTitle(c)
    return convTitle.toLowerCase().includes(term)
  })

  const currentMessages: MessageItem[] =
    activeConversationId && messages[activeConversationId]
      ? messages[activeConversationId]
      : []

  const isDirect = activeConversation?.kind === 'DIRECT'
  const activeTitle = getConversationTitle(activeConversation)

  const isOnline =
    isDirect &&
    activeConversation?.other_user &&
    presenceMap[activeConversation.other_user.id] === 'online'

  if (!isOrbitEnabled) return null

  return (
    <>
      {/* Click outside to close */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[1px] lg:bg-transparent"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Pop-up Chat Drawer */}
      {open && (
        <div
          className={`fixed bottom-24 ${
            positionClass.includes('left-24') ? 'left-8 lg:left-24' : 'left-8'
          } z-50 flex h-[540px] max-h-[82vh] w-96 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl transition-all duration-200 animate-in fade-in slide-in-from-bottom-4 dark:border-nx-navy-border dark:bg-nx-navy`}
          style={{ transformOrigin: 'left bottom' }}
        >
          {/* Top Bar */}
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-gradient-to-r from-slate-50 to-white px-4 dark:border-nx-navy-border dark:from-nx-navy-elevated dark:to-nx-navy">
            <div className="flex items-center gap-2">
              {view === 'chat' && (
                <button
                  onClick={() => setView('list')}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-800 dark:text-nx-mist dark:hover:bg-nx-navy-border dark:hover:text-white"
                  title="بازگشت به فهرست گفتگوها"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              )}
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-nx-blue/15 text-nx-blue">
                <MessageSquare className="h-4 w-4" />
              </div>
              <div className="flex flex-col">
                <span className="text-xs font-bold text-slate-900 dark:text-white">
                  {view === 'chat' ? activeTitle : 'پیام‌رسان نکسیو (Orbit)'}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-nx-mist">
                  {view === 'chat'
                    ? isDirect && activeConversation?.other_user
                      ? formatLastSeen(
                          lastSeenMap[activeConversation.other_user.id] || activeConversation.other_user.last_seen_at,
                          isOnline
                        )
                      : `${activeConversation?.members_count || 1} عضو`
                    : totalUnread > 0
                    ? `${toPersianDigits(totalUnread)} پیام خوانده نشده`
                    : 'همکاری و پیام‌های سازمانی'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button
                onClick={handleOpenFullOrbit}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-nx-blue dark:text-nx-mist dark:hover:bg-nx-navy dark:hover:text-nx-blue"
                title="باز کردن محیط کامل Orbit"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <button
                onClick={() => setOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-nx-mist dark:hover:bg-nx-navy dark:hover:text-white"
                title="بستن"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Body */}
          {view === 'list' ? (
            <div className="flex flex-1 flex-col overflow-hidden bg-slate-50/50 dark:bg-nx-navy/50">
              {/* Search Bar */}
              <div className="border-b border-slate-200 p-2.5 dark:border-nx-navy-border">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 dark:border-nx-navy-border dark:bg-nx-navy-elevated">
                  <Search className="h-3.5 w-3.5 text-slate-400 dark:text-nx-mist" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="جستجو در گفتگوها و کانال‌ها…"
                    className="w-full bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-nx-mist/60"
                  />
                  {search && (
                    <button
                      onClick={() => setSearch('')}
                      className="text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>

              {/* Conversations List */}
              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 dark:divide-nx-navy-border/60">
                {filteredConversations.length === 0 ? (
                  <div className="flex h-48 flex-col items-center justify-center p-6 text-center text-xs text-slate-400 dark:text-nx-mist">
                    <MessageSquare className="mb-2 h-8 w-8 opacity-40" />
                    <span>گفتگویی یافت نشد.</span>
                  </div>
                ) : (
                  filteredConversations.map((c) => {
                    const title = getConversationTitle(c)
                    const userOnline =
                      c.kind === 'DIRECT' &&
                      c.other_user &&
                      presenceMap[c.other_user.id] === 'online'

                    return (
                      <div
                        key={c.id}
                        onClick={() => void handleOpenConversation(c)}
                        className="flex cursor-pointer items-center gap-3 p-3 transition hover:bg-slate-100/70 dark:hover:bg-nx-navy-elevated/70"
                      >
                        {/* Avatar */}
                        <div className="relative shrink-0">
                          {c.kind === 'DIRECT' ? (
                            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-200 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                              {c.other_user?.full_name?.charAt(0) || 'ک'}
                            </div>
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-nx-blue/15 text-nx-blue">
                              {c.kind === 'PROJECT' ? (
                                <Users className="h-5 w-5" />
                              ) : (
                                <Hash className="h-5 w-5" />
                              )}
                            </div>
                          )}
                          {userOnline && (
                            <span className="absolute bottom-0 end-0 h-3 w-3 rounded-full border-2 border-white bg-emerald-500 dark:border-nx-navy" />
                          )}
                        </div>

                        {/* Text Details */}
                        <div className="flex min-w-0 flex-1 flex-col">
                          <div className="flex items-center justify-between">
                            <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-100">
                              {title}
                            </span>
                            {c.unread_count > 0 && (
                              <span className="rounded-full bg-nx-blue px-1.5 py-0.5 text-[10px] font-bold text-white">
                                {toPersianDigits(c.unread_count)}
                              </span>
                            )}
                          </div>
                          {c.kind === 'DIRECT' && c.other_user && (
                            <span className="text-[10px] text-slate-400">
                              {formatLastSeen(
                                lastSeenMap[c.other_user.id] || c.other_user.last_seen_at,
                                userOnline
                              )}
                            </span>
                          )}
                          <p className="mt-0.5 truncate text-[11px] text-slate-500 dark:text-nx-mist">
                            {c.last_message_preview || 'پیامی وجود ندارد'}
                          </p>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>

              {/* Bottom Quick Launch Link */}
              <div className="border-t border-slate-200 bg-white p-2.5 text-center dark:border-nx-navy-border dark:bg-nx-navy-elevated">
                <button
                  onClick={handleOpenFullOrbit}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-nx-blue hover:underline"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>ورود به محیط کامل پیام‌رسان (Orbit) ↗</span>
                </button>
              </div>
            </div>
          ) : (
            /* Chat View */
            <div className="flex flex-1 flex-col overflow-hidden bg-slate-50/50 dark:bg-nx-navy/30">
              {/* Message Timeline */}
              <div className="flex-1 space-y-3 overflow-y-auto p-3">
                {currentMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-400 dark:text-nx-mist">
                    <span>شروع گفتگو در این کانال یا پیام مستقیم</span>
                  </div>
                ) : (
                  currentMessages.map((msg) => {
                    const isOwn = msg.sender?.id
                      ? msg.sender.id === user?.id
                      : msg.sender?.username !==
                        useMessagingStore.getState().activeConversation?.other_user?.username
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${
                          isOwn ? 'items-end' : 'items-start'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 px-1 text-[10px] text-slate-400 dark:text-nx-mist">
                          <span>{msg.sender?.full_name || 'کاربر'}</span>
                        </div>
                        <div
                          className={`mt-1 max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-sm ${
                            isOwn
                              ? 'orbit-bubble-own rounded-bl-none bg-nx-blue text-white'
                              : 'rounded-br-none border border-slate-200 bg-white text-slate-900 dark:border-zinc-600/80 dark:bg-zinc-800 dark:text-white'
                          }`}
                        >
                          {msg.metadata?.title && (
                            <div
                              onClick={(e) => {
                                e.stopPropagation()
                                handleAttachmentClick(msg.metadata)
                              }}
                              className={`mb-2 rounded-xl border p-2 text-[11px] cursor-pointer transition-all select-none shadow-xs group/att ${
                                isOwn
                                  ? 'border-white/20 bg-black/15 text-white hover:bg-black/25'
                                  : 'border-slate-200 bg-slate-50 text-slate-900 hover:bg-slate-100 dark:border-zinc-600 dark:bg-zinc-700/80 dark:text-white dark:hover:bg-zinc-700'
                              }`}
                              title="جهت مشاهده جزئیات کلیک کنید"
                            >
                              <div className="flex items-center justify-between gap-1 mb-1">
                                <div className="flex items-center gap-1.5 font-bold">
                                  {msg.metadata.entity_type === 'invoice' ||
                                  msg.metadata.title?.includes('صورت‌حساب') ||
                                  msg.metadata.badge?.includes('صورت‌حساب') ? (
                                    <Receipt className={`h-3.5 w-3.5 shrink-0 ${isOwn ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-400'}`} />
                                  ) : msg.metadata.entity_type === 'payment' ||
                                    msg.metadata.title?.includes('پرداخت') ||
                                    msg.metadata.badge?.includes('پرداخت') ? (
                                    <CreditCard className={`h-3.5 w-3.5 shrink-0 ${isOwn ? 'text-sky-200' : 'text-sky-600 dark:text-sky-400'}`} />
                                  ) : (
                                    <FileText className={`h-3.5 w-3.5 shrink-0 ${isOwn ? 'text-amber-200' : 'text-amber-600 dark:text-amber-400'}`} />
                                  )}
                                  <span className="line-clamp-1">
                                    {msg.metadata.badge || 'پیوست'}: {msg.metadata.title}
                                  </span>
                                </div>
                                <Eye className="h-3 w-3 opacity-70 group-hover/att:opacity-100 shrink-0" />
                              </div>

                              {msg.metadata.code && (
                                <div className="text-[10px] opacity-85 font-medium" dir="ltr">
                                  کد/شماره: {toPersianDigits(msg.metadata.code)}
                                </div>
                              )}

                              <div className={`mt-1.5 flex items-center justify-between pt-1 border-t text-[10px] font-semibold ${isOwn ? 'border-white/15' : 'border-slate-200 dark:border-zinc-600'}`}>
                                <span className={isOwn ? 'text-emerald-200' : 'text-emerald-700 dark:text-emerald-300'}>
                                  {msg.metadata.amount ? formatRials(msg.metadata.amount) : 'مشاهده جزئیات'}
                                </span>
                                <span className="underline opacity-90 group-hover/att:opacity-100 flex items-center gap-0.5">
                                  کارت و ریز اقلام ↗
                                </span>
                              </div>
                            </div>
                          )}
                          {msg.content && (
                            <p className="whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>
                          )}
                          {msg.attachments && msg.attachments.length > 0 && (
                            <div className={`mt-2 space-y-1.5 pt-1.5 border-t ${isOwn ? 'border-white/20' : 'border-slate-200 dark:border-zinc-600'}`}>
                              {msg.attachments.map((att) => (
                                <div
                                  key={att.id}
                                  className={`flex items-center justify-between gap-2 rounded-xl p-1.5 text-[11px] ${
                                    isOwn
                                      ? 'bg-black/15 text-white'
                                      : 'bg-slate-50 text-slate-800 border border-slate-200/80 dark:bg-zinc-700/80 dark:text-white dark:border-zinc-600'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => openAttachmentPreview(att)}
                                    className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-right hover:underline"
                                    title="مشاهده پیش‌نمایش"
                                  >
                                    <FileIcon className={`h-3.5 w-3.5 shrink-0 ${isOwn ? 'text-white/90' : 'text-nx-blue dark:text-nx-teal'}`} />
                                    <span className="truncate font-medium">{att.original_filename}</span>
                                  </button>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => openAttachmentPreview(att)}
                                      className="rounded p-1 hover:bg-white/20 dark:hover:bg-zinc-600"
                                      title="پیش‌نمایش"
                                    >
                                      <Eye className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDownloadAttachment(att)}
                                      className="rounded p-1 hover:bg-white/20 dark:hover:bg-zinc-600"
                                      title="دانلود"
                                    >
                                      <Download className="h-3 w-3" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    )
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={handleSend}
                className="border-t border-slate-200 bg-white p-2.5 dark:border-nx-navy-border dark:bg-nx-navy"
              >
                {pendingAttachments.length > 0 && (
                  <div className="mb-1.5 flex flex-wrap gap-1">
                    {pendingAttachments.map((att) => (
                      <span
                        key={att.id}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-0.5 text-[10px] text-slate-700 dark:bg-zinc-800 dark:text-slate-200"
                      >
                        <FileIcon className="h-3 w-3 text-nx-blue dark:text-nx-teal" />
                        <span className="max-w-[110px] truncate">{att.original_filename}</span>
                        <button
                          type="button"
                          onClick={() => setPendingAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                          className="text-slate-400 hover:text-rose-500"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 focus-within:border-nx-blue dark:border-nx-navy-border dark:bg-nx-navy-elevated">
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-lg p-1 text-slate-500 hover:bg-slate-200/70 hover:text-nx-blue dark:text-nx-mist dark:hover:bg-zinc-700 disabled:opacity-40"
                    title="پیوست فایل"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                  </button>
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="پیام خود را بنویسید…"
                    className="flex-1 bg-transparent text-xs text-slate-800 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-nx-mist"
                  />
                  <button
                    type="submit"
                    disabled={(!inputText.trim() && pendingAttachments.length === 0) || sending || uploading}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-nx-blue text-white transition hover:bg-nx-blue/90 disabled:opacity-40"
                    title="ارسال"
                  >
                    <Send className="h-3.5 w-3.5" />
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}

      {/* Floating Launcher Button */}
      <div
        className={`fixed ${positionClass} z-40 hidden flex-col items-end lg:flex pointer-events-none`}
      >
        <button
          onClick={() => setOpen((prev) => !prev)}
          aria-label="پیام‌رسان سازمانی (Orbit)"
          title="پیام‌رسان سازمانی نکسیو (Orbit)"
          className="pointer-events-auto relative grid h-14 w-14 place-items-center rounded-full bg-gradient-to-tr from-nx-blue to-indigo-600 text-white shadow-xl ring-4 ring-white transition-transform duration-300 hover:scale-105 active:scale-95 dark:ring-nx-navy"
        >
          <MessageSquare className="h-6 w-6" />

          {/* Unread badge */}
          {totalUnread > 0 && (
            <span className="absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white shadow-md ring-2 ring-white animate-pulse dark:ring-nx-navy">
              {toPersianDigits(totalUnread)}
            </span>
          )}
        </button>
      </div>

      {previewInvoice && (
        <InvoiceDetailModal
          invoiceIdOrCode={previewInvoice.id}
          initialData={previewInvoice.initial}
          onClose={() => setPreviewInvoice(null)}
        />
      )}

      {previewPayment && (
        <PaymentDetailModal
          paymentIdOrCode={previewPayment.id}
          initialData={previewPayment.initial}
          onClose={() => setPreviewPayment(null)}
        />
      )}

      {previewSource && (
        <DocumentPreviewModal
          source={previewSource}
          onClose={() => setPreviewSource(null)}
        />
      )}
    </>
  )
}
