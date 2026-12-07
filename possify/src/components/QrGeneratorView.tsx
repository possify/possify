'use client';

import React from 'react';
import { QrCode } from 'lucide-react';
import { StoreSettings } from '../types/pos';
import { TableQrGeneratorCard } from './TableQrGeneratorCard';

interface QrGeneratorViewProps {
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  storeId?: string;
}

export const QrGeneratorView: React.FC<QrGeneratorViewProps> = ({
  settings,
  onSaveSettings,
  storeId,
}) => {
  return (
    <div className="w-full max-w-4xl min-w-0 mx-auto p-3 sm:p-6 lg:p-8 space-y-4">
      <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <QrCode className="w-5 h-5 sm:w-6 sm:h-6 text-emerald-600" />
            QR Meja &amp; Takeaway
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Buat &amp; cetak QR Counter Takeaway serta daftar QR Code per meja untuk pemesanan mandiri pelanggan
          </p>
        </div>

        <span className="px-3 py-1.5 rounded-xl text-xs font-bold border bg-slate-50 text-slate-700 border-slate-200 self-start sm:self-auto shrink-0">
          {Array.isArray(settings.storeTables) && settings.storeTables.length > 0
            ? `${settings.storeTables.length} Meja`
            : 'QR Meja'}
        </span>
      </div>

      <TableQrGeneratorCard
        storeId={storeId}
        storeName={settings.storeName}
        settings={settings}
        onSaveSettings={onSaveSettings}
      />
    </div>
  );
};
