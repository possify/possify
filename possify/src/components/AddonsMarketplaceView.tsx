'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Download,
  LayoutGrid,
  Loader2,
  Package,
  QrCode,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Truck,
  Users,
  Wallet,
} from 'lucide-react';
import type { BusinessType, StoreSettings } from '../types/pos';
import { formatCurrency } from '../utils/format';
import { UpgradeModal, UpgradeBundleItem } from './UpgradeModal';
import { isCmsFeatureActive, type CentCmsClientAddonStatus } from '../lib/centCms';

export type MarketplaceTargetTab =
  | 'pos'
  | 'products'
  | 'ingredients'
  | 'kitchen'
  | 'delivery'
  | 'reservations'
  | 'table_layout'
  | 'promotions'
  | 'qr_order'
  | 'qr_generator'
  | 'finance'
  | 'employees'
  | 'reports'
  | 'settings';

interface AddonsMarketplaceViewProps {
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  onNavigateTab: (tab: MarketplaceTargetTab) => void;
  storeId?: string;
  initialViewTab?: 'my_addons' | 'catalog';
}

const ADDON_USAGE_HINTS: Record<string, string> = {
  advanced_reports: 'Menu Kas & Keuangan → Buka/Tutup Shift, Kas Masuk/Keluar, & Laporan Laba Rugi.',
  employee_management: 'Menu Karyawan → Data staff, absensi PIN, kasbon, dan slip gaji.',
  multi_user: 'Menu Pengaturan → 6. Manajemen Tim & Akun Kasir.',
  raw_material_management: 'Menu Bahan Baku Dapur & pilihan produk tipe Resep di Manajemen Produk.',
  kitchen_display: 'Menu Layar Dapur (KDS) & halaman /kitchen untuk tablet/TV dapur.',
  table_management: 'Tab Kasir (POS) → Denah Meja & simpan pesanan per meja.',
  table_layout_config: 'Menu Kelola Meja → Tambah meja, kapasitas kursi, dan area.',
  table_reservation: 'Menu Reservasi & halaman booking publik /booking.',
  promo_campaigns: 'Menu Promosi & Event → Diskon otomatis, kode voucher, dan broadcast WA.',
  home_delivery: 'Menu Pesan Antar & link order publik /order?type=delivery.',
  qr_table_order: 'Menu Pembayaran Mandiri → Setup Midtrans toko untuk pembayaran QRIS, E-Wallet & VA.',
  qr_self_order: 'Menu QR Meja & Takeaway → Generate & cetak QR Counter Takeaway serta QR per meja.',
  multi_tier_pricing: 'Manajemen Produk (harga Agen/Member) & switch harga di keranjang Kasir.',
  custom_categories: 'Manajemen Produk → Tombol "+ Kategori" untuk buat kategori baru.',
  pwa_offline: 'Header/Sidebar → Tombol Install Aplikasi untuk transaksi offline.',
};

type AddonCategory = 'all' | 'finance_team' | 'resto_kitchen' | 'sales_system';

interface AddonCatalogItem {
  code: string;
  title: string;
  description: string;
  defaultPrice: number;
  billingType: 'one_time' | 'monthly';
  category: Exclude<AddonCategory, 'all'>;
  icon: React.ComponentType<{ className?: string }>;
  targetTab?: MarketplaceTargetTab;
  relevantFor?: BusinessType[]; // kosong = relevan untuk semua jenis usaha
  benefits: string[];
}

interface CmsFeatureMeta {
  feature_code: string;
  name: string;
  description: string;
  price: number;
  billing_type: 'one_time' | 'monthly';
  is_active?: boolean;
  status?: string;
}

