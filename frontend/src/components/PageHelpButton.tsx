import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { Button, Dialog } from './ui'
import TrainingGuideModal from './training/TrainingGuideModal'
import { trainingApi, type TrainingGuideDetail, type TrainingGuideSummary } from '../api/training'

/**
 * The «؟» button on each page. It asks the backend for the guides that explain
 * the current page for this user's role; when none are visible it renders
 * nothing at all, so users never see a help entry they cannot open.
 */
export default function PageHelpButton() {
  const { pathname, search } = useLocation()
  const [guides, setGuides] = useState<TrainingGuideSummary[]>([])
  const [chooserOpen, setChooserOpen] = useState(false)
  const [detail, setDetail] = useState<TrainingGuideDetail | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)

  const tab = pathname === '/erp/settings' ? new URLSearchParams(search).get('tab') || 'modules' : ''

  useEffect(() => {
    let cancelled = false
    setGuides([])
    setChooserOpen(false)
    trainingApi
      .pageGuides(pathname, tab || undefined)
      .then((res) => {
        if (cancelled) return
        const list = Array.isArray(res.data?.guides) ? res.data.guides : []
        setGuides(list)
      })
      .catch(() => {
        if (!cancelled) setGuides([])
      })
    return () => {
      cancelled = true
    }
  }, [pathname, tab])

  const openGuide = async (scenarioId: string) => {
    if (loadingId) return
    setLoadingId(scenarioId)
    try {
      const res = await trainingApi.detail(scenarioId)
      setChooserOpen(false)
      setDetail(res.data)
    } catch {
      // The guide is not available for this user; keep the dialog closed.
    } finally {
      setLoadingId(null)
    }
  }

  if (guides.length === 0 && !detail) return null

  return (
    <>
      {guides.length > 0 ? (
        <button
          type="button"
          onClick={() => {
            if (guides.length === 1) void openGuide(guides[0].scenario_id)
            else setChooserOpen(true)
          }}
          aria-label="راهنمای این صفحه"
          title="راهنمای این صفحه"
          className="fixed bottom-24 left-4 z-40 grid h-11 w-11 place-items-center rounded-full bg-gradient-to-tr from-nx-blue to-indigo-600 text-xl font-bold text-white shadow-lg ring-4 ring-white transition-transform duration-200 hover:scale-105 active:scale-95 lg:left-5 dark:ring-nx-navy"
        >
          ؟
        </button>
      ) : null}

      <Dialog
        open={chooserOpen}
        onOpenChange={setChooserOpen}
        title="راهنمای این صفحه"
        size="md"
        footer={
          <Button variant="secondary" size="sm" onClick={() => setChooserOpen(false)}>
            بستن
          </Button>
        }
      >
        <p className="mb-3 text-xs leading-6 text-nx-muted dark:text-nx-mist">
          آموزش‌های مرتبط با این صفحه برای نقش شما:
        </p>
        <div className="space-y-2">
          {guides.map((guide) => (
            <button
              key={guide.scenario_id}
              type="button"
              disabled={Boolean(loadingId)}
              onClick={() => void openGuide(guide.scenario_id)}
              className="flex w-full items-center justify-between gap-3 rounded-xl border border-nx-border px-3 py-2.5 text-start transition-colors hover:border-nx-blue/50 hover:bg-nx-blue/5 disabled:opacity-60 dark:border-nx-navy-border"
            >
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-nx-navy dark:text-white">
                  {guide.title}
                </span>
                <span className="mt-0.5 block text-[11px] text-nx-muted dark:text-nx-mist">
                  {guide.module_label}
                  {loadingId === guide.scenario_id ? ' · در حال بارگذاری…' : ''}
                </span>
              </span>
              <ChevronLeft className="h-4 w-4 shrink-0 text-nx-muted dark:text-nx-mist" aria-hidden="true" />
            </button>
          ))}
        </div>
      </Dialog>

      <TrainingGuideModal guide={detail} onClose={() => setDetail(null)} />
    </>
  )
}
