import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (!email) {
      return NextResponse.json(
        { available: false, error: 'Alamat email wajib diisi.' },
        { status: 400 }
      );
    }

    if (!supabase) {
      return NextResponse.json({ available: true });
    }

    const { data, error } = await supabase
      .from('users')
      .select('id')
      .ilike('email', email)
      .limit(1);

    if (error) {
      return NextResponse.json({ available: true });
    }

    if (Array.isArray(data) && data.length > 0) {
      return NextResponse.json({
        available: false,
        error: `Alamat email "${email}" sudah terdaftar. Silakan gunakan email lain.`,
      });
    }

    return NextResponse.json({ available: true });
  } catch {
    return NextResponse.json({ available: true });
  }
}
