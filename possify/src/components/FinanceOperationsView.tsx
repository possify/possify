'use client';

import React, { useMemo, useState } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  BarChart3,
  Calculator,
  CalendarClock,
  Clock,
  DollarSign,
  Download,
  Loader2,
  Lock,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  CashierShift,
  CashMovement,
  Ingredient,
  OperationalExpense,
  Product,
  RecurringExpense,
  StoreSettings,
  Transaction,
} from '../types/pos';
import { formatCurrency, formatDateTime } from '../utils/format';
import { UpgradeModal } from './UpgradeModal';
import { ShiftZReportModal } from './ShiftZReportModal';
import { PnlPrintModal, type MonthlyPnlPoint } from './PnlPrintModal';
import { useDialog } from './DialogProvider';
import { enqueueOfflineOp, saveFinanceCache } from '../lib/offlineSync';

interface FinanceOperationsViewProps {
  storeId: string;
  currentUser: AuthUser;
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  products: Product[];
  ingredients?: Ingredient[];
  transactions: Transaction[];
  shifts: CashierShift[];
  movements: CashMovement[];
  expenses: OperationalExpense[];
  recurringExpenses?: RecurringExpense[];
  onRefreshFinance: () => Promise<void>;
  onLocalFinanceMutate?: (next: {
    shifts?: CashierShift[];
    movements?: CashMovement[];
    expenses?: OperationalExpense[];
  }) => void;
  onOfflineQueueChange?: () => void;
  onOpenShiftSuccess?: (shift: CashierShift) => void;
  onCloseShiftSuccess?: (shift: CashierShift) => void;
}

type FinanceSubTab = 'shifts' | 'movements' | 'expenses' | 'pnl';

const EXPENSE_CATEGORIES = [
  'Sewa Tempat',
  'Listrik / Air / Internet',
  'Gaji Karyawan',
  'Packaging / Kemasan',
  'Perawatan Alat',
  'Marketing / Iklan',
  'Operasional Lainnya',
];

