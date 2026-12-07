export interface SubscriptionPlanOption {
  code:
    | 'centpos_monthly_plan'
    | 'centpos_3month_plan'
    | 'centpos_6month_plan'
    | 'centpos_yearly_plan';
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
    code: 'centpos_monthly_plan',
    label: '1 Bulan',
    shortLabel: '30 Hari',
    days: 30,
    defaultPrice: 99000,
    title: 'Perpanjangan CentPOS (1 Bulan)',
    description: 'Perpanjang masa aktif penggunaan aplikasi CentPOS untuk 30 hari berikutnya.',
  },
  {
    code: 'centpos_3month_plan',
    label: '3 Bulan',
    shortLabel: '90 Hari',
    days: 90,
    defaultPrice: 270000,
    title: 'Perpanjangan CentPOS (3 Bulan)',
    description: 'Perpanjang masa aktif penggunaan aplikasi CentPOS untuk 90 hari berikutnya.',
    badge: 'Hemat',
  },
  {
    code: 'centpos_6month_plan',
    label: '6 Bulan',
    shortLabel: '180 Hari',
    days: 180,
    defaultPrice: 510000,
    title: 'Perpanjangan CentPOS (6 Bulan)',
    description: 'Perpanjang masa aktif penggunaan aplikasi CentPOS untuk 180 hari berikutnya.',
    badge: 'Populer',
  },
  {
    code: 'centpos_yearly_plan',
    label: '1 Tahun',
    shortLabel: '365 Hari',
    days: 365,
    defaultPrice: 960000,
    title: 'Perpanjangan CentPOS (1 Tahun)',
    description: 'Perpanjang masa aktif penggunaan aplikasi CentPOS untuk 365 hari berikutnya.',
    badge: 'Terhemat',
  },
];

export function getSubscriptionPlan(code?: string | null): SubscriptionPlanOption | undefined {
  if (!code) return undefined;
  const normalized = code.trim().toLowerCase();
  return SUBSCRIPTION_PLANS.find((p) => p.code === normalized);
}
