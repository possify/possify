import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const storeId = typeof body.storeId === 'string' ? body.storeId.trim() : '';
    const isProduction = Boolean(body.isProduction);
    const clientKey = typeof body.clientKey === 'string' ? body.clientKey.trim() : '';
    let serverKey = typeof body.serverKey === 'string' ? body.serverKey.trim() : '';

    // Jika Server Key dikosongkan di form karena sudah tersimpan di DB, ambil dari Supabase
    if (!serverKey && storeId && supabase) {
      const { data } = await supabase
        .from('store_settings')
        .select('midtrans_server_key')
        .eq('store_id', storeId)
        .maybeSingle();

      if (data && typeof data.midtrans_server_key === 'string') {
        serverKey = data.midtrans_server_key.trim();
      }
    }

    if (!clientKey || !serverKey) {
      return NextResponse.json(
        { ok: false, error: 'Client Key dan Server Key wajib diisi sebelum tes koneksi.' },
        { status: 400 }
      );
    }

    // Validasi kecocokan prefix Sandbox vs Production
    if (isProduction && (clientKey.startsWith('SB-') || serverKey.startsWith('SB-'))) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Mode Production dipilih, tetapi Key yang dimasukkan masih menggunakan prefix Sandbox (SB-).',
        },
        { status: 400 }
      );
    }

    if (!isProduction && (!clientKey.startsWith('SB-') || !serverKey.startsWith('SB-'))) {
      return NextResponse.json(
        {
          ok: false,
          error: 'Mode Sandbox dipilih, tetapi Key tidak diawali prefix "SB-Mid-".',
        },
        { status: 400 }
      );
    }

    const baseUrl = isProduction
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com';
    const authHeader = `Basic ${Buffer.from(`${serverKey}:`).toString('base64')}`;

    const midtransRes = await fetch(
      `${baseUrl}/v2/centpos-conn-test-000/status`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: authHeader,
        },
        cache: 'no-store',
      }
    );

    const data = await midtransRes.json().catch(() => ({}));
    const statusCode = String(data?.status_code || midtransRes.status || '');

    // 404 / "Transaction doesn't exist" berarti autentikasi Server Key ke Midtrans berhasil
    if (midtransRes.status === 404 || statusCode === '404') {
      return NextResponse.json({
        ok: true,
        mode: isProduction ? 'production' : 'sandbox',
        message: `Koneksi berhasil! Key Midtrans (${isProduction ? 'Production' : 'Sandbox'}) valid dan siap digunakan.`,
      });
    }

    if (midtransRes.status === 401 || statusCode === '401') {
      return NextResponse.json(
        {
          ok: false,
          error: 'Server Key tidak valid atau tidak sesuai dengan mode (Sandbox/Production) yang dipilih.',
        },
        { status: 401 }
      );
    }

    return NextResponse.json({
      ok: true,
      mode: isProduction ? 'production' : 'sandbox',
      message: `Koneksi Midtrans merespons (${statusCode}).`,
    });
  } catch (error: any) {
    return NextResponse.json(
      {
        ok: false,
        error: error?.message || 'Gagal menghubungi server Midtrans.',
      },
      { status: 500 }
    );
  }
}
