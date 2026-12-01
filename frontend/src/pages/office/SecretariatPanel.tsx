/**
 * Secretariat configuration — members who may register letters.
 */

import { useEffect, useState } from 'react';
import { Plus, Trash2, X, Tag } from 'lucide-react';
import { officeApi, OfficeMeta, OfficeTag, SecretariatInfo } from '../../api/office';
import { useToast } from '../../components/Toast';
import { apiErrorMessage } from '../../lib/apiError';

const ROLE_LABEL: Record<string, string> = {
  admin: 'مدیر سیستم',
  ceo: 'مدیرعامل',
  chairman: 'رئیس هیئت مدیره',
  deputy: 'قائم‌مقام مدیرعامل',
  finance: 'مالی',
  sales: 'فروش',
  shareholder: 'سهام‌دار',
  hr: 'منابع انسانی',
};

interface SecretariatPanelProps {
  meta: OfficeMeta;
  onClose?: () => void;
  /** Render inside the settings page instead of a modal. */
  embedded?: boolean;
}

type NumberingForm = {
  pattern: string;
  padding: string;
  persian: boolean;
  letters: {
    incoming: string;
    outgoing: string;
    internal: string;
    contract: string;
    circular: string;
    operational_doc: string;
  };
};

const DEFAULT_LETTERS = {
  incoming: 'I',
  outgoing: 'O',
  internal: 'N',
  contract: 'C',
  circular: 'ب',
  operational_doc: 'ع',
};

function renderPreview(code: string, form: NumberingForm) {
  const sample = (form.pattern || '{year}/{code}/{type}/{seq}')
    .replace(/\{year\}/g, '1405')
    .replace(/\{code\}/g, code)
    .replace(/\{type\}/g, form.letters.outgoing || 'O')
    .replace(/\{seq\}/g, '1'.padStart(Number(form.padding) || 6, '0'));
  return form.persian
    ? sample.replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)])
    : sample;
}

