import type { WalkthroughScenery } from './walkthroughScenery';
import { WALKTHROUGH_SCENERY } from './walkthroughScenery';
import type { Walkthrough3DTheme } from './themes3d';
import { WALKTHROUGH_ROUTES, type WalkwaySurface } from './walkthroughRoute';

type SurfaceArt =
  | 'moss' | 'flagstone' | 'basalt' | 'snow'
  | 'sand' | 'driftwood' | 'tidal' | 'limestone'
  | 'marble' | 'velvet' | 'parquet' | 'carved'
  | 'quartz' | 'ice' | 'cloud' | 'meteor'
  | 'brick' | 'teak' | 'slate' | 'mosaic'
  | 'dune' | 'cliff' | 'pond' | 'gravel';

type PaintedSky =
  | 'sky-nebula' | 'sky-cloud' | 'sky-sunset' | 'sky-tropical'
  | 'sky-aurora' | 'sky-garden' | 'sky-city' | 'sky-alpine';

type Light = 'garden' | 'coast' | 'twilight' | 'hall' | 'wintry' | 'dream' | 'city';

interface WorldArt {
  ground: SurfaceArt;
  architecture: SurfaceArt;
  terrain: SurfaceArt;
  light: Light;
  sky?: PaintedSky;
  water?: 'tidal' | 'pond';
}

const WORLD_ART = {
  field:         { ground: 'moss',       architecture: 'teak',      terrain: 'flagstone', light: 'garden', sky: 'sky-garden' },
  blossom:       { ground: 'moss',       architecture: 'brick',     terrain: 'flagstone', light: 'garden', sky: 'sky-garden' },
  orchard:       { ground: 'moss',       architecture: 'limestone', terrain: 'flagstone', light: 'garden', sky: 'sky-garden' },
  woodland:      { ground: 'moss',       architecture: 'teak',      terrain: 'basalt',    light: 'garden' },
  alpine:        { ground: 'snow',       architecture: 'ice',       terrain: 'basalt',    light: 'wintry', sky: 'sky-alpine' },
  highlands:     { ground: 'moss',       architecture: 'slate',     terrain: 'basalt',    light: 'garden', sky: 'sky-alpine' },
  farmland:      { ground: 'moss',       architecture: 'brick',     terrain: 'flagstone', light: 'garden' },
  waterfall:     { ground: 'flagstone',  architecture: 'slate',     terrain: 'basalt',    light: 'wintry', water: 'pond' },
  coast:         { ground: 'sand',       architecture: 'driftwood', terrain: 'sand',      light: 'coast', sky: 'sky-tropical', water: 'tidal' },
  cliff:         { ground: 'gravel',     architecture: 'slate',     terrain: 'cliff',     light: 'twilight', sky: 'sky-city', water: 'tidal' },
  karst:         { ground: 'limestone',  architecture: 'teak',      terrain: 'cliff',     light: 'garden', water: 'pond' },
  marina:        { ground: 'sand',       architecture: 'driftwood', terrain: 'sand',      light: 'coast', sky: 'sky-tropical', water: 'tidal' },
  'island-village': { ground: 'limestone', architecture: 'limestone', terrain: 'cliff',  light: 'coast', sky: 'sky-tropical', water: 'tidal' },
  dunes:         { ground: 'dune',       architecture: 'driftwood', terrain: 'dune',      light: 'coast', sky: 'sky-sunset' },
  coconut:       { ground: 'sand',       architecture: 'driftwood', terrain: 'sand',      light: 'coast', sky: 'sky-tropical', water: 'pond' },
  pond:          { ground: 'moss',       architecture: 'teak',      terrain: 'flagstone', light: 'twilight', water: 'pond' },
  lake:          { ground: 'moss',       architecture: 'teak',      terrain: 'basalt',    light: 'garden', water: 'pond' },
  'river-bridge':{ ground: 'flagstone',  architecture: 'teak',      terrain: 'basalt',    light: 'twilight', water: 'pond' },
  canal:         { ground: 'limestone',  architecture: 'brick',     terrain: 'limestone', light: 'twilight', sky: 'sky-city', water: 'pond' },
  zen:           { ground: 'gravel',     architecture: 'flagstone', terrain: 'basalt',    light: 'garden', water: 'pond' },
  celestial:     { ground: 'meteor',     architecture: 'quartz',    terrain: 'meteor',    light: 'dream', sky: 'sky-nebula' },
  'sky-islands': { ground: 'cloud',      architecture: 'marble',    terrain: 'cloud',     light: 'dream', sky: 'sky-cloud' },
  crystal:       { ground: 'quartz',     architecture: 'quartz',    terrain: 'ice',       light: 'dream', sky: 'sky-nebula' },
  fairytale:     { ground: 'moss',       architecture: 'carved',    terrain: 'limestone', light: 'dream', sky: 'sky-cloud' },
  citadel:       { ground: 'brick',      architecture: 'brick',     terrain: 'flagstone', light: 'hall' },
  'lantern-street': { ground: 'brick',   architecture: 'teak',      terrain: 'flagstone', light: 'twilight', sky: 'sky-city' },
  'river-village': { ground: 'moss',     architecture: 'driftwood', terrain: 'flagstone', light: 'coast', water: 'pond' },
  glasshouse:    { ground: 'flagstone',  architecture: 'slate',     terrain: 'limestone', light: 'garden', sky: 'sky-garden' },
  colonnade:     { ground: 'mosaic',     architecture: 'carved',    terrain: 'marble',    light: 'hall' },
  ballroom:      { ground: 'parquet',    architecture: 'carved',    terrain: 'marble',    light: 'hall' },
  cathedral:     { ground: 'flagstone',  architecture: 'carved',    terrain: 'basalt',    light: 'hall' },
  stage:         { ground: 'parquet',    architecture: 'velvet',    terrain: 'marble',    light: 'twilight' },
  'art-gallery': { ground: 'marble',     architecture: 'limestone', terrain: 'marble',    light: 'city' },
  library:       { ground: 'parquet',    architecture: 'teak',      terrain: 'flagstone', light: 'hall' },
  rail:          { ground: 'slate',      architecture: 'teak',      terrain: 'gravel',    light: 'twilight', sky: 'sky-city' },
  skyline:       { ground: 'slate',      architecture: 'slate',     terrain: 'marble',    light: 'city', sky: 'sky-city' },
  'city-street': { ground: 'brick',      architecture: 'limestone', terrain: 'slate',     light: 'city', sky: 'sky-city' },
  'city-bridge': { ground: 'slate',      architecture: 'slate',     terrain: 'basalt',    light: 'city', sky: 'sky-city', water: 'pond' },
} satisfies Record<WalkthroughScenery, WorldArt>;

