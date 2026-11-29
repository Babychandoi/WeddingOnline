import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { requireSecret } from '@dco/shared/server';
import { getPlatformSetting } from './platformSettings';
import { getRuntimeEnv } from './runtimeEnv';

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function sha256Hex(data: string): string {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

function localUploadSecret(): string {
  return requireSecret('SESSION_SECRET', getRuntimeEnv('SESSION_SECRET'));
}

export function signLocalUploadUrl(objectKey: string, expiresSec = 60): string {
  const exp = String(Date.now() + expiresSec * 1000);
  const sig = crypto
    .createHmac('sha256', localUploadSecret())
    .update(`local-put:${objectKey}:${exp}`, 'utf8')
    .digest('base64url');
  return `/api/r2/local-upload?key=${encodeURIComponent(objectKey)}&exp=${exp}&sig=${sig}`;
}

export function verifyLocalUploadSignature(
  objectKey: string,
  exp: string | null,
  sig: string | null,
): boolean {
  if (!objectKey || !exp || !sig) return false;
  const expMs = Number(exp);
  if (!Number.isFinite(expMs) || Date.now() > expMs) return false;
  const expected = crypto
    .createHmac('sha256', localUploadSecret())
    .update(`local-put:${objectKey}:${exp}`, 'utf8')
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  cdnBase: string;
}

/**
 * R2 credentials from /admin/settings/storage (or legacy .env); returns null → local disk fallback.
 * Requires R2_PUBLIC_CDN_URL (either Cloudflare's `https://pub-xxxx.r2.dev` or a custom domain)
 * because R2 buckets do NOT serve public files at `{bucket}.{accountId}.r2.dev`.
 */
export async function getR2Config(): Promise<R2Config | null> {
  const [accountId, accessKeyId, secretAccessKey, bucket, cdnUrl] = await Promise.all([
    getPlatformSetting('R2_ACCOUNT_ID'),
    getPlatformSetting('R2_ACCESS_KEY_ID'),
    getPlatformSetting('R2_SECRET_ACCESS_KEY'),
    getPlatformSetting('R2_BUCKET_NAME'),
    getPlatformSetting('R2_PUBLIC_CDN_URL'),
  ]);
  if (!accountId || !accessKeyId || !secretAccessKey || !bucket || !cdnUrl) return null;
  return {
    accountId,
    accessKeyId,
    secretAccessKey,
    bucket,
    cdnBase: cdnUrl.trim().replace(/\/+$/, ''),
  };
}

function signR2Url(
  config: R2Config,
  params: {
    method: 'PUT' | 'DELETE';
    objectKey: string;
    contentType?: string;
    expiresSec?: number;
  },
): string {
  const { accountId, accessKeyId, secretAccessKey, bucket } = config;
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const region = 'auto';
  const service = 's3';
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const expires = params.expiresSec ?? 60;
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const canonicalUri = `/${bucket}/${params.objectKey.split('/').map(encodeURIComponent).join('/')}`;

  const signedHeaders = params.contentType ? 'content-type;host' : 'host';
  const queryParams = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': `${accessKeyId}/${credentialScope}`,
    'X-Amz-Date': amzDate,
    'X-Amz-Expires': String(expires),
    'X-Amz-SignedHeaders': signedHeaders,
  });
  queryParams.sort();

  const canonicalHeaders = params.contentType
    ? `content-type:${params.contentType}\nhost:${host}\n`
    : `host:${host}\n`;
  const canonicalRequest = [
    params.method,
    canonicalUri,
    queryParams.toString(),
    canonicalHeaders,
    signedHeaders,
    'UNSIGNED-PAYLOAD',
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, region);
  const kService = hmacSha256(kRegion, service);
  const kSigning = hmacSha256(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');

  return `https://${host}${canonicalUri}?${queryParams.toString()}&X-Amz-Signature=${signature}`;
}

/**
 * Generates an AWS Signature V4 presigned PUT URL for Cloudflare R2 without heavy SDK deps.
 * Falls back to HMAC-signed local disk upload when R2 is not configured.
 */
