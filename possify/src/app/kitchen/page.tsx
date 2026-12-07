'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Flame,
  History,
  KeyRound,
  LayoutList,
  Lock,
  LogOut,
  Maximize2,
  Minimize2,
  QrCode,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  UtensilsCrossed,
  Volume2,
  AlertTriangle,
  Loader2,
  Delete,
  Sparkles,
  WifiOff,
} from 'lucide-react';
import type { KitchenOrder, KitchenOrderStatus } from '@/types/pos';

interface KdsSession {
  storeId: string;
  storeName: string;
  token: string;
  slaWarningMinutes: number;
  slaDangerMinutes: number;
}

const KDS_SESSION_KEY = 'centpos_kds_session_v1';
const KDS_STATION_KEY = 'centpos_kds_station_v1';

/**
 * Memainkan bunyi bel dapur (2-nada chime) menggunakan Web Audio API tanpa file MP3 eksternal.
 */
function playKitchenChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playTone = (freq: number, startOffset: number, duration: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(0.28, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration);
    };

    playTone(880, 0, 0.25); // A5
    playTone(1174.66, 0.16, 0.4); // D6

    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Abaikan jika browser memblokir autoplay audio sebelum interaksi
  }
}

function formatElapsed(createdAt: string, nowMs: number): { text: string; minutes: number } {
  const start = new Date(createdAt).getTime();
  const diffSec = Math.max(0, Math.floor((nowMs - start) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  const text =
    hrs > 0
      ? `${hrs}:${String(remMins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
      : `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  return { text, minutes: mins };
}

function KitchenDisplayInner() {
  const searchParams = useSearchParams();
  const urlStoreId = (searchParams.get('store') || searchParams.get('storeId') || '').trim();
  const urlToken = (searchParams.get('token') || '').trim();

  // Auth & Pairing State
  const [session, setSession] = useState<KdsSession | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);
  const [preflightInfo, setPreflightInfo] = useState<{
    storeId: string;
    storeName: string;
    isUnlocked: boolean;
    lockReason?: string;
    validToken: boolean;
  } | null>(null);
  const [manualStoreId, setManualStoreId] = useState(urlStoreId);
  const [manualToken, setManualToken] = useState(urlToken);
  const [pinInput, setPinInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  // KDS Runtime State
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [categories, setCategories] = useState<string[]>(['Makanan', 'Minuman', 'Snack']);
  const [selectedStation, setSelectedStation] = useState<string>('Semua');
  const [activeView, setActiveView] = useState<'active' | 'history'>('active');
  const [showSummary, setShowSummary] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [isLoadingOrders, setIsLoadingOrders] = useState(false);
  const [pendingMigration, setPendingMigration] = useState(false);
  const [runtimeLockError, setRuntimeLockError] = useState<string | null>(null);
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [lastSyncedAt, setLastSyncedAt] = useState<string>('');
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isServerUnreachable, setIsServerUnreachable] = useState<boolean>(false);

  const isKdsOffline = !isBrowserOnline || isServerUnreachable;

  const knownPendingIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedOnceRef = useRef<boolean>(false);
  const wakeLockRef = useRef<any>(null);

  // Deteksi status online/offline browser perangkat dapur
  useEffect(() => {
    const handleOnline = () => {
      setIsBrowserOnline(true);
      setIsServerUnreachable(false);
    };
    const handleOffline = () => {
      setIsBrowserOnline(false);
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Live clock setiap 1 detik untuk timer SLA kartu
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Muat filter stasiun tersimpan per perangkat
  useEffect(() => {
    try {
      const savedStation = localStorage.getItem(KDS_STATION_KEY);
      if (savedStation) setSelectedStation(savedStation);
    } catch {
      // ignore
    }
  }, []);

  const handleSelectStation = (station: string) => {
    setSelectedStation(station);
    try {
      localStorage.setItem(KDS_STATION_KEY, station);
    } catch {
      // ignore
    }
  };

  // Inisialisasi sesi KDS & preflight check QR/Link Pairing (Opsi A)
  useEffect(() => {
    let active = true;

    const init = async () => {
      setIsInitializing(true);
      setAuthError(null);
      setRuntimeLockError(null);

      try {
        const rawSaved = localStorage.getItem(KDS_SESSION_KEY);
        const saved: KdsSession | null = rawSaved ? JSON.parse(rawSaved) : null;

        // Jika sudah ada sesi valid & cocok dengan URL (atau URL kosong), langsung resume
        if (
          saved &&
          saved.storeId &&
          (!urlStoreId || (saved.storeId === urlStoreId && (!urlToken || saved.token === urlToken)))
        ) {
          const checkRes = await fetch(
            `/api/kitchen/auth?storeId=${encodeURIComponent(saved.storeId)}&token=${encodeURIComponent(
              saved.token || ''
            )}`,
            { cache: 'no-store' }
          );
          if (checkRes.ok) {
            const checkData = await checkRes.json();
            if (checkData.isUnlocked && checkData.validToken) {
              if (active) {
                setSession({
                  ...saved,
                  storeName: checkData.storeName || saved.storeName,
                  slaWarningMinutes: checkData.slaWarningMinutes ?? saved.slaWarningMinutes,
                  slaDangerMinutes: checkData.slaDangerMinutes ?? saved.slaDangerMinutes,
                });
                setIsInitializing(false);
                return;
              }
            } else {
              // Token di-reset atau add-on nonaktif -> hapus sesi lama & tampilkan status
              localStorage.removeItem(KDS_SESSION_KEY);
              if (active) {
                setPreflightInfo({
                  storeId: saved.storeId,
                  storeName: checkData.storeName || saved.storeName,
                  isUnlocked: Boolean(checkData.isUnlocked),
                  lockReason: checkData.lockReason,
                  validToken: Boolean(checkData.validToken),
                });
                setManualStoreId(urlStoreId || saved.storeId);
                setManualToken(urlToken || '');
                setIsInitializing(false);
                return;
              }
            }
          }
        }

        // Jika datang dari QR Code / Link Pairing baru (?store=...&token=...)
        if (urlStoreId) {
          setManualStoreId(urlStoreId);
          setManualToken(urlToken);
          const res = await fetch(
            `/api/kitchen/auth?storeId=${encodeURIComponent(urlStoreId)}&token=${encodeURIComponent(
              urlToken
            )}`,
            { cache: 'no-store' }
          );
          const data = await res.json().catch(() => ({}));
          if (active) {
            if (res.ok) {
              setPreflightInfo({
                storeId: data.storeId,
                storeName: data.storeName,
                isUnlocked: Boolean(data.isUnlocked),
                lockReason: data.lockReason,
                validToken: Boolean(data.validToken),
              });
            } else {
              setAuthError(data?.error || 'Link pairing toko tidak ditemukan.');
            }
          }
        }
      } catch {
        if (active) {
          setAuthError('Gagal terhubung ke server CentPOS. Periksa koneksi internet tablet dapur.');
        }
      } finally {
        if (active) setIsInitializing(false);
      }
    };

    void init();
    return () => {
      active = false;
    };
  }, [urlStoreId, urlToken]);

  // Screen Wake Lock API: jaga layar tablet tetap menyala selama KDS aktif
  useEffect(() => {
    if (!session || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;

    let cancelled = false;
    const requestLock = async () => {
      try {
        const lock = await (navigator as any).wakeLock.request('screen');
        if (!cancelled) {
          wakeLockRef.current = lock;
          setWakeLockActive(true);
          lock.addEventListener('release', () => {
            setWakeLockActive(false);
          });
        }
      } catch {
        setWakeLockActive(false);
      }
    };

    void requestLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void requestLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      if (wakeLockRef.current) {
        void wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, [session]);

  // Monitor fullscreen state
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if unsupported
    }
  };

  // Fetch antrean pesanan dapur secara berkala
  const fetchOrders = useCallback(
    async (silent = false) => {
      if (!session) return;
      if (!silent) setIsLoadingOrders(true);
      try {
        const res = await fetch(
          `/api/kitchen/orders?storeId=${encodeURIComponent(session.storeId)}&token=${encodeURIComponent(
            session.token || ''
          )}&mode=kds`,
          { cache: 'no-store' }
        );
        const data = await res.json().catch(() => ({}));

        if (res.status === 401 || res.status === 403) {
          // Token di-reset atau add-on dicabut/expired dari CMS
          localStorage.removeItem(KDS_SESSION_KEY);
          setRuntimeLockError(
            data?.error || 'Sesi Layar Dapur terputus. Silakan pairing ulang dari perangkat Kasir.'
          );
          setSession(null);
          return;
        }

        if (!res.ok) return;

        setIsServerUnreachable(false);
        setPendingMigration(Boolean(data.pendingMigration));
        const fetchedOrders: KitchenOrder[] = Array.isArray(data.orders) ? data.orders : [];
        setOrders(fetchedOrders);
        if (Array.isArray(data.categories) && data.categories.length > 0) {
          setCategories(data.categories);
        }
        if (typeof data.slaWarningMinutes === 'number' || typeof data.slaDangerMinutes === 'number') {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  storeName: data.storeName || prev.storeName,
                  slaWarningMinutes: data.slaWarningMinutes ?? prev.slaWarningMinutes,
                  slaDangerMinutes: data.slaDangerMinutes ?? prev.slaDangerMinutes,
                }
              : prev
          );
        }

        // Deteksi pesanan baru masuk untuk membunyikan bel dapur
        const currentPendingIds = new Set(
          fetchedOrders.filter((o) => o.status === 'PENDING').map((o) => o.id)
        );
        if (hasLoadedOnceRef.current) {
          let hasNewOrder = false;
          currentPendingIds.forEach((id) => {
            if (!knownPendingIdsRef.current.has(id)) {
              hasNewOrder = true;
            }
          });
          if (hasNewOrder && soundEnabled) {
            playKitchenChime();
          }
        }
        knownPendingIdsRef.current = currentPendingIds;
        hasLoadedOnceRef.current = true;
        setLastSyncedAt(
          new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      } catch {
        // Tandai koneksi ke server terputus agar koki langsung tahu layar sedang offline
        setIsServerUnreachable(true);
      } finally {
        if (!silent) setIsLoadingOrders(false);
      }
    },
    [session, soundEnabled]
  );

  // Segarkan langsung begitu perangkat kembali online
  useEffect(() => {
    if (session && isBrowserOnline) {
      void fetchOrders(true);
    }
  }, [session, isBrowserOnline, fetchOrders]);

  // Auto-poll setiap 4 detik selama sesi dapur aktif
  useEffect(() => {
    if (!session) return;
    void fetchOrders(false);
    const interval = setInterval(() => {
      void fetchOrders(true);
    }, 4000);
    return () => clearInterval(interval);
  }, [session, fetchOrders]);

  // Submit PIN Pairing Opsi A
  const handleVerifyPin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const targetStore = (preflightInfo?.storeId || manualStoreId).trim();
    const targetToken = manualToken.trim();
    const cleanPin = pinInput.trim();

    if (!targetStore) {
      setAuthError('ID Toko belum diisi. Scan QR Pairing dari perangkat Kasir terlebih dahulu.');
      return;
    }
    if (!cleanPin) {
      setAuthError('Masukkan PIN Dapur terlebih dahulu.');
      return;
    }

    setIsAuthenticating(true);
    setAuthError(null);
    setRuntimeLockError(null);

    try {
      const res = await fetch('/api/kitchen/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeId: targetStore,
          token: targetToken,
          pin: cleanPin,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(data?.error || 'Verifikasi PIN Dapur gagal.');
        setPinInput('');
        return;
      }

      const newSession: KdsSession = {
        storeId: data.storeId,
        storeName: data.storeName,
        token: data.token || targetToken,
        slaWarningMinutes: data.slaWarningMinutes ?? 10,
        slaDangerMinutes: data.slaDangerMinutes ?? 15,
      };
      localStorage.setItem(KDS_SESSION_KEY, JSON.stringify(newSession));
      hasLoadedOnceRef.current = false;
      setSession(newSession);
      setPinInput('');
      if (soundEnabled) {
        playKitchenChime();
      }
    } catch {
      setAuthError('Gagal menghubungi server. Periksa koneksi internet.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleLogoutKds = () => {
    localStorage.removeItem(KDS_SESSION_KEY);
    hasLoadedOnceRef.current = false;
    setSession(null);
    setOrders([]);
    setPinInput('');
  };

  // Update status tiket (PENDING -> COOKING -> READY -> SERVED / Recall)
  const handleUpdateOrderStatus = async (orderId: string, nextStatus: KitchenOrderStatus) => {
    if (!session) return;
    setUpdatingOrderId(orderId);

    // Optimistic UI update
    setOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              status: nextStatus,
              items:
                nextStatus === 'READY'
                  ? o.items.map((it) => ({ ...it, done: true }))
                  : o.items,
            }
          : o
      )
    );

    try {
      const res = await fetch('/api/kitchen/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          storeId: session.storeId,
          token: session.token,
          mode: 'kds',
          status: nextStatus,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.order) {
        setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      } else {
        void fetchOrders(true);
      }
    } catch {
      void fetchOrders(true);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  // Centang / uncheck item satuan di dalam tiket
  const handleToggleItemDone = async (orderId: string, itemId: string) => {
    if (!session) return;

    setOrders((prev) =>
      prev.map((o) => {
        if (o.id !== orderId) return o;
        const nextItems = o.items.map((it) =>
          it.id === itemId ? { ...it, done: !it.done } : it
        );
        const nextStatus =
          o.status === 'PENDING' && nextItems.some((it) => it.done) ? 'COOKING' : o.status;
        return { ...o, items: nextItems, status: nextStatus };
      })
    );

    try {
      const res = await fetch('/api/kitchen/orders', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          storeId: session.storeId,
          token: session.token,
          mode: 'kds',
          toggleItemId: itemId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.order) {
        setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order : o)));
      }
    } catch {
      void fetchOrders(true);
    }
  };

  // Filter pesanan berdasarkan stasiun & tab aktif/riwayat
  const filteredOrders = useMemo(() => {
    const byView =
      activeView === 'active'
        ? orders.filter((o) => o.status !== 'SERVED')
        : orders
            .filter((o) => o.status === 'SERVED')
            .slice()
            .sort(
              (a, b) =>
                new Date(b.servedAt || b.updatedAt || b.createdAt).getTime() -
                new Date(a.servedAt || a.updatedAt || a.createdAt).getTime()
            );

    if (selectedStation === 'Semua') return byView;

    return byView.filter((order) =>
      order.items.some(
        (it) => (it.category || 'Umum').toLowerCase() === selectedStation.toLowerCase()
      )
    );
  }, [orders, activeView, selectedStation]);

  // Statistik antrean dapur
  const stats = useMemo(() => {
    const activeOnly = orders.filter((o) => o.status !== 'SERVED');
    return {
      pending: activeOnly.filter((o) => o.status === 'PENDING').length,
      cooking: activeOnly.filter((o) => o.status === 'COOKING').length,
      ready: activeOnly.filter((o) => o.status === 'READY').length,
      served: orders.filter((o) => o.status === 'SERVED').length,
    };
  }, [orders]);

  // Rekap Masak (All-Day Summary) — total item yang belum selesai dimasak
  const allDaySummary = useMemo(() => {
    const map = new Map<string, { name: string; category: string; qty: number }>();
    orders
      .filter((o) => o.status === 'PENDING' || o.status === 'COOKING')
      .forEach((order) => {
        order.items.forEach((it) => {
          if (it.done) return;
          const cat = it.category || 'Umum';
          if (
            selectedStation !== 'Semua' &&
            cat.toLowerCase() !== selectedStation.toLowerCase()
          ) {
            return;
          }
          const key = `${it.productName.toLowerCase()}__${cat.toLowerCase()}`;
          const prev = map.get(key);
          if (prev) {
            prev.qty += it.quantity;
          } else {
            map.set(key, { name: it.productName, category: cat, qty: it.quantity });
          }
        });
      });

    return Array.from(map.values()).sort((a, b) => b.qty - a.qty);
  }, [orders, selectedStation]);

  // =========================================================================
  // TAMPILAN 1: LOADING AWAL
  // =========================================================================
  if (isInitializing) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6">
        <div className="w-16 h-16 rounded-2xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center mb-4">
          <Loader2 className="w-8 h-8 text-orange-400 animate-spin" />
        </div>
        <p className="text-sm font-semibold text-slate-300">Menghubungkan ke Kitchen Display System...</p>
      </div>
    );
  }

  // =========================================================================
  // TAMPILAN 2: LAYAR PAIRING & INPUT PIN DAPUR (OPSI A)
  // =========================================================================
  if (!session) {
    const isLockedByAddon = preflightInfo && !preflightInfo.isUnlocked;
    const isInvalidToken = preflightInfo && preflightInfo.isUnlocked && !preflightInfo.validToken;

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-br from-orange-600 via-amber-600 to-rose-700 p-6 text-center relative">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-white/15 backdrop-blur-md border border-white/25 flex items-center justify-center mb-3 shadow-lg">
              <ChefHat className="w-8 h-8 text-white" />
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-black/25 text-amber-100 text-[10px] font-bold uppercase tracking-wider mb-1.5">
              <Flame className="w-3 h-3" />
              <span>CentPOS Kitchen Display (KDS)</span>
            </div>
            <h1 className="text-xl font-extrabold text-white tracking-tight">
              {preflightInfo?.storeName || 'Pairing Layar Dapur'}
            </h1>
            <p className="text-xs text-orange-100 mt-1">
              Layar khusus antrean dapur — terisolasi dari kasir & keuangan
            </p>
          </div>

          <div className="p-6 space-y-5">
            {runtimeLockError && (
              <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{runtimeLockError}</span>
              </div>
            )}

            {isLockedByAddon ? (
              <div className="text-center space-y-4 py-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                  <Lock className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-white">Add-On KDS Belum Aktif</h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    {preflightInfo?.lockReason ||
                      'Modul Kitchen Display System (KDS) belum aktif untuk toko ini. Silakan aktifkan melalui menu Layar Dapur (KDS) di perangkat Owner/Kasir.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Cek Ulang Status Lisensi</span>
                </button>
              </div>
            ) : isInvalidToken ? (
              <div className="text-center space-y-4 py-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
                  <QrCode className="w-7 h-7" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-white">QR / Token Pairing Kedaluwarsa</h2>
                  <p className="text-xs text-slate-400 leading-relaxed">
                    Token keamanan dapur telah di-reset oleh Owner. Silakan scan ulang QR Code Pairing terbaru dari menu{' '}
                    <span className="text-slate-200 font-semibold">Layar Dapur (KDS)</span> di perangkat Kasir.
                  </p>
                </div>
              </div>
            ) : (
              <form onSubmit={handleVerifyPin} className="space-y-4">
                {!preflightInfo?.storeId && (
                  <div className="space-y-3 bg-slate-950/60 border border-slate-800 rounded-2xl p-4">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
                      <QrCode className="w-4 h-4" />
                      <span>Belum Scan QR Pairing?</span>
                    </div>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Cara tercepat: Scan <strong>QR Code KDS</strong> dari perangkat Kasir (menu{' '}
                      <em>Layar Dapur (KDS)</em>), atau masukkan ID Toko & Token secara manual di bawah:
                    </p>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        ID Toko (Store ID)
                      </label>
                      <input
                        type="text"
                        value={manualStoreId}
                        onChange={(e) => setManualStoreId(e.target.value)}
                        placeholder="Contoh: store-123456"
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 mb-1">
                        Token Pairing KDS (opsional jika belum di-set)
                      </label>
                      <input
                        type="text"
                        value={manualToken}
                        onChange={(e) => setManualToken(e.target.value)}
                        placeholder="Tempel token dari Kasir"
                        className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white focus:outline-none focus:border-orange-500 font-mono"
                      />
                    </div>
                  </div>
                )}

                {/* Input PIN Dapur + Touch Keypad */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-orange-400" />
                      <span>Masukkan PIN Dapur</span>
                    </label>
                    <span className="text-[11px] text-slate-500">4–6 digit</span>
                  </div>

                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="••••"
                    className="w-full text-center tracking-[0.55em] text-2xl font-extrabold py-3.5 rounded-2xl bg-slate-950 border border-slate-700 text-white focus:outline-none focus:border-orange-500"
                    autoFocus
                  />

                  {/* Keypad sentuh untuk tablet dapur */}
                  <div className="grid grid-cols-3 gap-2">
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                      <button
                        key={digit}
                        type="button"
                        onClick={() =>
                          setPinInput((prev) => (prev.length < 6 ? prev + digit : prev))
                        }
                        className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-lg font-bold text-white border border-slate-700/80 transition-all"
                      >
                        {digit}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setPinInput('')}
                      className="py-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 active:scale-95 text-xs font-bold text-slate-400 border border-slate-800 transition-all"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPinInput((prev) => (prev.length < 6 ? prev + '0' : prev))
                      }
                      className="py-3 rounded-xl bg-slate-800 hover:bg-slate-700 active:scale-95 text-lg font-bold text-white border border-slate-700/80 transition-all"
                    >
                      0
                    </button>
                    <button
                      type="button"
                      onClick={() => setPinInput((prev) => prev.slice(0, -1))}
                      className="py-3 rounded-xl bg-slate-800/60 hover:bg-slate-800 active:scale-95 text-slate-300 border border-slate-800 flex items-center justify-center transition-all"
                      aria-label="Hapus digit"
                    >
                      <Delete className="w-5 h-5" />
                    </button>
                  </div>
                </div>

                {authError && (
                  <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                    <span>{authError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isAuthenticating || !pinInput}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-orange-500 to-amber-500 hover:from-orange-400 hover:to-amber-400 disabled:opacity-50 text-slate-950 font-extrabold text-sm shadow-lg shadow-orange-950/50 transition-all active:scale-98 flex items-center justify-center gap-2"
                >
                  {isAuthenticating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Memverifikasi PIN...</span>
                    </>
                  ) : (
                    <>
                      <UtensilsCrossed className="w-4 h-4" />
                      <span>Buka Layar Dapur (KDS)</span>
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // TAMPILAN 3: LAYAR UTAMA KITCHEN DISPLAY SYSTEM (DARK MODE KONTRAST TINGGI)
  // =========================================================================
  const liveClock = new Date(nowMs).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col select-none">
      {/* TOP BAR KDS */}
      <header className="sticky top-0 z-30 bg-slate-900/95 backdrop-blur-md border-b border-slate-800 px-3 sm:px-5 py-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Store Info */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-orange-500 to-rose-600 flex items-center justify-center shadow-lg shadow-orange-950/40 shrink-0">
              <ChefHat className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-white">
                  {session.storeName}
                </h1>
                {isKdsOffline ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/50 text-rose-300 text-[10px] font-extrabold animate-pulse">
                    <WifiOff className="w-3 h-3" />
                    OFFLINE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    LIVE
                  </span>
                )}
                {wakeLockActive && (
                  <span
                    title="Layar dijaga tetap menyala otomatis"
                    className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[10px] font-bold"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    Always On
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5 text-[11px] text-slate-400 font-mono">
                <span className="text-slate-200 font-bold">{liveClock}</span>
                {lastSyncedAt && <span>• Sync {lastSyncedAt}</span>}
              </div>
            </div>
          </div>

          {/* Status Counters + View Switch */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center bg-slate-950 border border-slate-800 rounded-xl p-1 gap-1">
              <button
                type="button"
                onClick={() => setActiveView('active')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeView === 'active'
                    ? 'bg-orange-500 text-slate-950 shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                <span>Antrean</span>
                <span
                  className={`px-1.5 py-0.2 rounded-md text-[10px] font-extrabold ${
                    activeView === 'active'
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-slate-800 text-slate-200'
                  }`}
                >
                  {stats.pending + stats.cooking + stats.ready}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveView('history')}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                  activeView === 'history'
                    ? 'bg-slate-700 text-white shadow'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                <span>Recall ({stats.served})</span>
              </button>
            </div>

            {/* Action Buttons */}
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                if (next) playKitchenChime();
              }}
              title={soundEnabled ? 'Matikan suara bel order baru' : 'Aktifkan suara bel order baru'}
              className={`p-2 rounded-xl border text-xs font-bold transition-colors flex items-center gap-1.5 ${
                soundEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                  : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
              {soundEnabled ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
              <span className="hidden md:inline">{soundEnabled ? 'Bel ON' : 'Mute'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowSummary((prev) => !prev)}
              title="Tampilkan / sembunyikan Rekap Masak (All-Day)"
              className={`p-2 rounded-xl border text-xs font-bold transition-colors flex items-center gap-1.5 ${
                showSummary
                  ? 'bg-indigo-500/20 border-indigo-500/40 text-indigo-200'
                  : 'bg-slate-800 border-slate-700 text-slate-400'
              }`}
            >
              <LayoutList className="w-4 h-4" />
              <span className="hidden md:inline">Rekap</span>
            </button>

            <button
              type="button"
              onClick={() => void fetchOrders(false)}
              title="Segarkan antrean sekarang"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
            >
              <RefreshCw className={`w-4 h-4 ${isLoadingOrders ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="Mode Layar Penuh"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 transition-colors"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={handleLogoutKds}
              title="Kunci / Keluar Sesi Dapur"
              className="p-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-rose-300 transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* STATION FILTER & STATUS STRIP */}
        <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mr-1 shrink-0">
              Stasiun:
            </span>
            {['Semua', ...categories].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => handleSelectStation(cat)}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all shrink-0 ${
                  selectedStation === cat
                    ? 'bg-white text-slate-950 shadow'
                    : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-sky-500/15 border border-sky-500/30 text-sky-300">
              Baru: {stats.pending}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300">
              Dimasak: {stats.cooking}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
              Siap Saji: {stats.ready}
            </span>
          </div>
        </div>
      </header>

      {/* OFFLINE CONNECTION BANNER */}
      {isKdsOffline && (
        <div className="mx-3 sm:mx-5 mt-3 p-3.5 rounded-2xl bg-rose-600/20 border border-rose-500/50 text-rose-100 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 shadow-lg">
          <div className="flex items-start gap-2.5">
            <WifiOff className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-extrabold text-rose-100">
                OFFLINE — Koneksi Internet Terputus
              </p>
              <p className="text-rose-200/90 mt-0.5 leading-snug">
                Pesanan baru dari kasir tidak dapat masuk dan tombol ubah status dinonaktifkan sementara hingga jaringan kembali normal. Harap koordinasi manual dengan kasir.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void fetchOrders(false)}
            className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-500 hover:bg-rose-400 text-slate-950 font-extrabold text-[11px] shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoadingOrders ? 'animate-spin' : ''}`} />
            <span>Coba Sambung Ulang</span>
          </button>
        </div>
      )}

      {/* PENDING MIGRATION WARNING */}
      {pendingMigration && (
        <div className="mx-4 mt-4 p-4 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold text-amber-100">Tabel `kitchen_orders` belum dijalankan di Supabase</p>
            <p className="mt-0.5 text-amber-200/80">
              Minta Owner menjalankan file migrasi SQL{' '}
              <code className="bg-black/30 px-1.5 py-0.5 rounded">
                20261201000000_add_kitchen_display_system.sql
              </code>{' '}
              di Supabase SQL Editor agar pesanan bisa masuk ke layar dapur ini.
            </p>
          </div>
        </div>
      )}

      {/* MAIN BODY: TICKET GRID + ALL-DAY SUMMARY SIDEBAR */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden">
        {/* Ticket Area */}
        <main className="flex-1 p-3 sm:p-5 overflow-y-auto">
          {filteredOrders.length === 0 ? (
            <div className="h-[60vh] flex flex-col items-center justify-center text-center space-y-3">
              <div className="w-20 h-20 rounded-3xl bg-slate-900 border border-slate-800 flex items-center justify-center text-slate-600">
                {activeView === 'active' ? (
                  <UtensilsCrossed className="w-10 h-10" />
                ) : (
                  <History className="w-10 h-10" />
                )}
              </div>
              <h2 className="text-lg font-extrabold text-slate-300">
                {activeView === 'active'
                  ? 'Semua Pesanan Selesai — Dapur Bersih!'
                  : 'Belum Ada Riwayat Pesanan Hari Ini'}
              </h2>
              <p className="text-xs text-slate-500 max-w-sm">
                {activeView === 'active'
                  ? `Menunggu pesanan baru dari Kasir atau QR Meja${
                      selectedStation !== 'Semua' ? ` (Filter stasiun: ${selectedStation})` : ''
                    }. Suara bel otomatis berbunyi saat order masuk.`
                  : 'Pesanan yang telah ditandai Sudah Diantar akan muncul di sini dan dapat di-Recall jika diperlukan.'}
              </p>
              {activeView === 'active' && (
                <button
                  type="button"
                  onClick={() => playKitchenChime()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-400 hover:text-slate-200 transition-colors"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Tes Suara Bel Dapur</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4 items-start">
              {filteredOrders.map((order) => {
                const elapsed = formatElapsed(order.createdAt, nowMs);
                const isDanger =
                  order.status !== 'READY' &&
                  order.status !== 'SERVED' &&
                  elapsed.minutes >= session.slaDangerMinutes;
                const isWarning =
                  order.status !== 'READY' &&
                  order.status !== 'SERVED' &&
                  !isDanger &&
                  elapsed.minutes >= session.slaWarningMinutes;

                const isDeliveryTicket = order.tableName.trim().toUpperCase() === 'DELIVERY';
                const headerColorClass =
                  order.status === 'SERVED'
                    ? 'bg-slate-800 border-slate-700 text-slate-200'
                    : order.status === 'READY'
                    ? 'bg-emerald-600 border-emerald-500 text-white'
                    : isDanger
                    ? 'bg-rose-600 border-rose-400 text-white animate-pulse'
                    : isWarning
                    ? 'bg-amber-500 border-amber-400 text-slate-950'
                    : order.status === 'COOKING'
                    ? 'bg-orange-600 border-orange-500 text-white'
                    : isDeliveryTicket
                    ? 'bg-purple-600 border-purple-500 text-white'
                    : 'bg-sky-600 border-sky-500 text-white';

                const cardBorderClass =
                  order.status === 'READY'
                    ? 'border-emerald-500/60 shadow-emerald-950/40'
                    : isDanger
                    ? 'border-rose-500 shadow-rose-950/60 ring-2 ring-rose-500/40'
                    : isWarning
                    ? 'border-amber-500/60'
                    : order.status === 'COOKING'
                    ? 'border-orange-500/50'
                    : 'border-slate-700';

                const isBusy = updatingOrderId === order.id;

                return (
                  <article
                    key={order.id}
                    className={`bg-slate-900 rounded-2xl border overflow-hidden shadow-xl flex flex-col transition-all ${cardBorderClass}`}
                  >
                    {/* Card Header */}
                    <div className={`px-4 py-3 border-b flex items-start justify-between gap-2 ${headerColorClass}`}>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-lg font-black tracking-tight leading-none">
                            {order.tableName}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-black/25 text-[10px] font-extrabold uppercase">
                            {order.source === 'QR_ORDER' ? 'QR MEJA' : 'KASIR'}
                          </span>
                        </div>
                        <div className="text-[11px] opacity-90 font-mono mt-1 truncate">
                          #{order.orderNumber}
                          {order.customerName && order.customerName !== order.tableName
                            ? ` • ${order.customerName}`
                            : ''}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-black/25 font-mono text-sm font-extrabold">
                          <Clock className="w-3.5 h-3.5" />
                          <span>{elapsed.text}</span>
                        </div>
                        <div className="text-[10px] font-extrabold uppercase tracking-wider mt-1 opacity-90">
                          {order.status === 'PENDING'
                            ? 'BARU'
                            : order.status === 'COOKING'
                            ? 'DIMASAK'
                            : order.status === 'READY'
                            ? 'SIAP SAJI'
                            : 'SELESAI'}
                        </div>
                      </div>
                    </div>

                    {/* Order Note */}
                    {order.note && (
                      <div className="px-4 py-2 bg-amber-500/15 border-b border-amber-500/25 text-amber-200 text-xs font-semibold">
                        Catatan: {order.note}
                      </div>
                    )}

                    {/* Items Checklist */}
                    <div className="p-3.5 space-y-2 flex-1">
                      {order.items.map((item) => {
                        const matchStation =
                          selectedStation === 'Semua' ||
                          (item.category || 'Umum').toLowerCase() === selectedStation.toLowerCase();

                        return (
                          <button
                            key={item.id}
                            type="button"
                            disabled={order.status === 'SERVED' || isKdsOffline}
                            title={isKdsOffline ? 'Koneksi offline — tidak dapat mengubah status' : undefined}
                            onClick={() => void handleToggleItemDone(order.id, item.id)}
                            className={`w-full text-left p-2.5 rounded-xl border transition-all flex items-start gap-3 disabled:cursor-not-allowed ${
                              item.done
                                ? 'bg-emerald-950/40 border-emerald-800/50 opacity-65'
                                : matchStation
                                ? 'bg-slate-950/70 border-slate-800 hover:border-slate-600'
                                : 'bg-slate-950/30 border-slate-800/40 opacity-45'
                            }`}
                          >
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-black shrink-0 ${
                                item.done
                                  ? 'bg-emerald-500 text-slate-950'
                                  : 'bg-orange-500/20 text-orange-300 border border-orange-500/40'
                              }`}
                            >
                              {item.done ? <Check className="w-5 h-5 stroke-[3]" /> : `${item.quantity}×`}
                            </span>
                            <div className="flex-1 min-w-0">
                              <div
                                className={`text-sm sm:text-base font-bold leading-snug ${
                                  item.done ? 'line-through text-slate-400' : 'text-white'
                                }`}
                              >
                                {item.done ? `${item.quantity}× ` : ''}
                                {item.productName}
                              </div>
                              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                {item.category && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-slate-800 text-slate-400">
                                    {item.category}
                                  </span>
                                )}
                                {item.note && (
                                  <span className="text-xs text-amber-300 font-semibold">
                                    • {item.note}
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Action Footer */}
                    <div className="p-3 bg-slate-950/60 border-t border-slate-800 flex items-center gap-2">
                      {order.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            disabled={isBusy || isKdsOffline}
                            title={isKdsOffline ? 'Offline — tunggu koneksi kembali untuk ubah status' : undefined}
                            onClick={() => void handleUpdateOrderStatus(order.id, 'COOKING')}
                            className="flex-1 py-3 px-3 rounded-xl bg-orange-500 hover:bg-orange-400 active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm transition-all flex items-center justify-center gap-1.5"
                          >
                            <Flame className="w-4 h-4" />
                            <span>Mulai Masak</span>
                          </button>
                          <button
                            type="button"
                            disabled={isBusy || isKdsOffline}
                            title={isKdsOffline ? 'Offline — tunggu koneksi kembali' : 'Langsung tandai Siap Saji'}
                            onClick={() => void handleUpdateOrderStatus(order.id, 'READY')}
                            className="py-3 px-3 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/35 disabled:opacity-40 disabled:cursor-not-allowed border border-emerald-500/40 text-emerald-300 font-bold text-xs transition-all"
                          >
                            Siap
                          </button>
                        </>
                      )}

                      {order.status === 'COOKING' && (
                        <button
                          type="button"
                          disabled={isBusy || isKdsOffline}
                          title={isKdsOffline ? 'Offline — tunggu koneksi kembali untuk ubah status' : undefined}
                          onClick={() => void handleUpdateOrderStatus(order.id, 'READY')}
                          className="w-full py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm transition-all flex items-center justify-center gap-2"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Siap Saji (Panggil Pelayan)</span>
                        </button>
                      )}

                      {order.status === 'READY' && (
                        <button
                          type="button"
                          disabled={isBusy || isKdsOffline}
                          title={isKdsOffline ? 'Offline — tunggu koneksi kembali untuk ubah status' : undefined}
                          onClick={() => void handleUpdateOrderStatus(order.id, 'SERVED')}
                          className="w-full py-3 px-4 rounded-xl bg-slate-200 hover:bg-white active:scale-98 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm transition-all flex items-center justify-center gap-2"
                        >
                          <Check className="w-4 h-4 stroke-[3]" />
                          <span>Sudah Diantar (Selesai)</span>
                        </button>
                      )}

                      {order.status === 'SERVED' && (
                        <button
                          type="button"
                          disabled={isBusy || isKdsOffline}
                          title={isKdsOffline ? 'Offline — tunggu koneksi kembali untuk recall' : undefined}
                          onClick={() => void handleUpdateOrderStatus(order.id, 'COOKING')}
                          className="w-full py-2.5 px-4 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed border border-amber-500/40 text-amber-200 font-bold text-xs transition-all flex items-center justify-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>Recall ke Layar Masak</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>

        {/* ALL-DAY SUMMARY PANEL (REKAP MASAK) */}
        {showSummary && activeView === 'active' && (
          <aside className="w-full lg:w-72 xl:w-80 bg-slate-900 border-t lg:border-t-0 lg:border-l border-slate-800 p-4 shrink-0 overflow-y-auto">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <LayoutList className="w-4 h-4 text-indigo-400" />
                <h2 className="text-sm font-extrabold text-white">Rekap Masak (All-Day)</h2>
              </div>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300">
                {allDaySummary.reduce((sum, i) => sum + i.qty, 0)} porsi
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mb-3">
              Total menu yang masih harus dimasak dari seluruh tiket aktif
              {selectedStation !== 'Semua' ? ` (${selectedStation})` : ''}:
            </p>

            {allDaySummary.length === 0 ? (
              <div className="p-5 rounded-2xl bg-slate-950/60 border border-slate-800 text-center text-xs text-slate-500">
                Tidak ada menu antre saat ini.
              </div>
            ) : (
              <div className="space-y-2">
                {allDaySummary.map((item) => (
                  <div
                    key={`${item.name}-${item.category}`}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-950/80 border border-slate-800"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-100 truncate">{item.name}</div>
                      <div className="text-[10px] text-slate-500">{item.category}</div>
                    </div>
                    <span className="px-2.5 py-1 rounded-lg bg-orange-500/20 border border-orange-500/40 text-orange-300 font-black text-sm shrink-0">
                      {item.qty}×
                    </span>
                  </div>
                ))}
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}

export default function KitchenDisplayPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-orange-400" />
        </div>
      }
    >
      <KitchenDisplayInner />
    </Suspense>
  );
}
