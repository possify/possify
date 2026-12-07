'use client';

import React, { useState, useEffect } from 'react';
import { 
  Lock, 
  Mail,
  KeyRound, 
  ShieldCheck, 
  Delete, 
  ArrowRight, 
  ArrowLeft,
  AlertCircle,
  Store,
  UserPlus,
  CheckCircle2,
  User,
  Eye,
  EyeOff,
  Check,
  Send,
  Sparkles,
  Phone,
  MapPin,
  WifiOff
} from 'lucide-react';
import { AuthUser, StoreSettings } from '../types/pos';
import { initialStoreSettings } from '../data/initialData';

interface LoginViewProps {
  settings: StoreSettings;
  onLogin: (user: AuthUser) => void;
}

// Akun demo bawaan untuk pengujian 1-klik (terpisah di store_id: 'default-store')
export const DEFAULT_USERS: (AuthUser & { password?: string })[] = [];

const DEMO_QUICK_USERS: (AuthUser & { password?: string })[] = [
  {
    id: 'demo-owner',
    store_id: 'default-store',
    display_name: 'Owner Possify (Demo)',
    name: 'Owner Possify (Demo)',
    email: 'owner@centpos.id',
    role: 'owner',
    pin: '1234',
  },
  {
    id: 'demo-kasir',
    store_id: 'default-store',
    display_name: 'Kasir 1 (Demo)',
    name: 'Kasir 1 (Demo)',
    email: 'kasir@centpos.id',
    role: 'cashier',
    pin: '1111',
  },
];

