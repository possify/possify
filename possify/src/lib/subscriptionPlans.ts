export interface SubscriptionPlanOption {
  code:
    | 'possify_monthly_plan'
    | 'possify_3month_plan'
    | 'possify_6month_plan'
    | 'possify_yearly_plan';
  label: string;
  shortLabel: string;
  days: number;
  defaultPrice: number;
  title: string;
  description: string;
  badge?: string;
}

export const SUBSCRIPTION_PLANS: SubscriptionPlanOption[] = [
  {
    code: 'possify_monthly_plan',
    label: '1 Bulan',
    shortLabel: '30 Hari',
    days: 30,
    defaultPrice: 99000,
    title: 'Perpanjangan Possify (1 Bulan)',
    description: 'Perpanjang masa aktif penggunaan aplikasi Possify untuk 30 hari berikutnya.',
  },
  {
    code: 'possify_3month_plan',
    label: '3 Bulan',
    shortLabel: '90 Hari',
    days: 90,
    defaultPrice: 270000,
    title: 'Perpanjangan Possify (3 Bulan)',
    description: 'Perpanjang masa aktif penggunaan aplikasi Possify untuk 90 hari berikutnya.',
    badge: 'Hemat',
  },
  {
    code: 'possify_6month_plan',
    label: '6 Bulan',
    shortLabel: '180 Hari',
    days: 180,
    defaultPrice: 510000,
    title: 'Perpanjangan Possify (6 Bulan)',
    description: 'Perpanjang masa aktif penggunaan aplikasi Possify untuk 180 hari berikutnya.',
    badge: 'Populer',
  },
  {
    code: 'possify_yearly_plan',
    label: '1 Tahun',
    shortLabel: '365 Hari',
    days: 365,
    defaultPrice: 960000,
    title: 'Perpanjangan Possify (1 Tahun)',
    description: 'Perpanjang masa aktif penggunaan aplikasi Possify untuk 365 hari berikutnya.',
    badge: 'Terhemat',
  },
];

export function getSubscriptionPlan(code?: string | null): SubscriptionPlanOption | undefined {
  if (!code) return undefined;
  const normalized = code.trim().toLowerCase().replace(/^centpos_/, 'possify_');
  return SUBSCRIPTION_PLANS.find((p) => p.code === normalized);
}
