'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  CalendarCheck,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Loader2,
  MapPin,
  Minus,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Store,
  Ticket,
  Users,
  UtensilsCrossed,
} from 'lucide-react';
import type { PromoBannerTheme, StorePromotion, TableReservation } from '@/types/pos';
import { getBestAutoPromoForProduct } from '@/lib/promoUtils';

const BOOKING_PROMO_GRADIENT: Record<PromoBannerTheme, string> = {
  ramadhan: 'from-emerald-700 via-teal-600 to-emerald-800',
  new_menu: 'from-violet-700 via-purple-600 to-indigo-700',
  flash: 'from-rose-600 via-pink-600 to-orange-600',
  happy_hour: 'from-amber-500 via-orange-500 to-amber-600',
};

interface PublicStoreReservation {
  storeId: string;
  storeName: string;
  address: string;
  phone: string;
  isAddonUnlocked: boolean;
  isEnabled: boolean;
  requireDp: boolean;
  dpAmount: number;
  allowPreOrder: boolean;
  durationMinutes: number;
  openTime: string;
  closeTime: string;
  onlinePaymentEnabled: boolean;
  midtransClientKey: string;
  midtransIsProduction: boolean;
}

interface TableOption {
  id: string;
  name: string;
  capacity: number | null;
  area?: string;
}

interface BookedSlot {
  tableId: string;
  reservationTime: string;
  durationMinutes: number;
  status: string;
}

interface PublicProduct {
  id: string;
  name: string;
  category: string;
  sellPrice: number;
  stock: number;
  unit: string;
  image?: string;
  color: string;
}

declare global {
  interface Window {
    snap?: {
      pay: (
        token: string,
        options?: {
          onSuccess?: (result: any) => void;
          onPending?: (result: any) => void;
          onError?: (result: any) => void;
          onClose?: () => void;
        }
      ) => void;
    };
  }
}

function formatRp(amount: number): string {
  return `Rp ${Math.round(amount).toLocaleString('id-ID')}`;
}

function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseTimeToMinutes(timeStr: string): number {
  const [hStr, mStr] = String(timeStr || '00:00').split(':');
  const h = Math.max(0, Math.min(23, Number(hStr) || 0));
  const m = Math.max(0, Math.min(59, Number(mStr) || 0));
  return h * 60 + m;
}

function hasTimeOverlap(startA: string, durA: number, startB: string, durB: number): boolean {
  const a0 = parseTimeToMinutes(startA);
  const a1 = a0 + Math.max(30, durA);
  const b0 = parseTimeToMinutes(startB);
  const b1 = b0 + Math.max(30, durB);
  return a0 < b1 && b0 < a1;
}

function generateTimeSlots(openTime: string, closeTime: string): string[] {
  const startMin = parseTimeToMinutes(openTime || '10:00');
  const endMin = Math.max(startMin + 60, parseTimeToMinutes(closeTime || '21:00'));
  const slots: string[] = [];
  for (let m = startMin; m <= endMin; m += 30) {
    const hh = String(Math.floor(m / 60)).padStart(2, '0');
    const mm = String(m % 60).padStart(2, '0');
    slots.push(`${hh}:${mm}`);
  }
  return slots;
}

function formatDateId(dateStr: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

function loadSnapScript(clientKey: string, isProduction: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const src = isProduction
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js';

    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-centpos-snap="true"]'
    );
    if (existing) {
      if (
        existing.src === src &&
        existing.getAttribute('data-client-key') === clientKey &&
        window.snap
      ) {
        resolve();
        return;
      }
      existing.remove();
    }

    const script = document.createElement('script');
    script.src = src;
    script.setAttribute('data-client-key', clientKey);
    script.setAttribute('data-centpos-snap', 'true');
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Gagal memuat skrip pembayaran Midtrans.'));
    document.body.appendChild(script);
  });
}

