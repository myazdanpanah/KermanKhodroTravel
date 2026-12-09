import React, { useState } from 'react'
import { messagingApi } from '../../../api/messaging'
import { useMessagingStore } from '../../../store/messagingStore'
import { Button, Dialog } from '../../../components/ui'

interface Props {
  conversationId: string
  isOpen: boolean
  onClose: () => void
}

export default function AnnouncementModal({ conversationId, isOpen, onClose }: Props) {
  const [content, setContent] = useState('')
  const [priority, setPriority] = useState<'LOW' | 'NORMAL' | 'HIGH' | 'URGENT'>('NORMAL')
  const [requiresAck, setRequiresAck] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const { fetchMessages } = useMessagingStore()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!content.trim()) return

    try {
      setSubmitting(true)
      await messagingApi.createAnnouncement({
        conversation_id: conversationId,
        content: content.trim(),
        priority,
        scope_type: 'GROUP',
        requires_acknowledgment: requiresAck,
      })
      await fetchMessages(conversationId)
      onClose()
    } catch {
      alert('خطا در انتشار اطلاعیه.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title="انتشار اطلاعیه رسمی"
      size="md"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose}>
            انصراف
          </Button>
          <Button
            type="submit"
            form="announcement-form"
            size="sm"
            loading={submitting}
            disabled={!content.trim()}
          >
            انتشار اطلاعیه
          </Button>
        </>
      }
    >
        <form id="announcement-form" onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              اولویت اطلاعیه
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setPriority('NORMAL')}
                className={`rounded-xl border py-2 text-xs font-bold transition-colors ${
                  priority === 'NORMAL'
                    ? 'border-nx-blue bg-nx-blue/10 text-nx-blue dark:border-nx-teal dark:bg-nx-blue/20 dark:text-nx-teal'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-nx-navy-border dark:text-slate-300 dark:hover:bg-nx-navy-elevated'
                }`}
              >
                عادی
              </button>
              <button
                type="button"
                onClick={() => setPriority('HIGH')}
                className={`rounded-xl border py-2 text-xs font-bold transition-colors ${
                  priority === 'HIGH'
                    ? 'border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-nx-navy-border dark:text-slate-300 dark:hover:bg-nx-navy-elevated'
                }`}
              >
                مهم
              </button>
              <button
                type="button"
                onClick={() => setPriority('URGENT')}
                className={`rounded-xl border py-2 text-xs font-bold transition-colors ${
                  priority === 'URGENT'
                    ? 'border-red-500 bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-nx-navy-border dark:text-slate-300 dark:hover:bg-nx-navy-elevated'
                }`}
              >
                فوری
              </button>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              متن اطلاعیه *
            </label>
            <textarea
              required
              rows={4}
              placeholder="متن بخشنامه، دستورالعمل یا اطلاعیه رسمی را وارد کنید..."
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-2 pt-1">
            <input
              type="checkbox"
              id="reqAck"
              checked={requiresAck}
              onChange={(e) => setRequiresAck(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <label htmlFor="reqAck" className="text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              نیاز به ثبت تاییدیه و امضای مطالعه توسط کاربران
            </label>
          </div>

        </form>
    </Dialog>
  )
}
