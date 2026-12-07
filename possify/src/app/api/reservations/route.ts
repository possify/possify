import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { createKitchenOrderIfUnlocked } from '@/lib/kitchenAuth';
import { requireStoreSession } from '@/lib/authSession';
import {
  DEFAULT_RESERVATION_TABLES,
  hasTimeOverlap,
  isMissingReservationsTableError,
  mapReservationRow,
  resolveStoreReservationConfig,
} from '@/lib/reservationUtils';
import { getBestAutoPromoForProduct } from '@/lib/promoUtils';
import { getActiveStorePromotions, incrementPromotionsUsage } from '@/lib/promoServer';
import type { ReservationPreOrderItem, ReservationStatus } from '@/types/pos';

/**
 * GET /api/reservations?storeId=...&date=YYYY-MM-DD (opsional)
 * Mengambil daftar reservasi toko untuk Panel Reservasi & Denah Meja Kasir.
 */
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();
  const dateFilter = (searchParams.get('date') || '').trim();

  if (!storeId) {
    return NextResponse.json({ error: 'storeId wajib disertakan.' }, { status: 400 });
  }

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  let query = supabase
    .from('table_reservations')
    .select('*')
    .eq('store_id', storeId)
    .order('reservation_date', { ascending: true })
    .order('reservation_time', { ascending: true })
    .limit(150);

  if (dateFilter) {
    query = query.eq('reservation_date', dateFilter);
  }

  const { data, error } = await query;

  if (error) {
    if (isMissingReservationsTableError(error.message)) {
      return NextResponse.json({ orders: [], reservations: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const reservations = (data || []).map(mapReservationRow);
  return NextResponse.json({ reservations });
}

/**
 * POST /api/reservations
 * Membuat reservasi baru (dari halaman publik /booking atau input manual kasir) dengan cek bentrok slot & opsional Midtrans DP / Pre-Order.
 */
export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const source: 'ONLINE' | 'MANUAL' = body.source === 'MANUAL' ? 'MANUAL' : 'ONLINE';
    const customerName = typeof body.customerName === 'string' ? body.customerName.trim() : '';
    const customerPhone = typeof body.customerPhone === 'string' ? body.customerPhone.trim() : '';
    const partySize = Math.max(1, Math.min(50, Math.floor(Number(body.partySize) || 2)));
    const tableId = typeof body.tableId === 'string' ? body.tableId.trim() : '';
    const reservationDate = typeof body.reservationDate === 'string' ? body.reservationDate.trim() : '';
    const reservationTime = typeof body.reservationTime === 'string' ? body.reservationTime.trim() : '';
    const cookTiming: 'on_arrival' | 'on_time' =
      body.cookTiming === 'on_time' ? 'on_time' : 'on_arrival';
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    const payOption: 'dp' | 'full' | 'none' =
      body.payOption === 'full' ? 'full' : body.payOption === 'none' ? 'none' : 'dp';
    const rawPreOrderItems: Array<{ productId: string; quantity: number }> = Array.isArray(
      body.preOrderItems
    )
      ? body.preOrderItems
      : [];

    if (!storeId || !customerName || !customerPhone || !tableId || !reservationDate || !reservationTime) {
      return NextResponse.json(
        { error: 'Nama, No. WA, meja, tanggal, dan jam reservasi wajib diisi.' },
        { status: 400 }
      );
    }

    const { data: storeData } = await supabase
      .from('store_settings')
      .select('*')
      .eq('store_id', storeId)
      .maybeSingle();

    const config = await resolveStoreReservationConfig(storeId, storeData || null);

    if (source === 'ONLINE' && !config.isEnabled) {
      return NextResponse.json(
        { error: 'Layanan Reservasi Meja belum aktif di toko ini.' },
        { status: 403 }
      );
    }

    const durationMinutes = config.durationMinutes;
    const matchedTable =
      config.tables.find((t) => t.id === tableId) ||
      DEFAULT_RESERVATION_TABLES.find((t) => t.id === tableId);
    const tableName =
      typeof body.tableName === 'string' && body.tableName.trim()
        ? body.tableName.trim()
        : matchedTable?.name || `Meja ${tableId}`;

    // Cek bentrok jadwal di meja yang sama pada tanggal yang sama
    const { data: existingSlots, error: slotErr } = await supabase
      .from('table_reservations')
      .select('id, booking_code, reservation_time, duration_minutes, status')
      .eq('store_id', storeId)
      .eq('table_id', tableId)
      .eq('reservation_date', reservationDate)
      .in('status', ['PENDING', 'CONFIRMED', 'SEATED']);

    if (slotErr) {
      if (isMissingReservationsTableError(slotErr.message)) {
        return NextResponse.json(
          {
            error:
              'Tabel table_reservations belum dibuat di Supabase. Minta Owner menjalankan SQL migrasi 20261201040000_add_table_reservations.sql terlebih dahulu.',
            pendingMigration: true,
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: slotErr.message }, { status: 500 });
    }

    const conflict = (existingSlots || []).find((slot: any) =>
      hasTimeOverlap(
        reservationTime,
        durationMinutes,
        String(slot.reservation_time),
        Number(slot.duration_minutes || durationMinutes)
      )
    );

    if (conflict) {
      return NextResponse.json(
        {
          error: `${tableName} sudah dipesan pada sekitar jam ${conflict.reservation_time}. Silakan pilih meja atau jam lain.`,
        },
        { status: 409 }
      );
    }

    // Normalisasi Pre-Order Menu dari tabel products + terapkan promo menu otomatis jika aktif
    const preOrderItems: ReservationPreOrderItem[] = [];
    let preOrderTotal = 0;
    const appliedPromoIds: string[] = [];

    if (rawPreOrderItems.length > 0 && (source === 'MANUAL' || config.allowPreOrder)) {
      const productIds = rawPreOrderItems.map((i) => i.productId).filter(Boolean);
      const [{ data: dbProducts }, promoData] = await Promise.all([
        supabase
          .from('products')
          .select('id, name, category, sell_price')
          .eq('store_id', storeId)
          .in('id', productIds),
        getActiveStorePromotions(storeId, storeData || null),
      ]);

      const prodMap = new Map((dbProducts || []).map((p: any) => [p.id, p]));
      for (const reqItem of rawPreOrderItems) {
        const qty = Math.max(0, Math.floor(Number(reqItem.quantity) || 0));
        if (qty <= 0) continue;
        const prod = prodMap.get(reqItem.productId);
        if (!prod) continue;
        const basePrice = Number(prod.sell_price || 0);
        const autoPromo = getBestAutoPromoForProduct(promoData.promotions, {
          id: prod.id,
          category: prod.category || 'Umum',
          sellPrice: basePrice,
        });
        const sellPrice = autoPromo ? autoPromo.finalUnitPrice : basePrice;
        if (autoPromo) {
          appliedPromoIds.push(autoPromo.promo.id);
        }
        const subtotal = sellPrice * qty;
        preOrderTotal += subtotal;
        preOrderItems.push({
          productId: prod.id,
          productName: prod.name,
          category: prod.category || 'Umum',
          quantity: qty,
          sellPrice,
          subtotal,
        });
      }
      if (appliedPromoIds.length > 0) {
        await incrementPromotionsUsage(storeId, appliedPromoIds);
      }
    }

    const bookingCode = `RSV-${Date.now().toString().slice(-5)}${Math.floor(10 + Math.random() * 89)}`;

    const serverKey = (storeData?.midtrans_server_key || '').trim();
    const clientKey = (storeData?.midtrans_client_key || '').trim();
    const isProduction = Boolean(storeData?.midtrans_is_production);
    const hasOnlineMidtrans = Boolean(
      storeData?.enable_table_online_payment && serverKey && clientKey
    );

    // Hitung nominal DP / Lunas Pre-Order di sisi server
    let depositAmount = 0;
    let isPreOrderFullyPaid = false;

    if (source === 'MANUAL') {
      depositAmount = Math.max(0, Number(body.depositAmount || 0));
      isPreOrderFullyPaid = preOrderTotal > 0 && depositAmount >= preOrderTotal;
    } else if (hasOnlineMidtrans) {
      if (preOrderTotal > 0 && payOption === 'full') {
        depositAmount = preOrderTotal;
        isPreOrderFullyPaid = true;
      } else if (config.requireDp && config.dpAmount > 0) {
        depositAmount =
          preOrderTotal > 0 ? Math.min(config.dpAmount, preOrderTotal) : config.dpAmount;
        isPreOrderFullyPaid = preOrderTotal > 0 && depositAmount >= preOrderTotal;
      }
    }

    let snapToken: string | null = null;
    if (source === 'ONLINE' && depositAmount > 0 && hasOnlineMidtrans) {
      const origin =
        request.headers.get('origin') ||
        (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : 'http://localhost:3000');

      const snapEndpoint = isProduction
        ? 'https://app.midtrans.com/snap/v1/transactions'
        : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

      const snapPayload = {
        transaction_details: {
          order_id: bookingCode,
          gross_amount: Math.round(depositAmount),
        },
        item_details: [
          {
            id: `BOOKING-${tableId}`,
            price: Math.round(depositAmount),
            quantity: 1,
            name: (
              isPreOrderFullyPaid
                ? `Pre-Order Lunas ${tableName} (${reservationDate})`
                : `DP Reservasi ${tableName} (${reservationDate})`
            ).slice(0, 50),
          },
        ],
        customer_details: {
          first_name: customerName,
          phone: customerPhone,
        },
        callbacks: {
          finish: `${origin}/booking?storeId=${encodeURIComponent(storeId)}&bookingCode=${encodeURIComponent(bookingCode)}`,
        },
      };

      const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;
      const snapRes = await fetch(snapEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          Authorization: authHeader,
        },
        body: JSON.stringify(snapPayload),
      });

      const snapData = await snapRes.json().catch(() => ({}));
      if (!snapRes.ok || !snapData?.token) {
        return NextResponse.json(
          {
            error:
              snapData?.error_messages?.[0] ||
              'Gagal membuat transaksi DP reservasi ke Midtrans toko.',
          },
          { status: 502 }
        );
      }
      snapToken = snapData.token;
    }

    const initialDepositStatus =
      source === 'MANUAL'
        ? depositAmount > 0
          ? 'paid'
          : 'none'
        : depositAmount > 0 && snapToken
        ? 'pending'
        : 'none';

    const initialStatus: ReservationStatus = source === 'MANUAL' ? 'CONFIRMED' : 'PENDING';

    const { data: inserted, error: insertErr } = await supabase
      .from('table_reservations')
      .insert({
        store_id: storeId,
        booking_code: bookingCode,
        customer_name: customerName,
        customer_phone: customerPhone,
        party_size: partySize,
        table_id: tableId,
        table_name: tableName,
        reservation_date: reservationDate,
        reservation_time: reservationTime,
        duration_minutes: durationMinutes,
        cook_timing: cookTiming,
        pre_order_items: preOrderItems,
        pre_order_total: preOrderTotal,
        deposit_amount: depositAmount,
        deposit_payment_status: initialDepositStatus,
        is_pre_order_fully_paid: isPreOrderFullyPaid,
        midtrans_snap_token: snapToken,
        status: initialStatus,
        note: note || null,
        source,
      })
      .select('*')
      .single();

    if (insertErr) {
      return NextResponse.json({ error: insertErr.message }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      reservation: mapReservationRow(inserted),
      snapToken,
      clientKey: snapToken ? clientKey : null,
      isProduction,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal membuat reservasi.' },
      { status: 500 }
    );
  }
}

/**
 * PATCH /api/reservations
 * Memperbarui status reservasi (`CONFIRMED`, `SEATED` / Check-In, `COMPLETED`, `NO_SHOW`, `CANCELLED`).
 * Saat `SEATED` (Check-In) dan memiliki Pre-Order, otomatis meneruskan tiket Pre-Order ke KDS!
 */
export async function PATCH(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const reservationId = typeof body.reservationId === 'string' ? body.reservationId.trim() : '';
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const nextStatus = typeof body.status === 'string'
      ? (body.status.trim().toUpperCase() as ReservationStatus)
      : '';

    if (
      !reservationId ||
      !storeId ||
      !['PENDING', 'CONFIRMED', 'SEATED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'].includes(nextStatus)
    ) {
      return NextResponse.json(
        { error: 'reservationId, storeId, dan status valid wajib disertakan.' },
        { status: 400 }
      );
    }

    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;

    const { data: existing, error: fetchErr } = await supabase
      .from('table_reservations')
      .select('*')
      .eq('id', reservationId)
      .eq('store_id', storeId)
      .maybeSingle();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: 'Data reservasi tidak ditemukan.' }, { status: 404 });
    }

    const { data: updated, error: updateErr } = await supabase
      .from('table_reservations')
      .update({
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq('id', reservationId)
      .eq('store_id', storeId)
      .select('*')
      .single();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    // Jika baru saja Check-In (SEATED) & memiliki Pre-Order Menu -> kirim otomatis ke Layar Dapur (KDS)
    const shouldDispatchKds =
      nextStatus === 'SEATED' &&
      existing.status !== 'SEATED' &&
      Array.isArray(existing.pre_order_items) &&
      existing.pre_order_items.length > 0;

    if (shouldDispatchKds) {
      await createKitchenOrderIfUnlocked({
        storeId,
        orderNumber: existing.booking_code,
        source: 'QR_ORDER',
        tableName: existing.table_name || `Meja ${existing.table_id}`,
        customerName: `${existing.customer_name} (${existing.party_size} Org)`,
        note: `[PRE-ORDER RESERVASI • CHECK-IN]${existing.note ? ` ${existing.note}` : ''}`,
        items: existing.pre_order_items.map((it: any) => ({
          productId: String(it.productId || ''),
          productName: String(it.productName || 'Menu'),
          category: typeof it.category === 'string' ? it.category : 'Umum',
          quantity: Number(it.quantity || 1),
        })),
      }).catch(() => {});
    }

    return NextResponse.json({
      ok: true,
      reservation: mapReservationRow(updated),
      dispatchedToKds: shouldDispatchKds,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memperbarui status reservasi.' },
      { status: 500 }
    );
  }
}
