import type { Walkthrough3DTemplateId } from '@dco/shared';

export type WalkwaySurface = 'planks' | 'brick' | 'pavers' | 'flagstone' | 'gravel' | 'sand' | 'runner' | 'mosaic' | 'glass' | 'cloud' | 'snow' | 'ice';

export const WALKWAY_MATERIAL = {
  planks:    { depth: 0.16, roughness: 0.70, relief: 0.012 },
  brick:     { depth: 0.09, roughness: 0.94, relief: 0.014 },
  pavers:    { depth: 0.11, roughness: 0.78, relief: 0.011 },
  flagstone: { depth: 0.12, roughness: 0.90, relief: 0.019 },
  gravel:    { depth: 0.04, roughness: 0.97, relief: 0.013 },
  sand:      { depth: 0.035, roughness: 0.99, relief: 0.006 },
  runner:    { depth: 0.025, roughness: 0.94, relief: 0.005 },
  mosaic:    { depth: 0.095, roughness: 0.56, relief: 0.011 },
  glass:     { depth: 0.17, roughness: 0.29, relief: 0.004 },
  cloud:     { depth: 0.09, roughness: 0.94, relief: 0.003 },
  snow:      { depth: 0.045, roughness: 0.95, relief: 0.007 },
  ice:       { depth: 0.15, roughness: 0.39, relief: 0.008 },
} as const satisfies Record<WalkwaySurface, { depth: number; roughness: number; relief: number }>;
type Footprint = 'avenue' | 'left' | 'right' | 'meander' | 'plaza' | 'landing' | 'causeway';
export type Landmark =
  | 'flower-rows' | 'orchard' | 'arbor' | 'specimen-tree' | 'split-fence' | 'cabin'
  | 'snowdrift' | 'summit' | 'ice-spires' | 'water-lights' | 'floating-blooms'
  | 'pavilions' | 'courtyard-wall' | 'pagoda' | 'hanging-lamps' | 'awning'
  | 'footbridge' | 'river-deck' | 'outrigger' | 'shells' | 'reef' | 'breakwater'
  | 'moorings' | 'sheer-rocks' | 'terraces' | 'glass-bays' | 'low-hedges'
  | 'nesting-birds' | 'cedar-island' | 'lunar-arch' | 'rock-garden' | 'bamboo-screen'
  | 'cloud-bank' | 'cloud-stairs' | 'floating-isle' | 'crystal-columns' | 'star-trails'
  | 'coach' | 'turrets' | 'canopy' | 'chandeliers' | 'fountains' | 'statues'
  | 'art-deco' | 'velvet-booths' | 'balconies' | 'cinema-seats' | 'jazz-tables'
  | 'marquee' | 'train-platform' | 'station-clock' | 'sculptures' | 'monochrome'
  | 'canvases' | 'record-shop' | 'post-office' | 'city-cafe' | 'neon-signs'
  | 'reflecting-pool' | 'bridge-lights' | 'dragon' | 'light-frames' | 'bent-frames'
  | 'moon' | 'karst' | 'bookcase' | 'rose-window' | 'planet' | 'roof-garden'
  | 'cascade' | 'sand-ridges' | 'reed-boats';

type RouteDesign = readonly [surface: WalkwaySurface, color: string, footprint: Footprint, landmark: Landmark, landmarkColor: string];

