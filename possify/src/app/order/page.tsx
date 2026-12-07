'use client';

import React, { Suspense, useEffect, useState, useMemo, useCallback } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  X,
  CreditCard,
  Banknote,
  RefreshCw,
  WifiOff,
  Store,
  MapPin,
  Phone,
  Truck,
  Tag,
  Ticket,
} from 'lucide-react';
import type { PromoBannerTheme, StorePromotion } from '@/types/pos';
import { calculateCartPromotions, getBestAutoPromoForProduct } from '@/lib/promoUtils';

const PROMO_BANNER_GRADIENT: Record<PromoBannerTheme, string> = {
  ramadhan: 'from-emerald-700 via-teal-600 to-emerald-800',
  new_menu: 'from-violet-700 via-purple-600 to-indigo-700',
  flash: 'from-rose-600 via-pink-600 to-orange-600',
  happy_hour: 'from-amber-500 via-orange-500 to-amber-600',
};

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

interface PublicStoreInfo {
  storeId: string;
  storeName: string;
  enableTax: boolean;
  taxPercent: number;
  onlinePaymentEnabled: boolean;
  midtransClientKey: string;
  midtransIsProduction: boolean;
  isStoreOnline?: boolean;
  lastHeartbeatAt?: string | null;
  homeDeliveryEnabled?: boolean;
  deliveryFlatFee?: number;
  deliveryFreeMinOrder?: number;
  deliveryAllowCod?: boolean;
}

