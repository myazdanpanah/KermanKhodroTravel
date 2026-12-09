import { useMemo } from 'react';
import { AutoComplete } from 'antd';
import type { OfficeMeta } from '../../api/office';

interface CounterpartyOrgInputProps {
  meta: OfficeMeta | null;
  value: string;
  correspondenceType?: string;
  onChange: (value: string, matchedCustomerCode?: string) => void;
  placeholder?: string;
  className?: string;
}

export default function CounterpartyOrgInput({
  meta,
  value,
  correspondenceType,
  onChange,
  placeholder,
  className,
}: CounterpartyOrgInputProps) {
  const { options, customerCodeByName } = useMemo(() => {
    const codeMap = new Map<string, string>();
    const customerOpts: { value: string; label: string }[] = [];
    const seen = new Set<string>();

    for (const c of meta?.customers || []) {
      const name = (c.name || '').trim();
      if (!name) continue;
      codeMap.set(name, c.code || c.id);
      if (!seen.has(name)) {
        seen.add(name);
        customerOpts.push({
          value: name,
          label: c.code ? `${name} (${c.code})` : name,
        });
      }
    }

    const orgOpts: { value: string; label: string }[] = [];
    for (const org of meta?.counterparty_organizations || []) {
      const trimmed = (org || '').trim();
      if (!trimmed || seen.has(trimmed)) continue;
      seen.add(trimmed);
      orgOpts.push({ value: trimmed, label: trimmed });
    }

    const grouped: { label: string; options: { value: string; label: string }[] }[] = [];
    if (customerOpts.length > 0) {
      grouped.push({ label: 'مشتریان شرکت', options: customerOpts });
    }
    if (orgOpts.length > 0) {
      grouped.push({ label: 'سازمان‌ها، ایرلاین‌ها و هتل‌های ثبت‌شده', options: orgOpts });
    }
    return { options: grouped, customerCodeByName: codeMap };
  }, [meta?.customers, meta?.counterparty_organizations]);

  const resolvedPlaceholder =
    placeholder ||
    (correspondenceType === 'incoming'
      ? 'نام سازمان / ایرلاین / هتل / مشتری فرستنده را انتخاب یا تایپ کنید…'
      : correspondenceType === 'outgoing'
        ? 'نام سازمان / ایرلاین / هتل / مشتری مخاطب را انتخاب یا تایپ کنید…'
        : 'نام سازمان / ایرلاین / هتل / مشتری طرف مکاتبه…');

  return (
    <AutoComplete
      value={value}
      options={options}
      allowClear
      className={className || 'w-full'}
      placeholder={resolvedPlaceholder}
      filterOption={(inputValue, option) => {
        if (!option || !('value' in option)) return false;
        const norm = (s: string) =>
          s
            .trim()
            .toLowerCase()
            .replace(/ي/g, 'ی')
            .replace(/ك/g, 'ک');
        return (
          norm(String(option.value || '')).includes(norm(inputValue)) ||
          norm(String(option.label || '')).includes(norm(inputValue))
        );
      }}
      onChange={(nextVal) => {
        const strVal = nextVal || '';
        onChange(strVal, customerCodeByName.get(strVal.trim()));
      }}
      onSelect={(selectedVal) => {
        const strVal = String(selectedVal || '');
        onChange(strVal, customerCodeByName.get(strVal.trim()));
      }}
    />
  );
}