export const FinanceOperationsView: React.FC<FinanceOperationsViewProps> = ({
  storeId,
  currentUser,
  settings,
  onSaveSettings,
  products,
  ingredients = [],
  transactions,
  shifts,
  movements,
  expenses,
  recurringExpenses = [],
  onRefreshFinance,
  onLocalFinanceMutate,
  onOfflineQueueChange,
  onOpenShiftSuccess,
  onCloseShiftSuccess,
}) => {
  const { showAlert, showConfirm } = useDialog();
  const isUnlocked = Boolean(settings?.unlockedFeatures?.includes('advanced_reports'));
  const isOwner = currentUser?.role !== 'cashier';

  const [activeSubTab, setActiveSubTab] = useState<FinanceSubTab>('shifts');
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [zReportShift, setZReportShift] = useState<CashierShift | null>(null);

  // Open Shift Modal
  const [showOpenShiftModal, setShowOpenShiftModal] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState('200000');
  const [openShiftNote, setOpenShiftNote] = useState('');
  const [isSubmittingShift, setIsSubmittingShift] = useState(false);

  // Close Shift Modal
  const [closingShiftTarget, setClosingShiftTarget] = useState<CashierShift | null>(null);
  const [actualCashInput, setActualCashInput] = useState('');
  const [closeShiftNote, setCloseShiftNote] = useState('');

  // Cash Movement Modal
  const [showMovementModal, setShowMovementModal] = useState(false);
  const [movementType, setMovementType] = useState<'IN' | 'OUT'>('OUT');
  const [movementCategory, setMovementCategory] = useState('Belanja Harian');
  const [movementAmount, setMovementAmount] = useState('');
  const [movementNote, setMovementNote] = useState('');
  const [isSubmittingMovement, setIsSubmittingMovement] = useState(false);

  // Expense Modal
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [expenseDate, setExpenseDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [expenseCategory, setExpenseCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [expenseAmount, setExpenseAmount] = useState('');
  const [expenseSource, setExpenseSource] = useState<'Laci Kasir' | 'Transfer/Bank'>('Transfer/Bank');
  const [expenseNote, setExpenseNote] = useState('');
  const [isSubmittingExpense, setIsSubmittingExpense] = useState(false);

  // Filter Bulan untuk Laba Rugi
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [showPnlPrintModal, setShowPnlPrintModal] = useState(false);

  // Recurring Expense Modal
  const [showRecurringModal, setShowRecurringModal] = useState(false);
  const [recCategory, setRecCategory] = useState('Sewa Tempat');
  const [recAmount, setRecAmount] = useState('');
  const [recDayOfMonth, setRecDayOfMonth] = useState('1');
  const [recNote, setRecNote] = useState('');
  const [isSubmittingRecurring, setIsSubmittingRecurring] = useState(false);

  const activeShift = useMemo(
    () => shifts.find((s) => s.status === 'OPEN') || null,
    [shifts]
  );

  // Estimasi realtime laci kasir untuk shift yang sedang OPEN
  const activeShiftLiveStats = useMemo(() => {
    if (!activeShift) return null;
    const openedMs = new Date(activeShift.openedAt).getTime();
    let cashSales = 0;
    let nonCashSales = 0;
    for (const t of transactions) {
      const belongs = t.shiftId
        ? t.shiftId === activeShift.id
        : new Date(t.createdAt).getTime() >= openedMs;
      if (!belongs) continue;
      if (t.paymentMethod === 'TUNAI') cashSales += Number(t.totalAmount || 0);
      else nonCashSales += Number(t.totalAmount || 0);
    }
    let cashIn = 0;
    let cashOut = 0;
    for (const m of movements) {
      if (m.shiftId !== activeShift.id) continue;
      if (m.type === 'IN') cashIn += Number(m.amount || 0);
      else cashOut += Number(m.amount || 0);
    }
    const expected = Number(activeShift.openingCash || 0) + cashSales + cashIn - cashOut;
    return { cashSales, nonCashSales, cashIn, cashOut, expected };
  }, [activeShift, transactions, movements]);

  // Perhitungan Laba Rugi (P&L) + HPP Otomatis dari Resep (ingredients) + Tren Bulanan
  const { pnlStats, monthlyTrend, autoRecipeProductCount } = useMemo(() => {
    const ingredientMap = new Map<string, Ingredient>();
    for (const ing of ingredients) {
      ingredientMap.set(ing.id, ing);
    }

    const computeEffectiveBuyPrice = (p: Product): { cost: number; usedRecipe: boolean } => {
      const directBuy = Number(p.buyPrice || 0);
      if (directBuy > 0) return { cost: directBuy, usedRecipe: false };
      if ((p.itemType === 'recipe' || (p.recipe && p.recipe.length > 0)) && p.recipe?.length) {
        const recipeCost = p.recipe.reduce((sum, r) => {
          const ing = ingredientMap.get(r.ingredientId);
          return sum + (ing ? Number(ing.costPerUnit || 0) * Number(r.amount || 0) : 0);
        }, 0);
        return { cost: recipeCost, usedRecipe: recipeCost > 0 };
      }
      return { cost: 0, usedRecipe: false };
    };

    let autoRecipeCount = 0;
    const productBuyMap = new Map<string, number>();
    const productNameBuyMap = new Map<string, number>();
    for (const p of products) {
      const { cost, usedRecipe } = computeEffectiveBuyPrice(p);
      if (usedRecipe) autoRecipeCount += 1;
      productBuyMap.set(p.id, cost);
      productNameBuyMap.set(p.name.toLowerCase(), cost);
    }

    const getItemUnitCost = (productId: string, productName: string) =>
      productBuyMap.get(productId) ??
      productNameBuyMap.get((productName || '').toLowerCase()) ??
      0;

    const filteredTrx = transactions.filter((t) =>
      selectedMonth ? (t.createdAt || '').startsWith(selectedMonth) : true
    );
    const filteredExp = expenses.filter((e) =>
      selectedMonth ? (e.expenseDate || '').startsWith(selectedMonth) : true
    );

    let revenue = 0;
    let cogs = 0;
    for (const t of filteredTrx) {
      revenue += Number(t.totalAmount || 0);
      for (const item of t.items || []) {
        cogs += getItemUnitCost(item.productId, item.productName) * Number(item.quantity || 0);
      }
    }

    const totalExpenses = filteredExp.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    const grossProfit = revenue - cogs;
    const netProfit = grossProfit - totalExpenses;
    const netMargin = revenue > 0 ? (netProfit / revenue) * 100 : 0;

    // Hitung Tren Bulanan (6 bulan terakhir atau seluruh bulan yang ada datanya, maks 6 bulan terbaru)
    const monthBuckets = new Map<string, { revenue: number; cogs: number; expenses: number }>();
    const ensureBucket = (ym: string) => {
      if (!monthBuckets.has(ym)) {
        monthBuckets.set(ym, { revenue: 0, cogs: 0, expenses: 0 });
      }
      return monthBuckets.get(ym)!;
    };

    for (const t of transactions) {
      const ym = (t.createdAt || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const b = ensureBucket(ym);
      b.revenue += Number(t.totalAmount || 0);
      for (const item of t.items || []) {
        b.cogs += getItemUnitCost(item.productId, item.productName) * Number(item.quantity || 0);
      }
    }

    for (const ex of expenses) {
      const ym = (ex.expenseDate || '').slice(0, 7);
      if (!/^\d{4}-\d{2}$/.test(ym)) continue;
      const b = ensureBucket(ym);
      b.expenses += Number(ex.amount || 0);
    }

    const sortedMonths = Array.from(monthBuckets.keys()).sort().slice(-6);
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const trend: MonthlyPnlPoint[] = sortedMonths.map((ym) => {
      const b = monthBuckets.get(ym)!;
      const [y, m] = ym.split('-');
      const label = `${monthNames[Math.max(0, Number(m) - 1)] || m} ${y.slice(2)}`;
      return {
        month: ym,
        label,
        revenue: b.revenue,
        cogs: b.cogs,
        expenses: b.expenses,
        netProfit: b.revenue - b.cogs - b.expenses,
      };
    });

    return {
      pnlStats: {
        trxCount: filteredTrx.length,
        revenue,
        cogs,
        grossProfit,
        totalExpenses,
        netProfit,
        netMargin,
        filteredExp,
      },
      monthlyTrend: trend,
      autoRecipeProductCount: autoRecipeCount,
    };
  }, [products, ingredients, transactions, expenses, selectedMonth]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await onRefreshFinance();
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleOpenShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingShift(true);
    const payload = {
      storeId,
      userId: currentUser.id,
      cashierName: currentUser.name || settings.cashierName || 'Kasir',
      openingCash: Number(openingCashInput || 0),
      note: openShiftNote,
    };

    const runOfflineOpen = async () => {
      if (activeShift) {
        await showAlert({
          title: 'Shift Masih Aktif',
          message: `Masih ada shift aktif atas nama ${activeShift.cashierName}. Tutup shift tersebut terlebih dahulu.`,
          variant: 'warning',
        });
        return;
      }
      const tempId = `local-shift-${Date.now()}`;
      const localShift: CashierShift = {
        id: tempId,
        storeId,
        userId: currentUser.id,
        cashierName: payload.cashierName,
        openedAt: new Date().toISOString(),
        closedAt: null,
        openingCash: payload.openingCash,
        expectedCash: payload.openingCash,
        actualCash: null,
        difference: null,
        totalCashSales: 0,
        totalNonCashSales: 0,
        totalCashIn: 0,
        totalCashOut: 0,
        status: 'OPEN',
        note: payload.note,
      };
      const nextShifts = [localShift, ...shifts];
      saveFinanceCache(storeId, { shifts: nextShifts });
      onLocalFinanceMutate?.({ shifts: nextShifts });
      enqueueOfflineOp(storeId, { type: 'OPEN_SHIFT', tempId, payload });
      onOfflineQueueChange?.();
      setShowOpenShiftModal(false);
      setOpenShiftNote('');
      if (onOpenShiftSuccess) onOpenShiftSuccess(localShift);
      await showAlert({
        title: 'Shift Dibuka (Mode Offline)',
        message: 'Shift dibuka di perangkat ini dan akan otomatis disinkronkan saat internet kembali online.',
        variant: 'success',
      });
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await runOfflineOpen();
        return;
      }

      const res = await fetch('/api/finance/shifts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Membuka Shift', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      setShowOpenShiftModal(false);
      setOpenShiftNote('');
      await onRefreshFinance();
      if (data?.shift && onOpenShiftSuccess) onOpenShiftSuccess(data.shift);
      await showAlert({ title: 'Shift Dibuka', message: 'Shift kasir berhasil dibuka.', variant: 'success' });
    } catch {
      await runOfflineOpen();
    } finally {
      setIsSubmittingShift(false);
    }
  };

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!closingShiftTarget) return;
    setIsSubmittingShift(true);
    const payload = {
      id: closingShiftTarget.id,
      storeId,
      actualCash: Number(actualCashInput || 0),
      note: closeShiftNote,
    };

    const runOfflineClose = () => {
      const live = activeShiftLiveStats || {
        cashSales: 0,
        nonCashSales: 0,
        cashIn: 0,
        cashOut: 0,
        expected: Number(closingShiftTarget.openingCash || 0),
      };
      const closedShift: CashierShift = {
        ...closingShiftTarget,
        closedAt: new Date().toISOString(),
        expectedCash: live.expected,
        actualCash: payload.actualCash,
        difference: payload.actualCash - live.expected,
        totalCashSales: live.cashSales,
        totalNonCashSales: live.nonCashSales,
        totalCashIn: live.cashIn,
        totalCashOut: live.cashOut,
        status: 'CLOSED',
        note: payload.note || closingShiftTarget.note || '',
      };
      const nextShifts = shifts.map((s) => (s.id === closingShiftTarget.id ? closedShift : s));
      saveFinanceCache(storeId, { shifts: nextShifts });
      onLocalFinanceMutate?.({ shifts: nextShifts });
      enqueueOfflineOp(storeId, { type: 'CLOSE_SHIFT', payload });
      onOfflineQueueChange?.();
      setClosingShiftTarget(null);
      setActualCashInput('');
      setCloseShiftNote('');
      if (onCloseShiftSuccess) onCloseShiftSuccess(closedShift);
      setZReportShift(closedShift);
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        runOfflineClose();
        return;
      }

      const res = await fetch('/api/finance/shifts', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Menutup Shift', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      setClosingShiftTarget(null);
      setActualCashInput('');
      setCloseShiftNote('');
      await onRefreshFinance();
      if (data?.shift) {
        if (onCloseShiftSuccess) onCloseShiftSuccess(data.shift);
        setZReportShift(data.shift);
      }
    } catch {
      runOfflineClose();
    } finally {
      setIsSubmittingShift(false);
    }
  };

  const handleAddMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingMovement(true);
    const payload = {
      storeId,
      shiftId: activeShift?.id || null,
      type: movementType,
      category: movementCategory,
      amount: Number(movementAmount || 0),
      note: movementNote,
      createdBy: currentUser.name || 'Kasir',
    };

    const runOfflineMovement = () => {
      const localMov: CashMovement = {
        id: `local-mov-${Date.now()}`,
        storeId,
        shiftId: payload.shiftId,
        type: payload.type,
        category: payload.category,
        amount: payload.amount,
        note: payload.note,
        createdBy: payload.createdBy,
        createdAt: new Date().toISOString(),
      };
      const nextMovements = [localMov, ...movements];
      saveFinanceCache(storeId, { movements: nextMovements });
      onLocalFinanceMutate?.({ movements: nextMovements });
      enqueueOfflineOp(storeId, { type: 'ADD_MOVEMENT', payload });
      onOfflineQueueChange?.();
      setShowMovementModal(false);
      setMovementAmount('');
      setMovementNote('');
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        runOfflineMovement();
        return;
      }

      const res = await fetch('/api/finance/movements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Mencatat Kas', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      setShowMovementModal(false);
      setMovementAmount('');
      setMovementNote('');
      await onRefreshFinance();
    } catch {
      runOfflineMovement();
    } finally {
      setIsSubmittingMovement(false);
    }
  };

  const handleDeleteMovement = async (id: string) => {
    const ok = await showConfirm({
      title: 'Hapus Catatan Kas?',
      message: 'Catatan kas masuk/keluar ini akan dihapus permanen.',
      variant: 'danger',
      confirmText: 'Hapus',
    });
    if (!ok) return;
    await fetch(`/api/finance/movements?id=${encodeURIComponent(id)}&storeId=${encodeURIComponent(storeId)}`, {
      method: 'DELETE',
    });
    await onRefreshFinance();
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingExpense(true);
    const payload = {
      storeId,
      expenseDate,
      category: expenseCategory,
      amount: Number(expenseAmount || 0),
      paymentSource: expenseSource,
      note: expenseNote,
      createdBy: currentUser.name || 'Owner',
    };

    const runOfflineExpense = async () => {
      if (payload.paymentSource === 'Laci Kasir' && !activeShift) {
        await showAlert({
          title: 'Shift Kasir Belum Dibuka',
          message: 'Tidak ada shift kasir yang sedang OPEN. Buka shift terlebih dahulu atau pilih sumber dana Transfer/Bank.',
          variant: 'warning',
        });
        return;
      }
      const localExp: OperationalExpense = {
        id: `local-exp-${Date.now()}`,
        storeId,
        expenseDate: payload.expenseDate,
        category: payload.category,
        amount: payload.amount,
        paymentSource: payload.paymentSource,
        note: payload.note,
        createdBy: payload.createdBy,
        createdAt: new Date().toISOString(),
      };
      const nextExpenses = [localExp, ...expenses];
      let nextMovements = movements;
      if (payload.paymentSource === 'Laci Kasir' && activeShift) {
        const pairedMov: CashMovement = {
          id: `local-mov-exp-${Date.now()}`,
          storeId,
          shiftId: activeShift.id,
          expenseId: localExp.id,
          type: 'OUT',
          category: `Biaya: ${payload.category}`,
          amount: payload.amount,
          note: payload.note ? `[Biaya Operasional] ${payload.note}` : `[Biaya Operasional] ${payload.category}`,
          createdBy: payload.createdBy,
          createdAt: new Date().toISOString(),
        };
        nextMovements = [pairedMov, ...movements];
      }
      saveFinanceCache(storeId, { expenses: nextExpenses, movements: nextMovements });
      onLocalFinanceMutate?.({ expenses: nextExpenses, movements: nextMovements });
      enqueueOfflineOp(storeId, { type: 'ADD_EXPENSE', payload });
      onOfflineQueueChange?.();
      setShowExpenseModal(false);
      setExpenseAmount('');
      setExpenseNote('');
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await runOfflineExpense();
        return;
      }

      const res = await fetch('/api/finance/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Mencatat Biaya', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      setShowExpenseModal(false);
      setExpenseAmount('');
      setExpenseNote('');
      await onRefreshFinance();
    } catch {
      await runOfflineExpense();
    } finally {
      setIsSubmittingExpense(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    const ok = await showConfirm({
      title: 'Hapus Biaya Operasional?',
      message: 'Data biaya operasional ini akan dihapus permanen (termasuk sinkronisasi laci kasir jika ada).',
      variant: 'danger',
      confirmText: 'Hapus',
    });
    if (!ok) return;
    await fetch(`/api/finance/expenses?id=${encodeURIComponent(id)}&storeId=${encodeURIComponent(storeId)}`, {
      method: 'DELETE',
    });
    await onRefreshFinance();
  };

  const handleAddRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingRecurring(true);
    try {
      const res = await fetch('/api/finance/recurring', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          category: recCategory,
          amount: Number(recAmount || 0),
          paymentSource: 'Transfer/Bank',
          dayOfMonth: Number(recDayOfMonth || 1),
          note: recNote,
          createdBy: currentUser.name || 'Owner',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Menyimpan Template', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      setShowRecurringModal(false);
      setRecAmount('');
      setRecNote('');
      await onRefreshFinance();
    } finally {
      setIsSubmittingRecurring(false);
    }
  };

  const handleToggleRecurring = async (item: RecurringExpense) => {
    await fetch('/api/finance/recurring', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, storeId, isActive: !item.isActive }),
    });
    await onRefreshFinance();
  };

  const handleGenerateRecurringNow = async (item: RecurringExpense) => {
    const res = await fetch('/api/finance/recurring', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, storeId, action: 'generate_now' }),
    });
    if (res.ok) {
      await onRefreshFinance();
      await showAlert({
        title: 'Biaya Diterapkan',
        message: `Biaya "${item.category}" sebesar ${formatCurrency(item.amount)} berhasil dicatat untuk hari ini.`,
        variant: 'success',
      });
    }
  };

  const handleDeleteRecurring = async (id: string) => {
    const ok = await showConfirm({
      title: 'Hapus Template Biaya Berulang?',
      message: 'Template ini tidak akan menghasilkan biaya otomatis lagi di bulan berikutnya.',
      variant: 'danger',
      confirmText: 'Hapus',
    });
    if (!ok) return;
    await fetch(`/api/finance/recurring?id=${encodeURIComponent(id)}&storeId=${encodeURIComponent(storeId)}`, {
      method: 'DELETE',
    });
    await onRefreshFinance();
  };

  const handleExportPnlExcel = () => {
    const lines: string[] = [];
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

    lines.push(['LAPORAN LABA RUGI (P&L)', settings.storeName, `Periode: ${selectedMonth || 'Semua Waktu'}`].map(esc).join(','));
    lines.push('');
    lines.push(['RINGKASAN LABA RUGI', 'Nominal (Rp)'].map(esc).join(','));
    lines.push([`Omzet Penjualan (${pnlStats.trxCount} trx)`, pnlStats.revenue].map(esc).join(','));
    lines.push(['HPP (Modal Produk & Resep)', -pnlStats.cogs].map(esc).join(','));
    lines.push(['Laba Kotor (Gross Profit)', pnlStats.grossProfit].map(esc).join(','));
    lines.push(['Total Biaya Operasional', -pnlStats.totalExpenses].map(esc).join(','));
    lines.push([`Laba Bersih (Margin ${pnlStats.netMargin.toFixed(1)}%)`, pnlStats.netProfit].map(esc).join(','));
    lines.push('');

    if (monthlyTrend.length > 0) {
      lines.push(['TREN BULANAN', 'Omzet', 'HPP', 'Biaya Operasional', 'Laba Bersih'].map(esc).join(','));
      for (const m of monthlyTrend) {
        lines.push([m.label, m.revenue, m.cogs, m.expenses, m.netProfit].map(esc).join(','));
      }
      lines.push('');
    }

    lines.push(['RINCIAN BIAYA OPERASIONAL', 'Kategori', 'Keterangan', 'Sumber Dana', 'Nominal'].map(esc).join(','));
    for (const ex of pnlStats.filteredExp) {
      lines.push([ex.expenseDate, ex.category, ex.note || '-', ex.paymentSource, ex.amount].map(esc).join(','));
    }

    const csvContent = '\uFEFF' + lines.join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Laporan_Laba_Rugi_${selectedMonth || 'Semua'}_${Date.now()}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  if (!isUnlocked) {
    return (
      <div className="p-4 sm:p-6 max-w-4xl mx-auto">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-10 text-center">
          <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-800 mb-2">
            Add-On Operasional Kasir & Keuangan
          </h2>
          <p className="text-sm text-slate-600 max-w-xl mx-auto mb-6">
            Kontrol penuh laci kasir dan keuangan bisnis Anda: Buka/Tutup Shift Kasir (Z-Report),
            catatan Kas Masuk/Keluar, pencatatan Biaya Operasional, hingga Laporan Laba Rugi (Net Profit) otomatis.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left max-w-2xl mx-auto mb-6">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-bold text-xs text-slate-800 mb-1">Shift & Laci Kasir</div>
              <div className="text-xs text-slate-500">Hitung modal awal, penjualan tunai, selisih laci, & cetak Z-Report.</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-bold text-xs text-slate-800 mb-1">Kas Masuk & Keluar</div>
              <div className="text-xs text-slate-500">Catat pengeluaran harian dari laci kasir tanpa mengganggu omzet.</div>
            </div>
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
              <div className="font-bold text-xs text-slate-800 mb-1">Laporan Laba Rugi</div>
              <div className="text-xs text-slate-500">Hitung Omzet dikurangi HPP & Biaya Operasional secara otomatis.</div>
            </div>
          </div>
          <button
            onClick={() => setShowUpgradeModal(true)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 transition-colors shadow-sm"
          >
            <Wallet className="w-4 h-4" />
            <span>Aktifkan Add-On Sekarang</span>
          </button>
        </div>

        <UpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
          featureCode="advanced_reports"
          featureTitle="Operasional Kasir & Keuangan (Laba Rugi & Shift)"
          featureDescription="Kontrol shift kasir, arus kas masuk/keluar, biaya operasional, dan laporan laba rugi bersih."
          featureBenefits={[
            'Buka & Tutup Shift Kasir dengan cetak Z-Report (58mm/80mm)',
            'Catat Kas Masuk/Keluar (petty cash) per shift',
            'Pencatatan Biaya Operasional (sewa, listrik, gaji, kemasan)',
            'Laporan Laba Rugi (Omzet - HPP - Biaya = Laba Bersih)',
          ]}
          settings={settings}
          onUnlock={() => {
            const nextUnlocked = Array.from(new Set([...(settings.unlockedFeatures || []), 'advanced_reports']));
            onSaveSettings({ ...settings, unlockedFeatures: nextUnlocked });
            setShowUpgradeModal(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl min-w-0 mx-auto p-3 sm:p-6 space-y-4 sm:space-y-5 overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Wallet className="w-6 h-6 text-emerald-600" />
            <span>Operasional Kasir & Keuangan</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Kelola shift laci kasir, kas masuk/keluar, biaya operasional, dan laba bersih toko.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {!activeShift ? (
            <button
              onClick={() => setShowOpenShiftModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Buka Shift Kasir</span>
            </button>
          ) : (
            <button
              onClick={() => setClosingShiftTarget(activeShift)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 shadow-xs"
            >
              <Clock className="w-4 h-4" />
              <span>Tutup Shift Aktif</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-tab navigation */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'shifts' as const, label: 'Shift & Laci Kas', icon: Clock },
          { id: 'movements' as const, label: 'Kas Masuk / Keluar', icon: ArrowUpCircle },
          ...(isOwner
            ? [
                { id: 'expenses' as const, label: 'Biaya Operasional', icon: Receipt },
                { id: 'pnl' as const, label: 'Laba Rugi (P&L)', icon: TrendingUp },
              ]
            : []),
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: SHIFT & LACI KAS */}
      {activeSubTab === 'shifts' && (
        <div className="space-y-4">
          {activeShift && activeShiftLiveStats && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 sm:p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-600 text-white text-[11px] font-bold">
                    SHIFT AKTIF
                  </span>
                  <h3 className="font-bold text-slate-800 text-base mt-1">
                    Kasir: {activeShift.cashierName}
                  </h3>
                  <p className="text-xs text-slate-600">Dibuka: {formatDateTime(activeShift.openedAt)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => {
                      setMovementType('OUT');
                      setShowMovementModal(true);
                    }}
                    className="px-3 py-2 rounded-xl bg-white border border-emerald-300 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
                  >
                    + Kas Masuk/Keluar
                  </button>
                  <button
                    onClick={() => setClosingShiftTarget(activeShift)}
                    className="px-3 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700"
                  >
                    Tutup Shift
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
                <div className="bg-white rounded-xl p-3 border border-emerald-100 min-w-0">
                  <div className="text-[11px] text-slate-500">Modal Awal</div>
                  <div className="font-bold text-slate-800 text-sm truncate">{formatCurrency(activeShift.openingCash)}</div>
                </div>
                <div className="bg-white rounded-xl p-3 border border-emerald-100 min-w-0">
                  <div className="text-[11px] text-slate-500">Penjualan Tunai</div>
                  <div className="font-bold text-emerald-700 text-sm truncate">{formatCurrency(activeShiftLiveStats.cashSales)}</div>
                </div>
                <div className="bg-white rounded-xl p-3 border border-emerald-100 min-w-0">
                  <div className="text-[11px] text-slate-500">Kas Masuk / Keluar</div>
                  <div className="font-bold text-slate-800 text-xs sm:text-sm truncate">
                    +{formatCurrency(activeShiftLiveStats.cashIn)} / -{formatCurrency(activeShiftLiveStats.cashOut)}
                  </div>
                </div>
                <div className="bg-white rounded-xl p-3 border border-emerald-100 min-w-0">
                  <div className="text-[11px] text-slate-500">Non-Tunai (QRIS/Bank)</div>
                  <div className="font-bold text-indigo-700 text-sm truncate">{formatCurrency(activeShiftLiveStats.nonCashSales)}</div>
                </div>
                <div className="col-span-2 sm:col-span-1 bg-white rounded-xl p-3 border border-emerald-200 min-w-0">
                  <div className="text-[11px] text-slate-500">Estimasi Uang Laci</div>
                  <div className="font-bold text-slate-900 text-sm truncate">
                    {settings.blindCloseShift && !isOwner ? 'Tersembunyi (Blind)' : formatCurrency(activeShiftLiveStats.expected)}
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 font-bold text-sm text-slate-800">
              Riwayat Shift Kasir
            </div>
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[720px]">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Kasir & Waktu</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Modal Awal</th>
                    <th className="px-4 py-3 text-right">Ekspektasi Laci</th>
                    <th className="px-4 py-3 text-right">Uang Fisik</th>
                    <th className="px-4 py-3 text-right">Selisih</th>
                    <th className="px-4 py-3 text-center">Z-Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shifts.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        Belum ada data shift kasir. Klik &quot;Buka Shift Kasir&quot; untuk memulai.
                      </td>
                    </tr>
                  ) : (
                    shifts.map((s) => (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-800">{s.cashierName}</div>
                          <div className="text-[11px] text-slate-500">
                            {formatDateTime(s.openedAt)}
                            {s.closedAt ? ` → ${formatDateTime(s.closedAt)}` : ''}
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              s.status === 'OPEN'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {s.status === 'OPEN' ? 'AKTIF' : 'SELESAI'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-medium">{formatCurrency(s.openingCash)}</td>
                        <td className="px-4 py-3 text-right font-medium">
                          {s.status === 'OPEN' && settings.blindCloseShift && !isOwner
                            ? '***'
                            : formatCurrency(s.expectedCash)}
                        </td>
                        <td className="px-4 py-3 text-right font-medium">
                          {s.actualCash === null || s.actualCash === undefined ? '-' : formatCurrency(s.actualCash)}
                        </td>
                        <td className="px-4 py-3 text-right font-bold">
                          {s.difference === null || s.difference === undefined ? (
                            '-'
                          ) : (
                            <span
                              className={
                                s.difference === 0
                                  ? 'text-emerald-600'
                                  : s.difference < 0
                                  ? 'text-rose-600'
                                  : 'text-amber-600'
                              }
                            >
                              {s.difference > 0 ? '+' : ''}
                              {formatCurrency(s.difference)}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {s.status === 'CLOSED' && (
                            <button
                              onClick={() => setZReportShift(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 font-semibold"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Cetak</span>
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: KAS MASUK / KELUAR */}
      {activeSubTab === 'movements' && (
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              Catat arus kas non-penjualan (misal tambah uang kembalian atau beli keperluan mendadak dari laci).
            </p>
            <button
              onClick={() => setShowMovementModal(true)}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Kas Masuk / Keluar</span>
            </button>
          </div>

          <div className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Waktu</th>
                    <th className="px-4 py-3">Jenis</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3">Keterangan</th>
                    <th className="px-4 py-3">Petugas</th>
                    <th className="px-4 py-3 text-right">Nominal</th>
                    <th className="px-4 py-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {movements.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        Belum ada catatan kas masuk/keluar.
                      </td>
                    </tr>
                  ) : (
                    movements.map((m) => (
                      <tr key={m.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 text-slate-500">{formatDateTime(m.createdAt)}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              m.type === 'IN'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-rose-100 text-rose-700'
                            }`}
                          >
                            {m.type === 'IN' ? <ArrowDownCircle className="w-3 h-3" /> : <ArrowUpCircle className="w-3 h-3" />}
                            {m.type === 'IN' ? 'KAS MASUK' : 'KAS KELUAR'}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-800">{m.category}</td>
                        <td className="px-4 py-3 text-slate-600">{m.note || '-'}</td>
                        <td className="px-4 py-3 text-slate-600">{m.createdBy}</td>
                        <td className={`px-4 py-3 text-right font-bold ${m.type === 'IN' ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {m.type === 'IN' ? '+' : '-'}{formatCurrency(m.amount)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => handleDeleteMovement(m.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BIAYA OPERASIONAL */}
      {activeSubTab === 'expenses' && isOwner && (
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              Catat biaya sewa, listrik, gaji, packaging, dan operasional untuk menghitung Laba Bersih.
            </p>
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                onClick={() => setShowRecurringModal(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-800 text-xs font-bold hover:bg-slate-50"
              >
                <CalendarClock className="w-4 h-4 text-indigo-600" />
                <span>+ Biaya Berulang</span>
              </button>
              <button
                onClick={() => setShowExpenseModal(true)}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                <Plus className="w-4 h-4" />
                <span>Catat Biaya</span>
              </button>
            </div>
          </div>

          {/* Template Biaya Berulang (Tiap Tanggal 1) */}
          <div className="w-full max-w-full min-w-0 bg-indigo-50/60 rounded-2xl border border-indigo-200 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CalendarClock className="w-4 h-4 text-indigo-600 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-slate-800">Template Biaya Berulang Otomatis</div>
                  <div className="text-[11px] text-slate-500">
                    Otomatis dicatat ke Biaya Operasional setiap tanggal jatuh tempo (default tanggal 1).
                  </div>
                </div>
              </div>
            </div>

            {recurringExpenses.length === 0 ? (
              <div className="text-xs text-slate-500 bg-white/80 rounded-xl p-3 border border-indigo-100">
                Belum ada template biaya berulang (misal Sewa Ruko, Gaji Karyawan, Internet). Klik &quot;+ Biaya Berulang&quot; untuk membuat.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {recurringExpenses.map((rec) => (
                  <div key={rec.id} className="bg-white rounded-xl p-3 border border-indigo-100 flex flex-col justify-between gap-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-slate-800 truncate">{rec.category}</div>
                        <div className="text-[11px] text-slate-500 truncate">{rec.note || 'Tanpa keterangan'}</div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                          rec.isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        Tgl {rec.dayOfMonth}
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                      <span className="font-bold text-xs text-rose-700">{formatCurrency(rec.amount)}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleGenerateRecurringNow(rec)}
                          className="px-2 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-[10px] font-bold hover:bg-indigo-100"
                          title="Catat biaya ini sekarang"
                        >
                          Terapkan
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleRecurring(rec)}
                          className="px-2 py-1 rounded-lg bg-slate-100 text-slate-700 text-[10px] font-semibold hover:bg-slate-200"
                        >
                          {rec.isActive ? 'Nonaktif' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRecurring(rec.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3">Kategori</th>
                    <th className="px-4 py-3">Keterangan</th>
                    <th className="px-4 py-3">Sumber Dana</th>
                    <th className="px-4 py-3 text-right">Nominal</th>
                    <th className="px-4 py-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {expenses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                        Belum ada biaya operasional tercatat.
                      </td>
                    </tr>
                  ) : (
                    expenses.map((ex) => (
                      <tr key={ex.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium text-slate-700">{ex.expenseDate}</td>
                        <td className="px-4 py-3 font-bold text-slate-800">{ex.category}</td>
                        <td className="px-4 py-3 text-slate-600">{ex.note || '-'}</td>
                        <td className="px-4 py-3 text-slate-600">{ex.paymentSource}</td>
                        <td className="px-4 py-3 text-right font-bold text-rose-700">{formatCurrency(ex.amount)}</td>
                        <td className="px-4 py-3 text-center">
                          <button
                            onClick={() => handleDeleteExpense(ex.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: LABA RUGI (P&L) */}
      {activeSubTab === 'pnl' && isOwner && (
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Calculator className="w-4 h-4 text-emerald-600" />
              <span>Periode Laporan Laba Rugi</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              />
              {selectedMonth && (
                <button
                  onClick={() => setSelectedMonth('')}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 text-xs font-semibold text-slate-600 hover:bg-slate-200"
                >
                  Semua Waktu
                </button>
              )}
              <button
                type="button"
                onClick={handleExportPnlExcel}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Excel / CSV</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPnlPrintModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak / PDF</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Omzet Penjualan ({pnlStats.trxCount} trx)</div>
              <div className="text-xl font-bold text-slate-900 mt-1">{formatCurrency(pnlStats.revenue)}</div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">HPP (Modal Produk &amp; Resep)</div>
              <div className="text-xl font-bold text-amber-700 mt-1">-{formatCurrency(pnlStats.cogs)}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Laba Kotor: {formatCurrency(pnlStats.grossProfit)}
                {autoRecipeProductCount > 0 && ` • ${autoRecipeProductCount} menu HPP resep otomatis`}
              </div>
            </div>
            <div className="bg-white rounded-2xl border border-slate-200 p-4">
              <div className="text-xs text-slate-500">Total Biaya Operasional</div>
              <div className="text-xl font-bold text-rose-700 mt-1">-{formatCurrency(pnlStats.totalExpenses)}</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                {pnlStats.filteredExp.length} item pengeluaran
              </div>
            </div>
          </div>

          <div
            className={`rounded-2xl border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              pnlStats.netProfit >= 0
                ? 'bg-emerald-50 border-emerald-200'
                : 'bg-rose-50 border-rose-200'
            }`}
          >
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-slate-600 flex items-center gap-1.5">
                <DollarSign className="w-4 h-4" />
                <span>Laba Bersih (Net Profit)</span>
              </div>
              <div
                className={`text-2xl sm:text-3xl font-extrabold mt-1 ${
                  pnlStats.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {formatCurrency(pnlStats.netProfit)}
              </div>
            </div>
            <div className="text-left sm:text-right">
              <div className="text-xs text-slate-500">Margin Bersih</div>
              <div className="text-lg font-bold text-slate-800">{pnlStats.netMargin.toFixed(1)}%</div>
            </div>
          </div>

          {/* GRAFIK TREN BULANAN */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                <BarChart3 className="w-4 h-4 text-emerald-600" />
                <span>Grafik Tren Bulanan (Omzet vs HPP vs Biaya vs Laba Bersih)</span>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold">
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-slate-800 inline-block" /> Omzet</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-amber-500 inline-block" /> HPP</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-rose-500 inline-block" /> Biaya Ops</span>
                <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" /> Laba Bersih</span>
              </div>
            </div>

            {monthlyTrend.length === 0 ? (
              <div className="text-center text-xs text-slate-400 py-8">
                Belum ada data transaksi atau biaya untuk ditampilkan dalam grafik.
              </div>
            ) : (
              (() => {
                const maxVal = Math.max(
                  1,
                  ...monthlyTrend.flatMap((m) => [m.revenue, m.cogs, m.expenses, Math.abs(m.netProfit)])
                );
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3 pt-2">
                    {monthlyTrend.map((m) => {
                      const hRev = Math.max(4, Math.round((m.revenue / maxVal) * 100));
                      const hCogs = Math.max(4, Math.round((m.cogs / maxVal) * 100));
                      const hExp = Math.max(4, Math.round((m.expenses / maxVal) * 100));
                      const hNet = Math.max(4, Math.round((Math.max(0, m.netProfit) / maxVal) * 100));
                      return (
                        <div key={m.month} className="bg-slate-50 rounded-xl p-3 border border-slate-100 flex flex-col justify-between gap-2">
                          <div className="h-28 flex items-end justify-center gap-1.5 border-b border-slate-200 pb-2">
                            <div
                              title={`Omzet: ${formatCurrency(m.revenue)}`}
                              style={{ height: `${hRev}%` }}
                              className="w-3 bg-slate-800 rounded-t-xs transition-all"
                            />
                            <div
                              title={`HPP: ${formatCurrency(m.cogs)}`}
                              style={{ height: `${hCogs}%` }}
                              className="w-3 bg-amber-500 rounded-t-xs transition-all"
                            />
                            <div
                              title={`Biaya Ops: ${formatCurrency(m.expenses)}`}
                              style={{ height: `${hExp}%` }}
                              className="w-3 bg-rose-500 rounded-t-xs transition-all"
                            />
                            <div
                              title={`Laba Bersih: ${formatCurrency(m.netProfit)}`}
                              style={{ height: `${hNet}%` }}
                              className={`w-3 rounded-t-xs transition-all ${m.netProfit >= 0 ? 'bg-emerald-600' : 'bg-rose-700'}`}
                            />
                          </div>
                          <div className="text-center">
                            <div className="text-xs font-bold text-slate-800">{m.label}</div>
                            <div className={`text-[10px] font-bold ${m.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                              {formatCurrency(m.netProfit)}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()
            )}
          </div>
        </div>
      )}

      {/* MODAL BUKA SHIFT */}
      {showOpenShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleOpenShift} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-800">Buka Shift Kasir</h3>
              <button type="button" onClick={() => setShowOpenShiftModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kasir Bertugas</label>
              <input
                type="text"
                readOnly
                value={currentUser.name || settings.cashierName || 'Kasir'}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-700"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Modal Awal Laci (Rp)</label>
              <input
                type="number"
                min={0}
                required
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Catatan (Opsional)</label>
              <input
                type="text"
                placeholder="Misal: Shift pagi, uang pecahan lengkap"
                value={openShiftNote}
                onChange={(e) => setOpenShiftNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowOpenShiftModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingShift}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60"
              >
                {isSubmittingShift && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Mulai Shift</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL TUTUP SHIFT */}
      {closingShiftTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleCloseShift} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-800">Tutup Shift Kasir</h3>
              <button type="button" onClick={() => setClosingShiftTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div>Kasir: <span className="font-bold">{closingShiftTarget.cashierName}</span></div>
              {(!settings.blindCloseShift || isOwner) && activeShiftLiveStats && (
                <div>Estimasi Uang di Laci: <span className="font-bold text-emerald-700">{formatCurrency(activeShiftLiveStats.expected)}</span></div>
              )}
              {settings.blindCloseShift && !isOwner && (
                <div className="text-amber-700 font-semibold">Mode Blind Close aktif: hitung uang fisik laci secara manual.</div>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Total Uang Fisik di Laci (Rp)</label>
              <input
                type="number"
                min={0}
                required
                placeholder="Masukkan hasil hitung uang fisik"
                value={actualCashInput}
                onChange={(e) => setActualCashInput(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Catatan Tutup Shift (Opsional)</label>
              <input
                type="text"
                placeholder="Misal: Keterangan jika ada selisih"
                value={closeShiftNote}
                onChange={(e) => setCloseShiftNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setClosingShiftTarget(null)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingShift}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-60"
              >
                {isSubmittingShift && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan &amp; Cetak Z-Report</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL KAS MASUK / KELUAR */}
      {showMovementModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleAddMovement} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-800">Catat Kas Masuk / Keluar</h3>
              <button type="button" onClick={() => setShowMovementModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMovementType('IN')}
                className={`py-2 rounded-xl text-xs font-bold border ${
                  movementType === 'IN' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Kas Masuk (+)
              </button>
              <button
                type="button"
                onClick={() => setMovementType('OUT')}
                className={`py-2 rounded-xl text-xs font-bold border ${
                  movementType === 'OUT' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-slate-600 border-slate-200'
                }`}
              >
                Kas Keluar (-)
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kategori</label>
              <input
                type="text"
                required
                value={movementCategory}
                onChange={(e) => setMovementCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nominal (Rp)</label>
              <input
                type="number"
                min={1}
                required
                value={movementAmount}
                onChange={(e) => setMovementAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Keterangan</label>
              <input
                type="text"
                placeholder="Misal: Beli es batu 2 kantong"
                value={movementNote}
                onChange={(e) => setMovementNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowMovementModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingMovement}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60"
              >
                {isSubmittingMovement && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL BIAYA OPERASIONAL */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleAddExpense} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-800">Catat Biaya Operasional</h3>
              <button type="button" onClick={() => setShowExpenseModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal</label>
                <input
                  type="date"
                  required
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Sumber Dana</label>
                <select
                  value={expenseSource}
                  onChange={(e) => setExpenseSource(e.target.value as 'Laci Kasir' | 'Transfer/Bank')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  <option value="Transfer/Bank">Transfer/Bank</option>
                  <option value="Laci Kasir">Laci Kasir</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kategori Biaya</label>
              <select
                value={expenseCategory}
                onChange={(e) => setExpenseCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              {recCategory === 'Gaji Karyawan' && settings?.unlockedFeatures?.includes('employee_management') && (
                <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  Add-on <b>Karyawan &amp; Gaji</b> aktif. Gaji dari Payroll otomatis tercatat ke Biaya Operasional (hindari ganda).
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Nominal (Rp)</label>
              <input
                type="number"
                min={1}
                required
                value={expenseAmount}
                onChange={(e) => setExpenseAmount(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Keterangan</label>
              <input
                type="text"
                placeholder="Misal: Token listrik bulan Desember"
                value={expenseNote}
                onChange={(e) => setExpenseNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowExpenseModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingExpense}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60"
              >
                {isSubmittingExpense && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Biaya</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL TEMPLATE BIAYA BERULANG */}
      {showRecurringModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleAddRecurring} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-800">Buat Template Biaya Berulang</h3>
              <button type="button" onClick={() => setShowRecurringModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Kategori Biaya</label>
              <select
                value={recCategory}
                onChange={(e) => setRecCategory(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              {recCategory === 'Gaji Karyawan' && settings?.unlockedFeatures?.includes('employee_management') && (
                <p className="mt-1.5 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                  Add-on <b>Karyawan &amp; Gaji</b> aktif. Gaji dari Payroll otomatis tercatat ke Biaya Operasional (hindari ganda).
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={recAmount}
                  onChange={(e) => setRecAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tanggal Tiap Bulan (1–28)</label>
                <input
                  type="number"
                  min={1}
                  max={28}
                  required
                  value={recDayOfMonth}
                  onChange={(e) => setRecDayOfMonth(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Keterangan</label>
              <input
                type="text"
                placeholder="Misal: Sewa ruko bulanan / WiFi Biznet"
                value={recNote}
                onChange={(e) => setRecNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowRecurringModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">
                Batal
              </button>
              <button
                type="submit"
                disabled={isSubmittingRecurring}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 disabled:opacity-60"
              >
                {isSubmittingRecurring && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Template</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL Z-REPORT */}
      <ShiftZReportModal
        shift={zReportShift}
        settings={settings}
        onClose={() => setZReportShift(null)}
      />

      {/* MODAL CETAK / EXPORT PDF LABA RUGI */}
      <PnlPrintModal
        isOpen={showPnlPrintModal}
        onClose={() => setShowPnlPrintModal(false)}
        settings={settings}
        selectedMonth={selectedMonth}
        pnlStats={pnlStats}
        monthlyTrend={monthlyTrend}
      />
    </div>
  );
};
