"""Rebuild all Phase 2 studio-grade face, cloth, garment, normal, roughness, and sheer-sleeve atlases for Wedding Wardrobe 01..10.

Bakes real 1536x1536 photorealistic embroidery, jacquard brocade, Chantilly lace, beaded sequins,
draped satin folds, 3D tangent-space normal maps from reconstruction/*.glb, per-pixel roughness maps,
true RGBA sheer lace/tulle sleeves, open-collar groom shirts, olive 3-piece waistcoat, and seamless
bare-shoulder female_adult_11 skin.
Only requires: Pillow, NumPy, SciPy.
"""

import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageColor
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter, map_coordinates, sobel

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'apps/web/public/assets'
LOOKS = ASSETS / 'wedding-couple'
RECON = LOOKS / 'reconstruction'
SCRATCH = Path(r'C:\Users\phong\.gemini\antigravity\brain\d2f59e21-6498-4796-ae9e-7a6186c4a879\scratch')
LANDMARKS_JSON = SCRATCH / 'flow_landmarks.json'
MALE02_MESH_JSON = SCRATCH / 'male02_body_mesh.json'

# Measured directly on 512px upright head textures, normalized to 256px reference:
ANCHORS_256 = {
    'female_adult_03': [(110.5, 72.3), (145.4, 72.2), (127.8, 90.1), (127.8, 103.2)],
    'female_adult_11': [(110.5, 72.2), (145.4, 72.2), (127.9, 90.6), (127.8, 103.2)],
    'female_adult_08': [(110.9, 70.1), (144.3, 70.1), (127.7, 90.3), (128.6, 103.3)],
    'female_adult_07': [(109.5, 71.8), (145.5, 71.8), (127.7, 90.2), (128.3, 103.1)],
    'female_adult_05': [(109.1, 71.2), (145.8, 71.2), (127.1, 90.0), (127.6, 102.7)],
    'business_male_02': [(110.0, 72.3), (145.5, 72.3), (128.0, 90.3), (127.8, 103.2)],
    'male_adult_10': [(110.0, 72.0), (146.0, 72.0), (128.0, 90.1), (128.0, 102.0)],
}

# Per-look geometry & real studio Rocketbox head+hair / bare-shoulder body pairing:
BRIDE_SPECS = {
    '01': {
        'baseId': 'female_adult_11', 'headId': 'female_adult_11', 'cut': 'ao-dai', 'fabric': '#a71827', 'accent': '#dfa94f',
        'yTop': 1.428, 'yWaist': 1.12, 'yBot': 0.150, 'coreTop': 0.118, 'coreWaist': 0.106, 'coreBot': 0.158,
        'hasSleeve': True, 'sleeveX': (0.134, 0.186), 'sleeveY': (0.89, 1.35), 'rejectSkin': True,
        'goldRoughness': True, 'normalStrength': 1.35, 'reliefGain': 1.15,
    },
    '02': {
        'baseId': 'female_adult_11', 'headId': 'female_adult_11', 'cut': 'ao-dai', 'fabric': '#f6eee2', 'accent': '#e4cdb1',
        'yTop': 1.412, 'yWaist': 1.10, 'yBot': 0.120, 'coreTop': 0.112, 'coreWaist': 0.100, 'coreBot': 0.148,
        'hasSleeve': True, 'sleeveX': (0.122, 0.175), 'sleeveY': (0.88, 1.34), 'rejectSkin': True,
        'normalStrength': 0.95, 'reliefGain': 0.72,
    },
    '03': {
        'baseId': 'female_party_01', 'headId': 'female_adult_08', 'cut': 'ball', 'fabric': '#fcf4e8', 'accent': '#eadbc8',
        'yTop': 1.255, 'yWaist': 1.08, 'yBot': 0.045, 'coreTop': 0.112, 'coreWaist': 0.098, 'coreBot': 0.300,
        'hasSleeve': False, 'rejectSkin': True, 'rejectAllSkin': True,
        'normalStrength': 1.25, 'reliefGain': 0.70,
    },
    '04': {
        'baseId': 'female_party_01', 'headId': 'female_adult_08', 'cut': 'line', 'fabric': '#f7eee3', 'accent': '#dfc7ae', 'laceSleeve': True,
        'yTop': 1.312, 'yWaist': 1.10, 'yBot': 0.045, 'coreTop': 0.108, 'coreWaist': 0.098, 'coreBot': 0.225,
        'hasSleeve': True, 'sheerLaceAlpha': True, 'sleeveX': (0.122, 0.172), 'sleeveY': (0.90, 1.16),
        'rejectSkin': True, 'rejectAllSkin': True, 'rejectSleeveDark': 160.0,
        'normalStrength': 1.30, 'reliefGain': 1.35,
    },
    '05': {
        'baseId': 'female_party_01', 'headId': 'female_adult_11', 'cut': 'column', 'fabric': '#eadac4', 'accent': '#f6ead9',
        'yTop': 1.305, 'yWaist': 1.10, 'yBot': 0.050, 'coreTop': 0.106, 'coreWaist': 0.092, 'coreBot': 0.165,
        'hasSleeve': False, 'rejectSkin': True, 'rejectAllSkin': True,
        'normalStrength': 1.20, 'reliefGain': 0.75,
    },
    '06': {
        'baseId': 'female_party_01', 'headId': 'female_adult_08', 'cut': 'line', 'fabric': '#f3e3df', 'accent': '#c06b7f',
        'yTop': 1.330, 'yWaist': 1.09, 'yBot': 0.045, 'coreTop': 0.112, 'coreWaist': 0.104, 'coreBot': 0.250,
        'hasSleeve': True, 'flutterSleeve': True, 'sheerFlutterAlpha': True,
        'sleeveX': (0.125, 0.220), 'sleeveY': (1.18, 1.36),
        'rejectSkin': False, 'rejectBlushSkin': True, 'boostSat': 1.26,
        'normalStrength': 1.25, 'reliefGain': 1.20,
    },
    '07': {
        'baseId': 'female_party_01', 'headId': 'female_adult_03', 'cut': 'line', 'fabric': '#fcf8ec', 'accent': '#e9dcc3',
        'yTop': 1.310, 'yWaist': 1.10, 'yBot': 0.060, 'coreTop': 0.108, 'coreWaist': 0.096, 'coreBot': 0.195,
        'hasSleeve': False, 'rejectSkin': True, 'rejectAllSkin': True,
        'normalStrength': 1.15, 'reliefGain': 0.85,
    },
    '08': {
        'baseId': 'female_party_01', 'headId': 'female_adult_11', 'cut': 'mermaid', 'fabric': '#cfa97a', 'accent': '#eed6aa',
        'yTop': 1.262, 'yWaist': 1.10, 'yBot': 0.050, 'coreTop': 0.100, 'coreWaist': 0.088, 'coreBot': 0.155,
        'hasSleeve': False, 'rejectSkin': False, 'rejectTopSkin': True,
        'beadRoughness': True, 'normalStrength': 1.40, 'reliefGain': 1.45,
    },
    '09': {
        'baseId': 'female_adult_08', 'headId': 'female_adult_08', 'cut': 'ao-dai', 'fabric': '#d8919e', 'accent': '#f5c6cf',
        'yTop': 1.402, 'yWaist': 1.09, 'yBot': 0.150, 'coreTop': 0.114, 'coreWaist': 0.102, 'coreBot': 0.150,
        'hasSleeve': True, 'sleeveX': (0.126, 0.180), 'sleeveY': (0.89, 1.22),
        'rejectSkin': True, 'rejectHair': True, 'rejectSleeveDark': 150.0,
        'normalStrength': 1.05, 'reliefGain': 0.85,
    },
    '10': {
        'baseId': 'female_party_01', 'headId': 'female_adult_11', 'cut': 'column', 'fabric': '#f8f1e6', 'accent': '#dfc9b5',
        'yTop': 1.320, 'yWaist': 1.10, 'yBot': 0.050, 'coreTop': 0.106, 'coreWaist': 0.090, 'coreBot': 0.172,
        'hasSleeve': False, 'rejectSkin': True, 'rejectAllSkin': True,
        'normalStrength': 1.20, 'reliefGain': 0.78,
    },
}

GROOM_SPECS = {
    '01': {
        'baseId': 'business_male_02', 'cut': 'ao-dai', 'fabric': '#1c2e48', 'trouser': '#efe6d4', 'shoe': '#181719',
        'shirt': '#f6f4f0', 'tie': None, 'yTop': 1.512, 'yWaist': 1.05, 'yBot': 0.460,
        'coreTop': 0.155, 'coreWaist': 0.150, 'coreBot': 0.172, 'hasSleeve': True,
        'sleeveX': (0.172, 0.232), 'sleeveY': (0.90, 1.43), 'normalStrength': 1.20, 'reliefGain': 1.05,
    },
    '02': {
        'baseId': 'business_male_02', 'headId': 'male_adult_10', 'cut': 'ao-dai', 'fabric': '#7d5238', 'trouser': '#efe6d4', 'shoe': '#3c2317',
        'shirt': '#f6f4f0', 'tie': None, 'yTop': 1.512, 'yWaist': 1.05, 'yBot': 0.460,
        'coreTop': 0.146, 'coreWaist': 0.142, 'coreBot': 0.166, 'hasSleeve': True,
        'sleeveX': (0.160, 0.218), 'sleeveY': (0.90, 1.43), 'normalStrength': 1.15, 'reliefGain': 1.00,
    },
    '03': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#141519', 'trouser': '#131418', 'shoe': '#121215', 'shirt': '#f9f7f4', 'tie': None, 'deepBlack': True},
    '04': {'baseId': 'business_male_02', 'headId': 'male_adult_10', 'cut': 'suit', 'fabric': '#424934', 'trouser': '#424934', 'shoe': '#211c1a', 'shirt': '#f7f5f0', 'tie': '#dfd0b4', 'waistcoat': '#3b422e'},
    '05': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#1c2a42', 'trouser': '#1b2840', 'shoe': '#18181b', 'shirt': '#c4d9f0', 'tie': None, 'openCollar': True},
    '06': {'baseId': 'business_male_02', 'headId': 'male_adult_10', 'cut': 'suit', 'fabric': '#8a9881', 'trouser': '#8a9881', 'shoe': '#8a522a', 'shirt': '#f7f3ea', 'tie': None, 'openCollar': True},
    '07': {'baseId': 'business_male_02', 'headId': 'male_adult_10', 'cut': 'suit', 'fabric': '#cab89d', 'trouser': '#cab89d', 'shoe': '#b6a184', 'shirt': '#faf7f1', 'tie': None, 'openCollar': True},
    '08': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#f5f0e5', 'trouser': '#16161b', 'shoe': '#141418', 'shirt': '#fcfaf6', 'tie': None},
    '09': {
        'baseId': 'business_male_02', 'headId': 'male_adult_10', 'cut': 'ao-dai', 'fabric': '#1c4a38', 'trouser': '#efe6d4', 'shoe': '#1a191b',
        'shirt': '#f6f4f0', 'tie': None, 'yTop': 1.512, 'yWaist': 1.05, 'yBot': 0.460,
        'coreTop': 0.155, 'coreWaist': 0.150, 'coreBot': 0.172, 'hasSleeve': True,
        'sleeveX': (0.172, 0.232), 'sleeveY': (0.90, 1.43), 'normalStrength': 1.25, 'reliefGain': 1.15,
    },
    '10': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#4b1323', 'trouser': '#16161b', 'shoe': '#141418', 'shirt': '#faf8f4', 'tie': None, 'velvetSuit': True},
}


