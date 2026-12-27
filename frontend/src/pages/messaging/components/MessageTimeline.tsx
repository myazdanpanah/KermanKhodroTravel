import React, { useState, useRef, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Download,
  Smile,
  Edit2,
  Trash2,
  CheckCheck,
  Clock,
  AlertCircle,
  File,
  Eye,
  FileText,
  Receipt,
  CreditCard,
  Calendar,
  Hash,
  Target,
  TrendingUp,
  Copy,
  Play,
  Pause,
  Lock,
} from 'lucide-react'
import { MessageItem, AttachmentItem } from '../../../api/messaging'
import { messagingApi } from '../../../api/messaging'
import api from '../../../api/client'
import { useMessagingStore } from '../../../store/messagingStore'
import { useAuthStore } from '../../../store/authStore'
import DocumentPreviewModal from '../../../components/document-preview/DocumentPreviewModal'
import type { PreviewSource } from '../../../components/document-preview/types'
import { LetterPreviewModal, LetterData } from './LetterPreviewModal'
import InvoiceDetailModal from '../../../components/InvoiceDetailModal'
import PaymentDetailModal from '../../../components/PaymentDetailModal'
import {
  toPersianDigits,
  formatMessageTime,
  getMessageDateDivider,
  formatFullJalaliDateTime,
} from '../presenceUtils'
import { confirmAction } from '../../../components/ConfirmDialog'
import { useActionLock } from '../../../lib/useActionLock'
import { Button, ContextMenuArea, Spinner, inputClass } from '../../../components/ui'
import UserAvatar from '../../../components/UserAvatar'

interface Props {
  messages: MessageItem[]
}

const QUICK_EMOJIS = ['👍', '❤️', '👏', '😂', '🎉', '🚀', '✅']

const isImageAttachment = (att: AttachmentItem) => {
  if (att.mime_type && att.mime_type.startsWith('image/')) return true
  const ext = (att.original_filename || '').split('.').pop()?.toLowerCase()
  return ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext || '')
}

const isAudioAttachment = (att: AttachmentItem) => {
  const mime = (att.mime_type || '').toLowerCase()
  if (mime.startsWith('audio/')) return true
  if (mime.startsWith('video/') || mime.startsWith('image/')) return false
  const ext = (att.original_filename || '').split('.').pop()?.toLowerCase()
  return ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'opus', 'flac', 'webm'].includes(ext || '')
}

const MESSAGE_LOCK_MINUTES = 15
const MESSAGE_LOCK_MS = MESSAGE_LOCK_MINUTES * 60 * 1000
const WAVEFORM_BARS = 36

const isMessageLocked = (msg: MessageItem, now = Date.now()) => {
  if (msg.is_locked === true) return true
  const created = new Date(msg.created_at).getTime()
  return Number.isFinite(created) && now - created > MESSAGE_LOCK_MS
}

