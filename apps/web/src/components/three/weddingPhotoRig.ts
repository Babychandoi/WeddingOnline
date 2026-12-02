import { weddingWardrobePerson } from '@dco/shared';

// Disabled by default: legacy single-photo reconstructed GLBs fuse hands/legs and smear profile/back heads.
export const weddingPhotoRigEnabled = process.env.NEXT_PUBLIC_WEDDING_PHOTO_RIG === '1';

export const weddingPhotoRigUrl = (reference: string, body: 'f' | 'm') =>
  `/assets/wedding-couple/rigged/${reference}-${body === 'f' ? 'bride' : 'groom'}.glb?v=${reference === '01' ? 5 : 3}`;

// Reference-faithful full PBR 3D rigged wedding couple GLBs (Bip01 skeleton, Meshopt + 2K WebP PBR).
export const WEDDING_HQ_REFERENCES = new Set<string>(['01', '02', '03', '04', '05', '06', '07', '08', '09', '10']);
export const WEDDING_HQ_VERSION = 'hq-3';

export function hasWeddingHqModel(reference: string): boolean {
  return WEDDING_HQ_REFERENCES.has(reference);
}

export function weddingHqModelUrl(reference: string, body: 'f' | 'm'): string {
  return `/assets/wedding-couple/hq/${reference}-${body === 'f' ? 'bride' : 'groom'}.glb?v=${WEDDING_HQ_VERSION}`;
}

export function weddingPhotoWalkPace(personId?: string) {
  const person = weddingWardrobePerson(personId);
  if (!person) return undefined;
  if (person.body === 'f') return person.cut === 'ao-dai' ? 0.92 : 0.96;
  return person.cut === 'ao-dai' ? 1.08 : 1.18;
}