const ADDON_CATALOG: AddonCatalogItem[] = [
  {
    code: 'advanced_reports',
    title: 'Kas & Keuangan (Shift & Laba Rugi)',
    description:
      'Buka/tutup shift kasir, cetak Z-Report, kas masuk/keluar, biaya operasional & berulang, grafik tren, serta ekspor PDF/Excel P&L.',
    defaultPrice: 79000,
    billingType: 'one_time',
    category: 'finance_team',
    icon: Wallet,
    targetTab: 'finance',
    benefits: [
      'Buka & Tutup Shift Kasir + cetak struk Z-Report (58mm/80mm)',
      'Catat Kas Masuk/Keluar & Biaya Operasional (sinkron laci)',
      'Biaya Berulang otomatis tiap tanggal 1',
      'Laporan Laba Rugi (HPP Resep otomatis), Grafik Tren, PDF & Excel',
    ],
  },
  {
    code: 'employee_management',
    title: 'Kelola Karyawan & Payroll',
    description:
      'Master karyawan kasir & non-kasir, absensi PIN & otomatis saat Buka/Tutup Shift, kasbon, serta slip gaji otomatis ke P&L.',
    defaultPrice: 99000,
    billingType: 'one_time',
    category: 'finance_team',
    icon: Users,
    targetTab: 'employees',
    benefits: [
      'Data staff kasir (tautan akun POS) & non-login (koki/kurir)',
      'Absensi PIN cepat & sinkron otomatis saat shift dibuka/tutup',
      'Catat kasbon yang otomatis memotong gaji bulanan',
      'Slip gaji cetak PDF & kirim ringkasan ke WhatsApp',
    ],
  },
  {
    code: 'multi_user',
    title: 'Multi-User / Staff Unlimited',
    description:
      'Tambahkan akun kasir & admin tanpa batas dalam 1 toko dengan hak akses masing-masing.',
    defaultPrice: 99000,
    billingType: 'one_time',
    category: 'finance_team',
    icon: Users,
    targetTab: 'settings',
    benefits: [
      'Buat akun kasir dan admin tanpa batas',
      'Pisahkan hak akses kasir vs owner',
      'Login cepat pakai Email/Sandi atau PIN',
    ],
  },
  {
    code: 'raw_material_management',
    title: 'Bahan Baku Dapur & Resep',
    description:
      'Kelola stok bahan dapur (kg/gram/liter), resep menu masakan, pemotongan bahan otomatis saat checkout, & HPP resep.',
    defaultPrice: 149000,
    billingType: 'monthly',
    category: 'resto_kitchen',
    icon: Package,
    targetTab: 'ingredients',
    relevantFor: ['fnb'],
    benefits: [
      'Stok bahan baku dengan peringatan minimum stok',
      'Menu resep otomatis potong stok bahan saat terjual',
      'Mendukung timbangan desimal di kasir POS',
    ],
  },
  {
    code: 'kitchen_display',
    title: 'Kitchen Display System (KDS)',
    description:
      'Layar antrean dapur real-time khusus tablet/TV (/kitchen) dengan QR Pairing + PIN Dapur, timer SLA, & notifikasi suara.',
    defaultPrice: 99000,
    billingType: 'one_time',
    category: 'resto_kitchen',
    icon: ChefHat,
    targetTab: 'kitchen',
    relevantFor: ['fnb'],
    benefits: [
      'Tampilan antrean dapur real-time tanpa kertas',
      'Pairing tablet dapur aman dengan link/QR + PIN',
      'Indikator warna SLA & notifikasi order masuk',
    ],
  },
  {
    code: 'table_management',
    title: 'Manajemen Meja & QR Meja Kasir',
    description:
      'Denah meja visual di kasir, status keterisian real-time (Tersedia/Terisi/Billing), dan simpan pesanan ke meja.',
    defaultPrice: 49000,
    billingType: 'one_time',
    category: 'resto_kitchen',
    icon: QrCode,
    targetTab: 'pos',
    relevantFor: ['fnb'],
    benefits: [
      'Pantau meja kosong & terisi langsung dari kasir POS',
      'Simpan pesanan meja untuk pembayaran di akhir (open bill)',
      'Auto-release meja setelah transaksi selesai',
    ],
  },
  {
    code: 'table_layout_config',
    title: 'Kelola Meja & Kapasitas',
    description:
      'Tambah/hapus meja, atur kapasitas kursi per meja, zona area (Indoor/Outdoor/VIP), dan kontrol meja khusus Walk-In.',
    defaultPrice: 49000,
    billingType: 'one_time',
    category: 'resto_kitchen',
    icon: LayoutGrid,
    targetTab: 'table_layout',
    relevantFor: ['fnb'],
    benefits: [
      'Atur daftar meja, kapasitas kursi, dan area ruangan',
      'Sinkron otomatis ke Denah Meja kasir & /booking',
    ],
  },
  {
    code: 'table_reservation',
    title: 'Booking / Reservasi Meja + Pre-Order',
    description:
      'Halaman booking meja publik (/booking) dengan cek bentrok slot otomatis, Pre-Order menu ke KDS, & DP Midtrans anti No-Show.',
    defaultPrice: 99000,
    billingType: 'one_time',
    category: 'resto_kitchen',
    icon: CalendarCheck,
    targetTab: 'reservations',
    relevantFor: ['fnb'],
    benefits: [
      'Link booking meja publik siap sebar ke Instagram/WA',
      'Cek bentrok jadwal meja secara otomatis',
      'Dukung DP Midtrans & Pre-Order menu sebelum datang',
    ],
  },
  {
    code: 'promo_campaigns',
    title: 'Promosi, Voucher & Event',
    description:
      'Kelola event diskon, promo menu baru harga coret otomatis, kode voucher berkuota, & broadcast WA ke pelanggan.',
    defaultPrice: 79000,
    billingType: 'one_time',
    category: 'sales_system',
    icon: Tag,
    targetTab: 'promotions',
    benefits: [
      'Promo otomatis (harga coret) & kode voucher berkuota',
      'Berlaku sinkron di Kasir POS, /order, dan /booking',
      'Kirim info promo ke kontak pelanggan via WhatsApp',
    ],
  },
  {
    code: 'home_delivery',
    title: 'Pesan dari Rumah (Home Delivery)',
    description:
      'Link pemesanan online Delivery & Pickup untuk Bio IG/WA dengan ongkir flat, gratis ongkir otomatis, & pelacakan status.',
    defaultPrice: 99000,
    billingType: 'one_time',
    category: 'sales_system',
    icon: Truck,
    targetTab: 'delivery',
    benefits: [
      'Terima order Delivery & Pickup dari luar toko',
      'Pengaturan ongkir flat, min. gratis ongkir, & COD',
      'Terhubung ke layar dapur (KDS) & laporan transaksi',
    ],
  },
  {
    code: 'qr_table_order',
    title: 'Pembayaran Mandiri',
    description:
      'Hubungkan akun Midtrans toko Anda untuk menerima pembayaran QRIS, E-Wallet, dan Virtual Account langsung ke rekening toko.',
    defaultPrice: 149000,
    billingType: 'one_time',
    category: 'sales_system',
    icon: CreditCard,
    targetTab: 'qr_order',
    relevantFor: ['fnb'],
    benefits: [
      'Pengaturan Midtrans Mandiri milik toko sendiri',
      'Pembayaran QRIS, E-Wallet, dan Virtual Account otomatis',
    ],
  },
  {
    code: 'qr_self_order',
    title: 'QR Meja & Takeaway',
    description:
      'Generator QR Counter Takeaway & QR Code unik per nomor meja siap cetak untuk pemesanan mandiri pelanggan.',
    defaultPrice: 99000,
    billingType: 'one_time',
    category: 'sales_system',
    icon: QrCode,
    targetTab: 'qr_generator',
    relevantFor: ['fnb'],
    benefits: [
      'Generate otomatis QR Code unik per meja & QR Counter Takeaway',
      'Download PNG per meja atau cetak seluruh kartu meja dalam 1 klik',
    ],
  },
  {
    code: 'multi_tier_pricing',
    title: 'Multi-Tier Pricing (Agen & Member)',
    description:
      'Harga khusus bertingkat untuk Customer Umum, Agen/Reseller/Grosir, dan Member VIP toko.',
    defaultPrice: 25000,
    billingType: 'monthly',
    category: 'sales_system',
    icon: Sparkles,
    targetTab: 'products',
    relevantFor: ['retail', 'wholesale'],
    benefits: [
      'Atur harga Agen dan Member per produk',
      'Pilih tier pelanggan langsung di keranjang kasir',
    ],
  },
  {
    code: 'custom_categories',
    title: 'Kategori Produk Custom',
    description:
      'Tambahkan kategori menu & produk tanpa batas (Seafood, Paket Hemat, Sambal, dll) sesuai jenis toko.',
    defaultPrice: 39000,
    billingType: 'one_time',
    category: 'sales_system',
    icon: Package,
    targetTab: 'products',
    benefits: [
      'Buat kategori produk sendiri tanpa batas',
      'Filter kategori lebih rapi di kasir POS',
    ],
  },
  {
    code: 'pwa_offline',
    title: 'Offline Ready (PWA)',
    description:
      'Install Possify sebagai aplikasi Android/Desktop agar tetap bisa dibuka, transaksi, & catat shift saat internet mati.',
    defaultPrice: 79000,
    billingType: 'monthly',
    category: 'sales_system',
    icon: Download,
    targetTab: 'pos',
    benefits: [
      'Install aplikasi langsung ke layar utama HP/Desktop',
      'Transaksi tunai, shift, & absensi tetap jalan saat offline',
      'Auto-sync otomatis begitu internet menyala',
    ],
  },
];

