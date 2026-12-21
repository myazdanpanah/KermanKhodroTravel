import { Button, Dialog, Field, inputClass } from '../../components/ui'
import React, { useEffect, useState } from 'react';
import {
  FileText, Sparkles, Check, Plus, Trash2, BookOpen,
} from 'lucide-react';
import { officeApi, LetterTemplate, HotelReservationData } from '../../api/office';
import { useToast } from '../../components/Toast';
import HotelReservationView from './HotelReservationView';
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'

const SAMPLE_HOTEL_PREVIEW: HotelReservationData = {
  hotel_name: '<<نام هتل>>',
  check_in_gregorian: 'تاریخ میلادی ورود',
  check_in_jalali: 'تاریخ شمسی ورود',
  check_out_gregorian: 'تاریخ میلادی خروج',
  check_out_jalali: 'تاریخ شمسی خروج',
  nights: 2,
  rooms: { single: 0, double: 0, suite: 0 },
  passengers: [
    { honorific: 'آقای', name: '<<اسم مسافر>>', national_id: '<<کد ملی>>' },
  ],
  services: {
    accommodation: true,
    breakfast: true,
    lunch: false,
    dinner: false,
    vip: false,
  },
  remarks: 'احتراماً خواهشمند است اتاق‌های تمیز و مرتب و با نور کافی در نظر گرفته شود با تشکر',
  contact_phone: '<<شماره تلفن اطلاع رسانی>>',
};

interface Props {
  correspondenceType?: string;
  isSales?: boolean;
  onSelect: (template: LetterTemplate) => void;
  onSaveCurrentAsTemplate?: () => { title: string; subject: string; body: string } | null;
}

