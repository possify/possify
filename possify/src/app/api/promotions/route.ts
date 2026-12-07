import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { isMissingPromotionsTableError, mapPromoRow } from '@/lib/promoUtils';
import { incrementPromotionsUsage } from '@/lib/promoServer';
import { requireStoreSession } from '@/lib/authSession';

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();
  if (!storeId) {
    return NextResponse.json({ error: 'storeId wajib disertakan.' }, { status: 400 });
  }

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  const { data, error } = await supabase
    .from('store_promotions')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) {
    if (isMissingPromotionsTableError(error.message)) {
      return NextResponse.json({ promotions: [], pendingMigration: true });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({
    promotions: (data || []).map(mapPromoRow),
    pendingMigration: false,
  });
}

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = String(body.storeId || request.headers.get('x-store-id') || '').trim();
    const auth = await requireStoreSession(storeId, { ownerOnly: true });
    if (auth.response) return auth.response;
    const title = String(body.title || '').trim();
    if (!storeId || !title) {
      return NextResponse.json(
        { error: 'storeId dan judul promo wajib diisi.' },
        { status: 400 }
      );
    }

    const mode = body.mode === 'voucher' || body.mode === 'new_menu' ? body.mode : 'auto';
    const voucherCode =
      mode === 'voucher'
        ? String(body.voucherCode || '')
            .trim()
            .toUpperCase()
            .replace(/\s+/g, '')
        : '';

    if (mode === 'voucher' && !voucherCode) {
      return NextResponse.json(
        { error: 'Kode voucher wajib diisi untuk promo tipe Voucher.' },
        { status: 400 }
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    const payload = {
      store_id: storeId,
      title,
      description: String(body.description || '').trim(),
      mode,
      theme: ['ramadhan', 'new_menu', 'flash', 'happy_hour'].includes(body.theme)
        ? body.theme
        : 'ramadhan',
      voucher_code: voucherCode,
      discount_type: body.discountType === 'fixed' ? 'fixed' : 'percent',
      discount_value: Math.max(1, Number(body.discountValue || 10)),
      max_discount: Math.max(0, Number(body.maxDiscount || 0)),
      min_order: Math.max(0, Number(body.minOrder || 0)),
      target_scope:
        body.targetScope === 'category' || body.targetScope === 'product'
          ? body.targetScope
          : 'all',
      target_value: String(body.targetValue || '').trim(),
      badge_label: String(body.badgeLabel || 'PROMO').trim().slice(0, 24),
      show_banner: body.showBanner === undefined ? true : Boolean(body.showBanner),
      start_date: String(body.startDate || today).trim(),
      end_date: String(body.endDate || today).trim(),
      quota:
        body.quota === null || body.quota === undefined || body.quota === ''
          ? null
          : Math.max(1, Math.floor(Number(body.quota) || 1)),
      used_count: 0,
      is_active: body.isActive === undefined ? true : Boolean(body.isActive),
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('store_promotions')
      .insert(payload)
      .select('*')
      .single();

    if (error) {
      if (isMissingPromotionsTableError(error.message)) {
        return NextResponse.json(
          {
            error:
              'Tabel store_promotions belum dibuat di Supabase. Jalankan SQL migrasi terlebih dahulu.',
            pendingMigration: true,
          },
          { status: 503 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, promotion: mapPromoRow(data) });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Gagal membuat promo baru.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = String(body.storeId || request.headers.get('x-store-id') || '').trim();

    if (body.action === 'increment_usage' && storeId && Array.isArray(body.promoIds)) {
      const auth = await requireStoreSession(storeId);
      if (auth.response) return auth.response;
      await incrementPromotionsUsage(storeId, body.promoIds);
      return NextResponse.json({ ok: true });
    }

    const auth = await requireStoreSession(storeId, { ownerOnly: true });
    if (auth.response) return auth.response;

    const id = String(body.id || '').trim();
    if (!id || !storeId) {
      return NextResponse.json({ error: 'id dan storeId wajib disertakan.' }, { status: 400 });
    }

    const updateFields: Record<string, any> = {
      updated_at: new Date().toISOString(),
    };
    if (typeof body.isActive === 'boolean') updateFields.is_active = body.isActive;
    if (typeof body.showBanner === 'boolean') updateFields.show_banner = body.showBanner;
    if (typeof body.title === 'string' && body.title.trim()) updateFields.title = body.title.trim();

    const { data, error } = await supabase
      .from('store_promotions')
      .update(updateFields)
      .eq('id', id)
      .eq('store_id', storeId)
      .select('*')
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ ok: true, promotion: mapPromoRow(data) });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Gagal memperbarui promo.' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const id = (searchParams.get('id') || '').trim();
  const storeId = (searchParams.get('storeId') || request.headers.get('x-store-id') || '').trim();

  if (!id || !storeId) {
    return NextResponse.json({ error: 'id dan storeId wajib disertakan.' }, { status: 400 });
  }

  const auth = await requireStoreSession(storeId, { ownerOnly: true });
  if (auth.response) return auth.response;

  const { error } = await supabase
    .from('store_promotions')
    .delete()
    .eq('id', id)
    .eq('store_id', storeId);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
