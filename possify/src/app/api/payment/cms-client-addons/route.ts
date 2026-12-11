import { NextResponse } from 'next/server';
import { getCentCmsClientAddons, syncCentCmsClient } from '@/lib/centCms';
import { requireStoreSession } from '@/lib/authSession';

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const storeCode = (searchParams.get('storeCode') || '').trim();

  if (!storeCode) {
    return NextResponse.json(
      { ok: false, error: 'storeCode wajib diisi' },
      { status: 400 }
    );
  }

  const auth = await requireStoreSession(storeCode);
  if (auth.response) return auth.response;

  const data = await getCentCmsClientAddons(storeCode);
  if (!data) {
    return NextResponse.json({ ok: false, client: null, addons: [] });
  }

  return NextResponse.json({
    ok: true,
    client: data.client,
    addons: data.addons,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const storeCode = String(body.storeCode || '').trim();
    const storeName = String(body.storeName || storeCode || 'Possify Store').trim();
    const ownerEmail = String(body.ownerEmail || '').trim();
    const addonCode = String(body.addonCode || '').trim();
    const addonName = String(body.addonName || addonCode).trim();
    const billingType =
      body.billingType === 'permanent' ? 'permanent' : 'monthly';
    const normalizeMonths = (val: unknown): number | undefined => {
      const n = Number(val);
      return [1, 3, 6, 12].includes(n) ? n : undefined;
    };
    const calcDays = (months?: number): number | undefined =>
      months ? (months === 12 ? 365 : months * 30) : undefined;
    const durationMonths =
      billingType === 'monthly' ? normalizeMonths(body.durationMonths) : undefined;
    const durationDays =
      billingType === 'monthly'
        ? (Number(body.durationDays) > 0 ? Number(body.durationDays) : calcDays(durationMonths))
        : undefined;
    const rawAddons = Array.isArray(body.addons) ? body.addons : [];
    const addonsPayload = rawAddons
      .map((a: any) => {
        const itemBilling = (a?.billingType === 'permanent' ? 'permanent' : 'monthly') as
          | 'permanent'
          | 'monthly';
        const itemMonths =
          itemBilling === 'monthly'
            ? normalizeMonths(a?.durationMonths ?? body.durationMonths)
            : undefined;
        const itemDays =
          itemBilling === 'monthly'
            ? (Number(a?.durationDays) > 0 ? Number(a.durationDays) : calcDays(itemMonths))
            : undefined;
        return {
          addonCode: String(a?.addonCode || '').trim(),
          addonName: String(a?.addonName || a?.addonCode || '').trim(),
          billingType: itemBilling,
          durationMonths: itemMonths,
          durationDays: itemDays,
        };
      })
      .filter((a: { addonCode: string }) => Boolean(a.addonCode));

    if (!storeCode) {
      return NextResponse.json(
        { ok: false, error: 'storeCode wajib diisi' },
        { status: 400 }
      );
    }

    const auth = await requireStoreSession(storeCode);
    if (auth.response) return auth.response;

    const synced = await syncCentCmsClient({
      storeCode,
      storeName,
      ownerEmail,
      addon:
        addonsPayload.length === 0 && addonCode
          ? {
              addonCode,
              addonName,
              billingType,
              durationMonths,
              durationDays,
            }
          : undefined,
      addons: addonsPayload.length > 0 ? addonsPayload : undefined,
    });

    return NextResponse.json({ ok: synced });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : 'Gagal sinkronisasi add-on ke CMS';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
