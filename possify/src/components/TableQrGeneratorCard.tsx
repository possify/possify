'use client';

import React, { useState, useEffect, useCallback } from 'react';
import QRCode from 'qrcode';
import {
  QrCode,
  Plus,
  Copy,
  Check,
  Download,
  Printer,
  Trash2,
  Lock,
  Sparkles,
  ArrowUpCircle,
} from 'lucide-react';
import { StoreSettings } from '../types/pos';
import { UpgradeModal } from './UpgradeModal';

interface TableQrGeneratorCardProps {
  storeId?: string;
  storeName: string;
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
}

const DEFAULT_TABLES = ['01', '02', '03', '04', '05', '06'];

export const TableQrGeneratorCard: React.FC<TableQrGeneratorCardProps> = ({
  storeId = 'default-store',
  storeName,
  settings,
  onSaveSettings,
}) => {
  const isUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('qr_self_order')
  );
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);
  const storageKey = `centpos_qr_tables_${storeId}`;
  const [tables, setTables] = useState<string[]>(DEFAULT_TABLES);
  const [tableCountInput, setTableCountInput] = useState<number>(6);
  const [customTableName, setCustomTableName] = useState('');
  const [qrImages, setQrImages] = useState<Record<string, string>>({});
  const [takeawayQrImage, setTakeawayQrImage] = useState<string>('');
  const [origin, setOrigin] = useState('https://centpos.vercel.app');
  const [copiedTable, setCopiedTable] = useState<string | null>(null);
  const [copiedTakeaway, setCopiedTakeaway] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setOrigin(window.location.origin);
    }
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setTables(parsed);
          setTableCountInput(parsed.length);
        }
      }
    } catch {
      // ignore localStorage error
    }
  }, [storageKey]);

  const persistTables = useCallback(
    (nextTables: string[]) => {
      setTables(nextTables);
      try {
        localStorage.setItem(storageKey, JSON.stringify(nextTables));
      } catch {
        // ignore localStorage error
      }
    },
    [storageKey]
  );

  const getTableUrl = useCallback(
    (tableLabel: string) =>
      `${origin}/order?storeId=${encodeURIComponent(storeId)}&table=${encodeURIComponent(tableLabel)}`,
    [origin, storeId]
  );

  const takeawayUrl = `${origin}/order?storeId=${encodeURIComponent(storeId)}&mode=takeaway`;

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(takeawayUrl, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setTakeawayQrImage(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [takeawayUrl]);

  const handleCopyTakeawayUrl = async () => {
    try {
      await navigator.clipboard.writeText(takeawayUrl);
      setCopiedTakeaway(true);
      setTimeout(() => setCopiedTakeaway(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleDownloadTakeawayQr = () => {
    if (!takeawayQrImage) return;
    const link = document.createElement('a');
    link.href = takeawayQrImage;
    link.download = 'qr-self-order-takeaway.png';
    link.click();
  };

  const handlePrintTakeawayQr = () => {
    if (!takeawayQrImage) return;
    const printWin = window.open('', '_blank', 'width=520,height=640');
    if (!printWin) return;
    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Cetak QR Takeaway - ${storeName}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 28px; text-align: center; color: #0f172a; }
            .card { max-width: 340px; margin: 0 auto; border: 2px solid #f59e0b; border-radius: 18px; padding: 24px; }
            .store { font-size: 14px; font-weight: 700; color: #475569; margin-bottom: 6px; }
            .badge { display: inline-block; background: #f59e0b; color: #0f172a; font-size: 11px; font-weight: 800; padding: 4px 12px; border-radius: 999px; margin-bottom: 12px; }
            img { width: 220px; height: 220px; display: block; margin: 0 auto 12px; }
            .title { font-size: 20px; font-weight: 900; color: #0f172a; margin-bottom: 4px; }
            .sub { font-size: 11px; color: #64748b; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="store">${storeName}</div>
            <div class="badge">KHUSUS TAKEAWAY / BUNGKUS</div>
            <img src="${takeawayQrImage}" alt="QR Takeaway" />
            <div class="title">SCAN UNTUK TAKEAWAY</div>
            <div class="sub">Pesan &amp; bayar mandiri dari HP tanpa antre kasir</div>
          </div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  useEffect(() => {
    let cancelled = false;
    const generateAll = async () => {
      const nextMap: Record<string, string> = {};
      for (const tbl of tables) {
        try {
          const url = getTableUrl(tbl);
          nextMap[tbl] = await QRCode.toDataURL(url, {
            width: 320,
            margin: 2,
            color: {
              dark: '#0f172a',
              light: '#ffffff',
            },
          });
        } catch {
          // skip failed QR
        }
      }
      if (!cancelled) {
        setQrImages(nextMap);
      }
    };

    generateAll();
    return () => {
      cancelled = true;
    };
  }, [tables, getTableUrl]);

  const handleGenerateBatch = () => {
    const count = Math.max(1, Math.min(50, Number(tableCountInput) || 1));
    const next = Array.from({ length: count }, (_, idx) =>
      String(idx + 1).padStart(2, '0')
    );
    persistTables(next);
  };

  const handleAddCustomTable = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = customTableName.trim();
    if (!cleaned) return;
    if (tables.some((t) => t.toLowerCase() === cleaned.toLowerCase())) {
      setCustomTableName('');
      return;
    }
    persistTables([...tables, cleaned]);
    setCustomTableName('');
  };

  const handleDeleteTable = (tbl: string) => {
    persistTables(tables.filter((t) => t !== tbl));
  };

  const handleCopyUrl = async (tbl: string) => {
    try {
      await navigator.clipboard.writeText(getTableUrl(tbl));
      setCopiedTable(tbl);
      setTimeout(() => setCopiedTable(null), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadQr = (tbl: string) => {
    const dataUrl = qrImages[tbl];
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `qr-meja-${tbl.toLowerCase().replace(/\s+/g, '-')}.png`;
    link.click();
  };

  const handlePrintAll = () => {
    const printWin = window.open('', '_blank', 'width=900,height=700');
    if (!printWin) return;

    const cardsHtml = tables
      .map((tbl) => {
        const img = qrImages[tbl] || '';
        return `
          <div class="card">
            <div class="store">${storeName}</div>
            <div class="cta">SCAN UNTUK PESAN &amp; BAYAR</div>
            ${img ? `<img src="${img}" alt="QR Meja ${tbl}" />` : ''}
            <div class="table-name">MEJA ${tbl}</div>
          </div>
        `;
      })
      .join('');

    printWin.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>Cetak QR Meja - ${storeName}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 20px; color: #0f172a; }
            .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; }
            .card { border: 1.5px solid #cbd5e1; border-radius: 14px; padding: 16px; text-align: center; page-break-inside: avoid; }
            .store { font-size: 12px; font-weight: 700; color: #475569; margin-bottom: 4px; }
            .cta { font-size: 10px; font-weight: 800; color: #059669; letter-spacing: 0.05em; margin-bottom: 8px; }
            img { width: 160px; height: 160px; display: block; margin: 0 auto 8px; }
            .table-name { font-size: 16px; font-weight: 800; color: #0f172a; }
            @media print { body { padding: 0; } }
          </style>
        </head>
        <body>
          <div class="grid">${cardsHtml}</div>
          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  if (!isUnlocked) {
    return (
      <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-emerald-600 shrink-0" />
            <div>
              <h3 className="font-bold text-sm text-slate-900">
                Generator QR Meja (Self-Order)
              </h3>
              <p className="text-[11px] text-slate-500">
                Buat &amp; cetak QR Code unik per meja agar pengunjung bisa pesan &amp; bayar mandiri dari HP.
              </p>
            </div>
          </div>

          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
            <Lock className="w-3 h-3" />
            <span>Add-On Terkunci</span>
          </span>
        </div>

        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="space-y-1.5 flex-1 min-w-[220px]">
            <div className="font-bold text-slate-900 flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
              <span>Aktifkan Fitur Generator QR Meja (Self-Order)</span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              Generate otomatis QR Code meja 1–50, cetak kartu meja siap tempel, dan terima pesanan pelanggan langsung dari halaman <code>/order</code>.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setIsUpgradeModalOpen(true)}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-xs flex items-center gap-1.5 shrink-0 transition-all active:scale-95"
          >
            <ArrowUpCircle className="w-4 h-4" />
            <span>Aktifkan Add-On</span>
          </button>
        </div>

        <UpgradeModal
          isOpen={isUpgradeModalOpen}
          onClose={() => setIsUpgradeModalOpen(false)}
          onUnlock={() => {
            const unlocked = Array.from(
              new Set([...(settings.unlockedFeatures || []), 'qr_self_order'])
            );
            onSaveSettings({ ...settings, unlockedFeatures: unlocked });
          }}
          settings={settings}
          storeName={storeName}
          featureCode="qr_self_order"
          featureTitle="Generator QR Meja (Self-Order)"
          featureDescription="Buat & cetak QR Code per meja agar pengunjung bisa pesan & bayar mandiri dari HP (/order)."
          featureBenefits={[
            'Generate otomatis QR Code unik per nomor meja (1–50 meja & meja custom)',
            'Download gambar QR (PNG) atau cetak seluruh kartu meja dalam 1 klik',
            'Halaman menu & checkout pelanggan (/order) tanpa perlu login',
          ]}
        />
      </div>
    );
  }

  return (
    <div className="bg-white p-6 rounded-2xl border border-slate-200 shadow-xs space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3.5">
        <div className="flex items-center gap-2.5">
          <QrCode className="w-5 h-5 text-emerald-600 shrink-0" />
          <div>
            <h3 className="font-bold text-sm text-slate-900">
              Generator QR Meja (Self-Order)
            </h3>
            <p className="text-[11px] text-slate-500">
              Cetak dan tempel QR di tiap meja. Pengunjung scan untuk melihat menu, memesan, dan membayar.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePrintAll}
          disabled={tables.length === 0}
          className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 disabled:opacity-50"
        >
          <Printer className="w-3.5 h-3.5" />
          <span>Cetak Semua QR ({tables.length})</span>
        </button>
      </div>

      {/* Kartu Khusus QR Takeaway (Counter / Pintu / Link WA & IG) */}
      <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 flex flex-col sm:flex-row items-center gap-4">
        <div className="w-28 h-28 bg-white rounded-xl border border-amber-200 p-1.5 shadow-2xs shrink-0 flex items-center justify-center">
          {takeawayQrImage ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={takeawayQrImage}
              alt="QR Takeaway"
              className="w-full h-full object-contain"
            />
          ) : (
            <QrCode className="w-10 h-10 text-amber-300" />
          )}
        </div>
        <div className="flex-1 min-w-0 space-y-2 text-center sm:text-left">
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
            <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-extrabold uppercase">
              Takeaway / Bungkus
            </span>
            <h4 className="text-sm font-extrabold text-slate-900">
              QR Khusus Self-Order Takeaway (Tanpa Meja)
            </h4>
          </div>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Tempel di counter/pintu masuk atau bagikan linknya ke WhatsApp &amp; Instagram. Pelanggan langsung pesan <b>Takeaway</b> (tanpa pilihan Dine-In/meja) sehingga <b>tidak akan mengganggu Denah Meja</b>.
          </p>
          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-0.5">
            <button
              type="button"
              onClick={handleCopyTakeawayUrl}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-bold transition-colors"
            >
              {copiedTakeaway ? (
                <Check className="w-3.5 h-3.5 text-emerald-600" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedTakeaway ? 'Link Tersalin!' : 'Salin Link Takeaway'}</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadTakeawayQr}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-bold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download PNG</span>
            </button>
            <button
              type="button"
              onClick={handlePrintTakeawayQr}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 text-xs font-extrabold transition-colors shadow-2xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Cetak QR Takeaway</span>
            </button>
          </div>
        </div>
      </div>

      {/* Controls: Batch Generate & Add Custom */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold text-slate-700">Generate Otomatis:</span>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={1}
              max={50}
              value={tableCountInput}
              onChange={(e) => setTableCountInput(Number(e.target.value))}
              className="w-16 px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-center font-bold focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            />
            <span className="text-slate-500">Meja</span>
            <button
              type="button"
              onClick={handleGenerateBatch}
              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold transition-colors"
            >
              Terapkan
            </button>
          </div>
        </div>

        <form
          onSubmit={handleAddCustomTable}
          className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2"
        >
          <input
            type="text"
            placeholder="Tambah meja custom (misal: VIP-1)"
            value={customTableName}
            onChange={(e) => setCustomTableName(e.target.value)}
            className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
          />
          <button
            type="submit"
            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg font-bold flex items-center gap-1 shrink-0 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Tambah</span>
          </button>
        </form>
      </div>

      {/* Grid Kartu QR Meja */}
      {tables.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-2xl">
          Belum ada meja. Gunakan tombol <b>Generate Otomatis</b> atau <b>Tambah</b> di atas.
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {tables.map((tbl) => {
            const url = getTableUrl(tbl);
            const imgSrc = qrImages[tbl];
            const isCopied = copiedTable === tbl;

            return (
              <div
                key={tbl}
                className="rounded-2xl border border-slate-200 bg-white p-4 flex flex-col items-center text-center space-y-3 shadow-2xs"
              >
                <div className="w-full flex items-center justify-between">
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold">
                    MEJA {tbl}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteTable(tbl)}
                    className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                    title={`Hapus Meja ${tbl}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Preview Kartu Cetak */}
                <div className="w-full p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col items-center space-y-2">
                  <span className="text-[10px] font-extrabold tracking-wider text-emerald-700 uppercase">
                    Scan Untuk Pesan &amp; Bayar
                  </span>
                  {imgSrc ? (
                    <img
                      src={imgSrc}
                      alt={`QR Code Meja ${tbl}`}
                      className="w-32 h-32 rounded-lg bg-white p-1 border border-slate-200"
                    />
                  ) : (
                    <div className="w-32 h-32 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-[11px] text-slate-400">
                      Membuat QR...
                    </div>
                  )}
                  <span className="text-xs font-extrabold text-slate-800">
                    MEJA {tbl}
                  </span>
                </div>

                <p className="text-[10px] font-mono text-slate-500 break-all bg-slate-50 px-2.5 py-1.5 rounded-lg w-full">
                  {url}
                </p>

                <div className="grid grid-cols-2 gap-2 w-full text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => handleCopyUrl(tbl)}
                    className="py-2 px-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 flex items-center justify-center gap-1 transition-colors"
                  >
                    {isCopied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadQr(tbl)}
                    disabled={!imgSrc}
                    className="py-2 px-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center gap-1 transition-colors disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download QR</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