export default function LetterTemplateSelector({
  correspondenceType = 'outgoing',
  isSales = true,
  onSelect,
  onSaveCurrentAsTemplate,
}: Props) {
  const { toast } = useToast();
  const [templates, setTemplates] = useState<LetterTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [openModal, setOpenModal] = useState(false);
  const [selectedTemplate, setSelectedTemplate] = useState<LetterTemplate | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [showSaveDialog, setShowSaveDialog] = useState(false);
  const [savingNew, setSavingNew] = useState(false);
  const [templateError, setTemplateError] = useState('');
  const [templateAttempt, setTemplateAttempt] = useState(0);

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const res = await officeApi.getTemplates(correspondenceType);
      const rawList = res.data.data || [];
      setTemplates(
        isSales
          ? rawList
          : rawList.filter(
              (t) =>
                !t.title.includes('معرفی‌نامه مسافر به هتل') &&
                !t.body_template.includes('درخواست  رزرو اتاق') &&
                !t.body_template.includes('درخواست رزرو اتاق'),
            ),
      );
    } catch {
      toast('خطا در دریافت لیست قالب‌های نامه', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (openModal) {
      fetchTemplates();
    }
  }, [openModal, correspondenceType]);

  const handleApply = (tpl: LetterTemplate) => {
    onSelect(tpl);
    toast(`قالب «${tpl.title}» اعمال شد`, 'success');
    setOpenModal(false);
  };

  const handleSaveAsTemplate = async () => {
    if (!onSaveCurrentAsTemplate) return;
    const current = onSaveCurrentAsTemplate();
    if (!current || !current.title.trim()) {
      setTemplateError('عنوان قالب را وارد کنید.');
      setTemplateAttempt((n) => n + 1);
      toast('لطفاً عنوان قالب را وارد کنید', 'error');
      return;
    }
    setTemplateError('');
    setSavingNew(true);
    try {
      const res = await officeApi.createTemplate({
        title: current.title,
        template_type: correspondenceType,
        subject_template: current.subject,
        body_template: current.body,
      });
      toast(`قالب «${res.data.data.title}» با موفقیت ذخیره شد`, 'success');
      setShowSaveDialog(false);
      setNewTitle('');
      await fetchTemplates();
    } catch {
      toast('خطا در ذخیره قالب جدید', 'error');
    } finally {
      setSavingNew(false);
    }
  };

  const { busy, runOnce } = useActionLock()
  const handleDeleteTemplate = (e: React.MouseEvent, id: number) => runOnce(async () => {
    e.stopPropagation();
    if (!(await confirmAction({ message: 'آیا از حذف این قالب اطمینان دارید؟' }))) return;
    try {
      await officeApi.deleteTemplate(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      if (selectedTemplate?.id === id) setSelectedTemplate(null);
      toast('قالب حذف شد', 'success');
    } catch {
      toast('خطا در حذف قالب', 'error');
    }
  });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" icon={Sparkles} onClick={() => setOpenModal(true)}>
          قالب‌های آماده نامه اداری
        </Button>

        {onSaveCurrentAsTemplate && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={Plus}
            onClick={() => setShowSaveDialog(true)}
            title="ذخیره متن فعلی به عنوان یک قالب جدید"
          >
            ذخیره به عنوان قالب جدید
          </Button>
        )}
      </div>

      {/* Template Browser Modal */}
      {openModal && (
        <Dialog
          open
          onOpenChange={(next) => { if (!next) setOpenModal(false) }}
          size="lg"
          className="nx-dialog-wide"
          title={
            <span className="flex items-center gap-2 text-sm font-bold">
              <BookOpen className="h-4 w-4 text-nx-blue" />
              بانک قالب‌های استاندارد نامه‌های اداری و صادره
            </span>
          }
          footer={
            selectedTemplate ? (
              <div className="flex items-center justify-end gap-2">
                <Button variant="secondary" size="sm" onClick={() => setOpenModal(false)}>
                  انصراف
                </Button>
                <Button size="sm" icon={Check} onClick={() => handleApply(selectedTemplate)}>
                  اعمال قالب در نامه
                </Button>
              </div>
            ) : undefined
          }
        >
            <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
              {/* Template List Column */}
              <div className="md:col-span-5 border-b md:border-b-0 md:border-l border-slate-200 dark:border-nx-navy-border overflow-y-auto p-3 space-y-2 max-h-[55vh]">
                {loading ? (
                  <p className="text-xs text-slate-500 dark:text-nx-mist text-center py-8">در حال بارگذاری…</p>
                ) : templates.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-nx-mist text-center py-8">قالبی یافت نشد.</p>
                ) : (
                  templates.map((tpl) => {
                    const isSelected = selectedTemplate?.id === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        onClick={() => setSelectedTemplate(tpl)}
                        className={`group flex items-start justify-between gap-2 p-3 rounded-xl border cursor-pointer transition ${
                          isSelected
                            ? 'border-nx-blue bg-nx-blue/10 dark:bg-nx-blue/20 text-nx-blue'
                            : 'border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy hover:bg-slate-50 dark:hover:bg-white/5 text-slate-800 dark:text-white'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <FileText className={`h-4 w-4 shrink-0 ${isSelected ? 'text-nx-blue' : 'text-slate-400'}`} />
                            <h4 className="font-bold text-xs truncate">{tpl.title}</h4>
                          </div>
                          {tpl.subject_template && (
                            <p className="text-[11px] text-slate-500 dark:text-nx-mist/80 truncate mt-1">
                              موضوع: {tpl.subject_template}
                            </p>
                          )}
                          <span className="inline-block mt-1 text-[10px] px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 text-slate-500 dark:text-nx-mist">
                            {tpl.is_default ? 'پیش‌فرض سیستم' : 'قالب سفارشی'}
                          </span>
                        </div>

                        {!tpl.is_default && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            icon={Trash2}
                            onClick={(e) => handleDeleteTemplate(e, tpl.id)}
                            disabled={busy}
                            className="opacity-0 group-hover:opacity-100"
                            title="حذف قالب"
                            aria-label="حذف قالب"
                          />
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Preview Column */}
              <div className="md:col-span-7 p-4 overflow-y-auto max-h-[55vh] flex flex-col justify-between bg-slate-50/50 dark:bg-nx-navy-elevated/40">
                {selectedTemplate ? (
                  <div className="space-y-3">
                    <div>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-nx-mist">موضوع پیش‌فرض:</span>
                      <p className="text-xs font-bold text-slate-900 dark:text-white mt-0.5">
                        {selectedTemplate.subject_template || '—'}
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-nx-mist">متن / پیش‌نمایش قالب:</span>
                      {selectedTemplate.title.includes('معرفی‌نامه مسافر به هتل') ||
                      selectedTemplate.body_template.includes('درخواست رزرو اتاق') ||
                      selectedTemplate.body_template.includes('درخواست  رزرو اتاق') ? (
                        <div className="mt-1 p-3 rounded-lg border border-slate-200 bg-white max-h-80 overflow-y-auto">
                          <HotelReservationView data={SAMPLE_HOTEL_PREVIEW} compact />
                        </div>
                      ) : (
                        <div className="mt-1 p-3 rounded-lg border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy text-xs leading-relaxed text-slate-800 dark:text-white/90 whitespace-pre-wrap font-sans max-h-72 overflow-y-auto">
                          {selectedTemplate.body_template}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center text-slate-400 dark:text-nx-mist py-12">
                    <FileText className="h-10 w-10 mb-2 stroke-1 opacity-50" />
                    <p className="text-xs">یک قالب را از لیست سمت راست انتخاب کنید تا پیش‌نمایش آن نمایش داده شود.</p>
                  </div>
                )}

              </div>
            </div>
        </Dialog>
      )}

      {/* Save As Template Dialog */}
      <Dialog
        open={showSaveDialog}
        onOpenChange={setShowSaveDialog}
        title="ذخیره نامه جاری به عنوان قالب جدید"
        size="sm"
        footer={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowSaveDialog(false)}>
              انصراف
            </Button>
            <Button
              size="sm"
              disabled={savingNew || !newTitle.trim()}
              loading={savingNew}
              onClick={() => {
                if (onSaveCurrentAsTemplate) {
                  const current = onSaveCurrentAsTemplate()
                  if (current) {
                    current.title = newTitle
                  }
                }
                handleSaveAsTemplate()
              }}
            >
              ذخیره قالب
            </Button>
          </>
        }
      >
            <p className="text-xs text-slate-600 dark:text-nx-mist mb-3">
              با ذخیره این قالب، در آینده می‌توانید هنگام صدور نامه‌های صادره با یک کلیک این متن را بارگذاری کنید.
            </p>
            <Field label="عنوان قالب نامه" required error={templateError} shakeKey={templateAttempt}>
              <input
                type="text"
                placeholder="مثلاً: نامه درخواست ترانسفر فرودگاهی"
                value={newTitle}
                onChange={(e) => { setNewTitle(e.target.value); setTemplateError(''); }}
                className={inputClass}
              />
            </Field>
      </Dialog>
    </div>
  );
}
