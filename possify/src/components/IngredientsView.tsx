'use client';

import React, { useState } from 'react';
import {
  ChefHat,
  Plus,
  Search,
  Edit3,
  Trash2,
  AlertTriangle,
  Lock,
  Sparkles,
  Scale,
  ArrowUpCircle,
  Sliders,
  X,
  Check,
  PackageCheck,
  WifiOff,
} from 'lucide-react';
import { Ingredient, StoreSettings } from '../types/pos';
import { formatCurrency } from '../utils/format';
import { UpgradeModal } from './UpgradeModal';
import { useDialog } from './DialogProvider';

interface IngredientsViewProps {
  ingredients: Ingredient[];
  onAddIngredient: (ing: Omit<Ingredient, 'id'>) => void;
  onUpdateIngredient: (ing: Ingredient) => void;
  onDeleteIngredient: (id: string) => void;
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void;
  isOffline?: boolean;
}

export const IngredientsView: React.FC<IngredientsViewProps> = ({
  ingredients,
  onAddIngredient,
  onUpdateIngredient,
  onDeleteIngredient,
  settings,
  onSaveSettings,
  isOffline = false,
}) => {
  const { showConfirm, showAlert } = useDialog();
  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  React.useEffect(() => {
    const handleOnline = () => setIsDeviceOnline(true);
    const handleOffline = () => setIsDeviceOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const isOfflineMode = Boolean(isOffline || !isDeviceOnline);
  const isUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('raw_material_management')
  );

  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [search, setSearch] = useState('');

  // Modal Tambah/Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingIng, setEditingIng] = useState<Ingredient | null>(null);
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('kg');
  const [stock, setStock] = useState<number | ''>(0);
  const [minStock, setMinStock] = useState<number | ''>(5);
  const [costPerUnit, setCostPerUnit] = useState<number | ''>(0);
  const [usePackCalc, setUsePackCalc] = useState<boolean>(false);
  const [packSize, setPackSize] = useState<number | ''>(1000);
  const [packPrice, setPackPrice] = useState<number | ''>(0);

  // Modal Stok Masuk / Opname
  const [adjustTarget, setAdjustTarget] = useState<Ingredient | null>(null);
  const [adjustMode, setAdjustMode] = useState<'in' | 'opname'>('in');
  const [adjustValue, setAdjustValue] = useState<number | ''>(0);

  const handleUnlockModule = () => {
    const unlocked = Array.from(
      new Set([...(settings.unlockedFeatures || []), 'raw_material_management'])
    );
    onSaveSettings({
      ...settings,
      unlockedFeatures: unlocked,
    });
  };

  const openAddModal = () => {
    if (isOfflineMode) {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Penambahan bahan baku dinonaktifkan saat offline agar tidak terjadi konflik data cloud. Silakan sambungkan kembali internet untuk menambah bahan baku.',
        variant: 'warning',
      });
      return;
    }
    setEditingIng(null);
    setName('');
    setUnit('kg');
    setStock(0);
    setMinStock(5);
    setCostPerUnit(0);
    setUsePackCalc(false);
    setPackSize(1000);
    setPackPrice(0);
    setIsModalOpen(true);
  };

  const openEditModal = (ing: Ingredient) => {
    if (isOfflineMode) {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Pengeditan bahan baku dinonaktifkan saat offline agar tidak terjadi konflik data cloud. Silakan sambungkan kembali internet untuk mengedit bahan.',
        variant: 'warning',
      });
      return;
    }
    setEditingIng(ing);
    setName(ing.name);
    setUnit(ing.unit);
    setStock(ing.stock);
    setMinStock(ing.minStock);
    setCostPerUnit(ing.costPerUnit);
    setUsePackCalc(false);
    setPackSize(1000);
    setPackPrice(Math.round((ing.costPerUnit || 0) * 1000));
    setIsModalOpen(true);
  };

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (isOfflineMode) {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Penyimpanan bahan baku memerlukan koneksi internet aktif.',
        variant: 'warning',
      });
      return;
    }
    if (!name.trim()) return;

    if (editingIng) {
      onUpdateIngredient({
        ...editingIng,
        name: name.trim(),
        unit,
        stock: Number(stock) || 0,
        minStock: Number(minStock) || 0,
        costPerUnit: Number(costPerUnit) || 0,
        updatedAt: new Date().toISOString(),
      });
    } else {
      onAddIngredient({
        name: name.trim(),
        unit,
        stock: Number(stock) || 0,
        minStock: Number(minStock) || 0,
        costPerUnit: Number(costPerUnit) || 0,
        updatedAt: new Date().toISOString(),
      });
    }
    setIsModalOpen(false);
  };

  const openAdjustModal = (ing: Ingredient, mode: 'in' | 'opname') => {
    if (isOfflineMode) {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Penyesuaian stok bahan baku dinonaktifkan saat offline agar tidak terjadi konflik data cloud.',
        variant: 'warning',
      });
      return;
    }
    setAdjustTarget(ing);
    setAdjustMode(mode);
    setAdjustValue(mode === 'in' ? 5 : ing.stock);
  };

  const handleConfirmAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    if (isOfflineMode) {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Penyesuaian stok bahan baku dinonaktifkan saat offline.',
        variant: 'warning',
      });
      return;
    }
    if (!adjustTarget) return;
    const val = Number(adjustValue);
    if (isNaN(val) || val < 0) return;

    const newStock =
      adjustMode === 'in'
        ? Number((adjustTarget.stock + val).toFixed(3))
        : Number(val.toFixed(3));

    onUpdateIngredient({
      ...adjustTarget,
      stock: newStock,
      updatedAt: new Date().toISOString(),
    });
    setAdjustTarget(null);
  };

  const formatQty = (n: number) =>
    Number(n.toFixed(3)).toLocaleString('id-ID');

  const lowStockCount = ingredients.filter((i) => i.stock <= i.minStock).length;
  const totalAssetValue = ingredients.reduce(
    (sum, i) => sum + i.stock * i.costPerUnit,
    0
  );

  const filtered = ingredients.filter((i) =>
    i.name.toLowerCase().includes(search.toLowerCase())
  );

  // Paywall View jika add-on belum dibeli
  if (!isUnlocked) {
    return (
      <div className="w-full max-w-4xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 box-border">
        <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="bg-gradient-to-br from-emerald-700 via-teal-700 to-emerald-900 p-6 sm:p-8 text-white text-center space-y-3">
            <div className="w-14 h-14 bg-white/15 backdrop-blur-md rounded-2xl mx-auto flex items-center justify-center border border-white/20">
              <ChefHat className="w-8 h-8 text-amber-300" />
            </div>
            <div className="inline-flex items-center gap-1.5 bg-amber-400/20 text-amber-200 text-[11px] font-bold px-3 py-1 rounded-full border border-amber-300/30 uppercase tracking-wider">
              <Lock className="w-3 h-3" />
              <span>Modul Add-On Rumah Makan &amp; Kafe</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold">
              Manajemen Bahan Baku &amp; Resep Dapur
            </h2>
            <p className="text-emerald-100 text-xs sm:text-sm max-w-xl mx-auto leading-relaxed">
              Kelola stok bahan mentah (kg, gram, liter, pcs), atur konversi resep menu (misal 1 Bakul Nasi = 0,4 kg Beras), dan gunakan timbangan desimal di kasir.
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              {[
                {
                  icon: Scale,
                  title: 'Dukungan Timbangan Desimal (kg)',
                  desc: 'Kasir bisa input berat timbangan langsung (misal 1,5 kg Ikan Kakap atau 0,8 kg Udang).',
                },
                {
                  icon: ChefHat,
                  title: 'Potong Stok Dapur Otomatis',
                  desc: 'Satu bahan baku (misal Ikan Gerong) bisa dipakai di banyak varian menu masakan sekaligus.',
                },
                {
                  icon: PackageCheck,
                  title: 'Konversi Satuan (Bakul → kg)',
                  desc: 'Jual menu dalam porsi/bakul, sistem otomatis memotong stok beras atau bahan dalam kg/gram.',
                },
                {
                  icon: Sliders,
                  title: 'Belanja Masuk & Stock Opname',
                  desc: 'Catat stok belanja dapur, peringatan bahan menipis, serta penyesuaian penyusutan fisik.',
                },
              ].map((item, idx) => (
                <div
                  key={idx}
                  className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-start gap-3"
                >
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                    <item.icon className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-slate-900">{item.title}</h4>
                    <p className="text-slate-500 text-[11px] mt-0.5 leading-relaxed">
                      {item.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => setIsUpgradeModalOpen(true)}
                className="px-6 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 active:scale-98 text-white rounded-2xl text-sm font-bold shadow-md transition-all inline-flex items-center gap-2"
              >
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>Beli &amp; Aktifkan Modul Bahan Baku</span>
              </button>
            </div>
          </div>
        </div>

        <UpgradeModal
          isOpen={isUpgradeModalOpen}
          onClose={() => setIsUpgradeModalOpen(false)}
          onUnlock={handleUnlockModule}
          settings={settings}
          storeName={settings?.storeName}
          featureCode="raw_material_management"
          featureTitle="Manajemen Bahan Baku & Resep"
          featureDescription="Kelola stok bahan dapur (kg/gram/liter), resep menu, konversi satuan, dan timbangan desimal di kasir."
          featureBenefits={[
            'Stok bahan dapur (ikan, beras, daging, bumbu) terpotong otomatis saat checkout',
            'Mendukung input qty desimal / timbangan (contoh: 1,5 kg) di layar kasir',
            'Konversi satuan jual ke bahan baku (contoh: 1 Bakul Nasi = 0,4 kg Beras)',
            'Satu bahan baku dapat dihubungkan ke banyak varian menu masakan',
            'Fitur Stok Masuk (Belanja) & Stock Opname penyusutan fisik',
            'Notifikasi otomatis saat stok bahan dapur mulai menipis',
          ]}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl min-w-0 mx-auto p-3 sm:p-6 space-y-5 box-border">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <ChefHat className="w-6 h-6 text-emerald-600" />
            <span>Manajemen Bahan Baku Dapur</span>
            <span className="inline-flex items-center gap-1 bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full border border-emerald-200">
              <Check className="w-3 h-3" />
              AKTIF
            </span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Stok bahan baku di bawah ini akan otomatis terpotong setiap kali menu masakan terjual di kasir.
          </p>
        </div>

        <button
          onClick={openAddModal}
          disabled={isOfflineMode}
          title={isOfflineMode ? 'Penambahan bahan baku memerlukan koneksi internet' : 'Tambah Bahan Baku'}
          className={`px-4 py-2.5 rounded-xl text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-1.5 shrink-0 ${
            isOfflineMode
              ? 'bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300'
              : 'bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Bahan Baku</span>
        </button>
      </div>

      {/* Offline Alert Banner */}
      {isOfflineMode && (
        <div className="flex items-center gap-2.5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl sm:rounded-2xl text-amber-900 text-xs font-medium">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <div className="flex-1 leading-snug">
            <span>
              <b>Mode Offline Aktif:</b> Penambahan, pengeditan, dan penyesuaian stok bahan baku dinonaktifkan sementara untuk menjaga integritas data cloud. Bahan baku tetap otomatis terpotong di perangkat saat kasir melayani pesanan resep.
            </span>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs text-slate-500 font-medium">Total Jenis Bahan</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {ingredients.length} <span className="text-xs font-normal text-slate-500">item</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs text-slate-500 font-medium">Stok Menipis / Perlu Belanja</span>
          <div className={`text-2xl font-extrabold mt-1 ${lowStockCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
            {lowStockCount} <span className="text-xs font-normal text-slate-500">bahan</span>
          </div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs">
          <span className="text-xs text-slate-500 font-medium">Estimasi Nilai Stok Dapur</span>
          <div className="text-2xl font-extrabold text-slate-900 mt-1">
            {formatCurrency(totalAssetValue)}
          </div>
        </div>
      </div>

      {/* Search & Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Cari bahan baku (ikan, beras, ayam...)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-xl text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
            />
          </div>
        </div>

        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
              <tr>
                <th className="px-4 py-3">Nama Bahan Baku</th>
                <th className="px-4 py-3">Sisa Stok</th>
                <th className="px-4 py-3">Batas Min.</th>
                <th className="px-4 py-3">Modal / Satuan</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Aksi Cepat</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                    Belum ada bahan baku yang cocok dengan pencarian.
                  </td>
                </tr>
              ) : (
                filtered.map((ing) => {
                  const isLow = ing.stock <= ing.minStock;
                  return (
                    <tr key={ing.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 font-bold text-slate-900">{ing.name}</td>
                      <td className="px-4 py-3 font-bold text-sm text-slate-900">
                        {formatQty(ing.stock)}{' '}
                        <span className="text-xs font-normal text-slate-500">{ing.unit}</span>
                      </td>
                      <td className="px-4 py-3 text-slate-500">
                        {formatQty(ing.minStock)} {ing.unit}
                      </td>
                      <td className="px-4 py-3 text-slate-700 font-medium">
                        {formatCurrency(ing.costPerUnit)} / {ing.unit}
                      </td>
                      <td className="px-4 py-3">
                        {isLow ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                            <AlertTriangle className="w-3 h-3" />
                            Menipis
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700">
                            Aman
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => openAdjustModal(ing, 'in')}
                            disabled={isOfflineMode}
                            className={`px-2.5 py-1 border rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                              isOfflineMode
                                ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400 border-slate-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200'
                            }`}
                            title={isOfflineMode ? 'Memerlukan koneksi internet' : 'Tambah stok belanja'}
                          >
                            <ArrowUpCircle className="w-3.5 h-3.5" />
                            Belanja
                          </button>
                          <button
                            onClick={() => openAdjustModal(ing, 'opname')}
                            disabled={isOfflineMode}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors ${
                              isOfflineMode
                                ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400'
                                : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                            }`}
                            title={isOfflineMode ? 'Memerlukan koneksi internet' : 'Sesuaikan stok fisik (Stock Opname)'}
                          >
                            <Sliders className="w-3.5 h-3.5" />
                            Opname
                          </button>
                          <button
                            onClick={() => openEditModal(ing)}
                            disabled={isOfflineMode}
                            className={`p-1.5 rounded-lg transition-colors ${
                              isOfflineMode
                                ? 'opacity-40 cursor-not-allowed text-slate-300'
                                : 'text-slate-500 hover:text-indigo-600 hover:bg-indigo-50'
                            }`}
                            title={isOfflineMode ? 'Memerlukan koneksi internet' : 'Edit bahan'}
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            onClick={async () => {
                              if (isOfflineMode) {
                                void showAlert({
                                  title: 'Mode Offline Aktif',
                                  message: 'Penghapusan bahan baku dinonaktifkan saat offline.',
                                  variant: 'warning',
                                });
                                return;
                              }
                              const ok = await showConfirm({
                                title: 'Hapus Bahan Baku?',
                                message: `Yakin ingin menghapus bahan "${ing.name}"?`,
                                confirmText: 'Hapus',
                                cancelText: 'Batal',
                                variant: 'danger',
                              });
                              if (ok) {
                                onDeleteIngredient(ing.id);
                              }
                            }}
                            disabled={isOfflineMode}
                            className={`p-1.5 rounded-lg transition-colors ${
                              isOfflineMode
                                ? 'opacity-40 cursor-not-allowed text-slate-300'
                                : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                            }`}
                            title={isOfflineMode ? 'Memerlukan koneksi internet' : 'Hapus bahan'}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Tambah / Edit Bahan Baku */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">
                {editingIng ? 'Edit Bahan Baku' : 'Tambah Bahan Baku Baru'}
              </h3>
              <button onClick={() => setIsModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="p-5 space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Nama Bahan *</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Ikan Gerong, Beras, Cumi"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Satuan *</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  >
                    <option value="kg">Kilogram (kg)</option>
                    <option value="gram">Gram (gr)</option>
                    <option value="liter">Liter (L)</option>
                    <option value="ml">Mililiter (ml)</option>
                    <option value="pcs">Pcs / Buah / Ekor</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Stok Saat Ini</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0"
                    value={stock}
                    onChange={(e) => setStock(e.target.value === '' ? '' : Number(e.target.value))}
                    onFocus={(e) => e.target.select()}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Batas Minimum</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="0"
                    value={minStock}
                    onChange={(e) => setMinStock(e.target.value === '' ? '' : Number(e.target.value))}
                    onFocus={(e) => e.target.select()}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-semibold text-slate-700">Harga Beli / {unit}</label>
                    <button
                      type="button"
                      onClick={() => {
                        setUsePackCalc((prev) => {
                          const next = !prev;
                          const numCost = Number(costPerUnit) || 0;
                          const numSize = Number(packSize) || 0;
                          if (next && (Number(packPrice) || 0) === 0 && numCost > 0 && numSize > 0) {
                            setPackPrice(Math.round(numCost * numSize));
                          }
                          return next;
                        });
                      }}
                      className="text-[10px] font-bold text-emerald-700 hover:underline"
                    >
                      {usePackCalc ? 'Input Manual' : 'Hitung Kemasan'}
                    </button>
                  </div>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0"
                    value={costPerUnit}
                    readOnly={usePackCalc}
                    onChange={(e) => setCostPerUnit(e.target.value === '' ? '' : Number(e.target.value))}
                    onFocus={(e) => e.target.select()}
                    className={`w-full px-3 py-2 border border-slate-300 rounded-xl text-sm ${
                      usePackCalc ? 'bg-slate-50 font-bold text-emerald-700' : ''
                    }`}
                  />
                </div>
              </div>

              {usePackCalc && (
                <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                  <div className="text-[11px] font-bold text-emerald-900">
                    Konversi Harga Kemasan &rarr; per 1 {unit}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Isi / Berat Kemasan ({unit})
                      </label>
                      <input
                        type="number"
                        min="0.01"
                        step="any"
                        placeholder="1000"
                        value={packSize}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setPackSize('');
                            return;
                          }
                          const nextSize = Number(raw) || 0;
                          setPackSize(nextSize);
                          if (nextSize > 0) {
                            setCostPerUnit(Math.round(((Number(packPrice) || 0) / nextSize) * 100) / 100);
                          }
                        }}
                        onFocus={(e) => e.target.select()}
                        className="w-full px-2.5 py-1.5 border border-emerald-300 bg-white rounded-lg text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-0.5">
                        Harga Beli Kemasan (Rp)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="100"
                        placeholder="0"
                        value={packPrice}
                        onChange={(e) => {
                          const raw = e.target.value;
                          if (raw === '') {
                            setPackPrice('');
                            setCostPerUnit(0);
                            return;
                          }
                          const nextPrice = Number(raw) || 0;
                          setPackPrice(nextPrice);
                          const numSize = Number(packSize) || 0;
                          if (numSize > 0) {
                            setCostPerUnit(Math.round((nextPrice / numSize) * 100) / 100);
                          }
                        }}
                        onFocus={(e) => e.target.select()}
                        className="w-full px-2.5 py-1.5 border border-emerald-300 bg-white rounded-lg text-xs"
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-emerald-800">
                    Otomatis: {formatCurrency(Number(packPrice) || 0)} &divide; {Number(packSize) || 0} {unit} ={' '}
                    <b>{formatCurrency(Number(costPerUnit) || 0)} / {unit}</b>
                  </p>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  Simpan Bahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Belanja / Stock Opname */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-sm w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">
                {adjustMode === 'in' ? 'Tambah Stok Belanja' : 'Stock Opname (Penyesuaian Fisik)'}
              </h3>
              <button onClick={() => setAdjustTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmAdjust} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <div className="font-bold text-slate-900 text-sm">{adjustTarget.name}</div>
                <div className="text-slate-500 mt-0.5">
                  Stok di sistem saat ini: <b>{formatQty(adjustTarget.stock)} {adjustTarget.unit}</b>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  {adjustMode === 'in'
                    ? `Jumlah Tambahan (${adjustTarget.unit})`
                    : `Jumlah Sisa Fisik Sebenarnya (${adjustTarget.unit})`}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  placeholder="0"
                  value={adjustValue}
                  onChange={(e) => setAdjustValue(e.target.value === '' ? '' : Number(e.target.value))}
                  onFocus={(e) => e.target.select()}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm font-bold text-emerald-700"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  Simpan Perubahan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