const formatAudioTime = (seconds: number) => {
  const safe = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

const buildFallbackWaveform = (seed: string) => {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return Array.from({ length: WAVEFORM_BARS }, (_, index) => {
    hash = Math.imul(hash ^ (hash >>> 15), 2246822507)
    hash = Math.imul(hash ^ (hash >>> 13), 3266489909)
    hash ^= hash >>> 16
    const value = (hash >>> 0) / 4294967295
    const envelope = 0.55 + 0.45 * Math.sin(((index + 0.5) / WAVEFORM_BARS) * Math.PI)
    return Math.max(0.18, Math.min(1, (0.22 + value * 0.78) * envelope))
  })
}

async function extractWaveform(blob: Blob, bars: number): Promise<number[] | null> {
  const AudioCtor =
    window.AudioContext ||
    (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!AudioCtor) return null
  let context: AudioContext | null = null
  try {
    context = new AudioCtor()
    const audioBuffer = await context.decodeAudioData((await blob.arrayBuffer()).slice(0))
    const channel = audioBuffer.getChannelData(0)
    if (!channel.length) return null
    const blockSize = Math.max(1, Math.floor(channel.length / bars))
    const peaks: number[] = []
    for (let bar = 0; bar < bars; bar++) {
      const start = bar * blockSize
      const end = Math.min(channel.length, start + blockSize)
      let peak = 0
      for (let i = start; i < end; i++) {
        const sample = Math.abs(channel[i])
        if (sample > peak) peak = sample
      }
      peaks.push(peak)
    }
    const maxPeak = Math.max(...peaks, 0.0001)
    return peaks.map((peak) => Math.max(0.14, Math.min(1, peak / maxPeak)))
  } catch {
    return null
  } finally {
    try {
      await context?.close()
    } catch {
      // AudioContext may already be closed or suspended.
    }
  }
}

function ChatImageAttachment({
  att,
  onOpenPreview,
  onDownload,
}: {
  att: AttachmentItem
  onOpenPreview: (att: AttachmentItem) => void
  onDownload: (att: AttachmentItem) => void
}) {
  const [src, setSrc] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    api
      .get(att.download_url, { responseType: 'blob' })
      .then((res) => {
        if (active) {
          const url = URL.createObjectURL(new Blob([res.data], { type: att.mime_type || 'image/jpeg' }))
          setSrc(url)
          setLoading(false)
        }
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [att.download_url, att.mime_type])

  return (
    <div className="group relative my-1 max-w-[280px] sm:max-w-[340px] overflow-hidden rounded-xl border border-black/10 dark:border-white/10 shadow-sm transition hover:shadow-md">
      {loading ? (
        <div className="flex h-44 w-full items-center justify-center bg-slate-100 dark:bg-zinc-800">
          <Spinner size="md" />
        </div>
      ) : src ? (
        <img
          src={src}
          alt={att.original_filename}
          onClick={() => onOpenPreview(att)}
          className="max-h-80 w-full cursor-pointer object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          loading="lazy"
        />
      ) : (
        <div
          onClick={() => onOpenPreview(att)}
          className="flex h-28 cursor-pointer items-center justify-center bg-slate-100 p-3 text-xs text-slate-500 dark:bg-zinc-800 dark:text-zinc-400"
        >
          <span>کلیک جهت مشاهده تصویر: {att.original_filename}</span>
        </div>
      )}

      {/* Floating Action Overlay on Hover */}
      <div className="absolute inset-0 pointer-events-none bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-2 text-white text-[11px]">
        <span className="truncate max-w-[190px] drop-shadow">{att.original_filename}</span>
        <div className="pointer-events-auto flex items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onOpenPreview(att)
            }}
            className="rounded p-1 bg-black/40 hover:bg-black/70 backdrop-blur-sm transition"
            title="مشاهده تصویر در اندازه اصلی"
          >
            <Eye className="h-3.5 w-3.5 text-white" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onDownload(att)
            }}
            className="rounded p-1 bg-black/40 hover:bg-black/70 backdrop-blur-sm transition"
            title="دانلود تصویر"
          >
            <Download className="h-3.5 w-3.5 text-white" />
          </button>
        </div>
      </div>
    </div>
  )
}

