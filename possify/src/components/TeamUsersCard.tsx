'use client';

import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  UserPlus,
  Trash2,
  Lock,
  KeyRound,
  Pencil,
  Shield,
  ShoppingCart,
  X,
  Loader2,
  AlertCircle,
  WifiOff,
} from 'lucide-react';
import { AuthUser, StoreSettings } from '../types/pos';
import { UpgradeModal } from './UpgradeModal';
import { useDialog } from './DialogProvider';

interface TeamUsersCardProps {
  currentUser: AuthUser | null;
  storeId: string;
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void;
  isOnline?: boolean;
}

export const TeamUsersCard: React.FC<TeamUsersCardProps> = ({
  currentUser,
  storeId,
  settings,
  onSaveSettings,
  isOnline,
}) => {
  const { showAlert, showConfirm } = useDialog();

  const [internalOnline, setInternalOnline] = useState<boolean>(() => {
    return typeof navigator !== 'undefined' ? navigator.onLine : true;
  });

  useEffect(() => {
    const handleOnline = () => setInternalOnline(true);
    const handleOffline = () => setInternalOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const online = isOnline !== undefined ? isOnline : internalOnline;

  const [users, setUsers] = useState<AuthUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isUpgradeModalOpen, setIsUpgradeModalOpen] = useState(false);

  // Form state
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<'cashier' | 'owner'>('cashier');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Reset Password / PIN Modal state
  const [resetTargetUser, setResetTargetUser] = useState<AuthUser | null>(null);
  const [resetPassword, setResetPassword] = useState('');
  const [resetPin, setResetPin] = useState('');
  const [resetError, setResetError] = useState<string | null>(null);
  const [isResetting, setIsResetting] = useState(false);

  // Edit Email Cashier Modal state
  const [editEmailTarget, setEditEmailTarget] = useState<AuthUser | null>(null);
  const [editEmailValue, setEditEmailValue] = useState('');
  const [editEmailError, setEditEmailError] = useState<string | null>(null);
  const [isUpdatingEmail, setIsUpdatingEmail] = useState(false);

  const isMultiUserUnlocked = Boolean(
    settings?.unlockedFeatures?.includes('multi_user')
  );

  const loadStoreUsers = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetch(`/api/users?storeId=${encodeURIComponent(storeId)}`);
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data) && data.length > 0) {
          setUsers(data);
          setIsLoading(false);
          return;
        }
      }
    } catch {
      // fallback to localStorage
    }

    try {
      const saved = localStorage.getItem('centpos_registered_users');
      const parsed: AuthUser[] = saved ? JSON.parse(saved) : [];
      const matching = parsed.filter(
        (u) => u.store_id === storeId || u.id === currentUser?.id
      );
      if (currentUser && !matching.some((u) => u.id === currentUser.id)) {
        matching.unshift(currentUser);
      }
      setUsers(matching);
    } catch {
      setUsers(currentUser ? [currentUser] : []);
    } finally {
      setIsLoading(false);
    }
  }, [storeId, currentUser]);

  useEffect(() => {
    loadStoreUsers();
  }, [loadStoreUsers]);

  const additionalStaffCount = users.filter(
    (u) =>
      u.id !== currentUser?.id &&
      u.email?.toLowerCase() !== currentUser?.email?.toLowerCase()
  ).length;

  const isLimitReached = !isMultiUserUnlocked && additionalStaffCount >= 1;

  const handleAddClick = () => {
    if (!online) {
      void showAlert({
        title: 'Mode Offline',
        message: 'Penambahan anggota tim baru memerlukan koneksi internet aktif untuk sinkronisasi akun Supabase.',
        variant: 'warning',
      });
      return;
    }

    if (isLimitReached) {
      setIsUpgradeModalOpen(true);
      return;
    }
    setDisplayName('');
    setEmail('');
    setPassword('');
    setPin('');
    setRole('cashier');
    setFormError(null);
    setIsAddModalOpen(true);
  };

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const trimmedName = displayName.trim();
    const trimmedEmail = email.trim().toLowerCase();
    const trimmedPass = password.trim();
    const trimmedPin = pin.trim();

    if (!trimmedName || !trimmedEmail) {
      setFormError('Nama Pengguna dan Email wajib diisi.');
      return;
    }

    if (!trimmedPass && !trimmedPin) {
      setFormError('Minimal isi Kata Sandi atau PIN Kasir (4-6 digit).');
      return;
    }

    if (trimmedPin && !/^\d{4,6}$/.test(trimmedPin)) {
      setFormError('PIN harus berupa 4 hingga 6 digit angka.');
      return;
    }

    if (users.some((u) => u.email?.toLowerCase() === trimmedEmail)) {
      setFormError(`Email "${trimmedEmail}" sudah terdaftar di toko ini.`);
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        store_id: storeId,
        display_name: trimmedName,
        email: trimmedEmail,
        password: trimmedPass,
        pin: trimmedPin,
        role,
      };

      let createdUser: AuthUser = {
        id: `user-${Date.now()}`,
        store_id: storeId,
        display_name: trimmedName,
        name: trimmedName,
        email: trimmedEmail,
        password: trimmedPass,
        pin: trimmedPin,
        role,
      };

      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal menambahkan user.');
      }

      if (data?.id) {
        createdUser = {
          ...data,
          name: data.display_name,
          password: trimmedPass,
        };
      }

      setUsers((prev) => [createdUser, ...prev]);

      // Simpan ke localStorage agar staff baru bisa login juga saat offline
      try {
        const saved = localStorage.getItem('centpos_registered_users');
        const existing: AuthUser[] = saved ? JSON.parse(saved) : [];
        localStorage.setItem(
          'centpos_registered_users',
          JSON.stringify([...existing, createdUser])
        );
      } catch {
        // ignore localStorage error
      }

      setIsAddModalOpen(false);
    } catch (err: any) {
      setFormError(err?.message || 'Terjadi kesalahan saat menyimpan user.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteUser = async (userToDelete: AuthUser) => {
    if (!online) {
      void showAlert({
        title: 'Mode Offline',
        message: 'Penghapusan akun anggota tim memerlukan koneksi internet aktif untuk sinkronisasi ke cloud.',
        variant: 'warning',
      });
      return;
    }

    const ok = await showConfirm({
      title: 'Hapus Pengguna?',
      message: `Hapus akses pengguna "${userToDelete.display_name || userToDelete.name}" dari toko ini?`,
      confirmText: 'Hapus',
      cancelText: 'Batal',
      variant: 'danger',
    });
    if (!ok) {
      return;
    }

    setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));

    try {
      await fetch(
        `/api/users?id=${encodeURIComponent(userToDelete.id)}&storeId=${encodeURIComponent(storeId)}`,
        { method: 'DELETE' }
      );
      const saved = localStorage.getItem('centpos_registered_users');
      if (saved) {
        const existing: AuthUser[] = JSON.parse(saved);
        localStorage.setItem(
          'centpos_registered_users',
          JSON.stringify(existing.filter((u) => u.id !== userToDelete.id))
        );
      }
    } catch (e) {
      console.warn('Gagal menghapus user di cloud:', e);
    }
  };

  const handleOpenResetModal = (targetUser: AuthUser) => {
    if (!online) {
      void showAlert({
        title: 'Mode Offline',
        message: 'Reset kata sandi atau PIN memerlukan koneksi internet aktif untuk sinkronisasi ke cloud.',
        variant: 'warning',
      });
      return;
    }
    setResetTargetUser(targetUser);
    setResetPassword('');
    setResetPin('');
    setResetError(null);
  };

  const handleResetCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTargetUser) return;
    setResetError(null);

    const trimmedPass = resetPassword.trim();
    const trimmedPin = resetPin.trim();

    if (!trimmedPass && !trimmedPin) {
      setResetError('Isi minimal salah satu: Kata Sandi baru atau PIN baru.');
      return;
    }

    if (trimmedPass && trimmedPass.length < 4) {
      setResetError('Kata sandi baru minimal 4 karakter.');
      return;
    }

    if (trimmedPin && !/^\d{4,6}$/.test(trimmedPin)) {
      setResetError('PIN baru harus berupa 4 hingga 6 digit angka.');
      return;
    }

    setIsResetting(true);
    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: resetTargetUser.id,
          storeId,
          password: trimmedPass,
          pin: trimmedPin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal mereset kata sandi / PIN.');
      }

      if (trimmedPin) {
        setUsers((prev) =>
          prev.map((u) => (u.id === resetTargetUser.id ? { ...u, has_pin: true } : u))
        );
      }

      // Sinkronkan juga ke localStorage fallback
      try {
        const saved = localStorage.getItem('centpos_registered_users');
        if (saved) {
          const existing: AuthUser[] = JSON.parse(saved);
          const updatedLocal = existing.map((u) => {
            if (
              u.id !== resetTargetUser.id &&
              u.email?.toLowerCase() !== resetTargetUser.email?.toLowerCase()
            ) {
              return u;
            }
            return {
              ...u,
              ...(trimmedPass ? { password: trimmedPass } : {}),
              ...(trimmedPin ? { pin: trimmedPin } : {}),
            };
          });
          localStorage.setItem('centpos_registered_users', JSON.stringify(updatedLocal));
        }
      } catch {
        // ignore localStorage error
      }

      const targetName = resetTargetUser.display_name || resetTargetUser.name || resetTargetUser.email;
      setResetTargetUser(null);
      void showAlert({
        title: 'Berhasil Direset',
        message: `Kata sandi / PIN untuk "${targetName}" telah diperbarui.`,
        variant: 'success',
      });
    } catch (err: unknown) {
      setResetError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mereset.');
    } finally {
      setIsResetting(false);
    }
  };

  const handleOpenEditEmailModal = (targetUser: AuthUser) => {
    if (targetUser.role !== 'cashier') return;
    if (!online) {
      void showAlert({
        title: 'Mode Offline',
        message: 'Mengubah email kasir memerlukan koneksi internet aktif untuk sinkronisasi ke cloud.',
        variant: 'warning',
      });
      return;
    }
    setEditEmailTarget(targetUser);
    setEditEmailValue(targetUser.email || '');
    setEditEmailError(null);
  };

  const handleUpdateCashierEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editEmailTarget || editEmailTarget.role !== 'cashier') return;
    setEditEmailError(null);

    const trimmedEmail = editEmailValue.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setEditEmailError('Masukkan alamat email yang valid.');
      return;
    }

    if (trimmedEmail === editEmailTarget.email?.trim().toLowerCase()) {
      setEditEmailError('Email baru sama dengan email saat ini.');
      return;
    }

    if (users.some((u) => u.id !== editEmailTarget.id && u.email?.toLowerCase() === trimmedEmail)) {
      setEditEmailError(`Email "${trimmedEmail}" sudah digunakan oleh akun lain di toko ini.`);
      return;
    }

    setIsUpdatingEmail(true);
    try {
      const res = await fetch('/api/users', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: editEmailTarget.id,
          storeId,
          email: trimmedEmail,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Gagal memperbarui email kasir.');
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === editEmailTarget.id ? { ...u, email: trimmedEmail } : u))
      );

      try {
        const saved = localStorage.getItem('centpos_registered_users');
        if (saved) {
          const existing: AuthUser[] = JSON.parse(saved);
          const updatedLocal = existing.map((u) =>
            u.id === editEmailTarget.id ||
            u.email?.toLowerCase() === editEmailTarget.email?.toLowerCase()
              ? { ...u, email: trimmedEmail }
              : u
          );
          localStorage.setItem('centpos_registered_users', JSON.stringify(updatedLocal));
        }
      } catch {
        // ignore localStorage error
      }

      const targetName = editEmailTarget.display_name || editEmailTarget.name || trimmedEmail;
      setEditEmailTarget(null);
      void showAlert({
        title: 'Email Diperbarui',
        message: `Email untuk kasir "${targetName}" berhasil diubah menjadi ${trimmedEmail}.`,
        variant: 'success',
      });
    } catch (err: unknown) {
      setEditEmailError(err instanceof Error ? err.message : 'Terjadi kesalahan saat mengubah email kasir.');
    } finally {
      setIsUpdatingEmail(false);
    }
  };

  return (
    <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-xs space-y-4 min-w-0 max-w-full overflow-hidden">
      {/* Offline Mode Alert */}
      {!online && (
        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl flex items-center gap-2 text-amber-800 text-xs">
          <WifiOff className="w-4 h-4 shrink-0 text-amber-600" />
          <span>Mode Offline: Penambahan atau penghapusan anggota tim memerlukan koneksi internet aktif untuk sinkronisasi akun Supabase.</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2 min-w-0">
          <Users className="w-5 h-5 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <h3 className="font-bold text-sm text-slate-900">Kelola Pengguna / Staff Toko</h3>
            <p className="text-[11px] text-slate-500">
              Tambahkan kasir atau admin lain untuk mengelola toko ini bersama-sama.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`px-2.5 py-1 rounded-full text-[11px] font-bold border ${
              isMultiUserUnlocked
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : isLimitReached
                ? 'bg-amber-50 text-amber-800 border-amber-200'
                : 'bg-slate-50 text-slate-600 border-slate-200'
            }`}
          >
            {isMultiUserUnlocked
              ? `✓ Unlimited (${additionalStaffCount} Staff)`
              : `Kuota Gratis: ${additionalStaffCount}/1 Pengguna`}
          </span>

          <button
            type="button"
            onClick={handleAddClick}
            disabled={!online}
            title={!online ? 'Penambahan staf baru memerlukan koneksi internet' : undefined}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shadow-xs transition-all flex items-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed ${
              isLimitReached
                ? 'bg-amber-500 hover:bg-amber-600 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {isLimitReached ? (
              <>
                <Lock className="w-3.5 h-3.5" />
                <span>Tambah Pengguna (PRO)</span>
              </>
            ) : (
              <>
                <UserPlus className="w-3.5 h-3.5" />
                <span>Tambah Pengguna</span>
              </>
            )}
          </button>
        </div>
      </div>

      {isLimitReached && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <div className="font-bold text-amber-900">
              🔒 Kuota Gratis (1 User Tambahan) Sudah Terpakai
            </div>
            <p className="text-[11px] text-amber-800">
              Untuk menambah lebih dari 1 kasir/admin toko, aktifkan Add-On <b>Multi-User Unlimited</b>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsUpgradeModalOpen(true)}
            className="px-3.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shrink-0"
          >
            Buka Kuota Unlimited
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="py-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Memuat daftar user toko...</span>
        </div>
      ) : (
        <div className="w-full max-w-full overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-3 py-2.5 font-semibold">Nama Pengguna</th>
                <th className="px-3 py-2.5 font-semibold">Email</th>
                <th className="px-3 py-2.5 font-semibold">PIN</th>
                <th className="px-3 py-2.5 font-semibold">Peran</th>
                <th className="px-3 py-2.5 font-semibold text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf =
                  u.id === currentUser?.id ||
                  u.email?.toLowerCase() === currentUser?.email?.toLowerCase();
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-bold text-slate-900">
                      {u.display_name || u.name}{' '}
                      {isSelf && (
                        <span className="text-[10px] font-semibold text-emerald-600">(Anda)</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{u.email}</td>
                    <td className="px-3 py-2.5 font-mono text-slate-500">
                      {u.has_pin || u.pin ? '•••• (Aktif)' : '-'}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          u.role === 'owner'
                            ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                            : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {u.role === 'owner' ? (
                          <>
                            <Shield className="w-2.5 h-2.5" />
                            Owner / Admin
                          </>
                        ) : (
                          <>
                            <ShoppingCart className="w-2.5 h-2.5" />
                            Kasir
                          </>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        {u.role === 'cashier' && (
                          <button
                            type="button"
                            disabled={!online}
                            onClick={() => handleOpenEditEmailModal(u)}
                            className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                            title={!online ? 'Ubah email kasir memerlukan koneksi internet' : 'Ubah Email Kasir'}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!online}
                          onClick={() => handleOpenResetModal(u)}
                          className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                          title={!online ? 'Reset PIN/Sandi memerlukan koneksi internet' : 'Reset Kata Sandi / PIN'}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={!online}
                            onClick={() => handleDeleteUser(u)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                            title={!online ? 'Penghapusan user memerlukan koneksi internet' : 'Hapus user'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal Tambah Staff / Kasir */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-bold text-sm text-slate-900">Tambah Pengguna / Staff Toko</h3>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-5 space-y-3 text-xs">
              {formError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-start gap-2 text-[11px]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Nama Pengguna *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Budi (Kasir Pagi)"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Alamat Email *
                </label>
                <input
                  type="email"
                  required
                  placeholder="budi@tokosaya.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kata Sandi
                  </label>
                  <input
                    type="password"
                    placeholder="Minimal 6 karakter"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    PIN Kasir (4-6 digit)
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="1234"
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Peran / Hak Akses
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as 'cashier' | 'owner')}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                >
                  <option value="cashier">🛒 Kasir (Hanya Layar Kasir &amp; Laporan)</option>
                  <option value="owner">👑 Owner / Admin (Akses Penuh)</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold"
                >
                  {isSubmitting ? 'Menyimpan...' : 'Simpan User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Reset Kata Sandi / PIN User */}
      {resetTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900">
                  Reset Kata Sandi / PIN
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResetTargetUser(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleResetCredentials} className="p-5 space-y-3 text-xs">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
                Akun: <span className="font-bold text-slate-900">{resetTargetUser.display_name || resetTargetUser.name}</span> ({resetTargetUser.email})
              </div>

              {resetError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-start gap-2 text-[11px]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{resetError}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Kata Sandi Baru <span className="text-slate-400 font-normal">(Kosongkan jika tidak diubah)</span>
                </label>
                <input
                  type="password"
                  placeholder="Minimal 4 karakter..."
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  PIN Baru (4–6 Digit) <span className="text-slate-400 font-normal">(Kosongkan jika tidak diubah)</span>
                </label>
                <input
                  type="text"
                  maxLength={6}
                  placeholder="Contoh: 5678"
                  value={resetPin}
                  onChange={(e) => setResetPin(e.target.value.replace(/\D/g, ''))}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm font-mono focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setResetTargetUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isResetting}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold"
                >
                  {isResetting ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Edit Email Kasir */}
      {editEmailTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-emerald-600" />
                <h3 className="font-bold text-sm text-slate-900">
                  Ubah Email Kasir
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditEmailTarget(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateCashierEmail} className="p-5 space-y-3 text-xs">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[11px] text-slate-600">
                Kasir: <span className="font-bold text-slate-900">{editEmailTarget.display_name || editEmailTarget.name}</span>
              </div>

              {editEmailError && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-start gap-2 text-[11px]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{editEmailError}</span>
                </div>
              )}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Alamat Email Baru *
                </label>
                <input
                  type="email"
                  required
                  placeholder="kasir@tokosaya.com"
                  value={editEmailValue}
                  onChange={(e) => setEditEmailValue(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-xl text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditEmailTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingEmail}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold"
                >
                  {isUpdatingEmail ? 'Menyimpan...' : 'Simpan Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Upgrade Modal Add-On Multi-User */}
      <UpgradeModal
        isOpen={isUpgradeModalOpen}
        onClose={() => setIsUpgradeModalOpen(false)}
        onUnlock={() => {
          const unlocked = Array.from(
            new Set([...(settings.unlockedFeatures || []), 'multi_user'])
          );
          onSaveSettings({ ...settings, unlockedFeatures: unlocked });
        }}
        settings={settings}
        storeName={settings?.storeName}
        featureCode="multi_user"
        featureTitle="Multi-User / Staff Unlimited"
        featureDescription="Tambahkan akun kasir & admin tanpa batas dalam 1 toko yang sama."
        featureBenefits={[
          'Tambah kasir & admin tanpa batas dalam 1 toko',
          'Setiap staff login memakai email / nama pengguna / PIN masing-masing',
          'Nama kasir otomatis tercatat di setiap struk & laporan transaksi',
          'Pemisahan hak akses aman antara Owner/Admin dan Kasir',
        ]}
      />
    </div>
  );
};