// An authored surface and a focal object for each invitation, independent of the reusable distant scenery.
export const WALKTHROUGH_ROUTES = {
  '3d-oai-huong': ['gravel', '#81717c', 'meander', 'flower-rows', '#9b79b8'],
  '3d-mua-dong-tuyet': ['snow', '#c5d8df', 'avenue', 'snowdrift', '#dfe9f1'],
  '3d-mua-thu': ['flagstone', '#9b674a', 'left', 'specimen-tree', '#cf7138'],
  '3d-ho-sen-hoa-dang': ['planks', '#69474b', 'causeway', 'water-lights', '#f8c47d'],
  '3d-rung-thong': ['gravel', '#70624c', 'right', 'split-fence', '#867050'],
  '3d-dem-trang': ['mosaic', '#3c466b', 'plaza', 'moon', '#e3e2db'],
  '3d-tren-may': ['cloud', '#f0d7e5', 'meander', 'cloud-bank', '#fae7f1'],
  '3d-vuon-hoa-dao': ['brick', '#915a51', 'plaza', 'arbor', '#e18d96'],
  '3d-co-truyen': ['brick', '#884642', 'landing', 'courtyard-wall', '#a05142'],
  '3d-rap-cuoi': ['runner', '#ecd2ce', 'avenue', 'canopy', '#f3dcd4'],
  '3d-hoang-thanh-hue': ['brick', '#a26954', 'avenue', 'courtyard-wall', '#c68d64'],
  '3d-pho-hoi-den-long': ['pavers', '#806454', 'right', 'hanging-lamps', '#cf6b31'],
  '3d-dinh-lang-cay-da': ['brick', '#77544b', 'plaza', 'specimen-tree', '#739051'],
  '3d-trang-an-thuy-dinh': ['flagstone', '#797b62', 'causeway', 'pavilions', '#b59a64'],
  '3d-nhat-binh-cung-dinh': ['mosaic', '#9c8162', 'landing', 'pavilions', '#b99448'],
  '3d-hang-thuan-chua-vang': ['pavers', '#aaa18a', 'avenue', 'pagoda', '#bba174'],
  '3d-rap-la-dua-mien-tay': ['planks', '#92724d', 'meander', 'canopy', '#729254'],
  '3d-cau-trau-que-huong': ['brick', '#9e694e', 'left', 'arbor', '#8f9857'],
  '3d-thang-long-hoang-kim': ['flagstone', '#9c8573', 'plaza', 'courtyard-wall', '#9f7254'],
  '3d-lua-ha-dong-son-do': ['runner', '#993f44', 'avenue', 'awning', '#d99a5b'],
  '3d-ben-nuoc-con-do': ['planks', '#746950', 'causeway', 'reed-boats', '#967a4f'],
  '3d-doi-huong-duong': ['gravel', '#bb9f66', 'right', 'flower-rows', '#eca92f'],
  '3d-vuon-hong-co-phap': ['gravel', '#c8ac99', 'plaza', 'arbor', '#c17385'],
  '3d-hoa-ban-tay-bac': ['flagstone', '#808479', 'left', 'terraces', '#ebd5db'],
  '3d-thung-lung-cam-tu-cau': ['flagstone', '#929699', 'meander', 'flower-rows', '#7788bb'],
  '3d-anh-dao-kyoto': ['pavers', '#91847d', 'left', 'footbridge', '#aa5147'],
  '3d-canh-dong-cuc-hoa-mi': ['gravel', '#bfb8a2', 'plaza', 'flower-rows', '#e9d9af'],
  '3d-vuon-cam-dia-trung-hai': ['brick', '#b58260', 'right', 'orchard', '#dfa04b'],
  '3d-mua-hoa-phuong-do': ['pavers', '#a5988a', 'avenue', 'specimen-tree', '#cf5742'],
  '3d-bai-bien-hoang-hon': ['sand', '#ca9c82', 'left', 'shells', '#ecd1bc'],
  '3d-phu-quoc-ngoc-trai': ['planks', '#baaa88', 'landing', 'outrigger', '#d5b99a'],
  '3d-ha-long-du-thuyen': ['planks', '#816853', 'avenue', 'karst', '#697d69'],
  '3d-santorini-vom-xanh': ['pavers', '#e0ddd1', 'meander', 'turrets', '#4e83b0'],
  '3d-dao-san-ho-nang-vang': ['glass', '#43968e', 'causeway', 'reef', '#e5866e'],
  '3d-mui-ne-doi-cat-hong': ['sand', '#c89079', 'meander', 'sand-ridges', '#d5a18a'],
  '3d-maldives-cau-go': ['planks', '#a99172', 'causeway', 'river-deck', '#a59176'],
  '3d-vach-da-bien-khoi': ['flagstone', '#6d747e', 'right', 'sheer-rocks', '#74838d'],
  '3d-rung-dua-ben-tre': ['planks', '#84704e', 'left', 'river-deck', '#80754d'],
  '3d-con-dao-sao-dem': ['sand', '#8a8791', 'meander', 'breakwater', '#696a83'],
  '3d-ben-du-thuyen-champagne': ['planks', '#c5ae8d', 'landing', 'moorings', '#e3cc9f'],
  '3d-sapa-may-nui': ['flagstone', '#87908a', 'right', 'terraces', '#859958'],
  '3d-dalat-nha-kinh-hoa': ['brick', '#9a7269', 'avenue', 'glass-bays', '#8da99b'],
  '3d-thac-ban-gioc': ['flagstone', '#6e7876', 'left', 'cascade', '#a9c8be'],
  '3d-doi-che-tan-cuong': ['gravel', '#9f8a60', 'right', 'terraces', '#677f47'],
  '3d-thao-nguyen-xanh': ['gravel', '#a19671', 'left', 'split-fence', '#9c8360'],
  '3d-rung-dom-dom': ['flagstone', '#515967', 'meander', 'water-lights', '#e4dd70'],
  '3d-thung-lung-ruou-vang': ['gravel', '#88715d', 'landing', 'arbor', '#765e7b'],
  '3d-ho-tuyen-lam': ['planks', '#7d7664', 'right', 'cedar-island', '#526e66'],
  '3d-nui-tuyet-thuy-si': ['flagstone', '#788e9a', 'left', 'summit', '#e3e9ef'],
  '3d-nha-go-bac-au': ['planks', '#755843', 'landing', 'cabin', '#976551'],
  '3d-song-hoai-tha-den': ['planks', '#886c56', 'causeway', 'water-lights', '#fac571'],
  '3d-ho-guom-the-huc': ['planks', '#a64236', 'causeway', 'reed-boats', '#a65141'],
  '3d-venice-gondola': ['pavers', '#9d8878', 'right', 'footbridge', '#c5b398'],
  '3d-suoi-nguon-rung-truc': ['flagstone', '#787e69', 'meander', 'bamboo-screen', '#6e8d4e'],
  '3d-ho-thien-nga': ['pavers', '#b9aead', 'plaza', 'nesting-birds', '#f3e9de'],
  '3d-dam-sen-trang': ['flagstone', '#9ba69f', 'left', 'floating-blooms', '#f1e7d8'],
  '3d-thuy-ta-cung-trang': ['mosaic', '#5c667e', 'landing', 'lunar-arch', '#b4b5c7'],
  '3d-ben-thuyen-hoa-tim': ['planks', '#88718d', 'right', 'outrigger', '#b68ebb'],
  '3d-vuon-nuoc-zen': ['flagstone', '#969993', 'landing', 'reflecting-pool', '#76a49b'],
  '3d-cuc-quang-bac-cuc': ['ice', '#639eae', 'meander', 'ice-spires', '#83d2cb'],
  '3d-lau-dai-pha-le': ['glass', '#9296ba', 'plaza', 'crystal-columns', '#c4b8e0'],
  '3d-ngan-ha-tinh-tu': ['glass', '#555c91', 'meander', 'planet', '#b8a8d2'],
  '3d-nac-thang-thien-duong': ['pavers', '#dcd6b9', 'landing', 'cloud-stairs', '#ebddbc'],
  '3d-khu-vuon-anh-trang': ['gravel', '#777383', 'left', 'lunar-arch', '#b0a9c4'],
  '3d-co-xe-co-tich': ['mosaic', '#c3a5be', 'right', 'coach', '#dcbaa0'],
  '3d-dao-noi-than-tien': ['flagstone', '#a191a7', 'meander', 'floating-isle', '#baa4ca'],
  '3d-cung-dien-anh-sang': ['glass', '#b398aa', 'avenue', 'light-frames', '#fbdaa7'],
  '3d-mua-sao-bang': ['glass', '#494d73', 'right', 'star-trails', '#d8c9ef'],
  '3d-vuong-quoc-bang-gia': ['ice', '#8da6c5', 'plaza', 'turrets', '#a4c5dc'],
  '3d-dai-sanh-pha-le': ['mosaic', '#c4b4ae', 'plaza', 'chandeliers', '#f5e9db'],
  '3d-thanh-duong-gothic': ['flagstone', '#868082', 'avenue', 'rose-window', '#aa8ab8'],
  '3d-cung-dien-versailles': ['mosaic', '#c4aa81', 'landing', 'fountains', '#c4b49a'],
  '3d-vuon-tuong-la-ma': ['flagstone', '#c0b5a0', 'right', 'statues', '#dfd0bc'],
  '3d-da-tiec-gatsby': ['mosaic', '#463f3c', 'avenue', 'art-deco', '#dfb16c'],
  '3d-biet-thu-ho-como': ['pavers', '#a99b86', 'left', 'balconies', '#ddd0a5'],
  '3d-sanh-nhung-hoang-gia': ['runner', '#75394e', 'landing', 'velvet-booths', '#87405e'],
  '3d-lau-dai-bavaria': ['flagstone', '#8a8380', 'meander', 'turrets', '#9a9bb0'],
  '3d-nha-hat-opera': ['runner', '#8c393e', 'plaza', 'balconies', '#ab7455'],
  '3d-san-trong-indochine': ['mosaic', '#748d82', 'right', 'low-hedges', '#68815f'],
  '3d-rap-chieu-phim': ['runner', '#593d53', 'avenue', 'cinema-seats', '#ae5d62'],
  '3d-chuyen-tau-thanh-xuan': ['planks', '#9a7655', 'landing', 'train-platform', '#c3935c'],
  '3d-bao-tang-my-thuat': ['mosaic', '#c9b6a4', 'plaza', 'sculptures', '#ded6c5'],
  '3d-thu-vien-co-dien': ['planks', '#786150', 'right', 'bookcase', '#a68563'],
  '3d-phong-tra-jazz': ['planks', '#654749', 'left', 'jazz-tables', '#a66f52'],
  '3d-san-ga-mua-dong': ['pavers', '#828891', 'avenue', 'station-clock', '#c3b8a6'],
  '3d-trien-lam-den-trang': ['mosaic', '#ccc9c3', 'landing', 'monochrome', '#484951'],
  '3d-tiem-dia-than': ['mosaic', '#7f655f', 'left', 'record-shop', '#c67e61'],
  '3d-buu-dien-sai-gon': ['mosaic', '#b99d73', 'avenue', 'post-office', '#a38657'],
  '3d-san-khau-broadway': ['runner', '#62363e', 'landing', 'marquee', '#e9b663'],
  '3d-xuong-ve-mau-nuoc': ['planks', '#af927a', 'meander', 'canvases', '#b598bd'],
  '3d-rooftop-sai-gon': ['pavers', '#455371', 'landing', 'roof-garden', '#779379'],
  '3d-cau-anh-sao': ['glass', '#548b9a', 'causeway', 'bridge-lights', '#7ce5db'],
  '3d-trien-lam-kinh': ['glass', '#8daaa9', 'avenue', 'bent-frames', '#c9dbdb'],
  '3d-penthouse-vo-cuc': ['mosaic', '#8c8993', 'plaza', 'reflecting-pool', '#668c9e'],
  '3d-pho-di-bo-neon': ['pavers', '#57576e', 'right', 'neon-signs', '#e36db5'],
  '3d-vuon-toi-gian-zen': ['gravel', '#aea994', 'meander', 'rock-garden', '#8c897e'],
  '3d-studio-anh-sang': ['mosaic', '#5b566b', 'right', 'light-frames', '#efe1cf'],
  '3d-ca-phe-goc-pho': ['pavers', '#9d816b', 'left', 'city-cafe', '#829175'],
  '3d-cau-rong-song-han': ['pavers', '#88755b', 'causeway', 'dragon', '#e6ac4b'],
  '3d-khong-gian-kien-truc': ['flagstone', '#9f9f98', 'avenue', 'bent-frames', '#b2aba1'],
} as const satisfies Record<Walkthrough3DTemplateId, RouteDesign>;