function ChatAudioAttachment({
  att,
  onDownload,
  isMe,
  durationSeconds,
}: {
  att: AttachmentItem
  onDownload: (att: AttachmentItem) => void
  isMe: boolean
  durationSeconds?: number
}) {
  const [src, setSrc] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(() => {
    const initial = Number(durationSeconds) || 0
    return initial > 0 ? initial : 0
  })
  const [waveform, setWaveform] = useState<number[]>(() => buildFallbackWaveform(att.id))
  const audioRef = useRef<HTMLAudioElement>(null)

  useEffect(() => {
    let active = true
    let url = ''
    setLoading(true)
    setPlaying(false)
    setCurrentTime(0)
    setWaveform(buildFallbackWaveform(att.id))
    const initialDuration = Number(durationSeconds) || 0
    setDuration(initialDuration > 0 ? initialDuration : 0)

    api
      .get(att.download_url, { responseType: 'blob' })
      .then(async (res) => {
        if (!active) return
        const blob = new Blob([res.data], { type: att.mime_type || 'audio/webm' })
        url = URL.createObjectURL(blob)
        setSrc(url)
        setLoading(false)
        const peaks = await extractWaveform(blob, WAVEFORM_BARS)
        if (active && peaks) setWaveform(peaks)
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [att.download_url, att.id, att.mime_type, durationSeconds])

  const togglePlay = async () => {
    const audio = audioRef.current
    if (!audio) return
    if (audio.paused) {
      try {
        await audio.play()
      } catch {
        // The browser may block playback until the audio is ready.
      }
    } else {
      audio.pause()
    }
  }

  const seekTo = (value: number) => {
    const next = Math.max(0, Math.min(value, duration || 0))
    setCurrentTime(next)
    if (audioRef.current) audioRef.current.currentTime = next
  }

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0
  const displayTime = playing || currentTime > 0 ? currentTime : duration

  return (
    <div
      dir="ltr"
      className={`my-1 flex w-full min-w-[240px] max-w-[330px] items-center gap-2 rounded-2xl border p-2 ${
        isMe
          ? 'border-white/20 bg-black/15 text-white'
          : 'border-slate-200 bg-slate-50 text-slate-800 dark:border-zinc-600 dark:bg-zinc-700/80 dark:text-white'
      }`}
    >
      <button
        type="button"
        onClick={() => void togglePlay()}
        disabled={!src}
        className={`grid h-9 w-9 shrink-0 place-items-center rounded-full transition disabled:opacity-60 ${
          isMe ? 'bg-white/20 hover:bg-white/30 text-white' : 'bg-nx-blue text-white hover:bg-nx-blue/90'
        }`}
        title={playing ? 'توقف پخش' : 'پخش پیام صوتی'}
        aria-label={playing ? 'توقف پخش پیام صوتی' : 'پخش پیام صوتی'}
      >
        {loading ? (
          <Spinner size="sm" aria-label="در حال بارگذاری پیام صوتی" />
        ) : playing ? (
          <Pause className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Play className="h-4 w-4 translate-x-[1px]" aria-hidden="true" />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <div className="relative flex h-8 items-center">
          <div className="flex h-full w-full items-center justify-between gap-[2px]" aria-hidden="true">
            {waveform.map((peak, index) => {
              const active = progress > 0 && (index + 0.5) / waveform.length <= progress
              return (
                <span
                  key={`${att.id}-${index}`}
                  className={`min-w-[1.5px] flex-1 rounded-full transition-colors duration-150 ${
                    isMe
                      ? active
                        ? 'bg-white'
                        : 'bg-white/35'
                      : active
                        ? 'bg-nx-blue dark:bg-nx-teal'
                        : 'bg-slate-300 dark:bg-zinc-500'
                  }`}
                  style={{ height: `${Math.max(4, Math.round(peak * 28))}px` }}
                />
              )
            })}
          </div>
          {src && (
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.05}
              value={Math.min(currentTime, duration || 1)}
              onChange={(event) => seekTo(Number(event.target.value))}
              aria-label="جای پخش پیام صوتی"
              dir="ltr"
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          )}
        </div>
        <div className="mt-0.5 flex items-center justify-between font-mono text-[10px] tabular-nums opacity-85">
          <span>{toPersianDigits(formatAudioTime(displayTime))}</span>
          {playing && <span className="sr-only">در حال پخش</span>}
        </div>
      </div>

      <button
        type="button"
        onClick={() => onDownload(att)}
        className={`shrink-0 rounded-lg p-1.5 transition ${isMe ? 'hover:bg-white/20' : 'hover:bg-slate-200 dark:hover:bg-zinc-600'}`}
        title="دانلود پیام صوتی"
        aria-label="دانلود پیام صوتی"
      >
        <Download className="h-3.5 w-3.5" />
      </button>

      <audio
        ref={audioRef}
        src={src || undefined}
        preload="metadata"
        className="hidden"
        onLoadedMetadata={(event) => {
          const value = event.currentTarget.duration
          if (Number.isFinite(value) && value > 0) setDuration(value)
        }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setCurrentTime(0)
        }}
      />
    </div>
  )
}

export default function MessageTimeline({ messages }: Props) {
  const navigate = useNavigate()
  const { user: currentUser } = useAuthStore()
  const { editMessage, deleteMessage, addReaction, removeReaction } = useMessagingStore()
  const bottomRef = useRef<HTMLDivElement>(null)

  const [clockNow, setClockNow] = useState(() => Date.now())
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editContent, setEditContent] = useState('')
  const [activeEmojiMsgId, setActiveEmojiMsgId] = useState<string | null>(null)

  // Document preview states
  const [previewSource, setPreviewSource] = useState<PreviewSource | null>(null)
  const [letterPreview, setLetterPreview] = useState<LetterData | null>(null)
  const [selectedInvoice, setSelectedInvoice] = useState<{ id: string | number; initial?: any } | null>(null)
  const [selectedPayment, setSelectedPayment] = useState<{ id: string | number; initial?: any } | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  // The 15-minute edit/delete lock can expire while the chat stays open.
  useEffect(() => {
    const timer = window.setInterval(() => setClockNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  }

  const formatRials = (val?: number) => {
    if (val === undefined || val === null) return ''
    return toPersianDigits(Number(val).toLocaleString('fa-IR')) + ' ریال'
  }

  const handleStartEdit = (msg: MessageItem) => {
    if (isMessageLocked(msg)) return
    setEditingId(msg.id)
    setEditContent(msg.content)
  }

  const handleSaveEdit = async (msgId: string) => {
    if (!editContent.trim()) return
    try {
      await editMessage(msgId, editContent.trim())
    } catch (err: any) {
      alert(err?.response?.data?.detail || 'امکان ویرایش این پیام وجود ندارد.')
    } finally {
      setEditingId(null)
    }
  }

  const handleReactionClick = (msg: MessageItem, emoji: string) => {
    const existing = msg.reactions?.find((r) => r.emoji === emoji && r.user_id === currentUser?.id)
    if (existing) {
      removeReaction(msg.id, existing.id)
    } else {
      addReaction(msg.id, emoji)
    }
    setActiveEmojiMsgId(null)
  }

  const { busy, runOnce } = useActionLock()
  const handleDeleteMessage = (msgId: string) => runOnce(async () => {
    if (!(await confirmAction({ message: 'آیا از حذف این پیام اطمینان دارید؟' }))) return
    try {
      await deleteMessage(msgId)
    } catch (err: any) {
      alert(err?.response?.data?.detail || 'خطا در حذف پیام.')
    }
  })

  const handleDownloadFile = async (att: AttachmentItem) => {
    try {
      const res = await api.get(att.download_url, { responseType: 'blob' })
      const blobUrl = URL.createObjectURL(
        new Blob([res.data], { type: att.mime_type || 'application/octet-stream' })
      )
      const a = document.createElement('a')
      a.href = blobUrl
      a.download = att.original_filename
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(blobUrl)
    } catch {
      alert('خطا در دانلود فایل.')
    }
  }

  const openAttachmentPreview = (att: AttachmentItem) => {
    setPreviewSource({
      file: {
        name: att.original_filename,
        mimeType: att.mime_type,
        sizeBytes: att.file_size,
      },
      getBlob: () =>
        api
          .get(att.download_url, { responseType: 'blob' })
          .then((r) => r.data),
    })
  }

  const openInvoicePreview = (invId: string, invoiceCode: string) => {
    setPreviewSource({
      file: {
        name: `صورت‌حساب_${invoiceCode || invId}.pdf`,
        mimeType: 'application/pdf',
        sizeBytes: 0,
      },
      getBlob: () =>
        api
          .get(`/billing/invoices/${invId}/download-pdf/`, { responseType: 'blob' })
          .then((r) => r.data),
    })
  }

  const openLetterPreview = async (letterId: string) => {
    try {
      const data = await messagingApi.getEntityPreview('correspondence', letterId)
      setLetterPreview(data)
    } catch {
      alert('خطا در دریافت اطلاعات نامه اداری.')
    }
  }

  const handleLetterAttachmentPreview = (att: { name: string; content_type: string; size_bytes: number; download_url: string }) => {
    setLetterPreview(null)
    setPreviewSource({
      file: {
        name: att.name,
        mimeType: att.content_type,
        sizeBytes: att.size_bytes,
      },
      getBlob: () =>
        api
          .get(att.download_url, { responseType: 'blob' })
          .then((r) => r.data),
    })
  }

  return (
    <div className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
      {messages.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
          <p className="text-sm font-medium">هنوز پیامی در این گفتگو ارسال نشده است.</p>
          <p className="text-xs text-slate-400 mt-1">اولین نفری باشید که گفتگو را شروع می‌کند!</p>
        </div>
      ) : (
        (() => {
          let lastDateDivider = ''
          return messages.map((msg, index) => {
            const isMe = msg.sender?.id === currentUser?.id
            const isDeleted = !!msg.deleted_at
            const isSystem = msg.message_type === 'SYSTEM'
            const isAnnouncement = msg.message_type === 'ANNOUNCEMENT'
            const isEntityLink = msg.message_type === 'ENTITY_LINK' || !!msg.metadata?.entity_type
            const entity = msg.metadata
            const isEditing = editingId === msg.id
            const isLocked = isMessageLocked(msg, clockNow)
            const canEditMessage = isMe && !isDeleted && !isEntityLink && !isLocked && Boolean(msg.content.trim())
            const canDeleteMessage =
              (isMe || currentUser?.role === 'admin' || currentUser?.role === 'ceo') &&
              !isDeleted &&
              !isLocked

            const currentDateDivider = getMessageDateDivider(msg.created_at)
            const showDateDivider = currentDateDivider && currentDateDivider !== lastDateDivider
            if (showDateDivider) {
              lastDateDivider = currentDateDivider
            }

            // iMessage grouping: consecutive messages from one sender inside five
            // minutes share a run — one avatar, one name, and only the bubble that
            // closes the run gets the small tail corner.
            const prev = messages[index - 1]
            const next = messages[index + 1]
            const continuesRun = (a?: (typeof messages)[number], b?: (typeof messages)[number]) =>
              Boolean(
                a &&
                  b &&
                  a.sender?.id === b.sender?.id &&
                  a.message_type === b.message_type &&
                  a.message_type !== 'SYSTEM' &&
                  !a.deleted_at &&
                  !b.deleted_at &&
                  Math.abs(new Date(b.created_at).getTime() - new Date(a.created_at).getTime()) < 5 * 60 * 1000 &&
                  getMessageDateDivider(a.created_at) === getMessageDateDivider(b.created_at)
              )
            const isFirstOfRun = !continuesRun(prev, msg)
            const isLastOfRun = !continuesRun(msg, next)

            return (
              <React.Fragment key={msg.id}>
                {/* Jalali Date Divider Separator */}
                {showDateDivider && (
                  <div className="flex items-center justify-center my-4 select-none">
                    <div className="h-px flex-1 bg-slate-200/80 dark:bg-nx-navy-border/80" />
                    <span className="mx-3 rounded-full bg-slate-100/90 px-3.5 py-0.5 text-[11px] font-bold text-slate-700 border border-slate-200/80 shadow-xs dark:bg-zinc-800 dark:border-zinc-700 dark:text-slate-200">
                      {currentDateDivider}
                    </span>
                    <div className="h-px flex-1 bg-slate-200/80 dark:bg-nx-navy-border/80" />
                  </div>
                )}

                {isSystem ? (
                  <div className="flex justify-center my-2">
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-[11px] font-medium text-slate-600 dark:bg-zinc-800 dark:text-slate-200 border border-slate-200/60 dark:border-zinc-700 shadow-xs">
                      {msg.content}
                    </span>
                  </div>
                ) : (
                  <ContextMenuArea
                    label={`گزینه‌های پیام ${msg.sender?.full_name || msg.sender?.username || ''}`}
                    items={[
                      {
                        label: 'کپی متن پیام',
                        icon: Copy,
                        disabled: !msg.content,
                        onSelect: () => {
                          void navigator.clipboard?.writeText(msg.content).catch(() => undefined)
                        },
                      },
                      ...(canEditMessage
                        ? [
                            {
                              label: 'ویرایش پیام',
                              icon: Edit2,
                              onSelect: () => handleStartEdit(msg),
                            },
                          ]
                        : []),
                      ...(canDeleteMessage
                        ? [
                            {
                              label: 'حذف پیام',
                              icon: Trash2,
                              destructive: true,
                              disabled: busy,
                              onSelect: () => handleDeleteMessage(msg.id),
                            },
                          ]
                        : []),
                    ]}
                  >
                  <div
                    className={`group flex items-end gap-2 ${isMe ? 'flex-row-reverse' : 'flex-row'} ${
                      isFirstOfRun ? 'mt-3' : 'mt-0.5'
                    }`}
                  >
                    {/* One avatar per run; an empty slot keeps the column aligned */}
                    {isFirstOfRun ? (
                      <UserAvatar
                        src={msg.sender?.avatar_url || (isMe ? currentUser?.avatar_url : '')}
                        name={msg.sender?.full_name || msg.sender?.username || currentUser?.full_name}
                        className="h-7 w-7 text-[11px]"
                      />
                    ) : (
                      <span aria-hidden="true" className="h-7 w-7 shrink-0" />
                    )}

                    {/* Message Bubble Container */}
                    <div className={`relative max-w-[78%] md:max-w-[65%] ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
                      {/* Author Name (first message of a run only) */}
                      {!isMe && isFirstOfRun && (
                        <span className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 px-1">
                          {msg.sender?.full_name || msg.sender?.username}
                        </span>
                      )}

                      {/* Bubble */}
                      <div
                        className={`relative rounded-[20px] px-3.5 py-2 text-sm transition-colors ${
                          isAnnouncement
                            ? 'bg-amber-50 text-amber-950 ring-1 ring-amber-500/40 dark:bg-amber-950/60 dark:text-amber-100'
                            : isDeleted
                            ? 'bg-slate-100 italic text-slate-500 dark:bg-zinc-800/70 dark:text-slate-300'
                            : isMe
                            ? 'orbit-bubble-own bg-nx-blue text-white'
                            : 'bg-nx-cream text-nx-navy dark:bg-nx-navy-elevated dark:text-white'
                        } ${isLastOfRun ? (isMe ? 'rounded-bl-[7px]' : 'rounded-br-[7px]') : ''}`}
                      >
                        {/* Announcement Badge */}
                        {isAnnouncement && (
                          <div className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase tracking-wider">
                            <span>📢 اطلاعیه رسمی</span>
                          </div>
                        )}

                        {/* Cross-System Entity Link Card */}
                        {isEntityLink && entity && (
                          <div
                            className={`mb-2.5 rounded-xl border p-3 shadow-xs transition ${
                              isMe
                                ? 'border-white/25 bg-black/15 text-white shadow-sm'
                                : 'border-slate-200/90 bg-slate-50 text-slate-900 dark:border-zinc-600 dark:bg-zinc-700/80 dark:text-white'
                            }`}
                          >
                            {/* Top Entity Bar */}
                            <div className="flex items-center justify-between border-b border-black/10 dark:border-white/10 pb-2 mb-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`flex h-6 w-6 items-center justify-center rounded-lg text-xs ${
                                    entity.entity_type === 'correspondence'
                                      ? isMe
                                        ? 'bg-white/20 text-white'
                                        : 'bg-blue-100 text-blue-700 dark:bg-blue-900/60 dark:text-blue-300'
                                      : entity.entity_type === 'invoice'
                                      ? isMe
                                        ? 'bg-emerald-400/30 text-white'
                                        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300'
                                      : isMe
                                      ? 'bg-sky-400/30 text-white'
                                      : 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-300'
                                  }`}
                                >
                                  {entity.entity_type === 'correspondence' && <FileText className="h-3.5 w-3.5" />}
                                  {entity.entity_type === 'invoice' && <Receipt className="h-3.5 w-3.5" />}
                                  {entity.entity_type === 'payment' && <CreditCard className="h-3.5 w-3.5" />}
                                  {entity.entity_type === 'lead' && <Target className="h-3.5 w-3.5" />}
                                  {entity.entity_type === 'opportunity' && <TrendingUp className="h-3.5 w-3.5" />}
                                  {entity.entity_type === 'activity' && <Calendar className="h-3.5 w-3.5" />}
                                </span>
                                <span className="font-bold text-xs">{entity.badge || 'سند یکپارچه'}</span>
                              </div>
                              {entity.status && (
                                <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                                  isMe ? 'bg-white/20 text-white' : 'bg-black/10 dark:bg-white/10'
                                }`}>
                                  {entity.status}
                                </span>
                              )}
                            </div>

                            {/* Main Title & Details */}
                            <div>
                              <h4 className="font-bold text-sm leading-snug line-clamp-1">{entity.title}</h4>
                              {entity.subtitle && (
                                <p className={`mt-0.5 text-xs ${isMe ? 'text-white/80' : 'text-slate-500 dark:text-nx-mist'}`}>
                                  {entity.subtitle}
                                </p>
                              )}
                              {entity.period_range && (
                                <p className={`mt-0.5 text-[11px] ${isMe ? 'text-white/80' : 'text-slate-400 dark:text-nx-mist'}`}>
                                  بازه زمانی: {toPersianDigits(entity.period_range)}
                                </p>
                              )}
                            </div>

                            {/* Meta Pills */}
                            <div className={`mt-2 flex flex-wrap items-center gap-3 text-xs ${isMe ? 'text-white/85' : 'text-slate-600 dark:text-nx-mist'}`}>
                              {entity.code && (
                                <span className="flex items-center gap-1 font-medium text-[11px]">
                                  <Hash className="h-3 w-3 opacity-70" />
                                  {toPersianDigits(entity.code)}
                                </span>
                              )}
                              {entity.date && (
                                <span className="flex items-center gap-1">
                                  <Calendar className="h-3 w-3 opacity-70" />
                                  {toPersianDigits(entity.date)}
                                </span>
                              )}
                              {entity.amount !== undefined && (
                                <span className={`font-bold ${isMe ? 'text-emerald-200' : 'text-emerald-600 dark:text-emerald-400'}`}>
                                  {formatRials(entity.amount)}
                                </span>
                              )}
                            </div>

                            {/* Action Buttons: Preview & Download */}
                            <div className="mt-3 flex items-center gap-2 pt-2 border-t border-black/10 dark:border-white/10">
                              {entity.entity_type === 'correspondence' && (
                                <button
                                  type="button"
                                  onClick={() => openLetterPreview(entity.entity_id)}
                                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold shadow-xs transition ${
                                    isMe
                                      ? 'bg-white text-nx-blue hover:bg-slate-100 shadow-xs'
                                      : 'bg-nx-blue text-white hover:bg-nx-blue/90 shadow-xs'
                                  }`}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>مشاهده متن نامه</span>
                                </button>
                              )}

                              {entity.entity_type === 'invoice' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setSelectedInvoice({ id: entity.entity_id || entity.code, initial: entity })}
                                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold shadow-xs transition ${
                                      isMe
                                        ? 'bg-white text-emerald-800 hover:bg-slate-100'
                                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                    }`}
                                  >
                                    <Receipt className="h-3.5 w-3.5" />
                                    <span>کارت و ریز اقلام</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openInvoicePreview(entity.entity_id, entity.code)}
                                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold shadow-xs transition ${
                                      isMe
                                        ? 'bg-white/20 text-white hover:bg-white/30'
                                        : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-nx-navy-elevated dark:text-white'
                                    }`}
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                    <span>پیش‌نمایش PDF</span>
                                  </button>
                                  <a
                                    href={`/api/v1/billing/invoices/${entity.entity_id}/download-pdf/`}
                                    download
                                    className={`flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium transition ${
                                      isMe
                                        ? 'bg-black/20 text-white hover:bg-black/30'
                                        : 'bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-nx-navy-elevated dark:text-white'
                                    }`}
                                  >
                                    <Download className="h-3.5 w-3.5" />
                                    <span>دانلود</span>
                                  </a>
                                </>
                              )}

                              {entity.entity_type === 'payment' && (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPayment({ id: entity.entity_id || entity.code || entity.tracking_number, initial: entity })}
                                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold shadow-xs transition ${
                                      isMe
                                        ? 'bg-white text-sky-800 hover:bg-slate-100'
                                        : 'bg-sky-600 text-white hover:bg-sky-700'
                                    }`}
                                  >
                                    <CreditCard className="h-3.5 w-3.5" />
                                    <span>کارت پرداخت</span>
                                  </button>
                                  <span className="text-[11px] font-mono opacity-90">
                                    رهگیری: {toPersianDigits(entity.tracking_number || entity.code)}
                                  </span>
                                </div>
                              )}

                              {(entity.entity_type === 'lead' || entity.entity_type === 'opportunity' || entity.entity_type === 'activity') && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const route =
                                      entity.entity_type === 'lead'
                                        ? '/erp/crm/leads'
                                        : entity.entity_type === 'opportunity'
                                          ? '/erp/crm/opportunities'
                                          : '/erp/crm/activities'
                                    navigate(route)
                                  }}
                                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-bold shadow-xs transition ${
                                    isMe
                                      ? 'bg-white text-nx-blue hover:bg-slate-100'
                                      : 'bg-nx-blue text-white hover:bg-nx-blue/90'
                                  }`}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>مشاهده در CRM</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Content / Edit Form */}
                        {isEditing ? (
                          <div className="space-y-2 min-w-[200px]">
                            <textarea
                              value={editContent}
                              onChange={(e) => setEditContent(e.target.value)}
                              className={inputClass}
                              rows={2}
                            />
                            <div className="flex justify-end gap-1.5">
                              <Button variant="secondary" size="sm" onClick={() => setEditingId(null)}>
                                انصراف
                              </Button>
                              <Button size="sm" onClick={() => handleSaveEdit(msg.id)}>
                                ذخیره
                              </Button>
                            </div>
                          </div>
                        ) : (
                          msg.content && (
                            <div className="whitespace-pre-wrap break-words leading-relaxed">
                              {msg.content}
                            </div>
                          )
                        )}

                        {/* Attachments: Images rendered inline like Telegram/Slack, files as chips */}
                        {msg.attachments && msg.attachments.length > 0 && (
                          <div className={`mt-2 space-y-1.5 pt-2 border-t ${isMe ? 'border-white/20' : 'border-slate-200/80 dark:border-zinc-600'}`}>
                            {/* Inline Images */}
                            {msg.attachments.filter(isImageAttachment).map((att) => (
                              <ChatImageAttachment
                                key={att.id}
                                att={att}
                                onOpenPreview={openAttachmentPreview}
                                onDownload={handleDownloadFile}
                              />
                            ))}

                            {/* Voice Notes */}
                            {msg.attachments.filter(isAudioAttachment).map((att) => (
                              <ChatAudioAttachment
                                key={att.id}
                                att={att}
                                onDownload={handleDownloadFile}
                                isMe={isMe}
                                durationSeconds={
                                  typeof msg.metadata?.duration_seconds === 'number'
                                    ? msg.metadata.duration_seconds
                                    : undefined
                                }
                              />
                            ))}

                            {/* Document Files */}
                            {msg.attachments.filter((att) => !isImageAttachment(att) && !isAudioAttachment(att)).map((att) => (
                              <div
                                key={att.id}
                                className={`flex items-center justify-between gap-3 rounded-xl p-2 text-xs transition-colors ${
                                  isMe
                                    ? 'bg-black/15 text-white'
                                    : 'bg-slate-50 text-slate-800 dark:bg-zinc-700/80 dark:text-white border border-slate-200/80 dark:border-zinc-600'
                                }`}
                              >
                                <div
                                  onClick={() => openAttachmentPreview(att)}
                                  className="flex cursor-pointer items-center gap-2 truncate hover:underline"
                                  title="کلیک برای مشاهده پیش‌نمایش"
                                >
                                  <File className={`h-4 w-4 shrink-0 ${isMe ? 'text-white/90' : 'text-nx-blue dark:text-nx-teal'}`} />
                                  <span className="truncate font-medium">{att.original_filename}</span>
                                </div>
                                <div className="flex items-center gap-2 shrink-0 text-[10px] opacity-85">
                                  <span>{formatFileSize(att.file_size)}</span>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    icon={Eye}
                                    onClick={() => openAttachmentPreview(att)}
                                    title="مشاهده پیش‌نمایش داخل برنامه"
                                  />
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    icon={Download}
                                    onClick={() => handleDownloadFile(att)}
                                    title="دانلود مستقیم"
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Metadata & Status (Jalali time with tooltip) */}
                        <div
                          className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                            isMe ? 'text-white/85' : 'text-slate-500 dark:text-slate-300'
                          }`}
                        >
                          {msg.edited_at && <span>(ویرایش شده)</span>}
                          <span
                            title={formatFullJalaliDateTime(msg.created_at)}
                            className="cursor-help"
                          >
                            {formatMessageTime(msg.created_at)}
                          </span>
                          {isLocked && !isDeleted && (
                            <span
                              title={`پیام بعد از ${MESSAGE_LOCK_MINUTES} دقیقه قابل ویرایش یا حذف نیست`}
                              aria-label="پیام قفل شده است"
                            >
                              <Lock className="h-3 w-3" />
                            </span>
                          )}
                          {isMe && (
                            msg.isOptimistic ? (
                              <Clock className="h-3 w-3 animate-pulse" />
                            ) : msg.isFailed ? (
                              <AlertCircle className="h-3 w-3 text-red-400" />
                            ) : (
                              <CheckCheck className="h-3 w-3" />
                            )
                          )}
                        </div>
                      </div>

                      {/* Reactions Row */}
                      {msg.reactions && msg.reactions.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1 px-1">
                          {Array.from(new Set(msg.reactions.map((r) => r.emoji))).map((emoji) => {
                            const count = msg.reactions.filter((r) => r.emoji === emoji).length
                            const hasMyReaction = msg.reactions.some(
                              (r) => r.emoji === emoji && r.user_id === currentUser?.id
                            )
                            return (
                              <Button
                                key={emoji}
                                size="sm"
                                variant="secondary"
                                className={`!h-6 !gap-1 !rounded-full !px-2 text-[11px] ${
                                  hasMyReaction
                                    ? '!text-nx-blue ring-1 ring-nx-blue/50 dark:!text-nx-teal-ink dark:text-nx-teal dark:ring-nx-teal/40'
                                    : ''
                                }`}
                                onClick={() => handleReactionClick(msg, emoji)}
                                aria-label={`واکنش ${emoji}`}
                              >
                                <span>{emoji}</span>
                                <span>{toPersianDigits(count)}</span>
                              </Button>
                            )
                          })}
                        </div>
                      )}

                      {/* Hover Action Bar */}
                      {!isDeleted && (
                        <div
                          className={`absolute top-0 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm dark:border-nx-navy-border dark:bg-nx-navy-elevated ${
                            isMe ? 'left-0' : 'right-0'
                          }`}
                        >
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={Smile}
                            className="!h-6 !w-6"
                            onClick={() =>
                              setActiveEmojiMsgId(activeEmojiMsgId === msg.id ? null : msg.id)
                            }
                            title="افزودن واکنش"
                            aria-label="افزودن واکنش"
                          />
                          {canEditMessage && (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Edit2}
                              className="!h-6 !w-6"
                              onClick={() => handleStartEdit(msg)}
                              title="ویرایش پیام"
                              aria-label="ویرایش پیام"
                            />
                          )}
                          {canDeleteMessage && (
                            <Button
                              variant="ghost"
                              size="sm"
                              icon={Trash2}
                              className="!h-6 !w-6 text-nx-danger-600 dark:text-nx-danger-300"
                              onClick={() => handleDeleteMessage(msg.id)}
                              disabled={busy}
                              title="حذف پیام"
                              aria-label="حذف پیام"
                            />
                          )}
                        </div>
                      )}

                      {/* Quick Emoji Bar Popup */}
                      {activeEmojiMsgId === msg.id && (
                        <div className="absolute z-20 -top-8 flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 shadow-lg dark:border-nx-navy-border dark:bg-nx-navy-elevated">
                          {QUICK_EMOJIS.map((emoji) => (
                            <Button
                              key={emoji}
                              variant="ghost"
                              size="sm"
                              className="!h-7 !w-7 text-base"
                              onClick={() => handleReactionClick(msg, emoji)}
                              aria-label={`واکنش ${emoji}`}
                            >
                              {emoji}
                            </Button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                  </ContextMenuArea>
                )}
              </React.Fragment>
            )
          })
        })()
      )}
      <div ref={bottomRef} />

      {/* In-App Document Preview Modal */}
      {previewSource && (
        <DocumentPreviewModal
          source={previewSource}
          onClose={() => setPreviewSource(null)}
        />
      )}

      {/* Office Automation Letter Modal */}
      {letterPreview && (
        <LetterPreviewModal
          isOpen={!!letterPreview}
          letter={letterPreview}
          onClose={() => setLetterPreview(null)}
          onPreviewAttachment={handleLetterAttachmentPreview}
        />
      )}

      {/* Invoice Detail Card Modal */}
      {selectedInvoice && (
        <InvoiceDetailModal
          invoiceIdOrCode={selectedInvoice.id}
          initialData={selectedInvoice.initial}
          onClose={() => setSelectedInvoice(null)}
        />
      )}

      {/* Payment Detail Card Modal */}
      {selectedPayment && (
        <PaymentDetailModal
          paymentIdOrCode={selectedPayment.id}
          initialData={selectedPayment.initial}
          onClose={() => setSelectedPayment(null)}
        />
      )}
    </div>
  )
}
