import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { getLocalUploadDir, verifyLocalUploadSignature } from '@/lib/r2';

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp']);

function resolveSafePath(key: string): string | null {
  const baseResolved = path.resolve(getLocalUploadDir());
  const normalized = key.replace(/[^a-zA-Z0-9/_.-]/g, '_');
  const full = path.resolve(baseResolved, normalized);
  if (!full.startsWith(baseResolved + path.sep)) return null;
  return full;
}

export async function PUT(req: NextRequest) {
  const key = req.nextUrl.searchParams.get('key');
  const exp = req.nextUrl.searchParams.get('exp');
  const sig = req.nextUrl.searchParams.get('sig');
  if (!key) return NextResponse.json({ error: 'MISSING_KEY' }, { status: 400 });
  if (!verifyLocalUploadSignature(key, exp, sig)) {
    return NextResponse.json({ error: 'INVALID_UPLOAD_SIGNATURE' }, { status: 403 });
  }
  const target = resolveSafePath(key);
  if (!target || !ALLOWED_EXT.has(path.extname(target).toLowerCase())) {
    return NextResponse.json({ error: 'INVALID_KEY' }, { status: 400 });
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (contentLength > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: 'FILE_TOO_LARGE_MAX_5MB' }, { status: 413 });
  }
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: 'FILE_TOO_LARGE_MAX_5MB' }, { status: 413 });
  }

  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, buf);
  return NextResponse.json({ ok: true, key });
}

export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get('key');
  if (!key) return NextResponse.json({ error: 'MISSING_KEY' }, { status: 400 });
  const target = resolveSafePath(key);
  if (!target || !fs.existsSync(target)) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  const data = fs.readFileSync(target);
  const ext = path.extname(target).toLowerCase();
  const mime =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return new NextResponse(data, {
    status: 200,
    headers: { 'Content-Type': mime, 'Cache-Control': 'public, max-age=3600' },
  });
}
