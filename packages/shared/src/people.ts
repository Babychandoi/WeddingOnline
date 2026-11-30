/**
 * Realistic people (Microsoft Rocketbox, MIT) a guest can choose to attend as. Converted by
 * scripts/convert-rocketbox.mjs into apps/web/public/assets/people/<id>.glb (+ <id>.webp portrait).
 */
export interface PersonInfo {
  id: string;
  body: 'f' | 'm';
  /** Short description for the picker (outfit, look) */
  label?: string;
}

/** Dressed-up looks first: suits and party wear suit a wedding best */
export const PEOPLE: PersonInfo[] = [
  { id: 'business_female_01', body: 'f', label: 'Vest đen' },
  { id: 'business_female_02', body: 'f', label: 'Vest đỏ đô' },
  { id: 'business_female_03', body: 'f', label: 'Vest nâu, chân váy' },
  { id: 'business_female_04', body: 'f', label: 'Vest đen thanh lịch' },
  { id: 'female_party_02', body: 'f', label: 'Đầm ngắn họa tiết' },
  { id: 'female_party_01', body: 'f', label: 'Áo hai dây, quần short' },
  { id: 'female_adult_15', body: 'f', label: 'Sơ mi xanh, chân váy' },
  { id: 'female_adult_11', body: 'f', label: 'Đầm nâu, bốt' },
  { id: 'female_adult_14', body: 'f', label: 'Blazer be' },
  { id: 'female_adult_05', body: 'f', label: 'Vest hồng nhạt' },
  { id: 'female_adult_02', body: 'f', label: 'Áo trắng, chân váy jean' },
  { id: 'female_adult_03', body: 'f', label: 'Áo hai dây tím' },
  { id: 'female_adult_01', body: 'f', label: 'Sơ mi hồng, jean' },
  { id: 'female_adult_04', body: 'f', label: 'Áo khoác da nâu' },
  { id: 'female_adult_07', body: 'f', label: 'Áo khoác nâu, bốt' },
  { id: 'female_adult_08', body: 'f', label: 'Áo thun xám, jean' },
  { id: 'female_adult_09', body: 'f', label: 'Áo khoác len xám' },
  { id: 'female_adult_12', body: 'f', label: 'Áo khoác đen, quần short' },
  { id: 'female_adult_13', body: 'f', label: 'Gile xám, jean' },
  { id: 'female_adult_17', body: 'f', label: 'Áo thun xanh lá' },
  { id: 'female_adult_06', body: 'f', label: 'Khăn hijab, áo dài' },
  { id: 'female_adult_10', body: 'f', label: 'Áo choàng abaya' },
  { id: 'female_adult_16', body: 'f', label: 'Áo choàng burqa' },
  { id: 'business_male_01', body: 'm', label: 'Vest đen, cà vạt đỏ' },
  { id: 'business_male_02', body: 'm', label: 'Vest xanh navy' },
  { id: 'business_male_03', body: 'm', label: 'Vest đen, cà vạt xanh' },
  { id: 'business_male_05', body: 'm', label: 'Vest đen, cà vạt tím' },
  { id: 'business_male_04', body: 'm', label: 'Gile đen, sơ mi xám' },
  { id: 'business_male_06', body: 'm', label: 'Sơ mi trắng, quần tây' },
  { id: 'business_male_07', body: 'm', label: 'Sơ mi trắng, cà vạt' },
  { id: 'male_adult_03', body: 'm', label: 'Blazer xám' },
  { id: 'male_adult_08', body: 'm', label: 'Sơ mi xanh nhạt' },
  { id: 'male_adult_14', body: 'm', label: 'Sơ mi xám, quần kaki' },
  { id: 'male_adult_11', body: 'm', label: 'Sơ mi xanh rêu' },
  { id: 'male_adult_02', body: 'm', label: 'Áo len be' },
  { id: 'male_adult_06', body: 'm', label: 'Áo len đỏ' },
  { id: 'male_adult_13', body: 'm', label: 'Áo len họa tiết' },
  { id: 'male_adult_07', body: 'm', label: 'Áo khoác xám' },
  { id: 'male_adult_10', body: 'm', label: 'Áo khoác đỏ' },
  { id: 'male_adult_04', body: 'm', label: 'Áo khoác đen' },
  { id: 'male_adult_05', body: 'm', label: 'Áo gile kaki' },
  { id: 'male_adult_12', body: 'm', label: 'Áo khoác jean' },
  { id: 'male_adult_09', body: 'm', label: 'Áo thun đen' },
  { id: 'male_adult_16', body: 'm', label: 'Áo thun xanh' },
  { id: 'male_adult_17', body: 'm', label: 'Áo khoác xanh trắng' },
  { id: 'male_adult_18', body: 'm', label: 'Hoodie xám' },
  { id: 'male_adult_20', body: 'm', label: 'Hoodie nâu' },
  { id: 'male_adult_01', body: 'm', label: 'Áo polo, quần short' },
  { id: 'male_adult_15', body: 'm', label: 'Áo kurta trắng' },
  { id: 'male_adult_19', body: 'm', label: 'Áo dishdasha, khăn đỏ' },
  { id: 'male_adult_21', body: 'm', label: 'Áo dishdasha trắng' },
];

