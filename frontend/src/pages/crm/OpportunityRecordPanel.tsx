/**
 * Opportunity record panel — the deal's own page: details, its activities and
 * its tasks, with inline logging (Twenty-style record view).
 */

import { useEffect, useState } from 'react';
import { Calendar, CheckCircle, History } from 'lucide-react';
import { crmApi, Activity, CRMAuditEntry, CRMTask, Opportunity } from '../../api/crm';
import { useToast } from '../../components/Toast';
import { useAuthStore } from '../../store/authStore';
import JalaliDateInput from '../../components/JalaliDateInput';
import { formatJalali } from '../../lib/jalali';
import { Button, Dialog, Select, StatusPill, inputClass } from '../../components/ui'

const STATUS_LABELS: Record<string, { label: string; tone: 'info' | 'success' | 'warning' | 'danger' }> = {
  prospecting: { label: 'جستجو', tone: 'info' },
  qualification: { label: 'تایید', tone: 'info' },
  proposal: { label: 'پیشنهاد', tone: 'warning' },
  negotiation: { label: 'مذاکره', tone: 'info' },
  closed_won: { label: 'برده شده', tone: 'success' },
  closed_lost: { label: 'از دست رفته', tone: 'danger' },
};

const STAGE_LABELS: Record<string, string> = {
  lead: 'سرنخ', qualified: 'تایید شده', proposal_sent: 'پیشنهاد ارسال شده',
  verbal_agreement: 'توافق شفاهی', contract_sent: 'قرارداد ارسال شده', closed: 'بسته شده',
};

const INPUT = `${inputClass} !min-h-0 !py-1.5 !text-xs`;