def load_glb_texture(model: str, section: str) -> Image.Image:
    data = (ASSETS / 'people' / f'{model}.glb').read_bytes()
    length = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + length])
    material = next(m for m in doc['materials'] if m['name'].endswith('_' + section))
    texture = doc['textures'][material['pbrMetallicRoughness']['baseColorTexture']['index']]
    source = texture.get('source', texture.get('extensions', {}).get('EXT_texture_webp', {}).get('source'))
    view = doc['bufferViews'][doc['images'][source]['bufferView']]
    start = 28 + length + view.get('byteOffset', 0)
    return Image.open(io.BytesIO(data[start:start + view['byteLength']])).convert('RGB')


def load_recon_glb(path: Path):
    data = path.read_bytes()
    jlen = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + jlen])
    bstart = 28 + jlen

    def acc_np(i: int) -> np.ndarray:
        a = doc['accessors'][i]
        bv = doc['bufferViews'][a['bufferView']]
        off = bstart + bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}[a['componentType']]
        nc = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a['type']]
        arr = np.frombuffer(data, dtype=dt, count=a['count'] * nc, offset=off)
        return arr.reshape(a['count'], nc) if nc > 1 else arr

    prim = doc['meshes'][0]['primitives'][0]
    pos = acc_np(prim['attributes']['POSITION']).astype(np.float32)
    nrm = acc_np(prim['attributes']['NORMAL']).astype(np.float32) if 'NORMAL' in prim['attributes'] else None
    uv = acc_np(prim['attributes']['TEXCOORD_0']).astype(np.float32)
    idx = acc_np(prim['indices']).reshape(-1, 3)
    img_bv = doc['bufferViews'][doc['images'][0]['bufferView']]
    im = Image.open(io.BytesIO(data[bstart + img_bv.get('byteOffset', 0):bstart + img_bv.get('byteOffset', 0) + img_bv['byteLength']])).convert('RGB')
    return pos, nrm, uv, idx, np.array(im, dtype=np.float32)


def render_recon_ortho(pos: np.ndarray, nrm: np.ndarray | None, uv: np.ndarray, idx: np.ndarray, tex: np.ndarray, back: bool = False, W: int = 360, H: int = 720):
    """Orthographic software rasterizer returning RGB, depth (zbuf), tangent-like surface normals, mask, and pixel/meter scale."""
    rx = -pos[:, 0] if back else pos[:, 0]
    ry = pos[:, 1]
    rz = -pos[:, 2] if back else pos[:, 2]
    scale = H / 1.84
    sx = rx * scale + W * 0.5
    sy = (H - 1.0) - ry * scale

    canvas = np.zeros((H, W, 3), dtype=np.float32)
    zbuf = np.full((H, W), -1e9, dtype=np.float32)
    nbuf = np.zeros((H, W, 3), dtype=np.float32)
    nbuf[:, :, 2] = 1.0
    mask = np.zeros((H, W), dtype=bool)
    th_h, th_w = tex.shape[:2]

    if nrm is not None:
        rnx = -nrm[:, 0] if back else nrm[:, 0]
        rny = nrm[:, 1]
        rnz = -nrm[:, 2] if back else nrm[:, 2]
    else:
        rnx = np.zeros(len(pos), dtype=np.float32)
        rny = np.zeros(len(pos), dtype=np.float32)
        rnz = np.ones(len(pos), dtype=np.float32)

    x0, y0, z0 = sx[idx[:, 0]], sy[idx[:, 0]], rz[idx[:, 0]]
    x1, y1, z1 = sx[idx[:, 1]], sy[idx[:, 1]], rz[idx[:, 1]]
    x2, y2, z2 = sx[idx[:, 2]], sy[idx[:, 2]], rz[idx[:, 2]]
    denom = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    keep = np.abs(denom) > 1e-3

    for ti in np.where(keep)[0]:
        i0, i1, i2 = idx[ti]
        d = denom[ti]
        minx = max(0, int(min(x0[ti], x1[ti], x2[ti])))
        maxx = min(W - 1, int(max(x0[ti], x1[ti], x2[ti])) + 1)
        miny = max(0, int(min(y0[ti], y1[ti], y2[ti])))
        maxy = min(H - 1, int(max(y0[ti], y1[ti], y2[ti])) + 1)
        if minx > maxx or miny > maxy:
            continue
        yy, xx = np.mgrid[miny:maxy + 1, minx:maxx + 1]
        w0 = ((y1[ti] - y2[ti]) * (xx - x2[ti]) + (x2[ti] - x1[ti]) * (yy - y2[ti])) / d
        w1 = ((y2[ti] - y0[ti]) * (xx - x2[ti]) + (x0[ti] - x2[ti]) * (yy - y2[ti])) / d
        w2 = 1.0 - w0 - w1
        m = (w0 >= -1e-4) & (w1 >= -1e-4) & (w2 >= -1e-4)
        if not m.any():
            continue
        zz = w0 * z0[ti] + w1 * z1[ti] + w2 * z2[ti]
        sub_z = zbuf[miny:maxy + 1, minx:maxx + 1]
        hit = m & (zz > sub_z)
        if not hit.any():
            continue
        sub_z[hit] = zz[hit]
        mask[miny:maxy + 1, minx:maxx + 1][hit] = True
        u = np.clip((w0[hit] * uv[i0, 0] + w1[hit] * uv[i1, 0] + w2[hit] * uv[i2, 0]) * (th_w - 1), 0, th_w - 1).astype(np.int32)
        v = np.clip((w0[hit] * uv[i0, 1] + w1[hit] * uv[i1, 1] + w2[hit] * uv[i2, 1]) * (th_h - 1), 0, th_h - 1).astype(np.int32)
        canvas[miny:maxy + 1, minx:maxx + 1][hit] = tex[v, u]
        nx_h = w0[hit] * rnx[i0] + w1[hit] * rnx[i1] + w2[hit] * rnx[i2]
        ny_h = w0[hit] * rny[i0] + w1[hit] * rny[i1] + w2[hit] * rny[i2]
        nz_h = np.maximum(0.15, w0[hit] * rnz[i0] + w1[hit] * rnz[i1] + w2[hit] * rnz[i2])
        nlen = np.sqrt(nx_h * nx_h + ny_h * ny_h + nz_h * nz_h) + 1e-6
        nbuf[miny:maxy + 1, minx:maxx + 1][hit] = np.stack([nx_h / nlen, ny_h / nlen, nz_h / nlen], axis=1)

    return canvas, zbuf, nbuf, mask, scale


def smoothstep(lo: float, hi: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - lo) / max(1e-6, hi - lo), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def rgb_tuple(hex_color: str) -> np.ndarray:
    return np.asarray(ImageColor.getrgb(hex_color), dtype=np.float32)


def fill_invalid_pixels(img: np.ndarray, valid: np.ndarray) -> np.ndarray:
    """Nearest-neighbor distance-transform inpainting for masked/background/skin edge pixels."""
    if valid.all() or not valid.any():
        return img
    _, indices = distance_transform_edt(~valid, return_indices=True)
    return img[indices[0], indices[1]]


def is_skin_pixel(rgb: np.ndarray) -> np.ndarray:
    r, g, b = rgb[:, :, 0], rgb[:, :, 1], rgb[:, :, 2]
    luma = r * 0.299 + g * 0.587 + b * 0.114
    return (luma > 88.0) & (luma < 238.0) & ((r - b) > 24.0) & ((r - g) > 8.0) & ((g - b) > 8.0)


def sample_ortho_rgb(img: np.ndarray, valid: np.ndarray, x_m: np.ndarray, y_m: np.ndarray, scale: float) -> tuple[np.ndarray, np.ndarray]:
    H, W = img.shape[:2]
    px = np.clip(x_m * scale + W * 0.5, 0.0, W - 1.0)
    py = np.clip((H - 1.0) - y_m * scale, 0.0, H - 1.0)
    sampled = np.stack([map_coordinates(img[:, :, ch], [py, px], order=1, mode='nearest') for ch in range(3)], axis=2)
    v_s = map_coordinates(valid.astype(np.float32), [py, px], order=1, mode='nearest') > 0.65
    return sampled, v_s


def sample_ortho_scalar(field: np.ndarray, valid: np.ndarray, x_m: np.ndarray, y_m: np.ndarray, scale: float) -> tuple[np.ndarray, np.ndarray]:
    H, W = field.shape[:2]
    px = np.clip(x_m * scale + W * 0.5, 0.0, W - 1.0)
    py = np.clip((H - 1.0) - y_m * scale, 0.0, H - 1.0)
    sampled = map_coordinates(field, [py, px], order=1, mode='nearest')
    v_s = map_coordinates(valid.astype(np.float32), [py, px], order=1, mode='nearest') > 0.65
    return sampled, v_s