const ROUTE_ART: Record<WalkwaySurface, SurfaceArt> = {
  planks: 'teak', brick: 'brick', pavers: 'limestone', flagstone: 'flagstone',
  gravel: 'gravel', sand: 'sand', runner: 'velvet', mosaic: 'mosaic',
  glass: 'quartz', cloud: 'cloud', snow: 'snow', ice: 'ice',
};

export const ART_LIGHTS = {
  garden:   { key: '#ffe6cd', fill: '#b0c9ed', keyPower: 1.32, fillPower: 0.42, ambient: 0.94 },
  coast:    { key: '#ffe4be', fill: '#9ce7ee', keyPower: 1.53, fillPower: 0.58, ambient: 0.92 },
  twilight: { key: '#ffc490', fill: '#8fa7f3', keyPower: 1.12, fillPower: 0.51, ambient: 1.00 },
  hall:     { key: '#ffe2b3', fill: '#dbc8ff', keyPower: 1.19, fillPower: 0.54, ambient: 0.98 },
  wintry:   { key: '#e3efff', fill: '#ffcea9', keyPower: 1.42, fillPower: 0.51, ambient: 0.91 },
  dream:    { key: '#dfc5ff', fill: '#76a9f3', keyPower: 1.32, fillPower: 0.72, ambient: 0.92 },
  city:     { key: '#ffdfc7', fill: '#81b6ff', keyPower: 1.15, fillPower: 0.64, ambient: 0.97 },
} as const;

export function artAsset(name: SurfaceArt | PaintedSky) {
  return `/invitation-3d/artwork/${name}.webp`;
}

export function getWalkthroughArt(theme: Walkthrough3DTheme) {
  const world = WALKTHROUGH_SCENERY[theme.id];
  const base: WorldArt = WORLD_ART[world];
  const [surface] = WALKTHROUGH_ROUTES[theme.id];
  let { ground, architecture, terrain, light, sky, water } = base;
  let route = ROUTE_ART[surface];

  if (surface === 'planks') {
    if (light === 'coast' || world === 'river-bridge' || world === 'lake') route = 'driftwood';
    else if (world === 'library' || world === 'art-gallery' || world === 'stage') route = 'parquet';
  }
  if (world === 'dunes') route = 'dune';
  if (world === 'celestial' && surface === 'mosaic') route = 'meteor';
  if (world === 'coast' && theme.skyMood === 'sunset-ocean') sky = 'sky-sunset';

  switch (theme.id) {
    case '3d-phu-quoc-ngoc-trai':
    case '3d-dao-san-ho-nang-vang':
      sky = 'sky-tropical'; break;
    case '3d-con-dao-sao-dem':
      sky = undefined; light = 'twilight'; ground = 'gravel'; terrain = 'basalt'; break;
    case '3d-ben-du-thuyen-champagne':
      light = 'twilight'; ground = 'parquet'; route = 'teak'; break;
    case '3d-cuc-quang-bac-cuc':
      sky = 'sky-aurora'; light = 'dream'; ground = 'snow'; terrain = 'ice'; break;
    case '3d-vuong-quoc-bang-gia':
      sky = 'sky-alpine'; terrain = 'ice'; break;
    case '3d-dem-trang':
      sky = 'sky-aurora'; break;
    case '3d-khu-vuon-anh-trang':
      sky = 'sky-garden'; ground = 'moss'; light = 'twilight'; break;
    case '3d-nac-thang-thien-duong':
      route = 'marble'; break;
    case '3d-cung-dien-anh-sang':
      sky = 'sky-cloud'; light = 'twilight'; ground = 'marble'; architecture = 'carved'; break;
    case '3d-sanh-nhung-hoang-gia':
      architecture = 'velvet'; ground = 'parquet'; break;
    case '3d-dai-sanh-pha-le':
      ground = 'marble'; route = 'marble'; break;
    case '3d-da-tiec-gatsby':
      ground = 'mosaic'; architecture = 'teak'; break;
    case '3d-biet-thu-ho-como':
    case '3d-san-trong-indochine':
      sky = 'sky-garden'; break;

  }

  return { ground, architecture, terrain, light, sky, water, route, shoreline: world === 'coast' && !theme.hasWaterSurface };
}
