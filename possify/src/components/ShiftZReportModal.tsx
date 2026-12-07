'use client';

import React from 'react';
import { Printer, X, CheckCircle2 } from 'lucide-react';
import { CashierShift, StoreSettings } from '../types/pos';
import { formatCurrency, formatDateTime } from '../utils/format';

interface ShiftZReportModalProps {
  shift: CashierShift | null;
  settings: StoreSettings;
  onClose: () => void;
}

export const ShiftZReportModal: React.FC<ShiftZReportModalProps> = ({
  shift,
  settings,
  onClose,
}) => {
  if (!shift) return null;

  const diff = Number(shift.difference ?? 0);
  const diffLabel =
    diff === 0 ? 'PAS (0)' : diff > 0 ? `+${formatCurrency(diff)} (LEBIH)` : `${formatCurrency(diff)} (KURANG)`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-emerald-50">
          <div className="flex items-center gap-2 text-emerald-800">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-base">Rekap Tutup Shift (Z-Report)</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-slate-100 flex justify-center">
          <div
            id="receipt-print-area"
            className={`bg-white p-5 shadow-sm border border-slate-200 text-slate-800 font-mono text-xs leading-relaxed ${
              settings.paperSize === '58mm' ? 'w-[260px]' : 'w-[320px]'
            }`}
          >
            <div className="text-center border-b border-dashed border-slate-300 pb-3 mb-3">
              <div className="font-bold text-sm uppercase">{settings.storeName}</div>
              <div className="font-bold text-xs mt-1">REKAP TUTUP SHIFT (Z-REPORT)</div>
            </div>

            <div className="space-y-1 border-b border-dashed border-slate-300 pb-3 mb-3 text-[11px]">
              <div className="flex justify-between">
                <span>Kasir</span>
                <span className="font-bold">{shift.cashierName}</span>
              </div>
              <div className="flex justify-between">
                <span>Buka</span>
                <span>{formatDateTime(shift.openedAt)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tutup</span>
                <span>{shift.closedAt ? formatDateTime(shift.closedAt) : '-'}</span>
              </div>
            </div>

            <div className="space-y-1 border-b border-dashed border-slate-300 pb-3 mb-3 text-[11px]">
              <div className="flex justify-between">
                <span>Modal Awal</span>
                <span>{formatCurrency(shift.openingCash)}</span>
              </div>
              <div className="flex justify-between">
                <span>Penjualan Tunai</span>
                <span>{formatCurrency(shift.totalCashSales)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kas Masuk</span>
                <span>{formatCurrency(shift.totalCashIn)}</span>
              </div>
              <div className="flex justify-between">
                <span>Kas Keluar</span>
                <span>-{formatCurrency(shift.totalCashOut)}</span>
              </div>
            </div>

            <div className="space-y-1 border-b border-dashed border-slate-300 pb-3 mb-3 text-[11px]">
              <div className="flex justify-between font-bold">
                <span>Ekspektasi Laci</span>
                <span>{formatCurrency(shift.expectedCash)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Uang Fisik</span>
                <span>{formatCurrency(shift.actualCash ?? 0)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Selisih</span>
                <span>{diffLabel}</span>
              </div>
            </div>

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between">
                <span>Penjualan Non-Tunai</span>
                <span>{formatCurrency(shift.totalNonCashSales)}</span>
              </div>
              <div className="flex justify-between font-bold text-xs pt-1 border-t border-dashed border-slate-200">
                <span>Total Omzet Shift</span>
                <span>{formatCurrency(shift.totalCashSales + shift.totalNonCashSales)}</span>
              </div>
              {shift.note && (
                <div className="pt-2 text-[10px] text-slate-600">
                  Catatan: {shift.note}
                </div>
              )}
            </div>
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
            <span>Cetak Z-Report</span>
          </button>
        </div>
      </div>
    </div>
  );
};
