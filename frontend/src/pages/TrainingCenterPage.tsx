import { useEffect, useMemo, useState } from 'react'
import { GraduationCap, RefreshCw } from 'lucide-react'
import { useAuthStore } from '../store/authStore'
import { Button, Chip, EmptyState, PageHeader, SearchInput, Skeleton, Surface } from '../components/ui'
import TrainingGuideModal from '../components/training/TrainingGuideModal'
import { roleLabel, trainingApi, type TrainingGuideDetail, type TrainingGuideSummary } from '../api/training'

export default function TrainingCenterPage() {
  const { user } = useAuthStore()
  const [guides, setGuides] = useState<TrainingGuideSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [query, setQuery] = useState('')
  const [moduleFilter, setModuleFilter] = useState('all')
  const [detail, setDetail] = useState<TrainingGuideDetail | null>(null)
  const [loadingId, setLoadingId] = useState<string | null>(null)

  const fetchGuides = () => {
    setLoading(true)
    setLoadError('')
    trainingApi
      .list()
      .then((res) => {
        setGuides(Array.isArray(res.data) ? res.data : [])
      })
      .catch(() => {
        setGuides([])
        setLoadError('دریافت فهرست آموزش‌ها انجام نشد یا مرکز آموزش برای حساب شما فعال نیست.')
      })
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    fetchGuides()
  }, [])

  const moduleOptions = useMemo(() => {
    const seen = new Map<string, string>()
    guides.forEach((guide) => {
      if (!seen.has(guide.module)) seen.set(guide.module, guide.module_label)
    })
    return Array.from(seen.entries()).map(([value, label]) => ({ value, label }))
  }, [guides])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return guides.filter((guide) => {
      if (moduleFilter !== 'all' && guide.module !== moduleFilter) return false
      if (!term) return true
      const haystack = [guide.title, guide.goal, guide.module_label, ...guide.role_labels].join(' ').toLowerCase()
      return haystack.includes(term)
    })
  }, [guides, moduleFilter, query])

  const openGuide = async (scenarioId: string) => {
    if (loadingId) return
    setLoadingId(scenarioId)
    try {
      const res = await trainingApi.detail(scenarioId)
      setDetail(res.data)
    } catch {
      // Server refused the guide (role changed); refresh the list instead.
      fetchGuides()
    } finally {
      setLoadingId(null)
    }
  }

  const myRole = roleLabel(user?.role)

  return (
    <div className="p-4 sm:p-6">
      <div className="mx-auto max-w-7xl space-y-5">
        <PageHeader
          icon={GraduationCap}
          title="مرکز آموزش"
          subtitle={
            myRole
              ? `آموزش‌های مناسب نقش شما (${myRole})؛ فقط آموزش‌هایی که دسترسی دارید نمایش داده می‌شوند.`
              : 'آموزش‌ها بر اساس نقش و دسترسی واقعی شما نمایش داده می‌شوند.'
          }
          actions={
            <Button
              variant="secondary"
              size="sm"
              icon={RefreshCw}
              onClick={fetchGuides}
              disabled={loading}
            >
              به‌روزرسانی
            </Button>
          }
        />

        {/* Fixed-header-friendly toolbar: sticks to the top of the ERP scroll area. */}
        <div className="sticky top-0 z-30 -mx-4 border-y border-nx-border bg-white/90 px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 dark:border-nx-navy-border dark:bg-nx-navy/90">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <SearchInput
              value={query}
              onChange={setQuery}
              placeholder="جستجو در عنوان و خلاصه آموزش‌ها…"
              ariaLabel="جستجوی آموزش‌ها"
              className="sm:max-w-xs"
            />
            {moduleOptions.length > 1 ? (
              <div className="flex min-w-0 items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                <Button
                  variant={moduleFilter === 'all' ? 'primary' : 'secondary'}
                  size="sm"
                  className="shrink-0"
                  onClick={() => setModuleFilter('all')}
                >
                  همه
                </Button>
                {moduleOptions.map((option) => (
                  <Button
                    key={option.value}
                    variant={moduleFilter === option.value ? 'primary' : 'secondary'}
                    size="sm"
                    className="shrink-0"
                    onClick={() => setModuleFilter(option.value)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
            ) : null}
            {!loading && !loadError ? (
              <span className="shrink-0 text-[11px] text-nx-muted sm:ms-auto dark:text-nx-mist">
                {filtered.length.toLocaleString('fa-IR')} آموزش
              </span>
            ) : null}
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="در حال بارگذاری آموزش‌ها">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="h-44" />
            ))}
          </div>
        ) : loadError ? (
          <EmptyState
            icon={GraduationCap}
            title="مرکز آموزش در دسترس نیست"
            description={loadError}
            action={
              <Button variant="secondary" size="sm" onClick={fetchGuides}>
                تلاش دوباره
              </Button>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={GraduationCap}
            title={guides.length === 0 ? 'آموزشی برای نقش شما ثبت نشده است' : 'آموزشی با این مشخصات پیدا نشد'}
            description={
              guides.length === 0
                ? 'برای نقش شما هنوز آموزشی منتشر نشده است. اگر فکر می‌کنید باید آموزشی ببینید، با مدیر سیستم تماس بگیرید.'
                : 'عبارت جستجو یا فیلتر ماژول را تغییر دهید.'
            }
            action={
              guides.length > 0 && (query || moduleFilter !== 'all') ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setQuery('')
                    setModuleFilter('all')
                  }}
                >
                  پاک کردن فیلترها
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((guide) => (
              <Surface key={guide.scenario_id} padding="lg" className="flex h-full flex-col">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Chip>{guide.module_label}</Chip>
                  {guide.role_labels.length > 0 ? (
                    <span className="text-[10px] text-nx-muted dark:text-nx-mist">{guide.role_labels.join('، ')}</span>
                  ) : null}
                </div>
                <h3 className="mt-3 text-sm font-bold leading-6 text-nx-navy dark:text-white">{guide.title}</h3>
                <p className="mt-2 flex-1 text-xs leading-6 text-nx-muted dark:text-nx-mist">{guide.goal}</p>
                <div className="mt-4 border-t border-nx-border pt-3 dark:border-nx-navy-border">
                  <Button
                    size="sm"
                    onClick={() => void openGuide(guide.scenario_id)}
                    loading={loadingId === guide.scenario_id}
                    disabled={Boolean(loadingId)}
                  >
                    مشاهده آموزش
                  </Button>
                </div>
              </Surface>
            ))}
          </div>
        )}
      </div>

      <TrainingGuideModal guide={detail} onClose={() => setDetail(null)} />
    </div>
  )
}