def build_tangent_normal_tile(rgb_tile: np.ndarray, depth_tile: np.ndarray | None, normal_strength: float, relief_gain: float) -> np.ndarray:
    """Combine high-pass 3D cloth fold depth from reconstruction/*.glb + fine fabric/embroidery micro-relief into an OpenGL tangent-space normal map."""
    h, w = rgb_tile.shape[:2]
    luma = (rgb_tile[:, :, 0] * 0.299 + rgb_tile[:, :, 1] * 0.587 + rgb_tile[:, :, 2] * 0.114) / 255.0
    # High-pass relief extracts embroidery threads, Chantilly lace filigree, brocade weave, and crisp satin pleats
    luma_med = gaussian_filter(luma, sigma=7.5)
    luma_fine = gaussian_filter(luma, sigma=0.9) - luma_med
    dx_tex = sobel(luma_fine, axis=1) * (1.85 * relief_gain)
    dy_tex = sobel(luma_fine, axis=0) * (1.85 * relief_gain)

    dx_geo = np.zeros((h, w), dtype=np.float32)
    dy_geo = np.zeros((h, w), dtype=np.float32)
    if depth_tile is not None:
        # High-pass depth removes overall cylindrical curvature (already in our SkinnedMesh!) and keeps ONLY real 3D cloth folds & pleats!
        z_smooth = gaussian_filter(depth_tile, sigma=2.2)
        z_macro = gaussian_filter(depth_tile, sigma=18.0)
        z_folds = np.clip(z_smooth - z_macro, -0.025, 0.025)
        dx_geo = sobel(z_folds, axis=1) * (28.0 * normal_strength)
        dy_geo = sobel(z_folds, axis=0) * (28.0 * normal_strength)

    # Subtle vertical silk/pleat weave micro-grain so surfaces look woven, never plastic
    yy, xx = np.mgrid[:h, :w].astype(np.float32)
    weave_x = np.sin(xx * 1.15) * 0.035
    weave_y = np.sin(yy * 1.15) * 0.025

    nx = np.clip(-(dx_geo + dx_tex) + weave_x, -0.82, 0.82)
    ny = np.clip((dy_geo + dy_tex) + weave_y, -0.82, 0.82)
    nz = np.sqrt(np.maximum(0.08, 1.0 - nx * nx - ny * ny))

    # Feather extreme side border & smooth Mandarin collar band (top 5.5% on Ao Dai) so collar is silky smooth up close!
    edge = np.ones((1, w), dtype=np.float32)
    ramp = np.linspace(0.0, 1.0, 18, dtype=np.float32)
    edge[0, :18] = ramp
    edge[0, -18:] = ramp[::-1]
    nx *= edge
    ny *= edge
    nz = np.sqrt(np.maximum(0.08, 1.0 - nx * nx - ny * ny))

    nrm_rgb = np.stack([(nx * 0.5 + 0.5) * 255.0, (ny * 0.5 + 0.5) * 255.0, (nz * 0.5 + 0.5) * 255.0], axis=2)
    return np.clip(nrm_rgb, 0.0, 255.0)


def build_roughness_atlas(garment_atlas: np.ndarray, spec: dict) -> Image.Image | None:
    """Bake per-pixel roughness map for gold embroidery (01) and champagne beading (08)."""
    if not spec.get('goldRoughness') and not spec.get('beadRoughness'):
        return None
    r = garment_atlas[:, :, 0]
    g = garment_atlas[:, :, 1]
    b = garment_atlas[:, :, 2]
    luma = r * 0.299 + g * 0.587 + b * 0.114
    if spec.get('goldRoughness'):
        # 01 Bride: warm gold peony embroidery threads (high R+G, moderate B) get lustrous satin-gold roughness (0.34), crimson silk stays matte (0.84)
        gold_score = smoothstep(88.0, 145.0, g) * smoothstep(22.0, 62.0, g - b) * smoothstep(135.0, 185.0, r)
        gold_score = gaussian_filter(gold_score, sigma=1.2)
        rough = 0.84 - gold_score * 0.50
    else:
        # 08 Bride: shimmering champagne-gold bead highlights get crisp micro-specular (0.32), matte tulle stays soft (0.80)
        luma_hi = luma - gaussian_filter(luma, sigma=5.0)
        bead_score = smoothstep(4.0, 22.0, luma_hi) * smoothstep(135.0, 195.0, luma)
        bead_score = np.clip(gaussian_filter(bead_score, sigma=0.8) * 1.35, 0.0, 1.0)
        rough = 0.80 - bead_score * 0.48
    img = Image.fromarray(np.uint8(np.clip(rough * 255.0, 0.0, 255.0))).resize((512, 512), Image.Resampling.BILINEAR)
    return img


