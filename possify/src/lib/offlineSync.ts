import type {
  CashierShift,
  CashMovement,
  Employee,
  EmployeeAdvance,
  EmployeeAttendance,
  OperationalExpense,
} from '../types/pos';

export type OfflineOpType =
  | 'OPEN_SHIFT'
  | 'CLOSE_SHIFT'
  | 'ADD_MOVEMENT'
  | 'ADD_EXPENSE'
  | 'PIN_ATTENDANCE'
  | 'ADD_ADVANCE';

export interface OfflineOpItem {
  id: string;
  type: OfflineOpType;
  tempId?: string;
  payload: Record<string, any>;
  createdAt: string;
}

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown) {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

// ============================================================
// CACHE HELPERS (FINANCE & EMPLOYEES)
// ============================================================

export function loadFinanceCache(storeId: string): {
  shifts: CashierShift[];
  movements: CashMovement[];
  expenses: OperationalExpense[];
} {
  return {
    shifts: safeReadJson<CashierShift[]>(`centpos_shifts_${storeId}`, []),
    movements: safeReadJson<CashMovement[]>(`centpos_movements_${storeId}`, []),
    expenses: safeReadJson<OperationalExpense[]>(`centpos_expenses_${storeId}`, []),
  };
}

export function saveFinanceCache(
  storeId: string,
  data: Partial<{
    shifts: CashierShift[];
    movements: CashMovement[];
    expenses: OperationalExpense[];
  }>
) {
  if (data.shifts) safeWriteJson(`centpos_shifts_${storeId}`, data.shifts.slice(0, 50));
  if (data.movements) safeWriteJson(`centpos_movements_${storeId}`, data.movements.slice(0, 100));
  if (data.expenses) safeWriteJson(`centpos_expenses_${storeId}`, data.expenses.slice(0, 100));
}

export function loadEmployeeCache(storeId: string): {
  employees: Employee[];
  attendances: EmployeeAttendance[];
  advances: EmployeeAdvance[];
} {
  return {
    employees: safeReadJson<Employee[]>(`centpos_employees_${storeId}`, []),
    attendances: safeReadJson<EmployeeAttendance[]>(`centpos_attendances_${storeId}`, []),
    advances: safeReadJson<EmployeeAdvance[]>(`centpos_advances_${storeId}`, []),
  };
}

export function saveEmployeeCache(
  storeId: string,
  data: Partial<{
    employees: Employee[];
    attendances: EmployeeAttendance[];
    advances: EmployeeAdvance[];
  }>
) {
  if (data.employees) safeWriteJson(`centpos_employees_${storeId}`, data.employees);
  if (data.attendances) safeWriteJson(`centpos_attendances_${storeId}`, data.attendances.slice(0, 100));
  if (data.advances) safeWriteJson(`centpos_advances_${storeId}`, data.advances.slice(0, 100));
}

// ============================================================
// OFFLINE OPERATIONS QUEUE (FIFO) & TEMP ID MAPPING
// ============================================================

export function getOfflineOpsQueue(storeId: string): OfflineOpItem[] {
  return safeReadJson<OfflineOpItem[]>(`centpos_offline_ops_queue_${storeId}`, []);
}

export function saveOfflineOpsQueue(storeId: string, queue: OfflineOpItem[]) {
  safeWriteJson(`centpos_offline_ops_queue_${storeId}`, queue);
}

export function enqueueOfflineOp(
  storeId: string,
  op: Omit<OfflineOpItem, 'id' | 'createdAt'>
): OfflineOpItem[] {
  const queue = getOfflineOpsQueue(storeId);
  const next: OfflineOpItem[] = [
    ...queue,
    {
      ...op,
      id: `op-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      createdAt: new Date().toISOString(),
    },
  ];
  saveOfflineOpsQueue(storeId, next);
  return next;
}

export function getShiftIdMap(storeId: string): Record<string, string> {
  return safeReadJson<Record<string, string>>(`centpos_shift_id_map_${storeId}`, {});
}

export function saveShiftIdMap(storeId: string, map: Record<string, string>) {
  safeWriteJson(`centpos_shift_id_map_${storeId}`, map);
}

export function resolveShiftId(storeId: string, shiftId?: string | null): string | undefined {
  if (!shiftId) return undefined;
  const map = getShiftIdMap(storeId);
  return map[shiftId] || shiftId;
}

export async function syncOfflineOpsQueue(storeId: string): Promise<{
  syncedCount: number;
  remainingCount: number;
}> {
  const queue = getOfflineOpsQueue(storeId);
  if (queue.length === 0) {
    return { syncedCount: 0, remainingCount: 0 };
  }

  const shiftIdMap = getShiftIdMap(storeId);
  const remaining: OfflineOpItem[] = [];
  let syncedCount = 0;
  let networkStopped = false;

  for (let i = 0; i < queue.length; i++) {
    const item = queue[i];
    if (networkStopped) {
      remaining.push(item);
      continue;
    }

    try {
      let endpoint = '';
      let method: 'POST' | 'PATCH' = 'POST';
      const payload = { ...item.payload };

      if (item.type === 'OPEN_SHIFT') {
        endpoint = '/api/finance/shifts';
        method = 'POST';
      } else if (item.type === 'CLOSE_SHIFT') {
        endpoint = '/api/finance/shifts';
        method = 'PATCH';
        if (payload.id && shiftIdMap[payload.id]) {
          payload.id = shiftIdMap[payload.id];
        }
      } else if (item.type === 'ADD_MOVEMENT') {
        endpoint = '/api/finance/movements';
        method = 'POST';
        if (payload.shiftId && shiftIdMap[payload.shiftId]) {
          payload.shiftId = shiftIdMap[payload.shiftId];
        }
      } else if (item.type === 'ADD_EXPENSE') {
        endpoint = '/api/finance/expenses';
        method = 'POST';
      } else if (item.type === 'PIN_ATTENDANCE') {
        endpoint = '/api/employees/attendance';
        method = 'POST';
      } else if (item.type === 'ADD_ADVANCE') {
        endpoint = '/api/employees/advances';
        method = 'POST';
      }

      if (!endpoint) continue;

      const res = await fetch(endpoint, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        if (item.type === 'OPEN_SHIFT' && item.tempId && data?.shift?.id) {
          shiftIdMap[item.tempId] = data.shift.id;
          saveShiftIdMap(storeId, shiftIdMap);
        }
        syncedCount += 1;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 401) {
        // Konflik atau validasi (misal 409 shift sudah open di device lain): lewati agar antrean tidak macet
        console.warn(`Offline op skipped (${res.status}):`, item.type);
      } else {
        // 401 atau 5xx: hentikan sementara & simpan sisa antrean
        networkStopped = true;
        remaining.push(item);
      }
    } catch {
      networkStopped = true;
      remaining.push(item);
    }
  }

  saveOfflineOpsQueue(storeId, remaining);
  return { syncedCount, remainingCount: remaining.length };
}
