/**
 * Secretariat configuration — members who may register letters.
 */

import { useEffect, useState } from 'react';
import { Plus, Trash2, X, Tag, Upload, PenTool, ShieldCheck, FileText, Pencil, Save } from 'lucide-react';
import { officeApi, LetterTemplate, OfficeMeta, OfficeTag, OfficeUserSignature, SecretariatInfo } from '../../api/office';
import { useToast } from '../../components/Toast';
import { apiErrorMessage } from '../../lib/apiError';
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { Button, Checkbox, Dialog, Field, Select, inputClass } from '../../components/ui'
import { CHART_SERIES } from '../../lib/chartTokens'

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
  // A failing field turns red and shakes; the message sits under it.
  const [errors, setErrors] = useState<{ pattern?: string; padding?: string }>({});
  const [attempt, setAttempt] = useState(0);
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
    const next: typeof errors = {};
    const unknown = (form.pattern.match(/\{[^}]+\}/g) || [])
      .filter((token) => !['{year}', '{code}', '{type}', '{seq}'].includes(token));
    if (!form.pattern.includes('{seq}')) next.pattern = 'الگوی شماره باید شامل {seq} باشد.';
    else if (unknown.length > 0) next.pattern = `جای‌نگهدار ناشناخته: ${unknown.join('، ')}`;
    const padding = Number(form.padding);
    if (!Number.isFinite(padding) || padding < 3 || padding > 10)
      next.padding = 'تعداد ارقام شماره باید بین ۳ و ۱۰ باشد.';
    setErrors(next);
    setAttempt((value) => value + 1);
    if (next.pattern || next.padding) {
      toast(next.pattern || next.padding || '', 'error');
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
        <Button variant="secondary" size="sm" onClick={() => setOpen((value) => !value)}>
          {open ? 'بستن تنظیمات شماره‌گذاری' : 'تنظیمات شماره‌گذاری'}
        </Button>
      </div>
      {open && (
        <div className="mt-3 space-y-3 border-t border-nx-border pt-3 dark:border-nx-navy-border">
          <Field
            label="الگوی شماره (جای‌نگهدارها: {year} {code} {type} {seq})"
            error={errors.pattern}
            shakeKey={attempt}
          >
            <input
              value={form.pattern}
              onChange={(e) => {
                setForm({ ...form, pattern: e.target.value })
                if (errors.pattern) setErrors((prev) => ({ ...prev, pattern: undefined }))
              }}
              dir="ltr"
              className={`${inputClass} font-mono`}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="تعداد ارقام شمارهٔ ترتیبی" error={errors.padding} shakeKey={attempt}>
              <input
                value={form.padding}
                onChange={(e) => {
                  setForm({ ...form, padding: e.target.value })
                  if (errors.padding) setErrors((prev) => ({ ...prev, padding: undefined }))
                }}
                inputMode="numeric"
                className={inputClass}
              />
            </Field>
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
                    className={`${inputClass} mt-1 text-center`}
                  />
                </label>
              ))}
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200">
            <Checkbox
              checked={form.persian}
              onCheckedChange={(value) => setForm({ ...form, persian: value })}
            />
            نمایش اعداد شماره با ارقام فارسی (۰۱۲۳۴۵۶۷۸۹)
          </label>
          <div className="flex items-center justify-end gap-2 pt-1">
            <Button onClick={save} loading={saving}>
              ذخیرهٔ تنظیمات
            </Button>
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
  const [color, setColor] = useState<string>(CHART_SERIES.blue);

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
          className={`${inputClass} min-w-0 flex-1`}
        />
        <input
          type="color"
          value={color}
          onChange={(e) => setColor(e.target.value)}
          title="رنگ برچسب"
          className="h-8 w-10 cursor-pointer rounded border border-nx-border bg-white p-0.5 dark:border-nx-navy-border dark:bg-nx-navy"
        />
        <Button size="sm" icon={Plus} onClick={() => void submit()}>
          افزودن برچسب
        </Button>
      </div>
      {tags.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {tags.map((t) => (
            <span
              key={t.id}
              className="inline-flex items-center gap-1.5 rounded-full border border-nx-border bg-white px-3 py-1 text-xs font-medium text-slate-800 shadow-xs dark:border-nx-navy-border dark:bg-nx-navy dark:text-white"
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: t.color || CHART_SERIES.blue }} />
              {t.name}
              <Button
                variant="ghost"
                size="sm"
                icon={X}
                className="!h-5 !w-5"
                onClick={() => void onRemove(t.id)}
                title="حذف برچسب"
                aria-label="حذف برچسب"
              />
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
  const [memberDraft, setMemberDraft] = useState<
    Record<number, { userId: string; canRegister: boolean; isManager: boolean }>
  >({});
  const [memberErrors, setMemberErrors] = useState<Record<number, string>>({});
  const [memberAttempt, setMemberAttempt] = useState(0);
  const [generalTags, setGeneralTags] = useState<OfficeTag[]>([]);
  const [circularTags, setCircularTags] = useState<OfficeTag[]>([]);
  const [signatures, setSignatures] = useState<OfficeUserSignature[]>([]);
  const [sigUploadingId, setSigUploadingId] = useState<number | null>(null);
  const [templates, setTemplates] = useState<LetterTemplate[]>([]);
  const [editingTpl, setEditingTpl] = useState<{
    id: number | null;
    title: string;
    template_type: string;
    subject_template: string;
    body_template: string;
  } | null>(null);
  const [savingTpl, setSavingTpl] = useState(false);
  const [draftErrors, setDraftErrors] = useState<{ name?: string; code?: string }>({});
  const [draftAttempt, setDraftAttempt] = useState(0);
  const [tplTitleError, setTplTitleError] = useState<string>();
  const [tplAttempt, setTplAttempt] = useState(0);

  const load = async () => {
    setLoading(true);
    try {
      const [secRes, generalTagRes, circularTagRes, sigRes, tplRes] = await Promise.all([
        officeApi.getSecretariats(),
        officeApi.listTags('general'),
        officeApi.listTags('circular'),
        officeApi.getUserSignatures().catch(() => ({ data: { data: [] as OfficeUserSignature[] } })),
        officeApi.getTemplates().catch(() => ({ data: { data: [] as LetterTemplate[] } })),
      ]);
      setRows(secRes.data.data);
      setGeneralTags(generalTagRes.data.data || []);
      setCircularTags(circularTagRes.data.data || []);
      setSignatures(sigRes.data.data || []);
      setTemplates(tplRes.data.data || []);
    } catch {
      toast('خطا در دریافت دبیرخانه‌ها', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleSaveTemplate = async () => {
    if (!editingTpl) return;
    if (!editingTpl.title.trim()) {
      setTplTitleError('عنوان قالب را بنویسید.');
      setTplAttempt((value) => value + 1);
      toast('عنوان قالب را بنویسید', 'error');
      return;
    }
    setTplTitleError(undefined);
    setSavingTpl(true);
    try {
      if (editingTpl.id) {
        const res = await officeApi.updateTemplate(editingTpl.id, {
          title: editingTpl.title.trim(),
          template_type: editingTpl.template_type,
          subject_template: editingTpl.subject_template,
          body_template: editingTpl.body_template,
        });
        setTemplates((prev) => prev.map((t) => (t.id === editingTpl.id ? res.data.data : t)));
        toast('قالب با موفقیت ویرایش شد', 'success');
      } else {
        const res = await officeApi.createTemplate({
          title: editingTpl.title.trim(),
          template_type: editingTpl.template_type,
          subject_template: editingTpl.subject_template,
          body_template: editingTpl.body_template,
        });
        setTemplates((prev) => [...prev, res.data.data]);
        toast('قالب جدید ایجاد شد', 'success');
      }
      setEditingTpl(null);
    } catch (error) {
      toast(apiErrorMessage(error, 'ذخیره قالب انجام نشد'), 'error');
    } finally {
      setSavingTpl(false);
    }
  };

  const { busy, runOnce } = useActionLock()
  const handleDeleteTemplate = (tplId: number) => runOnce(async () => {
    if (!(await confirmAction({ message: 'آیا از حذف این قالب آماده اطمینان دارید؟' }))) return;
    try {
      await officeApi.deleteTemplate(tplId);
      setTemplates((prev) => prev.filter((t) => t.id !== tplId));
      if (editingTpl?.id === tplId) setEditingTpl(null);
      toast('قالب حذف شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'حذف قالب انجام نشد'), 'error');
    }
  });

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
    const next: typeof draftErrors = {};
    if (!draft.name.trim()) next.name = 'نام دبیرخانه را بنویسید.';
    if (!draft.code.trim()) next.code = 'کد دبیرخانه را بنویسید.';
    setDraftErrors(next);
    setDraftAttempt((value) => value + 1);
    if (next.name || next.code) {
      toast(next.name || next.code || '', 'error');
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
      setMemberErrors((prev) => ({ ...prev, [secretariatId]: 'کاربر را انتخاب کنید.' }));
      setMemberAttempt((n) => n + 1);
      toast('کاربر را انتخاب کنید', 'error');
      return;
    }
    setMemberErrors((prev) => { const next = { ...prev }; delete next[secretariatId]; return next });
    try {
      await officeApi.addSecretariatMember(secretariatId, {
        user_id: Number(entry.userId),
        can_register: entry.canRegister,
        is_manager: Boolean(entry.isManager),
      });
      setMemberDraft((prev) => ({
        ...prev,
        [secretariatId]: { userId: '', canRegister: true, isManager: false },
      }));
      toast('عضو دبیرخانه ثبت شد', 'success');
      await load();
    } catch {
      toast('ثبت عضو انجام نشد', 'error');
    }
  };

  const toggleMemberRole = async (
    secretariatId: number,
    memberId: number,
    patch: { can_register?: boolean; is_manager?: boolean },
  ) => {
    try {
      await officeApi.updateSecretariatMember(secretariatId, { member_id: memberId, ...patch });
      toast('دسترسی عضو دبیرخانه به‌روزرسانی شد', 'success');
      await load();
    } catch (error) {
      toast(apiErrorMessage(error, 'به‌روزرسانی دسترسی عضو انجام نشد'), 'error');
    }
  };

  const handleUploadUserSig = async (userId: number, file?: File) => {
    if (!file) return;
    setSigUploadingId(userId);
    try {
      const res = await officeApi.uploadUserSignature(userId, file);
      setSignatures((prev) =>
        prev.map((s) =>
          s.user_id === userId
            ? {
                ...s,
                has_signature: true,
                signature_data_uri: res.data.data.signature_data_uri,
              }
            : s,
        ),
      );
      toast('اسکن امضای کاربر ذخیره شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'ذخیره امضا انجام نشد'), 'error');
    } finally {
      setSigUploadingId(null);
    }
  };

  const handleDeleteUserSig = async (userId: number) => {
    setSigUploadingId(userId);
    try {
      await officeApi.deleteUserSignature(userId);
      setSignatures((prev) =>
        prev.map((s) =>
          s.user_id === userId ? { ...s, has_signature: false, signature_data_uri: '' } : s,
        ),
      );
      toast('امضای کاربر حذف شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'حذف امضا انجام نشد'), 'error');
    } finally {
      setSigUploadingId(null);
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

  const content = (
    <>
        {embedded && (
          <div className="mb-4">
            <h2 className="text-lg font-bold text-nx-navy dark:text-white">دبیرخانه‌ها و ثبت‌کنندگان</h2>
            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">
              کاربران از فهرست مرکزی کاربران شرکت انتخاب می‌شوند؛ فقط اعضای دارای حق «ثبت» می‌توانند برای نامه شماره رسمی بگیرند.
            </p>
          </div>
        )}

        <div className="mb-4 grid items-start gap-2 rounded-lg border border-nx-border bg-slate-50/50 p-3 sm:grid-cols-3 dark:border-nx-navy-border dark:bg-nx-navy-elevated/20">
          <Field label="نام دبیرخانه" required error={draftErrors.name} shakeKey={draftAttempt}>
            <input
              value={draft.name}
              onChange={(e) => {
                setDraft({ ...draft, name: e.target.value })
                if (draftErrors.name) setDraftErrors((prev) => ({ ...prev, name: undefined }))
              }}
              placeholder="نام دبیرخانه"
              className={inputClass}
            />
          </Field>
          <Field label="کد دبیرخانه" required error={draftErrors.code} shakeKey={draftAttempt}>
            <input
              value={draft.code}
              onChange={(e) => {
                setDraft({ ...draft, code: e.target.value })
                if (draftErrors.code) setDraftErrors((prev) => ({ ...prev, code: undefined }))
              }}
              placeholder="کد (مثلاً CEN)"
              className={inputClass}
            />
          </Field>
          <Button icon={Plus} onClick={create}>ایجاد</Button>
        </div>

        {loading ? (
          <p className="text-sm text-nx-muted dark:text-nx-mist">در حال بارگذاری…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-nx-muted dark:text-nx-mist">دبیرخانه‌ای تعریف نشده است.</p>
        ) : (
          <ul className="space-y-3">
            {rows.map((row) => (
              <li key={row.id} className="rounded-lg border border-nx-border p-3 dark:border-nx-navy-border">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-nx-navy dark:text-white">
                    {row.name} <span className="font-mono text-xs text-nx-muted dark:text-nx-mist">({row.code})</span>
                  </p>
                  {!row.is_active && <span className="text-xs text-nx-danger">غیرفعال</span>}
                </div>

                {row.members.length === 0 ? (
                  <p className="mt-2 text-xs text-nx-muted dark:text-nx-mist">عضوی ندارد؛ فقط مدیر/CEO می‌تواند ثبت کند.</p>
                ) : (
                  <ul className="mt-2 space-y-1">
                    {row.members.map((member) => (
                      <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-1.5 text-nx-navy dark:text-white">
                          {member.user_name}
                          {member.is_manager && (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              <ShieldCheck className="h-3 w-3" /> مدیر دبیرخانه (مجاز به حذف)
                            </span>
                          )}
                        </span>
                        <span className="flex items-center gap-3">
                          <label className="flex items-center gap-1 cursor-pointer text-[11px] text-slate-600 dark:text-slate-300">
                            <Checkbox
                              checked={Boolean(member.is_manager)}
                              onCheckedChange={(value) =>
                                void toggleMemberRole(row.id, member.id, { is_manager: value })
                              }
                            />
                            مدیر دبیرخانه
                          </label>
                          <label className="flex items-center gap-1 cursor-pointer text-[11px] text-nx-teal-ink dark:text-nx-teal">
                            <Checkbox
                              checked={Boolean(member.can_register)}
                              onCheckedChange={(value) =>
                                void toggleMemberRole(row.id, member.id, { can_register: value })
                              }
                            />
                            حق ثبت
                          </label>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={Trash2}
                            className="text-nx-danger-600 dark:text-nx-danger-300"
                            onClick={() => removeMember(row.id, member.id)}
                            title="حذف عضو"
                            aria-label="حذف عضو"
                          />
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-2 flex flex-wrap items-end gap-2">
                  <Field label="افزودن عضو" error={memberErrors[row.id]} shakeKey={memberAttempt} className="min-w-0 flex-1">
                    <Select
                      value={memberDraft[row.id]?.userId || ''}
                      onChange={(e) => {
                        setMemberDraft((prev) => ({
                          ...prev,
                          [row.id]: {
                            userId: e.target.value,
                            canRegister: prev[row.id]?.canRegister ?? true,
                            isManager: prev[row.id]?.isManager ?? false,
                          },
                        }));
                        setMemberErrors((prev) => { const next = { ...prev }; delete next[row.id]; return next });
                      }}
                    >
                      <option value="">افزودن عضو…</option>
                      {meta.users.map((user) => (
                        <option key={user.id} value={user.id}>
                          {user.name}
                          {user.division_name ? ` — ${user.division_name}` : ''}
                          {user.role && ROLE_LABEL[user.role] ? ` (${ROLE_LABEL[user.role]})` : ''}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <Checkbox
                      checked={memberDraft[row.id]?.canRegister ?? true}
                      onCheckedChange={(value) => setMemberDraft((prev) => ({
                        ...prev,
                        [row.id]: {
                          userId: prev[row.id]?.userId || '',
                          canRegister: value,
                          isManager: prev[row.id]?.isManager ?? false,
                        },
                      }))}
                    />
                    حق ثبت
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
                    <Checkbox
                      checked={memberDraft[row.id]?.isManager ?? false}
                      onCheckedChange={(value) => setMemberDraft((prev) => ({
                        ...prev,
                        [row.id]: {
                          userId: prev[row.id]?.userId || '',
                          canRegister: prev[row.id]?.canRegister ?? true,
                          isManager: value,
                        },
                      }))}
                    />
                    مدیر دبیرخانه
                  </label>
                  <Button variant="secondary" size="sm" onClick={() => addMember(row.id)}>افزودن</Button>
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

        {/* Digital Signatures Management for Office Letters & Issued Invoices */}
        {signatures.length > 0 && (
          <div className="mt-6 rounded-xl border border-nx-border bg-slate-50/60 p-4 dark:border-nx-navy-border dark:bg-nx-navy-elevated/30">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PenTool className="h-4 w-4 text-nx-blue dark:text-nx-teal" />
                <h3 className="text-xs font-bold text-slate-800 dark:text-white">
                  امضاهای دیجیتال کاربران (مکاتبات اداری، صورت‌حساب‌ها و نامه اعلام بدهی)
                </h3>
              </div>
              <span className="text-[11px] text-nx-muted dark:text-nx-mist">
                امضای مدیر مالی به‌طور خودکار زیر صورت‌حساب‌های صادرشده و نامه‌های اعلام بدهی با سمت «مدیر مالی و اداری» درج می‌شود.
              </span>
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {signatures.map((sig) => (
                <div
                  key={sig.user_id}
                  className={`flex items-center justify-between gap-3 rounded-lg border p-2.5 text-xs ${
                    sig.is_finance_manager
                      ? 'border-emerald-300 bg-emerald-50/50 dark:border-emerald-700/60 dark:bg-emerald-950/20'
                      : 'border-nx-border bg-white dark:border-nx-navy-border dark:bg-nx-navy'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                      <span className="truncate">{sig.name}</span>
                      {sig.is_finance_manager && (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          مدیر مالی (امضاکننده صورت‌حساب و اعلام بدهی)
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] text-nx-muted dark:text-nx-mist">
                      {sig.department || ROLE_LABEL[sig.role] || sig.role}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {sig.signature_data_uri ? (
                      <img
                        src={sig.signature_data_uri}
                        alt={`امضای ${sig.name}`}
                        className="h-9 w-20 rounded border border-slate-200 bg-white object-contain p-0.5"
                      />
                    ) : (
                      <span className="text-[10px] text-nx-muted dark:text-nx-mist">بدون امضا</span>
                    )}
                    <label className="cursor-pointer rounded-lg border border-nx-border bg-white px-2.5 py-1 text-[11px] font-medium text-nx-blue hover:bg-nx-blue/5 dark:border-nx-navy-border dark:bg-nx-navy">
                      <span className="inline-flex items-center gap-1">
                        <Upload className="h-3 w-3" />
                        {sigUploadingId === sig.user_id ? '…' : sig.has_signature ? 'تغییر' : 'آپلود'}
                      </span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        disabled={sigUploadingId === sig.user_id}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = '';
                          void handleUploadUserSig(sig.user_id, f);
                        }}
                      />
                    </label>
                    {sig.has_signature && (
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Trash2}
                        className="text-nx-danger-600 dark:text-nx-danger-300"
                        disabled={sigUploadingId === sig.user_id}
                        onClick={() => void handleDeleteUserSig(sig.user_id)}
                        title="حذف امضا"
                        aria-label="حذف امضا"
                      />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Ready Letter Templates Management */}
        <div className="mt-6 rounded-xl border border-nx-border bg-slate-50/60 p-4 dark:border-nx-navy-border dark:bg-nx-navy-elevated/30">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText className="h-4 w-4 text-nx-blue dark:text-nx-teal" />
              <h3 className="text-xs font-bold text-slate-800 dark:text-white">
                تمپلت‌ها و قالب‌های آماده نامه اداری
              </h3>
            </div>
            <Button
              icon={Plus}
              onClick={() =>
                setEditingTpl({
                  id: null,
                  title: '',
                  template_type: 'outgoing',
                  subject_template: '',
                  body_template: '',
                })
              }
            >
              افزودن تمپلت جدید
            </Button>
          </div>

          {editingTpl && (
            <div className="mb-4 space-y-3 rounded-xl border border-nx-blue/30 bg-white p-4 shadow-sm dark:border-nx-navy-border dark:bg-nx-navy">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-nx-blue">
                  {editingTpl.id ? `ویرایش قالب: ${editingTpl.title}` : 'ایجاد قالب آماده جدید'}
                </p>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={X}
                  onClick={() => setEditingTpl(null)}
                  title="بستن قالب"
                  aria-label="بستن قالب"
                />
              </div>
              <div className="grid items-start gap-2.5 sm:grid-cols-3">
                <Field
                  label="عنوان قالب"
                  required
                  error={tplTitleError}
                  shakeKey={tplAttempt}
                  className="sm:col-span-2"
                >
                  <input
                    type="text"
                    placeholder="عنوان قالب (نمایش در لیست)"
                    value={editingTpl.title}
                    onChange={(e) => {
                      setEditingTpl({ ...editingTpl, title: e.target.value })
                      if (tplTitleError) setTplTitleError(undefined)
                    }}
                    className={inputClass}
                  />
                </Field>
                <Select
                  value={editingTpl.template_type}
                  onChange={(e) => setEditingTpl({ ...editingTpl, template_type: e.target.value })}
                  className="min-w-0 px-2.5"
                >
                  <option value="outgoing">نامه صادره</option>
                  <option value="internal">نامه داخلی</option>
                  <option value="incoming">نامه وارده</option>
                  <option value="circular">بخش‌نامه</option>
                  <option value="operational_doc">سند عملیاتی</option>
                </Select>
              </div>
              <input
                type="text"
                placeholder="موضوع پیش‌فرض نامه"
                value={editingTpl.subject_template}
                onChange={(e) => setEditingTpl({ ...editingTpl, subject_template: e.target.value })}
                className={inputClass}
              />
              <textarea
                rows={8}
                placeholder="متن قالب آماده…"
                value={editingTpl.body_template}
                onChange={(e) => setEditingTpl({ ...editingTpl, body_template: e.target.value })}
                className={`${inputClass} resize-y leading-6`}
              />
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setEditingTpl(null)}>انصراف</Button>
                <Button size="sm" icon={Save} loading={savingTpl} onClick={() => void handleSaveTemplate()}>
                  ذخیره تغییرات تمپلت
                </Button>
              </div>
            </div>
          )}

          {templates.length === 0 ? (
            <p className="text-[11px] text-slate-500 dark:text-nx-mist">هنوز قالبی ثبت نشده است.</p>
          ) : (
            <div className="space-y-2">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nx-border bg-white px-3 py-2 text-xs dark:border-nx-navy-border dark:bg-nx-navy"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900 dark:text-white">
                      <span>{tpl.title}</span>
                      {tpl.is_default && (
                        <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700">
                          پیش‌فرض
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-nx-muted dark:text-nx-mist">
                      موضوع: {tpl.subject_template || '—'}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      icon={Pencil}
                      onClick={() =>
                        setEditingTpl({
                          id: tpl.id,
                          title: tpl.title,
                          template_type: tpl.template_type || 'outgoing',
                          subject_template: tpl.subject_template || '',
                          body_template: tpl.body_template || '',
                        })
                      }
                    >
                      ویرایش
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={Trash2}
                      className="text-nx-danger-600 dark:text-nx-danger-300"
                      disabled={busy}
                      onClick={() => void handleDeleteTemplate(tpl.id)}
                      title="حذف قالب"
                      aria-label="حذف قالب"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
    </>
  );

  if (embedded) {
    return (
      <div className="rounded-xl border border-nx-border bg-white p-5 dark:border-nx-navy-border dark:bg-nx-navy">
        {content}
      </div>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(next) => { if (!next) onClose?.() }}
      size="lg"
      className="nx-dialog-wide"
      title="دبیرخانه‌ها و ثبت‌کنندگان"
      footer={
        <div className="flex justify-end">
          <Button variant="secondary" onClick={onClose}>بستن</Button>
        </div>
      }
    >
      {content}
    </Dialog>
  );
}