export const LoginView: React.FC<LoginViewProps> = ({ settings, onLogin }) => {
  // Network / Offline State
  const [isOnline, setIsOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Mode Sign In vs Sign Up
  const [isSignUp, setIsSignUp] = useState(false);
  
  // Fitur login PIN disembunyikan sementara hingga binding toko/perangkat diterapkan
  const SHOW_PIN_LOGIN = false;

  // Tab Sign In: 'pin' | 'password'
  const [tab, setTab] = useState<'pin' | 'password'>('password');
  
  // State Sign In PIN
  const [pin, setPin] = useState('');
  
  // State Sign In Email/Password
  const [emailOrUser, setEmailOrUser] = useState('');
  const [password, setPassword] = useState('');
  const [showSignInPassword, setShowSignInPassword] = useState(false);
  
  // ==========================================
  // State Sign Up Form
  // ==========================================
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regStoreName, setRegStoreName] = useState('');
  const [regBusinessType, setRegBusinessType] = useState<'general' | 'retail' | 'fnb' | 'wholesale'>('general');
  const [regPhone, setRegPhone] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regRole, setRegRole] = useState<'owner' | 'cashier'>('owner');

  // ==========================================
  // State Email Verification (OTP)
  // ==========================================
  // 'idle' = Belum kirim kode
  // 'sent' = Kode dikirim, tombol berubah jadi "Verify OTP" & muncul input OTP
  // 'verified' = Email sukses diverifikasi
  const [otpState, setOtpState] = useState<'idle' | 'sent' | 'verified'>('idle');
  const [otpCode, setOtpCode] = useState('');
  const [otpCountdown, setOtpCountdown] = useState(0);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpDebugHint, setOtpDebugHint] = useState<string | null>(null);
  const [isSendingOtp, setIsSendingOtp] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);

  // Toggle Pilihan Keamanan (Use Password & Use PIN)
  const [usePassword, setUsePassword] = useState(true);
  const [usePin, setUsePin] = useState(true);

  // Input Password & Confirm Password
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);

  // Input PIN & Confirm PIN
  const [regPin, setRegPin] = useState('');
  const [regConfirmPin, setRegConfirmPin] = useState('');
  const [showRegPin, setShowRegPin] = useState(false);
  const [showRegConfirmPin, setShowRegConfirmPin] = useState(false);
  
  // List user terdaftar (Supabase Cloud + LocalStorage + Default)
  const [allUsers, setAllUsers] = useState<(AuthUser & { password?: string })[]>(DEFAULT_USERS);

  // Status pesan
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // ==========================================
  // State Forgot Password / PIN
  // ==========================================
  const [isForgotMode, setIsForgotMode] = useState(false);
  const [forgotStep, setForgotStep] = useState<'email' | 'otp' | 'reset'>('email');
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotOtpCode, setForgotOtpCode] = useState('');
  const [forgotCountdown, setForgotCountdown] = useState(0);
  const [forgotDebugHint, setForgotDebugHint] = useState<string | null>(null);
  const [forgotResetPassword, setForgotResetPassword] = useState(true);
  const [forgotResetPin, setForgotResetPin] = useState(true);
  const [forgotNewPassword, setForgotNewPassword] = useState('');
  const [forgotConfirmPassword, setForgotConfirmPassword] = useState('');
  const [forgotNewPin, setForgotNewPin] = useState('');
  const [forgotConfirmPin, setForgotConfirmPin] = useState('');
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [showForgotConfirmPassword, setShowForgotConfirmPassword] = useState(false);
  const [showForgotPin, setShowForgotPin] = useState(false);
  const [showForgotConfirmPin, setShowForgotConfirmPin] = useState(false);
  const [isForgotSubmitting, setIsForgotSubmitting] = useState(false);

  // Countdown timer untuk kirim ulang kode OTP
  useEffect(() => {
    if (otpCountdown > 0) {
      const timer = setTimeout(() => setOtpCountdown(otpCountdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [otpCountdown]);

  useEffect(() => {
    if (forgotCountdown > 0) {
      const timer = setTimeout(() => setForgotCountdown(forgotCountdown - 1), 1000);
      return () => clearTimeout(timer);
    }
  }, [forgotCountdown]);

  // 1. Load local fallback users (untuk mode offline; saat online login diverifikasi langsung ke server /api/auth/session)
  useEffect(() => {
    try {
      const saved = localStorage.getItem('centpos_registered_users');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setAllUsers([...DEFAULT_USERS, ...parsed]);
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  // Handle Numpad input (PIN Sign In)
  const handleNumClick = (num: string) => {
    if (pin.length < 4) {
      const newPin = pin + num;
      setPin(newPin);
      setError(null);
      if (newPin.length === 4) {
        verifyPin(newPin);
      }
    }
  };

  const handleDelete = () => {
    setPin((prev) => prev.slice(0, -1));
    setError(null);
  };

  const handleClear = () => {
    setPin('');
    setError(null);
  };

  // Verifikasi PIN Sign In (Server Session + Offline Fallback)
  const verifyPin = async (pinToTest: string) => {
    if (isOnline) {
      try {
        const res = await fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'pin', pin: pinToTest }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.user) {
            onLogin(data.user);
            return;
          }
        } else if (res.status === 401) {
          setError('PIN tidak valid atau belum terdaftar.');
          setTimeout(() => setPin(''), 600);
          return;
        } else {
          const errData = await res.json().catch(() => null);
          setError(errData?.error || 'Gagal memverifikasi PIN ke server.');
          setTimeout(() => setPin(''), 600);
          return;
        }
      } catch {
        // fallback ke lokal jika jaringan gagal
      }
    }

    const matched = allUsers.find((u) => u.pin === pinToTest);
    if (matched) {
      onLogin({
        ...matched,
        name: matched.display_name || matched.name || 'Kasir',
      });
    } else {
      setError('PIN tidak valid atau belum terdaftar.');
      setTimeout(() => setPin(''), 600);
    }
  };

  // Verifikasi Email & Password Sign In (Server Session + Offline Fallback)
  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isOnline) {
      try {
        const res = await fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'password', emailOrUser, password }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.user) {
            onLogin(data.user);
            return;
          }
        } else if (res.status === 401) {
          setError('Email atau Kata Sandi salah.');
          return;
        } else {
          const errData = await res.json().catch(() => null);
          setError(errData?.error || 'Gagal memverifikasi login ke server.');
          return;
        }
      } catch {
        // fallback ke lokal jika jaringan gagal
      }
    }

    const query = emailOrUser.trim().toLowerCase();
    const matched = allUsers.find(
      (u) =>
        u.email?.trim().toLowerCase() === query &&
        (u.password === password || u.pin === password)
    );

    if (matched) {
      onLogin({
        ...matched,
        name: matched.display_name || matched.name || 'Kasir',
      });
    } else {
      setError('Email atau Kata Sandi salah.');
    }
  };

  // ============================================================
  // FUNGSI 1: SEND VERIFICATION CODE
  // ============================================================
  const handleSendVerificationCode = async () => {
    setError(null);
    setOtpError(null);

    if (!isOnline) {
      setError('Perangkat sedang offline. Pendaftaran akun baru memerlukan koneksi internet aktif.');
      return;
    }

    const displayName = regDisplayName.trim();
    const storeName = regStoreName.trim();
    const email = regEmail.trim().toLowerCase();

    if (!storeName) {
      setError('Nama Usaha wajib diisi terlebih dahulu.');
      return;
    }

    if (!displayName) {
      setError('Nama Pengguna wajib diisi terlebih dahulu.');
      return;
    }

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Masukkan alamat email yang valid terlebih dahulu.');
      return;
    }

    // Validasi: Minimal salah satu (Password atau PIN) harus dipilih
    if (!usePassword && !usePin) {
      setError('Pilih minimal salah satu metode keamanan: Gunakan Password atau Gunakan PIN.');
      return;
    }

    // Validasi Password jika dipilih
    if (usePassword) {
      if (!regPassword.trim()) {
        setError('Kata Sandi wajib diisi karena opsi "Gunakan Kata Sandi" diaktifkan.');
        return;
      }
      if (regPassword !== regConfirmPassword) {
        setError('Konfirmasi Kata Sandi tidak cocok. Harap periksa kembali.');
        return;
      }
    }

    // Validasi PIN jika dipilih
    if (usePin) {
      if (!regPin.trim() || regPin.trim().length < 4) {
        setError('PIN wajib diisi minimal 4 digit angka.');
        return;
      }
      if (regPin !== regConfirmPin) {
        setError('Konfirmasi PIN tidak cocok. Harap periksa kembali.');
        return;
      }
    }

    // Cek duplikasi email lokal & server (Supabase)
    if (allUsers.some((u) => u.email?.toLowerCase() === email)) {
      setError(`Email "${email}" sudah terdaftar. Silakan gunakan email lain.`);
      return;
    }

    setIsSendingOtp(true);
    try {
      const checkRes = await fetch('/api/auth/check-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      const checkData = await checkRes.json().catch(() => ({ available: true }));
      if (checkData.available === false) {
        setError(
          checkData.error || `Alamat email "${email}" sudah terdaftar. Silakan gunakan email lain.`
        );
        setIsSendingOtp(false);
        return;
      }

      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', email }),
      });

      const data = await res.json();
      if (res.ok) {
        setOtpState('sent');
        setOtpCountdown(30);
        if (data.debugCode) {
          setOtpDebugHint(data.debugCode);
        } else {
          setOtpDebugHint(null);
        }
        if (data.message) {
          setSuccess(data.message);
        }
      } else {
        setError(data.error || 'Gagal mengirim kode verifikasi.');
      }
    } catch (err) {
      console.error(err);
      setError('Terjadi kendala saat mengirim kode ke email.');
    } finally {
      setIsSendingOtp(false);
    }
  };

  // ============================================================
  // FUNGSI 2: EKSEKUSI PENDAFTARAN KE DATABASE SUPABASE
  // ============================================================
  const executeRegister = async () => {
    setError(null);

    if (!isOnline) {
      setError('Perangkat sedang offline. Pendaftaran akun baru memerlukan koneksi internet aktif.');
      return;
    }

    setIsLoading(true);

    const displayName = regDisplayName.trim();
    const storeName = regStoreName.trim();
    const phone = regPhone.trim();
    const address = regAddress.trim();
    const email = regEmail.trim().toLowerCase();
    const finalPass = usePassword ? regPassword.trim() : '';
    const finalPin = usePin ? regPin.trim() : '';

    const payload = {
      display_name: displayName,
      store_name: storeName,
      email: email,
      password: finalPass,
      pin: finalPin,
      role: regRole,
    };

    let createdUser: AuthUser = {
      id: `user-${Date.now()}`,
      store_id: `store-${Date.now().toString(36)}`,
      display_name: displayName,
      name: displayName,
      email: email,
      role: regRole,
      pin: finalPin,
      password: finalPass,
    };

    // 1. Simpan ke Supabase cloud (tabel users)
    try {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          store_id: createdUser.store_id,
          business_type: regBusinessType,
        }),
      });

      if (res.ok) {
        const cloudData = await res.json();
        if (cloudData?.id) {
          createdUser = {
            id: cloudData.id,
            store_id: cloudData.store_id || createdUser.store_id,
            display_name: cloudData.display_name,
            name: cloudData.display_name,
            email: cloudData.email,
            role: cloudData.role,
            pin: cloudData.pin,
            password: finalPass,
          };
        }
      } else {
        const errJson = await res.json().catch(() => ({}));
        if (res.status === 409) {
          setIsLoading(false);
          setError(errJson?.error || `Email "${email}" sudah terdaftar.`);
          return;
        }
        console.warn('Supabase users table insert response:', errJson);
      }
    } catch (cloudErr) {
      console.warn('Cloud sync error, saving locally:', cloudErr);
    }

    // 1b. Simpan profil usaha (Nama Usaha, No. HP, Alamat) ke store_settings
    const newStoreSettings: StoreSettings = {
      ...initialStoreSettings,
      storeName: storeName || initialStoreSettings.storeName,
      phone: phone || initialStoreSettings.phone,
      address: address || initialStoreSettings.address,
      cashierName: displayName,
    };
    try {
      const targetStoreId = createdUser.store_id || `store-${createdUser.id}`;
      localStorage.setItem(
        `centpos_settings_${targetStoreId}`,
        JSON.stringify(newStoreSettings)
      );
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...newStoreSettings, storeId: targetStoreId }),
      }).catch(() => {});
    } catch (setErr) {
      console.warn('Initial store settings save error:', setErr);
    }

    // 2. Simpan juga ke LocalStorage untuk offline tolerance
    try {
      const saved = localStorage.getItem('centpos_registered_users');
      const existing = saved ? JSON.parse(saved) : [];
      const updated = [...existing, createdUser];
      localStorage.setItem('centpos_registered_users', JSON.stringify(updated));
      setAllUsers((prev) => [...prev, createdUser]);
    } catch (localErr) {
      console.error(localErr);
    }

    setIsLoading(false);
    setSuccess(`Akun "${displayName}" berhasil diverifikasi dan terdaftar! Mengalihkan ke sistem kasir...`);
    setTimeout(() => {
      onLogin(createdUser);
    }, 700);
  };

  // ============================================================
  // FUNGSI 3: VERIFY OTP & LANGSUNG DAFTAR / MASUK
  // ============================================================
  const handleVerifyAndRegister = async () => {
    setError(null);
    setOtpError(null);

    if (!isOnline) {
      setOtpError('Perangkat sedang offline. Verifikasi kode OTP memerlukan koneksi internet aktif.');
      return;
    }

    const code = otpCode.trim();
    const email = regEmail.trim().toLowerCase();

    if (!code || code.length !== 6) {
      setOtpError('Masukkan 6 digit kode OTP verifikasi.');
      return;
    }

    setIsVerifyingOtp(true);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', email, code }),
      });

      const data = await res.json();
      if (res.ok && data.verified) {
        setOtpState('verified');
        setOtpError(null);
        setOtpDebugHint(null);
        // Langsung selesaikan pendaftaran akun & login
        await executeRegister();
      } else {
        setOtpError(data.error || 'Kode OTP salah atau telah kadaluarsa.');
      }
    } catch (err) {
      console.error(err);
      setOtpError('Gagal memverifikasi kode OTP.');
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  // ==========================================
  // Handlers Forgot Password / PIN
  // ==========================================
  const openForgotMode = (focusMode: 'pin' | 'password') => {
    setIsForgotMode(true);
    setIsSignUp(false);
    setForgotStep('email');
    setForgotEmail(emailOrUser.includes('@') ? emailOrUser.trim() : '');
    setForgotOtpCode('');
    setForgotDebugHint(null);
    setForgotNewPassword('');
    setForgotConfirmPassword('');
    setForgotNewPin('');
    setForgotConfirmPin('');
    setForgotResetPassword(focusMode === 'password');
    setForgotResetPin(true);
    setError(null);
    setSuccess(null);
  };

  const handleForgotSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!isOnline) {
      setError('Perangkat sedang offline. Reset kata sandi / PIN memerlukan koneksi internet aktif.');
      return;
    }

    const email = forgotEmail.trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError('Masukkan alamat email terdaftar yang valid.');
      return;
    }

    setIsForgotSubmitting(true);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'send', email, purpose: 'reset' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal mengirim kode OTP reset.');
        return;
      }

      setForgotStep('otp');
      setForgotCountdown(60);
      setForgotDebugHint(data.debugCode || null);
      setSuccess(
        data.sentRealEmail
          ? `Kode OTP 6-digit telah dikirim ke ${email}. Cek Inbox atau folder Spam.`
          : data.message || 'Kode verifikasi siap digunakan.'
      );
    } catch {
      setError('Terjadi kesalahan jaringan saat mengirim OTP.');
    } finally {
      setIsForgotSubmitting(false);
    }
  };

  const handleForgotVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!isOnline) {
      setError('Perangkat sedang offline. Verifikasi OTP memerlukan koneksi internet aktif.');
      return;
    }

    const email = forgotEmail.trim().toLowerCase();
    const code = forgotOtpCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setError('Masukkan 6 digit kode OTP verifikasi.');
      return;
    }

    setIsForgotSubmitting(true);
    try {
      const res = await fetch('/api/auth/otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'verify', email, code, purpose: 'reset' }),
      });
      const data = await res.json();
      if (!res.ok || !data.verified) {
        setError(data.error || 'Kode OTP salah atau telah kadaluarsa.');
        return;
      }

      setForgotStep('reset');
      setForgotDebugHint(null);
      setSuccess('Email terverifikasi! Silakan buat Kata Sandi dan/atau PIN baru.');
    } catch {
      setError('Gagal memverifikasi kode OTP.');
    } finally {
      setIsForgotSubmitting(false);
    }
  };

  const handleForgotResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!isOnline) {
      setError('Perangkat sedang offline. Penyimpanan kredensial baru memerlukan koneksi internet aktif.');
      return;
    }

    if (!forgotResetPassword && !forgotResetPin) {
      setError('Pilih minimal satu kredensial yang ingin direset (Kata Sandi atau PIN).');
      return;
    }

    const trimmedPass = forgotNewPassword.trim();
    const trimmedPin = forgotNewPin.trim();

    if (forgotResetPassword) {
      if (!trimmedPass || trimmedPass.length < 4) {
        setError('Kata sandi baru minimal 4 karakter.');
        return;
      }
      if (trimmedPass !== forgotConfirmPassword.trim()) {
        setError('Konfirmasi kata sandi baru tidak cocok.');
        return;
      }
    }

    if (forgotResetPin) {
      if (!/^\d{4,6}$/.test(trimmedPin)) {
        setError('PIN baru harus berupa 4 hingga 6 digit angka.');
        return;
      }
      if (trimmedPin !== forgotConfirmPin.trim()) {
        setError('Konfirmasi PIN baru tidak cocok.');
        return;
      }
    }

    const email = forgotEmail.trim().toLowerCase();
    setIsForgotSubmitting(true);
    try {
      const res = await fetch('/api/auth/reset-credentials', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          newPassword: forgotResetPassword ? trimmedPass : '',
          newPin: forgotResetPin ? trimmedPin : '',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Gagal memperbarui kata sandi / PIN.');
        return;
      }

      // Sinkronkan juga ke localStorage fallback agar login offline tetap sesuai
      try {
        const saved = localStorage.getItem('centpos_registered_users');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            const updatedLocal = parsed.map((u: AuthUser & { password?: string }) => {
              if (u.email?.trim().toLowerCase() !== email) return u;
              return {
                ...u,
                ...(forgotResetPassword ? { password: trimmedPass } : {}),
                ...(forgotResetPin ? { pin: trimmedPin } : {}),
              };
            });
            localStorage.setItem('centpos_registered_users', JSON.stringify(updatedLocal));
            setAllUsers([...DEFAULT_USERS, ...updatedLocal]);
          }
        }
      } catch {
        // abaikan error localStorage
      }

      setIsForgotMode(false);
      setError(null);
      setSuccess(data.message || 'Kata sandi / PIN berhasil diperbarui. Silakan masuk.');
      if (forgotResetPassword || !SHOW_PIN_LOGIN) {
        setTab('password');
        setEmailOrUser(email);
        setPassword('');
      } else {
        setTab('pin');
        setPin('');
      }
    } catch {
      setError('Terjadi kesalahan jaringan saat menyimpan kredensial baru.');
    } finally {
      setIsForgotSubmitting(false);
    }
  };

  const [demoLoadingId, setDemoLoadingId] = useState<string | null>(null);

  // Quick Login Preset
  const handleQuickLogin = async (user: typeof DEFAULT_USERS[0]) => {
    setDemoLoadingId(user.id);
    try {
      if (isOnline) {
        try {
          const res = await fetch('/api/auth/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ mode: 'demo', userId: user.id }),
          });
          if (res.ok) {
            const data = await res.json();
            if (data?.user) {
              onLogin(data.user);
              return;
            }
          }
        } catch {
          // fallback ke lokal
        }
      }
      onLogin({
        ...user,
        name: user.display_name,
      });
    } finally {
      setDemoLoadingId(null);
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center items-center p-4 sm:p-6 select-none">
      {/* Background decoration */}
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-950 -z-10 pointer-events-none" />

      <div className="w-full max-w-sm sm:max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100 flex flex-col my-4">
        {/* Header Toko */}
        <div className="bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-700 p-6 text-white text-center relative overflow-hidden">
          <div className="absolute -right-6 -bottom-6 w-28 h-28 bg-white/10 rounded-full blur-xl pointer-events-none" />
          
          <div className="w-14 h-14 bg-white/20 backdrop-blur-md rounded-2xl mx-auto flex items-center justify-center text-white font-bold text-2xl mb-3 shadow-inner border border-white/20">
            CP
          </div>

          <h1 className="text-xl font-bold tracking-tight">Possify</h1>
          <p className="text-emerald-100 text-xs mt-1 flex items-center justify-center gap-1.5">
            <Store className="w-3.5 h-3.5" />
            <span>Sistem Kasir Point of Sale (POS)</span>
          </p>
        </div>

        {/* ============================================================ */}
        {/* KONDISI 0: FORM LUPA KATA SANDI / PIN (FORGOT CREDENTIALS)   */}
        {/* ============================================================ */}
        {isForgotMode ? (
          <div className="p-6 space-y-4">
            <div className="text-center pb-1">
              <h2 className="text-base font-bold text-slate-900 flex items-center justify-center gap-1.5">
                <KeyRound className="w-4 h-4 text-emerald-600" />
                <span>Reset Kata Sandi / PIN</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {forgotStep === 'email'
                  ? 'Masukkan email akun Possify Anda untuk menerima kode OTP'
                  : forgotStep === 'otp'
                  ? 'Masukkan 6 digit kode OTP yang dikirim ke email Anda'
                  : 'Buat Kata Sandi dan/atau PIN baru untuk akun Anda'}
              </p>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{success}</span>
              </div>
            )}
            {!isOnline && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2 animate-in fade-in">
                <WifiOff className="w-4 h-4 shrink-0 text-amber-600" />
                <span>Perangkat sedang offline. Reset kata sandi / PIN memerlukan koneksi internet aktif.</span>
              </div>
            )}

            {forgotStep === 'email' && (
              <form onSubmit={handleForgotSendOtp} className="space-y-4 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Alamat Email Terdaftar *
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      autoFocus
                      placeholder="contoh: nama@email.com"
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isForgotSubmitting || !isOnline}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{isForgotSubmitting ? 'Mengirim Kode OTP...' : 'Kirim Kode Verifikasi'}</span>
                </button>
              </form>
            )}

            {forgotStep === 'otp' && (
              <form onSubmit={handleForgotVerifyOtp} className="space-y-3 text-xs">
                <div className="p-3.5 bg-emerald-50/80 border border-emerald-300 rounded-2xl space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Masukkan Kode OTP Email</span>
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono">6 Digit</span>
                  </div>

                  <input
                    type="text"
                    maxLength={6}
                    autoFocus
                    placeholder="Contoh: 849201"
                    value={forgotOtpCode}
                    onChange={(e) => {
                      setForgotOtpCode(e.target.value.replace(/[^0-9]/g, ''));
                      setError(null);
                    }}
                    className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-mono tracking-widest text-center font-bold focus:outline-hidden focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                  />

                  {forgotDebugHint && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 font-semibold text-[11px] text-amber-800">
                          <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Kode OTP (Email Belum Aktif):</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setForgotOtpCode(forgotDebugHint)}
                          className="text-[10px] bg-amber-200/80 hover:bg-amber-300 font-bold px-2 py-0.5 rounded text-amber-950"
                        >
                          Isi Otomatis
                        </button>
                      </div>
                      <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-amber-200">
                        <span className="text-[11px] text-slate-500">Kode OTP Anda:</span>
                        <span className="font-mono font-bold text-base tracking-widest text-slate-900">
                          {forgotDebugHint}
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[11px] pt-0.5">
                    <span className="text-emerald-800 truncate mr-2">
                      Email: <span className="font-semibold">{forgotEmail}</span>
                    </span>
                    <button
                      type="button"
                      disabled={forgotCountdown > 0 || isForgotSubmitting || !isOnline}
                      onClick={() => handleForgotSendOtp()}
                      className="text-emerald-700 hover:underline font-bold disabled:text-slate-400 disabled:no-underline shrink-0"
                    >
                      {forgotCountdown > 0 ? `Kirim Ulang (${forgotCountdown}s)` : 'Kirim Ulang'}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isForgotSubmitting || !isOnline}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isForgotSubmitting ? 'Memverifikasi OTP...' : 'Verifikasi OTP'}</span>
                </button>
              </form>
            )}

            {forgotStep === 'reset' && (
              <form onSubmit={handleForgotResetSubmit} className="space-y-3 text-xs">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    Pilih yang ingin direset:
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setForgotResetPassword(!forgotResetPassword)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-bold transition-all ${
                        forgotResetPassword
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <Lock className={`w-3.5 h-3.5 ${forgotResetPassword ? 'text-emerald-600' : 'text-slate-400'}`} />
                        <span>Kata Sandi</span>
                      </div>
                      <div className={`w-4 h-4 rounded-md border flex items-center justify-center ${
                        forgotResetPassword ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                      }`}>
                        {forgotResetPassword && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setForgotResetPin(!forgotResetPin)}
                      className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-bold transition-all ${
                        forgotResetPin
                          ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs'
                          : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <KeyRound className={`w-3.5 h-3.5 ${forgotResetPin ? 'text-emerald-600' : 'text-slate-400'}`} />
                        <span>PIN Login</span>
                      </div>
                      <div className={`w-4 h-4 rounded-md border flex items-center justify-center ${
                        forgotResetPin ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                      }`}>
                        {forgotResetPin && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </button>
                  </div>
                </div>

                {forgotResetPassword && (
                  <div className="space-y-2.5 p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Kata Sandi Baru *
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showForgotPassword ? 'text' : 'password'}
                          placeholder="Minimal 4 karakter..."
                          value={forgotNewPassword}
                          onChange={(e) => setForgotNewPassword(e.target.value)}
                          className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowForgotPassword(!showForgotPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        >
                          {showForgotPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Konfirmasi Kata Sandi Baru *
                      </label>
                      <div className="relative">
                        <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showForgotConfirmPassword ? 'text' : 'password'}
                          placeholder="Ketik ulang kata sandi baru..."
                          value={forgotConfirmPassword}
                          onChange={(e) => setForgotConfirmPassword(e.target.value)}
                          className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                        />
                        <button
                          type="button"
                          onClick={() => setShowForgotConfirmPassword(!showForgotConfirmPassword)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        >
                          {showForgotConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {forgotResetPin && (
                  <div className="space-y-2.5 p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        PIN Baru (4–6 Digit) *
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showForgotPin ? 'text' : 'password'}
                          maxLength={6}
                          placeholder="Contoh: 5678"
                          value={forgotNewPin}
                          onChange={(e) => setForgotNewPin(e.target.value.replace(/[^0-9]/g, ''))}
                          className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowForgotPin(!showForgotPin)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        >
                          {showForgotPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Konfirmasi PIN Baru *
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type={showForgotConfirmPin ? 'text' : 'password'}
                          maxLength={6}
                          placeholder="Ketik ulang PIN baru..."
                          value={forgotConfirmPin}
                          onChange={(e) => setForgotConfirmPin(e.target.value.replace(/[^0-9]/g, ''))}
                          className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => setShowForgotConfirmPin(!showForgotConfirmPin)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        >
                          {showForgotConfirmPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isForgotSubmitting || !isOnline}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{isForgotSubmitting ? 'Menyimpan...' : 'Simpan Kata Sandi / PIN Baru'}</span>
                </button>
              </form>
            )}

            <div className="text-center pt-2 text-xs text-slate-500 border-t border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setIsForgotMode(false);
                  setError(null);
                  setSuccess(null);
                }}
                className="inline-flex items-center gap-1 font-bold text-emerald-600 hover:text-emerald-700 hover:underline transition-all"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Kembali ke Halaman Masuk</span>
              </button>
            </div>
          </div>
        ) : isSignUp ? (
          <div className="p-6 space-y-4">
            <div className="text-center pb-1">
              <h2 className="text-base font-bold text-slate-900 flex items-center justify-center gap-1.5">
                <UserPlus className="w-4 h-4 text-emerald-600" />
                <span>Pendaftaran Akun Baru</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Lengkapi data akun pemilik toko Anda
              </p>
            </div>

            {/* Error & Success Alerts */}
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{success}</span>
              </div>
            )}
            {!isOnline && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-center gap-2 animate-in fade-in">
                <WifiOff className="w-4 h-4 shrink-0 text-amber-600" />
                <span>Perangkat sedang offline. Pendaftaran akun baru dan verifikasi email memerlukan koneksi internet aktif.</span>
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (otpState === 'sent') {
                  handleVerifyAndRegister();
                } else {
                  handleSendVerificationCode();
                }
              }}
              className="space-y-3.5 text-xs"
            >
              {/* 1. Nama Usaha */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Usaha *
                </label>
                <div className="relative">
                  <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Kopi Senja Nusantara"
                    value={regStoreName}
                    onChange={(e) => setRegStoreName(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                  />
                </div>
              </div>

              {/* Jenis Usaha */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Jenis Usaha
                </label>
                <select
                  value={regBusinessType}
                  onChange={(e) => setRegBusinessType(e.target.value as 'general' | 'retail' | 'fnb' | 'wholesale')}
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                >
                  <option value="general">Semua Jenis / Fleksibel</option>
                  <option value="retail">Retail / Warung / Minimarket</option>
                  <option value="fnb">Kafe / Restoran / F&amp;B</option>
                  <option value="wholesale">Grosir / Agen / Distributor</option>
                </select>
              </div>

              {/* 2. Nama Pengguna */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Pengguna *
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Budi Santoso"
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                  />
                </div>
              </div>

              {/* 3. No. Handphone (Opsional) */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  No. Handphone <span className="text-slate-400 font-normal">(Opsional)</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    placeholder="Contoh: 081234567890"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                  />
                </div>
              </div>

              {/* 4. Alamat Email */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-slate-700">
                    Alamat Email *
                  </label>
                  {otpState === 'sent' && (
                    <span className="text-[11px] font-medium text-emerald-700">
                      Menunggu Verifikasi OTP
                    </span>
                  )}
                  {otpState === 'verified' && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-full border border-emerald-300">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Email Terverifikasi</span>
                    </span>
                  )}
                </div>

                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    disabled={otpState === 'verified'}
                    placeholder="Contoh: budi@gmail.com"
                    value={regEmail}
                    onChange={(e) => {
                      setRegEmail(e.target.value);
                      if (otpState !== 'idle') {
                        setOtpState('idle');
                        setOtpCode('');
                        setOtpError(null);
                        setOtpDebugHint(null);
                      }
                    }}
                    className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 ${
                      otpState === 'verified'
                        ? 'bg-emerald-50/50 border border-emerald-300 text-slate-700'
                        : 'bg-slate-50 border border-slate-200 focus:bg-white'
                    }`}
                  />
                </div>
              </div>

              {/* 5. Alamat (Opsional) */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Alamat <span className="text-slate-400 font-normal">(Opsional)</span>
                </label>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                  <textarea
                    rows={2}
                    placeholder="Contoh: Jl. Merdeka No. 45, Jakarta"
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white resize-none"
                  />
                </div>
              </div>

              {/* TOGGLE BUTTON: Use Password & Use PIN */}
              <div className="pt-1">
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Metode Keamanan (Pilih salah satu atau keduanya):
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setUsePassword(!usePassword)}
                    className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-bold transition-all ${
                      usePassword
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Lock className={`w-3.5 h-3.5 ${usePassword ? 'text-emerald-600' : 'text-slate-400'}`} />
                      <span>Gunakan Kata Sandi</span>
                    </div>
                    <div className={`w-4 h-4 rounded-md border flex items-center justify-center transition-colors ${
                      usePassword ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                    }`}>
                      {usePassword && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setUsePin(!usePin)}
                    className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-bold transition-all ${
                      usePin
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-800 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <KeyRound className={`w-3.5 h-3.5 ${usePin ? 'text-emerald-600' : 'text-slate-400'}`} />
                      <span>Gunakan PIN</span>
                    </div>
                    <div className={`w-4 h-4 rounded-md border flex items-center justify-center transition-colors ${
                      usePin ? 'bg-emerald-600 border-emerald-600 text-white' : 'border-slate-300 bg-white'
                    }`}>
                      {usePin && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                  </button>
                </div>
              </div>

              {/* ============================================================ */}
              {/* INPUT KATA SANDI (Hanya muncul jika Use Password Aktif)      */}
              {/* ============================================================ */}
              {usePassword && (
                <div className="space-y-2.5 p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200 animate-in fade-in slide-in-from-top-2 duration-150">
                  {/* Password Input */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kata Sandi *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showRegPassword ? 'text' : 'password'}
                        placeholder="Masukkan kata sandi..."
                        value={regPassword}
                        onChange={(e) => setRegPassword(e.target.value)}
                        className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPassword(!showRegPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        title={showRegPassword ? 'Sembunyikan' : 'Lihat'}
                      >
                        {showRegPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Confirm Password Input */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Konfirmasi Kata Sandi *
                    </label>
                    <div className="relative">
                      <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showRegConfirmPassword ? 'text' : 'password'}
                        placeholder="Ketik ulang kata sandi..."
                        value={regConfirmPassword}
                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                        className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        title={showRegConfirmPassword ? 'Sembunyikan' : 'Lihat'}
                      >
                        {showRegConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* INPUT PIN (Hanya muncul jika Use PIN Aktif)                  */}
              {/* ============================================================ */}
              {usePin && (
                <div className="space-y-2.5 p-3.5 bg-slate-50/80 rounded-2xl border border-slate-200 animate-in fade-in slide-in-from-top-2 duration-150">
                  {/* PIN Input */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      PIN (4–6 Digit) *
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showRegPin ? 'text' : 'password'}
                        maxLength={6}
                        placeholder="Contoh: 1234"
                        value={regPin}
                        onChange={(e) => setRegPin(e.target.value.replace(/[^0-9]/g, ''))}
                        className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegPin(!showRegPin)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        title={showRegPin ? 'Sembunyikan' : 'Lihat'}
                      >
                        {showRegPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Confirm PIN Input */}
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Konfirmasi PIN *
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type={showRegConfirmPin ? 'text' : 'password'}
                        maxLength={6}
                        placeholder="Ketik ulang PIN..."
                        value={regConfirmPin}
                        onChange={(e) => setRegConfirmPin(e.target.value.replace(/[^0-9]/g, ''))}
                        className="w-full pl-10 pr-10 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 font-mono"
                      />
                      <button
                        type="button"
                        onClick={() => setShowRegConfirmPin(!showRegConfirmPin)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                        title={showRegConfirmPin ? 'Sembunyikan' : 'Lihat'}
                      >
                        {showRegConfirmPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* ============================================================ */}
              {/* AREA INPUT OTP (Muncul saat kode verifikasi sudah terkirim)   */}
              {/* ============================================================ */}
              {otpState === 'sent' && (
                <div className="p-3.5 bg-emerald-50/80 border border-emerald-300 rounded-2xl space-y-2.5 animate-in fade-in slide-in-from-bottom-2 duration-150 mt-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <KeyRound className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Masukkan Kode OTP Email</span>
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono">6 Digit</span>
                  </div>

                  <div>
                    <input
                      type="text"
                      maxLength={6}
                      autoFocus
                      placeholder="Contoh: 849201"
                      value={otpCode}
                      onChange={(e) => {
                        setOtpCode(e.target.value.replace(/[^0-9]/g, ''));
                        setOtpError(null);
                      }}
                      className="w-full px-3 py-2.5 bg-white border border-slate-300 rounded-xl text-base font-mono tracking-widest text-center font-bold focus:outline-hidden focus:ring-2 focus:ring-emerald-500 shadow-2xs"
                    />
                  </div>

                  {/* Hint Demo Code untuk kemudahan pengujian instan */}
                  {otpDebugHint && (
                    <div className="p-2.5 bg-amber-50 border border-amber-300 rounded-xl text-xs text-amber-900 space-y-1.5 animate-in fade-in">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1 font-semibold text-[11px] text-amber-800">
                          <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>Kode Verifikasi (Bypass Limit Email):</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setOtpCode(otpDebugHint)}
                          className="text-[10px] bg-amber-200/80 hover:bg-amber-300 font-bold px-2 py-0.5 rounded text-amber-950 transition-all active:scale-95"
                        >
                          Isi Otomatis
                        </button>
                      </div>
                      <div className="flex items-center justify-between bg-white px-2.5 py-1.5 rounded-lg border border-amber-200">
                        <span className="text-[11px] text-slate-500">Kode OTP Anda:</span>
                        <span className="font-mono font-bold text-base tracking-widest text-slate-900">
                          {otpDebugHint}
                        </span>
                      </div>
                      <p className="text-[10px] text-amber-700 leading-tight">
                        * Kuota email bawaan Supabase Free Tier dibatasi 3 email/jam. Anda dapat memasukkan kode ini langsung atau klik &quot;Isi Otomatis&quot;.
                      </p>
                    </div>
                  )}

                  {/* Resend & Status text */}
                  <div className="flex items-center justify-between text-[11px] pt-0.5">
                    <span className="text-emerald-800 truncate mr-2">
                      Kode dikirim ke <span className="font-semibold">{regEmail}</span> (Cek Inbox & Spam)
                    </span>
                    <button
                      type="button"
                      disabled={otpCountdown > 0 || isSendingOtp || !isOnline}
                      onClick={handleSendVerificationCode}
                      className="text-emerald-700 hover:underline font-bold disabled:text-slate-400 disabled:no-underline shrink-0"
                    >
                      {otpCountdown > 0 ? `Kirim Ulang (${otpCountdown}s)` : 'Kirim Ulang'}
                    </button>
                  </div>

                  {otpError && (
                    <p className="text-xs text-rose-600 font-semibold flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                      <span>{otpError}</span>
                    </p>
                  )}
                </div>
              )}

              {/* ============================================================ */}
              {/* TOMBOL UTAMA: MENGGANTIKAN TOMBOL DAFTAR & MASUK SEKARANG    */}
              {/* ============================================================ */}
              {otpState !== 'sent' ? (
                <button
                  type="submit"
                  disabled={isSendingOtp || !isOnline}
                  title={!isOnline ? 'Pendaftaran memerlukan koneksi internet aktif' : undefined}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 mt-4 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{isSendingOtp ? 'Mengirim Kode...' : !isOnline ? 'Offline (Perlu Internet)' : 'Kirim Kode Verifikasi'}</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isVerifyingOtp || isLoading || !isOnline}
                  title={!isOnline ? 'Verifikasi memerlukan koneksi internet aktif' : undefined}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 mt-3 disabled:opacity-50"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {isVerifyingOtp
                      ? 'Memverifikasi Kode OTP...'
                      : isLoading
                      ? 'Menyimpan & Masuk...'
                      : !isOnline
                      ? 'Offline (Perlu Internet)'
                      : 'Verifikasi OTP'}
                  </span>
                </button>
              )}
            </form>

            {/* Back to Sign In button */}
            <div className="text-center pt-2 text-xs text-slate-500 border-t border-slate-100">
              <span>Sudah punya akun? </span>
              <button
                type="button"
                onClick={() => {
                  setIsSignUp(false);
                  setError(null);
                  setSuccess(null);
                }}
                className="font-bold text-emerald-600 hover:text-emerald-700 hover:underline transition-all"
              >
                Masuk
              </button>
            </div>
          </div>
        ) : (
          /* ============================================================ */
          /* KONDISI 2: FORM MASUK (SIGN IN)                              */
          /* ============================================================ */
          <>
            {/* Tab Pemilih Mode Login */}
            {SHOW_PIN_LOGIN && (
              <div className="flex border-b border-slate-100 bg-slate-50/70 p-1.5 gap-1 text-xs font-semibold">
                <button
                  onClick={() => {
                    setTab('pin');
                    setError(null);
                  }}
                  className={`flex-1 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                    tab === 'pin'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>PIN</span>
                </button>
                <button
                  onClick={() => {
                    setTab('password');
                    setError(null);
                  }}
                  className={`flex-1 py-2.5 rounded-xl transition-all flex items-center justify-center gap-1.5 ${
                    tab === 'password'
                      ? 'bg-white text-emerald-700 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" />
                  <span>Email & Sandi</span>
                </button>
              </div>
            )}

            {/* Error & Success Alerts */}
            {error && (
              <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2 animate-in fade-in">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            {success && (
              <div className="mx-6 mt-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2 animate-in fade-in">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{success}</span>
              </div>
            )}

            {!isOnline && (
              <div className="mx-6 mt-4 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium flex items-center justify-center gap-1.5 animate-in fade-in">
                <WifiOff className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                <span>Mode Offline: Anda tetap dapat masuk menggunakan PIN kasir lokal yang tersimpan.</span>
              </div>
            )}

            {/* Body 1: Mode PIN */}
            {SHOW_PIN_LOGIN && tab === 'pin' && (
              <div className="p-6 flex flex-col items-center space-y-4">
                <div className="text-center">
                  <p className="text-xs font-semibold text-slate-500">Masukkan 4 Digit PIN</p>
                  
                  {/* Indikator Titik PIN */}
                  <div className="flex justify-center items-center gap-3.5 mt-3">
                    {[0, 1, 2, 3].map((idx) => {
                      const isFilled = idx < pin.length;
                      return (
                        <div
                          key={idx}
                          className={`w-4 h-4 rounded-full transition-all duration-150 ${
                            isFilled
                              ? 'bg-emerald-600 scale-110 shadow-sm'
                              : 'bg-slate-200'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Virtual Numpad (Sangat Ramah HP / Touchscreen) */}
                <div className="grid grid-cols-3 gap-3 w-full max-w-[280px]">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      onClick={() => handleNumClick(digit)}
                      className="h-14 rounded-2xl bg-slate-50 hover:bg-emerald-50 active:bg-emerald-600 active:text-white text-slate-800 font-bold text-xl transition-all shadow-xs active:scale-95 border border-slate-100 flex items-center justify-center"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleClear}
                    className="h-14 rounded-2xl bg-slate-50 hover:bg-slate-100 active:bg-slate-200 text-slate-500 font-semibold text-xs transition-all active:scale-95 border border-slate-100 flex items-center justify-center"
                  >
                    Hapus
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNumClick('0')}
                    className="h-14 rounded-2xl bg-slate-50 hover:bg-emerald-50 active:bg-emerald-600 active:text-white text-slate-800 font-bold text-xl transition-all shadow-xs active:scale-95 border border-slate-100 flex items-center justify-center"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    className="h-14 rounded-2xl bg-slate-50 hover:bg-rose-50 active:bg-rose-100 text-rose-600 font-bold text-sm transition-all active:scale-95 border border-slate-100 flex items-center justify-center"
                    title="Hapus Satu Angka"
                  >
                    <Delete className="w-5 h-5" />
                  </button>
                </div>

                {/* Lupa PIN & Daftar sekarang */}
                <div className="text-center pt-2 text-xs text-slate-500 space-y-1.5">
                  <div>
                    <button
                      type="button"
                      onClick={() => openForgotMode('pin')}
                      className="font-semibold text-slate-500 hover:text-emerald-600 hover:underline transition-all"
                    >
                      Lupa PIN?
                    </button>
                  </div>
                  <div>
                    <span>Belum punya akun? </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSignUp(true);
                        setError(null);
                        setSuccess(null);
                      }}
                      className="font-bold text-emerald-600 hover:text-emerald-700 hover:underline transition-all"
                    >
                      Daftar sekarang
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Body 2: Mode Email & Password */}
            {tab === 'password' && (
              <form onSubmit={handlePasswordSubmit} className="p-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Alamat Email
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      placeholder="contoh: nama@email.com"
                      value={emailOrUser}
                      onChange={(e) => setEmailOrUser(e.target.value)}
                      className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      Kata Sandi atau PIN
                    </label>
                    <button
                      type="button"
                      onClick={() => openForgotMode('password')}
                      className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 hover:underline transition-all"
                    >
                      Lupa Kata Sandi / PIN?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type={showSignInPassword ? 'text' : 'password'}
                      required
                      placeholder="Masukkan sandi..."
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setShowSignInPassword(!showSignInPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                      title={showSignInPassword ? 'Sembunyikan' : 'Lihat'}
                    >
                      {showSignInPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 active:scale-98 text-white rounded-xl text-sm font-bold shadow-md transition-all flex items-center justify-center gap-2 mt-2"
                >
                  <span>Masuk Sekarang</span>
                  <ArrowRight className="w-4 h-4" />
                </button>

                {/* Lupa PIN & Daftar sekarang */}
                <div className="text-center pt-2 text-xs text-slate-500 space-y-1.5">
                  <div>
                    <button
                      type="button"
                      onClick={() => openForgotMode('pin')}
                      className="font-semibold text-slate-500 hover:text-emerald-600 hover:underline transition-all"
                    >
                      Lupa PIN?
                    </button>
                  </div>
                  <div>
                    <span>Belum punya akun? </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsSignUp(true);
                        setError(null);
                        setSuccess(null);
                      }}
                      className="font-bold text-emerald-600 hover:text-emerald-700 hover:underline transition-all"
                    >
                      Daftar sekarang
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Quick Demo Account Buttons */}
            <div className="mt-5 pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-center gap-1.5 text-[11px] font-bold text-slate-500">
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                <span>Ingin coba langsung? Masuk Akun Demo:</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_QUICK_USERS.map((demoUser) => {
                  const isLoading = demoLoadingId === demoUser.id;
                  const isDemoOwner = demoUser.role === 'owner';
                  return (
                    <button
                      key={demoUser.id}
                      type="button"
                      disabled={demoLoadingId !== null}
                      onClick={() => void handleQuickLogin(demoUser)}
                      className={`px-3 py-2 rounded-xl border text-xs font-bold transition-all active:scale-98 disabled:opacity-60 flex flex-col items-center justify-center gap-0.5 ${
                        isDemoOwner
                          ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      <span>{isLoading ? 'Memproses...' : isDemoOwner ? 'Demo Owner' : 'Demo Kasir'}</span>
                      <span className="text-[10px] font-normal opacity-80">
                        PIN: {demoUser.pin}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </div>

      <div className="mt-4 text-center text-xs text-slate-400 flex items-center justify-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
        <span>Possify Cloud Database & Local Persistence</span>
      </div>
    </div>
  );
};
