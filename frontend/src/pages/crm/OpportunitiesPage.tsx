/**
 * Opportunities Page
 */

import { useRef, useState, useEffect } from 'react';
import { LayoutGrid, List, Plus, TrendingUp } from 'lucide-react';
import { crmApi, Opportunity } from '../../api/crm';
import OpportunityRecordPanel from './OpportunityRecordPanel';
import { useToast } from '../../components/Toast';
import { useAuthStore } from '../../store/authStore';
import { confirmWithNote } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { apiErrorMessage } from '../../lib/apiError';
import { formatJalali } from '../../lib/jalali';
import JalaliDateInput from '../../components/JalaliDateInput';
import {
  Button, EmptyState, ErrorState, Field, FilterBar, FilterTabs, ListSkeleton, PageHeader, SearchInput, StatusPill, Surface, inputClass,
} from '../../components/ui'

const STATUS_MAP: Record<string, { label: string; tone: 'info' | 'success' | 'warning' | 'danger' }> = {
  prospecting: { label: 'جستجو', tone: 'info' },
  qualification: { label: 'تایید', tone: 'info' },
  proposal: { label: 'پیشنهاد', tone: 'warning' },
  negotiation: { label: 'مذاکره', tone: 'info' },
  closed_won: { label: 'برده شده', tone: 'success' },
  closed_lost: { label: 'از دست رفته', tone: 'danger' },
};

// Twenty-style pipeline: the four open funnel stages, left to right.
const BOARD_COLUMNS = [
  { key: 'prospecting', label: 'جستجو' },
  { key: 'qualification', label: 'تایید' },
  { key: 'proposal', label: 'پیشنهاد' },
  { key: 'negotiation', label: 'مذاکره' },
];

const STAGE_LABELS: Record<string, string> = {
  lead: 'سرنخ', qualified: 'تایید شده', proposal_sent: 'پیشنهاد ارسال شده',
  verbal_agreement: 'توافق شفاهی', contract_sent: 'قرارداد ارسال شده', closed: 'بسته شده',
};

const TH = 'px-4 py-2.5 text-right text-xs font-semibold text-nx-muted dark:text-nx-mist'
const TD = 'px-4 py-3 text-[13px] text-nx-navy dark:text-white'

