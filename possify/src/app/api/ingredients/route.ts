import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireStoreSession } from '@/lib/authSession';

export async function GET(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  const { searchParams } = new URL(request.url);
  const storeId = searchParams.get('storeId') || request.headers.get('x-store-id') || 'default-store';

  const auth = await requireStoreSession(storeId);
  if (auth.response) return auth.response;

  const { data, error } = await supabase
    .from('ingredients')
    .select('*')
    .eq('store_id', storeId)
    .order('name', { ascending: true });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const formatted = (data || []).map((row) => ({
    id: row.id,
    name: row.name,
    unit: row.unit,
    stock: Number(row.stock || 0),
    minStock: Number(row.min_stock || 0),
    costPerUnit: Number(row.cost_per_unit || 0),
    updatedAt: row.updated_at,
  }));

  return NextResponse.json(formatted);
}

export async function POST(request: Request) {
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase is not configured' }, { status: 503 });
  }

  try {
    const body = await request.json();
    const storeId = body.storeId || request.headers.get('x-store-id') || 'default-store';
    const auth = await requireStoreSession(storeId);
    if (auth.response) return auth.response;

    const payload = {
      store_id: storeId,
      name: body.name,
      unit: body.unit || 'kg',
      stock: Number(body.stock || 0),
      min_stock: Number(body.minStock || 0),
      cost_per_unit: Number(body.costPerUnit || 0),
      updated_at: new Date().toISOString(),
    };

    const isRealUuid =
      body.id &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id);

    let result: any;
    if (isRealUuid) {
      const { data, error } = await supabase
        .from('ingredients')
        .upsert({ id: body.id, ...payload })
        .select()
        .single();
      if (error) throw error;
      result = data;
    } else {
      const { data, error } = await supabase
        .from('ingredients')
        .insert(payload)
        .select()
        .single();
      if (error) throw error;
      result = data;
    }

    return NextResponse.json({
      id: result.id,
      name: result.name,
      unit: result.unit,
      stock: Number(result.stock || 0),
      minStock: Number(result.min_stock || 0),
      costPerUnit: Number(result.cost_per_unit || 0),
      updatedAt: result.updated_at,
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to save ingredient' }, { status: 500 });
  }
}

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
      return NextResponse.json({ error: 'Ingredient ID is required' }, { status: 400 });
    }

    const isRealUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);

    if (isRealUuid) {
      let query = supabase.from('ingredients').delete().eq('id', id);
      if (storeId) {
        query = query.eq('store_id', storeId);
      }
      const { error } = await query;
      if (error) throw error;
    }

    return NextResponse.json({ success: true, deletedId: id });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || 'Failed to delete ingredient' }, { status: 500 });
  }
}