def bake_garment_and_sleeve(recon_path: Path, spec: dict, is_bride: bool) -> tuple[Image.Image, Image.Image, Image.Image | None, Image.Image | None]:
    """Bake 1024x1024 garment albedo + 1024x1024 tangent-space normal map + optional roughness map + optional sleeve (RGB/RGBA)."""
    pos, nrm, uv, idx, tex = load_recon_glb(recon_path)
    front_rgb, front_z, _front_n, front_mask, scale = render_recon_ortho(pos, nrm, uv, idx, tex, back=False)
    back_rgb, back_z, _back_n, back_mask, _ = render_recon_ortho(pos, nrm, uv, idx, tex, back=True)

    # Remove skin/hand pixels on front mask where appropriate so hands/arms never bake onto garment
    front_clean_mask = front_mask.copy()
    H, W = front_mask.shape
    yy_o, xx_o = np.mgrid[:H, :W].astype(np.float32)
    x_o = (xx_o - W * 0.5) / scale
    y_o = ((H - 1.0) - yy_o) / scale

    if spec.get('rejectSkin', False):
        skin_f = is_skin_pixel(front_rgb)
        if spec.get('rejectAllSkin', False):
            front_clean_mask = front_clean_mask & (~binary_dilation(skin_f, iterations=4))
        elif spec['fabric'] in ('#a71827', '#d8919e'):
            skin_f = skin_f & (((y_o > 0.66) & (y_o < 0.96) & (np.abs(x_o) > 0.088)) | (y_o > spec['yTop'] - 0.015))
            front_clean_mask = front_clean_mask & (~binary_dilation(skin_f, iterations=3))
        else:
            skin_f = skin_f & ((np.abs(x_o) > 0.085) | (y_o > spec['yTop'] - 0.02))
            front_clean_mask = front_clean_mask & (~binary_dilation(skin_f, iterations=3))
    if spec.get('rejectBlushSkin', False):
        r_f, g_f, b_f = front_rgb[:, :, 0], front_rgb[:, :, 1], front_rgb[:, :, 2]
        bare_skin = ((r_f - b_f) > 36.0) & ((r_f - g_f) > 14.0) & (
            ((y_o > 1.22) & (np.abs(x_o) < 0.085))
            | ((y_o > 0.68) & (y_o < 1.24) & (np.abs(x_o) > 0.125))
        )
        front_clean_mask = front_clean_mask & (~binary_dilation(bare_skin, iterations=3))
    if spec.get('rejectTopSkin', False):
        r_f, g_f, b_f = front_rgb[:, :, 0], front_rgb[:, :, 1], front_rgb[:, :, 2]
        l_f = r_f * 0.299 + g_f * 0.587 + b_f * 0.114
        top_skin = (y_o > 1.25) & ((r_f - g_f) > 15.0) & ((r_f - b_f) > 32.0)
        dark_gap = (l_f < 102.0)
        front_clean_mask = front_clean_mask & (~binary_dilation(top_skin | dark_gap, iterations=3))
    if spec.get('rejectHair', False):
        l_f = front_rgb[:, :, 0] * 0.299 + front_rgb[:, :, 1] * 0.587 + front_rgb[:, :, 2] * 0.114
        hair_f = (y_o > 1.18) & (l_f < 115.0)
        front_clean_mask = front_clean_mask & (~binary_dilation(hair_f, iterations=4))

    if not is_bride and spec['cut'] == 'ao-dai':
        hand_f = is_skin_pixel(front_rgb) & (((y_o > 0.68) & (y_o < 0.98)) | (y_o > spec['yTop'] - 0.015))
        front_clean_mask = front_clean_mask & (~binary_dilation(hand_f, iterations=3))

    out_h, half_w = 1024, 512
    v_grid, u_grid = np.mgrid[:out_h, :half_w].astype(np.float32)
    v_norm = v_grid / (out_h - 1.0)
    u_norm = u_grid / (half_w - 1.0)

    y_top, y_waist, y_bot = spec['yTop'], spec['yWaist'], spec['yBot']
    if spec['cut'] == 'ao-dai':
        y_sample = y_top + (y_bot - y_top) * v_norm
    else:
        tb = np.clip(v_norm / 0.32, 0.0, 1.0)
        ts = np.clip((v_norm - 0.32) / 0.68, 0.0, 1.0)
        y_sample = np.where(v_norm <= 0.32, y_top + (y_waist - y_top) * tb, y_waist + (y_bot - y_waist) * ts)

    row_cx = np.zeros(out_h, dtype=np.float32)
    for r in range(out_h):
        ym = float(np.clip(y_sample[r, 0], y_bot + 0.012, y_top - 0.008))
        py_i = int(np.clip(round((H - 1.0) - ym * scale), 0, H - 1))
        xs_valid = x_o[py_i][front_clean_mask[py_i] & (np.abs(x_o[py_i]) < 0.28)]
        if xs_valid.size >= 8:
            row_cx[r] = float(np.clip(0.5 * (np.percentile(xs_valid, 10) + np.percentile(xs_valid, 90)), -0.045, 0.045))
    row_cx = gaussian_filter(row_cx, sigma=18.0)

    t_top = np.clip((y_top - y_sample) / max(0.05, y_top - y_waist), 0.0, 1.0)
    t_bot = np.clip((y_waist - y_sample) / max(0.05, y_waist - y_bot), 0.0, 1.0)
    hw_base = np.where(
        y_sample >= y_waist,
        spec['coreTop'] + (spec['coreWaist'] - spec['coreTop']) * t_top,
        spec['coreWaist'] + (spec['coreBot'] - spec['coreWaist']) * (t_bot ** 0.82),
    )

    angle = (u_norm - 0.5) * np.pi
    sin_a = np.sin(angle)
    x_sample = row_cx[:, None] + sin_a * hw_base * 0.92
    y_clamped = np.clip(y_sample, y_bot + 0.012, y_top - 0.008)

    front_tile, front_valid = sample_ortho_rgb(front_rgb, front_clean_mask, x_sample, y_clamped, scale)
    front_z_clean = fill_invalid_pixels(np.where(front_clean_mask, front_z, 0.0), front_clean_mask)
    front_z_tile, _ = sample_ortho_scalar(front_z_clean, front_clean_mask, x_sample, y_clamped, scale)

    if spec['cut'] != 'ao-dai' and spec['fabric'] not in ('#cfa97a',):
        luma_f = front_tile[:, :, 0] * 0.299 + front_tile[:, :, 1] * 0.587 + front_tile[:, :, 2] * 0.114
        min_l = 108.0 if spec.get('rejectBlushSkin') else 135.0
        front_valid = front_valid & (luma_f > min_l)
    front_tile = fill_invalid_pixels(front_tile, front_valid)

    if spec.get('boostSat'):
        sat = float(spec['boostSat'])
        lum_t = (front_tile[:, :, 0] * 0.299 + front_tile[:, :, 1] * 0.587 + front_tile[:, :, 2] * 0.114)[:, :, None]
        front_tile = np.clip(lum_t + (front_tile - lum_t) * sat, 0.0, 255.0)
        front_tile = np.clip(front_tile * np.array([1.02, 0.97, 0.96], dtype=np.float32)[None, None, :], 0.0, 255.0)

    front_core = front_tile[:, 80:432, :]
    front_med = np.median(front_core.reshape(-1, 3), axis=0)

    # Sample BACK panel from back_rgb with AI back-smudge suppression
    back_clean_mask = back_mask.copy()
    if spec.get('rejectSkin', False):
        back_clean_mask = back_clean_mask & (~binary_dilation(is_skin_pixel(back_rgb), iterations=3))
    back_tile, back_valid = sample_ortho_rgb(back_rgb, back_clean_mask, -x_sample, y_clamped, scale)
    back_z_clean = fill_invalid_pixels(np.where(back_clean_mask, back_z, 0.0), back_clean_mask)
    back_z_tile, _ = sample_ortho_scalar(back_z_clean, back_clean_mask, -x_sample, y_clamped, scale)

    back_luma = back_tile[:, :, 0] * 0.299 + back_tile[:, :, 1] * 0.587 + back_tile[:, :, 2] * 0.114
    f_med_luma = float(front_med[0] * 0.299 + front_med[1] * 0.587 + front_med[2] * 0.114)
    back_diff = np.linalg.norm(back_tile - front_med[None, None, :], axis=2)
    back_valid = back_valid & (back_luma > f_med_luma * 0.58) & (back_diff < max(62.0, f_med_luma * 0.42))
    if back_valid.mean() < 0.15:
        back_tile = np.broadcast_to(front_med[None, None, :], front_tile.shape).copy()
        back_z_tile = None
    else:
        back_tile = fill_invalid_pixels(back_tile, back_valid)
        back_smooth = gaussian_filter(back_tile, sigma=(4.5, 4.5, 0))
        back_tile = back_tile * 0.45 + back_smooth * 0.55
        b_med = np.median(back_tile[:, 100:412, :].reshape(-1, 3), axis=0)
        back_tile = np.clip(back_tile + (front_med - b_med)[None, None, :] * 0.72, 0.0, 255.0)

    # For Ao Dai (01, 02, 09): synthesize a spotless uniform woven silk Mandarin collar band (top 58px)
    # from clean un-embroidered back-fabric median so ZERO beige studio background or neck skin leaks onto collar sides!
    if spec['cut'] == 'ao-dai':
        collar_h = 58
        clean_cloth = back_tile[240:640, 120:392, :]
        collar_base = np.median(clean_cloth.reshape(-1, 3), axis=0)
        # Preserve gentle vertical silk weave texture without any skin/wall contamination
        yy_c, xx_c = np.mgrid[:collar_h, :front_tile.shape[1]].astype(np.float32)
        c_ramp = np.clip(1.0 - (yy_c / float(collar_h - 1)) ** 1.35, 0.0, 1.0)
        edge_boost = smoothstep(0.24, 0.44, np.abs(xx_c / float(front_tile.shape[1] - 1) - 0.5))
        weave = (np.sin(xx_c * 0.42) * 1.4 + np.cos(yy_c * 0.55) * 1.1)[:, :, None]
        # Pure solid silk collar color (slightly warmer/richer at very top rim)
        pure_collar = np.clip(collar_base[None, None, :] + weave, 0.0, 255.0)
        # Replace strongly wherever pixel deviates from pure cloth (skin/wall) OR near top/side edges of collar
        f_dev = smoothstep(14.0, 34.0, np.linalg.norm(front_tile[:collar_h] - collar_base[None, None, :], axis=2))
        f_mix = np.clip(np.maximum(c_ramp * (0.72 + 0.28 * edge_boost), f_dev * (0.35 + 0.65 * c_ramp)), 0.0, 0.96)
        front_tile[:collar_h] = front_tile[:collar_h] * (1.0 - f_mix[:, :, None]) + pure_collar * f_mix[:, :, None]
        b_dev = smoothstep(14.0, 34.0, np.linalg.norm(back_tile[:collar_h] - collar_base[None, None, :], axis=2))
        b_mix = np.clip(np.maximum(c_ramp * 0.88, b_dev * (0.40 + 0.60 * c_ramp)), 0.0, 0.96)
        back_tile[:collar_h] = back_tile[:collar_h] * (1.0 - b_mix[:, :, None]) + pure_collar * b_mix[:, :, None]
        # Clean pale studio glare strips on outer raglan shoulder margins (y 50..135, outer 12% edges only — keeps center embroidery untouched!)
        if is_bride:
            sh_h = 135
            yy_s, xx_s = np.mgrid[:sh_h, :front_tile.shape[1]].astype(np.float32)
            side_m = smoothstep(0.37, 0.48, np.abs(xx_s / float(front_tile.shape[1] - 1) - 0.5)) * (1.0 - smoothstep(82.0, 134.0, yy_s))
            glare = smoothstep(22.0, 52.0, np.linalg.norm(front_tile[:sh_h] - collar_base[None, None, :], axis=2))
            s_mix = np.clip(side_m * glare * 0.92, 0.0, 0.92)
            front_tile[:sh_h] = front_tile[:sh_h] * (1.0 - s_mix[:, :, None]) + collar_base[None, None, :] * s_mix[:, :, None]

    garment_atlas = np.concatenate([front_tile, back_tile], axis=1)
    garment_img = Image.fromarray(np.uint8(np.clip(garment_atlas, 0.0, 255.0)))

    # Bake 1024x1024 real 3D tangent-space Normal Map (front + back) from reconstruction depth folds + texture relief!
    n_str = float(spec.get('normalStrength', 1.15))
    r_gain = float(spec.get('reliefGain', 0.95))
    front_nrm = build_tangent_normal_tile(front_tile, front_z_tile, n_str, r_gain)
    back_nrm = build_tangent_normal_tile(back_tile, back_z_tile, n_str * 0.85, r_gain * 0.75)
    if spec['cut'] == 'ao-dai':
        flat_nrm = np.array([128.0, 128.0, 255.0], dtype=np.float32)[None, None, :]
        c_ramp = np.linspace(0.85, 0.0, 64, dtype=np.float32)[:, None, None]
        front_nrm[:64] = front_nrm[:64] * (1.0 - c_ramp) + flat_nrm * c_ramp
        back_nrm[:64] = back_nrm[:64] * (1.0 - c_ramp) + flat_nrm * c_ramp
    normal_atlas = np.concatenate([front_nrm, back_nrm], axis=1)
    normal_img = Image.fromarray(np.uint8(np.clip(normal_atlas, 0.0, 255.0)))

    rough_img = build_roughness_atlas(garment_atlas, spec)

    # Optional dedicated 512x512 SLEEVE atlas (RGBA translucent lace/tulle for 04 & 06, opaque silk/brocade for Ao Dai!)
    sleeve_img = None
    if spec.get('hasSleeve'):
        s_size = 512
        sv, su = np.mgrid[:s_size, :s_size].astype(np.float32) / (s_size - 1.0)
        sy_lo, sy_hi = spec['sleeveY']
        sx_in, sx_out = spec['sleeveX']
        sy_m = sy_hi + (sy_lo - sy_hi) * sv

        u_fold = 1.0 - np.abs(2.0 * su - 1.0)
        x_right = sx_in + (sx_out - sx_in) * (0.15 + 0.70 * u_fold)
        x_left = -x_right

        sl_mask = front_mask.copy()
        if not spec.get('laceSleeve'):
            sl_mask = sl_mask & (~binary_dilation(is_skin_pixel(front_rgb), iterations=2))
        s_r, v_r = sample_ortho_rgb(front_rgb, sl_mask, x_right, sy_m, scale)
        s_l, v_l = sample_ortho_rgb(front_rgb, sl_mask, x_left, sy_m, scale)

        if spec['fabric'] == '#a71827' and is_bride:
            sl_rgb = np.where(v_r[:, :, None], s_r, s_l)
            sl_valid = v_r | v_l
        else:
            both = v_r & v_l
            sl_rgb = np.where(both[:, :, None], 0.5 * (s_r + s_l), np.where(v_r[:, :, None], s_r, s_l))
            sl_valid = v_r | v_l

        sl_luma = sl_rgb[:, :, 0] * 0.299 + sl_rgb[:, :, 1] * 0.587 + sl_rgb[:, :, 2] * 0.114
        min_sl_luma = spec.get('rejectSleeveDark', max(12.0, f_med_luma * 0.42))
        sl_valid = sl_valid & (sl_luma > min_sl_luma)
        if spec.get('rejectHair') or spec.get('laceSleeve'):
            sl_valid = sl_valid & (np.linalg.norm(sl_rgb - front_med[None, None, :], axis=2) < 68.0)
        if sl_valid.any():
            sl_rgb = fill_invalid_pixels(sl_rgb, sl_valid)
            s_med = np.median(sl_rgb.reshape(-1, 3), axis=0)
            sl_rgb = np.clip(sl_rgb + (front_med - s_med)[None, None, :] * (0.55 if spec.get('laceSleeve') else 0.72), 0.0, 255.0)
        else:
            sl_rgb = np.broadcast_to(front_med[None, None, :], (s_size, s_size, 3)).copy()

        if spec.get('sheerLaceAlpha'):
            # True translucent Chantilly floral lace sleeve for Look 04: bright lace filigree is opaque ivory, sheer mesh gaps let warm arm skin breathe through!
            l_s = sl_rgb[:, :, 0] * 0.299 + sl_rgb[:, :, 1] * 0.587 + sl_rgb[:, :, 2] * 0.114
            l_hp = l_s - gaussian_filter(l_s, sigma=6.0)
            # Combine real photo lace density + delicate botanical Chantilly mesh motif
            p_u = su * np.pi * 16.0
            p_v = sv * np.pi * 24.0
            botanical = (
                0.5
                + 0.30 * np.cos(p_u) * np.cos(p_v)
                + 0.20 * np.sin(p_u * 2.0 + p_v) * np.cos(p_v * 1.5 - p_u)
            )
            photo_motif = smoothstep(-5.0, 14.0, l_hp)
            lace_density = np.clip(0.55 * photo_motif + 0.45 * botanical, 0.0, 1.0)
            # Slightly denser lace at shoulder cap & scalloped wrist cuff
            cuff_band = smoothstep(0.88, 0.96, sv) * (1.0 - smoothstep(0.97, 1.0, sv))
            alpha = np.clip(0.28 + 0.62 * lace_density + 0.25 * cuff_band, 0.24, 0.92)
            # Clean ivory lace color over transparent background
            ivory_lace = np.clip(sl_rgb * 0.55 + np.array([249.0, 244.0, 236.0], dtype=np.float32)[None, None, :] * 0.45, 0.0, 255.0)
            rgba = np.concatenate([ivory_lace, (alpha * 255.0)[:, :, None]], axis=2)
            sleeve_img = Image.fromarray(np.uint8(np.clip(rgba, 0.0, 255.0)), mode='RGBA')
        elif spec.get('sheerFlutterAlpha'):
            # True translucent blush botanical tulle flutter sleeve for Look 06: airy sheer pink voile fading gracefully at hem!
            r_s, g_s, b_s = sl_rgb[:, :, 0], sl_rgb[:, :, 1], sl_rgb[:, :, 2]
            blossom = smoothstep(8.0, 32.0, (r_s - g_s) + (r_s - b_s) * 0.5)
            hem_fade = 1.0 - smoothstep(0.76, 1.0, sv) * 0.65
            alpha = np.clip((0.46 + 0.44 * blossom) * hem_fade, 0.16, 0.90)
            blush_rgb = np.clip(sl_rgb * np.array([1.03, 0.96, 0.96], dtype=np.float32)[None, None, :], 0.0, 255.0)
            rgba = np.concatenate([blush_rgb, (alpha * 255.0)[:, :, None]], axis=2)
            sleeve_img = Image.fromarray(np.uint8(np.clip(rgba, 0.0, 255.0)), mode='RGBA')
        else:
            sleeve_img = Image.fromarray(np.uint8(np.clip(sl_rgb, 0.0, 255.0)))

    return garment_img, normal_img, rough_img, sleeve_img


