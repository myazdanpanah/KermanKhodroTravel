import React, { useState, useRef, useEffect } from 'react'
import { Send, Paperclip, X, File as FileIcon, Link2, FileText, Receipt, CreditCard, Mic, Trash2 } from 'lucide-react'
import { messagingApi, AttachmentItem, EntityItem } from '../../../api/messaging'
import { useMessagingStore } from '../../../store/messagingStore'
import { useAuthStore } from '../../../store/authStore'
import { EntityAttachmentModal } from './EntityAttachmentModal'
import { toPersianDigits } from '../presenceUtils'
import { inputClass, Spinner } from '../../../components/ui'
import { useToast } from '../../../components/Toast'

interface Props {
  conversationId: string
}

const MAX_VOICE_SECONDS = 300
const MAX_VOICE_BYTES = 25 * 1024 * 1024
const VOICE_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
]

const formatRecordTime = (seconds: number) => {
  const safe = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

const microphoneErrorMessage = (error: unknown) => {
  const name = (error as { name?: string } | null)?.name || ''
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
    return 'اجازهٔ دسترسی به میکروفون داده نشد. از تنظیمات مرورگر، اجازهٔ میکروفون را برای این سایت فعال کنید.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return 'میکروفونی در این دستگاه پیدا نشد.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'میکروفون در دسترس نیست. ممکن است برنامهٔ دیگری از آن استفاده کند.'
  }
  if (name === 'AbortError') {
    return 'درخواست دسترسی به میکروفون لغو شد.'
  }
  return 'خطا در دسترسی به میکروفون. دوباره تلاش کنید.'
}