export default function OpportunityRecordPanel({ opportunity, onClose }: { opportunity: Opportunity; onClose: () => void }) {
  const { toast } = useToast();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [tasks, setTasks] = useState<CRMTask[]>([]);
  const [history, setHistory] = useState<CRMAuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [activityForm, setActivityForm] = useState({ activity_type: 'call', subject: '', due_date: '' });
  const [taskForm, setTaskForm] = useState({ title: '', due_date: '' });
  const permissions = useAuthStore(state => state.user?.permissions);
  const canEdit = Boolean(permissions?.crm_edit);
  const opp = opportunity;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.all([
      crmApi.getActivities({ opportunity: String(opp.id) }),
      crmApi.getTasks({ opportunity: String(opp.id) }),
      crmApi.getOpportunityHistory(opp.id),
    ])
      .then(([activityRes, taskRes, historyRes]) => {
        if (cancelled) return;
        setActivities(activityRes.data.data);
        setTasks(taskRes.data.data);
        const entries = Array.isArray(historyRes.data) ? historyRes.data : (historyRes.data.results || []);
        setHistory(entries);
      })
      .catch(() => toast('خطا در دریافت سابقهٔ فرصت', 'error'))
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [opp.id]);

  const addActivity = async () => {
    if (!activityForm.subject.trim()) return;
    try {
      const res = await crmApi.createActivity({
        activity_type: activityForm.activity_type,
        subject: activityForm.subject,
        due_date: activityForm.due_date ? `${activityForm.due_date}T09:00:00` : null,
        opportunity_id: opp.id,
      });
      setActivities(prev => [res.data.data, ...prev]);
      setActivityForm({ activity_type: 'call', subject: '', due_date: '' });
      toast('فعالیت ثبت شد', 'success');
    } catch { toast('خطا در ثبت فعالیت', 'error'); }
  };

  const addTask = async () => {
    if (!taskForm.title.trim()) return;
    try {
      const res = await crmApi.createTask({ title: taskForm.title, due_date: taskForm.due_date || null, opportunity_id: opp.id });
      setTasks(prev => [res.data.data, ...prev]);
      setTaskForm({ title: '', due_date: '' });
      toast('وظیفه ایجاد شد', 'success');
    } catch { toast('خطا در ایجاد وظیفه', 'error'); }
  };

  const completeActivity = async (id: number) => {
    try {
      const res = await crmApi.completeActivity(id);
      setActivities(prev => prev.map(a => (a.id === id ? res.data.data : a)));
    } catch { toast('خطا در تکمیل فعالیت', 'error'); }
  };

  const completeTask = async (id: number) => {
    try {
      const res = await crmApi.completeTask(id);
      setTasks(prev => prev.map(t => (t.id === id ? res.data.data : t)));
    } catch { toast('خطا در تکمیل وظیفه', 'error'); }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      size="lg"
      className="nx-dialog-wide"
      title={
        <span className="flex flex-col gap-0.5">
          <span className="text-base font-bold">{opp.name}</span>
          <span className="text-xs font-normal text-nx-muted dark:text-nx-mist">{opp.customer_name || 'بدون مشتری'}</span>
        </span>
      }
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>بستن</Button>
        </div>
      }
    >
        <div className="space-y-5">
          <div className="flex items-center gap-2">
            <StatusPill tone={(STATUS_LABELS[opp.status] || STATUS_LABELS.prospecting).tone}>
              {(STATUS_LABELS[opp.status] || STATUS_LABELS.prospecting).label}
            </StatusPill>
            <span className="text-xs text-nx-muted dark:text-nx-mist">مرحله: {STAGE_LABELS[opp.stage] || opp.stage}</span>
          </div>

          <div className="grid grid-cols-2 gap-3 text-sm">
            {[
              { label: 'ارزش تخمینی', value: `${Number(opp.estimated_value).toLocaleString('fa-IR')} ریال` },
              { label: 'ارزش وزنی', value: `${Number(opp.weighted_value).toLocaleString('fa-IR')} ریال` },
              { label: 'احتمال', value: `${opp.probability.toLocaleString('fa-IR')}٪` },
              { label: 'تاریخ بستن مورد انتظار', value: opp.expected_close_date ? formatJalali(opp.expected_close_date) : '—' },
            ].map(({ label, value }) => (
              <div key={label} className="rounded-lg border border-nx-border dark:border-nx-navy-border px-3 py-2">
                <p className="text-xs text-slate-500 dark:text-slate-300">{label}</p>
                <p className="mt-1 font-medium text-nx-navy dark:text-white">{value}</p>
              </div>
            ))}
          </div>

          {opp.description && <p className="text-sm text-slate-600 dark:text-slate-200 leading-6">{opp.description}</p>}

          <section>
            <h3 className="text-sm font-semibold text-nx-navy dark:text-white flex items-center gap-2 mb-2">
              <Calendar className="h-4 w-4 text-nx-blue" /> فعالیت‌ها ({activities.length.toLocaleString('fa-IR')})
            </h3>
            {loading ? (
              <p className="text-xs text-slate-500 py-2">در حال دریافت…</p>
            ) : (
              <ul className="space-y-2">
                {activities.map(activity => (
                  <li key={activity.id} className="rounded-lg border border-nx-border dark:border-nx-navy-border px-3 py-2 flex items-start justify-between gap-2">
                    <div>
                      <p className="text-sm text-nx-navy dark:text-white">{activity.subject}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">
                        {activity.status === 'completed' ? 'تکمیل شده' : 'باز'}
                        {activity.due_date ? ` · ${formatJalali(activity.due_date)}` : ''}
                      </p>
                    </div>
                                          {canEdit && activity.status !== 'completed' && (
                      <Button variant="ghost" size="sm" icon={CheckCircle} onClick={() => void completeActivity(activity.id)}>
                        تکمیل
                      </Button>
                    )}
                  </li>
                ))}
                {activities.length === 0 && <li className="text-xs text-slate-400 py-1">فعالیتی ثبت نشده است</li>}
              </ul>
            )}
            {canEdit && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <Select value={activityForm.activity_type} onChange={e => setActivityForm({ ...activityForm, activity_type: e.target.value })} className={INPUT}>
                  <option value="call">تماس</option>
                  <option value="email">ایمیل</option>
                  <option value="meeting">جلسه</option>
                  <option value="note">یادداشت</option>
                </Select>
                <input value={activityForm.subject} onChange={e => setActivityForm({ ...activityForm, subject: e.target.value })} placeholder="موضوع فعالیت" className={`flex-1 min-w-0 ${INPUT}`} />
                <div className="min-w-[140px]">
                  <JalaliDateInput value={activityForm.due_date} onChange={iso => setActivityForm({ ...activityForm, due_date: iso })} />
                </div>
                <Button size="sm" onClick={() => void addActivity()}>ثبت</Button>
              </div>
            )}
          </section>

          <section>
            <h3 className="text-sm font-semibold text-nx-navy dark:text-white flex items-center gap-2 mb-2">
              <CheckCircle className="h-4 w-4 text-nx-teal-ink dark:text-nx-teal" /> وظایف ({tasks.length.toLocaleString('fa-IR')})
            </h3>
            <ul className="space-y-2">
              {tasks.map(task => (
                <li key={task.id} className="rounded-lg border border-nx-border dark:border-nx-navy-border px-3 py-2 flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm text-nx-navy dark:text-white">{task.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-300 mt-0.5">
                      {task.status === 'completed' ? 'انجام شده' : 'باز'}
                      {task.due_date ? ` · ${formatJalali(task.due_date)}` : ''}
                    </p>
                  </div>
                  {canEdit && task.status !== 'completed' && (
                    <Button variant="ghost" size="sm" onClick={() => void completeTask(task.id)}>انجام شد</Button>
                  )}
                </li>
              ))}
              {tasks.length === 0 && <li className="text-xs text-slate-400 py-1">وظیفه‌ای ثبت نشده است</li>}
            </ul>
            {canEdit && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input value={taskForm.title} onChange={e => setTaskForm({ ...taskForm, title: e.target.value })} placeholder="عنوان وظیفه" className={`flex-1 min-w-[140px] ${INPUT}`} />
                <div className="min-w-[150px]">
                  <JalaliDateInput value={taskForm.due_date} onChange={iso => setTaskForm({ ...taskForm, due_date: iso })} />
                </div>
                <Button size="sm" onClick={() => void addTask()}>افزودن</Button>
              </div>
            )}
          </section>

          <section>
            <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
              <History className="h-4 w-4 text-nx-blue" /> تاریخچهٔ تغییرات ({history.length.toLocaleString('fa-IR')})
            </h3>
            {history.length === 0 ? (
              <p className="py-1 text-xs text-nx-muted dark:text-nx-mist">تغییری ثبت نشده است</p>
            ) : (
              <ul className="space-y-1.5">
                {history.slice(0, 10).map(entry => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nx-border px-3 py-1.5 text-xs dark:border-nx-navy-border">
                    <span className="text-nx-navy dark:text-white">{entry.description}</span>
                    <span className="text-nx-muted dark:text-nx-mist">
                      {entry.user_display} · {formatJalali(entry.timestamp.slice(0, 10))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
    </Dialog>
  );
}