def solve_similarity_and_affine(dst_pts: np.ndarray, src_pts: np.ndarray):
    A = np.column_stack([dst_pts, np.ones(len(dst_pts), dtype=np.float64)])
    coef_x, _, _, _ = np.linalg.lstsq(A, src_pts[:, 0], rcond=None)
    coef_y, _, _, _ = np.linalg.lstsq(A, src_pts[:, 1], rcond=None)
    return coef_x, coef_y


def build_face_atlas(base_id: str, photo_rgb: np.ndarray, lm: dict) -> tuple[Image.Image, np.ndarray]:
    """Bake aligned photorealistic Vietnamese portrait onto 1024x1024 base head texture with harmonized natural dark hair & skin."""
    size = 1024
    base_raw = load_glb_texture(base_id, 'head').resize((size, size), Image.Resampling.LANCZOS)
    base_up = np.array(base_raw.transpose(Image.Transpose.ROTATE_180), dtype=np.float32)

    yy_c, xx_c = np.mgrid[:size, :size].astype(np.float32)
    orig_l = base_up[:, :, 0] * 0.299 + base_up[:, :, 1] * 0.587 + base_up[:, :, 2] * 0.114
    if base_id == 'female_adult_11':
        yellow_earring = (
            (yy_c < size * 0.11)
            & (base_up[:, :, 0] > 95.0)
            & (base_up[:, :, 1] > 75.0)
            & ((base_up[:, :, 0] - base_up[:, :, 2]) > 35.0)
        )
        hair_fill = np.array([22.0, 17.0, 15.0], dtype=np.float32)
        mask_ear = gaussian_filter(yellow_earring.astype(np.float32), sigma=3.0)
        base_up = base_up + (hair_fill[None, None, :] - base_up) * np.clip(mask_ear * 1.4, 0.0, 1.0)[:, :, None]
        hair_zone = ((orig_l < 78.0) & (yy_c < size * 0.56)) | ((orig_l < 95.0) & (yy_c > size * 0.68) & (xx_c > size * 0.22))
        hair_m = gaussian_filter(hair_zone.astype(np.float32), sigma=2.5)
        base_up = base_up * (1.0 - 0.34 * hair_m[:, :, None]) + np.array([18.0, 14.0, 12.0], dtype=np.float32)[None, None, :] * (0.34 * hair_m[:, :, None])
    elif base_id in ('female_adult_08', 'female_adult_07', 'female_adult_05'):
        # 1) Organic color-based continuous hair darkening (ZERO hard rectangular steps at temples/hairline!)
        r_b, g_b, b_b = base_up[:, :, 0], base_up[:, :, 1], base_up[:, :, 2]
        not_eye_mouth = ~((yy_c > size * 0.74) & (xx_c > size * 0.64))
        # Protect face center oval (eyes, brows, nose, mouth) + warm skin pixels everywhere
        face_protect = (((xx_c - size * 0.50) / (size * 0.16)) ** 2 + ((yy_c - size * 0.34) / (size * 0.19)) ** 2) < 1.0
        warm_skin = (orig_l > 92.0) & ((r_b - b_b) > 20.0) & (r_b > g_b + 6.0)
        # Continuous hair detection: dark/medium-brown hair pixels anywhere outside eye/mouth atlas & central face
        hair_zone = not_eye_mouth & (~face_protect) & (~warm_skin) & (orig_l > 4.0) & (orig_l < 118.0) & ((r_b - b_b) < 42.0)
        hair_m = gaussian_filter(hair_zone.astype(np.float32), sigma=3.5)
        hair_tint = np.clip(base_up * np.array([0.42, 0.40, 0.42], dtype=np.float32)[None, None, :] + np.array([8.0, 6.5, 6.0], dtype=np.float32)[None, None, :], 14.0, 96.0)
        base_up = base_up + (hair_tint - base_up) * np.clip(hair_m * 1.15, 0.0, 1.0)[:, :, None]

        # 2) Tint Caucasian grey/green iris (bottom-right eye atlas in rotated base_up: xx 0.70..0.78, yy 0.88..0.96) to warm Vietnamese dark brown!
        eye_box = (xx_c > size * 0.70) & (xx_c < size * 0.79) & (yy_c > size * 0.87) & (yy_c < size * 0.96)
        r_e, g_e, b_e = base_up[:, :, 0], base_up[:, :, 1], base_up[:, :, 2]
        # Iris ring is medium brightness (32..145) and low redness (unlike red sclera edges or pure white sclera)
        iris = eye_box & (orig_l > 24.0) & (orig_l < 150.0) & ((r_e - b_e) < 28.0) & ((g_e - r_e) > -14.0)
        iris_m = gaussian_filter(iris.astype(np.float32), sigma=1.5)
        brown_iris = np.clip(orig_l[:, :, None] * np.array([0.52, 0.34, 0.22], dtype=np.float32)[None, None, :], 16.0, 88.0)
        base_up = base_up + (brown_iris - base_up) * np.clip(iris_m * 1.25, 0.0, 1.0)[:, :, None]

        # 3) On female_adult_07: erase tiny bright red dot earrings on earlobes
        if base_id == 'female_adult_07':
            red_dot = (yy_c > size * 0.32) & (yy_c < size * 0.52) & ((xx_c < size * 0.32) | (xx_c > size * 0.68)) & ((base_up[:, :, 0] - base_up[:, :, 1]) > 52.0)
            if red_dot.any():
                ear_m = np.clip(gaussian_filter(red_dot.astype(np.float32), sigma=3.0) * 2.2, 0.0, 1.0)
                ear_fill = gaussian_filter(base_up, sigma=(10.0, 10.0, 0))
                base_up = base_up + (ear_fill - base_up) * ear_m[:, :, None]
    elif base_id == 'business_male_02':
        hair_zone = (orig_l < 80.0) & (yy_c < size * 0.55)
        hair_m = gaussian_filter(hair_zone.astype(np.float32), sigma=2.0)
        base_up = base_up * (1.0 - 0.30 * hair_m[:, :, None]) + np.array([18.0, 15.0, 13.0], dtype=np.float32)[None, None, :] * (0.30 * hair_m[:, :, None])

    scale = size / 256.0
    left_dst = np.array(ANCHORS_256[base_id][0], dtype=np.float64) * scale
    right_dst = np.array(ANCHORS_256[base_id][1], dtype=np.float64) * scale
    nose_dst = np.array(ANCHORS_256[base_id][2], dtype=np.float64) * scale
    mouth_dst = np.array(ANCHORS_256[base_id][3], dtype=np.float64) * scale
    lip_off_dst = (right_dst - left_dst) * 0.25

    left_src = np.array(lm['leftEye'], dtype=np.float64)
    right_src = np.array(lm['rightEye'], dtype=np.float64)
    nose_src = np.array(lm['noseTip'], dtype=np.float64)
    mouth_l_src = np.array(lm['mouthLeft'], dtype=np.float64)
    mouth_r_src = np.array(lm['mouthRight'], dtype=np.float64)
    mouth_c_src = np.array(lm['mouthCenter'], dtype=np.float64)

    dst_fit = np.array([left_dst, right_dst, mouth_dst], dtype=np.float64)
    src_fit = np.array([left_src, right_src, mouth_c_src], dtype=np.float64)
    cx_coef, cy_coef = solve_similarity_and_affine(dst_fit, src_fit)

    yy, xx = np.mgrid[:size, :size].astype(np.float64)
    sx = cx_coef[0] * xx + cx_coef[1] * yy + cx_coef[2]
    sy = cy_coef[0] * xx + cy_coef[1] * yy + cy_coef[2]

    refine_dst = np.array([nose_dst, mouth_dst - lip_off_dst, mouth_dst + lip_off_dst], dtype=np.float64)
    refine_src = np.array([nose_src, mouth_l_src, mouth_r_src], dtype=np.float64)
    for (px, py), (tx, ty) in zip(refine_dst, refine_src):
        pred_x = cx_coef[0] * px + cx_coef[1] * py + cx_coef[2]
        pred_y = cy_coef[0] * px + cy_coef[1] * py + cy_coef[2]
        dx = np.clip(tx - pred_x, -6.0, 6.0)
        dy = np.clip(ty - pred_y, -6.0, 6.0)
        w = np.exp(-((xx - px) ** 2 + (yy - py) ** 2) / ((size * 0.030) ** 2))
        sx += dx * w
        sy += dy * w

    warped = np.stack(
        [map_coordinates(photo_rgb[:, :, ch].astype(np.float32), [sy, sx], order=3, mode='reflect') for ch in range(3)],
        axis=2,
    ).astype(np.float32)

    mid = (left_dst + right_dst) * 0.5
    skin_zone = (
        (np.abs(xx - mid[0]) < 0.045 * size)
        & (yy > mid[1] + 0.015 * size)
        & (yy < nose_dst[1] - 0.012 * size)
    )
    photo_skin = np.median(warped[skin_zone], axis=0)
    base_skin = np.median(base_up[skin_zone], axis=0)

    target_skin = np.clip(photo_skin * 1.05, np.array([184.0, 138.0, 110.0]), np.array([242.0, 204.0, 178.0]))
    orig_luma = base_up[:, :, 0] * 0.299 + base_up[:, :, 1] * 0.587 + base_up[:, :, 2] * 0.114
    skin_mask = (
        smoothstep(68.0, 112.0, orig_luma)
        * smoothstep(-2.0, 14.0, base_up[:, :, 0] - base_up[:, :, 1])
        * smoothstep(-6.0, 12.0, base_up[:, :, 1] - base_up[:, :, 2])
        * (1.0 - smoothstep(0.73 * size, 0.83 * size, yy))
    )
    skin_shift = np.clip((target_skin - base_skin) * 0.72, -30.0, 30.0)
    harmonized_base = np.clip(base_up + skin_shift[None, None, :] * skin_mask[:, :, None], 0.0, 255.0)
    harmonized_skin = np.median(harmonized_base[skin_zone], axis=0)

    sigma = size * 0.022
    base_low = gaussian_filter(harmonized_base, sigma=(sigma, sigma, 0))
    warped_low = gaussian_filter(warped, sigma=(sigma, sigma, 0))
    matched_global = warped + np.clip((harmonized_skin - photo_skin) * 0.45, -24.0, 24.0)
    matched_freq = np.clip(base_low + (warped - warped_low), 0.0, 255.0)

    cx = mid[0]
    cy = mid[1] + 0.032 * size
    r2 = ((xx - cx) / (0.112 * size)) ** 2 + ((yy - cy) / (0.156 * size)) ** 2
    tzone = 1.0 - smoothstep(0.32, 1.0, r2)
    center_weight = 1.0 - smoothstep(0.12, 0.70, r2)
    matched = matched_freq + (matched_global - matched_freq) * center_weight[:, :, None]

    warped_luma = warped[:, :, 0] * 0.40 + warped[:, :, 1] * 0.48 + warped[:, :, 2] * 0.12
    feature_zone = (
        (np.abs(xx - mid[0]) < 0.092 * size)
        & (yy > mid[1] - 0.038 * size)
        & (yy < mouth_dst[1] + 0.035 * size)
    )
    hair_gate = np.maximum(feature_zone.astype(np.float32), smoothstep(46.0, 92.0, warped_luma))
    blend = tzone * 0.96 * hair_gate
    for ex, ey in (left_dst, right_dst):
        eye_r2 = ((xx - ex) / (size * 0.017)) ** 2 + ((yy - ey) / (size * 0.010)) ** 2
        blend *= 0.74 + 0.26 * smoothstep(0.30, 1.40, eye_r2)

    out_up = np.clip(harmonized_base + (matched - harmonized_base) * blend[:, :, None], 0.0, 255.0)
    # Fill ONLY pure-black UV background gutter (RGB < 3) immediately adjacent to the neck/collarbone skin island
    # so preserved collarbone bridge triangles never sample black padding AND dark hair shadows (luma 6..30) are 100% untouched!
    if base_id in ('female_adult_11', 'female_adult_08', 'female_adult_07', 'female_adult_05'):
        yy_g, xx_g = np.mgrid[:size, :size].astype(np.float32)
        out_l = out_up[:, :, 0] * 0.299 + out_up[:, :, 1] * 0.587 + out_up[:, :, 2] * 0.114
        r_o, g_o, b_o = out_up[:, :, 0], out_up[:, :, 1], out_up[:, :, 2]
        not_atlas = ~((xx_g > size * 0.64) & (yy_g > size * 0.72))
        neck_skin_seed = (
            not_atlas
            & (yy_g > size * 0.44)
            & (yy_g < size * 0.84)
            & (xx_g > size * 0.14)
            & (xx_g < size * 0.86)
            & (out_l > 80.0)
            & ((r_o - b_o) > 16.0)
            & (r_o > g_o + 5.0)
        )
        near_neck = binary_dilation(neck_skin_seed, iterations=20)
        pure_bg = (r_o < 4.0) & (g_o < 4.0) & (b_o < 4.0)
        gutter = near_neck & pure_bg & not_atlas
        if gutter.any():
            neck_skin_fill = np.clip(harmonized_skin * np.array([0.96, 0.95, 0.94], dtype=np.float32), 0.0, 255.0)
            gm = gaussian_filter(gutter.astype(np.float32), sigma=1.6)
            out_up = out_up + (neck_skin_fill[None, None, :] - out_up) * np.clip(gm * 1.4, 0.0, 1.0)[:, :, None]
    out_img = Image.fromarray(np.uint8(np.clip(out_up, 0.0, 255.0))).transpose(Image.Transpose.ROTATE_180)
    return out_img, harmonized_skin.astype(np.float32)


