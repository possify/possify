import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

// GET all products for a store from Supabase
export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId') || request.headers.get('x-store-id') || 'default-store';

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  const { data, error } = await supabase
    .from('products')
    .select('*')
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Format to client model
  const products = (data || []).map((p) => ({
    id: p.id,
    name: p.name,
    category: p.category,
    barcode: p.barcode,
    buyPrice: Number(p.buy_price || 0),
    sellPrice: Number(p.sell_price || 0),
    agentPrice: p.agent_price ? Number(p.agent_price) : undefined,
    memberPrice: p.member_price ? Number(p.member_price) : undefined,
    stock: Number(p.stock || 0),
    unit: p.unit || 'pcs',
    itemType: (p.item_type === 'recipe' ? 'recipe' : 'retail') as 'retail' | 'recipe',
    recipe: Array.isArray(p.recipe) ? p.recipe : undefined,
    image: typeof p.image === 'string' && p.image.trim() ? p.image.trim() : undefined,
    color: p.color || 'bg-emerald-500',
  }));

  return NextResponse.json(products);
}

// POST or update products to Supabase
export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = body.storeId || request.headers.get('x-store-id') || 'default-store';
    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;
    const payload: Record<string, any> = {
      store_id: storeId,
      name: body.name,
      category: body.category || 'Lainnya',
      barcode: body.barcode || null,
      buy_price: body.buyPrice || 0,
      sell_price: body.sellPrice || 0,
      stock: body.stock || 0,
      unit: body.unit || 'pcs',
      item_type: body.itemType === 'recipe' ? 'recipe' : 'retail',
      recipe: Array.isArray(body.recipe) ? body.recipe : [],
      color: body.color || 'bg-emerald-500',
      updated_at: new Date().toISOString(),
    };

    if (body.agentPrice !== undefined) payload.agent_price = body.agentPrice || null;
    if (body.memberPrice !== undefined) payload.member_price = body.memberPrice || null;
    if (body.image !== undefined) {
      payload.image =
        typeof body.image === 'string' && body.image.trim() ? body.image.trim() : null;
    }

    // If UUID (not a temporary client id like prd-123)
    const isRealUuid =
      body.id &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id);

    let dataResult: any = null;

    if (isRealUuid) {
      const { data, error } = await supabase
        .from('products')
        .upsert({ id: body.id, ...payload })
        .select()
        .single();

      if (error && error.message?.toLowerCase().includes('column')) {
        // Fallback jika column agent_price / image belum dibuat di Supabase
        delete payload.agent_price;
        delete payload.member_price;
        delete payload.image;
        const retry = await supabase
          .from('products')
          .upsert({ id: body.id, ...payload })
          .select()
          .single();
        if (retry.error) throw retry.error;
        dataResult = retry.data;
      } else if (error) {
        throw error;
      } else {
        dataResult = data;
      }
    } else {
      const { data, error } = await supabase
        .from('products')
        .insert(payload)
        .select()
        .single();

      if (error && error.message?.toLowerCase().includes('column')) {
        delete payload.agent_price;
        delete payload.member_price;
        delete payload.image;
        const retry = await supabase
          .from('products')
          .insert(payload)
          .select()
          .single();
        if (retry.error) throw retry.error;
        dataResult = retry.data;
      } else if (error) {
        throw error;
      } else {
        dataResult = data;
      }
    }

    return NextResponse.json({
      id: dataResult.id,
      name: dataResult.name,
      category: dataResult.category,
      barcode: dataResult.barcode,
      buyPrice: Number(dataResult.buy_price),
      sellPrice: Number(dataResult.sell_price),
      agentPrice: dataResult.agent_price ? Number(dataResult.agent_price) : body.agentPrice,
      memberPrice: dataResult.member_price ? Number(dataResult.member_price) : body.memberPrice,
      stock: Number(dataResult.stock),
      unit: dataResult.unit,
      itemType: (dataResult.item_type === 'recipe' ? 'recipe' : 'retail') as 'retail' | 'recipe',
      recipe: Array.isArray(dataResult.recipe) ? dataResult.recipe : body.recipe,
      image:
        typeof dataResult.image === 'string' && dataResult.image.trim()
          ? dataResult.image.trim()
          : typeof body.image === 'string' && body.image.trim()
          ? body.image.trim()
          : undefined,
      color: dataResult.color,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

// DELETE product from Supabase
export async function DELETE(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const storeId = searchParams.get('storeId') || request.headers.get('x-store-id');

    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;

    if (!id) {
      return NextResponse.json({ error: 'Product ID is required' }, { status: 400 });
    }

    const isRealUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (isRealUuid) {
      let query = supabase.from('products').delete().eq('id', id);
      if (storeId) {
        query = query.eq('store_id', storeId);
      }
      const { error } = await query;
      if (error) throw error;
    }

    return NextResponse.json({ success: true, deletedId: id });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
