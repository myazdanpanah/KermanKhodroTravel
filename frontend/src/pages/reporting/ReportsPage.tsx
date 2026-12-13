/**
 * Reports Page — Execute and manage report templates
 */
import { useState, useEffect } from 'react';
import { Plus, Play, FileText, Download, Clock } from 'lucide-react';
import { reportingApi, ReportTemplate, ReportExecution } from '../../api/reporting';
import { useToast } from '../../components/Toast';
import { Select, Spinner, Button, Dialog, SearchInput, inputClass } from '../../components/ui'

const MODULE_LABELS: Record<string, string> = {
  finance: 'مالی', inventory: 'انبار', purchasing: 'خرید', sales: 'فروش',
  manufacturing: 'تولید', trading: 'بازرگانی', service_sales: 'فروش خدمات',
  service_management: 'مدیریت خدمات', crm: 'CRM', hr: 'منابع انسانی', cross_module: 'بین‌ماژولی',
};

const VIZ_LABELS: Record<string, string> = {
  table: 'جدول', chart_bar: 'نمودار میله‌ای', chart_line: 'خطی', chart_pie: 'دایره‌ای',
  chart_area: 'سطحی', kpi: 'KPI', pivot: 'جدول محوری',
};

export default function ReportsPage() {
  const { toast } = useToast();
  const [templates, setTemplates] = useState<ReportTemplate[]>([]);
  const [executions, setExecutions] = useState<ReportExecution[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [selectedResult, setSelectedResult] = useState<ReportExecution | null>(null);
  const [form, setForm] = useState({ name: '', description: '', module: 'finance', visualization: 'table' });

  useEffect(() => {
    Promise.all([reportingApi.getTemplates(), reportingApi.getExecutions()])
      .then(([r1, r2]) => { setTemplates(r1.data.data); setExecutions(r2.data.data); })
      .catch(() => toast('خطا در دریافت گزارش‌ها', 'error'))
      .finally(() => setLoading(false));
  }, []);

  const filtered = templates.filter(t => !search || t.name.includes(search));

  const handleCreate = async () => {
    if (!form.name) return;
    try {
      const res = await reportingApi.createTemplate(form);
      setTemplates(prev => [res.data.data, ...prev]);
      setShowForm(false);
      setForm({ name: '', description: '', module: 'finance', visualization: 'table' });
      toast('قالب گزارش ایجاد شد', 'success');
    } catch { toast('خطا در ایجاد قالب', 'error'); }
  };

  const handleExecute = async (templateId: number) => {
    try {
      const res = await reportingApi.executeReport(templateId);
      setExecutions(prev => [res.data.data, ...prev]);
      setSelectedResult(res.data.data);
      toast('گزارش با موفقیت اجرا شد', 'success');
    } catch { toast('خطا در اجرای گزارش', 'error'); }
  };

  const handleExport = async (id: number, format: string) => {
    try {
      const res = await reportingApi.exportExecution(id, format);
      const blob = new Blob([res.data as any]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `report_${id}.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch { toast('خطا در خروجی گزارش', 'error'); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white dark:text-white flex items-center gap-3">
            <FileText className="h-6 w-6 text-nx-blue" /> گزارش‌ها
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-200 mt-1">{templates.length} قالب گزارش — {executions.length} اجرا</p>
        </div>
        <button onClick={() => setShowForm(!showForm)} className="flex items-center gap-2 px-4 py-2 bg-nx-blue text-white rounded-lg hover:bg-nx-blue">
          <Plus className="h-4 w-4" /> قالب جدید
        </button>
      </div>

      {showForm && (
        <div className="bg-white dark:bg-nx-navy rounded-xl border border-nx-border dark:border-nx-navy-border p-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div><label className="block text-xs text-nx-muted dark:text-nx-mist mb-1">نام *</label><input type="text" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} className={inputClass} /></div>
            <div><label className="block text-xs text-nx-muted dark:text-nx-mist mb-1">توضیحات</label><input type="text" value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} className={inputClass} /></div>
            <div><label className="block text-xs text-nx-muted dark:text-nx-mist mb-1">ماژول</label>
              <Select value={form.module} onChange={e => setForm({ ...form, module: e.target.value })} className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm">
                {Object.entries(MODULE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </div>
            <div><label className="block text-xs text-nx-muted dark:text-nx-mist mb-1">نوع نمایش</label>
              <Select value={form.visualization} onChange={e => setForm({ ...form, visualization: e.target.value })} className="w-full px-3 py-2 border border-nx-mist dark:border-nx-muted rounded-lg bg-white dark:bg-nx-navy text-nx-navy dark:text-white text-sm">
                {Object.entries(VIZ_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-3 mt-4">
            <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm text-nx-muted dark:text-nx-mist">انصراف</button>
            <button onClick={handleCreate} className="px-4 py-2 bg-nx-blue text-white rounded-lg hover:bg-nx-blue text-sm">ایجاد</button>
          </div>
        </div>
      )}

      <SearchInput value={search} onChange={setSearch} placeholder="جستجو..." className="max-w-sm" />

      {/* Templates */}
      <div className="bg-white dark:bg-nx-navy rounded-xl border border-nx-border dark:border-nx-navy-border overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-32"><Spinner size="md" /></div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-8 text-nx-muted dark:text-nx-mist text-sm">هیچ قالب گزارشی یافت نشد</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4">
            {filtered.map(t => (
              <div key={t.id} className="p-4 rounded-lg border border-nx-border dark:border-nx-navy-border hover:border-nx-blue transition">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="font-medium text-nx-navy dark:text-white text-sm">{t.name}</h3>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-nx-blue/10 text-nx-blue">
                    {MODULE_LABELS[t.module] || t.module}
                  </span>
                </div>
                <p className="text-xs text-nx-muted dark:text-nx-mist mb-3">{t.description || '—'}</p>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-nx-muted dark:text-nx-mist">{VIZ_LABELS[t.visualization] || t.visualization}</span>
                  <button onClick={() => handleExecute(t.id)} className="flex items-center gap-1 text-xs text-nx-blue hover:text-nx-blue">
                    <Play className="h-3 w-3" /> اجرا
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Recent Executions */}
      {executions.length > 0 && (
        <div className="bg-white dark:bg-nx-navy rounded-xl border border-nx-border dark:border-nx-navy-border overflow-hidden">
          <div className="p-4 border-b border-nx-border dark:border-nx-navy-border">
            <h3 className="text-sm font-semibold text-nx-navy dark:text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-nx-muted dark:text-nx-mist" /> اجراهای اخیر
            </h3>
          </div>
          <div className="divide-y divide-nx-border dark:divide-nx-navy">
            {executions.slice(0, 5).map(e => (
              <div key={e.id} className="px-4 py-3 flex items-center justify-between hover:bg-white dark:hover:bg-nx-navy cursor-pointer" onClick={() => setSelectedResult(e)}>
                <div>
                  <p className="text-sm font-medium text-nx-navy dark:text-white">{e.template_name}</p>
                  <p className="text-xs text-nx-muted dark:text-nx-mist mt-0.5">{e.row_count} ردیف — {new Date(e.created_at).toLocaleDateString('fa-IR')}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`text-xs px-2 py-0.5 rounded-full ${e.status === 'completed' ? 'bg-nx-teal/10 text-nx-teal-ink dark:text-nx-teal' : e.status === 'failed' ? 'bg-nx-danger-100 text-nx-danger-700' : 'bg-nx-warning-100 text-nx-warning-700'}`}>
                    {e.status === 'completed' ? 'تکمیل' : e.status === 'failed' ? 'خطا' : 'در حال اجرا'}
                  </span>
                  {e.status === 'completed' && (
                    <div className="flex gap-1">
                      <button aria-label="دریافت گزارش CSV" onClick={(ev) => { ev.stopPropagation(); handleExport(e.id, 'csv'); }} className="text-xs text-nx-muted dark:text-nx-mist hover:text-nx-muted dark:text-nx-mist"><Download className="h-3 w-3" /></button>
                      <button onClick={(ev) => { ev.stopPropagation(); handleExport(e.id, 'json'); }} className="text-xs text-nx-muted dark:text-nx-mist hover:text-nx-muted dark:text-nx-mist">JSON</button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Result Preview Modal */}
      {selectedResult && selectedResult.status === 'completed' && (
        <Dialog
          open
          onOpenChange={(next) => {
            if (!next) setSelectedResult(null)
          }}
          title={selectedResult.template_name}
          size="lg"
          footer={
            <>
              <Button variant="secondary" size="sm" onClick={() => handleExport(selectedResult.id, 'json')}>
                دانلود JSON
              </Button>
              <Button size="sm" onClick={() => handleExport(selectedResult.id, 'csv')}>
                دانلود CSV
              </Button>
            </>
          }
        >
            <p className="text-xs text-nx-muted dark:text-nx-mist mb-4">{selectedResult.row_count} ردیف — {selectedResult.execution_time_ms}ms</p>
            {selectedResult.result_data?.headers && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-nx-border dark:border-nx-navy-border">
                      {selectedResult.result_data.headers.map((h, i) => (
                        <th key={i} className="text-right px-3 py-2 font-medium text-nx-muted dark:text-nx-mist text-xs">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {selectedResult.result_data.rows.map((row, ri) => (
                      <tr key={ri} className="border-b border-nx-border dark:border-nx-navy-border">
                        {row.map((cell, ci) => (
                          <td key={ci} className="px-3 py-2 text-xs">{typeof cell === 'number' ? cell.toLocaleString('fa-IR') : String(cell)}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
        </Dialog>
      )}
    </div>
  );
}
