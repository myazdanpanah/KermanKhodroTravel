/**
 * CRM Dashboard
 * Per IMPLEMENTATION_ROADMAP.md §18: CRM APIs.
 */

import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Users, TrendingUp, Target, Calendar, BarChart3,
} from 'lucide-react';
import { crmApi, CRMSummary } from '../../api/crm';
import { PageHeader, Spinner, Surface } from '../../components/ui'

const STAGE_LABELS: Record<string, string> = {
  lead: 'سرنخ',
  qualified: 'تایید شده',
  proposal_sent: 'پیشنهاد ارسال شده',
  verbal_agreement: 'توافق شفاهی',
  contract_sent: 'قرارداد ارسال شده',
  closed: 'بسته شده',
};

export default function CRMPage() {
  const navigate = useNavigate();
  const [summary, setSummary] = useState<CRMSummary | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    crmApi.getSummary()
      .then(res => setSummary(res.data.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="مدیریت ارتباط با مشتری"
        subtitle="سرنخ‌ها، فرصت‌ها، فعالیت‌ها و کمپین‌ها"
        icon={Users}
      />

      {/* Lead Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          { key: 'total', label: 'کل سرنخ‌ها', tone: 'text-nx-navy dark:text-white' },
          { key: 'new', label: 'جدید', tone: 'text-nx-blue' },
          { key: 'contacted', label: 'تماس گرفته شده', tone: 'text-nx-blue' },
          { key: 'qualified', label: 'تایید شده', tone: 'text-nx-teal-ink dark:text-nx-teal' },
          { key: 'converted', label: 'تبدیل شده', tone: 'text-nx-blue' },
        ].map(({ key, label, tone }) => (
          <Surface
            key={key}
            padding="sm"
            onClick={() => navigate(`/erp/crm/leads?status=${key === 'total' ? '' : key}`)}
            className="cursor-pointer text-center transition hover:border-nx-blue/60"
          >
            <p className={`text-2xl font-bold ${tone}`}>{(summary?.leads as any)?.[key] ?? 0}</p>
            <p className="mt-1 text-xs text-nx-muted dark:text-nx-mist">{label}</p>
          </Surface>
        ))}
      </div>

      {/* Pipeline */}
      <Surface padding="lg">
        <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-nx-navy dark:text-white">
          <BarChart3 className="h-4 w-4 text-nx-blue" />
          قیف فروش
        </h3>
        <div className="grid grid-cols-3 gap-4 md:grid-cols-6">
          {Object.entries(STAGE_LABELS).map(([stage, label]) => (
            <div key={stage} className="text-center">
              <div className="mb-2 rounded-lg bg-nx-blue/10 p-3">
                <p className="text-xl font-bold text-nx-blue">{summary?.pipeline?.by_stage?.[stage] ?? 0}</p>
              </div>
              <p className="text-xs text-nx-muted dark:text-nx-mist">{label}</p>
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-around border-t border-nx-border pt-4 dark:border-nx-navy-border">
          <div className="text-center">
            <p className="text-lg font-bold text-nx-teal-ink dark:text-nx-teal">{summary?.pipeline?.won_count ?? 0}</p>
            <p className="text-xs text-nx-muted dark:text-nx-mist">برده شده</p>
          </div>
          <div className="text-center">
            <p className="text-lg font-bold text-nx-danger-600">{summary?.pipeline?.lost_count ?? 0}</p>
            <p className="text-xs text-nx-muted dark:text-nx-mist">از دست رفته</p>
          </div>
          <div className="text-center">
            <p className="text-lg font-bold text-nx-blue">{(summary?.pipeline?.weighted_value ?? 0).toLocaleString('fa-IR')}</p>
            <p className="text-xs text-nx-muted dark:text-nx-mist">ارزش وزنی</p>
          </div>
        </div>
      </Surface>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
        {[
          { label: 'سرنخ جدید', path: '/erp/crm/leads', icon: Users, tone: 'text-nx-blue bg-nx-blue/10' },
          { label: 'فرصت جدید', path: '/erp/crm/opportunities', icon: TrendingUp, tone: 'text-nx-teal-ink dark:text-nx-teal bg-nx-teal/10' },
          { label: 'فعالیت', path: '/erp/crm/activities', icon: Calendar, tone: 'text-nx-blue bg-nx-blue/10' },
          { label: 'کمپین', path: '/erp/crm/campaigns', icon: Target, tone: 'text-nx-blue bg-nx-blue/10' },
        ].map(({ label, path, icon: Icon, tone }) => (
          <Surface
            key={path}
            padding="md"
            onClick={() => navigate(path)}
            className="cursor-pointer text-right transition hover:border-nx-blue/60"
          >
            <div className={`flex h-10 w-10 items-center justify-center rounded-lg ${tone}`}>
              <Icon className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-nx-navy dark:text-white">{label}</h3>
          </Surface>
        ))}
      </div>
    </div>
  );
}