export async function createR2PresignedPutUrl(params: {
  objectKey: string;
  contentType: string;
  expiresSec?: number;
}): Promise<{ uploadUrl: string; publicUrl: string; isLocalFallback: boolean }> {
  const config = await getR2Config();
  if (!config) {
    const encodedKey = encodeURIComponent(params.objectKey);
    return {
      uploadUrl: signLocalUploadUrl(params.objectKey, params.expiresSec ?? 60),
      publicUrl: `/api/r2/local-upload?key=${encodedKey}`,
      isLocalFallback: true,
    };
  }

  return {
    uploadUrl: signR2Url(config, {
      method: 'PUT',
      objectKey: params.objectKey,
      contentType: params.contentType,
      expiresSec: params.expiresSec,
    }),
    publicUrl: `${config.cdnBase}/${params.objectKey}`,
    isLocalFallback: false,
  };
}

export interface R2ConnectionTestResult {
  ok: boolean;
  configured: boolean;
  writeOk: boolean;
  publicReadOk: boolean;
  cleanupOk: boolean;
  message: string;
  hint?: string;
}

/** End-to-end R2 smoke test: signed PUT -> public CDN GET -> signed DELETE cleanup */
export async function testR2Connection(): Promise<R2ConnectionTestResult> {
  const config = await getR2Config();
  if (!config) {
    return {
      ok: false,
      configured: false,
      writeOk: false,
      publicReadOk: false,
      cleanupOk: false,
      message: 'Chưa đủ 5 thông số Cloudflare R2 (Account ID, Access Key, Secret Key, Bucket, và Địa chỉ CDN công khai).',
      hint: 'Điền đủ 5 ô bên dưới, bấm "Lưu thay đổi", rồi bấm kiểm tra lại.',
    };
  }

  const key = `_healthcheck/dco-${Date.now()}.txt`;
  const marker = `dco-r2-ok-${Date.now()}`;
  const putUrl = signR2Url(config, { method: 'PUT', objectKey: key, contentType: 'text/plain', expiresSec: 60 });
  const publicUrl = `${config.cdnBase}/${key}`;
  const deleteUrl = signR2Url(config, { method: 'DELETE', objectKey: key, expiresSec: 60 });

  let writeOk = false;
  let publicReadOk = false;
  let cleanupOk = false;

  try {
    const putRes = await fetch(putUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/plain' },
      body: marker,
      signal: AbortSignal.timeout(10_000),
    });
    if (!putRes.ok) {
      return {
        ok: false,
        configured: true,
        writeOk: false,
        publicReadOk: false,
        cleanupOk: false,
        message: `Ghi file lên R2 thất bại (HTTP ${putRes.status}).`,
        hint: 'Kiểm tra lại Account ID, tên Bucket và quyền Object Read & Write của R2 API Token.',
      };
    }
    writeOk = true;

    const getRes = await fetch(publicUrl, { cache: 'no-store', signal: AbortSignal.timeout(10_000) });
    const body = getRes.ok ? await getRes.text() : '';
    publicReadOk = getRes.ok && body.trim() === marker;

    const delRes = await fetch(deleteUrl, { method: 'DELETE', signal: AbortSignal.timeout(10_000) }).catch(() => null);
    cleanupOk = Boolean(delRes && (delRes.ok || delRes.status === 204));

    if (!publicReadOk) {
      return {
        ok: false,
        configured: true,
        writeOk,
        publicReadOk: false,
        cleanupOk,
        message: `Đã ghi được file lên bucket nhưng không đọc được từ địa chỉ CDN công khai (HTTP ${getRes.status}).`,
        hint: 'Vào Cloudflare R2 → Bucket → Settings → bật "Public Development URL" (https://pub-xxxx.r2.dev) hoặc gắn Custom Domain rồi dán chính xác vào ô Địa chỉ CDN công khai.',
      };
    }

    return {
      ok: true,
      configured: true,
      writeOk,
      publicReadOk,
      cleanupOk,
      message: `Kết nối Cloudflare R2 thành công! Đã kiểm tra ghi file, đọc công khai qua ${config.cdnBase} và dọn file thử nghiệm.`,
    };
  } catch (err) {
    return {
      ok: false,
      configured: true,
      writeOk,
      publicReadOk,
      cleanupOk,
      message: `Không kết nối được tới Cloudflare R2: ${err instanceof Error ? err.message : 'Network error'}`,
      hint: 'Kiểm tra kết nối mạng ra ngoài từ máy chủ và đúng định dạng Account ID / CDN URL.',
    };
  }
}

export function getLocalUploadDir(): string {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, 'turbo.json'))) {
      const target = path.join(dir, '.local-data', 'uploads');
      fs.mkdirSync(target, { recursive: true });
      return target;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const fallback = path.join(process.cwd(), '.local-data', 'uploads');
  fs.mkdirSync(fallback, { recursive: true });
  return fallback;
}