function BookingPageContent() {
  const searchParams = useSearchParams();
  const storeId = (searchParams.get('storeId') || 'default-store').trim();
  const initialBookingCode = (searchParams.get('bookingCode') || '').trim();

  const todayStr = useMemo(() => getTodayDateString(), []);

  const [store, setStore] = useState<PublicStoreReservation | null>(null);
  const [tables, setTables] = useState<TableOption[]>([]);
  const [bookedSlots, setBookedSlots] = useState<BookedSlot[]>([]);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [promotions, setPromotions] = useState<StorePromotion[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingMigration, setPendingMigration] = useState(false);

  // Step wizard: 1 = Jadwal & Meja, 2 = Pre-Order Menu, 3 = Data & Pembayaran, 4 = E-Ticket
  const [step, setStep] = useState<1 | 2 | 3 | 4>(initialBookingCode ? 4 : 1);

  // Step 1 state
  const [reservationDate, setReservationDate] = useState<string>(todayStr);
  const [partySize, setPartySize] = useState<number>(4);
  const [reservationTime, setReservationTime] = useState<string>('19:00');
  const [selectedTableId, setSelectedTableId] = useState<string>('');

  // Step 2 state (Pre-Order)
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [preOrderCart, setPreOrderCart] = useState<Record<string, number>>({});
  const [cookTiming, setCookTiming] = useState<'on_arrival' | 'on_time'>('on_arrival');

  // Step 3 state (Customer & Payment)
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [note, setNote] = useState('');
  const [payOption, setPayOption] = useState<'dp' | 'full' | 'none'>('dp');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Step 4 state (E-Ticket)
  const [activeTicket, setActiveTicket] = useState<TableReservation | null>(null);
  const [isCheckingTicket, setIsCheckingTicket] = useState(false);

  const fetchBookingStatus = useCallback(async (code: string) => {
    if (!code) return;
    setIsCheckingTicket(true);
    try {
      const res = await fetch(
        `/api/reservations/status?bookingCode=${encodeURIComponent(code)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        if (data.reservation) {
          setActiveTicket(data.reservation);
          setStep(4);
        }
      }
    } catch {
      // ignore
    } finally {
      setIsCheckingTicket(false);
    }
  }, []);

  const loadPublicData = useCallback(
    async (dateStr: string) => {
      setIsLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(
          `/api/reservations/public?storeId=${encodeURIComponent(storeId)}&date=${encodeURIComponent(dateStr)}`,
          { cache: 'no-store' }
        );
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Gagal memuat informasi reservasi toko.');
        }
        setStore(data.store);
        setTables(Array.isArray(data.tables) ? data.tables : []);
        setBookedSlots(Array.isArray(data.bookedSlots) ? data.bookedSlots : []);
        setProducts(Array.isArray(data.products) ? data.products : []);
        setPromotions(Array.isArray(data.promotions) ? data.promotions : []);
        setPendingMigration(Boolean(data.pendingMigration));
      } catch (err: any) {
        setLoadError(err?.message || 'Terjadi kesalahan saat memuat halaman reservasi.');
      } finally {
        setIsLoading(false);
      }
    },
    [storeId]
  );

  useEffect(() => {
    loadPublicData(reservationDate);
  }, [loadPublicData, reservationDate]);

  useEffect(() => {
    if (initialBookingCode) {
      fetchBookingStatus(initialBookingCode);
    }
  }, [initialBookingCode, fetchBookingStatus]);

  const timeSlots = useMemo(() => {
    return generateTimeSlots(store?.openTime || '10:00', store?.closeTime || '21:00');
  }, [store?.openTime, store?.closeTime]);

  // Pastikan reservationTime valid dalam range jam operasional toko
  useEffect(() => {
    if (timeSlots.length > 0 && !timeSlots.includes(reservationTime)) {
      const preferred = timeSlots.includes('19:00')
        ? '19:00'
        : timeSlots[Math.min(2, timeSlots.length - 1)];
      setReservationTime(preferred);
    }
  }, [timeSlots, reservationTime]);

  const tableAvailability = useMemo(() => {
    const duration = store?.durationMinutes || 120;
    return tables.map((t) => {
      const conflict = bookedSlots.find(
        (slot) =>
          slot.tableId === t.id &&
          hasTimeOverlap(reservationTime, duration, slot.reservationTime, slot.durationMinutes)
      );
      const hasCapacity = typeof t.capacity === 'number' && t.capacity > 0;
      const tooSmall = hasCapacity && (t.capacity as number) < partySize;
      return {
        ...t,
        hasCapacity,
        conflictSlot: conflict || null,
        tooSmall,
        isAvailable: !conflict && !tooSmall,
      };
    });
  }, [tables, bookedSlots, reservationTime, partySize, store?.durationMinutes]);

  // Reset selectedTableId jika meja yang dipilih tidak lagi tersedia
  useEffect(() => {
    if (!selectedTableId) return;
    const found = tableAvailability.find((t) => t.id === selectedTableId);
    if (!found || !found.isAvailable) {
      setSelectedTableId('');
    }
  }, [tableAvailability, selectedTableId]);

  const selectedTable = useMemo(
    () => tableAvailability.find((t) => t.id === selectedTableId) || null,
    [tableAvailability, selectedTableId]
  );

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
    return ['Semua', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchCat = selectedCategory === 'Semua' || p.category === selectedCategory;
      const matchQ =
        !q || p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
      return matchCat && matchQ;
    });
  }, [products, searchQuery, selectedCategory]);

  const preOrderSummary = useMemo(() => {
    const items: Array<{ product: PublicProduct; quantity: number; subtotal: number }> = [];
    let totalQty = 0;
    let totalAmount = 0;
    for (const [productId, qty] of Object.entries(preOrderCart)) {
      if (qty <= 0) continue;
      const product = products.find((p) => p.id === productId);
      if (!product) continue;
      const autoPromo = getBestAutoPromoForProduct(promotions, product);
      const unitPrice = autoPromo ? autoPromo.finalUnitPrice : product.sellPrice;
      const subtotal = unitPrice * qty;
      items.push({ product, quantity: qty, subtotal });
      totalQty += qty;
      totalAmount += subtotal;
    }
    return { items, totalQty, totalAmount };
  }, [preOrderCart, products, promotions]);

  // Default opsi bayar yang konsisten dengan konfigurasi toko
  useEffect(() => {
    if (!store) return;
    if (!store.onlinePaymentEnabled) {
      setPayOption('none');
    } else if (store.requireDp && store.dpAmount > 0) {
      setPayOption((prev) => (prev === 'full' && preOrderSummary.totalAmount > 0 ? 'full' : 'dp'));
    } else if (preOrderSummary.totalAmount > 0) {
      setPayOption((prev) => (prev === 'full' ? 'full' : 'none'));
    } else {
      setPayOption('none');
    }
  }, [store, preOrderSummary.totalAmount]);

  const calculatedPayNow = useMemo(() => {
    if (!store?.onlinePaymentEnabled) return 0;
    if (preOrderSummary.totalAmount > 0 && payOption === 'full') {
      return preOrderSummary.totalAmount;
    }
    if (store.requireDp && store.dpAmount > 0 && payOption === 'dp') {
      return preOrderSummary.totalAmount > 0
        ? Math.min(store.dpAmount, preOrderSummary.totalAmount)
        : store.dpAmount;
    }
    return 0;
  }, [store, payOption, preOrderSummary.totalAmount]);

  const updateCartQty = (productId: string, delta: number) => {
    setPreOrderCart((prev) => {
      const nextQty = Math.max(0, (prev[productId] || 0) + delta);
      if (nextQty === 0) {
        const clone = { ...prev };
        delete clone[productId];
        return clone;
      }
      return { ...prev, [productId]: nextQty };
    });
  };

  const handleContinueFromStep1 = () => {
    if (!selectedTable) return;
    if (store?.allowPreOrder) {
      setStep(2);
    } else {
      setStep(3);
    }
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTable || !store) return;

    if (!customerName.trim() || !customerPhone.trim()) {
      setSubmitError('Nama lengkap dan nomor WhatsApp wajib diisi.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch('/api/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          source: 'ONLINE',
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          partySize,
          tableId: selectedTable.id,
          tableName: selectedTable.name,
          reservationDate,
          reservationTime,
          cookTiming,
          note: note.trim(),
          payOption,
          preOrderItems: preOrderSummary.items.map((it) => ({
            productId: it.product.id,
            quantity: it.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menyimpan reservasi.');
      }

      const created: TableReservation = data.reservation;
      setActiveTicket(created);

      // Jika ada Snap Token Midtrans (DP atau Pre-Order Lunas), buka Snap popup
      if (data.snapToken && data.clientKey) {
        await loadSnapScript(data.clientKey, Boolean(data.isProduction));
        if (window.snap) {
          window.snap.pay(data.snapToken, {
            onSuccess: async () => {
              await fetchBookingStatus(created.bookingCode);
            },
            onPending: async () => {
              await fetchBookingStatus(created.bookingCode);
            },
            onError: () => {
              setStep(4);
            },
            onClose: async () => {
              await fetchBookingStatus(created.bookingCode);
              setStep(4);
            },
          });
          return;
        }
      }

      setStep(4);
    } catch (err: any) {
      setSubmitError(err?.message || 'Terjadi kesalahan saat memproses reservasi.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetNewBooking = () => {
    setActiveTicket(null);
    setPreOrderCart({});
    setSelectedTableId('');
    setNote('');
    setSubmitError(null);
    setStep(1);
    loadPublicData(reservationDate);
  };

  if (isLoading && !store && !activeTicket) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-500">
        <Loader2 className="w-8 h-8 animate-spin text-violet-600 mb-3" />
        <p className="text-sm font-medium">Memuat halaman reservasi...</p>
      </div>
    );
  }

  if (loadError && !activeTicket) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-6 text-center shadow-sm">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-900">Halaman Tidak Tersedia</h1>
          <p className="text-sm text-slate-500 mt-1">{loadError}</p>
          <button
            onClick={() => loadPublicData(reservationDate)}
            className="mt-5 px-5 py-2.5 bg-violet-600 text-white text-sm font-semibold rounded-xl hover:bg-violet-700"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  if (store && !store.isEnabled && !activeTicket) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-7 text-center shadow-sm">
          <div className="w-14 h-14 bg-violet-50 text-violet-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
            <CalendarCheck className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">{store.storeName}</h1>
          <p className="text-sm text-slate-500 mt-2">
            Layanan <strong>Reservasi Meja Online</strong> belum diaktifkan oleh toko ini. Silakan hubungi kasir atau datang langsung ke lokasi.
          </p>
          {store.phone && (
            <a
              href={`tel:${store.phone}`}
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-xl hover:bg-slate-800"
            >
              <Phone className="w-4 h-4" /> Hubungi Toko ({store.phone})
            </a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-24">
      {/* Header */}
      <header className="bg-gradient-to-br from-violet-700 via-violet-600 to-indigo-700 text-white">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/15 backdrop-blur-sm">
                <CalendarCheck className="w-3.5 h-3.5" /> Reservasi Meja Online
              </span>
              <h1 className="text-xl sm:text-2xl font-extrabold mt-2 truncate">
                {store?.storeName || 'Reservasi Meja'}
              </h1>
              {store?.address && (
                <p className="text-xs sm:text-sm text-violet-100 mt-1 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{store.address}</span>
                </p>
              )}
            </div>
            {store && (
              <div className="shrink-0 text-right bg-white/10 border border-white/15 rounded-2xl px-3 py-2 text-xs">
                <p className="text-violet-200 font-medium">Jam Booking</p>
                <p className="font-bold">
                  {store.openTime} - {store.closeTime}
                </p>
              </div>
            )}
          </div>

          {/* Stepper Indicator */}
          {step < 4 && (
            <div className="mt-5 grid grid-cols-3 gap-2">
              {[
                { num: 1, label: 'Jadwal & Meja' },
                {
                  num: 2,
                  label: store?.allowPreOrder ? 'Pre-Order Menu' : 'Pre-Order (Off)',
                },
                { num: 3, label: 'Konfirmasi & DP' },
              ].map((s) => {
                const isActive = step === s.num;
                const isDone = step > s.num;
                const isDisabled = s.num === 2 && !store?.allowPreOrder;
                return (
                  <div
                    key={s.num}
                    className={`rounded-xl px-2.5 py-2 text-xs font-semibold flex items-center gap-2 transition-colors ${
                      isActive
                        ? 'bg-white text-violet-700 shadow-sm'
                        : isDone
                        ? 'bg-white/20 text-white'
                        : isDisabled
                        ? 'bg-white/5 text-violet-300/60 line-through'
                        : 'bg-white/10 text-violet-100'
                    }`}
                  >
                    <span
                      className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-violet-600 text-white'
                          : isDone
                          ? 'bg-emerald-400 text-emerald-950'
                          : 'bg-white/20 text-white'
                      }`}
                    >
                      {isDone ? '✓' : s.num}
                    </span>
                    <span className="truncate">{s.label}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-4 sm:px-6 -mt-3">
        {pendingMigration && (
          <div className="mb-4 bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl p-4 text-xs flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <p>
              Sistem reservasi toko masih dalam tahap aktivasi database. Jika gagal menyimpan, mohon hubungi kasir toko.
            </p>
          </div>
        )}

        {/* ================= STEP 1: JADWAL & MEJA ================= */}
        {step === 1 && (
          <div className="space-y-4">
            {/* Tanggal & Jumlah Tamu */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                    <Calendar className="w-3.5 h-3.5 text-violet-600" /> Tanggal Kedatangan
                  </label>
                  <input
                    type="date"
                    min={todayStr}
                    value={reservationDate}
                    onChange={(e) => setReservationDate(e.target.value || todayStr)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5 mb-2">
                    <Users className="w-3.5 h-3.5 text-violet-600" /> Jumlah Tamu
                  </label>
                  <div className="flex items-center gap-2">
                    {[2, 4, 6, 8].map((pax) => (
                      <button
                        key={pax}
                        type="button"
                        onClick={() => setPartySize(pax)}
                        className={`flex-1 py-2.5 rounded-xl text-sm font-bold border transition-all ${
                          partySize === pax
                            ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-violet-50'
                        }`}
                      >
                        {pax}
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={30}
                      value={partySize}
                      onChange={(e) =>
                        setPartySize(Math.max(1, Math.min(30, Number(e.target.value) || 1)))
                      }
                      aria-label="Jumlah tamu kustom"
                      className="w-16 px-2 py-2.5 rounded-xl border border-slate-200 text-center text-sm font-bold focus:outline-none focus:ring-2 focus:ring-violet-500"
                    />
                  </div>
                </div>
              </div>

              {/* Jam Kedatangan */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-violet-600" /> Pilih Jam Kedatangan
                  </label>
                  <span className="text-[11px] text-slate-400">
                    Durasi meja ± {Math.round((store?.durationMinutes || 120) / 60 * 10) / 10} jam
                  </span>
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {timeSlots.map((slot) => {
                    const isSelected = reservationTime === slot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setReservationTime(slot)}
                        className={`py-2 rounded-xl text-xs sm:text-sm font-bold border transition-all ${
                          isSelected
                            ? 'bg-violet-600 text-white border-violet-600 shadow-sm'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-violet-300 hover:bg-violet-50'
                        }`}
                      >
                        {slot}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Pilih Meja */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5">
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">Pilih Meja Tersedia</h2>
                  <p className="text-xs text-slate-500">
                    Menampilkan ketersediaan untuk <strong>{partySize} orang</strong> pada{' '}
                    <strong>{formatDateId(reservationDate)}</strong> jam{' '}
                    <strong>{reservationTime}</strong>.
                  </p>
                </div>
                {isLoading && <Loader2 className="w-4 h-4 animate-spin text-violet-600" />}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {tableAvailability.map((t) => {
                  const isSelected = selectedTableId === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={!t.isAvailable}
                      onClick={() => setSelectedTableId(t.id)}
                      className={`text-left p-3.5 rounded-2xl border-2 transition-all ${
                        isSelected
                          ? 'border-violet-600 bg-violet-50/80 shadow-sm'
                          : t.isAvailable
                          ? 'border-slate-200 bg-white hover:border-violet-300'
                          : 'border-slate-100 bg-slate-50 opacity-60 cursor-not-allowed'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-extrabold text-sm text-slate-900">{t.name}</span>
                        {t.conflictSlot ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 text-rose-700">
                            Terpesan
                          </span>
                        ) : t.tooSmall ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                            Maks {t.capacity} Org
                          </span>
                        ) : isSelected ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-600 text-white">
                            Dipilih
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                            Tersedia
                          </span>
                        )}
                      </div>
                      {t.hasCapacity && (
                        <p className="text-xs text-slate-500 mt-1.5 flex items-center gap-1">
                          <Users className="w-3 h-3" /> Kapasitas {t.capacity} kursi
                        </p>
                      )}
                      {t.area && <p className="text-[11px] text-slate-400 mt-0.5">{t.area}</p>}
                    </button>
                  );
                })}
              </div>

              {tableAvailability.every((t) => !t.isAvailable) && (
                <div className="mt-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-800 text-xs">
                  Semua meja penuh atau kapasitas tidak mencukupi untuk jam {reservationTime}. Coba pilih jam lain atau kurangi jumlah tamu per meja.
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={!selectedTable}
                onClick={handleContinueFromStep1}
                className="w-full sm:w-auto px-6 py-3.5 bg-violet-600 text-white font-bold text-sm rounded-2xl hover:bg-violet-700 disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center gap-2 shadow-sm"
              >
                {store?.allowPreOrder
                  ? 'Lanjut: Pilih Pre-Order Menu (Opsional)'
                  : 'Lanjut: Data Pemesan'}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ================= STEP 2: PRE-ORDER MENU ================= */}
        {step === 2 && (
          <div className="space-y-4">
            {promotions.filter((pr) => pr.showBanner).length > 0 && (
              <div className="space-y-2.5">
                {promotions
                  .filter((pr) => pr.showBanner)
                  .map((pr) => (
                    <div
                      key={pr.id}
                      className={`rounded-2xl bg-gradient-to-r ${
                        BOOKING_PROMO_GRADIENT[pr.theme] || BOOKING_PROMO_GRADIENT.ramadhan
                      } text-white p-4 shadow-sm`}
                    >
                      <span className="inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/20">
                        {pr.badgeLabel}
                      </span>
                      <p className="text-sm font-extrabold mt-1">{pr.title}</p>
                      {pr.description && (
                        <p className="text-xs text-white/85 mt-0.5">{pr.description}</p>
                      )}
                    </div>
                  ))}
              </div>
            )}

            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <UtensilsCrossed className="w-4 h-4 text-violet-600" /> Pre-Order Menu (Opsional)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Pesan menu lebih awal agar hidangan langsung siap tanpa menunggu lama saat tiba.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="text-xs font-bold text-violet-700 bg-violet-50 hover:bg-violet-100 px-3 py-1.5 rounded-xl"
                >
                  Lewati (Pesan di Tempat) →
                </button>
              </div>

              {/* Cook Timing */}
              <div className="bg-violet-50/70 border border-violet-100 rounded-2xl p-3.5">
                <p className="text-xs font-bold text-violet-900 mb-2 flex items-center gap-1.5">
                  <ChefHat className="w-3.5 h-3.5" /> Kapan menu Pre-Order ingin mulai dimasak dapur?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCookTiming('on_arrival')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      cookTiming === 'on_arrival'
                        ? 'bg-white border-violet-500 ring-2 ring-violet-500/20'
                        : 'bg-white/60 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">Masak Saat Tiba (Check-In)</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Hidangan disajikan hangat & segar begitu Anda lapor ke kasir.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCookTiming('on_time')}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      cookTiming === 'on_time'
                        ? 'bg-white border-violet-500 ring-2 ring-violet-500/20'
                        : 'bg-white/60 border-slate-200 hover:bg-white'
                    }`}
                  >
                    <p className="text-xs font-bold text-slate-900">
                      Siap Tepat Jam {reservationTime}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Dapur menyiapkan lebih awal agar siap saji saat jam reservasi.
                    </p>
                  </button>
                </div>
              </div>

              {/* Search & Category */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Cari menu makanan atau minuman..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-1">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                      selectedCategory === cat
                        ? 'bg-violet-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {/* Product List */}
              {filteredProducts.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-sm">
                  Belum ada menu yang cocok ditemukan.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
                  {filteredProducts.map((p) => {
                    const qty = preOrderCart[p.id] || 0;
                    const autoPromo = getBestAutoPromoForProduct(promotions, p);
                    return (
                      <div
                        key={p.id}
                        className={`p-3 rounded-2xl border flex items-center justify-between gap-3 transition-all ${
                          qty > 0
                            ? 'border-violet-400 bg-violet-50/40'
                            : autoPromo
                            ? 'border-rose-200 bg-rose-50/20'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {p.image && (
                            <img
                              src={p.image}
                              alt={p.name}
                              className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                                {p.category}
                              </p>
                              {autoPromo && (
                                <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700">
                                  {autoPromo.promo.badgeLabel}
                                </span>
                              )}
                            </div>
                            <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                            {autoPromo ? (
                              <div className="flex items-baseline gap-1.5 mt-0.5">
                                <span className="text-xs font-extrabold text-rose-600">
                                  {formatRp(autoPromo.finalUnitPrice)}
                                </span>
                                <span className="text-[10px] text-slate-400 line-through">
                                  {formatRp(p.sellPrice)}
                                </span>
                              </div>
                            ) : (
                              <p className="text-xs font-extrabold text-violet-700 mt-0.5">
                                {formatRp(p.sellPrice)}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {qty > 0 ? (
                            <>
                              <button
                                type="button"
                                onClick={() => updateCartQty(p.id, -1)}
                                className="w-7 h-7 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-700 hover:bg-slate-100"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="w-6 text-center text-sm font-extrabold text-violet-700">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQty(p.id, 1)}
                                className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center hover:bg-violet-700"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => updateCartQty(p.id, 1)}
                              className="px-3 py-1.5 rounded-xl bg-violet-50 text-violet-700 text-xs font-bold hover:bg-violet-100 flex items-center gap-1"
                            >
                              <Plus className="w-3.5 h-3.5" /> Tambah
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Footer Actions Step 2 */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold hover:bg-slate-50 flex items-center gap-1.5"
                >
                  <ArrowLeft className="w-3.5 h-3.5" /> Kembali
                </button>
                <div className="text-xs">
                  <p className="text-slate-500">
                    Pre-Order: <strong>{preOrderSummary.totalQty} item</strong>
                  </p>
                  <p className="font-extrabold text-violet-700 text-sm">
                    {formatRp(preOrderSummary.totalAmount)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="w-full sm:w-auto px-6 py-3 bg-violet-600 text-white font-bold text-sm rounded-xl hover:bg-violet-700 flex items-center justify-center gap-2"
              >
                Lanjut Konfirmasi <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* ================= STEP 3: DATA PEMESAN & PEMBAYARAN ================= */}
        {step === 3 && (
          <form onSubmit={handleSubmitBooking} className="space-y-4">
            {/* Ringkasan Jadwal & Meja */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Ringkasan Reservasi</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <p className="text-slate-400 font-medium">Tanggal</p>
                  <p className="font-bold text-slate-800 mt-0.5">{reservationDate}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <p className="text-slate-400 font-medium">Jam</p>
                  <p className="font-bold text-slate-800 mt-0.5">{reservationTime}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <p className="text-slate-400 font-medium">Meja</p>
                  <p className="font-bold text-violet-700 mt-0.5">{selectedTable?.name}</p>
                </div>
                <div className="bg-slate-50 rounded-xl p-2.5">
                  <p className="text-slate-400 font-medium">Tamu</p>
                  <p className="font-bold text-slate-800 mt-0.5">{partySize} Orang</p>
                </div>
              </div>

              {preOrderSummary.items.length > 0 && (
                <div className="border-t border-slate-100 pt-3">
                  <div className="flex items-center justify-between text-xs mb-2">
                    <span className="font-bold text-slate-700">
                      Menu Pre-Order ({preOrderSummary.totalQty} item)
                    </span>
                    <span className="text-[11px] font-semibold text-violet-600 bg-violet-50 px-2 py-0.5 rounded-full">
                      {cookTiming === 'on_time'
                        ? `Siap jam ${reservationTime}`
                        : 'Masak saat tiba'}
                    </span>
                  </div>
                  <ul className="space-y-1 text-xs text-slate-600">
                    {preOrderSummary.items.map((it) => (
                      <li key={it.product.id} className="flex justify-between">
                        <span>
                          {it.quantity}x {it.product.name}
                        </span>
                        <span className="font-semibold text-slate-800">
                          {formatRp(it.subtotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex justify-between text-xs font-extrabold text-slate-900 border-t border-dashed border-slate-200 mt-2 pt-2">
                    <span>Total Pre-Order</span>
                    <span>{formatRp(preOrderSummary.totalAmount)}</span>
                  </div>
                </div>
              )}
            </div>

            {/* Form Data Pemesan */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 space-y-4">
              <h2 className="text-sm font-bold text-slate-900">Data Pemesan</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Budi Santoso"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1.5">
                    No. WhatsApp *
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="0812xxxxxxxx"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1.5">
                  Catatan Khusus (Opsional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Contoh: Butuh kursi bayi, acara ulang tahun, tidak pedas..."
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 resize-none"
                />
              </div>
            </div>

            {/* Opsi Pembayaran DP / Pre-Order */}
            <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm p-5 space-y-3">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <CreditCard className="w-4 h-4 text-violet-600" /> Pembayaran Reservasi
              </h2>

              {store?.onlinePaymentEnabled ? (
                <div className="space-y-2.5">
                  {store.requireDp && store.dpAmount > 0 ? (
                    <label
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 cursor-pointer transition-all ${
                        payOption === 'dp'
                          ? 'border-violet-600 bg-violet-50/50'
                          : 'border-slate-200 hover:border-violet-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payOption"
                        checked={payOption === 'dp'}
                        onChange={() => setPayOption('dp')}
                        className="mt-1 accent-violet-600"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            Bayar DP Reservasi (QRIS / E-Wallet / VA)
                          </span>
                          <span className="text-sm font-extrabold text-violet-700">
                            {formatRp(
                              preOrderSummary.totalAmount > 0
                                ? Math.min(store.dpAmount, preOrderSummary.totalAmount)
                                : store.dpAmount
                            )}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Otomatis memotong tagihan saat Anda membayar di kasir nanti.
                        </p>
                      </div>
                    </label>
                  ) : (
                    <label
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 cursor-pointer transition-all ${
                        payOption === 'none'
                          ? 'border-violet-600 bg-violet-50/50'
                          : 'border-slate-200 hover:border-violet-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payOption"
                        checked={payOption === 'none'}
                        onChange={() => setPayOption('none')}
                        className="mt-1 accent-violet-600"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900">
                            Booking Tanpa DP (Bayar di Kasir)
                          </span>
                          <span className="text-sm font-extrabold text-emerald-700">Rp 0</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Cukup tunjukkan E-Ticket saat tiba di restoran.
                        </p>
                      </div>
                    </label>
                  )}

                  {preOrderSummary.totalAmount > 0 && (
                    <label
                      className={`flex items-start gap-3 p-3.5 rounded-2xl border-2 cursor-pointer transition-all ${
                        payOption === 'full'
                          ? 'border-violet-600 bg-violet-50/50'
                          : 'border-slate-200 hover:border-violet-300'
                      }`}
                    >
                      <input
                        type="radio"
                        name="payOption"
                        checked={payOption === 'full'}
                        onChange={() => setPayOption('full')}
                        className="mt-1 accent-violet-600"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                            Bayar Lunas Pre-Order Sekarang
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">
                              Lebih Cepat
                            </span>
                          </span>
                          <span className="text-sm font-extrabold text-violet-700">
                            {formatRp(preOrderSummary.totalAmount)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Langsung lunas via Midtrans, saat tiba tinggal duduk & nikmati hidangan.
                        </p>
                      </div>
                    </label>
                  )}
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  Toko ini menerima reservasi <strong>tanpa pembayaran DP online</strong>. Pembayaran dilakukan langsung di kasir saat kedatangan.
                </div>
              )}

              {submitError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setStep(store?.allowPreOrder ? 2 : 1)}
                className="w-full sm:w-auto px-5 py-3 rounded-2xl border border-slate-200 bg-white text-slate-700 text-sm font-bold hover:bg-slate-50 flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" /> Kembali
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full sm:w-auto px-7 py-3.5 rounded-2xl bg-violet-600 text-white text-sm font-bold hover:bg-violet-700 disabled:opacity-50 flex items-center justify-center gap-2 shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Memproses Reservasi...
                  </>
                ) : calculatedPayNow > 0 ? (
                  <>
                    <Sparkles className="w-4 h-4" /> Bayar {formatRp(calculatedPayNow)} & Konfirmasi
                  </>
                ) : (
                  <>
                    <CalendarCheck className="w-4 h-4" /> Konfirmasi Reservasi Sekarang
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* ================= STEP 4: E-TICKET ================= */}
        {step === 4 && activeTicket && (
          <div className="bg-white rounded-3xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white p-6 text-center">
              <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center mx-auto mb-3">
                <Ticket className="w-6 h-6" />
              </div>
              <p className="text-xs font-bold uppercase tracking-widest text-emerald-100">
                E-Ticket Reservasi Meja
              </p>
              <h2 className="text-2xl sm:text-3xl font-black tracking-wide mt-1">
                #{activeTicket.bookingCode}
              </h2>
              <div className="mt-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/20 text-xs font-bold">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {activeTicket.status === 'CONFIRMED'
                  ? 'Reservasi Terkonfirmasi'
                  : activeTicket.status === 'SEATED'
                  ? 'Sudah Check-In di Meja'
                  : activeTicket.status === 'CANCELLED'
                  ? 'Dibatalkan'
                  : 'Menunggu Konfirmasi / Pembayaran'}
              </div>
            </div>

            <div className="p-6 space-y-5">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-50 rounded-2xl p-3">
                  <p className="text-slate-400">Nama Pemesan</p>
                  <p className="font-bold text-slate-900 mt-0.5 text-sm">
                    {activeTicket.customerName}
                  </p>
                  <p className="text-slate-500 mt-0.5">{activeTicket.customerPhone}</p>
                </div>
                <div className="bg-slate-50 rounded-2xl p-3">
                  <p className="text-slate-400">Jadwal & Meja</p>
                  <p className="font-bold text-violet-700 mt-0.5 text-sm">
                    {activeTicket.tableName} ({activeTicket.partySize} Org)
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    {activeTicket.reservationDate} • {activeTicket.reservationTime}
                  </p>
                </div>
              </div>

              {activeTicket.preOrderItems.length > 0 && (
                <div className="border border-slate-200 rounded-2xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-xs font-bold text-slate-800">Menu Pre-Order</p>
                    <span className="text-[11px] font-semibold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-full">
                      {activeTicket.cookTiming === 'on_time'
                        ? `Siap jam ${activeTicket.reservationTime}`
                        : 'Masak saat tiba'}
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-600">
                    {activeTicket.preOrderItems.map((it, idx) => (
                      <li key={`${it.productId}-${idx}`} className="flex justify-between">
                        <span>
                          {it.quantity}x {it.productName}
                        </span>
                        <span className="font-semibold text-slate-900">
                          {formatRp(it.subtotal)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="flex justify-between text-xs font-extrabold text-slate-900 border-t border-dashed border-slate-200 mt-2.5 pt-2.5">
                    <span>Total Pre-Order</span>
                    <span>{formatRp(activeTicket.preOrderTotal)}</span>
                  </div>
                </div>
              )}

              {/* Status Pembayaran DP */}
              {activeTicket.depositAmount > 0 && (
                <div
                  className={`rounded-2xl p-4 border text-xs flex items-center justify-between gap-3 ${
                    activeTicket.depositPaymentStatus === 'paid'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                  }`}
                >
                  <div>
                    <p className="font-bold">
                      {activeTicket.isPreOrderFullyPaid
                        ? 'Pembayaran Lunas Pre-Order'
                        : 'Uang Muka (DP) Reservasi'}
                    </p>
                    <p className="mt-0.5">
                      Status:{' '}
                      <strong>
                        {activeTicket.depositPaymentStatus === 'paid'
                          ? 'LUNAS'
                          : activeTicket.depositPaymentStatus === 'failed'
                          ? 'GAGAL / KEDALUWARSA'
                          : 'MENUNGGU PEMBAYARAN'}
                      </strong>
                    </p>
                  </div>
                  <span className="text-sm font-black shrink-0">
                    {formatRp(activeTicket.depositAmount)}
                  </span>
                </div>
              )}

              {activeTicket.note && (
                <div className="text-xs bg-slate-50 rounded-xl p-3 text-slate-600">
                  <strong>Catatan:</strong> {activeTicket.note}
                </div>
              )}

              <div className="text-center text-xs text-slate-500 bg-violet-50/60 border border-violet-100 rounded-2xl p-3.5">
                Simpan atau screenshot E-Ticket ini dan tunjukkan kode{' '}
                <strong className="text-violet-700">#{activeTicket.bookingCode}</strong> ke kasir saat tiba di{' '}
                <strong>{store?.storeName || 'lokasi'}</strong>.
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                {activeTicket.depositAmount > 0 &&
                  activeTicket.depositPaymentStatus !== 'paid' && (
                    <button
                      type="button"
                      disabled={isCheckingTicket}
                      onClick={() => fetchBookingStatus(activeTicket.bookingCode)}
                      className="flex-1 py-3 rounded-xl bg-amber-500 text-white text-xs font-bold hover:bg-amber-600 flex items-center justify-center gap-1.5"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isCheckingTicket ? 'animate-spin' : ''}`}
                      />
                      Periksa Status Pembayaran
                    </button>
                  )}
                <button
                  type="button"
                  onClick={handleResetNewBooking}
                  className="flex-1 py-3 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 flex items-center justify-center gap-1.5"
                >
                  <Store className="w-3.5 h-3.5" /> Buat Reservasi Lain
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default function BookingPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-500">
          <Loader2 className="w-8 h-8 animate-spin text-violet-600 mb-3" />
          <p className="text-sm font-medium">Menyiapkan halaman booking...</p>
        </div>
      }
    >
      <BookingPageContent />
    </Suspense>
  );
}