export const ROUTE_FOOTPRINTS = {
  avenue:   [2.25, 0,    0,    0    ],
  left:     [2.15, -0.7, -1,   0.4  ],
  right:    [2.25, 0.8,  0.98, -0.35],
  meander:  [1.94, -0.6, 1.13, -0.55],
  plaza:    [2.36, 0.2,  0.05, 0    ],
  landing:  [2.30, 0.27, -0.4, 0.1  ],
  causeway: [2.31, 0,    0,    0    ],
} as const;

export function getWalkwaySection(id: Walkthrough3DTemplateId, z: number, stageZ: number) {
  const [, , footprint] = WALKTHROUGH_ROUTES[id];
  const [width, first, middle, last] = ROUTE_FOOTPRINTS[footprint];
  const controls = [0, first, middle, last, 0];
  const progress = Math.max(0, Math.min(1, (-z - 6) / (-stageZ - 8.4)));
  const index = Math.min(3, Math.floor(progress * 4));
  const blend = (1 - Math.cos((progress * 4 - index) * Math.PI)) / 2;
  const x = controls[index] + (controls[index + 1] - controls[index]) * blend;
  const swell = footprint === 'plaza'
    ? 2.05 * Math.exp(-Math.pow((progress - 0.50) / 0.14, 2))
    : footprint === 'landing'
      ? 1.11 * Math.exp(-Math.pow((progress - 0.85) / 0.14, 2))
      : 0;
  return { x, width: width + swell };
}