def tint_region(dest: np.ndarray, luma: np.ndarray, mask: np.ndarray, hex_color: str, gamma: float = 0.68, floor_l: float = 36.0) -> np.ndarray:
    sel = luma[mask > 0.65]
    if sel.size == 0:
        return dest
    ref = max(25.0, float(np.median(sel)))
    shade = np.clip(((luma + floor_l) / (ref + floor_l)) ** gamma, 0.50, 1.18)
    colored = rgb_tuple(hex_color) * shade[:, :, None]
    return dest + (colored - dest) * np.clip(mask, 0.0, 1.0)[:, :, None]


def build_bride_cloth(spec: dict, skin_target: np.ndarray) -> Image.Image:
    """Build clean 1024x1024 body texture matching each bride's baseId:
    - female_party_01 (gowns 03..08, 10): real studio anatomical bare shoulders, collarbone, arms & hands, erasing the thin white/teal tank straps!
    - female_adult_11 / 07 / 08 (Ao Dai 01, 02, 09): harmonized hands & neck skin matching face tone.
    """
    size = 1024
    base_id = spec['baseId']
    raw = load_glb_texture(base_id, 'body').resize((size, size), Image.Resampling.LANCZOS)
    src = np.array(raw, dtype=np.float32)
    yy, xx = np.mgrid[:size, :size].astype(np.float32) / (size - 1.0)
    red, green, blue = src[:, :, 0], src[:, :, 1], src[:, :, 2]
    luma = red * 0.213 + green * 0.715 + blue * 0.072

    if base_id == 'female_adult_03':
        clean = src.copy()
        # Clean right bare arm skin (xx 0.72..0.90, yy 0.53..0.67 — zero tattoo or purple band)
        arm_ref = np.median(clean[540:680, 740:920], axis=(0, 1))
        r_c, g_c, b_c = clean[:, :, 0], clean[:, :, 1], clean[:, :, 2]
        # 1) Paint ALL purple dress & modeled 3D shoulder-strap UV zones (yy 0.16..0.50 & yy 0.69..0.99 inside xx 0.26..0.74)
        #    with smooth bare shoulder skin so watertight shoulder geometry looks 100% bare with ZERO purple and ZERO holes!
        purple_all = (r_c > g_c + 5.0) & (b_c > g_c + 3.0)
        strap_strips = (yy > 0.16) & (yy < 0.51) & (xx > 0.26) & (xx < 0.74)
        lower_bodice = (yy > 0.69) & (yy < 0.99) & (xx > 0.27) & (xx < 0.73)
        wrist_band = (xx < 0.105) & (yy > 0.49) & (yy < 0.72) & ((b_c > g_c - 6.0) | (luma < 140.0))
        center_strap = (xx > 0.43) & (xx < 0.57) & (yy > 0.52) & (yy < 0.64) & ((b_c > g_c - 8.0) | (luma < 128.0))
        arm_tattoo = (xx > 0.24) & (xx < 0.34) & (yy > 0.53) & (yy < 0.66) & (luma < 152.0)
        erase_m = np.clip(gaussian_filter((purple_all | strap_strips | lower_bodice | wrist_band | center_strap | arm_tattoo).astype(np.float32), sigma=3.0) * 2.2, 0.0, 1.0)
        clean = clean + (arm_ref[None, None, :] - clean) * erase_m[:, :, None]
        # 2) Softly even out the two vertical strap shadow lines on front/back shoulder zone (xx 0.39..0.44 & 0.56..0.61)
        strap_shadow = (yy > 0.48) & (yy < 0.73) & (((xx > 0.385) & (xx < 0.445)) | ((xx > 0.555) & (xx < 0.615)))
        sh_m = gaussian_filter(strap_shadow.astype(np.float32), sigma=4.0)
        smooth_skin = gaussian_filter(clean, sigma=(10.0, 16.0, 0))
        clean = clean + (smooth_skin - clean) * (sh_m * 0.75)[:, :, None]
        # 3) Harmonize ALL bare arms, shoulders, chest, painted strap islands & hands cleanly to exact face skin_target!
        c_luma = clean[:, :, 0] * 0.213 + clean[:, :, 1] * 0.715 + clean[:, :, 2] * 0.072
        bare_skin = (
            (c_luma > 55.0)
            & ((clean[:, :, 0] - clean[:, :, 2]) > 14.0)
            & (clean[:, :, 0] > clean[:, :, 1] + 4.0)
        ).astype(np.float32)
        bare_skin = gaussian_filter(bare_skin, sigma=2.5)
        if (bare_skin > 0.55).any():
            cur_s = np.median(clean[bare_skin > 0.55], axis=0)
            clean = np.clip(clean + (skin_target - cur_s)[None, None, :] * 0.85 * bare_skin[:, :, None], 0.0, 255.0)
        return Image.fromarray(np.uint8(np.clip(clean, 0.0, 255.0)))

    if base_id == 'female_party_01':
        clean = src.copy()
        # Sample clean bare arm skin from female_party_01 (yy 0.52..0.68, xx 0.10..0.32)
        arm_ref = np.median(clean[540:680, 100:320], axis=(0, 1))
        # 1) Erase thin white/teal camisole straps & teal bra triangle in upper chest/shoulder zone (yy 0.41..0.77, xx 0.34..0.66)
        is_teal_or_white = (
            ((blue > red + 6.0) | ((red > 170.0) & (green > 165.0) & (blue > 158.0) & ((red - blue) < 28.0)))
            & (yy > 0.40)
            & (yy < 0.78)
            & (xx > 0.32)
            & (xx < 0.68)
        )
        # Paint ENTIRE camisole & teal/white strap zone (yy 0.24..0.78, xx 0.32..0.68) with smooth harmonized bare skin so zero white/teal fabric ever peeks near collarbones!
        camisole_top = (yy > 0.24) & (yy < 0.78) & (xx > 0.32) & (xx < 0.68) & ((blue > red + 4.0) | ((red - blue) < 28.0) | (luma > 185.0))
        erase_m = np.clip(gaussian_filter((is_teal_or_white | camisole_top).astype(np.float32), sigma=3.5) * 1.9, 0.0, 1.0)
        clean = clean + (arm_ref[None, None, :] - clean) * erase_m[:, :, None]

        # 2) Harmonize ALL bare arms, shoulders, chest & hands cleanly to exact face skin_target!
        c_luma = clean[:, :, 0] * 0.213 + clean[:, :, 1] * 0.715 + clean[:, :, 2] * 0.072
        bare_skin = (
            (c_luma > 55.0)
            & ((clean[:, :, 0] - clean[:, :, 2]) > 14.0)
            & (clean[:, :, 0] > clean[:, :, 1] + 4.0)
            & (yy > 0.36)
        ).astype(np.float32)
        bare_skin = gaussian_filter(bare_skin, sigma=2.5)
        if (bare_skin > 0.55).any():
            cur_s = np.median(clean[bare_skin > 0.55], axis=0)
            clean = np.clip(clean + (skin_target - cur_s)[None, None, :] * 0.85 * bare_skin[:, :, None], 0.0, 255.0)
        return Image.fromarray(np.uint8(np.clip(clean, 0.0, 255.0)))

    # Ao Dai (01 f11, 02 f07, 09 f08): harmonize ALL visible hand & neck skin pixels cleanly to skin_target,
    # AND tint any residual dark wrist-cuff/jacket pixels on f07/f08/f11 to spec['fabric'] so zero dark cuffs ever peek out!
    skin_mask = (
        ((red - blue) > 18.0)
        & (red > green + 4.0)
        & (luma > 78.0)
    ).astype(np.float32)
    skin_mask = gaussian_filter(skin_mask, sigma=2.5)
    if (skin_mask > 0.5).any():
        cur_skin = np.median(src[skin_mask > 0.5], axis=0)
        src = np.clip(src + (skin_target - cur_skin)[None, None, :] * 0.85 * skin_mask[:, :, None], 0.0, 255.0)
    cloth_mask = ((skin_mask < 0.25) & (luma > 3.0)).astype(np.float32)
    cloth_mask = gaussian_filter(cloth_mask, sigma=2.0)
    l2 = np.maximum(luma, 42.0)
    src = tint_region(src, l2, cloth_mask, spec['fabric'], gamma=0.58)
    return Image.fromarray(np.uint8(np.clip(src, 0.0, 255.0)))


