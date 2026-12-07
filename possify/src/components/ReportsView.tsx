'use client';

import React, { useMemo, useState } from 'react';
import { 
  BarChart3, 
  DollarSign, 
  Receipt, 
  ShoppingBag, 
  TrendingUp, 
  Printer, 
  Download, 
  Calendar,
  CreditCard,
  Banknote,
  QrCode,
  CheckCircle2,
  CloudOff,
  RefreshCw,
  Search,
  Filter,
  RotateCcw
} from 'lucide-react';
import { Transaction, StoreSettings } from '../types/pos';
import { formatCurrency, formatDateTime } from '../utils/format';
import { useDialog } from './DialogProvider';

interface ReportsViewProps {
  transactions: Transaction[];
  onOpenReceipt: (transaction: Transaction) => void;
  settings: StoreSettings;
  pendingSyncIds?: string[];
  onManualSync?: () => void;
  isSyncing?: boolean;
  isOnline?: boolean;
}

export const ReportsView: React.FC<ReportsViewProps> = ({
  transactions,
  onOpenReceipt,
  settings,
  pendingSyncIds = [],
  onManualSync,
  isSyncing = false,
  isOnline = true,
}) => {
  const { showAlert } = useDialog();

  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | 'month' | 'custom'>('month');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [paymentFilter, setPaymentFilter] = useState<'ALL' | 'TUNAI' | 'QRIS' | 'TRANSFER' | 'DEBIT'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const pendingIdSet = useMemo(() => new Set(pendingSyncIds), [pendingSyncIds]);

  const isFilterActive =
    datePreset !== 'month' || paymentFilter !== 'ALL' || searchQuery.trim().length > 0;

  const resetFilters = () => {
    setDatePreset('month');
    setStartDate('');
    setEndDate('');
    setPaymentFilter('ALL');
    setSearchQuery('');
  };

  const filteredTransactions = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
    const startOf7Days = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
    const customStart = startDate ? new Date(`${startDate}T00:00:00`) : null;
    const customEnd = endDate ? new Date(`${endDate}T23:59:59.999`) : null;
    const q = searchQuery.trim().toLowerCase();

    return transactions.filter((t) => {
      const txDate = new Date(t.createdAt);
      if (datePreset === 'today' && txDate < startOfToday) return false;
      if (datePreset === '7d' && txDate < startOf7Days) return false;
      if (datePreset === 'month' && txDate < startOfMonth) return false;
      if (datePreset === 'custom') {
        if (customStart && txDate < customStart) return false;
        if (customEnd && txDate > customEnd) return false;
      }

      if (paymentFilter !== 'ALL' && (t.paymentMethod || 'TUNAI') !== paymentFilter) {
        return false;
      }

      if (q) {
        const matchInvoice = (t.invoiceNumber || '').toLowerCase().includes(q);
        const matchCustomer = (t.customerName || '').toLowerCase().includes(q);
        const matchCashier = (t.cashierName || '').toLowerCase().includes(q);
        if (!matchInvoice && !matchCustomer && !matchCashier) return false;
      }

      return true;
    });
  }, [transactions, datePreset, startDate, endDate, paymentFilter, searchQuery]);

  // Metrics calculation
  const totalRevenue = useMemo(() => {
    return filteredTransactions.reduce((acc, t) => acc + t.totalAmount, 0);
  }, [filteredTransactions]);

  const totalTransactionsCount = filteredTransactions.length;

  const averageBasket = totalTransactionsCount > 0 ? totalRevenue / totalTransactionsCount : 0;

  // Breakdown by payment method
  const paymentBreakdown = useMemo(() => {
    const summary: Record<string, { count: number; total: number }> = {
      TUNAI: { count: 0, total: 0 },
      QRIS: { count: 0, total: 0 },
      TRANSFER: { count: 0, total: 0 },
      DEBIT: { count: 0, total: 0 },
    };
    filteredTransactions.forEach((t) => {
      const method = t.paymentMethod || 'TUNAI';
      if (!summary[method]) summary[method] = { count: 0, total: 0 };
      summary[method].count += 1;
      summary[method].total += t.totalAmount;
    });
    return summary;
  }, [filteredTransactions]);

  // Export to CSV
  const handleExportCSV = () => {
    if (filteredTransactions.length === 0) {
      void showAlert({
        title: 'Data Kosong',
        message: 'Tidak ada transaksi yang sesuai filter untuk diexport.',
        variant: 'info',
      });
      return;
    }

    const headers = ['No Invoice', 'Tanggal & Waktu', 'Kasir', 'Pelanggan', 'Metode Bayar', 'Subtotal', 'Diskon', 'Pajak', 'Total Bayar', 'Status Sync'];
    const rows = filteredTransactions.map((t) => {
      const isPending = pendingIdSet.has(t.id) || (t.invoiceNumber && pendingIdSet.has(t.invoiceNumber));
      return [
        t.invoiceNumber,
        `"${new Date(t.createdAt).toLocaleString('id-ID')}"`,
        `"${t.cashierName}"`,
        `"${t.customerName}"`,
        t.paymentMethod,
        t.subtotal,
        t.discountAmount,
        t.taxAmount,
        t.totalAmount,
        isPending ? 'Tertunda (Offline)' : 'Tersinkron',
      ];
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Laporan_Transaksi_Possify_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="w-full max-w-7xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 space-y-4 sm:space-y-6 box-border">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4 bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs min-w-0">
        <div className="min-w-0">
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-600 shrink-0" />
            <span className="truncate">Laporan & Riwayat Penjualan</span>
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Pantau arus kas, rincian omset kasir, dan cetak ulang nota transaksi
          </p>
        </div>

        <button
          onClick={handleExportCSV}
          className="w-full sm:w-auto flex items-center justify-center gap-2 px-4 py-2.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-xl text-sm font-semibold shadow-xs transition-colors shrink-0"
        >
          <Download className="w-4 h-4 text-emerald-600" />
          <span>Export Excel/CSV</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
            <Filter className="w-4 h-4 text-emerald-600" />
            <span>Filter Laporan</span>
          </div>
          {isFilterActive && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filter</span>
            </button>
          )}
        </div>

        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center">
          {/* Date Presets */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'today', label: 'Hari Ini' },
                { id: '7d', label: '7 Hari' },
                { id: 'month', label: 'Bulan Ini' },
                { id: 'custom', label: 'Pilih Tanggal' },
              ] as const
            ).map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => setDatePreset(preset.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                  datePreset === preset.id
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Search & Payment Filter */}
          <div className="flex-1 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari No. Invoice, pelanggan, atau kasir..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>

            <select
              value={paymentFilter}
              onChange={(e) =>
                setPaymentFilter(e.target.value as 'ALL' | 'TUNAI' | 'QRIS' | 'TRANSFER' | 'DEBIT')
              }
              className="px-3 py-1.5 text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ALL">Semua Metode</option>
              <option value="TUNAI">Tunai</option>
              <option value="QRIS">QRIS</option>
              <option value="TRANSFER">Transfer</option>
              <option value="DEBIT">Debit</option>
            </select>
          </div>
        </div>

        {/* Custom Date Range Inputs */}
        {datePreset === 'custom' && (
          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 text-xs">
            <Calendar className="w-4 h-4 text-slate-400" />
            <span className="text-slate-600 font-medium">Dari:</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
            <span className="text-slate-600 font-medium">Sampai:</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
          </div>
        )}
      </div>

      {/* KPI Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <DollarSign className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider truncate">
              Total Omset
            </p>
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 truncate">
              {formatCurrency(totalRevenue)}
            </h3>
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Receipt className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider truncate">
              Total Transaksi
            </p>
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 truncate">
              {totalTransactionsCount} Struk
            </h3>
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <TrendingUp className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider truncate">
              Rata-rata Nota
            </p>
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 truncate">
              {formatCurrency(averageBasket)}
            </h3>
          </div>
        </div>

        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3.5 min-w-0">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl bg-purple-50 text-purple-600 flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <p className="text-[11px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider truncate">
              Pembayaran QRIS
            </p>
            <h3 className="text-lg sm:text-xl font-extrabold text-slate-900 mt-0.5 truncate">
              {formatCurrency(paymentBreakdown.QRIS?.total || 0)}
            </h3>
          </div>
        </div>
      </div>

      {/* Payment methods breakdown bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex flex-wrap items-center justify-between gap-3 text-xs min-w-0">
        <span className="font-bold text-slate-700">Rincian Metode Pembayaran:</span>
        <div className="flex flex-wrap gap-3 sm:gap-4">
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <Banknote className="w-4 h-4 text-emerald-600 shrink-0" />
            Tunai: <b className="text-slate-900">{formatCurrency(paymentBreakdown.TUNAI?.total || 0)}</b> ({paymentBreakdown.TUNAI?.count || 0})
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <QrCode className="w-4 h-4 text-teal-600 shrink-0" />
            QRIS: <b className="text-slate-900">{formatCurrency(paymentBreakdown.QRIS?.total || 0)}</b> ({paymentBreakdown.QRIS?.count || 0})
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-600">
            <CreditCard className="w-4 h-4 text-blue-600 shrink-0" />
            Transfer: <b className="text-slate-900">{formatCurrency(paymentBreakdown.TRANSFER?.total || 0)}</b> ({paymentBreakdown.TRANSFER?.count || 0})
          </span>
        </div>
      </div>

      {/* Transactions Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden min-w-0 max-w-full">
        <div className="px-4 sm:px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h3 className="font-bold text-sm text-slate-900">Riwayat Transaksi Terakhir</h3>
            <span className="text-xs text-slate-500">
              ({filteredTransactions.length}
              {isFilterActive ? ` dari ${transactions.length}` : ''} transaksi)
            </span>
          </div>

          {pendingSyncIds && pendingSyncIds.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                <CloudOff className="w-3.5 h-3.5 text-amber-600" />
                <span>{pendingSyncIds.length} Belum Tersinkron</span>
              </span>
              {onManualSync && (
                <button
                  type="button"
                  onClick={onManualSync}
                  disabled={isSyncing || !isOnline}
                  className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white font-bold text-[11px] rounded-lg shadow-2xs transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin' : ''}`} />
                  <span>{isSyncing ? 'Menyinkronkan...' : 'Sinkronkan Sekarang'}</span>
                </button>
              )}
            </div>
          )}
        </div>

        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="px-5 py-3.5">No. Invoice</th>
                <th className="px-4 py-3.5">Waktu Transaksi</th>
                <th className="px-4 py-3.5">Pelanggan</th>
                <th className="px-4 py-3.5 text-center">Item</th>
                <th className="px-4 py-3.5">Metode</th>
                <th className="px-4 py-3.5 text-right">Total Transaksi</th>
                <th className="px-4 py-3.5 text-center">Status Cloud</th>
                <th className="px-5 py-3.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredTransactions.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-6 py-12 text-center text-slate-400">
                    {transactions.length === 0
                      ? 'Belum ada transaksi tersimpan. Lakukan transaksi pertama di menu Kasir!'
                      : 'Tidak ada transaksi yang sesuai dengan filter.'}
                  </td>
                </tr>
              ) : (
                filteredTransactions.map((t) => {
                  const isPending = pendingIdSet.has(t.id) || (t.invoiceNumber && pendingIdSet.has(t.invoiceNumber));
                  return (
                    <tr key={t.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-bold text-slate-800">
                        {t.invoiceNumber}
                      </td>
                      <td className="px-4 py-3.5 text-slate-500">
                        {formatDateTime(t.createdAt)}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800">
                        {t.customerName}
                      </td>
                      <td className="px-4 py-3.5 text-center font-semibold text-slate-600">
                        {t.items.reduce((a, b) => a + b.quantity, 0)} item
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 font-bold text-[10px] text-slate-700">
                          {t.paymentMethod}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-extrabold text-emerald-700 text-sm">
                        {formatCurrency(t.totalAmount)}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {isPending ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <CloudOff className="w-2.5 h-2.5" />
                            <span>Tertunda</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 className="w-2.5 h-2.5" />
                            <span>Tersinkron</span>
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          onClick={() => onOpenReceipt(t)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-700 rounded-lg text-xs font-semibold transition-colors"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Cetak Ulang</span>
                        </button>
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
  );
};
