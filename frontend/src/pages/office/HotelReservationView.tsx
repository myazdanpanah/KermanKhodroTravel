import type { HotelReservationData } from '../../api/office';
import { DEFAULT_HOTEL_REMARKS, HOTEL_SERVICE_OPTIONS } from './HotelReservationForm';

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];

function toFa(val: string | number | undefined | null): string {
  if (val === undefined || val === null) return '';
  return String(val).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

function roomDisplay(count?: number): string {
  const n = Number(count || 0);
  return n > 0 ? toFa(n) : '---------';
}

interface HotelReservationViewProps {
  data: HotelReservationData;
  stampUri?: string;
  compact?: boolean;
}

export default function HotelReservationView({
  data,
  stampUri,
  compact = false,
}: HotelReservationViewProps) {
  const hotelName = data.hotel_name?.trim() || 'نام هتل';
  const passengers = (data.passengers || []).filter(
    (p) => p.name?.trim() || p.national_id?.trim(),
  );
  const selectedLabels = HOTEL_SERVICE_OPTIONS.filter((opt) =>
    Boolean(data.services?.[opt.key]),
  ).map((opt) => opt.label);
  const resolvedStamp = stampUri || '/office/reservation_stamp.png';

  const cellCls = compact
    ? 'border border-slate-700 px-1.5 py-1 align-middle'
    : 'border border-slate-500 px-2.5 py-2 align-middle';
  const hdrCls = compact
    ? 'border border-slate-700 bg-slate-100 px-1 py-1 text-center font-bold'
    : 'border border-slate-500 bg-slate-100 px-2 py-2 text-center font-bold text-slate-800';

  return (
    <div
      dir="rtl"
      className={compact ? 'text-[10.5px] leading-[1.6] text-slate-900' : 'text-[13px] leading-7 text-slate-900'}
    >
      <div className={compact ? 'mb-1.5 text-center text-[13px] font-extrabold' : 'mb-3 text-center text-base font-extrabold text-slate-900'}>
        درخواست  رزرو اتاق
      </div>

      <div className="mb-1 font-bold">مدیریت محترم رزرواسیون {hotelName}</div>
      <div>با درود</div>
      <div className={compact ? 'mb-2' : 'mb-3'}>
        احتراماً خواهشمند است دستور فرمائید در خصوص تایید درخواست رزرو اتاق درخواستی بشرح ذیل اقدام و نتیجه را کتباً ارسال نمایند.
      </div>

      {/* Main 7-column reservation table */}
      <table
        dir="rtl"
        className={`w-full border-collapse ${compact ? 'text-[9.5px] leading-4' : 'text-xs leading-5'}`}
      >
        <thead>
          <tr>
            <th rowSpan={2} className={`${hdrCls} w-[15%]`}>
              تاریخ ورود
            </th>
            <th rowSpan={2} className={`${hdrCls} w-[15%]`}>
              تاریخ خروج
            </th>
            <th rowSpan={2} className={`${hdrCls} w-[11%]`}>
              مدت اقامت ( شب )
            </th>
            <th colSpan={3} className={`${hdrCls} w-[21%]`}>
              تعداد اتاق مورد نیاز - باب
            </th>
            <th rowSpan={2} className={`${hdrCls} w-[38%]`}>
              نام مسافر / مسافرین
            </th>
          </tr>
          <tr>
            <th className={hdrCls}>یک تخت</th>
            <th className={hdrCls}>دو تخته</th>
            <th className={hdrCls}>سوئیت</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td dir="ltr" className={`${cellCls} text-center`}>
              {data.check_in_gregorian || '—'}
            </td>
            <td dir="ltr" className={`${cellCls} text-center`}>
              {data.check_out_gregorian || '—'}
            </td>
            <td rowSpan={2} className={`${cellCls} text-center font-bold`}>
              {data.nights > 0 ? toFa(data.nights) : '—'}
            </td>
            <td rowSpan={2} className={`${cellCls} text-center font-semibold`}>
              {roomDisplay(data.rooms?.single)}
            </td>
            <td rowSpan={2} className={`${cellCls} text-center font-semibold`}>
              {roomDisplay(data.rooms?.double)}
            </td>
            <td rowSpan={2} className={`${cellCls} text-center font-semibold`}>
              {roomDisplay(data.rooms?.suite)}
            </td>
            <td rowSpan={2} className={`${cellCls} text-right align-top`}>
              {passengers.length ? (
                <div className="space-y-0.5">
                  {passengers.map((p, idx) => (
                    <div key={idx}>
                      {passengers.length > 1 ? `${toFa(idx + 1)}. ` : ''}
                      {p.honorific}{' '}
                      <span className="font-bold">{p.name || '—'}</span>
                      {p.national_id ? (
                        <span className="text-slate-600">
                          {' '}
                          (کد ملی: <span dir="ltr">{p.national_id}</span>)
                        </span>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <span>—</span>
              )}
            </td>
          </tr>
          <tr>
            <td className={`${cellCls} text-center`}>
              {data.check_in_jalali ? toFa(data.check_in_jalali) : '—'}
            </td>
            <td className={`${cellCls} text-center`}>
              {data.check_out_jalali ? toFa(data.check_out_jalali) : '—'}
            </td>
          </tr>
        </tbody>
      </table>

      {/* Joined Services checkboxes + Remarks + Contact table */}
      <table
        dir="rtl"
        className={`w-full border-collapse -mt-[1px] ${compact ? 'mb-2 text-[9.5px] leading-4' : 'mb-3 text-xs leading-6'}`}
      >
        <tbody>
          <tr>
            <td colSpan={2} className={`${cellCls} bg-slate-50/70`}>
              <span className="ml-2 font-bold">هزینه خدمات</span>
              <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 align-middle">
                {HOTEL_SERVICE_OPTIONS.map((opt) => {
                  const checked = Boolean(data.services?.[opt.key]);
                  return (
                    <span key={opt.key} className="inline-flex items-center gap-1 whitespace-nowrap">
                      <span
                        className={`inline-flex h-3.5 w-3.5 items-center justify-center border text-[9px] font-bold leading-none ${
                          checked
                            ? 'border-blue-700 bg-blue-50 text-blue-800'
                            : 'border-slate-600 bg-white text-transparent'
                        }`}
                      >
                        ✓
                      </span>
                      <span>{opt.label}</span>
                    </span>
                  );
                })}
              </span>
              <span className="mr-2 font-semibold">به عهده این شرکت می‌باشد.</span>
            </td>
          </tr>
          <tr>
            <td className={`${cellCls} w-24 bg-slate-50 text-center font-bold`}>توضیحات</td>
            <td className={cellCls}>
              <div className="whitespace-pre-line">{data.remarks?.trim() || DEFAULT_HOTEL_REMARKS}</div>
              {selectedLabels.length > 0 && (
                <div className="mt-1 font-bold text-slate-900">
                  خدمات درخواستی به عهده شرکت: {selectedLabels.join(' و ')}
                </div>
              )}
            </td>
          </tr>
          <tr>
            <td className={`${cellCls} w-24 bg-slate-50 text-center font-bold`}>اطلاعات تماس</td>
            <td className={cellCls}>
              <span dir="ltr" className="font-bold">
                {data.contact_phone?.trim() || '—'}
              </span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Reservation Stamp directly beneath tables */}
      <div className={`flex justify-end ${compact ? 'my-1.5' : 'my-3'}`}>
        <img
          src={resolvedStamp}
          alt="مهر واحد رزرواسیون"
          className={compact ? 'h-auto w-36 object-contain' : 'h-auto w-44 object-contain'}
        />
      </div>

      {/* Stacked Corporate Invoice Footer & Sign-off */}
      <div className={compact ? 'space-y-0.5 text-[9px] leading-[1.6] text-slate-900' : 'space-y-0.5 text-xs leading-6 text-slate-900'}>
        <div>لازم به ذکر است اطلاعات شرکت جهت صدور فاکتور رسمی به شرح ذیل می‌باشد.</div>
        <div>
          <strong>نام شرکت:</strong> خدمات مسافرت هوائی، گردشگری و زیارتی سفرهای کرمان خودرو
        </div>
        <div>
          <strong>شناسه ملی :</strong> <span dir="ltr">10102299450</span>
        </div>
        <div>
          <strong>شماره ثبت:</strong> <span dir="ltr">187914</span>
        </div>
        <div>
          <strong>کد اقتصادی:</strong> <span dir="ltr">411155933751</span>
        </div>
        <div>
          <strong>آدرس:</strong> تهران .خیابان قائم مقام .خیابان مطهری . پلاک 314.ساختمان ارگ جدید . طبقه 1 . واحد 101 . کد پستی : 1588635511
        </div>
        <div className={`text-left font-bold text-slate-900 ${compact ? 'pt-1 text-[10px]' : 'pt-2 text-sm'}`}>
          با تشکر- مسئول رزرواسیون
        </div>
      </div>
    </div>
  );
}