/** Numbering rules for one secretariat, editable by admins and its managers. */
function NumberingEditor({ row, onSaved }: { row: SecretariatInfo; onSaved: (row: SecretariatInfo) => void }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<NumberingForm>({
    pattern: row.number_pattern || '{year}/{code}/{type}/{seq}',
    padding: String(row.sequence_padding ?? 6),
    persian: Boolean(row.persian_digits),
    letters: {
      incoming: row.type_letters?.incoming || '',
      outgoing: row.type_letters?.outgoing || '',
      internal: row.type_letters?.internal || '',
      contract: row.type_letters?.contract || '',
      circular: row.type_letters?.circular || '',
      operational_doc: row.type_letters?.operational_doc || '',
    },
  });

  useEffect(() => {
    setForm({
      pattern: row.number_pattern || '{year}/{code}/{type}/{seq}',
      padding: String(row.sequence_padding ?? 6),
      persian: Boolean(row.persian_digits),
      letters: {
        incoming: row.type_letters?.incoming || '',
        outgoing: row.type_letters?.outgoing || '',
        internal: row.type_letters?.internal || '',
        contract: row.type_letters?.contract || '',
        circular: row.type_letters?.circular || '',
        operational_doc: row.type_letters?.operational_doc || '',
      },
    });
  }, [row]);

  const save = async () => {
    if (!form.pattern.includes('{seq}')) {
      toast('الگوی شماره باید شامل {seq} باشد', 'error');
      return;
    }
    const unknown = (form.pattern.match(/\{[^}]+\}/g) || [])
      .filter((token) => !['{year}', '{code}', '{type}', '{seq}'].includes(token));
    if (unknown.length > 0) {
      toast(`جای‌نگهدار ناشناخته: ${unknown.join('، ')}`, 'error');
      return;
    }
    const padding = Number(form.padding);
    if (!Number.isFinite(padding) || padding < 3 || padding > 10) {
      toast('تعداد ارقام شماره باید بین ۳ و ۱۰ باشد', 'error');
      return;
    }
    setSaving(true);
    try {
      const res = await officeApi.updateSecretariat(row.id, {
        number_pattern: form.pattern,
        sequence_padding: padding,
        persian_digits: form.persian,
        type_letters: {
          incoming: form.letters.incoming.trim() || DEFAULT_LETTERS.incoming,
          outgoing: form.letters.outgoing.trim() || DEFAULT_LETTERS.outgoing,
          internal: form.letters.internal.trim() || DEFAULT_LETTERS.internal,
          contract: form.letters.contract.trim() || DEFAULT_LETTERS.contract,
          circular: form.letters.circular.trim() || DEFAULT_LETTERS.circular,
          operational_doc: form.letters.operational_doc.trim() || DEFAULT_LETTERS.operational_doc,
        },
      });
      onSaved({ ...row, ...res.data.data });
      toast('تنظیمات شماره‌گذاری ذخیره شد', 'success');
      setOpen(false);
    } catch (error) {
      toast(apiErrorMessage(error, 'ذخیرهٔ تنظیمات شماره‌گذاری انجام نشد'), 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-nx-border bg-slate-50/50 p-3 dark:border-nx-navy-border dark:bg-nx-navy-elevated/30">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600 dark:text-nx-mist">
          شمارهٔ بعدی: <span className="font-mono font-medium text-slate-900 dark:text-white" data-digits="latin">{renderPreview(row.code, form)}</span>
        </p>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          className="rounded-lg border border-nx-border bg-white px-2.5 py-1 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 dark:border-nx-navy-border dark:bg-nx-navy dark:text-white dark:hover:bg-nx-navy-elevated"
        >
          {open ? 'بستن تنظیمات شماره‌گذاری' : 'تنظیمات شماره‌گذاری'}
        </button>
      </div>
      {open && (
        <div className="mt-3 space-y-3 border-t border-nx-border pt-3 dark:border-nx-navy-border">
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
            الگوی شماره (جای‌نگهدارها: {'{year} {code} {type} {seq}'})
            <input
              value={form.pattern}
              onChange={(e) => setForm({ ...form, pattern: e.target.value })}
              dir="ltr"
              className="mt-1 w-full rounded-lg border border-nx-border bg-white px-3 py-2 font-mono text-xs text-slate-900 shadow-sm transition focus:border-nx-teal focus:outline-none focus:ring-1 focus:ring-nx-teal dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-200">
              تعداد ارقام شمارهٔ ترتیبی
              <input
                value={form.padding}
                onChange={(e) => setForm({ ...form, padding: e.target.value })}
                inputMode="numeric"
                className="mt-1 w-full rounded-lg border border-nx-border bg-white px-3 py-2 text-xs text-slate-900 shadow-sm transition focus:border-nx-teal focus:outline-none focus:ring-1 focus:ring-nx-teal dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
              />
            </label>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {([
                ['incoming', 'وارده'],
                ['outgoing', 'صادره'],
                ['internal', 'داخلی'],
                ['contract', 'قرارداد'],
                ['circular', 'بخش‌نامه'],
                ['operational_doc', 'سند عملیاتی'],
              ] as const).map(([key, label]) => (
                <label key={key} className="block text-xs font-medium text-slate-700 dark:text-slate-200">
                  حرف {label}
                  <input
                    value={form.letters[key]}
                    placeholder={DEFAULT_LETTERS[key]}
                    onChange={(e) => setForm({ ...form, letters: { ...form.letters, [key]: e.target.value } })}
                    className="mt-1 w-full rounded-lg border border-nx-border bg-white px-2 py-2 text-center text-xs font-medium text-slate-900 shadow-sm transition focus:border-nx-teal focus:outline-none focus:ring-1 focus:ring-nx-teal dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
                  />
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
            <input
              type="checkbox"
              checked={form.persian}
              onChange={(e) => setForm({ ...form, persian: e.target.checked })}
              className="rounded border-nx-border text-nx-teal focus:ring-nx-teal dark:border-nx-navy-border"
            />
            نمایش اعداد شماره با ارقام فارسی (۰۱۲۳۴۵۶۷۸۹)
          </label>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-nx-teal px-4 py-2 text-xs font-medium text-white shadow-sm transition hover:bg-nx-teal/90 active:scale-95 disabled:opacity-50"
            >
              {saving ? 'در حال ذخیره…' : 'ذخیرهٔ تنظیمات'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function TagManagerSection({
  title,
  placeholder,
  emptyText,
  tags,
  onAdd,
  onRemove,
}: {
  title: string;
  placeholder: string;
  emptyText: string;
  tags: OfficeTag[];
  onAdd: (name: string, color: string) => Promise<void>;
  onRemove: (tagId: number) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [color, setColor] = useState('#3678F6');

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    await onAdd(trimmed, color);
    setName('');
  };

  return (
    <div className="mt-6 rounded-xl border border-nx-border bg-slate-50/60 p-4 dark:border-nx-navy-border dark:bg-nx-navy-elevated/30">
      <div className="mb-3 flex items-center gap-2">
        <Tag className="h-4 w-4 text-nx-blue dark:text-nx-teal" />
        <h3 className="text-xs font-bold text-slate-800 dark:text-white">
          {title}
        </h3>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), void submit())}
          placeholder={placeholder}
          className="min-w-0 flex-1 rounded-lg border border-nx-border bg-white px-3 py-1.5 text-xs text-slate-900 shadow-sm focus:border-nx-teal focus:outline-none dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
        />
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          title="رنگ برچسب"
          className="h-8 w-10 cursor-pointer rounded border border-nx-border bg-white p-0.5 dark:border-nx-navy-border dark:bg-nx-navy"
        />
        <button
          type="button"
          onClick={() => void submit()}
          className="flex items-center gap-1 rounded-lg bg-nx-teal px-3 py-1.5 text-xs font-medium text-white shadow-sm hover:bg-nx-teal/90 active:scale-95"
        >
          <Plus className="h-3.5 w-3.5" />
          افزودن برچسب
        </button>
      </div>
      {tags.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {tags.map((t) => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-nx-border bg-white px-3 py-1 text-xs font-medium text-slate-800 shadow-xs dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color || '#3678F6' }} />
              {t.name}
              <button
                type="button"
                onClick={() => void onRemove(t.id)}
                className="mr-0.5 text-slate-400 hover:text-rose-500"
                title="حذف برچسب"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-[11px] text-slate-500 dark:text-nx-mist">
          {emptyText}
        </p>
      )}
    </div>
  );
}

export default function SecretariatPanel({ meta, onClose, embedded = false }: SecretariatPanelProps) {
  const { toast } = useToast();
  const [rows, setRows] = useState<SecretariatInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState({ name: '', code: '' });
  const [memberDraft, setMemberDraft] = useState<Record<number, { userId: string; canRegister: boolean }>>({});
  const [generalTags, setGeneralTags] = useState<OfficeTag[]>([]);
  const [circularTags, setCircularTags] = useState<OfficeTag[]>([]);

  const load = async () => {
    setLoading(true);
    try {
      const [secRes, generalTagRes, circularTagRes] = await Promise.all([
        officeApi.getSecretariats(),
        officeApi.listTags('general'),
        officeApi.listTags('circular'),
      ]);
      setRows(secRes.data.data);
      setGeneralTags(generalTagRes.data.data || []);
      setCircularTags(circularTagRes.data.data || []);
    } catch {
      toast('خطا در دریافت دبیرخانه‌ها', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const addTag = async (category: 'general' | 'circular', name: string, color: string) => {
    try {
      const res = await officeApi.createTag({ name, category, color });
      const setter = category === 'general' ? setGeneralTags : setCircularTags;
      setter((prev) => {
        if (prev.some((t) => t.id === res.data.data.id)) return prev;
        return [...prev, res.data.data];
      });
      toast(category === 'general' ? 'برچسب عمومی اضافه شد' : 'برچسب بخش‌نامه اضافه شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'افزودن برچسب انجام نشد'), 'error');
    }
  };

  const removeTag = async (category: 'general' | 'circular', tagId: number) => {
    try {
      await officeApi.deleteTag(tagId);
      const setter = category === 'general' ? setGeneralTags : setCircularTags;
      setter((prev) => prev.filter((t) => t.id !== tagId));
      toast('برچسب حذف شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'حذف برچسب انجام نشد'), 'error');
    }
  };

  const create = async () => {
    if (!draft.name.trim() || !draft.code.trim()) {
      toast('نام و کد دبیرخانه الزامی است', 'error');
      return;
    }
    try {
      await officeApi.createSecretariat({ name: draft.name, code: draft.code });
      setDraft({ name: '', code: '' });
      toast('دبیرخانه ایجاد شد', 'success');
      await load();
    } catch {
      toast('ایجاد دبیرخانه انجام نشد', 'error');
    }
  };

  const addMember = async (secretariatId: number) => {
    const entry = memberDraft[secretariatId];
    if (!entry?.userId) {
      toast('کاربر را انتخاب کنید', 'error');
      return;
    }
    try {
      await officeApi.addSecretariatMember(secretariatId, {
        user_id: Number(entry.userId), can_register: entry.canRegister,
      });
      setMemberDraft((prev) => ({ ...prev, [secretariatId]: { userId: '', canRegister: true } }));
      toast('عضو دبیرخانه ثبت شد', 'success');
      await load();
    } catch {
      toast('ثبت عضو انجام نشد', 'error');
    }
  };

  const removeMember = async (secretariatId: number, memberId: number) => {
    try {
      await officeApi.removeSecretariatMember(secretariatId, memberId);
      toast('عضو حذف شد', 'success');
      await load();
    } catch {
      toast('حذف عضو انجام نشد', 'error');
    }
  };

  return (
    <div
      className={embedded ? '' : 'fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4'}
      onClick={embedded ? undefined : onClose}
    >
      <div
        className={
          embedded
            ? 'rounded-xl border border-nx-border bg-white p-5 dark:border-nx-navy-border dark:bg-nx-navy'
            : 'max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-5 dark:bg-nx-navy'
        }
        onClick={(event) => event.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-nx-navy dark:text-white">دبیرخانه‌ها و ثبت‌کنندگان</h2>
            <p className="mt-1 text-xs text-nx-mist">
              کاربران از فهرست مرکزی کاربران شرکت انتخاب می‌شوند؛ فقط اعضای دارای حق «ثبت» می‌توانند برای نامه شماره رسمی بگیرند.
            </p>
          </div>
          {onClose && (
            <button onClick={onClose} className="text-nx-mist hover:text-nx-danger"><X className="h-5 w-5" /></button>
          )}
        </div>

        <div className="mb-4 grid gap-2 rounded-lg border border-nx-border bg-slate-50/50 p-3 sm:grid-cols-3 dark:border-nx-navy-border dark:bg-nx-navy-elevated/20">
          <input
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            placeholder="نام دبیرخانه"
            className="rounded-lg border border-nx-border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm transition focus:border-nx-teal focus:outline-none focus:ring-1 focus:ring-nx-teal dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
          />
          <input
            value={draft.code}
            onChange={(e) => setDraft({ ...draft, code: e.target.value })}
            placeholder="کد (مثلاً CEN)"
            className="rounded-lg border border-nx-border bg-white px-3 py-2 text-sm text-slate-900 shadow-sm transition focus:border-nx-teal focus:outline-none focus:ring-1 focus:ring-nx-teal dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
          />
          <button
            type="button"
            onClick={create}
            className="flex items-center justify-center gap-1 rounded-lg bg-nx-teal px-3 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-nx-teal/90 active:scale-95"
          >
            <Plus className="h-4 w-4" /> ایجاد
          </button>
        </div>

        {loading ? (
          <p className="text-sm text-nx-mist">در حال بارگذاری…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-nx-mist">دبیرخانه‌ای تعریف نشده است.</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.id} className="rounded-lg border border-nx-border p-3 dark:border-nx-navy-border">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-nx-navy dark:text-white">
                    {row.name} <span className="font-mono text-xs text-nx-mist">({row.code})</span>
                  </p>
                  {!row.is_active && <span className="text-xs text-nx-danger">غیرفعال</span>}
                </div>

                {row.members.length === 0 ? (
                  <p className="mt-2 text-xs text-nx-mist">عضوی ندارد؛ فقط مدیر/CEO می‌تواند ثبت کند.</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {row.members.map((member) => (
                      <li key={member.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-nx-navy dark:text-white">{member.user_name}</span>
                        <span className="flex items-center gap-2">
                          <span className={member.can_register ? 'text-nx-teal' : 'text-nx-mist'}>
                            {member.can_register ? 'حق ثبت' : 'بدون حق ثبت'}
                          </span>
                          <button onClick={() => removeMember(row.id, member.id)} className="text-nx-mist hover:text-nx-danger">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <select
                    value={memberDraft[row.id]?.userId || ''}
                    onChange={(e) => setMemberDraft((prev) => ({
                      ...prev, [row.id]: { ...prev[row.id], userId: e.target.value, canRegister: prev[row.id]?.canRegister ?? true },
                    }))}
                    className="min-w-0 flex-1 rounded-lg border border-nx-border bg-white px-2.5 py-1.5 text-xs text-slate-900 shadow-sm transition focus:border-nx-teal focus:outline-none focus:ring-1 focus:ring-nx-teal dark:border-nx-navy-border dark:bg-nx-navy dark:text-white">
                    <option value="">افزودن عضو…</option>
                    {meta.users.map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name}
                        {user.division_name ? ` — ${user.division_name}` : ''}
                        {user.role && ROLE_LABEL[user.role] ? ` (${ROLE_LABEL[user.role]})` : ''}
                      </option>
                    ))}
                  </select>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <input type="checkbox"
                      checked={memberDraft[row.id]?.canRegister ?? true}
                      onChange={(e) => setMemberDraft((prev) => ({
                        ...prev, [row.id]: { ...prev[row.id], canRegister: e.target.checked, userId: prev[row.id]?.userId || '' },
                      }))}
                      className="rounded border-nx-border text-nx-teal focus:ring-nx-teal dark:border-nx-navy-border" />
                    حق ثبت
                  </label>
                  <button type="button" onClick={() => addMember(row.id)}
                    className="rounded-lg border border-nx-border bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-95 dark:border-nx-navy-border dark:bg-nx-navy dark:text-white dark:hover:bg-nx-navy-elevated">
                    افزودن
                  </button>
                </div>

                <NumberingEditor
                  row={row}
                  onSaved={(updated) => setRows((prev) => prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)))}
                />
              </li>
            ))}
          </ul>
        )}

        {/* General Tags Management */}
        <TagManagerSection
          title="برچسب‌های عمومی نامه‌ها و مکاتبات (سازمان‌ها، پروژه‌ها، موضوعات و …)"
          placeholder="نام برچسب عمومی جدید…"
          emptyText="هنوز برچسب عمومی تعریف نشده است."
          tags={generalTags}
          onAdd={(name, color) => addTag('general', name, color)}
          onRemove={(id) => removeTag('general', id)}
        />

        {/* Circular Tags Management */}
        <TagManagerSection
          title="دسته‌بندی و برچسب‌های بخش‌نامه‌ها (ایرلاین‌ها، هتل‌ها، میراث و …)"
          placeholder="نام برچسب جدید بخش‌نامه…"
          emptyText="هنوز برچسبی برای بخش‌نامه‌ها تعریف نشده است."
          tags={circularTags}
          onAdd={(name, color) => addTag('circular', name, color)}
          onRemove={(id) => removeTag('circular', id)}
        />
      </div>
    </div>
  );
}
