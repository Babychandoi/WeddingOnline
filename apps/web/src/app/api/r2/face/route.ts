import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { dbRepo } from '@dco/database';
import { createR2PresignedPutUrl, getLocalUploadDir, getR2Config } from '@/lib/r2';
import { allowRequest, clientIp } from '@/lib/rateLimit';
import { getSessionFromRequest } from '@/lib/session';

const HOST_ROLES = new Set(['OWNER', 'BRIDE', 'GROOM']);
const ALLOWED_MIME = new Set(['image/webp', 'image/png', 'image/jpeg']);
const MAX_FACE_BYTES = 2 * 1024 * 1024;
const SAFE_FACE_KEY = /^(weddings|trials)\/[a-zA-Z0-9_-]+\/faces\/[a-zA-Z0-9_-]+\.(webp|png|jpg|jpeg)$/;

function resolveSafeLocalFacePath(key: string): string | null {
  if (!SAFE_FACE_KEY.test(key)) return null;
  const baseResolved = path.resolve(getLocalUploadDir());
  const full = path.resolve(baseResolved, key);
  if (!full.startsWith(baseResolved + path.sep)) return null;
  return full;
}

function mimeFromKey(key: string): string {
  const lower = key.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return 'image/jpeg';
}

export async function POST(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get('slug')?.trim() ?? '';
  const contentType = req.headers.get('content-type')?.split(';')[0]?.trim() || 'image/webp';
  if (!slug || !ALLOWED_MIME.has(contentType)) {
    return NextResponse.json({ error: 'INVALID_UPLOAD_REQUEST' }, { status: 400 });
  }

  const wedding = await dbRepo.getWeddingBySlug(slug);
  if (!wedding) return NextResponse.json({ error: 'WEDDING_NOT_FOUND' }, { status: 404 });

  if (!allowRequest(`face:${wedding.id}:${clientIp(req)}`, 25, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'TOO_MANY_REQUESTS' }, { status: 429 });
  }

  const auth = await getSessionFromRequest(req);
  if (!auth) return NextResponse.json({ error: 'OAUTH_REQUIRED' }, { status: 401 });
  if (wedding.ownerId !== auth.user.id) {
    const member = await dbRepo.getMember(wedding.id, auth.user.id);
    if (!member || !HOST_ROLES.has(member.role)) {
      return NextResponse.json({ error: 'HOST_ONLY' }, { status: 403 });
    }
  }

  const contentLength = Number(req.headers.get('content-length') || '0');
  if (contentLength > MAX_FACE_BYTES) {
    return NextResponse.json({ error: 'FILE_TOO_LARGE_MAX_2MB' }, { status: 413 });
  }
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.byteLength === 0 || buf.byteLength > MAX_FACE_BYTES) {
    return NextResponse.json({ error: 'FILE_TOO_LARGE_MAX_2MB' }, { status: 413 });
  }

  const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
  const prefix = wedding.tier === 'TRIAL_24H' ? `trials/${wedding.id}` : `weddings/${wedding.id}`;
  const objectKey = `${prefix}/faces/${crypto.randomUUID()}.${ext}`;

  const signed = await createR2PresignedPutUrl({ objectKey, contentType });
  if (!signed.isLocalFallback) {
    const r2Put = await fetch(signed.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: buf,
      signal: AbortSignal.timeout(12_000),
    });
    if (!r2Put.ok) {
      return NextResponse.json({ error: 'R2_UPLOAD_FAILED' }, { status: 502 });
    }
  } else {
    const target = resolveSafeLocalFacePath(objectKey);
    if (!target) return NextResponse.json({ error: 'INVALID_KEY' }, { status: 400 });
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, buf);
  }

  return NextResponse.json({
    ok: true,
    objectKey,
    publicUrl: `/api/r2/face?key=${encodeURIComponent(objectKey)}`,
  });
}

export async function GET(req: NextRequest) {
  const key = req.nextUrl.searchParams.get('key') ?? '';
  if (!SAFE_FACE_KEY.test(key)) {
    return NextResponse.json({ error: 'INVALID_KEY' }, { status: 400 });
  }

  const config = await getR2Config();
  if (config) {
    try {
      const upstream = await fetch(`${config.cdnBase}/${key}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (upstream.ok) {
        const bytes = await upstream.arrayBuffer();
        return new NextResponse(bytes, {
          status: 200,
          headers: {
            'Content-Type': upstream.headers.get('content-type') || mimeFromKey(key),
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
        });
      }
    } catch {
      // Fall through to local disk fallback if R2 CDN read fails
    }
  }

  const localPath = resolveSafeLocalFacePath(key);
  if (!localPath || !fs.existsSync(localPath)) {
    return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 });
  }
  const data = fs.readFileSync(localPath);
  return new NextResponse(data, {
    status: 200,
    headers: {
      'Content-Type': mimeFromKey(key),
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
  });
}
