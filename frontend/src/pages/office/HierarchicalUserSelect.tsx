import { OfficeMeta, OfficeMetaUser, OfficeMetaUserGroup } from '../../api/office';
import { Select } from '../../components/ui'

interface HierarchicalUserSelectProps {
  meta: OfficeMeta | null | undefined;
  value: string | number;
  onChange: (userId: string) => void;
  placeholder?: string;
  className?: string;
}

const DEFAULT_GROUP_ORDER: { key: string; label: string }[] = [
  { key: 'chairman', label: 'رئیس هیئت مدیره' },
  { key: 'ceo', label: 'مدیرعامل' },
  { key: 'deputy', label: 'قائم‌مقام مدیرعامل' },
  { key: 'division_managers', label: 'مدیریت واحدها و مدیران ارشد' },
  { key: 'team_managers', label: 'مدیریت تیم‌ها' },
  { key: 'staff', label: 'افراد و کارشناسان' },
  { key: 'shareholders', label: 'سهامداران' },
];

function formatUserOptionLabel(u: OfficeMetaUser): string {
  const pos = (u.position_title || '').trim();
  const div = (u.division_name || '').trim();
  if (pos && pos !== u.name) {
    return `${u.name} — ${pos}`;
  }
  if (div) {
    return `${u.name} — ${div}`;
  }
  return u.name;
}

export default function HierarchicalUserSelect({
  meta,
  value,
  onChange,
  placeholder = '— انتخاب گیرنده —',
  className = '',
}: HierarchicalUserSelectProps) {
  const groups: OfficeMetaUserGroup[] = (() => {
    if (meta?.user_groups && meta.user_groups.length > 0) {
      return meta.user_groups;
    }
    const users = meta?.users || [];
    if (!users.length) return [];
    const byKey: Record<string, OfficeMetaUser[]> = {};
    for (const u of users) {
      const k = u.hierarchy_group || (u.role === 'shareholder' ? 'shareholders' : 'staff');
      if (!byKey[k]) byKey[k] = [];
      byKey[k].push(u);
    }
    return DEFAULT_GROUP_ORDER.filter((g) => byKey[g.key]?.length).map((g) => ({
      key: g.key,
      label: g.label,
      users: byKey[g.key],
    }));
  })();

  return (
    <Select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={
        className ||
        'min-w-0 flex-1 rounded-lg border border-nx-border bg-transparent px-2 py-1.5 text-xs dark:border-nx-navy-border dark:text-white'
      }
    >
      <option value="">{placeholder}</option>
      {groups.map((grp) => (
        <optgroup key={grp.key} label={grp.label} className="font-bold text-slate-900">
          {grp.users.map((u) => (
            <option key={u.id} value={u.id} className="font-normal text-slate-800">
              {formatUserOptionLabel(u)}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}