export default function OpportunitiesPage() {
  const { toast } = useToast();
  const [opps, setOpps] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [onlyMine, setOnlyMine] = useState(false);
  const userId = useAuthStore(state => state.user?.id);
  const permissions = useAuthStore(state => state.user?.permissions);
  const canEdit = Boolean(permissions?.crm_edit);
  const canClose = Boolean(permissions?.crm_close);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: '', estimated_value: 0, probability: 0, description: '', expected_close_date: '' });
  const [view, setView] = useState<'board' | 'list'>('board');
  const [dragOver, setDragOver] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<number | null>(null);
  const [selected, setSelected] = useState<Opportunity | null>(null);
  const draggedRef = useRef(false);

  const loadOpportunities = () => {
    setLoading(true);
    setLoadError('');
    crmApi.getOpportunities()
      .then(r => setOpps(r.data.data))
      .catch(err => setLoadError(apiErrorMessage(err, 'خطا در دریافت فرصت‌ها')))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadOpportunities();
  }, []);

  const filtered = opps.filter(o =>
    (!search || o.name.includes(search)) && (!onlyMine || o.assigned_to === userId),
  );

  const handleCreate = async () => {
    if (saving) return;
    if (!form.name.trim()) {
      setFormError('نام فرصت را وارد کنید.');
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const res = await crmApi.createOpportunity({
        ...form,
        expected_close_date: form.expected_close_date || null,
      });
      setOpps(prev => [res.data.data, ...prev]);
      setShowForm(false);
      setForm({ name: '', estimated_value: 0, probability: 0, description: '', expected_close_date: '' });
      toast('فرصت ایجاد شد', 'success');
    } catch (err) {
      toast(apiErrorMessage(err, 'خطا در ایجاد فرصت'), 'error');
    } finally { setSaving(false); }
  };

  const moveCard = async (opp: Opportunity, status: string) => {
    if (!canEdit) return;
    if (opp.status === status || opp.status.startsWith('closed_')) return;
    const previous = opp.status;
    setOpps(prev => prev.map(o => (o.id === opp.id ? { ...o, status } : o)));
    try {
      const res = await crmApi.moveOpportunity(opp.id, status);
      setOpps(prev => prev.map(o => (o.id === opp.id ? res.data.data : o)));
      toast('مرحلهٔ فرصت به‌روزرسانی شد', 'success');
    } catch {
      // Put the card back where it came from; the server refused the move.
      setOpps(prev => prev.map(o => (o.id === opp.id ? { ...o, status: previous } : o)));
      toast('جابه‌جایی فرصت انجام نشد', 'error');
    }
  };

  const { runOnce } = useActionLock()
  const handleCloseWon = async (id: number) => {
    try {
      const res = await crmApi.closeWon(id);
      setOpps(prev => prev.map(o => o.id === id ? res.data.data : o));
      toast('فرصت بسته شد (برد)', 'success');
    } catch { toast('خطا در بستن فرصت', 'error'); }
  };

  const handleCloseLost = (id: number) => runOnce(async () => {
    const { ok, value: reason } = await confirmWithNote({
      title: 'بستن فرصت به‌عنوان باخت',
      message: 'این فرصت به‌عنوان از دست رفته بسته شود؟',
      confirmText: 'ببند',
      tone: 'primary',
      input: {
        label: 'دلیل از دست رفتن (اختیاری)',
        placeholder: 'مثلاً قیمت بالاتر رقیب',
      },
    });
    if (!ok) return;
    try {
      const res = await crmApi.closeLost(id, reason);
      setOpps(prev => prev.map(o => o.id === id ? res.data.data : o));
      toast('فرصت بسته شد (باخت)', 'success');
    } catch { toast('خطا در بستن فرصت', 'error'); }
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="فرصت‌ها"
        subtitle={`${filtered.length} فرصت`}
        icon={TrendingUp}
        actions={
          <>
            <FilterTabs
              label="نمایش"
              value={view}
              onChange={(next) => setView(next as 'board' | 'list')}
              items={[
                { value: 'board', label: <><LayoutGrid className="h-3.5 w-3.5" /> برد</>, searchLabel: 'برد' },
                { value: 'list', label: <><List className="h-3.5 w-3.5" /> فهرست</>, searchLabel: 'فهرست' },
              ]}
            />
            {canEdit && <Button icon={Plus} onClick={() => setShowForm(value => !value)}>فرصت جدید</Button>}
          </>
        }
      />

      {showForm && (
        <Surface padding="md" className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field label="نام" required error={formError || undefined}>
              <input type="text" value={form.name} onChange={e => { setForm({ ...form, name: e.target.value }); if (formError) setFormError(''); }} className={inputClass} />
            </Field>
            <Field label="ارزش تخمینی">
              <input type="number" value={form.estimated_value} onChange={e => setForm({ ...form, estimated_value: Number(e.target.value) })} className={inputClass} />
            </Field>
            <Field label="احتمال">
              <input type="number" value={form.probability} onChange={e => setForm({ ...form, probability: Number(e.target.value) })} className={inputClass} />
            </Field>
            <div>
              <JalaliDateInput label="تاریخ بستن مورد انتظار" value={form.expected_close_date} onChange={iso => setForm({ ...form, expected_close_date: iso })} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setShowForm(false)}>انصراف</Button>
            <Button onClick={() => void handleCreate()} loading={saving}>ایجاد</Button>
          </div>
        </Surface>
      )}

      <FilterBar label="فیلتر فرصت‌ها">
        <SearchInput value={search} onChange={setSearch} placeholder="جستجوی نام فرصت…" className="min-w-[200px] max-w-sm flex-1" />
        <FilterTabs
          label="مالکیت"
          value={onlyMine ? 'mine' : 'all'}
          onChange={(next) => setOnlyMine(next === 'mine')}
          items={[
            { value: 'all', label: 'همهٔ فرصت‌ها' },
            { value: 'mine', label: 'فقط فرصت‌های من' },
          ]}
        />
      </FilterBar>

      {view === 'board' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {BOARD_COLUMNS.map(col => {
              const cards = filtered.filter(o => o.status === col.key);
              const total = cards.reduce((sum, o) => sum + Number(o.estimated_value || 0), 0);
              return (
                <Surface
                  key={col.key}
                  padding="sm"
                  className={`min-h-[8rem] transition-shadow ${
                    dragOver === col.key ? 'ring-2 ring-nx-blue/30' : ''
                  }`}
                  onClick={undefined}
                >
                  <div
                    onDragOver={e => { e.preventDefault(); setDragOver(col.key); }}
                    onDragLeave={() => setDragOver(current => (current === col.key ? null : current))}
                    onDrop={e => {
                      e.preventDefault();
                      setDragOver(null);
                      const id = Number(e.dataTransfer.getData('text/plain') || draggingId || 0);
                      const card = opps.find(o => o.id === id);
                      setDraggingId(null);
                      if (card) void moveCard(card, col.key);
                    }}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-sm font-semibold text-nx-navy dark:text-white">{col.label}</span>
                      <StatusPill tone="neutral">{cards.length.toLocaleString('fa-IR')}</StatusPill>
                    </div>
                    <p className="mb-3 text-xs text-nx-muted dark:text-nx-mist">
                      {total.toLocaleString('fa-IR')} ریال
                    </p>
                    <div className="space-y-2">
                      {cards.map(opp => (
                        <div
                          key={opp.id}
                          draggable={canEdit}
                          onMouseDown={() => { draggedRef.current = false; }}
                          onDragStart={e => {
                            draggedRef.current = true;
                            setDraggingId(opp.id);
                            e.dataTransfer.setData('text/plain', String(opp.id));
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => setDraggingId(null)}
                          onClick={() => {
                            // A drop can end with a click in some browsers; it must
                            // not also open the record panel.
                            if (draggedRef.current) {
                              draggedRef.current = false;
                              return;
                            }
                            setSelected(opp);
                          }}
                          className={`cursor-pointer rounded-lg border border-nx-border bg-nx-cream/60 p-3 hover:border-nx-blue/60 active:cursor-grabbing dark:border-nx-navy-border dark:bg-nx-navy-elevated ${
                            draggingId === opp.id ? 'opacity-50' : ''
                          }`}
                        >
                          <p className="text-sm font-medium text-nx-navy dark:text-white">{opp.name}</p>
                          <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">{opp.customer_name || 'بدون مشتری'}</p>
                          <div className="mt-2 flex items-center justify-between text-xs text-nx-muted dark:text-nx-mist">
                            <span>{Number(opp.estimated_value).toLocaleString('fa-IR')} ریال</span>
                            <span>{opp.probability.toLocaleString('fa-IR')}٪</span>
                          </div>
                          {opp.expected_close_date && (
                            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">بستن: {formatJalali(opp.expected_close_date)}</p>
                          )}
                        </div>
                      ))}
                      {cards.length === 0 && (
                        <p className="py-6 text-center text-xs text-nx-muted dark:text-nx-mist">کارت را اینجا رها کنید</p>
                      )}
                    </div>
                  </div>
                </Surface>
              );
            })}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(['closed_won', 'closed_lost'] as const).map(key => {
              const cards = filtered.filter(o => o.status === key);
              const total = cards.reduce((sum, o) => sum + Number(o.estimated_value || 0), 0);
              return (
                <Surface key={key} padding="sm" className="flex items-center justify-between px-4 py-3">
                  <span className="text-sm text-nx-navy dark:text-white">{STATUS_MAP[key].label}</span>
                  <span className="text-xs text-nx-muted dark:text-nx-mist">
                    {cards.length.toLocaleString('fa-IR')} فرصت · {total.toLocaleString('fa-IR')} ریال
                  </span>
                </Surface>
              );
            })}
          </div>
        </div>
      )}

      {view === 'list' && (
        <Surface padding="none" className="overflow-x-auto">
          {loading ? (
            <ListSkeleton rows={5} />
          ) : loadError ? (
            <ErrorState title="دریافت فرصت‌ها انجام نشد" description={loadError} onRetry={loadOpportunities} />
          ) : filtered.length === 0 ? (
            <EmptyState icon={TrendingUp} title="هیچ فرصتی یافت نشد" description="یک فرصت جدید بسازید یا فیلتر را عوض کنید." className="border-0 bg-transparent" />
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-nx-border dark:border-nx-navy-border">
                <tr>
                  <th className={TH}>نام</th>
                  <th className={TH}>مشتری</th>
                  <th className={TH}>مرحله</th>
                  <th className={TH}>وضعیت</th>
                  <th className={TH}>ارزش</th>
                  <th className={TH}>احتمال</th>
                  <th className={TH}>بستن مورد انتظار</th>
                  <th className={TH}>عملیات</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(opp => {
                  const status = STATUS_MAP[opp.status] || STATUS_MAP.prospecting
                  return (
                    <tr key={opp.id} className="border-b border-nx-border last:border-0 hover:bg-nx-cream/60 dark:border-nx-navy-border dark:hover:bg-white/5">
                      <td className={`${TD} font-medium`}>
                        <Button variant="ghost" size="sm" onClick={() => setSelected(opp)}>{opp.name}</Button>
                      </td>
                      <td className={`${TD} text-nx-muted dark:text-nx-mist`}>{opp.customer_name || '—'}</td>
                      <td className={`${TD} text-xs`}>{STAGE_LABELS[opp.stage] || opp.stage}</td>
                      <td className={TD}><StatusPill tone={status.tone}>{status.label}</StatusPill></td>
                      <td className={`${TD} text-xs`}>{opp.estimated_value.toLocaleString('fa-IR')}</td>
                      <td className={`${TD} text-xs`}>{opp.probability}%</td>
                      <td className={`${TD} text-xs`}>{opp.expected_close_date ? formatJalali(opp.expected_close_date) : '—'}</td>
                      <td className={TD}>
                        {canClose && opp.status !== 'closed_won' && opp.status !== 'closed_lost' && (
                          <div className="flex gap-1">
                            <Button variant="ghost" size="sm" onClick={() => void handleCloseWon(opp.id)}>برد</Button>
                            <Button variant="ghost" size="sm" className="text-nx-danger-600 dark:text-nx-danger-300" onClick={() => handleCloseLost(opp.id)}>باخت</Button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Surface>
      )}

      {selected && (
        <OpportunityRecordPanel opportunity={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