def build_male02_uv_xyz_map(size: int = 1024):
    """Rasterize business_male_02.glb front chest triangles into UV space -> (x_m, y_m, front_mask)."""
    prims = json.loads(MALE02_MESH_JSON.read_text(encoding='utf-8'))
    x_map = np.zeros((size, size), dtype=np.float32)
    y_map = np.zeros((size, size), dtype=np.float32)
    f_mask = np.zeros((size, size), dtype=bool)
    S = 0.9254

    for p in prims:
        pos = np.asarray(p['pos'], dtype=np.float32)
        uv = np.asarray(p['uv'], dtype=np.float32)
        idx = np.asarray(p['idx'], dtype=np.int32).reshape(-1, 3)
        bones = p['bones']
        for i0, i1, i2 in idx:
            b0, b1, b2 = bones[i0], bones[i1], bones[i2]
            if not any(b in ('Bip01_Spine2', 'Bip01_Spine1', 'Bip01_Spine', 'Bip01_Neck') for b in (b0, b1, b2)):
                continue
            p0, p1, p2 = pos[i0], pos[i1], pos[i2]
            avg_y = (p0[1] + p1[1] + p2[1]) / 3.0
            avg_zm = ((p0[2] + p1[2] + p2[2]) / 3.0 + 1.0) * S
            avg_xm = ((p0[0] + p1[0] + p2[0]) / 3.0) * S
            if avg_y > -0.025 or avg_zm < 0.92 or avg_zm > 1.54 or abs(avg_xm) > 0.195:
                continue
            u0, v0 = uv[i0, 0] * (size - 1), uv[i0, 1] * (size - 1)
            u1, v1 = uv[i1, 0] * (size - 1), uv[i1, 1] * (size - 1)
            u2, v2 = uv[i2, 0] * (size - 1), uv[i2, 1] * (size - 1)
            denom = (v1 - v2) * (u0 - u2) + (u2 - u1) * (v0 - v2)
            if abs(denom) < 1e-3:
                continue
            minx = max(0, int(min(u0, u1, u2)))
            maxx = min(size - 1, int(max(u0, u1, u2)) + 1)
            miny = max(0, int(min(v0, v1, v2)))
            maxy = min(size - 1, int(max(v0, v1, v2)) + 1)
            yy, xx = np.mgrid[miny:maxy + 1, minx:maxx + 1]
            w0 = ((v1 - v2) * (xx - u2) + (u2 - u1) * (yy - v2)) / denom
            w1 = ((v2 - v0) * (xx - u2) + (u0 - u2) * (yy - v2)) / denom
            w2 = 1.0 - w0 - w1
            m = (w0 >= -1e-3) & (w1 >= -1e-3) & (w2 >= -1e-3)
            if not m.any():
                continue
            xm = (w0[m] * p0[0] + w1[m] * p1[0] + w2[m] * p2[0]) * S
            ym = ((w0[m] * p0[2] + w1[m] * p1[2] + w2[m] * p2[2]) + 1.0) * S
            x_map[miny:maxy + 1, minx:maxx + 1][m] = xm
            y_map[miny:maxy + 1, minx:maxx + 1][m] = ym
            f_mask[miny:maxy + 1, minx:maxx + 1][m] = True
    return x_map, y_map, f_mask


