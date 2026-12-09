import JalaliDateInput from '../../components/JalaliDateInput';
import type {
  HotelReservationData,
  HotelReservationPassenger,
  HotelReservationServices,
} from '../../api/office';
import { formatJalali } from '../../lib/jalali';
import { Plus, Trash2, BedDouble, Users, CheckSquare, Phone } from 'lucide-react';
import { Button, Select } from '../../components/ui'

export const DEFAULT_HOTEL_REMARKS =
  'احتراماً خواهشمند است اتاق‌های تمیز و مرتب و با نور کافی در نظر گرفته شود با تشکر';

export const HOTEL_SERVICE_OPTIONS: { key: keyof HotelReservationServices; label: string }[] = [
  { key: 'accommodation', label: 'اقامت' },
  { key: 'breakfast', label: 'صبحانه' },
  { key: 'lunch', label: 'ناهار' },
  { key: 'dinner', label: 'شام' },
  { key: 'vip', label: 'خدماتVIP' },
];

export function createDefaultHotelReservation(): HotelReservationData {
  return {
    hotel_name: '',
    check_in_gregorian: '',
    check_in_jalali: '',
    check_out_gregorian: '',
    check_out_jalali: '',
    nights: 1,
    rooms: { single: 0, double: 0, suite: 0 },
    passengers: [{ honorific: 'آقای', name: '', national_id: '' }],
    services: {
      accommodation: true,
      breakfast: true,
      lunch: false,
      dinner: false,
      vip: false,
    },
    remarks: DEFAULT_HOTEL_REMARKS,
    contact_phone: '',
  };
}

