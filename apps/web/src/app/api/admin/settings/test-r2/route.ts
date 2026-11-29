import { NextRequest, NextResponse } from 'next/server';
import { requirePlatformAdmin } from '@/lib/adminAuth';
import { testR2Connection } from '@/lib/r2';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  const gate = await requirePlatformAdmin(req);
  if (!gate.ok) return gate.response;

  const result = await testR2Connection();
  return NextResponse.json(result, { status: result.ok ? 200 : 400 });
}
