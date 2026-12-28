/**
 * Correspondence detail — letter, routing, timeline and related business records.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowRight, Archive, BadgeCheck, Building2, Download, Eye, FileText, Link2, Maximize2, MessageSquare,
  Minimize2, Paperclip, Pencil, Plus, Printer, Send, Tag, Trash2, Upload, Users, X,
} from 'lucide-react';

import { Button, SearchInput, inputClass } from '../../components/ui';
import { officeApi, Attachment, Letter, OfficeMeta, BusinessLink, TimelineEvent, HotelReservationData, OfficeUserSignature } from '../../api/office';
import { useToast } from '../../components/Toast';
import DocumentPreviewModal from '../../components/document-preview/DocumentPreviewModal';
import type { PreviewSource } from '../../components/document-preview/types';
import JalaliDateInput from '../../components/JalaliDateInput';
import { formatJalali, formatJalaliDateTime } from '../../lib/jalali';
import OfficialLetterPrintModal from './OfficialLetterPrintModal';
import LetterTemplateSelector from './LetterTemplateSelector';
import HierarchicalUserSelect from './HierarchicalUserSelect';
import HotelReservationForm, {
  createDefaultHotelReservation,
  formatHotelReservationBody,
} from './HotelReservationForm';
import HotelReservationView from './HotelReservationView';
import CounterpartyOrgInput from './CounterpartyOrgInput';
import { EntityAttachmentModal } from '../messaging/components/EntityAttachmentModal';
import type { EntityItem } from '../../api/messaging';
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { Select, TagPicker } from '../../components/ui'
import { useAuthStore } from '../../store/authStore'


const TYPE_LABEL: Record<string, string> = {
  incoming: 'وارده',
  outgoing: 'صادره',
  internal: 'داخلی',
  contract: 'قرارداد',
  circular: 'بخش‌نامه',
  operational_doc: 'سند عملیاتی',
};
const STATUS_LABEL: Record<string, string> = {
  open: 'باز', in_progress: 'در جریان', awaiting_reply: 'در انتظار پاسخ',
  answered: 'پاسخ داده‌شده', closed: 'بسته‌شده',
};
const PRIORITY_LABEL: Record<string, string> = { low: 'کم', normal: 'عادی', high: 'زیاد', urgent: 'فوری' };
const CONF_LABEL: Record<string, string> = {
  normal: 'عادی', confidential: 'محرمانه', highly_confidential: 'خیلی محرمانه', restricted: 'محدود',
};
const ENTITY_LABEL: Record<string, string> = {
  customer: 'مشتری / شرکت', invoice: 'صورت‌حساب', receipt: 'رسید', payment: 'پرداخت',
  opportunity: 'فرصت CRM', lead: 'سرنخ CRM', activity: 'فعالیت CRM', correspondence: 'نامه اداری',
};
const ACTION_LABEL: Record<string, string> = {
  created: 'ایجاد پیش‌نویس', registered: 'ثبت در دبیرخانه', referred: 'ارجاع',
  replied: 'پاسخ', archived: 'بایگانی', read: 'خوانده‌شده', updated: 'ویرایش پیش‌نویس',
  attachment_added: 'افزودن پیوست', attachment_deleted: 'حذف پیوست',
  attachment_downloaded: 'دانلود پیوست',
  viewed: 'مشاهده نامه',
};
const RELATION_LABEL: Record<string, string> = {
  about: 'درباره', concerns: 'مربوط به', invoice_for: 'صورت‌حساب مربوط', payment_for: 'پرداخت مربوط',
  customer_context: 'زمینه مشتری', supporting_evidence: 'مستند پشتیبان', follow_up_to: 'پیگیری',
  discussed_in: 'بحث‌شده در',
};

const CARD = 'rounded-xl border border-nx-border bg-white p-4 dark:border-nx-navy-border dark:bg-nx-navy';
const DELIVERY_LABEL: Record<string, string> = {
  primary: 'گیرنده اصلی', action_required: 'نیازمند اقدام', cc: 'رونوشت', bcc: 'رونوشت مخفی',
  information: 'جهت اطلاع',
};

type RecipientDraft = {
  label: string;
  recipient_type: string;
  delivery_type: string;
  recipient_user_id?: number;
  recipient_team_id?: number;
  recipient_division_id?: number;
  external_name?: string;
};

function errorMessage(error: unknown, fallback: string) {
  const err = error as { response?: { data?: { message?: string } } };
  return err.response?.data?.message || fallback;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes.toLocaleString('fa-IR')} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} کیلوبایت`;
  return `${(bytes / (1024 * 1024)).toLocaleString('fa-IR', { maximumFractionDigits: 1 })} مگابایت`;
}

function money(value: unknown) {
  if (typeof value !== 'number') return '—';
  return `${value.toLocaleString('fa-IR')} ریال`;
}

export default function CorrespondenceDetailPage() {
  const { id } = useParams();
  const letterId = Number(id);
  const navigate = useNavigate();
  const { toast } = useToast();
  const currentUserId = useAuthStore((s) => s.user?.id);
  const [letter, setLetter] = useState<Letter | null>(null);
  const [letterSignatures, setLetterSignatures] = useState<OfficeUserSignature[]>([]);
  const [meta, setMeta] = useState<OfficeMeta | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [links, setLinks] = useState<BusinessLink[]>([]);
  const [replyBody, setReplyBody] = useState('');
  const [workflowOpen, setWorkflowOpen] = useState(false);
  const [comment, setComment] = useState('');
  const [referOpen, setReferOpen] = useState(false);
  const [referForm, setReferForm] = useState({ user_id: '', route_type: 'action', instruction: '' });
  const [linkForm, setLinkForm] = useState({ entity_type: 'customer', q: '', relationship_type: 'concerns' });
  const [searchResults, setSearchResults] = useState<{ id: string; label: string; sublabel: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editForm, setEditForm] = useState({
    subject: '',
    body: '',
    secretariat_id: '',
    priority: 'normal',
    due_at: '',
    sender_organization: '',
    counterparty_customer_code: '',
    recipients: [] as RecipientDraft[],
  });
  const [editHotelForm, setEditHotelForm] = useState<HotelReservationData | null>(null);
  const [bodyExpanded, setBodyExpanded] = useState(false);
  const [newRecipient, setNewRecipient] = useState({ user_id: '', delivery_type: 'primary' });
  const fileInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ attachment: Attachment; source: PreviewSource } | null>(null);
  const [upload, setUpload] = useState<{ name: string; progress: number } | null>(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);
  const [entityModalOpen, setEntityModalOpen] = useState(false);

  const handleAttachEntity = async (entity: EntityItem) => {
    if (!letterId) return;
    await act(
      () =>
        officeApi.addBusinessLink(letterId, {
          entity_type: entity.entity_type,
          source_record_id: entity.entity_id,
          relationship_type: 'concerns',
        }),
      'سند با موفقیت پیوند شد',
    );
  };

  const load = useCallback(async () => {
    try {
      const [res, events, sigs] = await Promise.all([
        officeApi.getLetter(letterId),
        officeApi.getTimeline(letterId),
        officeApi.getUserSignatures(letterId),
      ]);
      setLetter(res.data.data);
      setLinks(res.data.data.business_links || []);
      setTimeline(events.data.data);
      setLetterSignatures((sigs.data.data || []).filter((s) => s.has_signature && s.signature_data_uri));
    } catch {
      toast('نامه یافت نشد', 'error');
      navigate('/erp/office');
    }
  }, [letterId, navigate, toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    officeApi.getMeta().then((res) => setMeta(res.data.data)).catch(() => undefined);
  }, []);

  const act = async (fn: () => Promise<unknown>, message: string) => {
    setBusy(true);
    try {
      await fn();
      toast(message, 'success');
      await load();
    } catch (err) {
      toast(errorMessage(err, 'عملیات انجام نشد'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const searchRecord = async () => {
    try {
      const res = await officeApi.searchBusiness(linkForm.entity_type, linkForm.q);
      setSearchResults(res.data.data);
      if (res.data.data.length === 0) toast('رکوردی یافت نشد', 'error');
    } catch {
      toast('جستجو انجام نشد', 'error');
    }
  };

  const startEdit = () => {
    if (!letter) return;
    const existingRes = letter.extra_data?.hotel_reservation;
    setEditHotelForm(existingRes ? JSON.parse(JSON.stringify(existingRes)) : null);
    setEditForm({
      subject: letter.subject,
      body: letter.body || '',
      secretariat_id: letter.secretariat ? String(letter.secretariat) : '',
      priority: letter.priority,
      due_at: letter.due_at ? new Date(letter.due_at).toISOString().slice(0, 10) : '',
      sender_organization: letter.sender_organization || '',
      counterparty_customer_code: String(letter.extra_data?.counterparty_customer_code || ''),
      recipients: (letter.recipients || []).map((recipient) => ({
        label: recipient.user_name || recipient.team_name || recipient.division_name || recipient.external_name,
        recipient_type: recipient.recipient_type,
        delivery_type: recipient.delivery_type,
        recipient_user_id: recipient.recipient_user ?? undefined,
        recipient_team_id: recipient.recipient_team ?? undefined,
        recipient_division_id: recipient.recipient_division ?? undefined,
        external_name: recipient.external_name || undefined,
      })),
    });
    setEditing(true);
  };

  const saveDraft = async () => {
    if (!letter) return;
    setBusy(true);
    try {
      const nextExtra: Record<string, unknown> = { ...(letter.extra_data || {}) };
      if (editHotelForm) {
        nextExtra.hotel_reservation = editHotelForm;
      } else {
        delete nextExtra.hotel_reservation;
      }
      if (editForm.counterparty_customer_code) {
        nextExtra.counterparty_customer_code = editForm.counterparty_customer_code;
      } else {
        delete nextExtra.counterparty_customer_code;
      }
      await officeApi.updateLetter(letter.id, {
        subject: editForm.subject,
        body: editHotelForm ? formatHotelReservationBody(editHotelForm) : editForm.body,
        secretariat_id: editForm.secretariat_id ? Number(editForm.secretariat_id) : null,
        sender_organization: editForm.sender_organization.trim(),
        extra_data: nextExtra,
        priority: editForm.priority,
        due_at: editForm.due_at ? new Date(`${editForm.due_at}T23:59:59`).toISOString() : null,
        recipients: editForm.recipients.map((recipient) => ({
          recipient_type: recipient.recipient_type,
          delivery_type: recipient.delivery_type,
          ...(recipient.recipient_user_id ? { recipient_user_id: recipient.recipient_user_id } : {}),
          ...(recipient.recipient_team_id ? { recipient_team_id: recipient.recipient_team_id } : {}),
          ...(recipient.recipient_division_id ? { recipient_division_id: recipient.recipient_division_id } : {}),
          ...(recipient.external_name ? { external_name: recipient.external_name } : {}),
        })),
      });
      toast('پیش‌نویس به‌روزرسانی شد', 'success');
      setEditing(false);
      await load();
    } catch (err) {
      toast(errorMessage(err, 'ذخیره تغییرات انجام نشد'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const addRecipient = () => {
    const user = meta?.users.find((item) => String(item.id) === newRecipient.user_id);
    if (!user) return;
    if (editForm.recipients.some((recipient) => recipient.recipient_user_id === user.id)) {
      toast('این گیرنده قبلاً اضافه شده است', 'error');
      return;
    }
    setEditForm({
      ...editForm,
      recipients: [...editForm.recipients, {
        label: user.name, recipient_type: 'user', delivery_type: newRecipient.delivery_type,
        recipient_user_id: user.id,
      }],
    });
    setNewRecipient({ user_id: '', delivery_type: newRecipient.delivery_type });
  };

  const uploadAttachment = async (file: File) => {
    if (!letter) return;
    const form = new FormData();
    form.append('file', file);
    setBusy(true);
    setUpload({ name: file.name, progress: 0 });
    try {
      await officeApi.uploadAttachment(letter.id, form, (percent) => {
        setUpload({ name: file.name, progress: percent });
      });
      setUpload({ name: file.name, progress: 100 });
      toast(`«${file.name}» بارگذاری شد`, 'success');
      await load();
      window.setTimeout(() => setUpload(null), 900);
    } catch (err) {
      setUpload(null);
      toast(errorMessage(err, 'بارگذاری پیوست انجام نشد'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const { runOnce } = useActionLock()
  const removeLetter = () => runOnce(async () => {
    if (!letter) return;
    const confirmed = await confirmAction({
      title: 'حذف نامه',
      message: 'این نامه و پیوست‌هایش حذف می‌شود و شمارهٔ آن آزاد می‌شود.',
      confirmText: 'حذف نامه',
    })
    if (!confirmed) return;
    setBusy(true);
    try {
      const res = await officeApi.deleteLetter(letter.id);
      toast(res.data.message || 'نامه حذف شد', 'success');
      navigate('/erp/office/correspondence');
    } catch (err) {
      toast(errorMessage(err, 'حذف نامه انجام نشد'), 'error');
    } finally {
      setBusy(false);
    }
  });

  const openPreview = (attachment: Attachment) => {
    if (!letter) return;
    setPreview({
      attachment,
      source: {
        file: {
          name: attachment.original_name,
          mimeType: attachment.content_type || '',
          sizeBytes: attachment.size_bytes,
        },
        getBlob: () => officeApi.downloadAttachment(letter.id, attachment.id)
          .then((response) => new Blob([response.data], {
            type: attachment.content_type || 'application/octet-stream',
          })),
      },
    });
  };

  const closePreview = () => setPreview(null);

  const downloadWord = async () => {
    if (!letter) return;
    setBusy(true);
    try {
      const response = await officeApi.exportDocx(letter.id, {});
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `letter_${(letter.registration_number || `draft_${letter.id}`).replace(/\//g, '-')}.docx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast('خروجی Word انجام نشد', 'error');
    } finally {
      setBusy(false);
    }
  };

  const downloadAttachment = async (attachment: Attachment) => {
    if (!letter) return;
    try {
      const response = await officeApi.downloadAttachment(letter.id, attachment.id);
      const url = URL.createObjectURL(response.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = attachment.original_name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      toast('دانلود پیوست انجام نشد', 'error');
    }
  };

  if (!letter) return <p className="text-sm text-nx-muted dark:text-nx-mist">در حال بارگذاری…</p>;

  const canRegister = letter.registration_status === 'draft' && Boolean(
    meta?.capabilities.privileged ||
    (letter.secretariat && meta?.capabilities.register_secretariat_ids.includes(letter.secretariat)),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Button
            variant="ghost"
            size="sm"
            icon={ArrowRight}
            onClick={() => navigate('/erp/office')}
            title="بازگشت به میزکار"
            aria-label="بازگشت به میزکار"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="nx-number rounded bg-black/5 px-2 py-1 text-[11px] text-nx-muted dark:bg-white/10">
                {letter.registration_number || 'پیش‌نویس'}
              </span>
              <span className="rounded-full bg-nx-blue/10 px-2 py-0.5 text-[11px] text-nx-blue">
                {TYPE_LABEL[letter.correspondence_type]}
              </span>
              <span className="rounded-full bg-nx-teal/10 px-2 py-0.5 text-[11px] text-nx-teal-ink dark:text-nx-teal">
                {STATUS_LABEL[letter.current_status]}
              </span>
              {letter.confidentiality !== 'normal' && (
                <span className="rounded-full bg-nx-warning-950 px-2 py-0.5 text-[11px] text-nx-warning">
                  {CONF_LABEL[letter.confidentiality]}
                </span>
              )}
            </div>
            <h1 className="mt-2 text-lg font-bold text-nx-navy dark:text-white">{letter.subject}</h1>
            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">
              {letter.sender_display || '—'} · {formatJalali(letter.created_at)}
              {letter.due_at ? ` · مهلت: ${formatJalali(letter.due_at)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={Printer} onClick={() => setPrintModalOpen(true)}>چاپ نامه با سربرگ</Button>
          <Button variant="secondary" icon={Download} disabled={busy} onClick={downloadWord}>خروجی Word</Button>
          {letter.can_edit && !editing && (
            <Button variant="secondary" icon={Pencil} onClick={startEdit}>ویرایش پیش‌نویس</Button>
          )}
          {canRegister && (
            <Button icon={BadgeCheck} disabled={busy}
              onClick={() => act(() => officeApi.registerLetter(letter.id), 'نامه ثبت شد')}>
              ثبت در دبیرخانه
            </Button>
          )}
          <Button variant="secondary" icon={Send} onClick={() => setReferOpen((open) => !open)}>ارجاع</Button>
          {!letter.archived_at && (
            <Button variant="ghost" icon={Archive} disabled={busy}
              onClick={() => act(() => officeApi.archiveLetter(letter.id), 'نامه بایگانی شد')}>
              بایگانی
            </Button>
          )}
          {letter.can_delete && (
            <Button variant="ghost" icon={Trash2} disabled={busy} onClick={removeLetter}
              className="text-nx-danger-600 dark:text-nx-danger-300">
              حذف نامه
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-nx-border bg-white px-4 py-2.5 dark:border-nx-navy-border dark:bg-nx-navy">
        <span className="flex items-center gap-1.5 text-xs font-medium text-nx-muted dark:text-nx-mist">
          <Tag className="h-3.5 w-3.5" /> برچسب‌ها:
        </span>
        <div className="min-w-[220px] flex-1">
          <TagPicker
            ariaLabel="برچسب‌های نامه"
            allowCreate={letter.correspondence_type !== 'circular'}
            placeholder="افزودن برچسب…"
            value={(letter.tags || []).map((t) => t.name)}
            items={(meta?.tags || [])
              .filter((t) => (letter.correspondence_type === 'circular' ? t.category === 'circular' : t.category === 'general'))
              .map((t) => ({ value: t.name, label: t.name }))}
            onChange={async (names) => {
              try {
                const res = await officeApi.setLetterTags(letter.id, { tag_names: names });
                setLetter({ ...letter, tags: res.data.data });
                toast('برچسب‌ها به‌روزرسانی شد', 'success');
              } catch (err) {
                toast(errorMessage(err, 'تغییر برچسب مجاز نیست'), 'error');
              }
            }}
          />
        </div>
      </div>

      {editing && (
        <div className={CARD}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-nx-border pb-3 dark:border-nx-navy-border">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
              <Pencil className="h-4 w-4 text-nx-blue" /> ویرایش پیش‌نویس
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {meta?.capabilities?.can_use_hotel_reservation_form && (
                <Button
                  type="button"
                  size="sm"
                  variant={editHotelForm ? 'primary' : 'secondary'}
                  onClick={() => {
                    if (editHotelForm) {
                      setEditHotelForm(null);
                    } else {
                      const initial = createDefaultHotelReservation();
                      setEditHotelForm(initial);
                      setEditForm((prev) => ({
                        ...prev,
                        subject: prev.subject || 'درخواست رزرو اتاق',
                        body: formatHotelReservationBody(initial),
                      }));
                    }
                  }}
                >
                  {editHotelForm ? 'بازگشت به متن ساده' : 'فرم معرفی‌نامه هتل'}
                </Button>
              )}
              <LetterTemplateSelector
                correspondenceType={letter.correspondence_type}
                isSales={Boolean(meta?.capabilities?.can_use_hotel_reservation_form)}
                onSelect={(tpl) => {
                  const isHotelTpl =
                    tpl.title.includes('معرفی‌نامه مسافر به هتل') ||
                    tpl.body_template.includes('درخواست رزرو اتاق');
                  if (isHotelTpl) {
                    const initial = editHotelForm || createDefaultHotelReservation();
                    setEditHotelForm(initial);
                    setEditForm((prev) => ({
                      ...prev,
                      subject: tpl.subject_template || 'درخواست رزرو اتاق',
                      body: formatHotelReservationBody(initial),
                    }));
                  } else {
                    setEditHotelForm(null);
                    setEditForm((prev) => ({
                      ...prev,
                      subject: tpl.subject_template || prev.subject,
                      body: tpl.body_template || prev.body,
                    }));
                  }
                }}
                onSaveCurrentAsTemplate={() => ({
                  title: editForm.subject || 'قالب بدون عنوان',
                  subject: editForm.subject,
                  body: editForm.body,
                })}
              />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <input value={editForm.subject}
              onChange={(e) => setEditForm({ ...editForm, subject: e.target.value })}
              placeholder="موضوع نامه"
              className={`sm:col-span-2 ${inputClass}`} />
            <Select value={editForm.priority}
              onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
              className={inputClass}>
              {Object.entries(PRIORITY_LABEL).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </Select>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-nx-muted dark:text-nx-mist">
              دبیرخانه
              <Select value={editForm.secretariat_id}
                onChange={(e) => setEditForm({ ...editForm, secretariat_id: e.target.value })}
                className={`mt-1 ${inputClass}`}>
                <option value="">— بدون دبیرخانه —</option>
                {(meta?.secretariats || []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name} ({s.code})</option>
                ))}
              </Select>
            </label>
            <div className="text-xs text-nx-muted dark:text-nx-mist">
              <JalaliDateInput label="مهلت اقدام" value={editForm.due_at}
                onChange={(iso) => setEditForm({ ...editForm, due_at: iso })} />
            </div>
          </div>
          {(letter.correspondence_type === 'incoming' ||
            letter.correspondence_type === 'outgoing' ||
            editForm.sender_organization) && (
            <div className="mt-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 text-xs dark:border-indigo-900/50 dark:bg-indigo-950/20">
              <span className="mb-1.5 flex items-center gap-1.5 font-semibold text-indigo-900 dark:text-indigo-200">
                <Building2 className="h-3.5 w-3.5" />
                {letter.correspondence_type === 'incoming'
                  ? 'سازمان / ایرلاین / هتل / مشتری فرستنده به سازمان'
                  : 'سازمان / ایرلاین / هتل / مشتری مخاطب نامه صادره'}
              </span>
              <CounterpartyOrgInput
                meta={meta}
                value={editForm.sender_organization}
                correspondenceType={letter.correspondence_type}
                onChange={(nextVal, customerCode) =>
                  setEditForm((prev) => ({
                    ...prev,
                    sender_organization: nextVal,
                    counterparty_customer_code: customerCode || '',
                  }))
                }
              />
            </div>
          )}
          {editHotelForm ? (
            <div className="mt-3">
              <HotelReservationForm
                value={editHotelForm}
                onChange={(next) => {
                  setEditHotelForm(next);
                  setEditForm((prev) => ({ ...prev, body: formatHotelReservationBody(next) }));
                }}
              />
            </div>
          ) : (
            <div className="mt-3">
              <div className="mb-1.5 flex items-center justify-between text-xs text-nx-muted dark:text-nx-mist">
                <span>متن نامه</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  icon={bodyExpanded ? Minimize2 : Maximize2}
                  onClick={() => setBodyExpanded((prev) => !prev)}
                >
                  {bodyExpanded ? 'اندازه عادی' : 'بزرگ‌نمایی ویرایشگر'}
                </Button>
              </div>
              <textarea
                rows={bodyExpanded ? 24 : 14}
                value={editForm.body}
                onChange={(e) => setEditForm({ ...editForm, body: e.target.value })}
                placeholder="متن کامل نامه…"
                className={`${inputClass} min-h-[320px] resize-y leading-7`}
              />
            </div>
          )}

          <div className="mt-3 border-t border-nx-border pt-3 dark:border-nx-navy-border">
            <p className="text-xs font-medium text-nx-navy dark:text-white">گیرندگان</p>
            {editForm.recipients.length === 0 ? (
              <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">گیرنده‌ای ثبت نشده است.</p>
            ) : (
              <ul className="mt-2 space-y-1">
                {editForm.recipients.map((recipient, index) => (
                  <li key={`${recipient.recipient_type}-${recipient.label}-${index}`}
                    className="flex items-center gap-2 text-xs">
                    <span className="flex-1 text-nx-navy dark:text-white">{recipient.label}</span>
                    <Select value={recipient.delivery_type}
                      onChange={(e) => {
                        const recipients = [...editForm.recipients];
                        recipients[index] = { ...recipient, delivery_type: e.target.value };
                        setEditForm({ ...editForm, recipients });
                      }}
                      className="rounded border border-nx-border bg-transparent px-1.5 py-1 text-[11px] dark:border-nx-navy-border dark:text-white">
                      {Object.entries(DELIVERY_LABEL).map(([value, label]) => (
                        <option key={value} value={value}>{label}</option>
                      ))}
                    </Select>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={X}
                      onClick={() => setEditForm({
                        ...editForm, recipients: editForm.recipients.filter((_, i) => i !== index),
                      })}
                      title="حذف گیرنده"
                      aria-label="حذف گیرنده"
                    />
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <HierarchicalUserSelect
                meta={meta}
                value={newRecipient.user_id}
                onChange={(val) => setNewRecipient({ ...newRecipient, user_id: val })}
                placeholder="افزودن گیرنده…"
              />
              <Select value={newRecipient.delivery_type}
                onChange={(e) => setNewRecipient({ ...newRecipient, delivery_type: e.target.value })}
                className="min-w-0">
                {Object.entries(DELIVERY_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </Select>
              <Button variant="secondary" size="sm" disabled={!newRecipient.user_id} onClick={addRecipient}>
                افزودن
              </Button>
            </div>
          </div>

          <div className="mt-3 flex gap-2">
            <Button loading={busy} disabled={busy || !editForm.subject.trim()} onClick={saveDraft}>
              ذخیره تغییرات
            </Button>
            <Button variant="secondary" onClick={() => setEditing(false)}>
              انصراف
            </Button>
          </div>
        </div>
      )}

      {referOpen && (
        <div className={CARD}>
          <h3 className="mb-3 text-sm font-semibold text-nx-navy dark:text-white">ارجاع نامه</h3>
          <div className="grid gap-2 sm:grid-cols-3">
            <HierarchicalUserSelect
              meta={meta}
              value={referForm.user_id}
              onChange={(val) => setReferForm({ ...referForm, user_id: val })}
              placeholder="انتخاب کاربر…"
              className={inputClass}
            />
            <Select value={referForm.route_type} onChange={(e) => setReferForm({ ...referForm, route_type: e.target.value })}
              className={inputClass}>
              <option value="action">اقدام</option>
              <option value="review">بررسی</option>
              <option value="signature">امضا</option>
              <option value="information">اطلاع</option>
            </Select>
            <Button
              loading={busy}
              disabled={!referForm.user_id || busy}
              onClick={async () => {
                await act(
                  () => officeApi.referLetter(letter.id, {
                    target_type: 'user', user_id: Number(referForm.user_id),
                    route_type: referForm.route_type, instruction: referForm.instruction,
                  }),
                  'نامه ارجاع شد',
                );
                setReferOpen(false);
                setReferForm({ user_id: '', route_type: 'action', instruction: '' });
              }}
            >
              ارجاع
            </Button>
          </div>
          <input value={referForm.instruction}
            onChange={(e) => setReferForm({ ...referForm, instruction: e.target.value })}
            placeholder="دستور / توضیح برای گیرنده"
            className={`mt-2 ${inputClass}`} />
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <div className={CARD}>
            <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
              <FileText className="h-4 w-4 text-nx-blue" /> متن نامه
            </h2>
            {letter.extra_data?.hotel_reservation ? (
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <HotelReservationView data={letter.extra_data.hotel_reservation} />
              </div>
            ) : (
              <p className="whitespace-pre-wrap text-sm leading-7 text-nx-navy dark:text-white/90">
                {letter.body || 'بدون متن'}
              </p>
            )}
          </div>

          {letterSignatures.length > 0 && (
            <div className={CARD}>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
                <BadgeCheck className="h-4 w-4 text-nx-blue" /> امضای نامه
              </h2>
              <div className="flex flex-wrap gap-3">
                {letterSignatures.map((sig) => (
                  <div key={sig.user_id} className="rounded-lg border border-nx-border p-2 text-center dark:border-nx-navy-border">
                    <img src={sig.signature_data_uri} alt={`امضای ${sig.name}`}
                      className="mx-auto h-14 w-28 rounded bg-white object-contain p-1" />
                    <p className="mt-1 text-xs text-nx-navy dark:text-white">{sig.name}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(letter.routes || []).length > 0 && (
            <div className={CARD}>
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
                <Send className="h-4 w-4 text-nx-blue" /> ارجاعات
              </h2>
              <ul className="space-y-2">
                {(letter.routes || []).map((route) => (
                  <li key={route.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nx-border p-2 text-xs dark:border-nx-navy-border">
                    <div className="min-w-0">
                      <p className="font-medium text-nx-navy dark:text-white">
                        {route.to_user_name || '—'} · {route.route_type}
                      </p>
                      <p className="text-[10px] text-nx-muted dark:text-nx-mist">
                        {route.route_status}{route.instruction ? ` · ${route.instruction}` : ''}
                      </p>
                    </div>
                    {route.to_user === currentUserId && route.route_status !== 'cancelled' && (
                      <div className="flex shrink-0 items-center gap-1.5">
                        {route.route_status === 'pending' && (
                          <Button size="sm" variant="secondary" disabled={busy}
                            onClick={() => act(() => officeApi.respondRoute(letter.id, route.id, 'accept'), 'ارجاع تایید شد')}>
                            تایید
                          </Button>
                        )}
                        {(route.route_status === 'pending' || route.route_status === 'accepted') && (
                          <Button size="sm" disabled={busy}
                            onClick={() => act(() => officeApi.respondRoute(letter.id, route.id, 'complete'), 'ارجاع تکمیل شد')}>
                            تکمیل
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className={CARD}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
              <Paperclip className="h-4 w-4 text-nx-blue" /> پیوست‌ها ({(letter.attachments || []).length})
            </h2>
            {(letter.attachments || []).length === 0 ? (
              <p className="text-xs text-nx-muted dark:text-nx-mist">پیوستی ثبت نشده است.</p>
            ) : (
              <ul className="space-y-2">
                {(letter.attachments || []).map((attachment) => (
                  <li key={attachment.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-nx-border p-2 text-xs dark:border-nx-navy-border">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-nx-navy dark:text-white" title={attachment.original_name}>
                        {attachment.original_name}
                      </p>
                      <p className="text-[10px] text-nx-muted dark:text-nx-mist">
                        {formatBytes(attachment.size_bytes)} · {attachment.uploaded_by_name}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Eye}
                        onClick={() => openPreview(attachment)}
                        title="پیش‌نمایش"
                        aria-label="پیش‌نمایش پیوست"
                      />
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Download}
                        onClick={() => downloadAttachment(attachment)}
                        title="دانلود"
                        aria-label="دانلود پیوست"
                      />
                      {!letter.archived_at && (
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={Trash2}
                          className="text-nx-danger-600 dark:text-nx-danger-300"
                          disabled={busy}
                          onClick={() => act(
                            () => officeApi.deleteAttachment(letter.id, attachment.id), 'پیوست حذف شد',
                          )}
                          title="حذف پیوست"
                          aria-label="حذف پیوست"
                        />
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {!letter.archived_at && (
              <div className="mt-3 border-t border-nx-border pt-3 dark:border-nx-navy-border">
                <input ref={fileInput} type="file" className="hidden"
                  accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx,.zip"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void uploadAttachment(file);
                  }} />
                <Button variant="secondary" size="sm" icon={Upload} disabled={busy} onClick={() => fileInput.current?.click()}>
                  افزودن پیوست
                </Button>
                {upload && (
                  <div className="mt-2">
                    <div className="flex items-center justify-between gap-2 text-[10px] text-nx-muted dark:text-nx-mist">
                      <span className="truncate">{upload.name}</span>
                      <span>{upload.progress === 100 ? 'بارگذاری شد' : `${upload.progress}٪`}</span>
                    </div>
                    <div className="mt-1 h-1 overflow-hidden rounded bg-black/10 dark:bg-white/10">
                      <div
                        className={`h-full rounded transition-all ${upload.progress === 100 ? 'bg-nx-teal' : 'bg-nx-blue'}`}
                        style={{ width: `${upload.progress}%` }}
                      />
                    </div>
                  </div>
                )}
                <p className="mt-1 text-[10px] text-nx-muted dark:text-nx-mist">
                  حداکثر ۱۰ مگابایت؛ PDF، JPG/PNG، DOCX، XLSX یا ZIP. پیش‌نمایش PDF و تصاویر در همین صفحه انجام می‌شود؛ برای Word/Excel فایل را دانلود کنید.
                </p>
              </div>
            )}
          </div>

          <div className={CARD}>
            <button type="button" onClick={() => setWorkflowOpen((v) => !v)}
              className="mb-3 flex w-full items-center justify-between gap-2 text-sm font-semibold text-nx-navy dark:text-white">
              <span className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-nx-blue" /> گردش نامه
              </span>
              <span className="text-xs text-nx-muted dark:text-nx-mist">{workflowOpen ? 'جمع‌کردن' : 'باز کردن'}</span>
            </button>
            {workflowOpen && (timeline.length === 0 ? (
              <p className="text-xs text-nx-muted dark:text-nx-mist">رویدادی ثبت نشده است.</p>
            ) : (
              <ol className="space-y-3 border-r border-nx-border pr-4 dark:border-nx-navy-border">
                {timeline.map((event, index) => {
                  const isRoute = event.kind === 'route' || event.action?.startsWith('ارجاع');
                  const fromUser = event.from_user || event.actor || (event.metadata?.from as string);
                  const toUser = event.to_user || (event.metadata?.to as string);
                  const operation = event.operation || (event.metadata?.operation as string);

                  return (
                    <li key={`${event.at}-${index}`} className="relative text-xs text-nx-muted dark:text-nx-mist">
                      <span className="absolute -right-[21px] top-1.5 h-2 w-2 rounded-full bg-nx-blue" />
                      {isRoute ? (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-nx-navy dark:text-white">
                              ارجاع نامه
                            </span>
                            {operation && (
                              <span className="rounded bg-nx-blue/10 px-2 py-0.5 text-[11px] font-medium text-nx-blue dark:bg-nx-blue/20 dark:text-nx-teal">
                                عملیات: {operation}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-600 dark:text-nx-mist">
                            <span>
                              <strong className="text-slate-800 dark:text-slate-200">ارجاع‌دهنده:</strong> {fromUser || 'سیستم'}
                            </span>
                            <span>←</span>
                            <span>
                              <strong className="text-slate-800 dark:text-slate-200">به:</strong> {toUser || '—'}
                            </span>
                            <span className="text-slate-400">· {formatJalali(event.at)}</span>
                          </div>
                          {event.note && (
                            <p className="mt-1 rounded-lg bg-slate-50 p-2 text-xs text-slate-700 dark:bg-nx-navy dark:text-slate-200 border border-slate-200/80 dark:border-nx-navy-border">
                              <span className="font-medium text-slate-500 dark:text-nx-mist">دستور: </span>
                              {event.note}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div>
                          <p className="text-sm font-semibold text-nx-navy dark:text-white">
                            {ACTION_LABEL[event.action] || event.action}
                          </p>
                          <p className="mt-0.5 text-slate-500 dark:text-nx-mist">
                            {event.actor} · {event.action === 'viewed' ? formatJalaliDateTime(event.at) : formatJalali(event.at)}{event.note ? ` · ${event.note}` : ''}
                          </p>
                        </div>
                      )}
                    </li>
                  );
                })}
                            </ol>
            ))}
            <div className="mt-4 flex gap-2">
              <input value={comment} onChange={(e) => setComment(e.target.value)}
                placeholder="یادداشت داخلی…"
                className={`min-w-0 flex-1 ${inputClass}`} />
              <Button variant="secondary" disabled={!comment.trim() || busy}
                onClick={() => act(() => officeApi.addComment(letter.id, comment), 'یادداشت ثبت شد').then(() => setComment(''))}>
                ثبت
              </Button>
            </div>
          </div>

          <div className={CARD}>
            <h2 className="mb-2 text-sm font-semibold text-nx-navy dark:text-white">پاسخ</h2>
            <textarea value={replyBody} onChange={(e) => setReplyBody(e.target.value)} rows={3}
              placeholder="متن پاسخ…"
              className={inputClass} />
            <Button className="mt-2" disabled={!replyBody.trim() || busy}
              onClick={() => act(() => officeApi.replyLetter(letter.id, { body: replyBody }), 'پاسخ ثبت شد').then(() => setReplyBody(''))}>
                            ثبت پاسخ
            </Button>
          </div>

          {(letter.replies || []).length > 0 && (
            <div className={CARD}>
              <h2 className="mb-3 text-sm font-semibold text-nx-navy dark:text-white">پاسخ‌ها</h2>
              <ul className="space-y-3">
                {(letter.replies || []).map((reply) => (
                  <li key={reply.id} className="rounded-lg border border-nx-border p-3 dark:border-nx-navy-border">
                    <div className="flex items-center justify-between text-xs text-nx-muted dark:text-nx-mist">
                      <span className="font-medium text-nx-navy dark:text-white">{reply.sender_display || '—'}</span>
                      <span>{formatJalali(reply.created_at)}</span>
                    </div>
                    {reply.subject && <p className="mt-1 text-sm font-medium text-nx-navy dark:text-white">{reply.subject}</p>}
                    <p className="mt-1 whitespace-pre-wrap text-sm text-nx-navy dark:text-white">{reply.body}</p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>


        <aside className="space-y-5">
          <div className={CARD}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
              <Building2 className="h-4 w-4 text-nx-blue" /> مشخصات
            </h2>
            <dl className="space-y-2 text-xs">
              <Row label="دبیرخانه" value={letter.secretariat_name || '—'} />
              <Row label="سازمان / طرف مکاتبه" value={letter.sender_organization || '—'} />
              <Row label="مسئول" value={letter.owner_name || '—'} />
              <Row label="اولویت" value={PRIORITY_LABEL[letter.priority]} />
              <Row label="محرمانگی" value={CONF_LABEL[letter.confidentiality]} />
              <Row label="تاریخ نامه" value={letter.letter_date_jalali || formatJalali(letter.letter_date) || '—'} />
              <Row label="ثبت" value={letter.registered_at ? formatJalali(letter.registered_at) : 'ثبت نشده'} />
              <Row label="مهلت" value={letter.due_at ? formatJalali(letter.due_at) : '—'} />
              {letter.parent_subject && <Row label="پاسخ به" value={letter.parent_subject} />}
            </dl>
          </div>

          <div className={CARD}>
            <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
              <Users className="h-4 w-4 text-nx-blue" /> گیرندگان
            </h2>
            {(letter.recipients || []).length === 0 ? (
              <p className="text-xs text-nx-muted dark:text-nx-mist">گیرنده‌ای ثبت نشده است.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {(letter.recipients || []).map((recipient) => (
                  <li key={recipient.id} className="flex items-center justify-between gap-2">
                    <span className="text-nx-navy dark:text-white">
                      {recipient.user_name || recipient.team_name || recipient.division_name || recipient.external_name}
                    </span>
                    <span className="rounded bg-black/5 px-1.5 py-0.5 text-[10px] text-nx-muted dark:bg-white/10">
                      {recipient.delivery_type === 'action_required' ? 'اقدام' : recipient.delivery_type === 'cc' ? 'رونوشت' : 'اطلاع'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {!meta?.capabilities?.is_board_or_shareholder && (
            <div className={CARD}>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-nx-navy dark:text-white">
                  <Link2 className="h-4 w-4 text-nx-blue" /> رکوردهای مالی مرتبط
                </h2>
              <Button
                size="sm"
                icon={Plus}
                onClick={() => setEntityModalOpen(true)}
                title="انتخاب سند از طریق انتخاب‌گر یکپارچه سیستم"
              >
                انتخاب سند
              </Button>
            </div>

            {links.length === 0 ? (
              <p className="text-xs text-nx-muted dark:text-nx-mist">رکوردی پیوند نشده است.</p>
            ) : (
              <ul className="space-y-3">
                {links.map((link) => (
                  <li key={link.id} className="rounded-lg border border-nx-border p-2.5 text-xs dark:border-nx-navy-border bg-slate-50/50 dark:bg-nx-surface-raised/40">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[10px] text-nx-muted dark:text-nx-mist">
                          {ENTITY_LABEL[link.entity_type] || link.entity_type} · {RELATION_LABEL[link.relationship_type] || link.relationship_type}
                        </p>
                        {link.state === 'ok' && link.record ? (
                          <>
                            <p className="font-semibold text-sm text-nx-navy dark:text-white mt-0.5">
                              {String(link.record.display.invoice_number || link.record.display.payment_number || link.record.display.name || '')}
                            </p>
                            {link.record.display.customer_name && (
                              <p className="text-xs text-slate-600 dark:text-nx-mist">
                                {String(link.record.display.customer_name)}
                              </p>
                            )}
                            <p className="mt-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                              {typeof link.record.display.amount === 'number'
                                ? money(link.record.display.amount)
                                : typeof link.record.display.total_amount === 'number'
                                  ? money(link.record.display.total_amount)
                                  : typeof link.record.display.balance === 'number'
                                    ? `مانده حساب: ${money(link.record.display.balance)}`
                                    : ''}
                            </p>
                            {link.record.display.period_range && (
                              <p className="text-[11px] text-slate-400 dark:text-nx-mist">
                                بازه: {String(link.record.display.period_range)}
                              </p>
                            )}
                            <div className="mt-1.5 flex gap-2 text-[11px] text-nx-blue">
                              {Object.entries(link.record.links).map(([key, href]) => (
                                <Button
                                  key={key}
                                  variant="ghost"
                                  size="sm"
                                  className="!h-6 !px-1 text-[11px]"
                                  onClick={() => navigate(href)}
                                >
                                  {key === 'customer' ? 'مشتری' : key === 'invoice' ? 'صورت‌حساب' : 'پرداخت‌ها'}
                                </Button>
                              ))}
                            </div>
                          </>
                        ) : (
                          <p className="text-nx-danger">{link.error || 'رکورد در دسترس نیست'}</p>
                        )}
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        icon={Trash2}
                        className="text-nx-danger-600 dark:text-nx-danger-300"
                        disabled={busy}
                        onClick={() => act(() => officeApi.deleteBusinessLink(letter.id, link.id), 'پیوند حذف شد')}
                        title="حذف پیوند"
                        aria-label="حذف پیوند"
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-3 space-y-2 border-t border-nx-border pt-3 dark:border-nx-navy-border">
              <Select value={linkForm.entity_type}
                onChange={(e) => { setLinkForm({ ...linkForm, entity_type: e.target.value }); setSearchResults([]); }}
                className="w-full rounded-lg border border-nx-border bg-transparent px-2 py-1.5 text-xs dark:border-nx-navy-border dark:text-white">
                {Object.entries(ENTITY_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </Select>
              <div className="flex items-center gap-2">
                <SearchInput
                  size="sm"
                  className="min-w-0 flex-1"
                  value={linkForm.q}
                  onChange={(value) => setLinkForm({ ...linkForm, q: value })}
                  onKeyDown={(e) => { if (e.key === 'Enter') searchRecord(); }}
                  placeholder="جستجو…"
                />
                <Button variant="secondary" size="sm" onClick={searchRecord}>
                  جستجو
                </Button>
              </div>
              {searchResults.length > 0 && (
                <ul className="space-y-1">
                  {searchResults.map((result) => (
                    <li key={result.id}>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="!h-auto w-full flex-col items-start gap-0 py-1.5 text-right text-xs"
                        onClick={() => act(
                          () => officeApi.addBusinessLink(letter.id, {
                            entity_type: linkForm.entity_type,
                            source_record_id: result.id,
                            relationship_type: linkForm.relationship_type,
                          }),
                          'رکورد پیوند شد',
                        ).then(() => { setSearchResults([]); setLinkForm({ ...linkForm, q: '' }); })}
                      >
                        <span className="text-nx-navy dark:text-white">{result.label}</span>
                        {result.sublabel && <span className="block text-[10px] text-nx-muted dark:text-nx-mist">{result.sublabel}</span>}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          )}
        </aside>
      </div>

      {preview && (
        <DocumentPreviewModal source={preview.source} onClose={closePreview} />
      )}

      {printModalOpen && letter && (
        <OfficialLetterPrintModal
          letterId={letter.id}
          isOpen={printModalOpen}
          onClose={() => setPrintModalOpen(false)}
          onLetterUpdated={load}
        />
      )}

      <EntityAttachmentModal
        isOpen={entityModalOpen}
        onClose={() => setEntityModalOpen(false)}
        onSelect={(entity) => void handleAttachEntity(entity)}
      />
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-nx-muted dark:text-nx-mist">{label}</dt>
      <dd className="text-nx-navy dark:text-white">{value}</dd>
    </div>
  );
}