export default function MessageComposer({ conversationId }: Props) {
  const user = useAuthStore((s) => s.user)
  const isShareholder = user?.role === 'shareholder' || user?.role === 'chairman'
  const { toast } = useToast()

  const [content, setContent] = useState('')
  const [attachments, setAttachments] = useState<AttachmentItem[]>([])
  const [selectedEntity, setSelectedEntity] = useState<EntityItem | null>(null)
  const [isEntityModalOpen, setIsEntityModalOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [requestingPermission, setRequestingPermission] = useState(false)
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const recordChunksRef = useRef<Blob[]>([])
  const recordTimerRef = useRef<number | null>(null)
  const recordStopTimerRef = useRef<number | null>(null)
  const recordSecondsRef = useRef(0)
  const discardRecordingRef = useRef(false)
  const startingRecordingRef = useRef(false)
  const conversationIdRef = useRef(conversationId)
  conversationIdRef.current = conversationId

  const { sendMessage, setTyping } = useMessagingStore()
  const typingTimeoutRef = useRef<any>(null)

  const cleanupRecorder = () => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current)
      recordTimerRef.current = null
    }
    if (recordStopTimerRef.current !== null) {
      window.clearTimeout(recordStopTimerRef.current)
      recordStopTimerRef.current = null
    }
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop())
    mediaStreamRef.current = null
    mediaRecorderRef.current = null
  }

  // Switching conversations (or unmounting) discards any active recording so
  // the audio is never sent to the previous conversation.
  useEffect(
    () => () => {
      discardRecordingRef.current = true
      const recorder = mediaRecorderRef.current
      if (recorder && recorder.state !== 'inactive') {
        try {
          recorder.stop()
        } catch {
          // already stopped
        }
      }
      recordChunksRef.current = []
      startingRecordingRef.current = false
      cleanupRecorder()
      setRequestingPermission(false)
      setRecording(false)
      setRecordSeconds(0)
      recordSecondsRef.current = 0
    },
    [conversationId]
  )

  const sendVoiceNote = async (blob: Blob, mimeType: string, duration: number) => {
    const targetConversationId = conversationId
    if (conversationIdRef.current !== targetConversationId) return
    if (blob.size === 0) return
    if (blob.size > MAX_VOICE_BYTES) {
      toast('حجم پیام صوتی بیشتر از حد مجاز (۲۵ مگابایت) است.', 'error')
      return
    }
    const safeDuration = Math.min(MAX_VOICE_SECONDS, Math.max(1, Math.round(duration)))
    const baseMime = mimeType.split(';')[0] || 'audio/webm'
    const ext = baseMime.includes('mp4') ? 'm4a' : baseMime.includes('ogg') ? 'ogg' : baseMime.includes('wav') ? 'wav' : 'webm'
    const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: baseMime })
    try {
      setUploading(true)
      const att = await messagingApi.uploadAttachment(targetConversationId, file)
      if (conversationIdRef.current !== targetConversationId) return
      await sendMessage('', [att.id], 'TEXT', {
        voice: true,
        duration_seconds: safeDuration,
        title: 'پیام صوتی',
        badge: 'صوتی',
      })
    } catch {
      toast('خطا در ارسال پیام صوتی.', 'error')
    } finally {
      setUploading(false)
    }
  }

  const stopRecording = (discard: boolean) => {
    discardRecordingRef.current = discard
    const recorder = mediaRecorderRef.current
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop()
      } catch {
        cleanupRecorder()
        setRecording(false)
        setRecordSeconds(0)
      }
      return
    }
    cleanupRecorder()
    setRecording(false)
    setRecordSeconds(0)
  }

  const startRecording = async () => {
    if (uploading || recording || startingRecordingRef.current) return
    if (!window.isSecureContext) {
      toast('برای ضبط صدا، سایت باید با HTTPS باز شود.', 'error')
      return
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast('ضبط صدا در این مرورگر پشتیبانی نمی‌شود.', 'error')
      return
    }
    startingRecordingRef.current = true
    setRequestingPermission(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream
      const mimeType = VOICE_MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type)) || ''
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      mediaRecorderRef.current = recorder
      recordChunksRef.current = []
      discardRecordingRef.current = false
      recordSecondsRef.current = 0

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) recordChunksRef.current.push(event.data)
      }
      recorder.onerror = () => {
        if (mediaRecorderRef.current !== recorder) return
        discardRecordingRef.current = true
        cleanupRecorder()
        setRecording(false)
        setRecordSeconds(0)
        toast('ضبط صدا با خطا مواجه شد.', 'error')
      }
      recorder.onstop = () => {
        // A conversation switch clears the active recorder before this event
        // fires; ignore it so it cannot touch the new conversation's state.
        if (mediaRecorderRef.current !== recorder) return
        const chunks = recordChunksRef.current
        const duration = Math.min(recordSecondsRef.current, MAX_VOICE_SECONDS)
        const finalMime = recorder.mimeType || mimeType || 'audio/webm'
        const shouldDiscard = discardRecordingRef.current
        recordChunksRef.current = []
        cleanupRecorder()
        setRecording(false)
        setRecordSeconds(0)
        recordSecondsRef.current = 0
        if (shouldDiscard) return
        if (chunks.length > 0) void sendVoiceNote(new Blob(chunks, { type: finalMime }), finalMime, duration)
      }

      recorder.start()
      setRecording(true)
      setRecordSeconds(0)
      const startedAt = Date.now()
      recordTimerRef.current = window.setInterval(() => {
        const elapsed = Math.min(MAX_VOICE_SECONDS, Math.floor((Date.now() - startedAt) / 1000))
        recordSecondsRef.current = elapsed
        setRecordSeconds(elapsed)
      }, 250)
      // Auto-send at the five-minute limit so a recording can never exceed it.
      recordStopTimerRef.current = window.setTimeout(() => {
        recordSecondsRef.current = MAX_VOICE_SECONDS
        setRecordSeconds(MAX_VOICE_SECONDS)
        discardRecordingRef.current = false
        const active = mediaRecorderRef.current
        if (active && active.state !== 'inactive') active.stop()
      }, MAX_VOICE_SECONDS * 1000)
    } catch (error) {
      cleanupRecorder()
      setRecording(false)
      setRecordSeconds(0)
      recordSecondsRef.current = 0
      toast(microphoneErrorMessage(error), 'error')
    } finally {
      startingRecordingRef.current = false
      setRequestingPermission(false)
    }
  }

  // Auto-focus input on conversation change
  useEffect(() => {
    textareaRef.current?.focus()
  }, [conversationId])

  // The box grows with the draft and never clips a wrapped line: `rows={1}` plus a
  // fixed min-height used to cut the second line of the placeholder on a phone.
  useEffect(() => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`
  }, [content])

  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setContent(e.target.value)

    // Trigger typing indicator
    setTyping(true)
    clearTimeout(typingTimeoutRef.current)
    typingTimeoutRef.current = setTimeout(() => {
      setTyping(false)
    }, 2500)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    try {
      setUploading(true)
      const att = await messagingApi.uploadAttachment(conversationId, file)
      setAttachments((prev) => [...prev, att])
    } catch {
      alert('خطا در بارگذاری فایل. حجم مجاز حداکثر ۲۵ مگابایت است.')
    } finally {
      setUploading(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const removeAttachment = (attId: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== attId))
  }

  const handleSend = async () => {
    const trimmed = content.trim()
    if (!trimmed && attachments.length === 0 && !selectedEntity) return
    if (uploading) return

    const attIds = attachments.map((a) => a.id)
    const entityToAttach = selectedEntity
    setContent('')
    setAttachments([])
    setSelectedEntity(null)
    setTyping(false)

    if (entityToAttach) {
      await sendMessage(trimmed, attIds, 'ENTITY_LINK', entityToAttach)
    } else {
      await sendMessage(trimmed, attIds, 'TEXT')
    }
  }

  return (
    <div className="border-t border-slate-200 bg-white p-2.5 sm:p-3 dark:border-nx-navy-border dark:bg-nx-navy pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
      {/* Uploaded Attachments Preview Bar */}
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {attachments.map((att) => (
            <div
              key={att.id}
              className="flex items-center gap-2 rounded-xl bg-slate-100 px-3 py-1.5 text-xs text-slate-700 dark:bg-nx-navy-elevated dark:text-slate-300 border border-slate-200 dark:border-nx-navy-border"
            >
              <FileIcon className="h-3.5 w-3.5 text-nx-blue dark:text-nx-teal" />
              <span className="max-w-[150px] truncate">{att.original_filename}</span>
              <button aria-label="حذف پیوست"
                type="button"
                onClick={() => removeAttachment(att.id)}
                className="text-slate-400 hover:text-red-500"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Linked Entity Preview Bar */}
      {selectedEntity && (
        <div className="mb-2 flex items-center justify-between rounded-xl border border-blue-200 bg-blue-50/80 p-2.5 px-3 dark:border-blue-900/50 dark:bg-blue-950/20">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-nx-blue/15 text-nx-blue dark:bg-nx-blue/30 dark:text-nx-teal">
              {selectedEntity.entity_type === 'correspondence' && <FileText className="h-4 w-4" />}
              {selectedEntity.entity_type === 'invoice' && <Receipt className="h-4 w-4" />}
              {selectedEntity.entity_type === 'payment' && <CreditCard className="h-4 w-4" />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="rounded bg-nx-blue/10 px-1.5 py-0.2 text-[10px] font-bold text-nx-blue dark:bg-nx-blue/30 dark:text-nx-teal">
                  {selectedEntity.badge}
                </span>
                <span className="text-xs font-bold text-slate-800 dark:text-white line-clamp-1">
                  {selectedEntity.title}
                </span>
              </div>
              <span className="text-[11px] text-slate-500 dark:text-nx-mist">
                کد/شماره: {toPersianDigits(selectedEntity.code)} {selectedEntity.subtitle ? `• ${selectedEntity.subtitle}` : ''}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSelectedEntity(null)}
            className="rounded-lg p-1 text-slate-400 hover:bg-blue-100 hover:text-red-600 dark:hover:bg-blue-900/40"
            title="حذف پیوست سند"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Input Row */}
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        onChange={handleFileChange}
      />
      {recording ? (
        <div className="flex min-h-[42px] items-center gap-2 rounded-xl border border-red-200 bg-red-50/70 px-3 py-2 dark:border-red-900/50 dark:bg-red-950/20">
          <span className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-red-500" aria-hidden="true" />
          <span className="shrink-0 font-mono text-xs font-bold text-red-600 dark:text-red-300">
            {toPersianDigits(formatRecordTime(recordSeconds))}
          </span>
          <span className="min-w-0 flex-1 truncate text-[11px] text-slate-500 dark:text-nx-mist">
            در حال ضبط پیام صوتی… حداکثر ۵ دقیقه
          </span>
          <button
            type="button"
            onClick={() => stopRecording(false)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-nx-blue text-white shadow-sm hover:bg-nx-blue/90 transition disabled:opacity-40"
            title="پایان ضبط و ارسال"
            aria-label="پایان ضبط و ارسال"
          >
            {uploading ? <Spinner size="sm" aria-label="در حال ارسال" /> : <Send className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => stopRecording(true)}
            disabled={uploading}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-slate-500 hover:bg-red-100 hover:text-red-600 dark:text-nx-mist dark:hover:bg-red-900/30 dark:hover:text-red-300 transition disabled:opacity-40"
            title="لغو ضبط"
            aria-label="لغو ضبط"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="flex items-end gap-2">
          {/* Attachment Upload Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="rounded-xl p-2.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-nx-navy-elevated dark:hover:text-slate-300 transition-colors disabled:opacity-50"
            title="افزودن فایل پیوست"
          >
            {uploading ? (
              <Spinner size="md" className="text-nx-blue" aria-label="در حال بارگذاری" />
            ) : (
              <Paperclip className="h-5 w-5" />
            )}
          </button>

          {/* Cross-System Entity Attachment Button - Hidden for shareholders */}
          {!isShareholder && (
            <button
              type="button"
              onClick={() => setIsEntityModalOpen(true)}
              className={`rounded-xl p-2.5 transition-colors ${
                selectedEntity
                  ? 'bg-nx-blue/15 text-nx-blue dark:bg-nx-blue/25 dark:text-nx-teal'
                  : 'text-slate-400 hover:bg-slate-100 hover:text-nx-blue dark:hover:bg-nx-navy-elevated dark:hover:text-nx-teal'
              }`}
              title="پیوست نامه اداری، صورت‌حساب مالی یا پرداخت"
            >
              <Link2 className="h-5 w-5" />
            </button>
          )}

          {/* Text Area */}
          <div className="relative flex-1">
            <textarea
              ref={textareaRef}
              rows={1}
              value={content}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder={
                selectedEntity
                  ? 'توضیحات اختیاری درباره این سند…'
                  : 'پیام خود را بنویسید…'
              }
              title="Enter برای ارسال، Shift+Enter برای خط جدید"
              className={`${inputClass} resize-none`}
            />
          </div>

          {/* Voice Message Button */}
          <button
            type="button"
            onClick={() => void startRecording()}
            disabled={uploading || requestingPermission}
            className="rounded-xl p-2.5 text-slate-400 hover:bg-slate-100 hover:text-nx-blue dark:hover:bg-nx-navy-elevated dark:hover:text-nx-teal transition-colors disabled:opacity-50"
            title={requestingPermission ? 'در حال درخواست دسترسی به میکروفون…' : 'ضبط پیام صوتی (حداکثر ۵ دقیقه)'}
            aria-label={requestingPermission ? 'در حال درخواست دسترسی به میکروفون' : 'ضبط پیام صوتی'}
          >
            {requestingPermission ? (
              <Spinner size="sm" aria-label="در حال درخواست دسترسی به میکروفون" />
            ) : (
              <Mic className="h-5 w-5" />
            )}
          </button>

          {/* Send Button */}
          <button
            type="button"
            onClick={handleSend}
            disabled={(!content.trim() && attachments.length === 0 && !selectedEntity) || uploading}
            className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-xl bg-nx-blue text-white shadow-sm hover:bg-nx-blue/90 disabled:opacity-40 transition-all active:scale-95 group"
            title="ارسال پیام"
          >
            <Send className="h-4.5 w-4.5 transition-transform group-hover:scale-105" />
          </button>
        </div>
      )}

      {/* Entity Attachment Picker Modal - Disabled for shareholders */}
      {!isShareholder && (
        <EntityAttachmentModal
          isOpen={isEntityModalOpen}
          onClose={() => setIsEntityModalOpen(false)}
          onSelect={(entity) => setSelectedEntity(entity)}
        />
      )}
    </div>
  )
}
