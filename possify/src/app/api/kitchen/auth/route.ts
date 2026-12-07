import { NextResponse } from 'next/server';
import { getStoreKitchenConfig, isValidKdsToken } from '@/lib/kitchenAuth';

/**
 * GET /api/kitchen/auth?storeId=...&token=...
 * Mengecek status toko, validitas token pairing, dan apakah add-on KDS aktif (tanpa membocorkan PIN).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const storeId = (searchParams.get('storeId') || '').trim();
  const token = (searchParams.get('token') || '').trim();

  if (!storeId) {
    return NextResponse.json(
      { error: 'Parameter storeId tidak ditemukan pada link pairing dapur.' },
      { status: 400 }
    );
  }

  const config = await getStoreKitchenConfig(storeId);
  if (!config) {
    return NextResponse.json(
      { error: 'Toko tidak ditemukan. Pastikan QR Code / Link pairing berasal dari CentPOS Anda.' },
      { status: 404 }
    );
  }

  const validToken = isValidKdsToken(config, token);

  return NextResponse.json({
    storeId: config.storeId,
    storeName: config.storeName,
    isUnlocked: config.isUnlocked,
    lockReason: config.lockReason,
    validToken,
    requiresPin: true,
    slaWarningMinutes: config.slaWarningMinutes,
    slaDangerMinutes: config.slaDangerMinutes,
  });
}

/**
 * POST /api/kitchen/auth
 * Memverifikasi pairing Opsi A (storeId + token + PIN Dapur).
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const pin = typeof body.pin === 'string' ? body.pin.trim() : '';

    if (!storeId) {
      return NextResponse.json(
        { error: 'ID Toko wajib diisi atau scan ulang QR Pairing dari perangkat Kasir.' },
        { status: 400 }
      );
    }

    const config = await getStoreKitchenConfig(storeId);
    if (!config) {
      return NextResponse.json(
        { error: 'Toko tidak ditemukan di sistem.' },
        { status: 404 }
      );
    }

    if (!config.isUnlocked) {
      return NextResponse.json(
        {
          error: config.lockReason || 'Modul Kitchen Display System (KDS) belum aktif untuk toko ini.',
          code: 'ADDON_LOCKED',
        },
        { status: 403 }
      );
    }

    if (!isValidKdsToken(config, token)) {
      return NextResponse.json(
        {
          error: 'Token pairing sudah di-reset oleh Owner atau tidak valid. Silakan scan ulang QR Code dari perangkat Kasir.',
          code: 'TOKEN_INVALID',
        },
        { status: 401 }
      );
    }

    if (!pin || pin !== config.kdsPin) {
      return NextResponse.json(
        {
          error: 'PIN Dapur salah. Silakan cek PIN di menu Layar Dapur (KDS) pada perangkat Owner/Kasir.',
          code: 'PIN_INVALID',
        },
        { status: 401 }
      );
    }

    return NextResponse.json({
      ok: true,
      storeId: config.storeId,
      storeName: config.storeName,
      token: config.kdsToken || token,
      slaWarningMinutes: config.slaWarningMinutes,
      slaDangerMinutes: config.slaDangerMinutes,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memverifikasi akses dapur.' },
      { status: 500 }
    );
  }
}
