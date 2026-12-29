import { Download } from 'lucide-react'
import { Button, Chip, Dialog } from '../ui'
import type { TrainingGuideDetail } from '../../api/training'

const faNum = (value: number | string) => String(value).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)])

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="mb-2 text-sm font-bold text-nx-navy dark:text-white">{children}</h3>
  )
}

function VideoBlock({ label, url }: { label: string; url: string | null }) {
  if (!url) return null
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold text-nx-navy dark:text-nx-mist">{label}</p>
      <video
        key={url}
        controls
        preload="metadata"
        src={url}
        className="w-full rounded-lg border border-nx-border bg-black dark:border-nx-navy-border"
      />
    </div>
  )
}

export default function TrainingGuideModal({
  guide,
  onClose,
}: {
  guide: TrainingGuideDetail | null
  onClose: () => void
}) {
  const open = Boolean(guide)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title={guide?.title}
      size="lg"
      className="max-w-[calc(100vw-1.5rem)]"
      footer={
        <>
          {guide?.pdf_url ? (
            <Button
              variant="secondary"
              size="sm"
              icon={Download}
              onClick={() => window.open(guide.pdf_url as string, '_blank', 'noopener')}
            >
              دانلود PDF ماژول
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={onClose}>
            بستن
          </Button>
        </>
      }
    >
      {guide ? (
        <div className="max-h-[68vh] space-y-5 overflow-y-auto pe-1" dir="rtl">
          <div className="flex flex-wrap items-center gap-1.5">
            <Chip>{guide.module_label}</Chip>
            {guide.role_labels.length > 0 ? <Chip>نقش‌ها: {guide.role_labels.join('، ')}</Chip> : null}
            {guide.system_version ? <Chip>نسخه سامانه: {guide.system_version}</Chip> : null}
          </div>

          {guide.goal ? (
            <p className="text-sm font-semibold leading-7 text-nx-navy dark:text-white">{guide.goal}</p>
          ) : null}
          {guide.description ? (
            <p className="text-xs leading-7 text-nx-muted dark:text-nx-mist">{guide.description}</p>
          ) : null}

          {guide.preconditions.length > 0 ? (
            <section>
              <SectionTitle>پیش‌نیازها</SectionTitle>
              <ul className="list-disc space-y-1 ps-5 text-xs leading-6 text-nx-navy dark:text-nx-mist">
                {guide.preconditions.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}

          {guide.steps.length > 0 ? (
            <section>
              <SectionTitle>مراحل</SectionTitle>
              <ol className="space-y-4">
                {guide.steps.map((step, idx) => (
                  <li
                    key={step.index ?? idx}
                    className="rounded-xl border border-nx-border p-3 dark:border-nx-navy-border"
                  >
                    <div className="flex items-start gap-2">
                      <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-nx-blue/10 text-[11px] font-bold text-nx-blue">
                        {faNum(step.index ?? idx + 1)}
                      </span>
                      <p className="text-xs leading-6 text-nx-navy dark:text-nx-mist">{step.narration}</p>
                    </div>
                    {step.image_url ? (
                      <img
                        src={step.image_url}
                        alt={`مرحله ${faNum(step.index ?? idx + 1)}`}
                        loading="lazy"
                        className="mt-2 w-full rounded-lg border border-nx-border dark:border-nx-navy-border"
                      />
                    ) : null}
                    {step.ui_text ? (
                      <p className="mt-2 rounded-lg bg-nx-cream px-2.5 py-1.5 text-[11px] text-nx-muted dark:bg-nx-navy-elevated dark:text-nx-mist">
                        متن واقعی رابط کاربری: «{step.ui_text}»
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {guide.videos.narrated_url || guide.videos.subtitle_only_url ? (
            <section className="space-y-3">
              <SectionTitle>ویدیوی آموزشی</SectionTitle>
              <VideoBlock label="نسخه با گوینده فارسی" url={guide.videos.narrated_url} />
              <VideoBlock label="نسخه بدون گوینده (با زیرنویس)" url={guide.videos.subtitle_only_url} />
              {guide.videos.srt_url || guide.videos.vtt_url ? (
                <div className="flex flex-wrap gap-3 text-xs">
                  {guide.videos.srt_url ? (
                    <a
                      href={guide.videos.srt_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-nx-blue hover:underline"
                    >
                      دانلود زیرنویس SRT
                    </a>
                  ) : null}
                  {guide.videos.vtt_url ? (
                    <a
                      href={guide.videos.vtt_url}
                      target="_blank"
                      rel="noreferrer"
                      className="font-semibold text-nx-blue hover:underline"
                    >
                      دانلود زیرنویس VTT
                    </a>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {guide.expected_result ? (
            <section>
              <SectionTitle>نتیجه مورد انتظار</SectionTitle>
              <p className="text-xs leading-6 text-nx-navy dark:text-nx-mist">{guide.expected_result}</p>
            </section>
          ) : null}

          {guide.common_errors.length > 0 ? (
            <section>
              <SectionTitle>خطاهای رایج و روش رفع آن‌ها</SectionTitle>
              <ul className="space-y-2 text-xs leading-6 text-nx-navy dark:text-nx-mist">
                {guide.common_errors.map((item, idx) => (
                  <li key={idx}>
                    <span className="font-bold">{item.problem}:</span> {item.solution}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {guide.security_note ? (
            <section>
              <SectionTitle>نکته امنیتی و محدودیت دسترسی</SectionTitle>
              <p className="rounded-lg border border-amber-300/60 bg-amber-50 px-3 py-2 text-xs leading-6 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
                {guide.security_note}
              </p>
            </section>
          ) : null}
        </div>
      ) : null}
    </Dialog>
  )
}
