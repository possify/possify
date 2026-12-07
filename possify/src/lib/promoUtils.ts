import type {
  PromoBannerTheme,
  PromoDiscountType,
  PromoMode,
  PromoTargetScope,
  StorePromotion,
} from '@/types/pos';

export interface PromoLineInput {
  productId: string;
  category: string;
  unitPrice: number;
  quantity: number;
}

export interface ProductAutoPromoResult {
  promo: StorePromotion;
  savingsPerUnit: number;
  finalUnitPrice: number;
}

export interface CartPromoCalculation {
  rawSubtotal: number;
  autoItemDiscount: number;
  autoOrderDiscount: number;
  appliedAutoOrderPromo: StorePromotion | null;
  voucherDiscount: number;
  appliedVoucherPromo: StorePromotion | null;
  voucherError: string | null;
  totalPromoDiscount: number;
  appliedPromoIds: string[];
  summaryLabels: string[];
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isPromoActiveToday(promo: StorePromotion, todayIso = getTodayIsoDate()): boolean {
  if (!promo.isActive) return false;
  if (promo.startDate && todayIso < promo.startDate) return false;
  if (promo.endDate && todayIso > promo.endDate) return false;
  if (promo.quota !== null && promo.quota > 0 && promo.usedCount >= promo.quota) return false;
  return true;
}

export function doesPromoMatchProduct(
  promo: StorePromotion,
  product: { id: string; category?: string }
): boolean {
  if (promo.targetScope === 'all') return true;
  if (promo.targetScope === 'product') {
    return promo.targetValue === product.id;
  }
  if (promo.targetScope === 'category') {
    return (
      String(product.category || '').trim().toLowerCase() ===
      String(promo.targetValue || '').trim().toLowerCase()
    );
  }
  return false;
}

/**
 * Mengambil promo otomatis terbaik untuk tampilan harga coret & badge pada satu produk
 * (hanya promo mode auto / new_menu tanpa syarat minimal belanja).
 */
export function getBestAutoPromoForProduct(
  promotions: StorePromotion[],
  product: { id: string; category?: string; sellPrice: number },
  todayIso = getTodayIsoDate()
): ProductAutoPromoResult | null {
  const candidates = promotions.filter(
    (p) =>
      isPromoActiveToday(p, todayIso) &&
      p.mode !== 'voucher' &&
      Number(p.minOrder || 0) <= 0 &&
      doesPromoMatchProduct(p, product)
  );

  let best: ProductAutoPromoResult | null = null;
  for (const promo of candidates) {
    const rawSavings =
      promo.discountType === 'percent'
        ? Math.round((product.sellPrice * promo.discountValue) / 100)
        : Math.round(promo.discountValue);
    const capped =
      promo.maxDiscount > 0 ? Math.min(rawSavings, promo.maxDiscount) : rawSavings;
    const savingsPerUnit = Math.max(0, Math.min(product.sellPrice, capped));
    if (savingsPerUnit > 0 && (!best || savingsPerUnit > best.savingsPerUnit)) {
      best = {
        promo,
        savingsPerUnit,
        finalUnitPrice: Math.max(0, product.sellPrice - savingsPerUnit),
      };
    }
  }
  return best;
}

/**
 * Menghitung total diskon promo (auto item + auto order min-spend + kode voucher) secara konsisten di client & server.
 */
export function calculateCartPromotions(
  promotions: StorePromotion[],
  lines: PromoLineInput[],
  voucherCode?: string | null,
  todayIso = getTodayIsoDate()
): CartPromoCalculation {
  const activePromos = promotions.filter((p) => isPromoActiveToday(p, todayIso));
  let rawSubtotal = 0;
  let autoItemDiscount = 0;
  const appliedPromoIds = new Set<string>();
  const summaryLabels: string[] = [];
  const autoItemNames = new Set<string>();

  for (const line of lines) {
    const qty = Math.max(0, Number(line.quantity || 0));
    const unitPrice = Math.max(0, Number(line.unitPrice || 0));
    if (qty <= 0) continue;
    rawSubtotal += unitPrice * qty;

    const bestItemPromo = getBestAutoPromoForProduct(
      activePromos,
      { id: line.productId, category: line.category, sellPrice: unitPrice },
      todayIso
    );
    if (bestItemPromo) {
      autoItemDiscount += Math.round(bestItemPromo.savingsPerUnit * qty);
      appliedPromoIds.add(bestItemPromo.promo.id);
      autoItemNames.add(bestItemPromo.promo.badgeLabel || bestItemPromo.promo.title);
    }
  }

  autoItemNames.forEach((name) => summaryLabels.push(name));

  const afterAutoItem = Math.max(0, Math.round(rawSubtotal - autoItemDiscount));

  // Cek promo otomatis berbasis minimal belanja (mode !== 'voucher' dan minOrder > 0)
  let autoOrderDiscount = 0;
  let appliedAutoOrderPromo: StorePromotion | null = null;
  const minSpendCandidates = activePromos.filter(
    (p) => p.mode !== 'voucher' && Number(p.minOrder || 0) > 0 && afterAutoItem >= Number(p.minOrder)
  );

  for (const promo of minSpendCandidates) {
    const eligibleSubtotal =
      promo.targetScope === 'all'
        ? afterAutoItem
        : lines.reduce((sum, l) => {
            if (!doesPromoMatchProduct(promo, { id: l.productId, category: l.category })) {
              return sum;
            }
            const itemAuto = getBestAutoPromoForProduct(
              activePromos,
              { id: l.productId, category: l.category, sellPrice: l.unitPrice },
              todayIso
            );
            const effectiveUnit = itemAuto ? itemAuto.finalUnitPrice : l.unitPrice;
            return sum + effectiveUnit * l.quantity;
          }, 0);

    if (eligibleSubtotal <= 0) continue;
    const rawDisc =
      promo.discountType === 'percent'
        ? Math.round((eligibleSubtotal * promo.discountValue) / 100)
        : Math.round(promo.discountValue);
    const capped = promo.maxDiscount > 0 ? Math.min(rawDisc, promo.maxDiscount) : rawDisc;
    const finalDisc = Math.max(0, Math.min(afterAutoItem, capped));
    if (finalDisc > autoOrderDiscount) {
      autoOrderDiscount = finalDisc;
      appliedAutoOrderPromo = promo;
    }
  }

  if (appliedAutoOrderPromo && autoOrderDiscount > 0) {
    appliedPromoIds.add(appliedAutoOrderPromo.id);
    summaryLabels.push(appliedAutoOrderPromo.title);
  }

  const afterAllAuto = Math.max(0, afterAutoItem - autoOrderDiscount);

  // Validasi & hitung Kode Voucher
  let voucherDiscount = 0;
  let appliedVoucherPromo: StorePromotion | null = null;
  let voucherError: string | null = null;
  const normalizedCode = String(voucherCode || '').trim().toUpperCase();

  if (normalizedCode) {
    const matched = promotions.find(
      (p) =>
        p.mode === 'voucher' &&
        String(p.voucherCode || '').trim().toUpperCase() === normalizedCode
    );

    if (!matched || !matched.isActive) {
      voucherError = `Kode voucher "${normalizedCode}" tidak ditemukan atau sedang nonaktif.`;
    } else if (matched.startDate && todayIso < matched.startDate) {
      voucherError = `Voucher "${normalizedCode}" baru berlaku mulai ${matched.startDate}.`;
    } else if (matched.endDate && todayIso > matched.endDate) {
      voucherError = `Voucher "${normalizedCode}" sudah berakhir pada ${matched.endDate}.`;
    } else if (matched.quota !== null && matched.quota > 0 && matched.usedCount >= matched.quota) {
      voucherError = `Kuota voucher "${normalizedCode}" sudah habis.`;
    } else if (afterAllAuto < Number(matched.minOrder || 0)) {
      voucherError = `Minimal belanja Rp ${Math.round(matched.minOrder).toLocaleString('id-ID')} untuk kode "${normalizedCode}".`;
    } else {
      const eligibleSubtotal =
        matched.targetScope === 'all'
          ? afterAllAuto
          : lines.reduce((sum, l) => {
              if (!doesPromoMatchProduct(matched, { id: l.productId, category: l.category })) {
                return sum;
              }
              const itemAuto = getBestAutoPromoForProduct(
                activePromos,
                { id: l.productId, category: l.category, sellPrice: l.unitPrice },
                todayIso
              );
              const effectiveUnit = itemAuto ? itemAuto.finalUnitPrice : l.unitPrice;
              return sum + effectiveUnit * l.quantity;
            }, 0);

      if (eligibleSubtotal <= 0) {
        voucherError = `Voucher "${normalizedCode}" tidak berlaku untuk menu yang ada di keranjang.`;
      } else {
        const rawV =
          matched.discountType === 'percent'
            ? Math.round((eligibleSubtotal * matched.discountValue) / 100)
            : Math.round(matched.discountValue);
        const cappedV = matched.maxDiscount > 0 ? Math.min(rawV, matched.maxDiscount) : rawV;
        voucherDiscount = Math.max(0, Math.min(afterAllAuto, cappedV));
        appliedVoucherPromo = matched;
        appliedPromoIds.add(matched.id);
        summaryLabels.push(`Voucher ${matched.voucherCode}`);
      }
    }
  }

  const totalPromoDiscount = Math.min(
    Math.round(rawSubtotal),
    Math.round(autoItemDiscount + autoOrderDiscount + voucherDiscount)
  );

  return {
    rawSubtotal: Math.round(rawSubtotal),
    autoItemDiscount: Math.round(autoItemDiscount),
    autoOrderDiscount: Math.round(autoOrderDiscount),
    appliedAutoOrderPromo,
    voucherDiscount: Math.round(voucherDiscount),
    appliedVoucherPromo,
    voucherError,
    totalPromoDiscount,
    appliedPromoIds: Array.from(appliedPromoIds),
    summaryLabels,
  };
}

export function isMissingPromotionsTableError(msg?: string): boolean {
  const lower = (msg || '').toLowerCase();
  return (
    lower.includes('does not exist') ||
    lower.includes('could not find the table') ||
    lower.includes('schema cache')
  );
}

export function mapPromoRow(row: Record<string, any>): StorePromotion {
  const rawMode = String(row.mode || 'auto').toLowerCase();
  const mode: PromoMode =
    rawMode === 'voucher' || rawMode === 'new_menu' ? rawMode : 'auto';
  const rawTheme = String(row.theme || 'ramadhan').toLowerCase();
  const theme: PromoBannerTheme =
    rawTheme === 'new_menu' || rawTheme === 'flash' || rawTheme === 'happy_hour'
      ? rawTheme
      : 'ramadhan';
  const discountType: PromoDiscountType =
    String(row.discount_type || 'percent').toLowerCase() === 'fixed' ? 'fixed' : 'percent';
  const rawScope = String(row.target_scope || 'all').toLowerCase();
  const targetScope: PromoTargetScope =
    rawScope === 'category' || rawScope === 'product' ? rawScope : 'all';

  return {
    id: String(row.id),
    storeId: String(row.store_id || ''),
    title: String(row.title || 'Promo Toko'),
    description: String(row.description || ''),
    mode,
    theme,
    voucherCode: String(row.voucher_code || '').trim().toUpperCase(),
    discountType,
    discountValue: Math.max(0, Number(row.discount_value || 0)),
    maxDiscount: Math.max(0, Number(row.max_discount || 0)),
    minOrder: Math.max(0, Number(row.min_order || 0)),
    targetScope,
    targetValue: String(row.target_value || ''),
    badgeLabel: String(row.badge_label || 'PROMO'),
    showBanner: row.show_banner === undefined ? true : Boolean(row.show_banner),
    startDate: String(row.start_date || ''),
    endDate: String(row.end_date || ''),
    quota: row.quota === null || row.quota === undefined ? null : Math.max(1, Number(row.quota)),
    usedCount: Math.max(0, Number(row.used_count || 0)),
    isActive: row.is_active === undefined ? true : Boolean(row.is_active),
    createdAt: row.created_at || undefined,
    updatedAt: row.updated_at || undefined,
  };
}