export const PERSON_IDS = PEOPLE.map((p) => p.id);

/** A known person id, or '' (the stylised, drawn figure) */
export function sanitizePersonId(value: unknown): string {
  return typeof value === 'string' && PERSON_IDS.includes(value) ? value : '';
}

/* ───────────────────────── The couple ───────────────────────── */

/**
 * Real people the bride can be. Each wears her own top (white or blush) with a full ivory
 * gown, veil and tiara added over it in the hall (Rocketbox has no wedding dress).
 */
export const BRIDE_PEOPLE: PersonInfo[] = [
  { id: 'female_adult_02', body: 'f', label: 'Tóc đen búi, áo trắng' },
  { id: 'female_party_01', body: 'f', label: 'Tóc vàng, áo hai dây trắng' },
  { id: 'female_adult_05', body: 'f', label: 'Tóc đen, áo hồng phấn' },
];

/** Real people the groom can be: suits, the red tie first */
export const GROOM_PEOPLE: PersonInfo[] = [
  { id: 'business_male_01', body: 'm', label: 'Vest đen, cà vạt đỏ' },
  { id: 'business_male_02', body: 'm', label: 'Vest xanh navy' },
  { id: 'business_male_03', body: 'm', label: 'Vest đen, cà vạt xanh' },
  { id: 'business_male_05', body: 'm', label: 'Vest đen, cà vạt tím' },
  { id: 'male_adult_03', body: 'm', label: 'Blazer xám' },
];

export const DEFAULT_BRIDE_PERSON = BRIDE_PEOPLE[0].id;
export const DEFAULT_GROOM_PERSON = GROOM_PEOPLE[0].id;

type CoupleRole = 'BRIDE' | 'GROOM';

export interface WeddingWardrobePerson extends PersonInfo {
  baseId: string;
  /** Optional alternate Rocketbox head+hair rig grafted onto baseId's identical 80-bone skeleton */
  headId?: string;
  reference: string;
  fabric: string;
  accent: string;
  cut: 'ao-dai' | 'ball' | 'line' | 'column' | 'mermaid' | 'suit';
  finish: 'silk' | 'lace' | 'tulle' | 'linen' | 'beaded' | 'velvet';
  veil?: boolean;
}

interface WeddingWardrobePreset {
  id: string;
  label: string;
  description: string;
  image: string;
  bride: WeddingWardrobePerson;
  groom: WeddingWardrobePerson;
}

type Garment = Pick<WeddingWardrobePerson, 'baseId' | 'headId' | 'fabric' | 'accent' | 'cut' | 'finish' | 'veil'>;

function weddingLook(id: string, label: string, description: string, bride: Garment, groom: Garment): WeddingWardrobePreset {
  return {
    id, label, description,
    image: `/assets/wedding-couple/${id}.webp`,
    bride: { ...bride, id: `wed-${id}-bride`, body: 'f', reference: id, label },
    groom: { ...groom, id: `wed-${id}-groom`, body: 'm', reference: id, label },
  };
}

