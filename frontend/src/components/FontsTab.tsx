/**
 * Settings tab: upload the organization's B-series fonts (B Nazanin, B Titr…)
 * used by DOCX/XLSX previews. The family name must match the name inside the
 * document; the file name is used when no name is typed.
 */
import { useEffect, useRef, useState } from 'react';
import { FileUp, Trash2, Type } from 'lucide-react';
import api from '../api/client';
import { useToast } from './Toast';
import { apiErrorMessage } from '../lib/apiError';
import { CompanyFont, applyCompanyFonts, loadCompanyFonts } from '../lib/companyFonts';
import { confirmAction } from './ConfirmDialog'
import { useActionLock } from '../lib/useActionLock'
import { Button, EmptyState, Field, Skeleton, Surface, inputClass } from './ui'

const SAMPLE = 'بسم الله الرحمن الرحیم — نمونهٔ نمایش فونت فارسی ۱۲۳۴۵۶۷۸۹';

export default function FontsTab() {
  const { toast } = useToast();
  const [fonts, setFonts] = useState<CompanyFont[]>([]);
  const [name, setName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState('');
  const [fileAttempt, setFileAttempt] = useState(0);

  const refresh = async (force = false) => {
    const rows = await loadCompanyFonts(force);
    setFonts(rows);
    setLoading(false);
  };

  useEffect(() => { void refresh(); }, []);

  const upload = async () => {
    if (!file) {
      setFileError('ابتدا فایل فونت را انتخاب کنید.');
      setFileAttempt((n) => n + 1);
      toast('ابتدا فایل فونت را انتخاب کنید', 'error');
      return;
    }
    setFileError('');
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      if (name.trim()) form.append('name', name.trim());
      await api.post('/auth/fonts/', form);
      toast('فونت آپلود و فعال شد', 'success');
      setFile(null);
      setName('');
      if (inputRef.current) inputRef.current.value = '';
      await refresh(true);
    } catch (error) {
      toast(apiErrorMessage(error, 'آپلود فونت انجام نشد'), 'error');
    } finally {
      setUploading(false);
    }
  };

  const { busy, runOnce } = useActionLock()
  const remove = (font: CompanyFont) => runOnce(async () => {
    if (!(await confirmAction({ message: `فونت «${font.name}» حذف شود؟` }))) return;
    try {
      await api.delete(`/auth/fonts/${font.id}/`);
      const rows = fonts.filter((row) => row.id !== font.id);
      setFonts(rows);
      applyCompanyFonts(rows);
      toast('فونت حذف شد', 'success');
    } catch (error) {
      toast(apiErrorMessage(error, 'حذف فونت انجام نشد'), 'error');
    }
  });

  return (
    <div className="space-y-6">
      <Surface padding="lg">
        <h3 className="flex items-center gap-2 text-sm font-bold text-nx-navy dark:text-white">
          <Type className="h-4 w-4 text-nx-blue" aria-hidden="true" /> فونت‌های پیش‌نمایش اسناد
        </h3>
        <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">
          فونت‌های سری B (مثل B Nazanin و B Titr) را این‌جا آپلود کنید تا پیش‌نمایش Word و Excel دقیقاً با همان فونت رندر شود.
          «نام فونت» باید همان نامی باشد که داخل فایل Word استفاده شده است.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field label="نام فونت (مثلاً B Nazanin)">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="B Nazanin"
              className={inputClass}
            />
          </Field>
          <Field label="فایل فونت (ttf / otf / woff / woff2)" required error={fileError} shakeKey={fileAttempt}>
            <input
              ref={inputRef}
              type="file"
              accept=".ttf,.otf,.woff,.woff2"
              onChange={(event) => { setFile(event.target.files?.[0] || null); setFileError('') }}
              className={`${inputClass} file:me-2 file:rounded file:border-0 file:bg-nx-blue/10 file:px-2 file:py-1 file:text-nx-blue`}
            />
          </Field>
        </div>
        <Button icon={FileUp} className="mt-3" loading={uploading} onClick={upload}>
          آپلود فونت
        </Button>
      </Surface>

      <Surface padding="lg">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-nx-navy dark:text-white">
          فونت‌های فعال
          <span className="text-xs font-normal text-nx-muted dark:text-nx-mist">
            ({fonts.length.toLocaleString('fa-IR')})
          </span>
        </h3>
        {loading ? (
          <div className="space-y-2" aria-busy="true">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : fonts.length === 0 ? (
          <EmptyState
            icon={Type}
            title="هنوز فونتی آپلود نشده"
            description="پیش‌نمایش‌ها تا آپلود فونت با فونت پیش‌فرض نمایش داده می‌شوند."
          />
        ) : (
          <ul className="space-y-2">
            {fonts.map((font) => (
              <li
                key={font.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-nx-border px-3 py-2 dark:border-nx-navy-border"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-nx-navy dark:text-white" dir="ltr">{font.name}</p>
                  <p
                    className="mt-1 truncate text-sm text-nx-navy dark:text-nx-mist"
                    style={{ fontFamily: `'${font.name}', Vazirmatn, sans-serif` }}
                    dir="rtl"
                  >
                    {SAMPLE}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  icon={Trash2}
                  onClick={() => remove(font)}
                  title="حذف فونت"
                  aria-label="حذف فونت"
                  disabled={busy}
                />
              </li>
            ))}
          </ul>
        )}
      </Surface>
    </div>
  );
}
