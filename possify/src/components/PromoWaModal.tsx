'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react';
import type { PromoBannerTheme, StorePromotion } from '../types/pos';

interface PromoWaModalProps {
  isOpen: boolean;
  onClose: () => void;
  promotion: StorePromotion | null;
  storeId: string;
  storeName: string;
  isOffline?: boolean;
}

interface WaContactItem {
  id: string;
  name: string;
  phone: string;
  source: 'delivery' | 'reservation' | 'manual';
  lastOrderAt: string;
  totalOrders: number;
}

const THEME_POSTER_COLORS: Record<PromoBannerTheme, [string, string]> = {
  ramadhan: ['#047857', '#0f766e'],
  new_menu: ['#6d28d9', '#4338ca'],
  flash: ['#e11d48', '#ea580c'],
  happy_hour: ['#d97706', '#ea580c'],
};

function normalizeWaPhone(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  return `62${digits}`;
}

function formatShortDate(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export const PromoWaModal: React.FC<PromoWaModalProps> = ({
  isOpen,
  onClose,
  promotion,
  storeId,
  storeName,
  isOffline = false,
}) => {
  const [isDeviceOnline, setIsDeviceOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isServerUnreachable, setIsServerUnreachable] = useState(false);

  useEffect(() => {
    const onOnline = () => {
      setIsDeviceOnline(true);
      setIsServerUnreachable(false);
    };
    const onOffline = () => setIsDeviceOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const isOfflineMode = Boolean(isOffline || !isDeviceOnline || isServerUnreachable);

  const [linkTarget, setLinkTarget] = useState<'order' | 'delivery' | 'booking'>('order');
  const [waMessage, setWaMessage] = useState('');
  const [copiedText, setCopiedText] = useState(false);

  // Contacts state
  const [serverContacts, setServerContacts] = useState<WaContactItem[]>([]);
  const [manualContacts, setManualContacts] = useState<WaContactItem[]>([]);
  const [isLoadingContacts, setIsLoadingContacts] = useState(false);
  const [contactFilter, setContactFilter] = useState<'all' | 'delivery' | 'reservation' | 'manual'>('all');
  const [contactSearch, setContactSearch] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [sentMap, setSentMap] = useState<Record<string, boolean>>({});

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const serverCacheKey = `centpos_promo_contacts_${storeId}`;
  const manualCacheKey = `centpos_promo_manual_contacts_${storeId}`;
  const sentCacheKey = promotion ? `centpos_promo_wa_sent_${storeId}_${promotion.id}` : '';

  const targetUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://centpos.vercel.app';
    if (linkTarget === 'delivery') {
      return `${origin}/order?storeId=${encodeURIComponent(storeId)}&mode=delivery`;
    }
    if (linkTarget === 'booking') {
      return `${origin}/booking?storeId=${encodeURIComponent(storeId)}`;
    }
    return `${origin}/order?storeId=${encodeURIComponent(storeId)}`;
  }, [storeId, linkTarget]);

  const buildMessageTemplate = useCallback(
    (customerName?: string) => {
      if (!promotion) return '';
      const greeting = customerName ? `Halo Kak *${customerName}*, ` : 'Halo Kak! ';
      const voucherLine = promotion.voucherCode
        ? `\n🎟️ Kode Voucher: *${promotion.voucherCode}*`
        : '';
      const descLine = promotion.description ? `${promotion.description}\n` : '';
      return (
        `${greeting}ada promo spesial dari *${storeName || 'Toko Kami'}* nih!\n\n` +
        `*${promotion.badgeLabel} — ${promotion.title}*\n` +
        `${descLine}${voucherLine}\n` +
        `📅 Berlaku s/d ${promotion.endDate}\n\n` +
        `Yuk pesan / reservasi langsung lewat link ini:\n${targetUrl}`
      );
    },
    [promotion, storeName, targetUrl]
  );

  // Reset template saat promo atau link tujuan berubah
  useEffect(() => {
    if (!isOpen || !promotion) return;
    setWaMessage(buildMessageTemplate(''));
  }, [isOpen, promotion, linkTarget, buildMessageTemplate]);

  // Load cache kontak manual & status terkirim
  useEffect(() => {
    if (!isOpen) return;
    try {
      const cachedManual = localStorage.getItem(manualCacheKey);
      if (cachedManual) {
        const parsed = JSON.parse(cachedManual);
        if (Array.isArray(parsed)) setManualContacts(parsed);
      }
    } catch {}

    if (sentCacheKey) {
      try {
        const cachedSent = localStorage.getItem(sentCacheKey);
        if (cachedSent) {
          setSentMap(JSON.parse(cachedSent));
        } else {
          setSentMap({});
        }
      } catch {
        setSentMap({});
      }
    }
  }, [isOpen, manualCacheKey, sentCacheKey]);

  const fetchContacts = useCallback(async () => {
    if (!isOpen) return;
    setIsLoadingContacts(true);
    try {
      const res = await fetch(
        `/api/promotions/contacts?storeId=${encodeURIComponent(storeId)}`,
        { cache: 'no-store' }
      );
      if (!res.ok) return;
      setIsServerUnreachable(false);
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.contacts)) {
        setServerContacts(data.contacts);
        try {
          localStorage.setItem(serverCacheKey, JSON.stringify(data.contacts));
        } catch {}
      }
    } catch {
      setIsServerUnreachable(true);
      try {
        const cached = localStorage.getItem(serverCacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed)) setServerContacts(parsed);
        }
      } catch {}
    } finally {
      setIsLoadingContacts(false);
    }
  }, [isOpen, storeId, serverCacheKey]);

  useEffect(() => {
    if (!isOpen) return;
    try {
      const cached = localStorage.getItem(serverCacheKey);
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) setServerContacts(parsed);
      }
    } catch {}
    if (!isOffline && isDeviceOnline) {
      fetchContacts();
    }
  }, [isOpen, isOffline, isDeviceOnline, serverCacheKey, fetchContacts]);

  // Render Poster Promo HTML5 Canvas
  useEffect(() => {
    if (!isOpen || !promotion || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    const [c1, c2] = THEME_POSTER_COLORS[promotion.theme] || THEME_POSTER_COLORS.ramadhan;

    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Ornamen lingkaran halus
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.beginPath();
    ctx.arc(520, 90, 140, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(80, 520, 120, 0, Math.PI * 2);
    ctx.fill();

    // Nama toko
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText((storeName || 'CENTPOS TOKO').toUpperCase().slice(0, 32), 48, 68);

    // Badge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.fillRect(48, 98, 250, 42);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText((promotion.badgeLabel || 'PROMO').slice(0, 20), 66, 126);

    // Judul promo (word wrap)
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px sans-serif';
    const words = (promotion.title || '').split(' ');
    let line = '';
    let y = 205;
    for (const w of words) {
      const test = `${line}${w} `;
      if (ctx.measureText(test).width > W - 96) {
        ctx.fillText(line.trim(), 48, y);
        line = `${w} `;
        y += 46;
      } else {
        line = test;
      }
    }
    if (line.trim()) {
      ctx.fillText(line.trim(), 48, y);
    }

    // Deskripsi
    if (promotion.description) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.font = '20px sans-serif';
      const descWords = promotion.description.split(' ');
      let dLine = '';
      let dy = y + 50;
      for (const w of descWords) {
        const test = `${dLine}${w} `;
        if (ctx.measureText(test).width > W - 96) {
          ctx.fillText(dLine.trim(), 48, dy);
          dLine = `${w} `;
          dy += 28;
          if (dy > 395) break;
        } else {
          dLine = test;
        }
      }
      if (dLine.trim() && dy <= 395) {
        ctx.fillText(dLine.trim(), 48, dy);
      }
    }

    // Kotak Kode Voucher jika ada
    if (promotion.voucherCode) {
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(48, 425, 340, 68);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 15px sans-serif';
      ctx.fillText('GUNAKAN KODE VOUCHER:', 68, 450);
      ctx.font = 'bold 26px monospace';
      ctx.fillText(promotion.voucherCode, 68, 480);
    }

    // Footer
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText(`Berlaku s/d ${promotion.endDate || '-'}`, 48, 552);
  }, [isOpen, promotion, storeName]);

  const allContacts = useMemo(() => {
    const merged = [...manualContacts, ...serverContacts];
    const seen = new Set<string>();
    const unique: WaContactItem[] = [];
    for (const c of merged) {
      const key = normalizeWaPhone(c.phone);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      unique.push(c);
    }
    return unique;
  }, [manualContacts, serverContacts]);

  const filteredContacts = useMemo(() => {
    const q = contactSearch.trim().toLowerCase();
    return allContacts.filter((c) => {
      const matchSrc = contactFilter === 'all' || c.source === contactFilter;
      const matchQ = !q || c.name.toLowerCase().includes(q) || c.phone.includes(q);
      return matchSrc && matchQ;
    });
  }, [allContacts, contactFilter, contactSearch]);

  const sentCount = useMemo(
    () => allContacts.filter((c) => sentMap[c.id]).length,
    [allContacts, sentMap]
  );

  const handleCopyText = () => {
    navigator.clipboard?.writeText(waMessage).catch(() => {});
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2000);
  };

  const handleDownloadPoster = () => {
    if (!canvasRef.current || !promotion) return;
    const link = document.createElement('a');
    link.download = `poster-promo-${promotion.voucherCode || promotion.id.slice(0, 8)}.png`;
    link.href = canvasRef.current.toDataURL('image/png');
    link.click();
  };

  const handleShareGeneralWa = () => {
    if (isOfflineMode) return;
    window.open(`https://wa.me/?text=${encodeURIComponent(waMessage)}`, '_blank');
  };

  const handleSendPersonalWa = (contact: WaContactItem) => {
    if (isOfflineMode) return;
    const waPhone = normalizeWaPhone(contact.phone);
    if (!waPhone) return;

    const personalText = buildMessageTemplate(contact.name);
    window.open(
      `https://wa.me/${waPhone}?text=${encodeURIComponent(personalText)}`,
      '_blank'
    );

    const nextSent = { ...sentMap, [contact.id]: true };
    setSentMap(nextSent);
    if (sentCacheKey) {
      try {
        localStorage.setItem(sentCacheKey, JSON.stringify(nextSent));
      } catch {}
    }
  };

  const handleAddManualContact = (e: React.FormEvent) => {
    e.preventDefault();
    const name = manualName.trim();
    const phone = manualPhone.trim();
    if (!name || !phone) return;

    const item: WaContactItem = {
      id: `manual-${normalizeWaPhone(phone)}-${Date.now()}`,
      name,
      phone,
      source: 'manual',
      lastOrderAt: new Date().toISOString(),
      totalOrders: 0,
    };

    const nextManual = [item, ...manualContacts];
    setManualContacts(nextManual);
    try {
      localStorage.setItem(manualCacheKey, JSON.stringify(nextManual));
    } catch {}
    setManualName('');
    setManualPhone('');
  };

  if (!isOpen || !promotion) return null;

  const progressPct = allContacts.length
    ? Math.round((sentCount / allContacts.length) * 100)
    : 0;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-3xl border border-slate-200 w-full max-w-5xl max-h-[92vh] shadow-2xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-3 shrink-0 bg-slate-50/70">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                📲 Info Promo ke WhatsApp
              </span>
              {isOfflineMode && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                  <WifiOff className="w-3 h-3" /> Offline
                </span>
              )}
            </div>
            <h2 className="text-base sm:text-lg font-extrabold text-slate-900 truncate mt-1">
              {promotion.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5">
          {/* Offline Warning Banner */}
          {isOfflineMode && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 text-rose-800 text-xs sm:text-sm flex items-start gap-3">
              <WifiOff className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Mode Offline — Koneksi Internet Terputus</p>
                <p className="text-rose-700 mt-0.5">
                  Tombol kirim &amp; share WhatsApp dinonaktifkan sementara hingga internet pulih. Anda masih tetap bisa menyalin teks promo dan mengunduh Poster PNG untuk persiapan.
                </p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT: Cara 1 (Share Cepat & Poster PNG) */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3.5">
                <div>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                    Cara 1 • Share Cepat (Grup / Status WA)
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-900 mt-1">
                    Pesan &amp; Link Promosi
                  </h3>
                </div>

                <div>
                  <p className="text-[11px] font-bold text-slate-500 uppercase mb-1.5">
                    Link Tujuan di Pesan
                  </p>
                  <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                    {[
                      { id: 'order', label: '📱 Menu QR' },
                      { id: 'delivery', label: '🛵 Antar' },
                      { id: 'booking', label: '📅 Booking' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setLinkTarget(opt.id as any)}
                        className={`py-2 px-2 rounded-xl border font-bold transition-all ${
                          linkTarget === opt.id
                            ? 'bg-emerald-50 border-emerald-600 text-emerald-800'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-[11px] font-bold text-slate-500 uppercase">
                      Teks Pesan (Bisa Diedit)
                    </label>
                    <button
                      type="button"
                      onClick={() => setWaMessage(buildMessageTemplate(''))}
                      className="text-[11px] font-bold text-rose-600 hover:underline"
                    >
                      Reset
                    </button>
                  </div>
                  <textarea
                    rows={6}
                    value={waMessage}
                    onChange={(e) => setWaMessage(e.target.value)}
                    className="w-full p-3 rounded-2xl border border-slate-200 bg-slate-50 text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleCopyText}
                    className="py-2.5 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    {copiedText ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedText ? 'Tersalin' : 'Salin Teks'}
                  </button>
                  <button
                    type="button"
                    disabled={isOfflineMode}
                    onClick={handleShareGeneralWa}
                    className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Share ke WA
                  </button>
                </div>
              </div>

              {/* Poster PNG Generator */}
              <div className="rounded-2xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">
                      Siap Status WA &amp; IG Story
                    </span>
                    <h3 className="text-sm font-extrabold text-slate-900 mt-1">
                      Poster Promo PNG
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleDownloadPoster}
                    className="px-3 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" /> Unduh PNG
                  </button>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3 flex justify-center">
                  <canvas
                    ref={canvasRef}
                    width={600}
                    height={600}
                    className="w-full max-w-[230px] rounded-xl shadow-sm"
                  />
                </div>
              </div>
            </div>

            {/* RIGHT: Cara 2 (Daftar Kontak Pelanggan Personal) */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">
                    Cara 2 • Kirim Personal (Menyebut Nama)
                  </span>
                  <h3 className="text-sm font-extrabold text-slate-900 mt-1">
                    Daftar Pelanggan Delivery &amp; Reservasi
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-xl">
                    {sentCount} / {allContacts.length} Terkirim
                  </span>
                  <button
                    type="button"
                    disabled={isOfflineMode || isLoadingContacts}
                    onClick={fetchContacts}
                    className="p-2 rounded-xl border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                    title="Segarkan kontak dari server"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-slate-600 ${isLoadingContacts ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>
              </div>

              {/* Progress bar */}
              <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {/* Filter & Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: 'all', label: `Semua (${allContacts.length})` },
                    {
                      id: 'delivery',
                      label: `Antar (${allContacts.filter((c) => c.source === 'delivery').length})`,
                    },
                    {
                      id: 'reservation',
                      label: `Reservasi (${allContacts.filter((c) => c.source === 'reservation').length})`,
                    },
                    {
                      id: 'manual',
                      label: `Manual (${allContacts.filter((c) => c.source === 'manual').length})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setContactFilter(tab.id as any)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition-colors ${
                        contactFilter === tab.id
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={contactSearch}
                    onChange={(e) => setContactSearch(e.target.value)}
                    placeholder="Cari nama / WA..."
                    className="w-full sm:w-44 pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Add Manual Contact */}
              <form
                onSubmit={handleAddManualContact}
                className="flex flex-wrap sm:flex-nowrap gap-2 bg-slate-50 border border-slate-200/80 p-2.5 rounded-2xl"
              >
                <input
                  type="text"
                  required
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder="Nama Pelanggan"
                  className="flex-1 min-w-[110px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                />
                <input
                  type="tel"
                  required
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  placeholder="No. WA (0812...)"
                  className="flex-1 min-w-[110px] px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1 shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" /> Tambah
                </button>
              </form>

              {/* Contact List */}
              {isLoadingContacts && allContacts.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-xs">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-600 mx-auto mb-2" />
                  Mengumpulkan kontak pelanggan...
                </div>
              ) : filteredContacts.length === 0 ? (
                <div className="py-10 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-2xl">
                  Belum ada kontak pelanggan dari Pesan Antar / Reservasi. Anda bisa menambahkan nomor WA secara manual di atas.
                </div>
              ) : (
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {filteredContacts.map((c) => {
                    const isSent = Boolean(sentMap[c.id]);
                    return (
                      <div
                        key={c.id}
                        className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2.5 ${
                          isSent
                            ? 'border-emerald-200 bg-emerald-50/40'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-xs sm:text-sm font-extrabold text-slate-900">
                              {c.name}
                            </p>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                                c.source === 'delivery'
                                  ? 'bg-purple-100 text-purple-800'
                                  : c.source === 'reservation'
                                  ? 'bg-violet-100 text-violet-800'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {c.source === 'delivery'
                                ? '🛵 Pesan Antar'
                                : c.source === 'reservation'
                                ? '📅 Reservasi'
                                : '✏️ Manual'}
                            </span>
                            {isSent && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                                ✓ Terkirim
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            📱 {c.phone} •{' '}
                            {c.totalOrders > 0
                              ? `${c.totalOrders}x order (terakhir ${formatShortDate(c.lastOrderAt)})`
                              : 'Kontak manual'}
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={isOfflineMode}
                          onClick={() => handleSendPersonalWa(c)}
                          className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                            isSent
                              ? 'bg-white border border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                              : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {isSent ? 'Kirim Ulang' : 'Kirim WA'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-[11px] text-amber-900 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <span>
                  <strong>Aman dari Blokir WA:</strong> Pesan dibuka satu per satu dengan sapaan nama pribadi dan ditandai <strong>✓ Terkirim</strong> agar tidak terkirim ganda.
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