export const WEDDING_WARDROBE = [
  weddingLook('01', 'Hỷ phục son vàng', 'Áo dài đỏ thêu vàng · Áo dài xanh chàm',
    { baseId: 'female_adult_11', cut: 'ao-dai', finish: 'silk', fabric: '#a71827', accent: '#dfa94f' },
    { baseId: 'business_male_02', cut: 'ao-dai', finish: 'silk', fabric: '#1f324d', accent: '#5c7496' }),
  weddingLook('02', 'Lễ gia tiên ngọc trai', 'Áo dài ngọc trai · Áo dài gấm nâu đồng',
    { baseId: 'female_adult_11', cut: 'ao-dai', finish: 'beaded', fabric: '#f6eee2', accent: '#e4cdb1' },
  { baseId: 'business_male_02', headId: 'male_adult_10', cut: 'ao-dai', finish: 'silk', fabric: '#7d5238', accent: '#aa7c58' }),
  weddingLook('03', 'Vương miện ngà', 'Váy bồng trễ vai · Tuxedo đen',
    { baseId: 'female_party_01', headId: 'female_adult_08', cut: 'ball', finish: 'silk', fabric: '#fcf4e8', accent: '#eadbc8', veil: true },
    { baseId: 'business_male_02', cut: 'suit', finish: 'silk', fabric: '#14151a', accent: '#121216' }),
  weddingLook('04', 'Ren cổ điển', 'Váy ren chữ A · Vest xanh ô liu',
    { baseId: 'female_party_01', headId: 'female_adult_08', cut: 'line', finish: 'lace', fabric: '#f7eee3', accent: '#dfc7ae' },
  { baseId: 'business_male_02', headId: 'male_adult_10', cut: 'suit', finish: 'linen', fabric: '#424934', accent: '#dfd0b4' }),
  weddingLook('05', 'Satin tối giản', 'Váy satin dáng suông · Vest xanh navy',
    { baseId: 'female_party_01', headId: 'female_adult_11', cut: 'column', finish: 'silk', fabric: '#eadac4', accent: '#f6ead9' },
    { baseId: 'business_male_02', cut: 'suit', finish: 'silk', fabric: '#1e2c44', accent: '#dce6f2' }),
  weddingLook('06', 'Tiệc vườn hoa nhí', 'Váy voan thêu hoa · Vest xanh sage',
    { baseId: 'female_party_01', headId: 'female_adult_08', cut: 'line', finish: 'tulle', fabric: '#f3e3df', accent: '#c06b7f' },
  { baseId: 'business_male_02', headId: 'male_adult_10', cut: 'suit', finish: 'linen', fabric: '#8a9881', accent: '#f3ece0' }),
  weddingLook('07', 'Cưới biển mùa hè', 'Váy chiffon nhẹ · Vest linen màu cát',
  { baseId: 'female_party_01', headId: 'female_adult_03', cut: 'line', finish: 'tulle', fabric: '#fcf8ec', accent: '#e9dcc3' },
  { baseId: 'business_male_02', headId: 'male_adult_10', cut: 'suit', finish: 'linen', fabric: '#c9b79c', accent: '#f5efe4' }),
  weddingLook('08', 'Dạ tiệc champagne', 'Váy đuôi cá đính hạt · Tuxedo trắng',
    { baseId: 'female_party_01', headId: 'female_adult_11', cut: 'mermaid', finish: 'beaded', fabric: '#cfa97a', accent: '#eed6aa' },
    { baseId: 'business_male_02', cut: 'suit', finish: 'silk', fabric: '#f4efe4', accent: '#15151a' }),
  weddingLook('09', 'Lụa hồng ngày cưới', 'Áo dài hồng sen · Áo dài xanh lá đậm',
    { baseId: 'female_adult_08', cut: 'ao-dai', finish: 'silk', fabric: '#d8919e', accent: '#f5c6cf' },
  { baseId: 'business_male_02', headId: 'male_adult_10', cut: 'ao-dai', finish: 'silk', fabric: '#1e4d3b', accent: '#4d7c65' }),
  weddingLook('10', 'Tiệc cưới sang trọng', 'Váy vai lệch · Tuxedo nhung đỏ burgundy',
    { baseId: 'female_party_01', headId: 'female_adult_11', cut: 'column', finish: 'silk', fabric: '#f8f1e6', accent: '#dfc9b5' },
    { baseId: 'business_male_02', cut: 'suit', finish: 'velvet', fabric: '#4d1424', accent: '#15151a' }),
] as const;

