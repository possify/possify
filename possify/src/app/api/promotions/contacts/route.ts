import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

export interface PromoCustomerContact {
  id: string;
  name: string;
  phone: string;
  source: 'delivery' | 'reservation';
  lastOrderAt: string;
  totalOrders: number;
}

function normalizePhoneKey(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('62')) return `0${digits.slice(2)}`;
  if (digits.startsWith('8')) return `0${digits}`;
  return digits;
}

/**
 * GET /api/promotions/contacts?storeId=...
 * Merangkum daftar nama & nomor WA pelanggan unik dari riwayat Pesan Antar (table_orders) & Reservasi (table_reservations).
 */
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();
  const auth = await requireStoreSession(storeId, { ownerOnly: true });
  if (auth.response) return auth.response;
  if (!storeId) {
    return NextResponse.json({ error: 'storeId wajib disertakan.' }, { status: 400 });
  }

  const contactMap = new Map<string, PromoCustomerContact>();

  const upsertContact = (
    rawName: string | null | undefined,
    rawPhone: string | null | undefined,
    source: 'delivery' | 'reservation',
    createdAt: string | null | undefined
  ) => {
    const key = normalizePhoneKey(rawPhone || '');
    if (!key || key.length < 8) return;
    const cleanName = String(rawName || '').trim() || 'Pelanggan';
    const cleanPhone = String(rawPhone || '').trim();
    const ts = createdAt || new Date().toISOString();

    const existing = contactMap.get(key);
    if (!existing) {
      contactMap.set(key, {
        id: `wa-${key}`,
        name: cleanName,
        phone: cleanPhone,
        source,
        lastOrderAt: ts,
        totalOrders: 1,
      });
    } else {
      existing.totalOrders += 1;
      if (new Date(ts).getTime() > new Date(existing.lastOrderAt).getTime()) {
        existing.lastOrderAt = ts;
        if (cleanName && cleanName !== 'Pelanggan') {
          existing.name = cleanName;
        }
      }
    }
  };

  // 1. Ambil pelanggan dari table_orders (fokus yang punya customer_phone)
  try {
    const { data: orderRows, error: ordErr } = await supabase
      .from('table_orders')
      .select('customer_name, customer_phone, created_at')
      .eq('store_id', storeId)
      .not('customer_phone', 'is', null)
      .order('created_at', { ascending: false })
      .limit(300);

    if (!ordErr && Array.isArray(orderRows)) {
      for (const row of orderRows) {
        upsertContact(row.customer_name, row.customer_phone, 'delivery', row.created_at);
      }
    }
  } catch {
    // Abaikan bila kolom customer_phone belum ada
  }

  // 2. Ambil pelanggan dari table_reservations
  try {
    const { data: rsvRows, error: rsvErr } = await supabase
      .from('table_reservations')
      .select('customer_name, customer_phone, created_at')
      .eq('store_id', storeId)
      .order('created_at', { ascending: false })
      .limit(300);

    if (!rsvErr && Array.isArray(rsvRows)) {
      for (const row of rsvRows) {
        upsertContact(row.customer_name, row.customer_phone, 'reservation', row.created_at);
      }
    }
  } catch {
    // Abaikan bila tabel table_reservations belum dimigrasi
  }

  const contacts = Array.from(contactMap.values()).sort(
    (a, b) => new Date(b.lastOrderAt).getTime() - new Date(a.lastOrderAt).getTime()
  );

  return NextResponse.json({ contacts });
}
