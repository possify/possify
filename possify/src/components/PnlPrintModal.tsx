'use client';

import React from 'react';
import { Printer, X, FileText } from 'lucide-react';
import type { OperationalExpense, StoreSettings } from '../types/pos';
import { formatCurrency } from '../utils/format';

export interface MonthlyPnlPoint {
  month: string; // YYYY-MM
  label: string;
  revenue: number;
  cogs: number;
  expenses: number;
  netProfit: number;
}

interface PnlPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: StoreSettings;
  selectedMonth: string;
  pnlStats: {
    trxCount: number;
    revenue: number;
    cogs: number;
    grossProfit: number;
    totalExpenses: number;
    netProfit: number;
    netMargin: number;
    filteredExp: OperationalExpense[];
  };
  monthlyTrend: MonthlyPnlPoint[];
}

export const PnlPrintModal: React.FC<PnlPrintModalProps> = ({
  isOpen,
  onClose,
  settings,
  selectedMonth,
  pnlStats,
  monthlyTrend,
}) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2 text-slate-800">
            <FileText className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-base">Laporan Laba Rugi (Siap Cetak / PDF)</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-100">
          <div id="pnl-print-area" className="bg-white p-6 sm:p-8 rounded-xl border border-slate-200 text-slate-800 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-4 gap-2">
              <div>
                <h2 className="text-lg font-extrabold uppercase tracking-tight">{settings.storeName}</h2>
                <p className="text-xs text-slate-500">{settings.address || '-'}</p>
              </div>
              <div className="sm:text-right">
                <div className="text-sm font-bold text-emerald-700">LAPORAN LABA RUGI (P&amp;L)</div>
                <div className="text-xs text-slate-500">
                  Periode: {selectedMonth || 'Semua Waktu'}
                </div>
              </div>
            </div>

            {/* Ringkasan Laba Rugi */}
            <table className="w-full text-xs border border-slate-200">
              <tbody className="divide-y divide-slate-200">
                <tr>
                  <td className="px-4 py-2.5 font-semibold">Omzet Penjualan ({pnlStats.trxCount} Transaksi)</td>
                  <td className="px-4 py-2.5 text-right font-bold">{formatCurrency(pnlStats.revenue)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">HPP / Modal Produk &amp; Resep Terjual</td>
                  <td className="px-4 py-2.5 text-right text-amber-700 font-semibold">-{formatCurrency(pnlStats.cogs)}</td>
                </tr>
                <tr className="bg-slate-50">
                  <td className="px-4 py-2.5 font-bold">Laba Kotor (Gross Profit)</td>
                  <td className="px-4 py-2.5 text-right font-bold">{formatCurrency(pnlStats.grossProfit)}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2.5 text-slate-600">Total Biaya Operasional ({pnlStats.filteredExp.length} entri)</td>
                  <td className="px-4 py-2.5 text-right text-rose-700 font-semibold">-{formatCurrency(pnlStats.totalExpenses)}</td>
                </tr>
                <tr className="bg-emerald-50">
                  <td className="px-4 py-3 font-extrabold text-sm">LABA BERSIH (NET PROFIT) — Margin {pnlStats.netMargin.toFixed(1)}%</td>
                  <td className={`px-4 py-3 text-right font-extrabold text-sm ${pnlStats.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {formatCurrency(pnlStats.netProfit)}
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Tren Bulanan */}
            {monthlyTrend.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase text-slate-600 mb-2">Perbandingan Bulanan</h4>
                <table className="w-full text-[11px] border border-slate-200">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-left">Bulan</th>
                      <th className="px-3 py-2 text-right">Omzet</th>
                      <th className="px-3 py-2 text-right">HPP</th>
                      <th className="px-3 py-2 text-right">Biaya Ops</th>
                      <th className="px-3 py-2 text-right">Laba Bersih</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {monthlyTrend.map((m) => (
                      <tr key={m.month}>
                        <td className="px-3 py-1.5 font-semibold">{m.label}</td>
                        <td className="px-3 py-1.5 text-right">{formatCurrency(m.revenue)}</td>
                        <td className="px-3 py-1.5 text-right text-amber-700">{formatCurrency(m.cogs)}</td>
                        <td className="px-3 py-1.5 text-right text-rose-700">{formatCurrency(m.expenses)}</td>
                        <td className={`px-3 py-1.5 text-right font-bold ${m.netProfit >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {formatCurrency(m.netProfit)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Rincian Biaya Operasional */}
            {pnlStats.filteredExp.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase text-slate-600 mb-2">Rincian Biaya Operasional</h4>
                <table className="w-full text-[11px] border border-slate-200">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-3 py-2 text-left">Tanggal</th>
                      <th className="px-3 py-2 text-left">Kategori</th>
                      <th className="px-3 py-2 text-left">Keterangan</th>
                      <th className="px-3 py-2 text-left">Sumber</th>
                      <th className="px-3 py-2 text-right">Nominal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {pnlStats.filteredExp.map((ex) => (
                      <tr key={ex.id}>
                        <td className="px-3 py-1.5">{ex.expenseDate}</td>
                        <td className="px-3 py-1.5 font-semibold">{ex.category}</td>
                        <td className="px-3 py-1.5">{ex.note || '-'}</td>
                        <td className="px-3 py-1.5">{ex.paymentSource}</td>
                        <td className="px-3 py-1.5 text-right font-semibold">{formatCurrency(ex.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-4 border-t border-slate-100 bg-white flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-100"
          >
            Tutup
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold bg-slate-900 text-white hover:bg-slate-800"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak / Simpan PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
