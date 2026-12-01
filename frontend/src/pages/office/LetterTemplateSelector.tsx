import React, { useEffect, useState } from 'react';
import {
  FileText, Sparkles, Check, Plus, Trash2, ChevronDown, BookOpen, X,
} from 'lucide-react';
import { officeApi, LetterTemplate } from '../../api/office';
import { useToast } from '../../components/Toast';

interface Props {
  correspondenceType?: string;
  onSelect: (template: LetterTemplate) => void;
  onSaveCurrentAsTemplate?: () => { title: string; subject: string; body: string } | null;
}

export default function LetterTemplateSelector({
  correspondenceType = 'outgoing',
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

  const fetchTemplates = async () => {
    setLoading(true);
    try {
      const res = await officeApi.getTemplates(correspondenceType);
      setTemplates(res.data.data);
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
      toast('لطفاً عنوان قالب را وارد کنید', 'error');
      return;
    }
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

  const handleDeleteTemplate = async (e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    if (!window.confirm('آیا از حذف این قالب اطمینان دارید؟')) return;
    try {
      await officeApi.deleteTemplate(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      if (selectedTemplate?.id === id) setSelectedTemplate(null);
      toast('قالب حذف شد', 'success');
    } catch {
      toast('خطا در حذف قالب', 'error');
    }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setOpenModal(true)}
          className="flex items-center gap-1.5 rounded-lg border border-nx-blue/40 bg-nx-blue/10 px-3 py-1.5 text-xs font-medium text-nx-blue hover:bg-nx-blue/20 transition shadow-xs"
        >
          <Sparkles className="h-3.5 w-3.5 text-nx-blue" />
          <span>قالب‌های آماده نامه اداری</span>
          <ChevronDown className="h-3 w-3 opacity-70" />
        </button>

        {onSaveCurrentAsTemplate && (
          <button
            type="button"
            onClick={() => setShowSaveDialog(true)}
            className="flex items-center gap-1 rounded-lg border border-slate-300 dark:border-nx-navy-border px-2.5 py-1.5 text-xs text-slate-600 dark:text-nx-mist hover:text-slate-900 dark:hover:text-white transition"
            title="ذخیره متن فعلی به عنوان یک قالب جدید"
          >
            <Plus className="h-3 w-3" />
            <span>ذخیره به عنوان قالب جدید</span>
          </button>
        )}
      </div>

      {/* Template Browser Modal */}
      {openModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fadeIn"
          dir="rtl"
        >
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-2xl bg-white shadow-2xl dark:bg-nx-navy border border-slate-200 dark:border-nx-navy-border overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-nx-navy-border bg-slate-50 dark:bg-nx-navy-elevated">
              <div className="flex items-center gap-2 text-slate-800 dark:text-white font-bold text-sm">
                <BookOpen className="h-4 w-4 text-nx-blue" />
                <span>بانک قالب‌های استاندارد نامه‌های اداری و صادره</span>
              </div>
              <button
                type="button"
                onClick={() => setOpenModal(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 dark:hover:bg-nx-navy dark:text-nx-mist transition"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Content: Master-Detail List */}
            <div className="flex-1 overflow-hidden grid grid-cols-1 md:grid-cols-12">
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
                          <button
                            type="button"
                            onClick={(e) => handleDeleteTemplate(e, tpl.id)}
                            className="opacity-0 group-hover:opacity-100 p-1 text-slate-400 hover:text-rose-600 transition"
                            title="حذف قالب"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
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
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-nx-mist">متن قالب:</span>
                      <div className="mt-1 p-3 rounded-lg border border-slate-200 dark:border-nx-navy-border bg-white dark:bg-nx-navy text-xs leading-relaxed text-slate-800 dark:text-white/90 whitespace-pre-wrap font-sans max-h-72 overflow-y-auto">
                        {selectedTemplate.body_template}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center text-slate-400 dark:text-nx-mist py-12">
                    <FileText className="h-10 w-10 mb-2 stroke-1 opacity-50" />
                    <p className="text-xs">یک قالب را از لیست سمت راست انتخاب کنید تا پیش‌نمایش آن نمایش داده شود.</p>
                  </div>
                )}

                {selectedTemplate && (
                  <div className="pt-4 border-t border-slate-200 dark:border-nx-navy-border flex justify-end gap-2 mt-4">
                    <button
                      type="button"
                      onClick={() => setOpenModal(false)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-nx-navy-border text-xs text-slate-600 dark:text-nx-mist"
                    >
                      انصراف
                    </button>
                    <button
                      type="button"
                      onClick={() => handleApply(selectedTemplate)}
                      className="flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-nx-blue text-xs font-bold text-white hover:bg-nx-blue/90 shadow-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>اعمال قالب در نامه</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Save As Template Dialog */}
      {showSaveDialog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm animate-fadeIn"
          dir="rtl"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl dark:bg-nx-navy border border-slate-200 dark:border-nx-navy-border">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2 mb-3">
              <Plus className="h-4 w-4 text-nx-blue" /> ذخیره نامه جاری به عنوان قالب جدید
            </h4>
            <p className="text-xs text-slate-600 dark:text-nx-mist mb-3">
              با ذخیره این قالب، در آینده می‌توانید هنگام صدور نامه‌های صادره با یک کلیک این متن را بارگذاری کنید.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-nx-mist mb-1">
                عنوان قالب نامه:
              </label>
              <input
                type="text"
                placeholder="مثلاً: نامه درخواست ترانسفر فرودگاهی"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-nx-navy-border px-3 py-2 text-xs bg-transparent dark:text-white outline-none focus:ring-2 focus:ring-nx-blue"
              />
            </div>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSaveDialog(false)}
                className="rounded-lg border border-slate-300 dark:border-nx-navy-border px-3 py-1.5 text-xs text-slate-600 dark:text-nx-mist"
              >
                انصراف
              </button>
              <button
                type="button"
                disabled={savingNew || !newTitle.trim()}
                onClick={() => {
                  if (onSaveCurrentAsTemplate) {
                    const current = onSaveCurrentAsTemplate();
                    if (current) {
                      current.title = newTitle;
                    }
                  }
                  handleSaveAsTemplate();
                }}
                className="rounded-lg bg-nx-blue px-4 py-1.5 text-xs font-bold text-white hover:bg-nx-blue/90 disabled:opacity-50"
              >
                {savingNew ? 'در حال ذخیره…' : 'ذخیره قالب'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
