'use client';

import React from 'react';
import { MessageCircle, Printer, Receipt, X } from 'lucide-react';
import type { EmployeePayroll, StoreSettings } from '../types/pos';
import { formatCurrency, formatDateTime } from '../utils/format';

interface PayrollSlipModalProps {
  payroll: EmployeePayroll | null;
  settings: StoreSettings;
  onClose: () => void;
}

export const PayrollSlipModal: React.FC<PayrollSlipModalProps> = ({
  payroll,
  settings,
  onClose,
}) => {
  if (!payroll) return null;

  const handleSendWa = () => {
    const rawPhone = (payroll.employeePhone || '').replace(/\D/g, '');
    const waPhone = rawPhone.startsWith('0') ? `62${rawPhone.slice(1)}` : rawPhone;
    const text = [
      `*SLIP GAJI - ${settings.storeName}*`,
      `Periode: ${payroll.periodMonth}`,
      `Nama: ${payroll.employeeName || '-'} (${payroll.employeePosition || '-'})`,
      `Hari Hadir: ${payroll.daysPresent} hari`,
      `Gaji Pokok: ${formatCurrency(payroll.baseSalary)}`,
      `Tunjangan: ${formatCurrency(payroll.allowanceTotal)}`,
      `Potongan Kasbon: -${formatCurrency(payroll.advanceDeduction)}`,
      `*Gaji Bersih: ${formatCurrency(payroll.netSalary)}*`,
      `Status: ${payroll.status === 'PAID' ? 'LUNAS' : 'DRAFT'}`,
    ].join('\n');

    const url = waPhone
      ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
      : `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 bg-emerald-50">
          <div className="flex items-center gap-2 text-emerald-800">
            <Receipt className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-base">Slip Gaji Karyawan</h3>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 bg-slate-100">
          <div id="pnl-print-area" className="bg-white p-5 rounded-xl border border-slate-200 text-slate-800 space-y-4 text-xs">
            <div className="text-center border-b border-dashed border-slate-300 pb-3">
              <div className="font-extrabold text-sm uppercase">{settings.storeName}</div>
              <div className="font-bold text-emerald-700 mt-0.5">SLIP GAJI KARYAWAN</div>
              <div className="text-[11px] text-slate-500">Periode: {payroll.periodMonth}</div>
            </div>

            <div className="space-y-1 border-b border-dashed border-slate-200 pb-3">
              <div className="flex justify-between">
                <span className="text-slate-500">Nama</span>
                <span className="font-bold">{payroll.employeeName || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Jabatan</span>
                <span>{payroll.employeePosition || '-'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Kehadiran</span>
                <span>{payroll.daysPresent} hari</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Status</span>
                <span className={`font-bold ${payroll.status === 'PAID' ? 'text-emerald-700' : 'text-amber-700'}`}>
                  {payroll.status === 'PAID' ? 'SUDAH DIBAYAR' : 'DRAFT'}
                </span>
              </div>
            </div>

            <div className="space-y-1.5 border-b border-dashed border-slate-200 pb-3">
              <div className="flex justify-between">
                <span>Gaji Pokok</span>
                <span className="font-semibold">{formatCurrency(payroll.baseSalary)}</span>
              </div>
              <div className="flex justify-between">
                <span>Tunjangan Kehadiran</span>
                <span className="font-semibold">{formatCurrency(payroll.allowanceTotal)}</span>
              </div>
              <div className="flex justify-between text-rose-700">
                <span>Potongan Kasbon</span>
                <span className="font-semibold">-{formatCurrency(payroll.advanceDeduction)}</span>
              </div>
            </div>

            <div className="flex justify-between items-center font-extrabold text-sm pt-1">
              <span>GAJI BERSIH</span>
              <span className="text-emerald-700">{formatCurrency(payroll.netSalary)}</span>
            </div>

            {payroll.paidAt && (
              <div className="text-[10px] text-slate-400 text-center pt-1">
                Dibayar via {payroll.paymentSource} pada {formatDateTime(payroll.paidAt)}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-4 border-t border-slate-100 bg-white flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleSendWa}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Kirim WA</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-900 text-white hover:bg-slate-800"
          >
            <Printer className="w-4 h-4" />
            <span>Cetak / PDF</span>
          </button>
        </div>
      </div>
    </div>
  );
};
