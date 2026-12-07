'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CalendarCheck,
  Clock,
  CreditCard,
  DollarSign,
  Edit3,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  UserCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  Employee,
  EmployeeAdvance,
  EmployeeAttendance,
  EmployeePayroll,
  StoreSettings,
} from '../types/pos';
import { formatCurrency, formatDateTime } from '../utils/format';
import { UpgradeModal } from './UpgradeModal';
import { PayrollSlipModal } from './PayrollSlipModal';
import { useDialog } from './DialogProvider';
import {
  enqueueOfflineOp,
  loadEmployeeCache,
  saveEmployeeCache,
} from '../lib/offlineSync';

interface EmployeesViewProps {
  storeId: string;
  currentUser: AuthUser;
  settings: StoreSettings;
  onSaveSettings: (settings: StoreSettings) => void | Promise<any>;
  onOfflineQueueChange?: () => void;
}

type EmpSubTab = 'list' | 'attendance' | 'advances' | 'payroll';

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  storeId,
  currentUser,
  settings,
  onSaveSettings,
  onOfflineQueueChange,
}) => {
  const { showAlert, showConfirm } = useDialog();
  const isUnlocked = Boolean(settings?.unlockedFeatures?.includes('employee_management'));
  const isOwner = currentUser?.role !== 'cashier';

  const [activeSubTab, setActiveSubTab] = useState<EmpSubTab>(isOwner ? 'list' : 'attendance');
  const [showUpgradeModal, setShowUpgradeModal] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [storeUsers, setStoreUsers] = useState<AuthUser[]>([]);
  const [attendances, setAttendances] = useState<EmployeeAttendance[]>([]);
  const [advances, setAdvances] = useState<EmployeeAdvance[]>([]);
  const [payrolls, setPayrolls] = useState<EmployeePayroll[]>([]);
  const [slipTarget, setSlipTarget] = useState<EmployeePayroll | null>(null);

  // PIN Clock-In / Clock-Out
  const [pinInput, setPinInput] = useState('');
  const [isSubmittingPin, setIsSubmittingPin] = useState(false);

  // Add / Edit Employee Modal
  const [showEmpModal, setShowEmpModal] = useState(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empUserId, setEmpUserId] = useState<string>('');
  const [empName, setEmpName] = useState('');
  const [empPosition, setEmpPosition] = useState('Kasir');
  const [empPhone, setEmpPhone] = useState('');
  const [empPin, setEmpPin] = useState('');
  const [empSalaryType, setEmpSalaryType] = useState<'monthly' | 'daily'>('monthly');
  const [empBaseSalary, setEmpBaseSalary] = useState('');
  const [empDailyAllowance, setEmpDailyAllowance] = useState('');
  const [isSavingEmp, setIsSavingEmp] = useState(false);

  // Advance Modal
  const [showAdvanceModal, setShowAdvanceModal] = useState(false);
  const [advEmployeeId, setAdvEmployeeId] = useState('');
  const [advAmount, setAdvAmount] = useState('');
  const [advSource, setAdvSource] = useState<'Transfer/Bank' | 'Laci Kasir'>('Transfer/Bank');
  const [advNote, setAdvNote] = useState('');
  const [isSavingAdv, setIsSavingAdv] = useState(false);

  // Payroll Period & Pay Modal
  const [payrollMonth, setPayrollMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [isGeneratingPayroll, setIsGeneratingPayroll] = useState(false);
  const [payingTarget, setPayingTarget] = useState<EmployeePayroll | null>(null);
  const [paySource, setPaySource] = useState<'Transfer/Bank' | 'Laci Kasir'>('Transfer/Bank');
  const [isPaying, setIsPaying] = useState(false);

  const loadAll = useCallback(async () => {
    if (!isUnlocked) return;
    const cached = loadEmployeeCache(storeId);
    if (cached.employees.length > 0) setEmployees(cached.employees);
    if (cached.attendances.length > 0) setAttendances(cached.attendances);
    if (cached.advances.length > 0) setAdvances(cached.advances);

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }

    setIsLoading(true);
    try {
      const encoded = encodeURIComponent(storeId);
      const [empRes, usrRes, attRes, advRes, payRes] = await Promise.all([
        fetch(`/api/employees?storeId=${encoded}`),
        fetch(`/api/users?storeId=${encoded}`),
        fetch(`/api/employees/attendance?storeId=${encoded}`),
        fetch(`/api/employees/advances?storeId=${encoded}`),
        fetch(`/api/employees/payrolls?storeId=${encoded}`),
      ]);
      if (empRes.ok) {
        const d = await empRes.json();
        if (Array.isArray(d?.employees)) {
          setEmployees(d.employees);
          saveEmployeeCache(storeId, { employees: d.employees });
        }
      }
      if (usrRes.ok) {
        const u = await usrRes.json();
        if (Array.isArray(u)) setStoreUsers(u);
      }
      if (attRes.ok) {
        const a = await attRes.json();
        if (Array.isArray(a?.attendances)) {
          setAttendances(a.attendances);
          saveEmployeeCache(storeId, { attendances: a.attendances });
        }
      }
      if (advRes.ok) {
        const v = await advRes.json();
        if (Array.isArray(v?.advances)) {
          setAdvances(v.advances);
          saveEmployeeCache(storeId, { advances: v.advances });
        }
      }
      if (payRes.ok) {
        const p = await payRes.json();
        if (Array.isArray(p?.payrolls)) setPayrolls(p.payrolls);
      }
    } catch {
      // tetap gunakan cache lokal saat jaringan gagal
    } finally {
      setIsLoading(false);
    }
  }, [storeId, isUnlocked]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const myLinkedEmployee = useMemo(
    () => employees.find((e) => e.userId && e.userId === currentUser.id) || null,
    [employees, currentUser.id]
  );

  const visiblePayrolls = useMemo(() => {
    const byMonth = payrolls.filter((p) => (payrollMonth ? p.periodMonth === payrollMonth : true));
    if (isOwner) return byMonth;
    if (!myLinkedEmployee) return [];
    return byMonth.filter((p) => p.employeeId === myLinkedEmployee.id);
  }, [payrolls, payrollMonth, isOwner, myLinkedEmployee]);

  const openAddEmployeeModal = () => {
    setEditingEmp(null);
    setEmpUserId('');
    setEmpName('');
    setEmpPosition('Kasir');
    setEmpPhone('');
    setEmpPin('');
    setEmpSalaryType('monthly');
    setEmpBaseSalary('2000000');
    setEmpDailyAllowance('25000');
    setShowEmpModal(true);
  };

  const openEditEmployeeModal = (emp: Employee) => {
    setEditingEmp(emp);
    setEmpUserId(emp.userId || '');
    setEmpName(emp.name);
    setEmpPosition(emp.position);
    setEmpPhone(emp.phone || '');
    setEmpPin(emp.pin || '');
    setEmpSalaryType(emp.salaryType);
    setEmpBaseSalary(String(emp.baseSalary || 0));
    setEmpDailyAllowance(String(emp.dailyAllowance || 0));
    setShowEmpModal(true);
  };

  const handleSelectLinkedUser = (selectedUserId: string) => {
    setEmpUserId(selectedUserId);
    if (!selectedUserId) return;
    const matched = storeUsers.find((u) => u.id === selectedUserId);
    if (matched) {
      if (!empName.trim()) setEmpName(matched.name || '');
      if (!empPin.trim() && matched.pin) setEmpPin(matched.pin);
      setEmpPosition(matched.role === 'owner' ? 'Admin / Supervisor' : 'Kasir');
    }
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingEmp(true);
    try {
      const method = editingEmp ? 'PATCH' : 'POST';
      const res = await fetch('/api/employees', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(editingEmp ? { id: editingEmp.id } : {}),
          storeId,
          userId: empUserId || null,
          name: empName,
          position: empPosition,
          phone: empPhone,
          pin: empPin,
          salaryType: empSalaryType,
          baseSalary: Number(empBaseSalary || 0),
          dailyAllowance: Number(empDailyAllowance || 0),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Menyimpan Karyawan', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      setShowEmpModal(false);
      await loadAll();
    } finally {
      setIsSavingEmp(false);
    }
  };

  const handleDeleteEmployee = async (id: string) => {
    const ok = await showConfirm({
      title: 'Hapus Karyawan?',
      message: 'Data karyawan beserta absensi, kasbon, dan slip gajinya akan dihapus.',
      variant: 'danger',
      confirmText: 'Hapus',
    });
    if (!ok) return;
    await fetch(`/api/employees?id=${encodeURIComponent(id)}&storeId=${encodeURIComponent(storeId)}`, {
      method: 'DELETE',
    });
    await loadAll();
  };

  const handlePinAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingPin(true);
    const trimmedPin = pinInput.trim();

    const runOfflinePin = async () => {
      const emp = employees.find((item) => item.isActive && (item.pin || '').trim() === trimmedPin);
      if (!emp) {
        await showAlert({
          title: 'PIN Tidak Ditemukan',
          message: 'PIN karyawan tidak ditemukan di data cache lokal atau status nonaktif.',
          variant: 'warning',
        });
        return;
      }
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Jakarta',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      const nowIso = new Date().toISOString();
      const existing = attendances.find(
        (a) => a.employeeId === emp.id && a.attendanceDate === today
      );

      let nextAttendances = attendances;
      let action: 'CLOCK_IN' | 'CLOCK_OUT' = 'CLOCK_IN';

      if (!existing) {
        const localAtt: EmployeeAttendance = {
          id: `local-att-${Date.now()}`,
          storeId,
          employeeId: emp.id,
          employeeName: emp.name,
          attendanceDate: today,
          clockIn: nowIso,
          clockOut: null,
          status: 'PRESENT',
          lateMinutes: 0,
          overtimeMinutes: 0,
          source: 'PIN',
          note: 'Absen Masuk (Offline)',
        };
        nextAttendances = [localAtt, ...attendances];
      } else if (!existing.clockOut) {
        action = 'CLOCK_OUT';
        nextAttendances = attendances.map((a) =>
          a.id === existing.id ? { ...a, clockOut: nowIso } : a
        );
      } else {
        await showAlert({
          title: 'Sudah Absen Lengkap',
          message: `${emp.name} sudah melakukan Absen Masuk dan Absen Pulang hari ini.`,
          variant: 'warning',
        });
        return;
      }

      setAttendances(nextAttendances);
      saveEmployeeCache(storeId, { attendances: nextAttendances });
      enqueueOfflineOp(storeId, {
        type: 'PIN_ATTENDANCE',
        payload: { storeId, mode: 'pin', pin: trimmedPin, attendanceDate: today },
      });
      onOfflineQueueChange?.();
      setPinInput('');
      await showAlert({
        title: action === 'CLOCK_IN' ? 'Absen Masuk (Offline)' : 'Absen Pulang (Offline)',
        message: `${emp.name} tercatat ${action === 'CLOCK_IN' ? 'Clock-In' : 'Clock-Out'} di perangkat dan akan tersinkron saat online.`,
        variant: 'success',
      });
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        await runOfflinePin();
        return;
      }

      const res = await fetch('/api/employees/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, mode: 'pin', pin: trimmedPin }),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Absensi Gagal', message: data?.error || 'PIN tidak valid.', variant: 'warning' });
        return;
      }
      setPinInput('');
      await loadAll();
      await showAlert({
        title: data.action === 'CLOCK_IN' ? 'Absen Masuk Berhasil' : 'Absen Pulang Berhasil',
        message: `${data.employeeName} berhasil melakukan ${data.action === 'CLOCK_IN' ? 'Clock-In' : 'Clock-Out'} hari ini.`,
        variant: 'success',
      });
    } catch {
      await runOfflinePin();
    } finally {
      setIsSubmittingPin(false);
    }
  };

  const handleAddAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSavingAdv(true);
    const payload = {
      storeId,
      employeeId: advEmployeeId,
      amount: Number(advAmount || 0),
      paymentSource: advSource,
      note: advNote,
      createdBy: currentUser.name || 'Owner',
    };

    const runOfflineAdvance = () => {
      const emp = employees.find((item) => item.id === advEmployeeId);
      const localAdv: EmployeeAdvance = {
        id: `local-adv-${Date.now()}`,
        storeId,
        employeeId: payload.employeeId,
        employeeName: emp?.name || 'Karyawan',
        advanceDate: new Date().toISOString().slice(0, 10),
        amount: payload.amount,
        paymentSource: payload.paymentSource,
        status: 'UNPAID',
        note: payload.note,
        createdBy: payload.createdBy,
        createdAt: new Date().toISOString(),
      };
      const nextAdvances = [localAdv, ...advances];
      setAdvances(nextAdvances);
      saveEmployeeCache(storeId, { advances: nextAdvances });
      enqueueOfflineOp(storeId, { type: 'ADD_ADVANCE', payload });
      onOfflineQueueChange?.();
      setShowAdvanceModal(false);
      setAdvAmount('');
      setAdvNote('');
    };

    try {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        runOfflineAdvance();
        return;
      }

      const res = await fetch('/api/employees/advances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Mencatat Kasbon', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      setShowAdvanceModal(false);
      setAdvAmount('');
      setAdvNote('');
      await loadAll();
    } catch {
      runOfflineAdvance();
    } finally {
      setIsSavingAdv(false);
    }
  };

  const handleDeleteAdvance = async (id: string) => {
    const ok = await showConfirm({
      title: 'Hapus Kasbon?',
      message: 'Catatan kasbon ini akan dihapus permanen.',
      variant: 'danger',
      confirmText: 'Hapus',
    });
    if (!ok) return;
    await fetch(`/api/employees/advances?id=${encodeURIComponent(id)}&storeId=${encodeURIComponent(storeId)}`, {
      method: 'DELETE',
    });
    await loadAll();
  };

  const handleGeneratePayroll = async () => {
    setIsGeneratingPayroll(true);
    try {
      const res = await fetch('/api/employees/payrolls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ storeId, periodMonth: payrollMonth }),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Hitung Gaji', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      await loadAll();
      await showAlert({
        title: 'Draf Gaji Dihitung',
        message: `${data.generatedCount || 0} draf slip gaji periode ${payrollMonth} siap direview & dibayar.`,
        variant: 'success',
      });
    } finally {
      setIsGeneratingPayroll(false);
    }
  };

  const handlePayPayroll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingTarget) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      await showAlert({
        title: 'Butuh Koneksi Internet',
        message: 'Pembayaran gaji (Payroll) memerlukan koneksi internet aktif agar tercatat aman ke Biaya Operasional.',
        variant: 'warning',
      });
      return;
    }
    setIsPaying(true);
    try {
      const res = await fetch('/api/employees/payrolls', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: payingTarget.id,
          storeId,
          paymentSource: paySource,
          createdBy: currentUser.name || 'Owner',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        await showAlert({ title: 'Gagal Membayar Gaji', message: data?.error || 'Terjadi kesalahan.', variant: 'error' });
        return;
      }
      setPayingTarget(null);
      await loadAll();
      if (data?.disabledRecurringSalaryCount > 0) {
        await showAlert({
          title: 'Gaji Dibayar & Tersinkron',
          message:
            'Gaji tercatat ke Biaya Operasional & template Biaya Berulang "Gaji Karyawan" otomatis dinonaktifkan agar tidak tercatat ganda.',
          variant: 'success',
        });
      }
      if (data?.payroll) setSlipTarget(data.payroll);
    } finally {
      setIsPaying(false);
    }
  };

  if (!isUnlocked) {
    return (
      <div className="p-4 sm:p-6 max-w-4xl mx-auto">
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-10 text-center">
          <div className="w-16 h-16 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-4">
            <Lock className="w-8 h-8" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-800 mb-2">
            Add-On Kelola Karyawan &amp; Payroll
          </h2>
          <p className="text-sm text-slate-600 max-w-xl mx-auto mb-6">
            Kelola seluruh staff toko (baik kasir maupun dapur/non-POS): absensi PIN &amp; sinkron shift kasir,
            catatan kasbon, hingga hitung gaji &amp; slip gaji otomatis ke Laporan Laba Rugi.
          </p>
          <button
            onClick={() => setShowUpgradeModal(true)}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-emerald-600 text-white font-bold text-sm hover:bg-emerald-700 transition-colors shadow-sm"
          >
            <Users className="w-4 h-4" />
            <span>Aktifkan Add-On Sekarang</span>
          </button>
        </div>

        <UpgradeModal
          isOpen={showUpgradeModal}
          onClose={() => setShowUpgradeModal(false)}
          featureCode="employee_management"
          featureTitle="Kelola Karyawan, Absensi & Payroll"
          featureDescription="Master karyawan (tautan opsional ke akun kasir), absensi PIN/shift, kasbon, dan slip gaji otomatis ke Laba Rugi."
          featureBenefits={[
            'Data karyawan kasir & non-kasir (koki, kurir, pelayan)',
            'Absensi PIN & otomatis saat Buka/Tutup Shift kasir',
            'Catat kasbon yang otomatis memotong gaji bulanan',
            'Slip gaji WA/PDF & sinkron otomatis ke Biaya Operasional',
          ]}
          settings={settings}
          onUnlock={() => {
            const nextUnlocked = Array.from(new Set([...(settings.unlockedFeatures || []), 'employee_management']));
            onSaveSettings({ ...settings, unlockedFeatures: nextUnlocked });
            setShowUpgradeModal(false);
          }}
        />
      </div>
    );
  }

  return (
    <div className="w-full max-w-6xl min-w-0 mx-auto p-3 sm:p-6 space-y-4 sm:space-y-5 overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-800 flex items-center gap-2">
            <Users className="w-6 h-6 text-emerald-600" />
            <span>Karyawan &amp; Gaji</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isOwner
              ? 'Kelola data staff, absensi PIN/Shift, kasbon, dan payroll otomatis.'
              : 'Absen masuk/pulang dan cek slip gaji pribadi Anda.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={loadAll}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          {isOwner && (
            <button
              onClick={openAddEmployeeModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shadow-xs"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Karyawan</span>
            </button>
          )}
        </div>
      </div>

      {/* Sub-Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {[
          ...(isOwner ? [{ id: 'list' as const, label: 'Daftar Karyawan', icon: Users }] : []),
          { id: 'attendance' as const, label: 'Absensi', icon: CalendarCheck },
          ...(isOwner ? [{ id: 'advances' as const, label: 'Kasbon', icon: CreditCard }] : []),
          { id: 'payroll' as const, label: isOwner ? 'Payroll & Slip Gaji' : 'Slip Gaji Saya', icon: DollarSign },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveSubTab(tab.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                active ? 'bg-slate-900 text-white' : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DAFTAR KARYAWAN */}
      {activeSubTab === 'list' && isOwner && (
        <div className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
          <div className="w-full max-w-full overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[700px]">
              <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nama &amp; Jabatan</th>
                  <th className="px-4 py-3">Tautan Akun POS</th>
                  <th className="px-4 py-3">PIN Absen</th>
                  <th className="px-4 py-3">Skema Gaji</th>
                  <th className="px-4 py-3 text-right">Gaji Pokok</th>
                  <th className="px-4 py-3 text-right">Uang Harian</th>
                  <th className="px-4 py-3 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {employees.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      Belum ada data karyawan. Klik &quot;Tambah Karyawan&quot; untuk memulai.
                    </td>
                  </tr>
                ) : (
                  employees.map((emp) => {
                    const linkedUser = emp.userId ? storeUsers.find((u) => u.id === emp.userId) : null;
                    return (
                      <tr key={emp.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-800">{emp.name}</div>
                          <div className="text-[11px] text-slate-500">{emp.position} • {emp.phone || '-'}</div>
                        </td>
                        <td className="px-4 py-3">
                          {linkedUser ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                              <UserCheck className="w-3 h-3" />
                              {linkedUser.email || linkedUser.name}
                            </span>
                          ) : (
                            <span className="text-[11px] text-slate-400">Non-Login (Dapur/Staff)</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-700">{emp.pin || '-'}</td>
                        <td className="px-4 py-3 capitalize">{emp.salaryType === 'daily' ? 'Harian' : 'Bulanan'}</td>
                        <td className="px-4 py-3 text-right font-bold">{formatCurrency(emp.baseSalary)}</td>
                        <td className="px-4 py-3 text-right">{formatCurrency(emp.dailyAllowance)}</td>
                        <td className="px-4 py-3 text-center">
                          <div className="inline-flex items-center gap-1">
                            <button
                              onClick={() => openEditEmployeeModal(emp)}
                              className="p-1.5 text-slate-500 hover:text-indigo-600 rounded-lg"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteEmployee(emp.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: ABSENSI */}
      {activeSubTab === 'attendance' && (
        <div className="space-y-4 min-w-0">
          <form
            onSubmit={handlePinAttendance}
            className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                <KeyRound className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-sm text-slate-800">Absen Masuk / Pulang Cepat (PIN)</div>
                <div className="text-xs text-slate-500">
                  Masukkan PIN karyawan untuk mencatat Clock-In atau Clock-Out hari ini.
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="password"
                inputMode="numeric"
                required
                placeholder="PIN Karyawan"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono w-36"
              />
              <button
                type="submit"
                disabled={isSubmittingPin}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60"
              >
                {isSubmittingPin && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Absen Sekarang</span>
              </button>
            </div>
          </form>

          <div className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[600px]">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Masuk (Clock-In)</th>
                    <th className="px-4 py-3">Pulang (Clock-Out)</th>
                    <th className="px-4 py-3">Sumber</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {attendances.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                        Belum ada data absensi tercatat.
                      </td>
                    </tr>
                  ) : (
                    attendances.map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3 font-medium">{a.attendanceDate}</td>
                        <td className="px-4 py-3 font-bold text-slate-800">{a.employeeName || '-'}</td>
                        <td className="px-4 py-3 text-emerald-700">{a.clockIn ? formatDateTime(a.clockIn) : '-'}</td>
                        <td className="px-4 py-3 text-slate-600">{a.clockOut ? formatDateTime(a.clockOut) : 'Belum pulang'}</td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                            {a.source}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: KASBON */}
      {activeSubTab === 'advances' && isOwner && (
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-600">
              Catat kasbon karyawan. Kasbon berstatus UNPAID otomatis dipotong saat hitung gaji bulanan.
            </p>
            <button
              onClick={() => {
                setAdvEmployeeId(employees[0]?.id || '');
                setShowAdvanceModal(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Catat Kasbon</span>
            </button>
          </div>

          <div className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[640px]">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Tanggal</th>
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3">Sumber Dana</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Keterangan</th>
                    <th className="px-4 py-3 text-right">Nominal</th>
                    <th className="px-4 py-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {advances.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                        Belum ada catatan kasbon karyawan.
                      </td>
                    </tr>
                  ) : (
                    advances.map((adv) => (
                      <tr key={adv.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">{adv.advanceDate}</td>
                        <td className="px-4 py-3 font-bold text-slate-800">{adv.employeeName || '-'}</td>
                        <td className="px-4 py-3">{adv.paymentSource}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              adv.status === 'DEDUCTED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {adv.status === 'DEDUCTED' ? 'SUDAH DIPOTONG' : 'BELUM DIPOTONG'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{adv.note || '-'}</td>
                        <td className="px-4 py-3 text-right font-bold text-rose-700">{formatCurrency(adv.amount)}</td>
                        <td className="px-4 py-3 text-center">
                          {adv.status === 'UNPAID' && (
                            <button
                              onClick={() => handleDeleteAdvance(adv.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PAYROLL & SLIP GAJI */}
      {activeSubTab === 'payroll' && (
        <div className="space-y-4 min-w-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-slate-200">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
              <Wallet className="w-4 h-4 text-emerald-600" />
              <span>Periode Payroll</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="month"
                value={payrollMonth}
                onChange={(e) => setPayrollMonth(e.target.value)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
              />
              {isOwner && (
                <button
                  onClick={handleGeneratePayroll}
                  disabled={isGeneratingPayroll}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60"
                >
                  {isGeneratingPayroll && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Hitung Draf Gaji Bulan Ini</span>
                </button>
              )}
            </div>
          </div>

          <div className="w-full max-w-full min-w-0 bg-white rounded-2xl border border-slate-200 overflow-hidden">
            <div className="w-full max-w-full overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[700px]">
                <thead className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3">Karyawan</th>
                    <th className="px-4 py-3 text-center">Hadir</th>
                    <th className="px-4 py-3 text-right">Gaji Pokok</th>
                    <th className="px-4 py-3 text-right">Tunjangan</th>
                    <th className="px-4 py-3 text-right">Pot. Kasbon</th>
                    <th className="px-4 py-3 text-right">Gaji Bersih</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {visiblePayrolls.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-slate-400">
                        {isOwner
                          ? 'Belum ada data gaji untuk periode ini. Klik "Hitung Draf Gaji Bulan Ini".'
                          : 'Belum ada slip gaji yang tertaut dengan akun Anda pada periode ini.'}
                      </td>
                    </tr>
                  ) : (
                    visiblePayrolls.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-800">{p.employeeName || '-'}</div>
                          <div className="text-[11px] text-slate-500">{p.employeePosition || '-'}</div>
                        </td>
                        <td className="px-4 py-3 text-center font-semibold">{p.daysPresent} hr</td>
                        <td className="px-4 py-3 text-right">{formatCurrency(p.baseSalary)}</td>
                        <td className="px-4 py-3 text-right">{formatCurrency(p.allowanceTotal)}</td>
                        <td className="px-4 py-3 text-right text-rose-700">-{formatCurrency(p.advanceDeduction)}</td>
                        <td className="px-4 py-3 text-right font-extrabold text-emerald-700">{formatCurrency(p.netSalary)}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              p.status === 'PAID'
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {p.status === 'PAID' ? 'LUNAS' : 'DRAFT'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            {isOwner && p.status === 'DRAFT' && (
                              <button
                                onClick={() => setPayingTarget(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700"
                              >
                                <BadgeCheck className="w-3.5 h-3.5" />
                                <span>Bayar</span>
                              </button>
                            )}
                            <button
                              onClick={() => setSlipTarget(p)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-semibold hover:bg-slate-200"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Slip</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL TAMBAH / EDIT KARYAWAN */}
      {showEmpModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleSaveEmployee} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-3.5 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-800">
                {editingEmp ? 'Edit Data Karyawan' : 'Tambah Karyawan Baru'}
              </h3>
              <button type="button" onClick={() => setShowEmpModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Tautkan ke Akun Login Kasir/Tim (Opsional)
              </label>
              <select
                value={empUserId}
                onChange={(e) => handleSelectLinkedUser(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              >
                <option value="">— Tidak ditautkan (Staff Dapur / Non-Login) —</option>
                {storeUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role}) — {u.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Jabatan</label>
                <input
                  type="text"
                  value={empPosition}
                  onChange={(e) => setEmpPosition(e.target.value)}
                  placeholder="Kasir / Koki / Pelayan"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">No. WhatsApp</label>
                <input
                  type="text"
                  placeholder="0812..."
                  value={empPhone}
                  onChange={(e) => setEmpPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">PIN Absensi</label>
                <input
                  type="text"
                  placeholder="Misal: 1122"
                  value={empPin}
                  onChange={(e) => setEmpPin(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Skema Gaji Pokok</label>
              <select
                value={empSalaryType}
                onChange={(e) => setEmpSalaryType(e.target.value as 'monthly' | 'daily')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                <option value="monthly">Bulanan (Tetap per Bulan)</option>
                <option value="daily">Harian (Dikali Jumlah Hari Hadir)</option>
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  {empSalaryType === 'daily' ? 'Gaji / Hari (Rp)' : 'Gaji Pokok / Bln (Rp)'}
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={empBaseSalary}
                  onChange={(e) => setEmpBaseSalary(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Uang Makan / Hari (Rp)</label>
                <input
                  type="number"
                  min={0}
                  value={empDailyAllowance}
                  onChange={(e) => setEmpDailyAllowance(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowEmpModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingEmp}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60"
              >
                {isSavingEmp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Karyawan</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL CATAT KASBON */}
      {showAdvanceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handleAddAdvance} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-800">Catat Kasbon Karyawan</h3>
              <button type="button" onClick={() => setShowAdvanceModal(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Pilih Karyawan</label>
              <select
                required
                value={advEmployeeId}
                onChange={(e) => setAdvEmployeeId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                <option value="">-- Pilih Karyawan --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>{emp.name} ({emp.position})</option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  min={1}
                  required
                  value={advAmount}
                  onChange={(e) => setAdvAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Sumber Dana</label>
                <select
                  value={advSource}
                  onChange={(e) => setAdvSource(e.target.value as 'Transfer/Bank' | 'Laci Kasir')}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                >
                  <option value="Transfer/Bank">Transfer/Bank</option>
                  <option value="Laci Kasir">Laci Kasir</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Keterangan</label>
              <input
                type="text"
                placeholder="Misal: Keperluan mendadak"
                value={advNote}
                onChange={(e) => setAdvNote(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAdvanceModal(false)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">
                Batal
              </button>
              <button
                type="submit"
                disabled={isSavingAdv}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 disabled:opacity-60"
              >
                {isSavingAdv && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Simpan Kasbon</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL BAYAR GAJI */}
      {payingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={handlePayPayroll} className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-800">Konfirmasi Pembayaran Gaji</h3>
              <button type="button" onClick={() => setPayingTarget(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
              <div>Karyawan: <span className="font-bold">{payingTarget.employeeName}</span></div>
              <div>Periode: <span className="font-bold">{payingTarget.periodMonth}</span></div>
              <div>Total Gaji Bersih: <span className="font-extrabold text-emerald-700 text-sm">{formatCurrency(payingTarget.netSalary)}</span></div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Sumber Dana Pembayaran</label>
              <select
                value={paySource}
                onChange={(e) => setPaySource(e.target.value as 'Transfer/Bank' | 'Laci Kasir')}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              >
                <option value="Transfer/Bank">Transfer / Bank</option>
                <option value="Laci Kasir">Laci Kasir (potong shift aktif)</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setPayingTarget(null)} className="px-4 py-2 rounded-xl text-xs font-bold text-slate-600 hover:bg-slate-100">
                Batal
              </button>
              <button
                type="submit"
                disabled={isPaying}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 disabled:opacity-60"
              >
                {isPaying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Bayar &amp; Catat ke Biaya</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL SLIP GAJI */}
      <PayrollSlipModal payroll={slipTarget} settings={settings} onClose={() => setSlipTarget(null)} />
    </div>
  );
};
