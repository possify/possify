import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { mapReservationRow } from '@/lib/reservationUtils';

/**
 * GET /api/reservations/status?bookingCode=...
 * Mengecek status reservasi & memverifikasi pembayaran DP / Pre-Order ke Midtrans bila masih pending.
 */
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const bookingCode = (searchParams.get('bookingCode') || '').trim();

  if (!bookingCode) {
    return NextResponse.json({ error: 'bookingCode wajib disertakan.' }, { status: 400 });
  }

  const { data: row, error } = await supabase
    .from('table_reservations')
    .select('*')
    .eq('booking_code', bookingCode)
    .maybeSingle();

  if (error || !row) {
    return NextResponse.json({ error: 'Reservasi tidak ditemukan.' }, { status: 404 });
  }

  let currentRow = row;

  // Verifikasi aktif ke Midtrans jika DP / Pre-Order masih pending
  if (Number(row.deposit_amount || 0) > 0 && row.deposit_payment_status === 'pending') {
    try {
      const { data: storeData } = await supabase
        .from('store_settings')
        .select('midtrans_server_key, midtrans_is_production')
        .eq('store_id', row.store_id)
        .maybeSingle();

      const serverKey = (storeData?.midtrans_server_key || '').trim();
      const isProduction = Boolean(storeData?.midtrans_is_production);

      if (serverKey) {
        const statusBase = isProduction
          ? 'https://api.midtrans.com/v2'
          : 'https://api.sandbox.midtrans.com/v2';
        const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;

        const midRes = await fetch(`${statusBase}/${encodeURIComponent(bookingCode)}/status`, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            Authorization: authHeader,
          },
          cache: 'no-store',
        });

        if (midRes.ok) {
          const midData = await midRes.json().catch(() => ({}));
          const trxStatus = String(midData?.transaction_status || '').toLowerCase();
          const fraudStatus = String(midData?.fraud_status || '').toLowerCase();

          let nextDepStatus = row.deposit_payment_status;
          let nextRsvStatus = row.status;

          if (
            trxStatus === 'settlement' ||
            (trxStatus === 'capture' && fraudStatus !== 'challenge')
          ) {
            nextDepStatus = 'paid';
            if (row.status === 'PENDING') {
              nextRsvStatus = 'CONFIRMED';
            }
          } else if (trxStatus === 'expire' || trxStatus === 'cancel' || trxStatus === 'deny') {
            nextDepStatus = 'failed';
          }

          if (nextDepStatus !== row.deposit_payment_status || nextRsvStatus !== row.status) {
            const { data: updated } = await supabase
              .from('table_reservations')
              .update({
                deposit_payment_status: nextDepStatus,
                status: nextRsvStatus,
                updated_at: new Date().toISOString(),
              })
              .eq('id', row.id)
              .select('*')
              .single();

            if (updated) {
              currentRow = updated;
            }
          }
        }
      }
    } catch {
      // ignore Midtrans lookup error
    }
  }

  return NextResponse.json({ reservation: mapReservationRow(currentRow) });
}