function computeNightsBetween(inIso: string, outIso: string): number | null {
  if (!inIso || !outIso) return null;
  const start = new Date(`${inIso}T00:00:00Z`).getTime();
  const end = new Date(`${outIso}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return null;
  const diff = Math.round((end - start) / 86400000);
  return diff >= 0 ? diff : 0;
}

export function formatHotelReservationBody(data: HotelReservationData): string {
  const hotelLabel = data.hotel_name?.trim() || 'نام هتل';
  const passengersText = (data.passengers || [])
    .filter((p) => p.name.trim() || p.national_id.trim())
    .map((p, idx) => {
      const nid = p.national_id.trim() ? ` - کد ملی: ${p.national_id.trim()}` : '';
      return `${idx + 1}) ${p.honorific} ${p.name.trim() || '—'}${nid}`;
    })
    .join(' / ');
  const serviceChecks = HOTEL_SERVICE_OPTIONS.map(
    (s) => `${data.services?.[s.key] ? '[✓]' : '[ ]'} ${s.label}`,
  ).join('  ');

  return [
    'درخواست  رزرو اتاق',
    '',
    `مدیریت محترم رزرواسیون ${hotelLabel}`,
    '',
    'با درود',
    'احتراماً خواهشمند است دستور فرمائید در خصوص تایید درخواست رزرو اتاق درخواستی بشرح ذیل اقدام و نتیجه را کتباً ارسال نمایند.',
    '',
    '| تاریخ ورود | تاریخ خروج | مدت اقامت (شب) | یک تخت | دو تخته | سوئیت | نام مسافر / مسافرین |',
    `| ${data.check_in_gregorian || '—'} / ${data.check_in_jalali || '—'} | ${data.check_out_gregorian || '—'} / ${data.check_out_jalali || '—'} | ${data.nights || 0} | ${data.rooms?.single || '---------'} | ${data.rooms?.double || '------'} | ${data.rooms?.suite || '--------'} | ${passengersText || '—'} |`,
    '',
    `هزینه خدمات  ${serviceChecks}  به عهده این شرکت می‌باشد.`,
    `توضیحات: ${data.remarks || DEFAULT_HOTEL_REMARKS}`,
    `اطلاعات تماس: ${data.contact_phone || '—'}`,
    '',
    'لازم به ذکر است اطلاعات شرکت جهت صدور فاکتور رسمی به شرح ذیل می‌باشد.',
    'نام شرکت: خدمات مسافرت هوائی، گردشگری و زیارتی سفرهای کرمان خودرو',
    'شناسه ملی : 10102299450',
    'شماره ثبت: 187914',
    'کد اقتصادی: 411155933751',
    'آدرس: تهران .خیابان قائم مقام .خیابان مطهری . پلاک 314.ساختمان ارگ جدید . طبقه 1 . واحد 101 . کد پستی : 1588635511',
    '',
    'با تشکر- مسئول رزرواسیون',
  ].join('\n');
}

interface HotelReservationFormProps {
  value: HotelReservationData;
  onChange: (next: HotelReservationData) => void;
}

export default function HotelReservationForm({ value, onChange }: HotelReservationFormProps) {
  const update = (patch: Partial<HotelReservationData>) => onChange({ ...value, ...patch });

  const handleDateChange = (kind: 'in' | 'out', iso: string) => {
    const jalali = iso ? formatJalali(iso) : '';
    const nextInIso = kind === 'in' ? iso : value.check_in_gregorian;
    const nextOutIso = kind === 'out' ? iso : value.check_out_gregorian;
    const autoNights = computeNightsBetween(nextInIso, nextOutIso);

    if (kind === 'in') {
      update({
        check_in_gregorian: iso,
        check_in_jalali: jalali,
        nights: autoNights !== null ? autoNights : value.nights,
      });
    } else {
      update({
        check_out_gregorian: iso,
        check_out_jalali: jalali,
        nights: autoNights !== null ? autoNights : value.nights,
      });
    }
  };

  const updateRoom = (roomKey: 'single' | 'double' | 'suite', raw: string) => {
    const num = Math.max(0, Number.parseInt(raw || '0', 10) || 0);
    update({ rooms: { ...value.rooms, [roomKey]: num } });
  };

  const updatePassenger = (idx: number, patch: Partial<HotelReservationPassenger>) => {
    const list = [...(value.passengers || [])];
    list[idx] = { ...list[idx], ...patch };
    update({ passengers: list });
  };

  const addPassenger = () => {
    update({
      passengers: [
        ...(value.passengers || []),
        { honorific: 'آقای', name: '', national_id: '' },
      ],
    });
  };

  const removePassenger = (idx: number) => {
    const list = (value.passengers || []).filter((_, i) => i !== idx);
    update({
      passengers: list.length ? list : [{ honorific: 'آقای', name: '', national_id: '' }],
    });
  };

  const toggleService = (key: keyof HotelReservationServices) => {
    update({
      services: {
        ...(value.services || {}),
        [key]: !value.services?.[key],
      },
    });
  };

  return (
    <div className="space-y-4 rounded-xl border border-indigo-200 bg-indigo-50/30 p-4 text-xs">
      <div className="flex items-center justify-between border-b border-indigo-100 pb-2">
        <div className="flex items-center gap-2 font-bold text-indigo-900">
          <BedDouble className="h-4 w-4 text-indigo-600" />
          <span>فرم ساختاری درخواست رزرو اتاق و معرفی‌نامه هتل</span>
        </div>
        <span className="text-[11px] text-indigo-700">مهر واحد رزرواسیون و مشخصات فاکتور به‌صورت خودکار درج می‌شود</span>
      </div>

      {/* Hotel name + Dates + Nights */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="mb-1 block font-medium text-slate-700">نام هتل *</label>
          <input
            type="text"
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
            placeholder="مثلاً: هتل اسپیناس پالاس"
            value={value.hotel_name}
            onChange={(e) => update({ hotel_name: e.target.value })}
          />
        </div>

        <div>
          <JalaliDateInput
            label="تاریخ ورود (شمسی / میلادی)"
            value={value.check_in_gregorian}
            onChange={(iso) => handleDateChange('in', iso)}
          />
          {value.check_in_gregorian && (
            <div className="mt-1 text-[10px] text-slate-500" dir="ltr">
              {value.check_in_gregorian} · {value.check_in_jalali}
            </div>
          )}
        </div>

        <div>
          <JalaliDateInput
            label="تاریخ خروج (شمسی / میلادی)"
            value={value.check_out_gregorian}
            minIso={value.check_in_gregorian || undefined}
            onChange={(iso) => handleDateChange('out', iso)}
          />
          {value.check_out_gregorian && (
            <div className="mt-1 text-[10px] text-slate-500" dir="ltr">
              {value.check_out_gregorian} · {value.check_out_jalali}
            </div>
          )}
        </div>

        <div>
          <label className="mb-1 block font-medium text-slate-700">مدت اقامت (شب)</label>
          <input
            type="number"
            min={0}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-indigo-500"
            value={value.nights}
            onChange={(e) => update({ nights: Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0) })}
          />
        </div>
      </div>

      {/* Rooms */}
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="mb-2 text-[11px] font-bold text-slate-700">تعداد اتاق مورد نیاز (باب)</div>
        <div className="grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-[11px] text-slate-600">یک تخت</label>
            <input
              type="number"
              min={0}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
              value={value.rooms.single}
              onChange={(e) => updateRoom('single', e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-600">دو تخته</label>
            <input
              type="number"
              min={0}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
              value={value.rooms.double}
              onChange={(e) => updateRoom('double', e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-600">سوئیت</label>
            <input
              type="number"
              min={0}
              className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
              value={value.rooms.suite}
              onChange={(e) => updateRoom('suite', e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Multi-passenger list */}
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
            <Users className="h-3.5 w-3.5 text-indigo-600" />
            مشخصات مسافر / مسافرین ({value.passengers.length} نفر)
          </span>
          <Button variant="secondary" size="sm" icon={Plus} onClick={addPassenger}>
            افزودن مسافر
          </Button>
        </div>

        <div className="space-y-2">
          {(value.passengers || []).map((p, idx) => (
            <div key={idx} className="grid grid-cols-12 items-center gap-2">
              <Select
                className="col-span-3 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs sm:col-span-2"
                value={p.honorific}
                onChange={(e) =>
                  updatePassenger(idx, { honorific: e.target.value as 'آقای' | 'خانم' })
                }
              >
                <option value="آقای">آقای</option>
                <option value="خانم">خانم</option>
              </Select>
              <input
                type="text"
                placeholder={`نام و نام خانوادگی مسافر ${idx + 1}`}
                className="col-span-5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 sm:col-span-5"
                value={p.name}
                onChange={(e) => updatePassenger(idx, { name: e.target.value })}
              />
              <input
                type="text"
                dir="ltr"
                placeholder="کد ملی (۱۰ رقم)"
                className="col-span-3 rounded-lg border border-slate-200 px-2.5 py-1.5 text-left text-xs outline-none focus:border-indigo-500 sm:col-span-4"
                value={p.national_id}
                onChange={(e) => updatePassenger(idx, { national_id: e.target.value })}
              />
              <div className="col-span-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => removePassenger(idx)}
                  disabled={value.passengers.length <= 1}
                  title="حذف مسافر"
                  className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-30"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Services checkboxes */}
      <div className="rounded-lg border border-slate-200 bg-white p-3">
        <div className="mb-2 flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
          <CheckSquare className="h-3.5 w-3.5 text-indigo-600" />
          هزینه خدمات به عهده این شرکت می‌باشد:
        </div>
        <div className="flex flex-wrap gap-2">
          {HOTEL_SERVICE_OPTIONS.map((opt) => {
            const active = Boolean(value.services?.[opt.key]);
            return (
              <label
                key={opt.key}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-800'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={active}
                  onChange={() => toggleService(opt.key)}
                  className="h-3.5 w-3.5 accent-indigo-600"
                />
                <span>{opt.label}</span>
              </label>
            );
          })}
        </div>
      </div>

      {/* Remarks & Contact */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block font-medium text-slate-700">توضیحات</label>
          <textarea
            rows={2}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
            value={value.remarks}
            onChange={(e) => update({ remarks: e.target.value })}
          />
        </div>
        <div>
          <label className="mb-1 flex items-center gap-1 font-medium text-slate-700">
            <Phone className="h-3 w-3 text-slate-500" />
            اطلاعات تماس (اطلاع‌رسانی)
          </label>
          <input
            type="text"
            dir="ltr"
            placeholder="مثلاً: 021-88540000 / 0912..."
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-left text-xs outline-none focus:border-indigo-500"
            value={value.contact_phone}
            onChange={(e) => update({ contact_phone: e.target.value })}
          />
        </div>
      </div>
    </div>
  );
}
