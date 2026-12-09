import React, { useState, useEffect } from 'react'
import { FileText, Receipt, CreditCard, Building2, Calendar, Hash, ArrowRight, Check, Target, TrendingUp } from 'lucide-react'
import { messagingApi, EntityItem } from '../../../api/messaging'
import { toPersianDigits } from '../presenceUtils'
import { Button, Dialog, Spinner, SearchInput } from '../../../components/ui'

interface Props {
  isOpen: boolean
  onClose: () => void
  onSelect: (entity: EntityItem) => void
}

type TabType = 'correspondence' | 'invoice' | 'payment' | 'lead' | 'opportunity' | 'activity'

export const EntityAttachmentModal: React.FC<Props> = ({ isOpen, onClose, onSelect }) => {
  const [activeTab, setActiveTab] = useState<TabType>('correspondence')
  const [searchQuery, setSearchQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [items, setItems] = useState<EntityItem[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [selectedItem, setSelectedItem] = useState<EntityItem | null>(null)

  useEffect(() => {
    if (!isOpen) return
    let isCancelled = false
    setLoading(true)

    const timer = setTimeout(() => {
      messagingApi
        .searchEntities(activeTab, searchQuery)
        .then((data) => {
          if (!isCancelled) {
            setItems(data)
            setLoading(false)
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setItems([])
            setLoading(false)
          }
        })
    }, 250)

    return () => {
      isCancelled = true
      clearTimeout(timer)
    }
  }, [isOpen, activeTab, searchQuery])

  const handleConfirm = () => {
    if (selectedItem) {
      onSelect(selectedItem)
      onClose()
    }
  }

  const formatRials = (val?: number) => {
    if (val === undefined || val === null) return ''
    return toPersianDigits(Number(val).toLocaleString('fa-IR')) + ' ریال'
  }

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
      title="پیوست سند و اطلاعات یکپارچه سازمانی"
      size="lg"
    >
      <p className="mb-3 text-xs text-nx-muted dark:text-nx-mist">
        نامه اداری، صورت‌حساب مالی یا تراکنش پرداختی را جهت ارسال در گفتگو انتخاب کنید.
      </p>

        {/* Tab Selector */}
        <div className="flex flex-wrap border-b border-slate-200 px-4 dark:border-nx-border bg-white dark:bg-nx-surface">
          {[
            { id: 'correspondence' as TabType, label: 'نامه‌های اداری', icon: FileText, activeCls: 'border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400' },
            { id: 'invoice' as TabType, label: 'صورت‌حساب‌ها', icon: Receipt, activeCls: 'border-emerald-600 text-emerald-600 dark:border-emerald-400 dark:text-emerald-400' },
            { id: 'payment' as TabType, label: 'پرداخت‌ها', icon: CreditCard, activeCls: 'border-sky-600 text-sky-600 dark:border-sky-400 dark:text-sky-400' },
            { id: 'lead' as TabType, label: 'سرنخ‌ها (CRM)', icon: Target, activeCls: 'border-violet-600 text-violet-600 dark:border-violet-400 dark:text-violet-400' },
            { id: 'opportunity' as TabType, label: 'فرصت‌ها (CRM)', icon: TrendingUp, activeCls: 'border-amber-600 text-amber-600 dark:border-amber-400 dark:text-amber-400' },
            { id: 'activity' as TabType, label: 'فعالیت‌ها (CRM)', icon: Calendar, activeCls: 'border-rose-600 text-rose-600 dark:border-rose-400 dark:text-rose-400' },
          ].map((tab) => {
            const Icon = tab.icon
            const isAct = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id)
                  setSelectedId(null)
                  setSelectedItem(null)
                }}
                className={`flex items-center gap-1.5 border-b-2 px-3 py-3 text-xs sm:text-sm font-semibold transition ${
                  isAct
                    ? tab.activeCls
                    : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-nx-mist dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        {/* Search Bar */}
        <div className="p-4 border-b border-slate-100 dark:border-nx-border/50">
          <SearchInput value={searchQuery} onChange={setSearchQuery} placeholder={
                activeTab === 'correspondence'
                  ? 'جستجو بر اساس شماره نامه، موضوع یا فرستنده...'
                  : activeTab === 'invoice'
                  ? 'جستجو بر اساس شماره صورت‌حساب، نام شرکت یا نوع خدمت...'
                  : 'جستجو بر اساس شماره پیگیری، نام شرکت یا شرح پرداخت...'
              } />
        </div>

        {/* List of items */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <div className="flex h-40 flex-col items-center justify-center gap-2 text-slate-400 dark:text-nx-mist">
              <Spinner size="md" />
              <span className="text-xs">در حال بارگذاری اسناد...</span>
            </div>
          ) : items.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center gap-2 text-slate-400 dark:text-nx-mist">
              <Building2 className="h-10 w-10 stroke-[1.5] text-slate-300 dark:text-nx-border" />
              <p className="text-sm">سندی با این مشخصات یافت نشد.</p>
            </div>
          ) : (
            items.map((item) => {
              const isSelected = selectedId === item.entity_id
              return (
                <div
                  key={item.entity_id}
                  onClick={() => {
                    setSelectedId(item.entity_id)
                    setSelectedItem(item)
                  }}
                  className={`flex cursor-pointer items-start justify-between rounded-xl border p-3.5 transition ${
                    isSelected
                      ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/20'
                      : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-nx-border dark:bg-nx-surface dark:hover:bg-nx-surface-raised'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg ${
                        item.entity_type === 'correspondence'
                          ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300'
                          : item.entity_type === 'invoice'
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300'
                          : 'bg-sky-100 text-sky-700 dark:bg-sky-900/40 dark:text-sky-300'
                      }`}
                    >
                      {item.entity_type === 'correspondence' && <FileText className="h-4 w-4" />}
                      {item.entity_type === 'invoice' && <Receipt className="h-4 w-4" />}
                      {item.entity_type === 'payment' && <CreditCard className="h-4 w-4" />}
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
                            item.entity_type === 'correspondence'
                              ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200'
                              : item.entity_type === 'invoice'
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                              : 'bg-sky-100 text-sky-800 dark:bg-sky-900/60 dark:text-sky-200'
                          }`}
                        >
                          {item.badge}
                        </span>
                        <h4 className="text-sm font-bold text-slate-800 dark:text-white line-clamp-1">
                          {item.title}
                        </h4>
                      </div>

                      <p className="mt-1 text-xs text-slate-500 dark:text-nx-mist">
                        {item.subtitle}
                      </p>

                      {item.period_range && (
                        <p className="mt-0.5 text-[11px] text-slate-400 dark:text-nx-mist">
                          بازه: {toPersianDigits(item.period_range)}
                        </p>
                      )}

                      <div className="mt-2 flex items-center gap-4 text-xs text-slate-500 dark:text-nx-mist">
                        {item.code && (
                          <span className="flex items-center gap-1 font-mono text-[11px]">
                            <Hash className="h-3 w-3 text-slate-400" />
                            {toPersianDigits(item.code)}
                          </span>
                        )}
                        {item.date && (
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3 text-slate-400" />
                            {toPersianDigits(item.date)}
                          </span>
                        )}
                        {item.amount !== undefined && (
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">
                            {formatRials(item.amount)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <div
                      className={`flex h-6 w-6 items-center justify-center rounded-full border transition ${
                        isSelected
                          ? 'border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500'
                          : 'border-slate-300 dark:border-nx-border text-transparent'
                      }`}
                    >
                      <Check className="h-3.5 w-3.5" />
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </div>

        <div className="mt-3 border-t border-nx-border pt-3 text-xs text-nx-muted dark:border-nx-navy-border dark:text-nx-mist">
          {selectedItem ? (
            <span className="font-medium text-nx-navy dark:text-white">
              سند انتخاب‌شده: <span className="font-bold">{selectedItem.title}</span>
            </span>
          ) : (
            <span>یک سند را برای پیوست کردن انتخاب کنید</span>
          )}
        </div>
        <div className="mt-3 flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            انصراف
          </Button>
          <Button size="sm" icon={ArrowRight} disabled={!selectedItem} onClick={handleConfirm}>
            افزودن به گفتگو
          </Button>
        </div>
    </Dialog>
  )
}