export const AddonsMarketplaceView: React.FC<AddonsMarketplaceViewProps> = ({
  settings,
  onSaveSettings,
  onNavigateTab,
  storeId = 'default-store',
  initialViewTab = 'catalog',
}) => {
  const [viewTab, setViewTab] = useState<'my_addons' | 'catalog'>(initialViewTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<AddonCategory>('all');
  const [showAllBusinesses, setShowAllBusinesses] = useState(false);
  const [cmsFeatures, setCmsFeatures] = useState<CmsFeatureMeta[]>([]);
  const [cmsCatalogLoaded, setCmsCatalogLoaded] = useState(false);
  const [clientAddons, setClientAddons] = useState<CentCmsClientAddonStatus[]>([]);
  const [selectedRenewCodes, setSelectedRenewCodes] = useState<string[]>([]);
  const [bundleRenewItems, setBundleRenewItems] = useState<UpgradeBundleItem[] | null>(null);
  const [upgradeTarget, setUpgradeTarget] = useState<AddonCatalogItem | null>(null);
  const [pendingOrders, setPendingOrders] = useState<Record<string, string>>({});
  const [checkingOrderCode, setCheckingOrderCode] = useState<string | null>(null);
  const [pendingNoticeByCode, setPendingNoticeByCode] = useState<Record<string, string>>({});
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60000);
    return () => window.clearInterval(id);
  }, []);

  const businessType: BusinessType = settings?.businessType || 'general';
  const businessTypeLabel =
    businessType === 'retail'
      ? 'Retail / Warung'
      : businessType === 'fnb'
      ? 'Kafe / Restoran (F&B)'
      : businessType === 'wholesale'
      ? 'Grosir / Agen'
      : 'Semua Jenis Usaha';

  const refreshClientAddons = React.useCallback(() => {
    if (!storeId) return;
    fetch(`/api/payment/cms-client-addons?storeCode=${encodeURIComponent(storeId)}`, {
      cache: 'no-store',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.ok && Array.isArray(d.addons)) {
          setClientAddons(d.addons);
          const expiredCodes = d.addons
            .filter(
              (a: CentCmsClientAddonStatus) =>
                a.billing_type === 'monthly' &&
                (Boolean(a.requires_renewal) || a.status === 'expired')
            )
            .map((a: CentCmsClientAddonStatus) => a.addon_code);
          if (expiredCodes.length > 0) {
            setSelectedRenewCodes((prev) =>
              prev.length > 0 ? prev : expiredCodes
            );
          }
        }
      })
      .catch(() => {});
  }, [storeId]);

  useEffect(() => {
    fetch('/api/payment/cms-config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.connected && Array.isArray(d?.features)) {
          setCmsFeatures(d.features);
          setCmsCatalogLoaded(true);
        } else if (Array.isArray(d?.features)) {
          setCmsFeatures(d.features);
        }
      })
      .catch(() => {});
    refreshClientAddons();
  }, [refreshClientAddons]);

  useEffect(() => {
    if (initialViewTab) setViewTab(initialViewTab);
  }, [initialViewTab]);

  const loadPendingOrders = React.useCallback(() => {
    try {
      const next: Record<string, string> = {};
      for (const item of ADDON_CATALOG) {
        const orderId = localStorage.getItem(`centpos_pending_addon_${item.code}`);
        if (orderId && orderId.trim()) {
          next[item.code] = orderId.trim();
        }
      }
      setPendingOrders(next);
    } catch {
      // ignore localStorage error
    }
  }, []);

  useEffect(() => {
    loadPendingOrders();
    window.addEventListener('centpos:pending-addons-updated', loadPendingOrders);
    window.addEventListener('storage', loadPendingOrders);
    return () => {
      window.removeEventListener('centpos:pending-addons-updated', loadPendingOrders);
      window.removeEventListener('storage', loadPendingOrders);
    };
  }, [loadPendingOrders]);

  const unlockedSet = useMemo(() => {
    const set = new Set<string>(settings?.unlockedFeatures || []);
    if (settings?.enableMultiTierPricing) set.add('multi_tier_pricing');
    return set;
  }, [settings?.unlockedFeatures, settings?.enableMultiTierPricing]);

  const cmsMap = useMemo(() => {
    const map = new Map<string, CmsFeatureMeta>();
    for (const f of cmsFeatures) {
      const code = f.feature_code.toLowerCase();
      if (code === 'qr_table_order') {
        map.set(code, {
          ...f,
          name: 'Pembayaran Mandiri',
          description:
            'Hubungkan akun Midtrans toko Anda untuk menerima pembayaran QRIS, E-Wallet, dan Virtual Account langsung ke rekening toko.',
        });
      } else {
        map.set(code, f);
      }
    }
    return map;
  }, [cmsFeatures]);

  const checkPendingOrderForAddon = React.useCallback(
    async (item: AddonCatalogItem, orderId: string, options?: { silent?: boolean }) => {
      if (!orderId) return;
      if (!options?.silent) {
        setCheckingOrderCode(item.code);
        setPendingNoticeByCode((prev) => {
          const copy = { ...prev };
          delete copy[item.code];
          return copy;
        });
      }

      try {
        const res = await fetch('/api/payment/midtrans/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ orderId }),
        });
        const data = await res.json();
        const trxStatus = String(data?.transaction_status || '').toLowerCase();
        const fraudStatus = String(data?.fraud_status || '').toLowerCase();

        const isPaid =
          (trxStatus === 'settlement' || trxStatus === 'capture') &&
          fraudStatus !== 'deny' &&
          fraudStatus !== 'challenge';

        if (isPaid) {
          try {
            const rawUser =
              localStorage.getItem('centpos_user') ||
              localStorage.getItem('centpos_auth_user');
            const parsedUser = rawUser ? JSON.parse(rawUser) : null;
            const resolvedStoreCode =
              parsedUser?.store_id ||
              parsedUser?.storeId ||
              storeId ||
              'default-store';
            const ownerEmail = parsedUser?.email || '';
            const cmsMeta = cmsMap.get(item.code.toLowerCase());
            const billingType =
              (cmsMeta?.billing_type || item.billingType) === 'monthly'
                ? 'monthly'
                : 'permanent';

            await fetch('/api/payment/cms-client-addons', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                storeCode: resolvedStoreCode,
                storeName: settings?.storeName || 'Possify Store',
                ownerEmail,
                addonCode: item.code,
                addonName: cmsMeta?.name || item.title,
                billingType,
              }),
            });
          } catch {
            // tetap lanjut buka kunci lokal meski sync CMS gagal sementara
          }

          try {
            localStorage.removeItem(`centpos_pending_addon_${item.code}`);
            window.dispatchEvent(new Event('centpos:pending-addons-updated'));
          } catch {}

          const nextUnlocked = Array.from(
            new Set([...(settings?.unlockedFeatures || []), item.code])
          );
          await onSaveSettings({
            ...settings,
            ...(item.code === 'multi_tier_pricing' ? { enableMultiTierPricing: true } : {}),
            unlockedFeatures: nextUnlocked,
          });
          refreshClientAddons();
          return;
        }

        if (trxStatus === 'expire' || trxStatus === 'cancel' || trxStatus === 'deny') {
          try {
            localStorage.removeItem(`centpos_pending_addon_${item.code}`);
            window.dispatchEvent(new Event('centpos:pending-addons-updated'));
          } catch {}
          return;
        }

        if (!options?.silent) {
          setPendingNoticeByCode((prev) => ({
            ...prev,
            [item.code]: 'Pembayaran masih menunggu konfirmasi Midtrans. Coba sebentar lagi.',
          }));
        }
      } catch {
        if (!options?.silent) {
          setPendingNoticeByCode((prev) => ({
            ...prev,
            [item.code]: 'Gagal memeriksa status. Periksa koneksi internet Anda.',
          }));
        }
      } finally {
        if (!options?.silent) {
          setCheckingOrderCode(null);
        }
      }
    },
    [cmsMap, onSaveSettings, refreshClientAddons, settings, storeId]
  );

  // Auto-cek saat user kembali dari Midtrans Simulator / tab lain ke CentPOS
  useEffect(() => {
    const entries = Object.entries(pendingOrders).filter(
      ([code]) => !unlockedSet.has(code)
    );
    if (entries.length === 0) return;

    const runSilentCheckAll = () => {
      for (const [code, orderId] of entries) {
        const item = ADDON_CATALOG.find((a) => a.code === code);
        if (item && orderId) {
          void checkPendingOrderForAddon(item, orderId, { silent: true });
        }
      }
    };

    runSilentCheckAll();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        runSilentCheckAll();
      }
    };

    window.addEventListener('focus', runSilentCheckAll);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('focus', runSilentCheckAll);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [pendingOrders, unlockedSet, checkPendingOrderForAddon]);

  const isCatalogFeatureEnabled = React.useCallback(
    (code: string) => {
      if (!cmsCatalogLoaded) return true;
      const meta = cmsMap.get(code.toLowerCase());
      return Boolean(meta && isCmsFeatureActive(meta));
    },
    [cmsCatalogLoaded, cmsMap]
  );

  const isItemRelevant = (item: AddonCatalogItem) => {
    if (businessType === 'general') return true;
    if (unlockedSet.has(item.code)) return true; // Add-on yang sudah aktif tetap selalu tampil
    if (!item.relevantFor || item.relevantFor.length === 0) return true;
    return item.relevantFor.includes(businessType);
  };

  const hiddenIrrelevantCount = useMemo(
    () =>
      ADDON_CATALOG.filter(
        (item) => isCatalogFeatureEnabled(item.code) && !isItemRelevant(item)
      ).length,
    [businessType, unlockedSet, isCatalogFeatureEnabled]
  );

  const filteredAddons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ADDON_CATALOG.filter((item) => {
      if (!isCatalogFeatureEnabled(item.code)) return false;
      if (!showAllBusinesses && !isItemRelevant(item)) return false;
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedCategory, showAllBusinesses, businessType, unlockedSet, isCatalogFeatureEnabled]);

  const activeCount = ADDON_CATALOG.filter((a) => unlockedSet.has(a.code)).length;

  const clientAddonMap = useMemo(() => {
    const map = new Map<string, CentCmsClientAddonStatus>();
    for (const a of clientAddons) {
      map.set(a.addon_code.toLowerCase(), a);
    }
    return map;
  }, [clientAddons]);

  const myAddons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ADDON_CATALOG.filter((item) => {
      const owned = unlockedSet.has(item.code) || clientAddonMap.has(item.code.toLowerCase());
      if (!owned) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.code.toLowerCase().includes(q)
      );
    });
  }, [unlockedSet, clientAddonMap, searchQuery]);

  const monthlyOwnedItems = useMemo(() => {
    return myAddons.filter((item) => {
      const cmsStatus = clientAddonMap.get(item.code.toLowerCase());
      const cmsMeta = cmsMap.get(item.code.toLowerCase());
      const billing = cmsStatus?.billing_type || cmsMeta?.billing_type || item.billingType;
      return billing === 'monthly';
    });
  }, [myAddons, clientAddonMap, cmsMap]);

  const selectedRenewItems = useMemo<UpgradeBundleItem[]>(() => {
    const selectedSet = new Set(selectedRenewCodes);
    return monthlyOwnedItems
      .filter((item) => selectedSet.has(item.code))
      .map((item) => {
        const cmsMeta = cmsMap.get(item.code.toLowerCase());
        const price =
          cmsMeta && Number(cmsMeta.price) > 0 ? Number(cmsMeta.price) : item.defaultPrice;
        return {
          code: item.code,
          title: cmsMeta?.name || item.title,
          price,
          billingType: 'monthly' as const,
        };
      });
  }, [monthlyOwnedItems, selectedRenewCodes, cmsMap]);

  const selectedRenewTotal = useMemo(
    () => selectedRenewItems.reduce((sum, item) => sum + item.price, 0),
    [selectedRenewItems]
  );

  const toggleRenewCode = (code: string) => {
    setSelectedRenewCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  return (
    <div className="w-full max-w-6xl min-w-0 mx-auto p-3 sm:p-6 space-y-5 overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Sparkles className="w-6 h-6 text-emerald-600" />
            <span>Add-On &amp; Ekstensi Possify</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Aktifkan &amp; kelola fitur tambahan toko Anda ({activeCount} dari {ADDON_CATALOG.length} aktif).
          </p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari fitur add-on..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>
      </div>

      {/* View Switcher: Add-On Saya vs Katalog */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
          <button
            type="button"
            onClick={() => setViewTab('my_addons')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              viewTab === 'my_addons'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Add-On Saya ({myAddons.length})
          </button>
          <button
            type="button"
            onClick={() => setViewTab('catalog')}
            className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              viewTab === 'catalog'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-50'
            }`}
          >
            Katalog Add-On ({ADDON_CATALOG.length})
          </button>
        </div>

        {viewTab === 'my_addons' && monthlyOwnedItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                setSelectedRenewCodes(monthlyOwnedItems.map((i) => i.code))
              }
              className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-700"
            >
              Pilih Semua Bulanan ({monthlyOwnedItems.length})
            </button>
            {selectedRenewCodes.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedRenewCodes([])}
                className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 font-semibold text-slate-500"
              >
                Batal Pilih
              </button>
            )}
          </div>
        )}
      </div>

      {/* TAB: ADD-ON SAYA */}
      {viewTab === 'my_addons' && (
        <div className="space-y-4">
          {/* Action Bar Perpanjang Berbarengan */}
          {selectedRenewItems.length > 0 && (
            <div className="sticky top-3 z-20 p-4 rounded-2xl bg-slate-900 text-white shadow-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs">
                <div className="font-bold text-sm">
                  Perpanjang {selectedRenewItems.length} Add-On Sekaligus
                </div>
                <div className="text-slate-300 mt-0.5">
                  Total pembayaran (+30 hari masing-masing):{' '}
                  <b className="text-emerald-400">{formatCurrency(selectedRenewTotal)}</b>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setBundleRenewItems(selectedRenewItems)}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-slate-950 font-extrabold text-xs shrink-0 transition-colors"
              >
                Bayar &amp; Perpanjang ({selectedRenewItems.length})
              </button>
            </div>
          )}

          {myAddons.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-3">
              <p className="text-sm text-slate-500">
                Belum ada Add-On yang dibeli di toko ini.
              </p>
              <button
                type="button"
                onClick={() => setViewTab('catalog')}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                Lihat Katalog Add-On
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {myAddons.map((item) => {
                const Icon = item.icon;
                const cmsStatus = clientAddonMap.get(item.code.toLowerCase());
                const cmsMeta = cmsMap.get(item.code.toLowerCase());
                const isMonthly =
                  (cmsStatus?.billing_type || cmsMeta?.billing_type || item.billingType) ===
                  'monthly';
                const isExpired =
                  Boolean(cmsStatus?.requires_renewal) || cmsStatus?.status === 'expired';
                const isSuspended = cmsStatus?.status === 'suspended';
                const isChecked = selectedRenewCodes.includes(item.code);
                const unitPrice =
                  cmsMeta && Number(cmsMeta.price) > 0
                    ? Number(cmsMeta.price)
                    : item.defaultPrice;

                let statusBadge = 'Aktif Permanen';
                let badgeClass = 'bg-emerald-100 text-emerald-800';
                if (isSuspended) {
                  statusBadge = 'Dinonaktifkan Admin';
                  badgeClass = 'bg-rose-100 text-rose-800';
                } else if (isExpired) {
                  statusBadge = 'Expired — Perlu Perpanjang';
                  badgeClass = 'bg-amber-100 text-amber-900';
                } else if (isMonthly && cmsStatus?.expires_at) {
                  const expMs = new Date(cmsStatus.expires_at).getTime();
                  const daysLeft = Math.max(
                    0,
                    Math.ceil((expMs - nowMs) / (24 * 60 * 60 * 1000))
                  );
                  const dateText = new Date(cmsStatus.expires_at).toLocaleDateString('id-ID', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  });
                  statusBadge = `Bulanan • ${daysLeft} hari lagi (s/d ${dateText})`;
                  badgeClass =
                    daysLeft <= 7
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-indigo-100 text-indigo-800';
                } else if (isMonthly) {
                  statusBadge = 'Aktif (Bulanan)';
                  badgeClass = 'bg-indigo-100 text-indigo-800';
                }

                return (
                  <div
                    key={item.code}
                    className={`rounded-2xl border p-4 sm:p-5 bg-white space-y-3 shadow-xs ${
                      isExpired
                        ? 'border-amber-300 bg-amber-50/30'
                        : isChecked
                        ? 'border-emerald-500 ring-2 ring-emerald-500/20'
                        : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                            isExpired
                              ? 'bg-amber-500 text-white'
                              : 'bg-emerald-600 text-white'
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-bold text-sm text-slate-900 truncate">
                            {cmsMeta?.name || item.title}
                          </h3>
                          <span
                            className={`inline-block mt-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${badgeClass}`}
                          >
                            {statusBadge}
                          </span>
                        </div>
                      </div>

                      {isMonthly && (
                        <label className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0 select-none">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleRenewCode(item.code)}
                            className="w-4 h-4 accent-emerald-600 rounded"
                          />
                          <span>Perpanjang</span>
                        </label>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 leading-relaxed">
                      {cmsMeta?.description || item.description}
                    </p>

                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-700">
                      <b>Lokasi &amp; Cara Pakai:</b>{' '}
                      {ADDON_USAGE_HINTS[item.code] || 'Tersedia di menu utama aplikasi.'}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      {isMonthly ? (
                        <span className="text-xs font-bold text-slate-700">
                          Perpanjang: {formatCurrency(unitPrice)} / 30 hari
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-700">
                          Lisensi Permanen (Tanpa biaya bulanan)
                        </span>
                      )}

                      {!isExpired && !isSuspended && item.targetTab && (
                        <button
                          type="button"
                          onClick={() => onNavigateTab(item.targetTab!)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
                        >
                          <span>Buka Fitur</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {viewTab === 'catalog' && (
        <>

      {/* Banner Filter Jenis Usaha */}
      {businessType !== 'general' && hiddenIrrelevantCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-100 border border-slate-200 rounded-2xl px-4 py-3 text-xs">
          <span className="text-slate-600">
            Menampilkan Add-on yang relevan untuk <b>{businessTypeLabel}</b>
            {!showAllBusinesses ? ` (${hiddenIrrelevantCount} fitur non-relevan disembunyikan)` : ' (semua fitur ditampilkan)'}.
          </span>
          <button
            type="button"
            onClick={() => setShowAllBusinesses((prev) => !prev)}
            className="font-bold text-emerald-700 hover:text-emerald-800 underline self-start sm:self-auto shrink-0"
          >
            {showAllBusinesses ? 'Sembunyikan yang Tidak Relevan' : `Tampilkan Semua (${ADDON_CATALOG.length})`}
          </button>
        </div>
      )}

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'all' as const, label: `Semua (${ADDON_CATALOG.length})` },
          { id: 'finance_team' as const, label: 'Keuangan & Tim' },
          { id: 'resto_kitchen' as const, label: 'Resto, Dapur & Meja' },
          { id: 'sales_system' as const, label: 'Penjualan, Promo & Sistem' },
        ].map((cat) => (
          <button
            key={cat.id}
            onClick={() => setSelectedCategory(cat.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
              selectedCategory === cat.id
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Add-on Grid */}
      {filteredAddons.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-400">
          Tidak ada Add-on yang cocok dengan pencarian Anda.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredAddons.map((item) => {
            const Icon = item.icon;
            const isUnlocked = unlockedSet.has(item.code);
            const cmsMeta = cmsMap.get(item.code.toLowerCase());
            const displayTitle = cmsMeta?.name || item.title;
            const displayDesc = cmsMeta?.description || item.description;
            const price =
              cmsMeta && Number(cmsMeta.price) > 0 ? Number(cmsMeta.price) : item.defaultPrice;
            const billingLabel =
              (cmsMeta?.billing_type || item.billingType) === 'monthly' ? '/ bln' : 'sekali beli';

            return (
              <div
                key={item.code}
                className={`rounded-2xl border p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all ${
                  isUnlocked
                    ? 'bg-emerald-50/40 border-emerald-200 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300 shadow-xs'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isUnlocked
                          ? 'bg-emerald-600 text-white'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>

                    {isUnlocked ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-extrabold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>AKTIF</span>
                      </span>
                    ) : (
                      <div className="text-right">
                        <div className="text-sm font-extrabold text-slate-900">
                          {formatCurrency(price)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-semibold">{billingLabel}</div>
                      </div>
                    )}
                  </div>

                  <div>
                    <h3 className="font-bold text-sm text-slate-900">{displayTitle}</h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">{displayDesc}</p>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100">
                  {isUnlocked ? (
                    item.targetTab ? (
                      <button
                        type="button"
                        onClick={() => onNavigateTab(item.targetTab!)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors"
                      >
                        <span>Buka Fitur</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <div className="text-center text-xs font-bold text-emerald-700 py-1.5">
                        Sudah Aktif di Toko Ini
                      </div>
                    )
                  ) : (
                    <div className="space-y-2">
                      {pendingOrders[item.code] && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-[11px]">
                          <div className="flex items-start gap-1.5 text-amber-900">
                            <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                            <div className="leading-snug">
                              <div className="font-bold">Menunggu Verifikasi Pembayaran</div>
                              <p className="text-[10px] text-amber-700">
                                {pendingNoticeByCode[item.code] ||
                                  'Sudah bayar di Midtrans? Klik tombol di bawah untuk aktivasi.'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={checkingOrderCode === item.code}
                            onClick={() =>
                              void checkPendingOrderForAddon(item, pendingOrders[item.code])
                            }
                            className="w-full py-1.5 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-60 text-white font-bold text-[11px] inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            {checkingOrderCode === item.code ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Memeriksa Status...</span>
                              </>
                            ) : (
                              <>
                                <RefreshCw className="w-3 h-3" />
                                <span>Cek Status Pembayaran</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => setUpgradeTarget(item)}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                        <span>Aktifkan Add-On</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {upgradeTarget && (
        <UpgradeModal
          isOpen={Boolean(upgradeTarget)}
          onClose={() => setUpgradeTarget(null)}
          featureCode={upgradeTarget.code}
          featureTitle={upgradeTarget.title}
          featureDescription={upgradeTarget.description}
          featureBenefits={upgradeTarget.benefits}
          settings={settings}
          onUnlock={() => {
            const nextUnlocked = Array.from(
              new Set([...(settings.unlockedFeatures || []), upgradeTarget.code])
            );
            onSaveSettings({
              ...settings,
              ...(upgradeTarget.code === 'multi_tier_pricing'
                ? { enableMultiTierPricing: true }
                : {}),
              unlockedFeatures: nextUnlocked,
            });
            refreshClientAddons();
            setUpgradeTarget(null);
          }}
        />
      )}

      {bundleRenewItems && bundleRenewItems.length > 0 && (
        <UpgradeModal
          isOpen={Boolean(bundleRenewItems)}
          onClose={() => setBundleRenewItems(null)}
          bundleItems={bundleRenewItems}
          settings={settings}
          onUnlock={() => {
            const renewedCodes = bundleRenewItems.map((i) => i.code);
            const nextUnlocked = Array.from(
              new Set([...(settings.unlockedFeatures || []), ...renewedCodes])
            );
            onSaveSettings({
              ...settings,
              ...(renewedCodes.includes('multi_tier_pricing')
                ? { enableMultiTierPricing: true }
                : {}),
              unlockedFeatures: nextUnlocked,
            });
            setSelectedRenewCodes([]);
            setBundleRenewItems(null);
            refreshClientAddons();
          }}
        />
      )}
    </div>
  );
};