const weddingPeople = new Map<string, WeddingWardrobePerson>(
  WEDDING_WARDROBE.flatMap(({ bride, groom }) => [[bride.id, bride], [groom.id, groom]]),
);

export function weddingWardrobePerson(id: string | undefined | null): WeddingWardrobePerson | undefined {
  return id ? weddingPeople.get(id) : undefined;
}

export function isCouplePersonId(role: CoupleRole, value: unknown): value is string {
  if (typeof value !== 'string') return false;
  if (value === '') return true;
  const wardrobePerson = weddingWardrobePerson(value);
  if (wardrobePerson) return wardrobePerson.body === (role === 'BRIDE' ? 'f' : 'm');
  const list = role === 'BRIDE' ? BRIDE_PEOPLE : GROOM_PEOPLE;
  return list.some((p) => p.id === value);
}

/**
 * Who the bride or groom appears as. Not chosen yet → the default real person;
 * '' → the drawn figure (red áo dài / white gown); unknown ids fall back to the default.
 */
export function couplePersonId(role: CoupleRole, chosen: unknown): string {
  if (isCouplePersonId(role, chosen)) return chosen;
  return role === 'BRIDE' ? DEFAULT_BRIDE_PERSON : DEFAULT_GROOM_PERSON;
}

/** Eye centers + mouth center on a 256px upright view of each base Rocketbox head atlas */
export const HEAD_UV_ANCHORS: Record<string, readonly [[number, number], [number, number], [number, number]]> = {
  female_adult_02: [[109.8, 72.2], [145.5, 72.2], [128.0, 101.0]],
  female_adult_03: [[110.5, 72.3], [145.4, 72.2], [127.8, 103.2]],
  female_adult_05: [[109.1, 71.2], [145.8, 71.2], [127.6, 102.7]],
  female_adult_07: [[109.5, 71.8], [145.5, 71.8], [128.3, 103.1]],
  female_adult_08: [[110.9, 70.1], [144.3, 70.1], [128.6, 103.3]],
  female_adult_11: [[110.5, 72.2], [145.4, 72.2], [127.8, 103.2]],
  female_party_01: [[110.2, 71.8], [145.6, 72.0], [128.0, 103.0]],
  female_party_02: [[110.4, 71.6], [145.1, 71.4], [128.0, 104.0]],
  business_male_01: [[110.5, 71.5], [144.9, 71.9], [128.0, 102.0]],
  business_male_02: [[110.0, 72.3], [145.5, 72.3], [127.8, 103.2]],
  business_male_03: [[110.4, 71.6], [145.0, 72.2], [128.0, 103.0]],
  business_male_05: [[110.1, 71.4], [146.5, 72.0], [128.0, 102.0]],
  male_adult_10: [[110.0, 72.0], [146.0, 72.0], [128.0, 102.0]],
};

export const DEFAULT_HEAD_UV_ANCHOR: readonly [[number, number], [number, number], [number, number]] = [
  [110.2, 71.8],
  [145.6, 72.0],
  [128.0, 103.0],
];

/**
 * Validates custom 3D couple face portrait URLs saved on ceremonyConfig.
 * Returns undefined for invalid input, null to clear, or sanitized URL string.
 */
export function sanitizeCoupleFaceUrl(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  if (typeof value !== 'string' || value.length > 512) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) return undefined;
  if (trimmed.startsWith('/api/r2/local-upload?')) return trimmed;
  if (/^\/api\/r2\/face\?key=[a-zA-Z0-9%/_.-]+$/.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}
