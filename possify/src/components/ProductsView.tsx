'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { 
  Plus, 
  Search, 
  Edit3, 
  Trash2, 
  AlertTriangle, 
  Package, 
  Barcode,
  LayoutGrid,
  List,
  Lock,
  ChefHat,
  WifiOff,
  ImagePlus,
  X
} from 'lucide-react';
import { Product, Category, StoreSettings, Ingredient, ProductRecipeItem } from '../types/pos';
import { formatCurrency } from '../utils/format';
import { compressImageFileToDataUrl } from '../lib/imageUtils';
import { UpgradeModal } from './UpgradeModal';
import { CategoryFilterBar } from './CategoryFilterBar';
import { useDialog } from './DialogProvider';

interface ProductsViewProps {
  products: Product[];
  ingredients?: Ingredient[];
  onAddProduct: (product: Product) => void;
  onUpdateProduct: (product: Product) => void;
  onDeleteProduct: (id: string) => void;
  settings?: StoreSettings;
  onSaveSettings?: (settings: StoreSettings) => void;
  isOffline?: boolean;
  isOwner?: boolean;
}

export const ProductsView: React.FC<ProductsViewProps> = ({
  products,
  ingredients = [],
  onAddProduct,
  onUpdateProduct,
  onDeleteProduct,
  settings,
  onSaveSettings,
  isOffline = false,
  isOwner = true,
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
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category>('Semua');
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const [upgradeFeatureCode, setUpgradeFeatureCode] = useState<
    'multi_tier_pricing' | 'raw_material_management' | 'custom_categories'
  >('multi_tier_pricing');

  const isRawMaterialUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('raw_material_management')
  );
  const isCustomCategoryUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('custom_categories')
  );

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');

  // Form State
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Category>('Makanan');
  const [barcode, setBarcode] = useState('');
  const [buyPrice, setBuyPrice] = useState<number | ''>('');
  const [sellPrice, setSellPrice] = useState<number | ''>('');
  const [agentPrice, setAgentPrice] = useState<number | undefined>(undefined);
  const [memberPrice, setMemberPrice] = useState<number | undefined>(undefined);
  const [stock, setStock] = useState<number | ''>(10);
  const [unit, setUnit] = useState('pcs');
  const [itemType, setItemType] = useState<'retail' | 'recipe'>('retail');
  const [recipe, setRecipe] = useState<ProductRecipeItem[]>([]);
  const [showHppCalc, setShowHppCalc] = useState(true);
  const [overheadPct, setOverheadPct] = useState<number>(10);
  const [labourPct, setLabourPct] = useState<number>(30);
  const [costProfitPct, setCostProfitPct] = useState<number>(30);
  const [salesProfitPct, setSalesProfitPct] = useState<number>(30);
  const [image, setImage] = useState('');
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);

  const defaultCategories = ['Makanan', 'Minuman', 'Snack', 'Sembako', 'Lainnya'];
  const selectableCategories = Array.from(
    new Set([...defaultCategories, ...(settings?.customCategories || [])])
  );
  const categories: Category[] = useMemo(() => {
    const used = new Set(products.map((p) => p.category).filter(Boolean));
    const ordered = Array.from(
      new Set([...defaultCategories, ...(settings?.customCategories || []), ...Array.from(used)])
    ).filter((cat) => used.has(cat));
    return ['Semua', ...ordered];
  }, [products, settings?.customCategories]);

  useEffect(() => {
    if (selectedCategory !== 'Semua' && !categories.includes(selectedCategory)) {
      setSelectedCategory('Semua');
    }
  }, [categories, selectedCategory]);

  const handleSaveNewCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) return;
    if (settings && onSaveSettings) {
      const nextCustom = Array.from(
        new Set([...(settings.customCategories || []), trimmed])
      );
      onSaveSettings({ ...settings, customCategories: nextCustom });
    }
    setCategory(trimmed);
    setNewCategoryName('');
    setIsAddingCategory(false);
  };

  const getDisplayStock = (item: Product): { value: number; label: string } => {
    if (item.itemType === 'recipe') {
      if (item.recipe && item.recipe.length > 0 && ingredients.length > 0) {
        const capacities = item.recipe.map((r) => {
          const ing = ingredients.find((i) => i.id === r.ingredientId);
          if (!ing || r.amount <= 0) return 0;
          return Math.floor((ing.stock / r.amount) * 100) / 100;
        });
        const minCap = Math.min(...capacities);
        return { value: minCap, label: `${minCap} ${item.unit}` };
      }
      return { value: 999, label: 'Tersedia (Resep)' };
    }
    return { value: item.stock, label: `${item.stock} ${item.unit}` };
  };

  const filtered = products.filter((p) => {
    const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
    const matchSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.barcode.includes(search);
    return matchCat && matchSearch;
  });

  const generateUniqueBarcode = (prefix: string) => {
    let candidate = '';
    do {
      const rand = Math.floor(10 + Math.random() * 90);
      candidate = `${prefix}${Date.now().toString().slice(-6)}${rand}`;
    } while (products.some((p) => p.barcode.toLowerCase() === candidate.toLowerCase()));
    return candidate;
  };

  const handleOpenAdd = () => {
    if (isOfflineMode) {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Penambahan produk dinonaktifkan saat offline agar tidak terjadi konflik data cloud. Silakan sambungkan kembali internet untuk mengelola katalog produk.',
        variant: 'warning',
      });
      return;
    }
    setEditingProduct(null);
    setName('');
    setCategory('Makanan');
    setBarcode('');
    setBarcodeError(null);
    setNameError(null);
    setBuyPrice('');
    setSellPrice('');
    setAgentPrice(undefined);
    setMemberPrice(undefined);
    setStock(10);
    setUnit('pcs');
    setItemType('retail');
    setRecipe([]);
    setOverheadPct(10);
    setLabourPct(30);
    setCostProfitPct(30);
    setSalesProfitPct(30);
    setImage('');
    setImageError(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (p: Product) => {
    if (isOfflineMode) {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Pengeditan produk dinonaktifkan saat offline agar tidak terjadi konflik data cloud. Silakan sambungkan kembali internet untuk mengedit produk.',
        variant: 'warning',
      });
      return;
    }
    setEditingProduct(p);
    setName(p.name);
    setCategory(p.category);
    setBarcode(p.barcode);
    setBarcodeError(null);
    setNameError(null);
    setBuyPrice(p.buyPrice);
    setSellPrice(p.sellPrice);
    setAgentPrice(p.agentPrice);
    setMemberPrice(p.memberPrice);
    setStock(p.stock);
    setUnit(p.unit);
    setItemType(p.itemType || 'retail');
    setRecipe(p.recipe || []);
    setOverheadPct(10);
    setLabourPct(30);
    setCostProfitPct(30);
    setSalesProfitPct(30);
    setImage(p.image || '');
    setImageError(null);
    setIsModalOpen(true);
  };

  const handleSelectImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsCompressingImage(true);
    setImageError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, 400, 0.78);
      setImage(compressed);
    } catch (err: any) {
      setImageError(err?.message || 'Gagal memproses foto produk.');
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (isOfflineMode) {
      void showAlert({
        title: 'Mode Offline Aktif',
        message: 'Penyimpanan data produk memerlukan koneksi internet aktif.',
        variant: 'warning',
      });
      return;
    }
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setBarcodeError(null);
    setNameError(null);

    const duplicateName = products.find(
      (p) =>
        p.id !== editingProduct?.id &&
        p.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (duplicateName) {
      setNameError(`Nama "${trimmedName}" sudah ada. Gunakan nama produk/menu yang berbeda.`);
      return;
    }

    const trimmedBarcode = barcode.trim();
    if (itemType === 'retail' && trimmedBarcode !== '') {
      const duplicate = products.find(
        (p) =>
          p.id !== editingProduct?.id &&
          p.barcode.trim().toLowerCase() === trimmedBarcode.toLowerCase()
      );
      if (duplicate) {
        setBarcodeError(`Kode barcode "${trimmedBarcode}" sudah dipakai oleh produk "${duplicate.name}".`);
        return;
      }
    }

    const finalBarcode =
      itemType === 'recipe'
        ? editingProduct?.barcode || generateUniqueBarcode('MENU-')
        : trimmedBarcode || generateUniqueBarcode('899');

    const finalBuyPrice = buyPrice === '' ? 0 : Math.max(0, Number(buyPrice));
    const finalSellPrice = sellPrice === '' ? 0 : Math.max(0, Number(sellPrice));
    const finalStock = stock === '' ? 0 : Math.max(0, Number(stock));
    const finalAgent = agentPrice && agentPrice > 0 ? agentPrice : undefined;
    const finalMember = memberPrice && memberPrice > 0 ? memberPrice : undefined;

    if (editingProduct) {
      onUpdateProduct({
        ...editingProduct,
        name: name.trim(),
        category,
        barcode: finalBarcode,
        buyPrice: finalBuyPrice,
        sellPrice: finalSellPrice,
        agentPrice: finalAgent,
        memberPrice: finalMember,
        stock: itemType === 'recipe' ? 999 : finalStock,
        unit: unit.trim() || 'pcs',
        itemType,
        recipe: itemType === 'recipe' ? recipe.filter((r) => r.ingredientId && r.amount > 0) : undefined,
        image: image.trim() || undefined,
      });
    } else {
      const colors = [
        'bg-amber-500',
        'bg-emerald-500',
        'bg-cyan-500',
        'bg-orange-500',
        'bg-red-500',
        'bg-yellow-500',
        'bg-rose-500',
        'bg-stone-500',
      ];
      const randomColor = colors[Math.floor(Math.random() * colors.length)];
      onAddProduct({
        id: `prd-${Date.now()}`,
        name: name.trim(),
        category,
        barcode: finalBarcode,
        buyPrice: finalBuyPrice,
        sellPrice: finalSellPrice,
        agentPrice: finalAgent,
        memberPrice: finalMember,
        stock: itemType === 'recipe' ? 999 : finalStock,
        unit: unit.trim() || 'pcs',
        itemType,
        recipe: itemType === 'recipe' ? recipe.filter((r) => r.ingredientId && r.amount > 0) : undefined,
        image: image.trim() || undefined,
        color: randomColor,
      });
    }

    setIsModalOpen(false);
  };

  return (
    <div className="w-full max-w-7xl mx-auto p-3 sm:p-6 lg:p-8 space-y-3 sm:space-y-5 overflow-x-hidden">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white p-3.5 sm:p-6 rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs">
        <div>
          <h2 className="text-base sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <Package className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-600 shrink-0" />
            <span>Manajemen Produk &amp; Stok</span>
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
            Kelola katalog harga, barcode SKU, dan jumlah stok barang di toko
          </p>
        </div>

        <button
          onClick={handleOpenAdd}
          disabled={isOfflineMode}
          title={isOfflineMode ? 'Penambahan produk memerlukan koneksi internet' : 'Tambah Produk Baru'}
          className={`w-full sm:w-auto flex items-center justify-center gap-2 px-3.5 py-2 sm:px-4 sm:py-2.5 rounded-xl text-xs sm:text-sm font-bold shadow-xs transition-all shrink-0 ${
            isOfflineMode
              ? 'bg-slate-200 text-slate-400 cursor-not-allowed border border-slate-300'
              : 'bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white'
          }`}
        >
          <Plus className="w-4 h-4" />
          <span>Tambah Produk Baru</span>
        </button>
      </div>

      {/* Offline Alert Banner */}
      {isOfflineMode && (
        <div className="flex items-center gap-2.5 p-3.5 bg-amber-50 border border-amber-200 rounded-xl sm:rounded-2xl text-amber-900 text-xs font-medium">
          <WifiOff className="w-4 h-4 text-amber-600 shrink-0" />
          <div className="flex-1 leading-snug">
            <span>
              <b>Mode Offline Aktif:</b> Penambahan, pengeditan, dan penghapusan produk dinonaktifkan sementara untuk menjaga integritas data cloud. Anda tetap dapat melayani transaksi penjualan di kasir seperti biasa.
            </span>
          </div>
        </div>
      )}

      {/* Filter and Search */}
      <div className="space-y-2.5">
        {/* Search Bar */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Cari berdasarkan nama atau kode barcode..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 shadow-xs"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs p-1"
            >
              ✕
            </button>
          )}
        </div>

        {/* Categories Bar & View Mode Toggle */}
        <div className="flex items-center justify-between gap-2 w-full max-w-full overflow-hidden">
          <div className="flex-1 min-w-0">
            <CategoryFilterBar
              categories={categories}
              selectedCategory={selectedCategory}
              onSelectCategory={(cat) => setSelectedCategory(cat)}
              size="sm"
            />
          </div>

          {/* Toggle View Mode (Kartu vs Tabel) - Always Visible on Screen */}
          <div className="flex items-center gap-0.5 sm:gap-1 bg-white p-1 rounded-xl border border-slate-200 shadow-xs shrink-0">
            <button
              onClick={() => setViewMode('grid')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                viewMode === 'grid'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="Tampilan Kartu Modern"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span className="text-[11px] sm:text-xs">Kartu</span>
            </button>
            <button
              onClick={() => setViewMode('table')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                viewMode === 'table'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
              title="Tampilan Tabel Spreadsheet"
            >
              <List className="w-3.5 h-3.5" />
              <span className="text-[11px] sm:text-xs">Tabel</span>
            </button>
          </div>
        </div>
      </div>

      {/* 1. VIEW MODE: KARTU MODERN (Card Grid) */}
      {viewMode === 'grid' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 w-full max-w-full">
          {filtered.length === 0 ? (
            <div className="col-span-full bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-8 sm:p-12 text-center text-slate-400 text-xs sm:text-sm shadow-xs">
              Tidak ada produk yang sesuai kriteria pencarian.
            </div>
          ) : (
            filtered.map((item) => {
              const displayStock = getDisplayStock(item);
              const isLow = displayStock.value > 0 && displayStock.value <= 10;
              const isOut = displayStock.value <= 0;

              return (
                <div
                  key={item.id}
                  className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 p-3.5 sm:p-4 shadow-xs hover:shadow-md transition-all flex flex-col justify-between space-y-2.5 w-full max-w-full overflow-hidden"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.image ? (
                          <img
                            src={item.image}
                            alt={item.name}
                            className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div
                            className={`w-3 h-3 rounded-full shrink-0 ${
                              item.color || 'bg-emerald-500'
                            }`}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <h4 className="font-bold text-slate-900 text-sm sm:text-base leading-tight truncate">
                            {item.name}
                          </h4>
                          <span className="inline-block mt-0.5 bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded text-[10px] sm:text-[11px] font-medium">
                            {item.category}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${
                          isOut
                            ? 'bg-rose-100 text-rose-700'
                            : isLow
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        {isOut && <AlertTriangle className="w-3 h-3" />}
                        {displayStock.label}
                      </span>
                    </div>

                    <div className="font-mono text-[11px] text-slate-400 flex items-center gap-1">
                      <Barcode className="w-3 h-3 text-slate-400 shrink-0" />
                      <span className="truncate">{item.barcode}</span>
                    </div>
                  </div>

                  <div className="flex items-end justify-between pt-2.5 border-t border-slate-100 gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="text-[10px] text-slate-400 block font-medium">Harga Customer</span>
                      <span className="text-sm sm:text-base font-bold text-slate-900 block truncate">
                        {formatCurrency(item.sellPrice)}
                      </span>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {item.agentPrice && item.agentPrice > 0 ? (
                          <span className="text-[9px] sm:text-[10px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-1 py-0.5 rounded">
                            Agen: {formatCurrency(item.agentPrice)}
                          </span>
                        ) : null}
                        {item.memberPrice && item.memberPrice > 0 ? (
                          <span className="text-[9px] sm:text-[10px] font-semibold text-purple-700 bg-purple-50 border border-purple-200 px-1 py-0.5 rounded">
                            Member: {formatCurrency(item.memberPrice)}
                          </span>
                        ) : null}
                      </div>
                      {item.buyPrice > 0 && (
                        <span className="text-[10px] text-slate-400 block mt-0.5 truncate">
                          Modal: {formatCurrency(item.buyPrice)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => handleOpenEdit(item)}
                        disabled={isOfflineMode}
                        className={`flex items-center gap-1 px-2.5 py-1.5 font-semibold text-xs rounded-lg transition-colors ${
                          isOfflineMode
                            ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400'
                            : 'bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 active:scale-95'
                        }`}
                        title={isOfflineMode ? 'Memerlukan koneksi internet' : 'Edit Produk'}
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        onClick={async () => {
                          if (isOfflineMode) {
                            void showAlert({
                              title: 'Mode Offline Aktif',
                              message: 'Penghapusan produk dinonaktifkan saat offline agar data tidak hilang di cloud.',
                              variant: 'warning',
                            });
                            return;
                          }
                          const ok = await showConfirm({
                            title: 'Hapus Produk?',
                            message: `Yakin ingin menghapus produk "${item.name}"?`,
                            confirmText: 'Hapus',
                            cancelText: 'Batal',
                            variant: 'danger',
                          });
                          if (ok) {
                            onDeleteProduct(item.id);
                          }
                        }}
                        disabled={isOfflineMode}
                        className={`p-1.5 rounded-lg transition-colors ${
                          isOfflineMode
                            ? 'opacity-40 cursor-not-allowed bg-slate-100 text-slate-400'
                            : 'bg-rose-50 hover:bg-rose-100 text-rose-600 active:scale-95'
                        }`}
                        title={isOfflineMode ? 'Memerlukan koneksi internet' : 'Hapus Produk'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 2. VIEW MODE: TABEL SPREADSHEET */}
      {viewMode === 'table' && (
        <div className="space-y-2 w-full max-w-full overflow-hidden">
          {/* Mobile swipe hint */}
          <div className="sm:hidden flex items-center justify-between text-[11px] text-slate-500 bg-slate-100 px-3 py-1.5 rounded-lg">
            <span>👉 Geser tabel ke samping untuk melihat harga &amp; aksi</span>
          </div>

          <div className="bg-white rounded-xl sm:rounded-2xl border border-slate-200 shadow-xs overflow-hidden w-full max-w-full">
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[580px]">
              <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-5 py-3.5">Nama Produk</th>
                  <th className="px-4 py-3.5">Kategori</th>
                  <th className="px-4 py-3.5">Barcode/SKU</th>
                  <th className="px-4 py-3.5 text-right">Harga Modal</th>
                  <th className="px-4 py-3.5 text-right">Harga Jual</th>
                  <th className="px-4 py-3.5 text-center">Stok</th>
                  <th className="px-5 py-3.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-6 py-12 text-center text-slate-400">
                      Tidak ada produk yang sesuai kriteria pencarian.
                    </td>
                  </tr>
                ) : (
                  filtered.map((item) => {
                    const displayStock = getDisplayStock(item);
                    const isLow = displayStock.value > 0 && displayStock.value <= 10;
                    const isOut = displayStock.value <= 0;

                    return (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="px-5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            {item.image ? (
                              <img
                                src={item.image}
                                alt={item.name}
                                className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            ) : (
                              <div
                                className={`w-3 h-3 rounded-full shrink-0 ${
                                  item.color || 'bg-emerald-500'
                                }`}
                              />
                            )}
                            <span className="font-semibold text-slate-900 text-sm">
                              {item.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-medium text-[11px]">
                            {item.category}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 font-mono text-slate-500 flex items-center gap-1">
                          <Barcode className="w-3.5 h-3.5 text-slate-400" />
                          <span>{item.barcode}</span>
                        </td>
                        <td className="px-4 py-3.5 text-right text-slate-500">
                          {formatCurrency(item.buyPrice)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                          <div>{formatCurrency(item.sellPrice)}</div>
                          {item.agentPrice && item.agentPrice > 0 ? (
                            <div className="text-[10px] text-blue-700 font-medium">
                              Agen: {formatCurrency(item.agentPrice)}
                            </div>
                          ) : null}
                          {item.memberPrice && item.memberPrice > 0 ? (
                            <div className="text-[10px] text-purple-700 font-medium">
                              Member: {formatCurrency(item.memberPrice)}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3.5 text-center">
                          <span
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
                              isOut
                                ? 'bg-rose-100 text-rose-700'
                                : isLow
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {isOut && <AlertTriangle className="w-3 h-3" />}
                            {displayStock.label}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenEdit(item)}
                              disabled={isOfflineMode}
                              className={`p-1.5 rounded-lg transition-colors ${
                                isOfflineMode
                                  ? 'opacity-40 cursor-not-allowed text-slate-300'
                                  : 'text-slate-500 hover:text-emerald-600 hover:bg-emerald-50'
                              }`}
                              title={isOfflineMode ? 'Memerlukan koneksi internet' : 'Edit Produk'}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              onClick={async () => {
                                if (isOfflineMode) {
                                  void showAlert({
                                    title: 'Mode Offline Aktif',
                                    message: 'Penghapusan produk dinonaktifkan saat offline agar data tidak hilang di cloud.',
                                    variant: 'warning',
                                  });
                                  return;
                                }
                                const ok = await showConfirm({
                                  title: 'Hapus Produk?',
                                  message: `Yakin ingin menghapus produk "${item.name}"?`,
                                  confirmText: 'Hapus',
                                  cancelText: 'Batal',
                                  variant: 'danger',
                                });
                                if (ok) {
                                  onDeleteProduct(item.id);
                                }
                              }}
                              disabled={isOfflineMode}
                              className={`p-1.5 rounded-lg transition-colors ${
                                isOfflineMode
                                  ? 'opacity-40 cursor-not-allowed text-slate-300'
                                  : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                              }`}
                              title={isOfflineMode ? 'Memerlukan koneksi internet' : 'Hapus Produk'}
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
      </div>
    )}

      {/* Add / Edit Product Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl sm:rounded-3xl shadow-2xl max-w-md w-full max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
              <h3 className="font-bold text-base text-slate-900">
                {editingProduct ? 'Edit Data Produk' : 'Tambah Produk Baru'}
              </h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="w-8 h-8 rounded-full hover:bg-slate-100 text-slate-400 hover:text-slate-600 flex items-center justify-center text-base font-bold transition-colors"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSave} className="flex flex-col flex-1 overflow-hidden">
              <div className="p-4 sm:p-6 space-y-4 text-xs overflow-y-auto flex-1 overscroll-contain">
                {/* Tipe Item: Produk Jadi vs Menu Masakan (Bahan Baku) */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">Tipe Item</label>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setItemType('retail')}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition-all ${
                        itemType === 'retail'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      Produk Jadi (Retail)
                    </button>
                    <button
                      type="button"
                      onClick={() => setItemType('recipe')}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 ${
                        itemType === 'recipe'
                          ? 'bg-white text-emerald-700 shadow-xs'
                          : 'text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      <ChefHat className="w-3.5 h-3.5" />
                      <span>Menu Masakan (Bahan Baku)</span>
                    </button>
                  </div>
                </div>

                {itemType === 'retail' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kode Barcode / SKU <span className="text-[11px] font-normal text-slate-400">(Opsional, kosongkan untuk auto)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="Scan barcode atau biarkan kosong..."
                      value={barcode}
                      onChange={(e) => {
                        setBarcode(e.target.value);
                        if (barcodeError) setBarcodeError(null);
                      }}
                      className={`w-full px-3.5 py-2 border rounded-xl text-sm focus:ring-2 focus:outline-hidden ${
                        barcodeError
                          ? 'border-rose-400 focus:ring-rose-500 bg-rose-50/40'
                          : 'border-slate-300 focus:ring-emerald-500'
                      }`}
                    />
                    {barcodeError && (
                      <p className="text-[11px] text-rose-600 font-semibold mt-1">
                        ⚠ {barcodeError}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {itemType === 'recipe' ? 'Nama Menu Masakan *' : 'Nama Produk *'}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder={itemType === 'recipe' ? 'Contoh: Ikan Gerong Bakar, Nasi Bakul' : 'Contoh: Kelapa Muda, Air Mineral'}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (nameError) setNameError(null);
                    }}
                    className={`w-full px-3.5 py-2.5 border rounded-xl text-sm focus:ring-2 focus:outline-hidden ${
                      nameError
                        ? 'border-rose-400 focus:ring-rose-500 bg-rose-50/40'
                        : 'border-slate-300 focus:ring-emerald-500'
                    }`}
                  />
                  {nameError && (
                    <p className="text-[11px] text-rose-600 font-semibold mt-1">
                      ⚠ {nameError}
                    </p>
                  )}
                </div>

                {/* Foto Produk (Gratis — Auto-Compress di Browser) */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Foto Produk <span className="text-[11px] font-normal text-slate-400">(Opsional, otomatis dikompres ringan)</span>
                  </label>
                  <div className="flex items-center gap-3 p-3 rounded-2xl border border-slate-200 bg-slate-50/70">
                    {image ? (
                      <div className="relative shrink-0">
                        <img
                          src={image}
                          alt="Preview produk"
                          className="w-16 h-16 rounded-xl object-cover border border-slate-200 bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => setImage('')}
                          title="Hapus foto"
                          className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-xs hover:bg-rose-700"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ) : (
                      <div className="w-16 h-16 rounded-xl border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center text-slate-400 shrink-0">
                        <ImagePlus className="w-5 h-5" />
                      </div>
                    )}

                    <div className="flex-1 min-w-0 space-y-1.5">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-xs cursor-pointer transition-colors">
                        <ImagePlus className="w-3.5 h-3.5 text-emerald-600" />
                        <span>{isCompressingImage ? 'Mengompres...' : image ? 'Ganti Foto' : 'Pilih Foto'}</span>
                        <input
                          type="file"
                          accept="image/*"
                          disabled={isCompressingImage}
                          onChange={handleSelectImageFile}
                          className="hidden"
                        />
                      </label>
                      <input
                        type="url"
                        value={image.startsWith('data:') ? '' : image}
                        onChange={(e) => {
                          setImage(e.target.value);
                          setImageError(null);
                        }}
                        placeholder="Atau tempel link URL foto (https://...)"
                        className="w-full px-2.5 py-1 border border-slate-200 rounded-lg bg-white text-[11px] focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                  {imageError && (
                    <p className="text-[11px] text-rose-600 font-semibold mt-1">
                      ⚠ {imageError}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Kategori</label>
                    <select
                      value={category}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === '__ADD_CUSTOM_CATEGORY__') {
                          if (!isCustomCategoryUnlocked) {
                            if (isOwner) {
                              setUpgradeFeatureCode('custom_categories');
                              setIsUpgradeModalOpen(true);
                            }
                          } else {
                            setIsAddingCategory(true);
                          }
                          return;
                        }
                        setCategory(val as Category);
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                    >
                      {selectableCategories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                      {(isCustomCategoryUnlocked || isOwner) && (
                        <option value="__ADD_CUSTOM_CATEGORY__">
                          {isCustomCategoryUnlocked
                            ? '+ Tambah Kategori Baru...'
                            : '🔒 + Tambah Kategori Baru (PRO)'}
                        </option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Satuan Jual</label>
                    <input
                      type="text"
                      placeholder={itemType === 'recipe' ? 'kg / bakul / porsi' : 'pcs / cup / botol'}
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                {isAddingCategory && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                    <label className="block font-bold text-emerald-900 text-[11px]">
                      Nama Kategori Baru
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Contoh: Seafood, Paket Hemat, Sambal"
                        value={newCategoryName}
                        onChange={(e) => setNewCategoryName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveNewCategory();
                          }
                        }}
                        className="flex-1 px-3 py-1.5 border border-emerald-300 bg-white rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                      />
                      <button
                        type="button"
                        onClick={handleSaveNewCategory}
                        className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-lg"
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingCategory(false);
                          setNewCategoryName('');
                        }}
                        className="px-2.5 py-1.5 bg-white border border-slate-200 text-slate-600 font-semibold text-xs rounded-lg"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                )}

                {itemType === 'retail' && (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Jumlah Stok Awal</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={stock}
                      onChange={(e) => setStock(e.target.value === '' ? '' : Number(e.target.value))}
                      onFocus={(e) => e.target.select()}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Harga Modal (Rp)</label>
                    <input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={buyPrice}
                      onChange={(e) => setBuyPrice(e.target.value === '' ? '' : Number(e.target.value))}
                      onFocus={(e) => e.target.select()}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Harga Customer Umum (Rp) *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      placeholder="0"
                      value={sellPrice}
                      onChange={(e) => setSellPrice(e.target.value === '' ? '' : Number(e.target.value))}
                      onFocus={(e) => e.target.select()}
                      className="w-full px-3.5 py-2 border border-slate-300 rounded-xl text-sm font-bold text-emerald-700 focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                {/* Tingkatan Harga Jual (Agen / Member) - Hanya untuk Produk Jadi (Retail) */}
                {itemType === 'retail' &&
                  (isOwner || settings?.enableMultiTierPricing || settings?.unlockedFeatures?.includes('multi_tier_pricing')) && (
                <div className="p-3.5 bg-slate-50/90 border border-slate-200 rounded-2xl space-y-2 relative overflow-hidden">
                  <div className="flex items-center justify-between">
                    <span className="block font-bold text-slate-800 text-xs">
                      Tingkatan Harga Khusus (Opsional):
                    </span>
                    {!(settings?.enableMultiTierPricing || settings?.unlockedFeatures?.includes('multi_tier_pricing')) && (
                      <button
                        type="button"
                        onClick={() => {
                          setUpgradeFeatureCode('multi_tier_pricing');
                          setIsUpgradeModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200 transition-colors shadow-2xs"
                      >
                        <Lock className="w-2.5 h-2.5 text-amber-700" />
                        <span>Modul Terkunci (Buka PRO)</span>
                      </button>
                    )}
                  </div>

                  {!(settings?.enableMultiTierPricing || settings?.unlockedFeatures?.includes('multi_tier_pricing')) ? (
                    <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-xl text-center">
                      <p className="text-[11px] text-amber-900 font-medium">
                        🔒 Penetapan harga khusus <b>Agen &amp; Member</b> memerlukan <b>Modul Multi-Tier Pricing</b>.
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
                            🏢 Harga Agen / Reseller (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            placeholder="Contoh: 15000"
                            value={agentPrice ?? ''}
                            onChange={(e) => setAgentPrice(e.target.value ? Number(e.target.value) : undefined)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold text-blue-700 bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                          />
                        </div>

                        <div>
                          <label className="block font-semibold text-slate-700 mb-1 text-[11px]">
                            ⭐ Harga Member / VIP (Rp)
                          </label>
                          <input
                            type="number"
                            min={0}
                            placeholder="Contoh: 16500"
                            value={memberPrice ?? ''}
                            onChange={(e) => setMemberPrice(e.target.value ? Number(e.target.value) : undefined)}
                            className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold text-purple-700 bg-white focus:ring-2 focus:ring-purple-500 focus:outline-hidden"
                          />
                        </div>
                      </div>
                      <p className="text-[10px] text-slate-400 leading-tight">
                        * Biarkan kosong jika produk ini ingin tetap menggunakan harga customer umum.
                      </p>
                    </>
                  )}
                </div>
                )}

                {itemType === 'recipe' && (
                  <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-950 text-xs flex items-center gap-1.5">
                        <ChefHat className="w-4 h-4 text-emerald-600" />
                        <span>Resep Bahan Baku (Per 1 {unit || 'satuan'})</span>
                      </span>
                      {!isRawMaterialUnlocked && isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            setUpgradeFeatureCode('raw_material_management');
                            setIsUpgradeModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300"
                        >
                          <Lock className="w-2.5 h-2.5" />
                          <span>Add-On Terkunci</span>
                        </button>
                      )}
                    </div>

                    {!isRawMaterialUnlocked ? (
                      <div className="text-center space-y-2 py-1">
                        <p className="text-[11px] text-emerald-900">
                          {isOwner ? (
                            <>
                              🔒 Hubungkan menu masakan ke stok bahan baku dapur dengan <b>Modul Manajemen Bahan Baku</b>.
                            </>
                          ) : (
                            'Fitur resep bahan baku belum diaktifkan oleh Owner.'
                          )}
                        </p>
                        {isOwner && (
                          <button
                            type="button"
                            onClick={() => {
                              setUpgradeFeatureCode('raw_material_management');
                              setIsUpgradeModalOpen(true);
                            }}
                            className="px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl transition-all"
                          >
                            Beli / Aktifkan Modul Bahan Baku
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {recipe.map((item, idx) => {
                          const selectedIng = ingredients.find((i) => i.id === item.ingredientId);
                          const lineCost = (selectedIng?.costPerUnit || 0) * (Number(item.amount) || 0);
                          return (
                            <div key={idx} className="flex items-center gap-1.5">
                              <select
                                value={item.ingredientId}
                                onChange={(e) => {
                                  const next = [...recipe];
                                  next[idx] = { ...next[idx], ingredientId: e.target.value };
                                  setRecipe(next);
                                }}
                                className="flex-1 min-w-0 px-2.5 py-2 border border-slate-300 bg-white rounded-xl text-xs"
                              >
                                <option value="">-- Pilih Bahan --</option>
                                {ingredients.map((ing) => (
                                  <option key={ing.id} value={ing.id}>
                                    {ing.name} (stok: {ing.stock} {ing.unit})
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                placeholder="Takaran"
                                value={item.amount}
                                onChange={(e) => {
                                  const next = [...recipe];
                                  next[idx] = { ...next[idx], amount: Number(e.target.value) };
                                  setRecipe(next);
                                }}
                                className="w-18 px-2 py-2 border border-slate-300 bg-white rounded-xl text-xs font-bold text-right"
                              />
                              <span className="text-[11px] text-slate-600 w-9 shrink-0">
                                {selectedIng?.unit || ''}
                              </span>
                              <span className="text-[11px] font-semibold text-emerald-800 w-20 text-right shrink-0 tabular-nums">
                                {formatCurrency(lineCost)}
                              </span>
                              <button
                                type="button"
                                onClick={() => setRecipe(recipe.filter((_, i) => i !== idx))}
                                className="text-rose-500 hover:text-rose-700 font-bold px-1"
                              >
                                ✕
                              </button>
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() =>
                            setRecipe([
                              ...recipe,
                              { ingredientId: ingredients[0]?.id || '', amount: 1 },
                            ])
                          }
                          className="w-full py-1.5 border border-dashed border-emerald-400 text-emerald-700 rounded-xl text-[11px] font-bold hover:bg-emerald-100/50"
                        >
                          + Tambah Bahan Baku ke Resep
                        </button>

                        {(() => {
                          const totalBahan = recipe.reduce((sum, item) => {
                            const ing = ingredients.find((i) => i.id === item.ingredientId);
                            return sum + (ing?.costPerUnit || 0) * (Number(item.amount) || 0);
                          }, 0);
                          const overhead = totalBahan * ((Number(overheadPct) || 0) / 100);
                          const labour = totalBahan * ((Number(labourPct) || 0) / 100);
                          const hppTotal = totalBahan + overhead + labour;
                          const costProfit = hppTotal * ((Number(costProfitPct) || 0) / 100);
                          const salesProfit = hppTotal * ((Number(salesProfitPct) || 0) / 100);
                          const recommendedPrice = hppTotal + costProfit + salesProfit;
                          const currentSell = Number(sellPrice) || 0;
                          const grossProfit = currentSell - hppTotal;

                          return (
                            <div className="mt-2 pt-2.5 border-t border-emerald-200 space-y-2 text-[11px]">
                              <div className="flex items-center justify-between">
                                <span className="font-semibold text-emerald-950">
                                  Total Harga Bahan: <b className="tabular-nums">{formatCurrency(totalBahan)}</b>
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setShowHppCalc((prev) => !prev)}
                                  className="text-[11px] font-bold text-emerald-700 hover:underline"
                                >
                                  {showHppCalc ? 'Sembunyikan Kalkulator HPP' : 'Buka Kalkulator HPP'}
                                </button>
                              </div>

                              {showHppCalc && (
                                <div className="p-3 bg-white border border-emerald-200 rounded-xl space-y-2">
                                  <div className="grid grid-cols-2 gap-2">
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="text-slate-600">Overhead (%)</span>
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={overheadPct}
                                        onChange={(e) => setOverheadPct(Number(e.target.value))}
                                        className="w-14 px-2 py-1 border border-slate-300 rounded-lg text-right font-semibold"
                                      />
                                    </div>
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="text-slate-600">Labour (%)</span>
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={labourPct}
                                        onChange={(e) => setLabourPct(Number(e.target.value))}
                                        className="w-14 px-2 py-1 border border-slate-300 rounded-lg text-right font-semibold"
                                      />
                                    </div>
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="text-slate-600">Cost Profit (%)</span>
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={costProfitPct}
                                        onChange={(e) => setCostProfitPct(Number(e.target.value))}
                                        className="w-14 px-2 py-1 border border-slate-300 rounded-lg text-right font-semibold"
                                      />
                                    </div>
                                    <div className="flex items-center justify-between gap-1.5">
                                      <span className="text-slate-600">Profit Sales (%)</span>
                                      <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        value={salesProfitPct}
                                        onChange={(e) => setSalesProfitPct(Number(e.target.value))}
                                        className="w-14 px-2 py-1 border border-slate-300 rounded-lg text-right font-semibold"
                                      />
                                    </div>
                                  </div>

                                  <div className="pt-2 border-t border-slate-100 space-y-1">
                                    <div className="flex items-center justify-between">
                                      <span className="text-slate-600">
                                        Harga Pokok Produksi (HPP): <b className="text-slate-900 tabular-nums">{formatCurrency(hppTotal)}</b>
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setBuyPrice(Math.round(hppTotal))}
                                        className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[10px]"
                                      >
                                        Isi ke Harga Modal
                                      </button>
                                    </div>
                                    <div className="flex items-center justify-between">
                                      <span className="text-slate-600">
                                        Rekomendasi Harga Jual: <b className="text-emerald-700 tabular-nums">{formatCurrency(recommendedPrice)}</b>
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setSellPrice(Math.round(recommendedPrice))}
                                        className="px-2 py-0.5 rounded-md bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-bold text-[10px]"
                                      >
                                        Isi ke Harga Jual
                                      </button>
                                    </div>
                                    {currentSell > 0 && (
                                      <div className="flex items-center justify-between pt-1 text-[11px]">
                                        <span className="text-slate-500">Laba Kotor (Harga Jual - HPP):</span>
                                        <span className={`font-bold tabular-nums ${grossProfit >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                                          {formatCurrency(grossProfit)}
                                        </span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Sticky Footer Buttons */}
              <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/90 flex items-center justify-end gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 text-slate-700 rounded-xl font-medium text-xs hover:bg-slate-100 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white rounded-xl font-bold text-xs shadow-xs transition-all"
                >
                  Simpan Produk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upgrade / Paywall Modal Modul Add-On (Hanya Owner) */}
      {isOwner && (
        <UpgradeModal
          isOpen={isUpgradeModalOpen}
          onClose={() => setIsUpgradeModalOpen(false)}
          onUnlock={() => {
            if (settings && onSaveSettings) {
              const unlocked = Array.from(
                new Set([...(settings.unlockedFeatures || []), upgradeFeatureCode])
              );
              onSaveSettings({
                ...settings,
                enableMultiTierPricing:
                  upgradeFeatureCode === 'multi_tier_pricing'
                    ? true
                    : settings.enableMultiTierPricing,
                unlockedFeatures: unlocked,
              });
            }
            if (upgradeFeatureCode === 'custom_categories') {
              setIsAddingCategory(true);
            }
          }}
          settings={settings}
          storeName={settings?.storeName}
          featureCode={upgradeFeatureCode}
          featureTitle={
            upgradeFeatureCode === 'custom_categories'
              ? 'Kategori Produk Custom'
              : upgradeFeatureCode === 'raw_material_management'
                ? 'Manajemen Bahan Baku & Resep'
                : undefined
          }
          featureDescription={
            upgradeFeatureCode === 'custom_categories'
              ? 'Tambahkan kategori menu & produk tanpa batas sesuai jenis usaha Anda.'
              : upgradeFeatureCode === 'raw_material_management'
                ? 'Kelola stok bahan dapur (kg/gram/liter), resep menu, konversi satuan, dan timbangan desimal di kasir.'
                : undefined
          }
          featureBenefits={
            upgradeFeatureCode === 'custom_categories'
              ? [
                  'Buat kategori bebas tanpa batas (Seafood, Paket Hemat, Sambal, Jus, dll)',
                  'Kategori baru otomatis muncul di filter halaman Produk & layar Kasir',
                  'Memudahkan kasir mencari menu dengan cepat saat jam ramai',
                  'Sekali beli permanen untuk seluruh perangkat toko',
                ]
              : upgradeFeatureCode === 'raw_material_management'
                ? [
                    'Stok bahan dapur terpotong otomatis saat checkout',
                    'Mendukung input qty desimal / timbangan (contoh: 1,5 kg) di kasir',
                    'Konversi satuan jual ke bahan baku (contoh: 1 Bakul Nasi = 0,4 kg Beras)',
                    'Fitur Belanja Masuk & Stock Opname penyusutan fisik',
                  ]
                : undefined
          }
        />
      )}
    </div>
  );
};
