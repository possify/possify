import { NextResponse } from 'next/server';
import {
  getCentCmsClientAddons,
  getCentCmsFeatureByCode,
  isCmsFeatureActive,
  resolveCentCmsAddonGateway,
} from '@/lib/centCms';
import { getStoreSession } from '@/lib/authSession';
import { getSubscriptionPlan } from '@/lib/subscriptionPlans';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      orderId,
      featureCode,
      featureCodes,
      grossAmount,
      storeName,
      customerEmail,
      customerPhone,
      durationMonths: rawDurationMonths,
    } = body;
    const validMonths = [1, 3, 6, 12].includes(Number(rawDurationMonths))
      ? Number(rawDurationMonths)
      : 1;

    const targetFeatureCode =
      typeof featureCode === 'string' && featureCode.trim() !== ''
        ? featureCode.trim()
        : 'multi_tier_pricing';
    const normalizedCodes: string[] = Array.from(
      new Set(
        (Array.isArray(featureCodes) ? featureCodes : [])
          .map((c: unknown) => String(c || '').trim())
          .filter(Boolean)
      )
    );
    const targetCodes = normalizedCodes.length > 0 ? normalizedCodes : [targetFeatureCode];

    // Ambil kredensial & harga resmi langsung dari CentPay CMS (Production jika tersedia, fallback Sandbox)
    const resolved = await resolveCentCmsAddonGateway();
    const isProduction = resolved.isProduction;
    const serverKey = resolved.serverKey || '';
    const cmsFeatures = resolved.publicConfig?.features || [];
    const cmsFeaturesList = targetCodes.map(
      (code) =>
        cmsFeatures.find((f) => f.feature_code.toLowerCase() === code.toLowerCase()) || null
    );

    if (resolved.publicConfig && Array.isArray(resolved.publicConfig.features)) {
      const disabledIndices = cmsFeaturesList
        .map((feat, idx) => (!isCmsFeatureActive(feat) ? idx : -1))
        .filter((idx) => idx >= 0);

      if (disabledIndices.length > 0) {
        // Izinkan perpanjangan jika toko yang sedang login sudah pernah memiliki add-on tersebut di CMS
        const session = await getStoreSession();
        const clientAddonsRes = session?.storeId
          ? await getCentCmsClientAddons(session.storeId)
          : null;
        const ownedCodes = new Set(
          (clientAddonsRes?.addons || []).map((a) => a.addon_code.toLowerCase())
        );

        const allDisabledAreOwned = disabledIndices.every((idx) =>
          ownedCodes.has(targetCodes[idx].toLowerCase())
        );

        if (!allDisabledAreOwned) {
          return NextResponse.json(
            {
              error: 'Modul add-on ini sedang dinonaktifkan dan tidak tersedia untuk pembelian.',
            },
            { status: 403 }
          );
        }

        // Ambil harga resmi dari tabel app_features di Supabase CMS (termasuk yang nonaktif)
        await Promise.all(
          disabledIndices.map(async (idx) => {
            if (!cmsFeaturesList[idx]) {
              cmsFeaturesList[idx] = await getCentCmsFeatureByCode(targetCodes[idx], {
                includeInactive: true,
              });
            }
          })
        );
      }
    }

    if (!serverKey || serverKey.trim() === '') {
      return NextResponse.json(
        {
          error:
            resolved.serverKeyDebug ||
            'Server Key Midtrans belum tersedia di CentPay CMS. Pastikan CENT_CMS_SUPABASE_URL & CENT_CMS_SUPABASE_SERVICE_KEY sudah diatur.',
        },
        { status: 400 }
      );
    }

    const snapBaseUrl = isProduction
      ? 'https://app.midtrans.com/snap/v1/transactions'
      : 'https://app.sandbox.midtrans.com/snap/v1/transactions';

    const finalOrderId =
      orderId || `CENTPOS-${targetFeatureCode.toUpperCase().slice(0, 12)}-${Date.now()}`;
    const getFallbackPrice = (code: string) => {
      const sub = getSubscriptionPlan(code);
      if (sub) return sub.defaultPrice;
      if (code === 'table_management' || code === 'table_layout_config') return 49000;
      if (code === 'promo_campaigns' || code === 'advanced_reports' || code === 'pwa_offline') return 79000;
      if (code === 'custom_categories') return 39000;
      if (code === 'multi_tier_pricing') return 25000;
      if (code === 'raw_material_management' || code === 'qr_table_order') return 149000;
      return 99000;
    };

    const getFallbackName = (code: string) => {
      const sub = getSubscriptionPlan(code);
      if (sub) return sub.title;
      switch (code) {
        case 'table_management':
          return 'Modul Manajemen Meja & Keterisian';
        case 'table_layout_config':
          return 'Modul Kelola Meja & Kapasitas';
        case 'promo_campaigns':
          return 'Modul Promosi, Voucher & Event';
        case 'kitchen_display':
          return 'Modul Kitchen Display System (KDS)';
        case 'home_delivery':
          return 'Modul Pesan dari Rumah (Home Delivery)';
        case 'table_reservation':
          return 'Modul Booking / Reservasi Meja + Pre-Order';
        case 'raw_material_management':
          return 'Modul Bahan Baku Dapur & Resep';
        case 'pwa_offline':
          return 'Modul Offline Ready (PWA)';
        case 'advanced_reports':
          return 'Modul Kas & Keuangan (Shift & Laba Rugi)';
        case 'employee_management':
          return 'Modul Kelola Karyawan & Payroll';
        case 'qr_table_order':
          return 'Modul Pembayaran Mandiri';
        case 'qr_self_order':
          return 'Modul QR Meja & Takeaway';
        default:
          return `Modul ${code}`;
      }
    };

    const clampDiscount = (val: unknown, fallback: number): number => {
      const n = Number(val);
      if (val === undefined || val === null || !Number.isFinite(n)) return fallback;
      return Math.min(90, Math.max(0, n));
    };
    const getAddonDiscountPct = (months: number): number => {
      const appCfg = resolved.publicConfig?.app;
      if (months === 3) return clampDiscount(appCfg?.addon_discount_3m, 5);
      if (months === 6) return clampDiscount(appCfg?.addon_discount_6m, 10);
      if (months === 12) return clampDiscount(appCfg?.addon_discount_12m, 15);
      return 0;
    };

    const isBundle = targetCodes.length > 1;
    const itemDetails = targetCodes.map((code, idx) => {
      const cmsFeat = cmsFeaturesList[idx];
      const isMonthly = cmsFeat?.billing_type === 'monthly';
      const qty = isMonthly ? validMonths : 1;
      const discountPct = isMonthly ? getAddonDiscountPct(qty) : 0;
      const unitPrice =
        cmsFeat && Number(cmsFeat.price) > 0
          ? Math.round(Number(cmsFeat.price))
          : !isBundle && Number(grossAmount) > 0
          ? Math.round(
              Number(grossAmount) / (qty * (1 - discountPct / 100) || 1)
            )
          : getFallbackPrice(code);
      const rawTotal = unitPrice * qty;
      const discountedTotal =
        discountPct > 0
          ? Math.round(rawTotal * (1 - discountPct / 100))
          : rawTotal;
      const baseName = cmsFeat?.name || getFallbackName(code);
      const itemName =
        isMonthly && qty > 1
          ? `${baseName} (${qty === 12 ? '1 Thn' : `${qty} Bln`}${discountPct > 0 ? ` -${discountPct}%` : ''})`.slice(0, 50)
          : baseName.slice(0, 50);
      return {
        id: `ADDON-${code.toUpperCase().slice(0, 30)}`,
        price: discountedTotal,
        quantity: 1,
        name: itemName,
      };
    });
    const finalAmount = itemDetails.reduce((sum, item) => sum + item.price * item.quantity, 0);

    const appOrigin =
      req.headers.get('origin') ||
      (() => {
        try {
          return new URL(req.url).origin;
        } catch {
          return '';
        }
      })();

    const payload: Record<string, any> = {
      transaction_details: {
        order_id: finalOrderId,
        gross_amount: finalAmount,
      },
      item_details: itemDetails,
      custom_field1: targetCodes.join(',').slice(0, 100),
      customer_details: {
        first_name: storeName || 'Pelanggan CentPOS',
        email: customerEmail || 'owner@centpos.app',
        phone: customerPhone || '081234567890',
      },
    };

    if (appOrigin) {
      payload.callbacks = {
        finish: isBundle
          ? `${appOrigin}/?addon_features=${encodeURIComponent(targetCodes.join(','))}`
          : `${appOrigin}/?addon_feature=${encodeURIComponent(targetFeatureCode)}`,
      };
    }

    const authHeader = `Basic ${Buffer.from(`${serverKey.trim()}:`).toString('base64')}`;

    const midtransRes = await fetch(snapBaseUrl, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify(payload),
    });

    const data = await midtransRes.json();

    if (!midtransRes.ok) {
      console.error('Midtrans API error:', midtransRes.status, data);
      const detailMsg =
        (Array.isArray(data?.error_messages) && data.error_messages.join(', ')) ||
        data?.status_message ||
        data?.message ||
        data?.error ||
        `HTTP ${midtransRes.status}`;
      return NextResponse.json(
        {
          error: `Gagal membuat token pembayaran Midtrans (${detailMsg}). Pastikan Server Key dan Mode (Sandbox/Production) sudah sesuai.`,
        },
        { status: midtransRes.status }
      );
    }

    return NextResponse.json({
      token: data.token,
      redirect_url: data.redirect_url,
      orderId: finalOrderId,
    });
  } catch (error: any) {
    console.error('Payment token route error:', error);
    return NextResponse.json(
      { error: error?.message || 'Terjadi kesalahan pada server saat menghubungi Midtrans.' },
      { status: 500 }
    );
  }
}
