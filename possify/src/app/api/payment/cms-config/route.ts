import { NextResponse } from 'next/server';
import {
  getCentCmsSettings,
  resolveCentCmsAddonGateway,
} from '@/lib/centCms';

export async function GET() {
  try {
    const { supabaseUrl, supabaseKey } = getCentCmsSettings();
    const hasSupabaseCmsConfig = Boolean(supabaseUrl && supabaseKey);

    const resolved = await resolveCentCmsAddonGateway();
    const publicConfig = resolved.publicConfig;

    const midtransProvider = publicConfig?.providers?.find(
      (p) => p.provider.toLowerCase() === 'midtrans'
    );

    const hasServerKey = Boolean(resolved.serverKey);

    return NextResponse.json({
      connected: Boolean(publicConfig),
      environment: resolved.environment,
      isProduction: resolved.isProduction,
      app: publicConfig?.app || null,
      midtransClientKey: midtransProvider?.client_key || '',
      midtransMerchantId: midtransProvider?.merchant_id || '',
      integrationMode: midtransProvider?.integration_mode || 'snap',
      paymentMethods: publicConfig?.payment_methods || [],
      providers: publicConfig?.providers || [],
      features: publicConfig?.features || [],
      hasSupabaseCmsConfig,
      hasServerKey,
      serverKeyDebug: hasServerKey ? undefined : resolved.serverKeyDebug,
    });
  } catch (error: any) {
    if (error?.digest === 'NEXT_PRERENDER_INTERRUPTED') {
      throw error;
    }
    console.error('CMS config route error:', error);
    return NextResponse.json(
      {
        connected: false,
        error: error?.message || 'Gagal mengambil konfigurasi CentPay CMS.',
      },
      { status: 500 }
    );
  }
}
