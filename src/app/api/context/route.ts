import { NextResponse } from 'next/server';
import dataStore from '@/lib/data-store';
import type { ApiResponse, DataContext } from '@/types';

export const dynamic = 'force-dynamic';

// GET: the date the app treats as today, and whether the sample claims are loaded
export async function GET(): Promise<NextResponse<ApiResponse<DataContext>>> {
  return NextResponse.json({ data: dataStore.getContext(), error: null });
}
