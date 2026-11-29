import { weddingWardrobePerson } from '@dco/shared';

// Disabled by default: single-photo reconstructed GLBs fuse hands/legs and smear profile/back heads.
export const weddingPhotoRigEnabled = process.env.NEXT_PUBLIC_WEDDING_PHOTO_RIG === '1';

export const weddingPhotoRigUrl = (reference: string, body: 'f' | 'm') =>
  `/assets/wedding-couple/rigged/${reference}-${body === 'f' ? 'bride' : 'groom'}.glb?v=${reference === '01' ? 5 : 3}`;

export function weddingPhotoWalkPace(personId?: string) {
  const person = weddingWardrobePerson(personId);
  if (!person) return undefined;
  if (person.body === 'f') return person.cut === 'ao-dai' ? 0.92 : 0.96;
  return person.cut === 'ao-dai' ? 1.08 : 1.18;
}
