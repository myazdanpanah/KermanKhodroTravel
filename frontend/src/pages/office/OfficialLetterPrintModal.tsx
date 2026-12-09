import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter, AlignJustify, AlignLeft, AlignRight, Download, Eye, EyeOff,
  FileText, Image as ImageIcon, LayoutTemplate, Minus, Pencil, Plus,
  Printer, Redo2, RefreshCw, RotateCcw, Save, Square, Trash2, Type,
  Undo2, Upload, Check, X,
} from 'lucide-react';
import { officeApi, LetterDesignElement, LetterPrintData } from '../../api/office';
import { useToast } from '../../components/Toast';
import { toPersianDigits } from '../../utils/kpiFormat';
import HotelReservationView from './HotelReservationView';
import { confirmAction } from '../../components/ConfirmDialog'
import { useActionLock } from '../../lib/useActionLock'
import { Button, Dialog, Select } from '../../components/ui'

interface Props {
  letterId: number;
  isOpen: boolean;
  onClose: () => void;
  onLetterUpdated?: () => void;
}

interface SignatoryOption {
  key: string;
  title: string;
  name: string;
  position: string;
  signatureUri?: string;
}

const PAGE_W_MM = 210;
const PAGE_H_MM = 297;

const OFFICIAL_FONTS = [
  { id: "'B Nazanin', 'BNazanin', 'Vazirmatn', Tahoma, sans-serif", label: 'بی‌نازنین (رسمی)' },
  { id: "'B Titr', 'BTitr', 'B Nazanin', 'Vazirmatn', Tahoma, sans-serif", label: 'بی‌تیتر (عنوان)' },
  { id: "'Vazirmatn', Tahoma, sans-serif", label: 'وزیرمتن (استاندارد)' },
  { id: "'B Mitra', 'B Nazanin', Tahoma, sans-serif", label: 'بی‌میترا' },
];

/**
 * The PDF endpoints answer a business-rule failure (422) with a JSON body, and
 * axios hands blobs back untouched, so the reason has to be read out of the
 * blob before it can be shown. Without this the screen only ever said “خطا”.
 */
async function pdfErrorMessage(error: unknown, fallback: string): Promise<string> {
  const data = (error as { response?: { data?: unknown } })?.response?.data;
  if (data instanceof Blob) {
    try {
      const parsed = JSON.parse(await data.text()) as {
        message?: string;
        errors?: { message?: string }[];
      };
      return parsed?.message || parsed?.errors?.[0]?.message || fallback;
    } catch {
      return fallback;
    }
  }
  if (data && typeof data === 'object') {
    const parsed = data as { message?: string; errors?: { message?: string }[] };
    return parsed.message || parsed.errors?.[0]?.message || fallback;
  }
  return fallback;
}

function formatLetterBody(bodyText?: string): string {
  if (!bodyText) return 'متن نامه در دسترس نیست.';
  let cleaned = bodyText.trim();
  if (/^به\s*:\s*/.test(cleaned)) {
    cleaned = cleaned.replace(/^به\s*:\s*/, '');
  }
  return cleaned;
}