interface OrderStatusInfo {
  orderNumber: string;
  tableNumber: string;
  orderType?: 'dine_in' | 'takeaway' | 'delivery';
  customerName?: string | null;
  customerPhone?: string | null;
  deliveryAddress?: string | null;
  deliveryFee?: number;
  totalAmount: number;
  paymentMethod: string;
  paymentStatus: string;
  fulfillmentStatus: string;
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

function loadSnapScript(clientKey: string, isProduction: boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const src = isProduction
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js';

    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-centpos-snap="true"]`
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

function OrderPageContent() {
  const searchParams = useSearchParams();
  const storeId = searchParams.get('storeId') || 'default-store';
  const rawTableParam = (searchParams.get('table') || '').trim();
  const rawModeParam = (searchParams.get('mode') || '').trim().toLowerCase();
  const isDeliveryUrl =
    rawModeParam === 'delivery' || rawTableParam.toLowerCase() === 'delivery';
  const isTakeawayQr =
    isDeliveryUrl ||
    rawModeParam === 'takeaway' ||
    !rawTableParam ||
    rawTableParam.toLowerCase() === 'takeaway';
  const tableNumber = isDeliveryUrl
    ? 'DELIVERY'
    : isTakeawayQr
    ? 'TAKEAWAY'
    : rawTableParam;
  const initialOrderNumber = searchParams.get('orderNumber') || '';

  const [store, setStore] = useState<PublicStoreInfo | null>(null);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [promotions, setPromotions] = useState<StorePromotion[]>([]);
  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucherCode, setAppliedVoucherCode] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [cart, setCart] = useState<Record<string, number>>({});

  // Checkout modal
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [orderType, setOrderType] = useState<'dine_in' | 'takeaway' | 'delivery'>(
    isDeliveryUrl ? 'delivery' : isTakeawayQr ? 'takeaway' : 'dine_in'
  );
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [deliveryLat, setDeliveryLat] = useState<number | null>(null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(null);
  const [isLocatingGps, setIsLocatingGps] = useState(false);
  const [orderNote, setOrderNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'online' | 'cashier' | 'cod'>('online');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);

  const canUseDelivery = Boolean(store?.homeDeliveryEnabled);

  useEffect(() => {
    if (isTakeawayQr) {
      if (isDeliveryUrl && canUseDelivery) {
        setOrderType('delivery');
      } else if (!canUseDelivery && orderType === 'delivery') {
        setOrderType('takeaway');
      }
    } else {
      setOrderType('dine_in');
    }
  }, [isTakeawayQr, isDeliveryUrl, canUseDelivery]);

  const effectiveOrderType: 'dine_in' | 'takeaway' | 'delivery' = isTakeawayQr
    ? orderType === 'delivery' && canUseDelivery
      ? 'delivery'
      : 'takeaway'
    : orderType === 'delivery'
    ? 'takeaway'
    : orderType;
  const effectiveTableNumber =
    effectiveOrderType === 'delivery'
      ? 'DELIVERY'
      : effectiveOrderType === 'takeaway'
      ? 'TAKEAWAY'
      : tableNumber;

  // Order status screen
  const [activeOrder, setActiveOrder] = useState<OrderStatusInfo | null>(null);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);

  const fetchOrderStatus = useCallback(async (orderNumber: string) => {
    if (!orderNumber) return;
    setIsCheckingStatus(true);
    try {
      const res = await fetch(
        `/api/order/status?orderNumber=${encodeURIComponent(orderNumber)}`,
        { cache: 'no-store' }
      );
      if (res.ok) {
        const data = await res.json();
        setActiveOrder(data);
      }
    } catch {
      // ignore
    } finally {
      setIsCheckingStatus(false);
    }
  }, []);

  const loadMenu = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(
        `/api/order/menu?storeId=${encodeURIComponent(storeId)}`,
        { cache: 'no-store' }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memuat menu toko.');
      }
      setStore(data.store);
      setProducts(Array.isArray(data.products) ? data.products : []);
      setPromotions(Array.isArray(data.promotions) ? data.promotions : []);
      if (!data.store?.onlinePaymentEnabled) {
        setPaymentMethod(isDeliveryUrl && data.store?.homeDeliveryEnabled ? 'cod' : 'cashier');
      }
    } catch (err: any) {
      setLoadError(err?.message || 'Terjadi kesalahan saat memuat menu.');
    } finally {
      setIsLoading(false);
    }
  }, [storeId]);

  useEffect(() => {
    loadMenu();
    if (initialOrderNumber) {
      fetchOrderStatus(initialOrderNumber);
    }
  }, [loadMenu, initialOrderNumber, fetchOrderStatus]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category).filter(Boolean)));
    return ['Semua', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter(
      (p) =>
        (selectedCategory === 'Semua' || p.category === selectedCategory) &&
        (!q || p.name.toLowerCase().includes(q))
    );
  }, [products, selectedCategory, searchQuery]);

  // Auto-poll status pesanan tiap 8 detik saat berada di layar Tracking (khususnya untuk Delivery)
  useEffect(() => {
    if (!activeOrder || activeOrder.fulfillmentStatus === 'completed' || activeOrder.fulfillmentStatus === 'cancelled') {
      return;
    }
    const timer = setInterval(() => {
      void fetchOrderStatus(activeOrder.orderNumber);
    }, 8000);
    return () => clearInterval(timer);
  }, [activeOrder, fetchOrderStatus]);

  // Sinkronkan metode pembayaran default saat berpindah antara Delivery & Pickup
  useEffect(() => {
    if (effectiveOrderType === 'delivery') {
      if (paymentMethod === 'cashier') {
        setPaymentMethod(store?.onlinePaymentEnabled ? 'online' : 'cod');
      }
    } else if (paymentMethod === 'cod') {
      setPaymentMethod(store?.onlinePaymentEnabled ? 'online' : 'cashier');
    }
  }, [effectiveOrderType, paymentMethod, store?.onlinePaymentEnabled]);

  const handleCaptureGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setCheckoutError('Browser Anda tidak mendukung fitur lokasi GPS.');
      return;
    }
    setIsLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setDeliveryLat(Number(pos.coords.latitude.toFixed(6)));
        setDeliveryLng(Number(pos.coords.longitude.toFixed(6)));
        setIsLocatingGps(false);
      },
      () => {
        setIsLocatingGps(false);
        setCheckoutError('Gagal mengambil lokasi GPS. Pastikan izin lokasi aktif atau ketik alamat lengkap Anda.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const cartSummary = useMemo(() => {
    let count = 0;
    let subtotal = 0;
    const items: Array<PublicProduct & { quantity: number; subtotal: number }> = [];

    for (const p of products) {
      const qty = cart[p.id] || 0;
      if (qty > 0) {
        count += qty;
        const lineSub = qty * p.sellPrice;
        subtotal += lineSub;
        items.push({ ...p, quantity: qty, subtotal: lineSub });
      }
    }

    const promoCalc = calculateCartPromotions(
      promotions,
      items.map((it) => ({
        productId: it.id,
        category: it.category,
        unitPrice: it.sellPrice,
        quantity: it.quantity,
      })),
      appliedVoucherCode
    );

    const promoDiscount = promoCalc.totalPromoDiscount;
    const subtotalAfterPromo = Math.max(0, subtotal - promoDiscount);
    const taxPercent = store?.enableTax ? store.taxPercent : 0;
    const taxAmount = Math.round((subtotalAfterPromo * taxPercent) / 100);
    const flatFee = Number(store?.deliveryFlatFee ?? 8000);
    const freeMin = Number(store?.deliveryFreeMinOrder ?? 50000);
    const deliveryFee =
      effectiveOrderType === 'delivery'
        ? freeMin > 0 && subtotalAfterPromo >= freeMin
          ? 0
          : flatFee
        : 0;
    const totalAmount = Math.max(0, subtotalAfterPromo + taxAmount + deliveryFee);

    return {
      count,
      subtotal,
      promoCalc,
      promoDiscount,
      taxPercent,
      taxAmount,
      deliveryFee,
      flatFee,
      freeMin,
      totalAmount,
      items,
    };
  }, [products, cart, store, effectiveOrderType, promotions, appliedVoucherCode]);

  const changeQty = (productId: string, delta: number) => {
    setCart((prev) => {
      const nextQty = (prev[productId] || 0) + delta;
      if (nextQty <= 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: nextQty };
    });
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartSummary.items.length === 0) return;

    if ((effectiveOrderType === 'takeaway' || effectiveOrderType === 'delivery') && !customerName.trim()) {
      setCheckoutError('Nama Anda wajib diisi untuk pesanan Takeaway / Delivery.');
      return;
    }

    if (effectiveOrderType === 'delivery') {
      if (!customerPhone.trim()) {
        setCheckoutError('Nomor WhatsApp aktif wajib diisi agar kurir dapat menghubungi Anda.');
        return;
      }
      if (!deliveryAddress.trim()) {
        setCheckoutError('Alamat lengkap & patokan rumah wajib diisi untuk pesanan Delivery.');
        return;
      }
    }

    setIsSubmitting(true);
    setCheckoutError(null);

    try {
      const res = await fetch('/api/order/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId,
          tableNumber: effectiveTableNumber,
          orderType: effectiveOrderType,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
          deliveryAddress: deliveryAddress.trim(),
          deliveryLat,
          deliveryLng,
          note: orderNote,
          paymentMethod,
          voucherCode: appliedVoucherCode && !cartSummary.promoCalc.voucherError ? appliedVoucherCode : '',
          items: cartSummary.items.map((it) => ({
            productId: it.id,
            quantity: it.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mengirim pesanan.');
      }

      if (paymentMethod === 'online' && data.snapToken && data.clientKey) {
        await loadSnapScript(data.clientKey, Boolean(data.isProduction));
        setIsCheckoutOpen(false);

        if (window.snap) {
          window.snap.pay(data.snapToken, {
            onSuccess: () => {
              setCart({});
              fetchOrderStatus(data.orderNumber);
            },
            onPending: () => {
              setCart({});
              fetchOrderStatus(data.orderNumber);
            },
            onError: () => {
              setCheckoutError('Pembayaran gagal atau dibatalkan.');
              fetchOrderStatus(data.orderNumber);
            },
            onClose: () => {
              fetchOrderStatus(data.orderNumber);
            },
          });
          return;
        }
      }

      setCart({});
      setIsCheckoutOpen(false);
      setActiveOrder({
        orderNumber: data.orderNumber,
        tableNumber: data.tableNumber,
        orderType: data.orderType || effectiveOrderType,
        customerName: customerName.trim() || null,
        customerPhone: customerPhone.trim() || null,
        deliveryAddress: deliveryAddress.trim() || null,
        deliveryFee: Number(data.deliveryFee || 0),
        totalAmount: data.totalAmount,
        paymentMethod: data.paymentMethod,
        paymentStatus: 'pending',
        fulfillmentStatus: 'new',
      });
    } catch (err: any) {
      setCheckoutError(err?.message || 'Terjadi kesalahan saat checkout.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6 text-slate-500 text-xs gap-2">
        <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
        <span>Memuat menu toko...</span>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-rose-200 p-6 text-center space-y-3">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h2 className="font-bold text-sm text-slate-900">Gagal Memuat Menu</h2>
          <p className="text-xs text-slate-500">{loadError}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex justify-center">
      <div className="w-full max-w-md bg-white min-h-screen shadow-xl flex flex-col relative">
        {/* Header Toko */}
        <header className="bg-gradient-to-br from-emerald-600 to-teal-700 text-white p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] text-emerald-100 font-medium">
                {isTakeawayQr
                  ? canUseDelivery
                    ? 'Pesan Online dari Rumah (Delivery & Pickup)'
                    : 'Pesan Mandiri • Takeaway (Bungkus)'
                  : 'Pesan Mandiri dari Meja'}
              </p>
              <h1 className="text-lg font-extrabold tracking-tight truncate">
                {store?.storeName || 'CentPOS'}
              </h1>
            </div>
            {isTakeawayQr ? (
              <span
                className={`px-3 py-1.5 rounded-full text-xs font-extrabold shadow-xs shrink-0 ${
                  effectiveOrderType === 'delivery'
                    ? 'bg-white text-emerald-800'
                    : 'bg-amber-400 text-slate-950'
                }`}
              >
                {effectiveOrderType === 'delivery' ? '🛵 Delivery' : 'Takeaway'}
              </span>
            ) : (
              <span className="px-3 py-1.5 rounded-full bg-white text-emerald-800 text-xs font-extrabold shadow-xs shrink-0">
                Meja {tableNumber}
              </span>
            )}
          </div>

          {/* Switcher Delivery vs Pickup (Hanya muncul di Link Online & jika Add-On Home Delivery aktif — TANPA Dine-In) */}
          {isTakeawayQr && canUseDelivery && store?.isStoreOnline !== false && !activeOrder && (
            <div className="mt-3 bg-black/20 p-1 rounded-xl grid grid-cols-2 gap-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setOrderType('delivery')}
                className={`py-2 rounded-lg transition-all ${
                  effectiveOrderType === 'delivery'
                    ? 'bg-white text-emerald-800 shadow-xs'
                    : 'text-emerald-50 hover:bg-white/10'
                }`}
              >
                🛵 Antar (Delivery)
              </button>
              <button
                type="button"
                onClick={() => setOrderType('takeaway')}
                className={`py-2 rounded-lg transition-all ${
                  effectiveOrderType === 'takeaway'
                    ? 'bg-amber-400 text-slate-950 shadow-xs'
                    : 'text-emerald-50 hover:bg-white/10'
                }`}
              >
                🥡 Ambil Sendiri
              </button>
            </div>
          )}

          {/* Promo Ongkir Delivery */}
          {effectiveOrderType === 'delivery' && store?.isStoreOnline !== false && !activeOrder && (
            <div className="mt-2.5 px-3 py-1.5 rounded-xl bg-amber-400/20 border border-amber-300/30 text-[11px] text-amber-100 leading-snug">
              {cartSummary.freeMin > 0 && cartSummary.subtotal >= cartSummary.freeMin ? (
                <span>🎉 <b>Selamat! Anda dapat GRATIS ONGKIR!</b></span>
              ) : cartSummary.freeMin > 0 && cartSummary.subtotal > 0 ? (
                <span>
                  🛵 Tambah <b>{formatRp(cartSummary.freeMin - cartSummary.subtotal)}</b> lagi untuk <b>GRATIS ONGKIR!</b>
                </span>
              ) : (
                <span>
                  🛵 Ongkir flat <b>{formatRp(cartSummary.flatFee)}</b>
                  {cartSummary.freeMin > 0 ? ` • Gratis ongkir min. ${formatRp(cartSummary.freeMin)}` : ''}
                </span>
              )}
            </div>
          )}

          <div className="mt-3 flex items-center gap-2 text-[11px] text-emerald-50">
            <span
              className={`w-2 h-2 rounded-full ${
                store?.isStoreOnline === false
                  ? 'bg-rose-400'
                  : store?.onlinePaymentEnabled
                  ? 'bg-emerald-300'
                  : 'bg-amber-300'
              }`}
            />
            <span>
              {store?.isStoreOnline === false
                ? 'Kasir Offline • Pemesanan Ditutup Sementara'
                : store?.onlinePaymentEnabled
                ? 'Pembayaran Online Aktif (QRIS / E-Wallet / VA)'
                : effectiveOrderType === 'delivery'
                ? 'Pesan Antar (Delivery) • Bayar COD Kurir'
                : isTakeawayQr
                ? 'Pesan Takeaway • Bayar di Kasir'
                : 'Pesan dari Meja • Bayar di Kasir'}
            </span>
          </div>

          {isTakeawayQr && store?.isStoreOnline !== false && (
            <div className="mt-2 px-3 py-1.5 rounded-xl bg-black/15 text-[11px] text-emerald-50 leading-snug">
              {canUseDelivery
                ? 'Khusus Delivery & Pickup. Ingin makan di tempat? Silakan duduk & scan QR di meja toko.'
                : 'Khusus pesan bungkus (Takeaway). Ingin makan di tempat? Silakan duduk di meja yang kosong lalu scan QR Code di meja Anda.'}
            </div>
          )}
        </header>

        {/* Layar Khusus Jika Kasir Toko Sedang Offline */}
        {!activeOrder && store && store.isStoreOnline === false ? (
          <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-6">
            <div className="w-20 h-20 rounded-3xl bg-amber-50 border border-amber-200 text-amber-600 flex items-center justify-center shadow-xs">
              <WifiOff className="w-10 h-10 stroke-[1.8]" />
            </div>

            <div className="space-y-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
                KASIR TOKO SEDANG OFFLINE
              </span>
              <h2 className="text-xl font-extrabold text-slate-900 tracking-tight">
                {isDeliveryUrl
                  ? 'Pemesanan Delivery Ditutup Sementara'
                  : isTakeawayQr
                  ? 'Pemesanan Online Ditutup Sementara'
                  : 'Pemesanan Meja Ditutup Sementara'}
              </h2>
              <p className="text-xs text-slate-500 max-w-xs mx-auto leading-relaxed">
                {isDeliveryUrl
                  ? 'Perangkat kasir toko saat ini sedang offline / tutup sementara sehingga layanan pesan antar belum dapat menerima order baru.'
                  : 'Perangkat kasir di toko saat ini sedang tidak terhubung ke internet. Agar pesanan Anda tidak tertunda, silakan memesan langsung ke kasir.'}
              </p>
            </div>

            {/* Instruction Card */}
            <div className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-5 text-left space-y-3.5 text-xs">
              <p className="font-bold text-slate-800 flex items-center gap-2">
                <Store className="w-4 h-4 text-emerald-600" />
                <span>{isDeliveryUrl ? 'Informasi Pemesanan Delivery:' : 'Petunjuk Pemesanan:'}</span>
              </p>

              {isDeliveryUrl ? (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      1
                    </span>
                    <div className="text-slate-600 leading-snug">
                      Pemesanan antar dari rumah dijeda otomatis agar pembayaran Anda tetap aman saat toko sedang offline / tutup.
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-amber-100 text-amber-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      2
                    </span>
                    <div className="text-slate-600 leading-snug">
                      Silakan coba tekan tombol <b>Cek Kembali Status Toko</b> beberapa menit lagi, atau hubungi gerai <b>{store.storeName}</b> secara langsung.
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      1
                    </span>
                    <div className="text-slate-600 leading-snug">
                      Kunjungi <b>Meja Kasir {store.storeName}</b> secara langsung.
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      2
                    </span>
                    <div className="text-slate-600 leading-snug">
                      {isTakeawayQr ? (
                        <>
                          Sebutkan pesanan{' '}
                          <span className="inline-block px-2 py-0.5 bg-amber-500 text-slate-950 font-extrabold rounded-md text-[11px]">
                            Takeaway (Bungkus)
                          </span>{' '}
                          Anda langsung kepada kasir.
                        </>
                      ) : (
                        <>
                          Sebutkan nomor meja Anda:{' '}
                          <span className="inline-block px-2 py-0.5 bg-emerald-700 text-white font-extrabold rounded-md text-[11px]">
                            Meja {tableNumber}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 font-bold flex items-center justify-center text-[11px] shrink-0 mt-0.5">
                      3
                    </span>
                    <div className="text-slate-600 leading-snug">
                      Saat mode offline, kasir hanya dapat menerima pembayaran{' '}
                      <b className="text-slate-900">Tunai (Cash)</b>.
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Refresh / Re-check button */}
            <div className="w-full space-y-2 pt-2">
              <button
                type="button"
                onClick={() => loadMenu()}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-[0.98] text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-xs transition-all"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Cek Kembali Status Kasir</span>
              </button>
              <p className="text-[11px] text-slate-400">
                Menu akan otomatis muncul kembali begitu koneksi internet kasir tersambung.
              </p>
            </div>
          </div>
        ) : activeOrder ? (() => {
          const isActiveDelivery =
            activeOrder.orderType === 'delivery' ||
            String(activeOrder.tableNumber || '').toUpperCase() === 'DELIVERY';
          const isActiveTakeaway =
            !isActiveDelivery &&
            (activeOrder.orderType === 'takeaway' ||
              String(activeOrder.tableNumber || '').toUpperCase() === 'TAKEAWAY');
          const deliveryStepRank: Record<string, number> = {
            new: 0,
            cooking: 1,
            delivering: 2,
            completed: 3,
          };
          const currentStepIdx = deliveryStepRank[activeOrder.fulfillmentStatus || 'new'] ?? 0;

          return (
          <div className="p-6 flex-1 flex flex-col items-center justify-center text-center space-y-5">
            {activeOrder.paymentStatus === 'paid' || activeOrder.paymentMethod === 'cod' ? (
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center">
                {isActiveDelivery ? <Truck className="w-9 h-9" /> : <CheckCircle2 className="w-9 h-9" />}
              </div>
            ) : (
              <div className="w-16 h-16 rounded-full bg-amber-100 text-amber-600 flex items-center justify-center">
                <Clock className="w-9 h-9" />
              </div>
            )}

            <div className="space-y-1.5">
              <span
                className={`inline-block px-3 py-1 rounded-full text-[11px] font-bold ${
                  activeOrder.paymentStatus === 'paid'
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-800'
                }`}
              >
                {activeOrder.paymentStatus === 'paid'
                  ? 'LUNAS • PESANAN DIPROSES'
                  : activeOrder.paymentMethod === 'cod'
                  ? 'COD • BAYAR KE KURIR SAAT TIBA'
                  : activeOrder.paymentMethod === 'cashier'
                  ? 'MENUNGGU PEMBAYARAN DI KASIR'
                  : 'MENUNGGU KONFIRMASI PEMBAYARAN'}
              </span>

              <h2 className="text-lg font-extrabold text-slate-900">
                {activeOrder.paymentStatus === 'paid' || activeOrder.paymentMethod === 'cod'
                  ? 'Terima Kasih! Pesanan Diterima'
                  : 'Pesanan Tercatat'}
              </h2>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                {isActiveDelivery
                  ? activeOrder.fulfillmentStatus === 'completed'
                    ? 'Pesanan Delivery Anda telah tiba & selesai. Selamat menikmati!'
                    : activeOrder.fulfillmentStatus === 'delivering'
                    ? 'Kurir sedang dalam perjalanan mengantar pesanan ke alamat Anda.'
                    : 'Pesanan Delivery Anda sedang diproses toko. Status di bawah terupdate otomatis.'
                  : activeOrder.paymentStatus === 'paid'
                  ? isActiveTakeaway
                    ? 'Pesanan Takeaway Anda sedang disiapkan. Silakan ambil di counter kasir saat nama Anda dipanggil.'
                    : `Pesanan untuk Meja ${activeOrder.tableNumber} sedang disiapkan. Silakan tunggu di meja Anda.`
                  : activeOrder.paymentMethod === 'cashier'
                  ? `Silakan lakukan pembayaran di kasir dengan menyebutkan Nomor Order di bawah ini.`
                  : `Jika Anda baru saja menyelesaikan pembayaran, klik tombol Periksa Status di bawah.`}
              </p>
            </div>

            {/* Pelacakan 4 Langkah Real-Time Khusus Delivery */}
            {isActiveDelivery && (
              <div className="w-full bg-white border border-slate-200 rounded-2xl p-4 text-left space-y-2.5 shadow-2xs">
                {[
                  { label: 'Pesanan Diterima Toko' },
                  { label: 'Sedang Dimasak di Dapur' },
                  { label: 'Sedang Diantar Kurir ke Alamat Anda' },
                  { label: 'Pesanan Tiba / Selesai' },
                ].map((st, idx) => (
                  <div
                    key={st.label}
                    className={`flex items-center gap-3 text-xs ${
                      idx <= currentStepIdx ? 'text-slate-900 font-bold' : 'text-slate-400'
                    }`}
                  >
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-extrabold shrink-0 ${
                        idx < currentStepIdx
                          ? 'bg-emerald-600 text-white'
                          : idx === currentStepIdx
                          ? 'bg-amber-400 text-slate-950 animate-pulse'
                          : 'bg-slate-100 text-slate-400'
                      }`}
                    >
                      {idx < currentStepIdx ? '✓' : idx + 1}
                    </span>
                    <span>{st.label}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="w-full bg-slate-50 border border-slate-200 rounded-2xl p-4 text-xs space-y-2 text-left">
              <div className="flex justify-between">
                <span className="text-slate-500">No. Order</span>
                <span className="font-mono font-bold text-slate-900">
                  {activeOrder.orderNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">
                  {isActiveDelivery || isActiveTakeaway ? 'Tipe Pesanan' : 'Meja'}
                </span>
                <span className="font-bold text-slate-900">
                  {isActiveDelivery
                    ? '🛵 Antar ke Rumah (Delivery)'
                    : isActiveTakeaway
                    ? '🥡 Takeaway (Bungkus)'
                    : `Meja ${activeOrder.tableNumber}`}
                </span>
              </div>
              {activeOrder.customerName && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Nama Penerima</span>
                  <span className="font-bold text-slate-900">{activeOrder.customerName}</span>
                </div>
              )}
              {isActiveDelivery && activeOrder.deliveryAddress && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 shrink-0">Alamat</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {activeOrder.deliveryAddress}
                  </span>
                </div>
              )}
              {isActiveDelivery && (
                <div className="flex justify-between">
                  <span className="text-slate-500">Ongkos Kirim</span>
                  <span className="font-bold text-emerald-700">
                    {Number(activeOrder.deliveryFee || 0) === 0
                      ? 'GRATIS'
                      : formatRp(Number(activeOrder.deliveryFee || 0))}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1.5 border-t border-slate-200">
                <span className="text-slate-500">Total</span>
                <span className="font-extrabold text-emerald-700">
                  {formatRp(activeOrder.totalAmount)}
                </span>
              </div>
            </div>

            <div className="w-full space-y-2.5">
              {(isActiveDelivery ||
                (activeOrder.paymentStatus !== 'paid' &&
                  activeOrder.paymentMethod === 'online')) && (
                <button
                  type="button"
                  disabled={isCheckingStatus}
                  onClick={() => fetchOrderStatus(activeOrder.orderNumber)}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isCheckingStatus ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {isActiveDelivery ? 'Segarkan Status Pengiriman' : 'Periksa Status Pembayaran'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setActiveOrder(null)}
                className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white rounded-xl text-xs font-bold"
              >
                Pesan Menu Tambahan
              </button>
            </div>
          </div>
          );
        })() : (
          <>
            {/* Search & Categories */}
            <div className="p-4 border-b border-slate-100 bg-white sticky top-0 z-10 space-y-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari menu makanan atau minuman..."
                  className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-0.5 text-xs font-bold">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-full shrink-0 transition-colors ${
                      selectedCategory === cat
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            {/* Event & Promo Banners */}
            {promotions.filter((pr) => pr.showBanner).length > 0 && (
              <div className="px-4 pt-3 space-y-2.5">
                {promotions
                  .filter((pr) => pr.showBanner)
                  .map((pr) => (
                    <div
                      key={pr.id}
                      className={`rounded-2xl bg-gradient-to-r ${
                        PROMO_BANNER_GRADIENT[pr.theme] || PROMO_BANNER_GRADIENT.ramadhan
                      } text-white p-3.5 shadow-sm flex items-center justify-between gap-3`}
                    >
                      <div className="min-w-0">
                        <span className="inline-block text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-white/20">
                          {pr.badgeLabel}
                        </span>
                        <p className="text-xs font-extrabold mt-1 leading-snug">{pr.title}</p>
                        {pr.description && (
                          <p className="text-[11px] text-white/85 mt-0.5 line-clamp-2">
                            {pr.description}
                          </p>
                        )}
                      </div>
                      {pr.voucherCode && (
                        <button
                          type="button"
                          onClick={() => {
                            setVoucherInput(pr.voucherCode);
                            setAppliedVoucherCode(pr.voucherCode);
                          }}
                          className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-black transition-colors ${
                            appliedVoucherCode === pr.voucherCode
                              ? 'bg-amber-300 text-slate-950'
                              : 'bg-white text-slate-900 hover:bg-amber-200'
                          }`}
                        >
                          {appliedVoucherCode === pr.voucherCode
                            ? `✓ ${pr.voucherCode}`
                            : `Pakai ${pr.voucherCode}`}
                        </button>
                      )}
                    </div>
                  ))}
              </div>
            )}

            {/* Menu List */}
            <div className="p-4 space-y-3 flex-1 pb-24">
              {filteredProducts.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  Menu belum tersedia atau tidak ditemukan.
                </div>
              ) : (
                filteredProducts.map((p) => {
                  const qty = cart[p.id] || 0;
                  const outOfStock = p.stock <= 0;
                  const autoPromo = getBestAutoPromoForProduct(promotions, p);

                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-3 p-3 rounded-2xl border ${
                        autoPromo ? 'border-rose-200 bg-rose-50/20' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {p.image ? (
                          <img
                            src={p.image}
                            alt={p.name}
                            className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div
                            className={`w-12 h-12 rounded-xl ${p.color} text-white font-bold text-sm flex items-center justify-center shrink-0`}
                          >
                            {p.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {p.name}
                            </p>
                            {autoPromo && (
                              <span className="text-[9px] font-black px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 shrink-0">
                                {autoPromo.promo.badgeLabel}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {outOfStock ? 'Stok habis' : `Tersedia (${p.stock} ${p.unit})`}
                          </p>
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
                            <p className="text-xs font-extrabold text-emerald-700 mt-0.5">
                              {formatRp(p.sellPrice)}
                            </p>
                          )}
                        </div>
                      </div>

                      {outOfStock ? (
                        <span className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 text-[11px] font-bold shrink-0">
                          Habis
                        </span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          onClick={() => changeQty(p.id, 1)}
                          className="px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs shrink-0 flex items-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Tambah</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => changeQty(p.id, -1)}
                            className="w-7 h-7 rounded-lg bg-slate-100 hover:bg-slate-200 flex items-center justify-center"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-bold w-4 text-center">{qty}</span>
                          <button
                            type="button"
                            onClick={() => changeQty(p.id, 1)}
                            className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Sticky Bottom Cart Bar */}
            {cartSummary.count > 0 && (
              <div className="sticky bottom-0 p-3 bg-white/95 backdrop-blur border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setCheckoutError(null);
                    setIsCheckoutOpen(true);
                  }}
                  className="w-full py-3 px-4 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl shadow-lg flex items-center justify-between text-xs font-bold transition-all active:scale-98"
                >
                  <span className="bg-emerald-800/60 px-2.5 py-1 rounded-lg flex items-center gap-1">
                    <ShoppingBag className="w-3.5 h-3.5" />
                    {cartSummary.count} Item
                  </span>
                  <span>Lihat Keranjang &amp; Bayar</span>
                  <span className="text-sm font-extrabold">
                    {formatRp(cartSummary.totalAmount)}
                  </span>
                </button>
              </div>
            )}
          </>
        )}

        {/* Modal Checkout */}
        {isCheckoutOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-3">
            <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="font-bold text-sm text-slate-900">Konfirmasi Pesanan</h3>
                  <p className="text-[11px] font-semibold text-emerald-700">
                    {effectiveOrderType === 'delivery'
                      ? '🛵 Antar ke Rumah (Home Delivery)'
                      : effectiveOrderType === 'takeaway'
                      ? '🥡 Takeaway (Ambil Sendiri)'
                      : `Makan di Tempat • Meja ${tableNumber}`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsCheckoutOpen(false)}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {checkoutError && (
                <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{checkoutError}</span>
                </div>
              )}

              <form onSubmit={handleCheckout} className="space-y-4 text-xs">
                <div className="space-y-2">
                  {cartSummary.items.map((it) => (
                    <div key={it.id} className="flex justify-between">
                      <span>
                        {it.quantity}x {it.name}
                      </span>
                      <span className="font-bold">{formatRp(it.subtotal)}</span>
                    </div>
                  ))}
                  {cartSummary.promoDiscount > 0 && (
                    <div className="flex justify-between text-rose-600 font-bold pt-1 border-t border-slate-100">
                      <span className="flex items-center gap-1">
                        <Tag className="w-3 h-3" />
                        Promo ({cartSummary.promoCalc.summaryLabels.join(' + ')})
                      </span>
                      <span>-{formatRp(cartSummary.promoDiscount)}</span>
                    </div>
                  )}
                  {cartSummary.taxAmount > 0 && (
                    <div className="flex justify-between text-slate-500 pt-1 border-t border-slate-100">
                      <span>Pajak ({cartSummary.taxPercent}%)</span>
                      <span>{formatRp(cartSummary.taxAmount)}</span>
                    </div>
                  )}
                  {effectiveOrderType === 'delivery' && (
                    <div
                      className={`flex justify-between pt-1 border-t border-slate-100 ${
                        cartSummary.deliveryFee === 0 ? 'text-emerald-600 font-bold' : 'text-slate-600'
                      }`}
                    >
                      <span>Ongkos Kirim</span>
                      <span>
                        {cartSummary.deliveryFee === 0 ? 'GRATIS 🎉' : formatRp(cartSummary.deliveryFee)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Input Kode Voucher jika toko memiliki voucher aktif */}
                {promotions.some((pr) => pr.mode === 'voucher') && (
                  <div className="p-3 rounded-xl bg-violet-50/70 border border-violet-200 space-y-2">
                    <label className="font-bold text-violet-900 flex items-center gap-1.5">
                      <Ticket className="w-3.5 h-3.5" /> Punya Kode Voucher?
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={voucherInput}
                        onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                        placeholder="Masukkan kode voucher..."
                        className="flex-1 px-3 py-1.5 rounded-lg border border-violet-200 bg-white uppercase font-bold text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => setAppliedVoucherCode(voucherInput.trim().toUpperCase())}
                        className="px-3 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs shrink-0"
                      >
                        Pakai
                      </button>
                    </div>
                    {cartSummary.promoCalc.voucherError && (
                      <p className="text-[11px] text-rose-600 font-semibold">
                        ⚠ {cartSummary.promoCalc.voucherError}
                      </p>
                    )}
                    {cartSummary.promoCalc.appliedVoucherPromo && (
                      <p className="text-[11px] text-emerald-700 font-bold">
                        ✓ Voucher {cartSummary.promoCalc.appliedVoucherPromo.voucherCode} aktif (-
                        {formatRp(cartSummary.promoCalc.voucherDiscount)})
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-2.5 pt-2 border-t border-slate-100">
                  {/* Hanya pada QR Meja: tamu yang sudah duduk tetap boleh memilih Bungkus jika mau bawa pulang */}
                  {!isTakeawayQr && (
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setOrderType('dine_in')}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                          orderType === 'dine_in'
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-800'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        Makan di Meja {tableNumber}
                      </button>
                      <button
                        type="button"
                        onClick={() => setOrderType('takeaway')}
                        className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all ${
                          orderType === 'takeaway'
                            ? 'bg-amber-50 border-amber-500 text-amber-900'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        Bungkus (Takeaway)
                      </button>
                    </div>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      {effectiveOrderType === 'delivery'
                        ? 'Nama Penerima *'
                        : effectiveOrderType === 'takeaway'
                        ? 'Nama Anda * (Wajib untuk panggilan Takeaway)'
                        : 'Nama Anda (Opsional)'}
                    </label>
                    <input
                      type="text"
                      required={effectiveOrderType === 'takeaway' || effectiveOrderType === 'delivery'}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Contoh: Andi"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>

                  {/* Form Khusus Home Delivery: Nomor WA + Alamat Lengkap + GPS Pin */}
                  {effectiveOrderType === 'delivery' && (
                    <>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Nomor WhatsApp Aktif *
                        </label>
                        <div className="relative">
                          <Phone className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                          <input
                            type="tel"
                            required
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value)}
                            placeholder="Contoh: 081234567890"
                            className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                          />
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="font-semibold text-slate-700">
                            Alamat Lengkap &amp; Patokan *
                          </label>
                          <button
                            type="button"
                            onClick={handleCaptureGps}
                            disabled={isLocatingGps}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded-lg border border-emerald-200"
                          >
                            <MapPin className="w-3 h-3" />
                            <span>{isLocatingGps ? 'Mencari GPS...' : 'Pin Lokasi GPS'}</span>
                          </button>
                        </div>
                        <textarea
                          rows={2}
                          required
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Nama jalan, nomor rumah, RT/RW, warna pagar / patokan"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                        />
                        {deliveryLat !== null && deliveryLng !== null && (
                          <p className="text-[10px] font-bold text-emerald-700 mt-1">
                            ✓ Koordinat GPS tersimpan ({deliveryLat}, {deliveryLng})
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Catatan Pesanan (Opsional)
                    </label>
                    <input
                      type="text"
                      value={orderNote}
                      onChange={(e) => setOrderNote(e.target.value)}
                      placeholder="Contoh: Es sedikit, tidak pedas"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="font-bold text-slate-800">Metode Pembayaran</p>

                  {store?.onlinePaymentEnabled && (
                    <label
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                        paymentMethod === 'online'
                          ? 'border-emerald-500 bg-emerald-50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <CreditCard className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div>
                          <p className="font-bold text-slate-900">
                            Bayar Langsung (QRIS / E-Wallet / VA)
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Otomatis terkonfirmasi &amp; langsung dimasak
                          </p>
                        </div>
                      </div>
                      <input
                        type="radio"
                        name="payMethod"
                        checked={paymentMethod === 'online'}
                        onChange={() => setPaymentMethod('online')}
                        className="accent-emerald-600"
                      />
                    </label>
                  )}

                  {effectiveOrderType === 'delivery' ? (
                    store?.deliveryAllowCod && (
                      <label
                        className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                          paymentMethod === 'cod'
                            ? 'border-emerald-500 bg-emerald-50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <Banknote className="w-4 h-4 text-amber-600 shrink-0" />
                          <div>
                            <p className="font-bold text-slate-900">COD — Bayar Tunai ke Kurir</p>
                            <p className="text-[11px] text-slate-500">
                              Siapkan uang pas saat kurir tiba di alamat Anda
                            </p>
                          </div>
                        </div>
                        <input
                          type="radio"
                          name="payMethod"
                          checked={paymentMethod === 'cod'}
                          onChange={() => setPaymentMethod('cod')}
                          className="accent-emerald-600"
                        />
                      </label>
                    )
                  ) : (
                    <label
                      className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer ${
                        paymentMethod === 'cashier'
                          ? 'border-emerald-500 bg-emerald-50'
                          : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <Banknote className="w-4 h-4 text-slate-600 shrink-0" />
                        <div>
                          <p className="font-bold text-slate-900">Bayar di Kasir (Tunai)</p>
                          <p className="text-[11px] text-slate-500">
                            Tunjukkan nomor pesanan ke kasir
                          </p>
                        </div>
                      </div>
                      <input
                        type="radio"
                        name="payMethod"
                        checked={paymentMethod === 'cashier'}
                        onChange={() => setPaymentMethod('cashier')}
                        className="accent-emerald-600"
                      />
                    </label>
                  )}
                </div>

                <div className="flex items-center justify-between text-sm font-extrabold pt-2 border-t border-slate-100">
                  <span>Total Bayar</span>
                  <span className="text-emerald-700">
                    {formatRp(cartSummary.totalAmount)}
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {isSubmitting
                      ? 'Memproses...'
                      : paymentMethod === 'online'
                      ? 'Pesan & Bayar Sekarang'
                      : paymentMethod === 'cod'
                      ? 'Pesan Delivery (Bayar COD)'
                      : 'Kirim Pesanan ke Kasir'}
                  </span>
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function OrderPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-50 flex items-center justify-center text-xs text-slate-500">
          Memuat halaman pemesanan...
        </div>
      }
    >
      <OrderPageContent />
    </Suspense>
  );
}
