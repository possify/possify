import { supabase } from '@/lib/supabase';
import { getCentCmsClientAddons } from '@/lib/centCms';
import {
  isMissingPromotionsTableError,
  isPromoActiveToday,
  mapPromoRow,
} from '@/lib/promoUtils';
import type { StorePromotion } from '@/types/pos';

export async function resolveStorePromoUnlocked(
  storeId: string,
  storeRow: Record<string, any> | null
): Promise<boolean> {
  const unlockedList: string[] = Array.isArray(storeRow?.unlocked_features)
    ? storeRow.unlocked_features
    : [];
  let isUnlocked = unlockedList.includes('promo_campaigns');

  try {
    const cmsData = await getCentCmsClientAddons(storeId);
    if (cmsData?.client) {
      if (cmsData.client.is_active === false || cmsData.client.is_subscription_expired === true) {
        isUnlocked = false;
      } else if (Array.isArray(cmsData.addons)) {
        const promoAddon = cmsData.addons.find((a) => a.addon_code === 'promo_campaigns');
        if (promoAddon) {
          isUnlocked = Boolean(promoAddon.is_enabled);
        }
      }
    }
  } catch {
    // fallback ke store_settings.unlocked_features
  }

  return isUnlocked;
}

export async function getActiveStorePromotions(
  storeId: string,
  storeRow: Record<string, any> | null
): Promise<{ isUnlocked: boolean; promotions: StorePromotion[] }> {
  const isUnlocked = await resolveStorePromoUnlocked(storeId, storeRow);
  if (!isUnlocked || !supabase) {
    return { isUnlocked, promotions: [] };
  }

  const { data, error } = await supabase
    .from('store_promotions')
    .select('*')
    .eq('store_id', storeId)
    .eq('is_active', true)
    .order('created_at', { ascending: false });

  if (error) {
    if (isMissingPromotionsTableError(error.message)) {
      return { isUnlocked, promotions: [] };
    }
    return { isUnlocked, promotions: [] };
  }

  const mapped = (data || []).map(mapPromoRow).filter((p) => isPromoActiveToday(p));
  return { isUnlocked, promotions: mapped };
}

export async function incrementPromotionsUsage(
  storeId: string,
  promoIds: string[]
): Promise<void> {
  if (!supabase || !promoIds || promoIds.length === 0) return;
  const uniqueIds = Array.from(new Set(promoIds.filter(Boolean)));
  for (const id of uniqueIds) {
    try {
      const { data: row } = await supabase
        .from('store_promotions')
        .select('used_count')
        .eq('id', id)
        .eq('store_id', storeId)
        .maybeSingle();
      if (row) {
        await supabase
          .from('store_promotions')
          .update({
            used_count: Number(row.used_count || 0) + 1,
            updated_at: new Date().toISOString(),
          })
          .eq('id', id)
          .eq('store_id', storeId);
      }
    } catch {
      // ignore usage tracking failure
    }
  }
}