export default function OfficialLetterPrintModal({
  letterId,
  isOpen,
  onClose,
  onLetterUpdated,
}: Props) {
  const { toast } = useToast();
  const signatureInputRef = useRef<HTMLInputElement>(null);
  const letterheadInputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{
    id: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    x: number;
    y: number;
    w: number;
    h: number;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<LetterPrintData | null>(null);
  const [elements, setElements] = useState<LetterDesignElement[]>([]);
  const [history, setHistory] = useState<LetterDesignElement[][]>([]);
  const [future, setFuture] = useState<LetterDesignElement[][]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [designMode, setDesignMode] = useState<boolean>(true);
  const [zoom, setZoom] = useState<number>(2.5);
  const [dirty, setDirty] = useState<boolean>(false);

  const [showLetterheadGraphic, setShowLetterheadGraphic] = useState(true);
  const [isEditingText, setIsEditingText] = useState(false);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [savingText, setSavingText] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const [exportingPdf, setExportingPdf] = useState<'download' | 'temp_print' | null>(null);

  const [selectedFont, setSelectedFont] = useState(OFFICIAL_FONTS[0].id);
  const [lineHeight, setLineHeight] = useState(2.1);
  const [customLetterheadUri, setCustomLetterheadUri] = useState<string | null>(null);

  const [signatoryKey, setSignatoryKey] = useState<string>('ceo');
  const [customSignerName, setCustomSignerName] = useState('');
  const [customSignerPosition, setCustomSignerPosition] = useState('');
  const [uploadedSignatureUri, setUploadedSignatureUri] = useState<string | null>(null);

  const elementsRef = useRef<LetterDesignElement[]>([]);
  elementsRef.current = elements;

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await officeApi.getPrintData(letterId);
      const printData = res.data.data;
      setData(printData);
      setEditSubject(printData.letter.subject || '');
      setEditBody(printData.letter.body || '');

      const cfg = printData.company?.letterhead_config || {};
      if (Array.isArray(cfg.elements)) {
        setElements(cfg.elements);
      }
      if (typeof cfg.font_family === 'string' && cfg.font_family) {
        setSelectedFont(cfg.font_family);
      }
      if (typeof cfg.line_height === 'number') {
        setLineHeight(cfg.line_height);
      }
      if (printData.letter?.is_debt_letter && Array.isArray(printData.signatories)) {
        const finSig = printData.signatories.find((s) => s.is_finance_manager);
        if (finSig) {
          setSignatoryKey(finSig.key);
        }
      }
      setShowLetterheadGraphic(Boolean(printData.company?.letterhead_data_uri));
      setDirty(false);
      setHistory([]);
      setFuture([]);
    } catch {
      toast('خطا در دریافت اطلاعات نامه رسمی جهت طراحی و چاپ', 'error');
      onClose();
    } finally {
      setLoading(false);
    }
  }, [letterId, onClose, toast]);

  useEffect(() => {
    if (isOpen && letterId) {
      void loadData();
    }
  }, [isOpen, letterId, loadData]);

  const letter = data?.letter;
  const company = data?.company;

  const dynamicSignatories = useMemo<SignatoryOption[]>(() => {
    const list: SignatoryOption[] = [];
    if (data?.signatories && data.signatories.length > 0) {
      for (const s of data.signatories) {
        const savedSig = s.signature_data_uri || (s.key === 'ceo' ? company?.signature_data_uri : '');
        list.push({
          key: s.key,
          title: s.title,
          name: s.name,
          position: s.position,
          signatureUri: (s.key === signatoryKey ? (uploadedSignatureUri || savedSig) : savedSig) || undefined,
        });
      }
    } else {
      list.push(
        {
          key: 'ceo',
          title: 'مدیرعامل',
          name: company?.manager_name || 'مدیرعامل',
          position: company?.manager_position || 'مدیرعامل و عضو هیئت مدیره',
          signatureUri: uploadedSignatureUri || company?.signature_data_uri,
        },
        {
          key: 'chairman',
          title: 'رئیس هیئت مدیره',
          name: 'رئیس هیئت مدیره',
          position: 'رئیس هیئت مدیره',
          signatureUri: uploadedSignatureUri || undefined,
        }
      );
    }
    list.push({
      key: 'custom',
      title: 'صاحب امضای انتخابی (سفارشی)',
      name: customSignerName || 'صاحب امضا',
      position: customSignerPosition || 'مقام مجاز',
      signatureUri: uploadedSignatureUri || undefined,
    });
    return list;
  }, [data?.signatories, company?.manager_name, company?.manager_position, company?.signature_data_uri, uploadedSignatureUri, customSignerName, customSignerPosition]);

  const activeSignatory = dynamicSignatories.find((s) => s.key === signatoryKey) || dynamicSignatories[0];

  const pushHistory = useCallback((snapshot: LetterDesignElement[]) => {
    setHistory((prev) => [...prev.slice(-39), snapshot]);
    setFuture([]);
  }, []);

  const updateElement = useCallback(
    (id: string, patch: Partial<LetterDesignElement>, recordHistory = true) => {
      setElements((prev) => {
        if (recordHistory) pushHistory(prev);
        return prev.map((el) => (el.id === id ? { ...el, ...patch } : el));
      });
      setDirty(true);
    },
    [pushHistory]
  );

  const addCustomElement = (kind: 'text' | 'line' | 'rect') => {
    const id = `custom_${kind}_${Date.now().toString(36)}`;
    const base: LetterDesignElement =
      kind === 'line'
        ? { id, type: 'line', label: 'خط دلخواه', x: 25, y: 120, w: 160, h: 2, show: true, color: '#1e293b', thickness: 1.5 }
        : kind === 'rect'
          ? { id, type: 'rect', label: 'کادر دلخواه', x: 25, y: 110, w: 80, h: 30, show: true, color: '#94a3b8', bg: 'transparent' }
          : { id, type: 'text', label: 'متن دلخواه', x: 40, y: 110, w: 90, h: 12, show: true, fontSize: 11, bold: false, align: 'right', color: '#111827', text: 'متن دلخواه...' };
    pushHistory(elements);
    setElements((prev) => [...prev, base]);
    setSelectedId(id);
    setDirty(true);
  };

  const removeElement = useCallback(
    (id: string) => {
      if (!id.startsWith('custom_')) {
        // Core elements are hidden instead of permanently removed so user can re-enable them
        updateElement(id, { show: false });
        return;
      }
      pushHistory(elementsRef.current);
      setElements((prev) => prev.filter((el) => el.id !== id));
      if (selectedId === id) setSelectedId('');
      setDirty(true);
    },
    [pushHistory, selectedId, updateElement]
  );

  const undo = () => {
    if (!history.length) return;
    const prev = history[history.length - 1];
    setFuture((f) => [elements, ...f]);
    setElements(prev);
    setHistory((h) => h.slice(0, -1));
    setDirty(true);
  };

  const redo = () => {
    if (!future.length) return;
    const next = future[0];
    setHistory((h) => [...h, elements]);
    setElements(next);
    setFuture((f) => f.slice(1));
    setDirty(true);
  };

  // Pointer drag & resize handlers (in mm)
  const startDrag = (event: React.PointerEvent, element: LetterDesignElement, mode: 'move' | 'resize') => {
    if (!designMode || isEditingText) return;
    event.stopPropagation();
    event.preventDefault();
    pushHistory(elements);
    setSelectedId(element.id);
    dragRef.current = {
      id: element.id,
      mode,
      startX: event.clientX,
      startY: event.clientY,
      x: element.x,
      y: element.y,
      w: element.w,
      h: element.h,
    };
  };

  const onPointerMove = (event: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dxMm = Math.round((event.clientX - drag.startX) / zoom);
    const dyMm = Math.round((event.clientY - drag.startY) / zoom);
    if (drag.mode === 'move') {
      const nextX = Math.max(0, Math.min(PAGE_W_MM - drag.w, drag.x + dxMm));
      const nextY = Math.max(0, Math.min(PAGE_H_MM - drag.h, drag.y + dyMm));
      updateElement(drag.id, { x: nextX, y: nextY }, false);
    } else {
      const nextW = Math.max(10, Math.min(PAGE_W_MM - drag.x, drag.w + dxMm));
      const nextH = Math.max(2, Math.min(PAGE_H_MM - drag.y, drag.h + dyMm));
      updateElement(drag.id, { w: nextW, h: nextH }, false);
    }
  };

  const endDrag = () => {
    dragRef.current = null;
  };

  // Keyboard nudging in design mode
  useEffect(() => {
    if (!isOpen || !designMode || isEditingText) return;
    const onKey = (event: KeyboardEvent) => {
      if (!selectedId) return;
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      const current = elementsRef.current.find((el) => el.id === selectedId);
      if (!current) return;
      if (event.key.startsWith('Arrow')) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : 1;
        const patch: Partial<LetterDesignElement> = {};
        if (event.key === 'ArrowLeft') patch.x = Math.max(0, current.x - step);
        if (event.key === 'ArrowRight') patch.x = Math.min(PAGE_W_MM - current.w, current.x + step);
        if (event.key === 'ArrowUp') patch.y = Math.max(0, current.y - step);
        if (event.key === 'ArrowDown') patch.y = Math.min(PAGE_H_MM - current.h, current.y + step);
        updateElement(selectedId, patch, false);
      } else if (event.key === 'Escape') {
        setSelectedId('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, designMode, isEditingText, selectedId, updateElement]);

  const handleSaveTextEdit = async () => {
    if (!letterId) return;
    setSavingText(true);
    try {
      await officeApi.updateLetter(letterId, {
        subject: editSubject,
        body: editBody,
      });
      toast('متن نامه با موفقیت به‌روزرسانی شد', 'success');
      setIsEditingText(false);
      if (data) {
        setData({
          ...data,
          letter: {
            ...data.letter,
            subject: editSubject,
            body: editBody,
          },
        });
      }
      onLetterUpdated?.();
    } catch {
      toast('خطا در ذخیره تغییرات نامه', 'error');
    } finally {
      setSavingText(false);
    }
  };

  const handleSaveLayout = async () => {
    setSavingLayout(true);
    try {
      const res = await officeApi.saveLetterheadDesign({
        elements,
        font_family: selectedFont,
        line_height: lineHeight,
      });
      if (res.data?.data?.elements) {
        setElements(res.data.data.elements);
      }
      setDirty(false);
      toast('چیدمان درگ‌اند‌دراپ سربرگ به عنوان پیش‌فرض ذخیره شد', 'success');
    } catch {
      toast('خطا در ذخیره چیدمان سربرگ', 'error');
    } finally {
      setSavingLayout(false);
    }
  };

  const { runOnce } = useActionLock()
  const handleResetLayout = () => runOnce(async () => {
    const confirmed = await confirmAction({
      title: 'بازنشانی چیدمان سربرگ',
      message: 'چیدمان سربرگ به حالت پیش‌فرض بازگردانده شود؟',
      confirmText: 'بازنشانی',
    });
    if (!confirmed) return;
    setSavingLayout(true);
    try {
      const res = await officeApi.resetLetterheadDesign();
      if (res.data?.data?.elements) {
        pushHistory(elements);
        setElements(res.data.data.elements);
        setSelectedFont(res.data.data.font_family || OFFICIAL_FONTS[0].id);
        setLineHeight(res.data.data.line_height || 2.1);
        setDirty(false);
      }
      toast('چیدمان به حالت پیش‌فرض بازگشت', 'success');
    } catch {
      toast('بازنشانی چیدمان انجام نشد', 'error');
    } finally {
      setSavingLayout(false);
    }
  });

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast('حجم فایل اسکن امضا باید کمتر از ۵ مگابایت باشد', 'error');
      return;
    }
    const matched = data?.signatories?.find((s) => s.key === signatoryKey);
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = reader.result as string;
      setUploadedSignatureUri(dataUrl);
      if (matched?.user_id) {
        try {
          const res = await officeApi.uploadUserSignature(matched.user_id, file);
          const persistedUri = res.data?.data?.signature_data_uri || dataUrl;
          setData((prev) =>
            prev
              ? {
                  ...prev,
                  signatories: prev.signatories?.map((s) =>
                    s.key === signatoryKey ? { ...s, signature_data_uri: persistedUri } : s,
                  ),
                }
              : prev,
          );
          toast(`امضای «${matched.name}» در سامانه ذخیره و اعمال شد`, 'success');
          return;
        } catch {
          // If user cannot persist to someone else's profile, still apply for current print session
        }
      }
      toast('اسکن امضا اعمال شد', 'success');
    };
    reader.readAsDataURL(file);
  };

  const handleLetterheadUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCustomLetterheadUri(reader.result as string);
      setShowLetterheadGraphic(true);
      toast('گرافیک سربرگ بارگذاری شد', 'success');
    };
    reader.readAsDataURL(file);
  };

  const buildPdfPayload = (mode: 'download' | 'temp_print') => ({
    mode,
    signatory_key: activeSignatory.key,
    signatory_name: activeSignatory.name,
    signatory_position: activeSignatory.position,
    signature_data_uri: activeSignatory.signatureUri || '',
    letterhead_data_uri: customLetterheadUri || '',
    use_letterhead_bg: showLetterheadGraphic,
    font_family: selectedFont,
    line_height: lineHeight,
    elements,
  });

  const handleExportPdf = async () => {
    setExportingPdf('download');
    try {
      const res = await officeApi.exportPdf(letterId, buildPdfPayload('download'));
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (letter?.registration_number || `letter_${letterId}`).replace(/\//g, '-');
      a.href = url;
      a.download = `letter_${slug}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      toast('فایل PDF نامه صادر و دانلود شد', 'success');
    } catch (error) {
      toast(await pdfErrorMessage(error, 'خطا در تولید خروجی PDF نامه'), 'error');
    } finally {
      setExportingPdf(null);
    }
  };

  const handleInstantTempPdfPrint = async () => {
    setExportingPdf('temp_print');
    try {
      // Server builds a temporary PDF file, streams it back, then immediately deletes it from server disk
      const res = await officeApi.exportPdf(letterId, buildPdfPayload('temp_print'));
      const blob = new Blob([res.data], { type: 'application/pdf' });
      const blobUrl = URL.createObjectURL(blob);

      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '1px';
      iframe.style.height = '1px';
      iframe.style.border = '0';
      iframe.style.opacity = '0';
      iframe.src = blobUrl;

      const cleanup = () => {
        setTimeout(() => {
          iframe.remove();
          URL.revokeObjectURL(blobUrl);
        }, 60000);
      };

      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
        } catch {
          window.open(blobUrl, '_blank', 'noopener');
        }
        cleanup();
      };

      document.body.appendChild(iframe);
      toast('PDF موقت ساخته شد و پنجره پرینت آماده است', 'success');
    } catch (error) {
      toast(await pdfErrorMessage(error, 'خطا در تولید PDF موقت برای پرینت'), 'error');
    } finally {
      setExportingPdf(null);
    }
  };

  if (!isOpen) return null;

  const effectiveLetterheadUri = customLetterheadUri || company?.letterhead_data_uri;
  const hasLetterheadImage = Boolean(effectiveLetterheadUri);
  const selectedEl = elements.find((el) => el.id === selectedId) || null;
  const canvasW = PAGE_W_MM * zoom;
  const canvasH = PAGE_H_MM * zoom;
  const tickStep = zoom >= 2.6 ? 10 : 20;

  const regNumFa = letter?.registration_number_persian || toPersianDigits(letter?.registration_number || 'پیش‌نویس');
  const dateFa = letter?.letter_date_persian || toPersianDigits(letter?.letter_date_jalali || '—');
  const attText = letter?.attachments_count
    ? `${letter.attachments_count_persian || toPersianDigits(letter.attachments_count)} برگ`
    : 'ندارد';

  const renderCanvasElementContent = (el: LetterDesignElement) => {
    const baseStyle: React.CSSProperties = {
      fontSize: `${(el.fontSize || 12) * 0.3528 * zoom * 1.15}px`,
      fontWeight: el.bold ? 700 : 400,
      textAlign: el.align || 'right',
      color: el.color || '#111827',
      lineHeight: el.lineHeight || lineHeight,
      direction: 'rtl',
    };

    switch (el.type) {
      case 'bismillah':
        if (hasLetterheadImage && showLetterheadGraphic) return null;
        return <div style={baseStyle} className="w-full h-full flex items-center justify-center">« به نام خدا »</div>;

      case 'header_info':
        if (hasLetterheadImage && showLetterheadGraphic) return null;
        return (
          <div style={baseStyle} className="w-full h-full flex items-center gap-2 overflow-hidden">
            {company?.logo_data_uri && (
              <img src={company.logo_data_uri} alt="لوگو" style={{ height: `${14 * zoom}px` }} className="w-auto object-contain shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-black text-slate-900 truncate" style={{ fontSize: `${12 * 0.3528 * zoom * 1.1}px` }}>
                {company?.name}
              </div>
              <div className="text-slate-600 truncate" style={{ fontSize: `${9 * 0.3528 * zoom * 1.1}px` }}>
                سامانه یکپارچه اتوماسیون و مکاتبات اداری
              </div>
            </div>
          </div>
        );

      case 'reg_number':
        return (
          <div style={baseStyle} className="w-full h-full flex items-center justify-between gap-1">
            <span className="font-bold">شماره:</span>
            <span dir="ltr" className="font-bold">{regNumFa}</span>
          </div>
        );

      case 'letter_date':
        return (
          <div style={baseStyle} className="w-full h-full flex items-center justify-between gap-1">
            <span className="font-bold">تاریخ:</span>
            <span className="font-bold">{dateFa}</span>
          </div>
        );

      case 'attachments':
        return (
          <div style={baseStyle} className="w-full h-full flex items-center justify-between gap-1">
            <span className="font-bold">پیوست:</span>
            <span>{attText}</span>
          </div>
        );

      case 'line':
        if (hasLetterheadImage && showLetterheadGraphic && el.id === 'header_line') return null;
        return <div style={{ width: '100%', height: Math.max(1, (el.thickness || 1.5)), backgroundColor: el.color || '#1e293b' }} />;

      case 'rect':
        return <div style={{ width: '100%', height: '100%', border: `1px solid ${el.color || '#94a3b8'}`, background: el.bg || 'transparent' }} />;

      case 'subject':
        return (
          <div style={baseStyle} className="w-full h-full border-b border-slate-300 pb-1 truncate">
            {letter?.subject}
          </div>
        );

      case 'body': {
        const hotelRes = letter?.extra_data?.hotel_reservation;
        if (hotelRes) {
          return (
            <div
              style={{ ...baseStyle, textIndent: 0 }}
              className="w-full h-full overflow-visible"
            >
              <HotelReservationView
                data={hotelRes}
                stampUri={company?.reservation_stamp_data_uri}
                compact
              />
            </div>
          );
        }
        return (
          <div
            style={{ ...baseStyle, textIndent: `${10 * zoom}px` }}
            className="w-full h-full overflow-hidden whitespace-pre-wrap"
          >
            {formatLetterBody(letter?.body)}
          </div>
        );
      }

      case 'signatory': {
        if (letter?.extra_data?.hotel_reservation) {
          return null;
        }
        const rawSigTxt =
          el.text && el.text.trim()
            ? el.text
            : 'با احترام و آرزوی توفیق\n{company_name}\n{signatory_name}\n{signatory_position}';
        const resolvedSigLines = rawSigTxt
          .replace(/\{company_name\}/g, company?.name || '')
          .replace(/\{signatory_name\}/g, activeSignatory.name || '')
          .replace(/\{signatory_position\}/g, activeSignatory.position || '')
          .replace(/\{number\}/g, regNumFa)
          .replace(/\{date\}/g, dateFa)
          .replace(/\{subject\}/g, letter?.subject || '')
          .split('\n')
          .map((line) => line.trim())
          .filter(Boolean);
        return (
          <div style={baseStyle} className="w-full h-full flex flex-col justify-start overflow-hidden">
            {resolvedSigLines.map((line, idx) => (
              <div key={idx} className={idx === 0 ? 'font-bold' : 'font-semibold mt-0.5'}>
                {line}
              </div>
            ))}
          </div>
        );
      }

      case 'stamp_signature': {
        if (letter?.extra_data?.hotel_reservation) {
          return null;
        }
        const mode = (el.text || 'both').trim().toLowerCase();
        const showSig = mode === 'both' || mode === 'signature';
        const showStamp = mode === 'both' || mode === 'stamp';
        return (
          <div className="w-full h-full flex items-center justify-center gap-2 border border-dashed border-slate-300/80 rounded px-1">
            {showSig && activeSignatory.signatureUri ? (
              <img src={activeSignatory.signatureUri} alt="امضا" className="max-h-full max-w-[48%] object-contain" />
            ) : null}
            {showStamp && company?.stamp_data_uri ? (
              <img src={company.stamp_data_uri} alt="مهر" className="max-h-full max-w-[48%] object-contain opacity-85 mix-blend-multiply pointer-events-none" />
            ) : null}
            {!(showSig && activeSignatory.signatureUri) && !(showStamp && company?.stamp_data_uri) && (
              <span style={{ fontSize: `${9 * 0.3528 * zoom * 1.1}px` }} className="text-slate-400">
                باکس مهر و امضا
              </span>
            )}
          </div>
        );
      }

      case 'footer_info':
        if (hasLetterheadImage && showLetterheadGraphic) return null;
        return (
          <div style={baseStyle} className="w-full h-full border-t border-slate-300 pt-1 truncate text-slate-500">
            {[company?.address, company?.postal_code ? `کد پستی: ${company.postal_code}` : '', company?.phone ? `تلفن: ${company.phone}` : ''].filter(Boolean).join(' · ')}
          </div>
        );

      case 'text':
      default: {
        let txt = el.text || '';
        txt = txt
          .replace(/\{number\}/g, regNumFa)
          .replace(/\{date\}/g, dateFa)
          .replace(/\{attachments\}/g, attText)
          .replace(/\{subject\}/g, letter?.subject || '')
          .replace(/\{company_name\}/g, company?.name || '')
          .replace(/\{signatory_name\}/g, activeSignatory.name)
          .replace(/\{signatory_position\}/g, activeSignatory.position);
        return (
          <div style={baseStyle} className="w-full h-full overflow-hidden whitespace-pre-wrap">
            {txt}
          </div>
        );
      }
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(next) => { if (!next) onClose() }}
      size="lg"
      className="nx-dialog-studio"
      title={
        <span className="flex flex-col gap-0.5">
          <span className="text-sm font-bold">
            طراح درگ‌اند‌دراپ و چاپ PDF نامه سربرگ‌دار{' '}
            <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full ${dirty ? 'bg-amber-100 text-amber-700' : 'bg-emerald-100 text-emerald-700'}`}>
              {dirty ? 'تغییرات ذخیره نشده' : 'همگام'}
            </span>
          </span>
          <span className="text-[11px] font-normal text-nx-mist">
            شماره ثبت: <span dir="ltr" className="font-mono font-bold">{regNumFa}</span>
          </span>
        </span>
      }
    >
      <div className="flex h-[calc(100vh-14rem)] min-h-0 flex-col overflow-hidden rounded-xl bg-slate-100 dark:bg-nx-navy">
        {/* Top Studio Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-nx-navy-border bg-white dark:bg-nx-navy-elevated">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-nx-mist">
            <LayoutTemplate className="h-3.5 w-3.5 text-nx-blue" />
            <span>چیدمان سربرگ، متن نامه و مهر و امضا</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {/* Signatory Selector */}
            <div className="flex items-center gap-1 bg-slate-50 dark:bg-nx-navy rounded-lg border border-slate-200 dark:border-nx-navy-border px-2 py-1">
              <span className="text-[11px] text-slate-500 dark:text-nx-mist">صاحب امضا:</span>
              <Select
                value={signatoryKey}
                onChange={(e) => {
                  setSignatoryKey(e.target.value);
                  setUploadedSignatureUri(null);
                }}
                className="bg-transparent text-xs font-bold text-slate-800 dark:text-white outline-none cursor-pointer max-w-[180px]"
              >
                {dynamicSignatories.map((s) => (
                  <option key={s.key} value={s.key} className="text-slate-900">
                    {s.name && s.name !== s.title ? `${s.title} — ${s.name}` : s.title}
                  </option>
                ))}
              </Select>
            </div>

            <label className="flex items-center gap-1 rounded-lg border border-slate-300 dark:border-nx-navy-border bg-white dark:bg-nx-navy px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-nx-mist hover:text-nx-blue cursor-pointer">
              <Upload className="h-3.5 w-3.5" />
              <span>اسکن امضا</span>
              <input ref={signatureInputRef} type="file" accept="image/*" onChange={handleSignatureUpload} className="hidden" />
            </label>

            {hasLetterheadImage && (
              <Button
                type="button"
                size="sm"
                variant={showLetterheadGraphic ? 'primary' : 'secondary'}
                icon={showLetterheadGraphic ? Eye : EyeOff}
                onClick={() => setShowLetterheadGraphic((p) => !p)}
              >
                {showLetterheadGraphic ? 'با گرافیک سربرگ' : 'کاغذ آماده'}
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant={designMode ? 'primary' : 'secondary'}
              icon={LayoutTemplate}
              onClick={() => setDesignMode((p) => !p)}
            >
              {designMode ? 'حالت درگ‌اند‌دراپ' : 'حالت پیش‌نمایش'}
            </Button>

            <Button
              type="button"
              size="sm"
              variant={isEditingText ? 'primary' : 'secondary'}
              icon={Pencil}
              onClick={() => setIsEditingText((p) => !p)}
            >
              {isEditingText ? 'بازگشت به بوم' : 'ویرایش متن'}
            </Button>

            <Button type="button" size="sm" variant="ghost" icon={Undo2} onClick={undo} disabled={!history.length} title="واگرد" aria-label="واگرد" />
            <Button type="button" size="sm" variant="ghost" icon={Redo2} onClick={redo} disabled={!future.length} title="ازنو" aria-label="ازنو" />

            <Button
              type="button"
              size="sm"
              icon={Save}
              loading={savingLayout}
              onClick={handleSaveLayout}
            >
              ذخیره قالب
            </Button>

            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={Download}
              loading={exportingPdf === 'download'}
              disabled={exportingPdf !== null || loading}
              onClick={handleExportPdf}
            >
              خروجی PDF
            </Button>

            <Button
              type="button"
              size="sm"
              icon={Printer}
              loading={exportingPdf === 'temp_print'}
              disabled={exportingPdf !== null || loading}
              onClick={handleInstantTempPdfPrint}
            >
              پرینت در لحظه (PDF)
            </Button>

            <Button type="button" size="sm" variant="ghost" icon={X} onClick={onClose} title="بستن" aria-label="بستن" />
          </div>
        </div>

        {/* Studio Workspace */}
        {loading ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-slate-500">
            <RefreshCw className="h-8 w-8 animate-spin text-nx-blue" />
            <p className="text-sm">در حال بارگذاری بوم طراحی سربرگ…</p>
          </div>
        ) : isEditingText ? (
          <div className="flex-1 overflow-y-auto p-6 flex justify-center">
            <div className="w-full max-w-3xl rounded-2xl bg-white dark:bg-nx-navy-elevated p-6 shadow-lg border border-slate-200 dark:border-nx-navy-border space-y-4">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <FileText className="h-4 w-4 text-nx-blue" />
                ویرایش موضوع و متن نامه قبل از صدور PDF / چاپ
              </h4>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-nx-mist mb-1">موضوع نامه:</label>
                <input
                  type="text"
                  value={editSubject}
                  onChange={(e) => setEditSubject(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-nx-navy-border px-3 py-2 text-sm bg-transparent dark:text-white"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-nx-mist mb-1">متن نامه:</label>
                <textarea
                  rows={14}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-nx-navy-border p-3 text-sm leading-relaxed bg-transparent dark:text-white"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={() => setIsEditingText(false)}>
                  بازگشت
                </Button>
                <Button type="button" size="sm" icon={Check} loading={savingText} onClick={handleSaveTextEdit}>
                  اعمال تغییرات متن
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[230px_minmax(0,1fr)_270px]">
            {/* Right Sidebar: Palette & Structure */}
            <aside className="overflow-y-auto border-l border-slate-200 dark:border-nx-navy-border bg-white/80 dark:bg-nx-navy-elevated/60 p-3 space-y-4">
              <div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-nx-mist mb-2">افزودن جزء به بوم</p>
                <div className="grid grid-cols-3 gap-1.5">
                  <Button type="button" size="sm" variant="secondary" icon={Type} className="!h-auto !flex-col !gap-1 !p-2 text-[10px]" onClick={() => addCustomElement('text')}>
                    متن
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={Minus} className="!h-auto !flex-col !gap-1 !p-2 text-[10px]" onClick={() => addCustomElement('line')}>
                    خط
                  </Button>
                  <Button type="button" size="sm" variant="secondary" icon={Square} className="!h-auto !flex-col !gap-1 !p-2 text-[10px]" onClick={() => addCustomElement('rect')}>
                    کادر
                  </Button>
                </div>
              </div>

              <div>
                <p className="text-[11px] font-bold text-slate-500 dark:text-nx-mist mb-2">اجزای روی سربرگ (کلیک برای انتخاب)</p>
                <div className="space-y-1">
                  {elements.map((el) => (
                    <div
                      key={el.id}
                      onClick={() => setSelectedId(el.id)}
                      className={`flex items-center justify-between gap-1.5 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer transition ${
                        selectedId === el.id
                          ? 'bg-nx-blue/15 text-nx-blue font-bold dark:text-white'
                          : 'text-slate-700 dark:text-nx-mist hover:bg-slate-100 dark:hover:bg-nx-navy'
                      }`}
                    >
                      <span className="truncate">{el.label}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          icon={el.show ? Eye : EyeOff}
                          onClick={(e) => {
                            e.stopPropagation();
                            updateElement(el.id, { show: !el.show });
                          }}
                          title={el.show ? 'مخفی‌کردن' : 'نمایش'}
                          aria-label={el.show ? 'مخفی‌کردن' : 'نمایش'}
                        />
                        {el.id.startsWith('custom_') && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            icon={Trash2}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeElement(el.id);
                            }}
                            title="حذف"
                            aria-label="حذف"
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </aside>

            {/* Center: Interactive Drag & Drop A4 Canvas */}
            <section className="flex min-w-0 flex-col bg-slate-200/80 dark:bg-slate-950/60 overflow-hidden">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-nx-navy-border bg-white/90 dark:bg-nx-navy-elevated px-3 py-1.5 text-[11px] text-slate-600 dark:text-nx-mist">
                <span>بوم استاندارد A4 عمودی ({PAGE_W_MM}×{PAGE_H_MM} میلی‌متر) · المان‌ها را بکشید و رها کنید</span>
                <div className="flex items-center gap-1.5">
                  <Button type="button" size="sm" variant="ghost" icon={Minus} onClick={() => setZoom((z) => Math.max(1.5, Math.round((z - 0.2) * 10) / 10))} title="کوچک‌نمایی" aria-label="کوچک‌نمایی" />
                  <span className="w-10 text-center font-mono">{Math.round((zoom / 2.5) * 100)}٪</span>
                  <Button type="button" size="sm" variant="ghost" icon={Plus} onClick={() => setZoom((z) => Math.min(3.5, Math.round((z + 0.2) * 10) / 10))} title="بزرگ‌نمایی" aria-label="بزرگ‌نمایی" />
                </div>
              </div>

              <div className="flex-1 overflow-auto p-6" onClick={() => setSelectedId('')}>
                <div className="mx-auto" style={{ width: canvasW + 24 }}>
                  {/* Top Ruler (ltr mm from left) */}
                  <div className="mb-1 flex" style={{ paddingLeft: 24 }}>
                    <div dir="ltr" className="relative h-4 border-b border-slate-400 text-[8px] text-slate-500" style={{ width: canvasW }}>
                      {Array.from({ length: Math.floor(PAGE_W_MM / tickStep) + 1 }).map((_, idx) => (
                        <span key={idx} className="absolute -translate-x-1/2" style={{ left: idx * tickStep * zoom }}>
                          {idx * tickStep}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex" dir="ltr">
                    {/* Left Ruler */}
                    <div className="relative mr-1 w-5 text-[8px] text-slate-500" style={{ height: canvasH }}>
                      {Array.from({ length: Math.floor(PAGE_H_MM / tickStep) + 1 }).map((_, idx) => (
                        <span key={idx} className="absolute" style={{ top: idx * tickStep * zoom }}>
                          {idx * tickStep}
                        </span>
                      ))}
                    </div>

                    {/* A4 Paper Canvas */}
                    <div
                      dir="ltr"
                      className="relative bg-white shadow-2xl select-none"
                      style={{
                        width: canvasW,
                        height: canvasH,
                        fontFamily: selectedFont,
                      }}
                      onPointerMove={onPointerMove}
                      onPointerUp={endDrag}
                      onPointerLeave={endDrag}
                    >
                      {hasLetterheadImage && showLetterheadGraphic && (
                        <div
                          className="absolute inset-0 pointer-events-none"
                          style={{
                            backgroundImage: `url(${effectiveLetterheadUri})`,
                            backgroundSize: '100% 100%',
                            backgroundPosition: 'center',
                          }}
                        />
                      )}

                      {elements.filter((el) => el.show).map((el) => {
                        const isSelected = selectedId === el.id && designMode;
                        const content = renderCanvasElementContent(el);
                        if (!content && !designMode) return null;
                        return (
                          <div
                            key={el.id}
                            onPointerDown={(e) => startDrag(e, el, 'move')}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (designMode) setSelectedId(el.id);
                            }}
                            style={{
                              position: 'absolute',
                              left: el.x * zoom,
                              top: el.y * zoom,
                              width: el.w * zoom,
                              height: el.type === 'body' && letter?.extra_data?.hotel_reservation ? undefined : el.h * zoom,
                              minHeight: el.h * zoom,
                              cursor: designMode ? 'move' : 'default',
                            }}
                            className={`transition-shadow ${
                              isSelected
                                ? 'ring-2 ring-nx-blue bg-blue-50/15 z-20'
                                : designMode
                                  ? 'hover:ring-1 hover:ring-nx-blue/50 z-10'
                                  : 'z-10'
                            }`}
                          >
                            {content || (
                              designMode && (
                                <div className="w-full h-full border border-dashed border-slate-300 flex items-center justify-center text-[9px] text-slate-400">
                                  {el.label} (غیرفعال روی سربرگ تصویری)
                                </div>
                              )
                            )}
                            {isSelected && (
                              <>
                                <span className="absolute -top-4 right-0 rounded bg-nx-blue px-1.5 py-0.5 text-[9px] font-bold text-white whitespace-nowrap pointer-events-none">
                                  {el.label} ({Math.round(el.x)}, {Math.round(el.y)})
                                </span>
                                <div
                                  onPointerDown={(e) => startDrag(e, el, 'resize')}
                                  className="absolute bottom-0 right-0 h-3 w-3 translate-x-1/2 translate-y-1/2 cursor-nwse-resize rounded-full bg-nx-blue border-2 border-white shadow"
                                  title="تغییر اندازه"
                                />
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Left Sidebar: Properties Inspector */}
            <aside className="overflow-y-auto border-r border-slate-200 dark:border-nx-navy-border bg-white/90 dark:bg-nx-navy-elevated/60 p-3.5 space-y-4">
              {/* Global Letter Settings */}
              <div className="space-y-2.5 pb-3 border-b border-slate-200 dark:border-nx-navy-border">
                <p className="text-xs font-bold text-slate-800 dark:text-white">تنظیمات کلی سربرگ</p>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-nx-mist mb-1">فونت پیش‌فرض:</label>
                  <Select
                    value={selectedFont}
                    onChange={(e) => { setSelectedFont(e.target.value); setDirty(true); }}
                    className="w-full rounded-lg border border-slate-300 dark:border-nx-navy-border px-2 py-1.5 text-xs bg-white dark:bg-nx-navy dark:text-white"
                  >
                    {OFFICIAL_FONTS.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-nx-mist mb-1">فاصله خطوط متن:</label>
                  <Select
                    value={lineHeight}
                    onChange={(e) => { setLineHeight(Number(e.target.value)); setDirty(true); }}
                    className="w-full rounded-lg border border-slate-300 dark:border-nx-navy-border px-2 py-1.5 text-xs bg-white dark:bg-nx-navy dark:text-white"
                  >
                    <option value={1.8}>۱.۸x</option>
                    <option value={2.0}>۲.۰x</option>
                    <option value={2.1}>۲.۱x (استاندارد)</option>
                    <option value={2.3}>۲.۳x</option>
                  </Select>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <label className="flex-1 flex items-center justify-center gap-1 rounded-lg border border-slate-300 dark:border-nx-navy-border px-2 py-1.5 text-[11px] text-nx-blue cursor-pointer hover:bg-nx-blue/5">
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>آپلود سربرگ</span>
                    <input ref={letterheadInputRef} type="file" accept="image/*" onChange={handleLetterheadUpload} className="hidden" />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={RotateCcw}
                    onClick={handleResetLayout}
                  >
                    پیش‌فرض
                  </Button>
                </div>
              </div>

              {signatoryKey === 'custom' && (
                <div className="space-y-2 pb-3 border-b border-slate-200 dark:border-nx-navy-border">
                  <p className="text-xs font-bold text-slate-800 dark:text-white">مشخصات امضاکننده سفارشی</p>
                  <input
                    type="text"
                    placeholder="نام و نام خانوادگی"
                    value={customSignerName}
                    onChange={(e) => setCustomSignerName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-nx-navy-border px-2.5 py-1.5 text-xs bg-white dark:bg-nx-navy dark:text-white"
                  />
                  <input
                    type="text"
                    placeholder="سمت سازمانی"
                    value={customSignerPosition}
                    onChange={(e) => setCustomSignerPosition(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-nx-navy-border px-2.5 py-1.5 text-xs bg-white dark:bg-nx-navy dark:text-white"
                  />
                </div>
              )}

              {/* Selected Element Inspector */}
              {selectedEl ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-nx-blue">{selectedEl.label}</p>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => updateElement(selectedEl.id, { show: !selectedEl.show })}
                    >
                      {selectedEl.show ? 'مخفی شود' : 'نمایش داده شود'}
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">موقعیت X (mm)</label>
                      <input type="number" value={Math.round(selectedEl.x)} onChange={(e) => updateElement(selectedEl.id, { x: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-nx-navy-border px-2 py-1 text-center font-mono bg-white dark:bg-nx-navy dark:text-white" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">موقعیت Y (mm)</label>
                      <input type="number" value={Math.round(selectedEl.y)} onChange={(e) => updateElement(selectedEl.id, { y: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-nx-navy-border px-2 py-1 text-center font-mono bg-white dark:bg-nx-navy dark:text-white" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">عرض W (mm)</label>
                      <input type="number" value={Math.round(selectedEl.w)} onChange={(e) => updateElement(selectedEl.id, { w: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-nx-navy-border px-2 py-1 text-center font-mono bg-white dark:bg-nx-navy dark:text-white" />
                    </div>
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">ارتفاع H (mm)</label>
                      <input type="number" value={Math.round(selectedEl.h)} onChange={(e) => updateElement(selectedEl.id, { h: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-nx-navy-border px-2 py-1 text-center font-mono bg-white dark:bg-nx-navy dark:text-white" />
                    </div>
                  </div>

                  {selectedEl.type !== 'line' && selectedEl.type !== 'rect' && selectedEl.type !== 'stamp_signature' && (
                    <>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">اندازه قلم (pt)</label>
                          <input type="number" min={7} max={36} value={selectedEl.fontSize || 12} onChange={(e) => updateElement(selectedEl.id, { fontSize: Number(e.target.value) })} className="w-full rounded border border-slate-300 dark:border-nx-navy-border px-2 py-1 text-center font-mono bg-white dark:bg-nx-navy dark:text-white" />
                        </div>
                        <div className="flex items-end">
                          <Button
                            type="button"
                            size="sm"
                            variant={selectedEl.bold ? 'primary' : 'secondary'}
                            className="!w-full"
                            onClick={() => updateElement(selectedEl.id, { bold: !selectedEl.bold })}
                          >
                            ضخیم (Bold)
                          </Button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] text-slate-500 mb-1">چینش متن</label>
                        <div className="grid grid-cols-4 gap-1">
                          {([
                            { k: 'right', Icon: AlignRight },
                            { k: 'center', Icon: AlignCenter },
                            { k: 'left', Icon: AlignLeft },
                            { k: 'justify', Icon: AlignJustify },
                          ] as const).map(({ k, Icon }) => (
                            <Button
                              key={k}
                              type="button"
                              size="sm"
                              variant={selectedEl.align === k ? 'primary' : 'secondary'}
                              icon={Icon}
                              onClick={() => updateElement(selectedEl.id, { align: k })}
                              aria-label={`چینش ${k}`}
                            />
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block text-[10px] text-slate-500 mb-0.5">رنگ</label>
                    <input type="color" value={selectedEl.color || '#111827'} onChange={(e) => updateElement(selectedEl.id, { color: e.target.value })} className="h-7 w-full rounded border border-slate-300 dark:border-nx-navy-border bg-white p-0.5 cursor-pointer" />
                  </div>

                  {selectedEl.type === 'signatory' && (
                    <div className="space-y-2 border-t border-slate-200 dark:border-nx-navy-border pt-2">
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-nx-mist">
                        متن قسمت امضا (قابل کم و زیاد شدن)
                      </label>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="text-[10px]"
                          onClick={() =>
                            updateElement(selectedEl.id, {
                              text: 'با احترام و آرزوی توفیق\n{company_name}\n{signatory_name}\n{signatory_position}',
                            })
                          }
                        >
                          متن کامل
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="text-[10px]"
                          onClick={() =>
                            updateElement(selectedEl.id, {
                              text: 'با احترام\n{signatory_name}\n{signatory_position}',
                            })
                          }
                        >
                          متوسط
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          className="text-[10px]"
                          onClick={() =>
                            updateElement(selectedEl.id, {
                              text: '{signatory_name}\n{signatory_position}',
                            })
                          }
                        >
                          کوتاه (نام و سمت)
                        </Button>
                      </div>
                      <textarea
                        rows={4}
                        value={
                          selectedEl.text ??
                          'با احترام و آرزوی توفیق\n{company_name}\n{signatory_name}\n{signatory_position}'
                        }
                        onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })}
                        className="w-full rounded border border-slate-300 dark:border-nx-navy-border p-1.5 text-xs bg-white dark:bg-nx-navy dark:text-white leading-relaxed"
                      />
                      <p className="text-[10px] text-slate-400">
                        متغیرها: {'{company_name}'}, {'{signatory_name}'}, {'{signatory_position}'}
                      </p>
                    </div>
                  )}

                  {selectedEl.type === 'stamp_signature' && (
                    <div className="space-y-1.5 border-t border-slate-200 dark:border-nx-navy-border pt-2">
                      <label className="block text-[10px] font-bold text-slate-600 dark:text-nx-mist">
                        محتوای باکس مهر و امضا
                      </label>
                      <Select
                        value={(selectedEl.text || 'both').trim()}
                        onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })}
                        className="w-full rounded border border-slate-300 dark:border-nx-navy-border px-2 py-1.5 text-xs bg-white dark:bg-nx-navy dark:text-white"
                      >
                        <option value="both">هم امضا و هم مهر شرکت</option>
                        <option value="signature">فقط اسکن امضا</option>
                        <option value="stamp">فقط مهر شرکت</option>
                      </Select>
                    </div>
                  )}

                  {selectedEl.type === 'text' && (
                    <div>
                      <label className="block text-[10px] text-slate-500 mb-0.5">متن باکس (پشتیبانی از {'{number}'}, {'{date}'}, {'{subject}'})</label>
                      <textarea rows={3} value={selectedEl.text || ''} onChange={(e) => updateElement(selectedEl.id, { text: e.target.value })} className="w-full rounded border border-slate-300 dark:border-nx-navy-border p-1.5 text-xs bg-white dark:bg-nx-navy dark:text-white" />
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-nx-mist leading-relaxed">
                  روی هر بخش از سربرگ کلیک کنید و آن را بکشید تا مکان یا اندازه آن تغییر کند. سپس با «ذخیره قالب» چیدمان را ثبت کنید.
                </p>
              )}
            </aside>
          </div>
        )}
      </div>
    </Dialog>
  );
}