def build_groom_cloth(num: str, spec: dict, skin_target: np.ndarray, male02_uv_xyz) -> Image.Image:
    size = 1024
    raw = load_glb_texture(spec['baseId'], 'body').resize((size, size), Image.Resampling.LANCZOS)
    src = np.array(raw, dtype=np.float32)
    yy, xx = np.mgrid[:size, :size].astype(np.float32) / (size - 1.0)
    red, green, blue = src[:, :, 0], src[:, :, 1], src[:, :, 2]
    luma = red * 0.213 + green * 0.715 + blue * 0.072
    dest = src.copy()

    # 1. Harmonize hand skin tone
    hand_mask = ((yy < 0.16) & ((xx < 0.245) | (xx > 0.755)) & (red - blue > 20.0) & (luma > 85.0)).astype(np.float32)
    hand_mask = gaussian_filter(hand_mask, sigma=2.0)
    if (hand_mask > 0.5).any():
        cur_hand = np.median(dest[hand_mask > 0.5], axis=0)
        dest = np.clip(dest + (skin_target - cur_hand)[None, None, :] * 0.78 * hand_mask[:, :, None], 0.0, 255.0)

    tie_uv = (
        ((yy >= 0.068) & (yy < 0.145) & (xx > 0.350) & (xx < 0.602))
        | ((yy < 0.145) & (xx > 0.465) & (xx < 0.602))
    ).astype(np.float32)

    # 2. Sleeves down to shoulder-cap seam (yy = 0.566)
    l_clean = np.maximum(luma, 46.0)
    gamma_j = 0.48 if spec.get('deepBlack') or spec.get('velvetSuit') else 0.64
    if spec['cut'] == 'ao-dai':
        sleeves = (((xx < 0.375) | (xx > 0.625)) & (yy > 0.145) & (yy < 0.568)).astype(np.float32)
        sleeves = gaussian_filter(sleeves, sigma=1.5)
        dest = tint_region(dest, l_clean, sleeves, spec['fabric'], gamma=0.58)
    else:
        sleeves = (((xx < 0.295) | (xx > 0.705)) & (yy > 0.145) & (yy < 0.566)).astype(np.float32)
        sleeves = gaussian_filter(sleeves, sigma=1.5)
        dest = tint_region(dest, l_clean, sleeves, spec['fabric'], gamma=gamma_j, floor_l=54.0)

    # 3. Trousers strictly below the sleeve cap (yy > 0.568)
    trousers = (((xx < 0.288) | (xx > 0.712)) & (yy > 0.568)).astype(np.float32)
    trousers = gaussian_filter(trousers, sigma=1.2)
    l_trouser = np.maximum(luma, 38.0)
    gamma_t = 0.48 if spec['trouser'] in ('#131418', '#16161b') else (0.52 if spec['cut'] == 'ao-dai' else 0.64)
    dest = tint_region(dest, l_trouser, trousers, spec['trouser'], gamma=gamma_t, floor_l=50.0)

    # 4. Shoes
    shoes = (
        (yy < 0.138)
        & (((xx > 0.22) & (xx < 0.410)) | ((xx > 0.590) & (xx < 0.78)))
        & (luma > 4.0)
        & (tie_uv < 0.5)
    ).astype(np.float32)
    shoes = gaussian_filter(shoes, sigma=1.5)
    dest = tint_region(dest, luma, shoes, spec['shoe'], gamma=0.60)

    # 5. Center suit torso, shirt V, open-collar skin V (05,06,07), olive waistcoat (04), & crisp pocket square
    if spec['cut'] == 'suit':
        shirt_bib = (yy > 0.40) & (yy < 0.58) & (np.abs(xx - 0.50) < 0.08) & (luma > 95.0)
        shirt_collar = (yy > 0.40) & (yy < 0.59) & (((xx > 0.295) & (xx < 0.405)) | ((xx > 0.595) & (xx < 0.705))) & (luma > 95.0)
        shirt_cuffs = (yy > 0.65) & (yy < 0.89) & (((xx > 0.295) & (xx < 0.375)) | ((xx > 0.625) & (xx < 0.705))) & (luma > 95.0)
        shirt_all = gaussian_filter(
            np.clip(shirt_bib.astype(np.float32) + shirt_collar.astype(np.float32) + shirt_cuffs.astype(np.float32), 0.0, 1.0),
            sigma=2.0,
        )

        in_center = ((xx >= 0.265) & (xx <= 0.735) & (yy >= 0.142) & (yy <= 0.995)).astype(np.float32)
        in_center = in_center * (1.0 - ((yy > 0.566) & ((xx < 0.288) | (xx > 0.712))).astype(np.float32))
        suit_torso = np.clip(in_center * (1.0 - shirt_all), 0.0, 1.0)
        suit_torso = gaussian_filter(suit_torso, sigma=1.5)
        dest = tint_region(dest, l_clean, suit_torso, spec['fabric'], gamma=gamma_j, floor_l=54.0)
        dest = tint_region(dest, luma, shirt_all, spec['shirt'], gamma=0.42)

        # Look 04: 3-piece Olive-Green Waistcoat V-front inside lower shirt bib (yy in 0.40..0.520)
        if spec.get('waistcoat'):
            wc_v_half = 0.008 + np.maximum(0.0, yy - 0.455) * 0.52
            wc_mask = (
                shirt_bib
                & (yy >= 0.400)
                & (yy <= 0.520)
                & ((yy < 0.455) | (np.abs(xx - 0.50) > wc_v_half))
            ).astype(np.float32)
            wc_mask = gaussian_filter(wc_mask, sigma=1.4)
            dest = tint_region(dest, np.maximum(luma, 80.0), wc_mask, spec['waistcoat'], gamma=0.45)

        # Looks 05, 06, 07: Crisp subtle top-button throat V notch (strictly top 2cm at collar yy >= 0.542, NEVER down chest!)
        if spec.get('openCollar'):
            v_frac = np.clip((yy - 0.542) / 0.036, 0.0, 1.0)
            skin_v = (
                shirt_bib
                & (yy >= 0.542)
                & (yy <= 0.580)
                & (np.abs(xx - 0.50) < (0.003 + 0.015 * v_frac))
            ).astype(np.float32)
            skin_v_blur = gaussian_filter(skin_v, sigma=1.6)
            neck_skin = skin_target * np.array([0.92, 0.90, 0.89], dtype=np.float32)
            dest = dest + (neck_skin[None, None, :] - dest) * np.clip(skin_v_blur * 1.1, 0.0, 1.0)[:, :, None]

        # Crisp white silk breast pocket square on 05 (navy double-breasted suit)
        if spec.get('pocketSquare'):
            x_map, y_map, f_mask = male02_uv_xyz
            ps_mask = (
                f_mask
                & (x_map > 0.062)
                & (x_map < 0.112)
                & (y_map > 1.320)
                & (y_map < 1.344)
                & (yy > 0.16)
                & (yy < 0.60)
            ).astype(np.float32)
            ps_mask = gaussian_filter(ps_mask, sigma=1.2)
            dest = dest + (rgb_tuple(spec['pocketSquare'])[None, None, :] - dest) * np.clip(ps_mask * 1.2, 0.0, 1.0)[:, :, None]

        tie_top = gaussian_filter(tie_uv, sigma=1.2)
        tie_col = spec['tie'] if spec['tie'] else spec['shirt']
        dest = dest + (rgb_tuple(tie_col)[None, None, :] - dest) * tie_top[:, :, None]

    return Image.fromarray(np.uint8(np.clip(dest, 0.0, 255.0)))


def main():
    import sys
    args = sys.argv[1:]
    fast_fc = '--faces-cloth-only' in args
    only = {a for a in args if not a.startswith('--')}
    landmarks = json.loads(LANDMARKS_JSON.read_text(encoding='utf-8'))
    male02_uv_xyz = build_male02_uv_xyz_map(1024)

    for idx in range(1, 11):
        num = f'{idx:02d}'
        if only and num not in only:
            continue
        photo = np.array(Image.open(LOOKS / f'{num}.webp').convert('RGB'), dtype=np.float32)
        lm_pair = landmarks[num]

        # Bride face (baked onto headId!), cloth (baked onto baseId!), & optional garment/normal/rough/sleeve
        b_spec = BRIDE_SPECS[num]
        b_face_img, b_skin = build_face_atlas(b_spec.get('headId', b_spec['baseId']), photo, lm_pair['bride'])
        b_face_img.save(LOOKS / f'{num}-bride-face.webp', 'WEBP', quality=90, method=5)
        b_cloth_img = build_bride_cloth(b_spec, b_skin)
        b_cloth_img.save(LOOKS / f'{num}-bride-cloth.webp', 'WEBP', quality=88, method=5)
        b_rough_img = None
        b_sleeve_img = None
        if not fast_fc:
            b_garm_img, b_nrm_img, b_rough_img, b_sleeve_img = bake_garment_and_sleeve(RECON / f'{num}-bride.glb', b_spec, is_bride=True)
            b_garm_img.save(LOOKS / f'{num}-bride-garment.webp', 'WEBP', quality=90, method=5)
            b_nrm_img.save(LOOKS / f'{num}-bride-garment-nrm.webp', 'WEBP', quality=86, method=4)
            if b_rough_img is not None:
                b_rough_img.save(LOOKS / f'{num}-bride-garment-rough.webp', 'WEBP', quality=85, method=4)
            if b_sleeve_img is not None:
                b_sleeve_img.save(LOOKS / f'{num}-bride-sleeve.webp', 'WEBP', quality=90, method=5)

        # Groom face (baked onto headId!), cloth (baked onto baseId!), and for Ao Dai photo-baked garment, 3D normal map & sleeve
        g_spec = GROOM_SPECS[num]
        g_face_img, g_skin = build_face_atlas(g_spec.get('headId', g_spec['baseId']), photo, lm_pair['groom'])
        g_face_img.save(LOOKS / f'{num}-groom-face.webp', 'WEBP', quality=90, method=5)
        g_cloth_img = build_groom_cloth(num, g_spec, g_skin, male02_uv_xyz)
        g_cloth_img.save(LOOKS / f'{num}-groom-cloth.webp', 'WEBP', quality=88, method=5)
        if not fast_fc and g_spec['cut'] == 'ao-dai':
            g_garm_img, g_nrm_img, _g_rough, g_sleeve_img = bake_garment_and_sleeve(RECON / f'{num}-groom.glb', g_spec, is_bride=False)
            g_garm_img.save(LOOKS / f'{num}-groom-garment.webp', 'WEBP', quality=90, method=5)
            g_nrm_img.save(LOOKS / f'{num}-groom-garment-nrm.webp', 'WEBP', quality=86, method=4)
            if g_sleeve_img is not None:
                g_sleeve_img.save(LOOKS / f'{num}-groom-sleeve.webp', 'WEBP', quality=88, method=5)

        print(f'baked studio-2 look {num} ({b_spec["baseId"]}+{b_spec["headId"]})')


if __name__ == '__main__':
    main()
