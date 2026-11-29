"""Rebuild all photorealistic face, cloth, garment, and sleeve atlases for Wedding Wardrobe 01..10.

Bakes real 1536x1536 photorealistic embroidery, jacquard brocade, Chantilly lace, beaded sequins,
draped satin folds, and black tuxedo shawl lapels directly from the 20 reconstruction/*.glb meshes
and 01..10.webp studio portraits onto our clean articulated SkinnedMesh garments & Rocketbox rigs.
Only requires: Pillow, NumPy, SciPy.
"""

import io
import json
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageColor
from scipy.ndimage import binary_dilation, distance_transform_edt, gaussian_filter, map_coordinates

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'apps/web/public/assets'
LOOKS = ASSETS / 'wedding-couple'
RECON = LOOKS / 'reconstruction'
SCRATCH = Path(r'C:\Users\phong\.gemini\antigravity\brain\d2f59e21-6498-4796-ae9e-7a6186c4a879\scratch')
LANDMARKS_JSON = SCRATCH / 'flow_landmarks.json'
MALE02_MESH_JSON = SCRATCH / 'male02_body_mesh.json'

# Measured directly on 512px upright head textures, normalized to 256px reference:
ANCHORS_256 = {
    'female_adult_11': [(110.5, 72.2), (145.4, 72.2), (127.9, 90.6), (127.8, 103.2)],
    'female_adult_03': [(110.5, 72.3), (145.4, 72.2), (128.1, 90.7), (127.8, 103.2)],
    'business_male_02': [(110.0, 72.3), (145.5, 72.3), (128.0, 90.3), (127.8, 103.2)],
}

# Per-look geometry & reconstruction alignment ranges (measured directly on reconstruction/*.glb):
BRIDE_SPECS = {
    '01': {
        'baseId': 'female_adult_11', 'cut': 'ao-dai', 'fabric': '#a71827', 'accent': '#dfa94f',
        'yTop': 1.428, 'yWaist': 1.12, 'yBot': 0.150, 'coreTop': 0.118, 'coreWaist': 0.106, 'coreBot': 0.158,
        'hasSleeve': True, 'sleeveX': (0.134, 0.186), 'sleeveY': (0.89, 1.35), 'rejectSkin': True,
    },
    '02': {
        'baseId': 'female_adult_11', 'cut': 'ao-dai', 'fabric': '#f6eee2', 'accent': '#e4cdb1',
        'yTop': 1.412, 'yWaist': 1.10, 'yBot': 0.120, 'coreTop': 0.112, 'coreWaist': 0.100, 'coreBot': 0.148,
        'hasSleeve': True, 'sleeveX': (0.122, 0.175), 'sleeveY': (0.88, 1.34), 'rejectSkin': True,
    },
    '03': {
        'baseId': 'female_adult_03', 'cut': 'ball', 'fabric': '#fcf4e8', 'accent': '#eadbc8',
        'yTop': 1.255, 'yWaist': 1.08, 'yBot': 0.045, 'coreTop': 0.112, 'coreWaist': 0.098, 'coreBot': 0.300,
        'hasSleeve': False, 'rejectSkin': True, 'rejectAllSkin': True,
    },
    '04': {
        'baseId': 'female_adult_11', 'cut': 'line', 'fabric': '#f7eee3', 'accent': '#dfc7ae', 'laceSleeve': True,
        'yTop': 1.312, 'yWaist': 1.10, 'yBot': 0.045, 'coreTop': 0.108, 'coreWaist': 0.098, 'coreBot': 0.225,
        'hasSleeve': True, 'sleeveX': (0.122, 0.172), 'sleeveY': (0.90, 1.16), 'rejectSkin': True, 'rejectAllSkin': True, 'rejectSleeveDark': 165.0,
    },
    '05': {
        'baseId': 'female_adult_03', 'cut': 'column', 'fabric': '#eadac4', 'accent': '#f6ead9',
        'yTop': 1.305, 'yWaist': 1.10, 'yBot': 0.050, 'coreTop': 0.106, 'coreWaist': 0.092, 'coreBot': 0.165,
        'hasSleeve': False, 'rejectSkin': True, 'rejectAllSkin': True,
    },
    '06': {
        'baseId': 'female_adult_03', 'cut': 'line', 'fabric': '#f3e3df', 'accent': '#c06b7f',
        'yTop': 1.330, 'yWaist': 1.09, 'yBot': 0.045, 'coreTop': 0.112, 'coreWaist': 0.104, 'coreBot': 0.250,
        'hasSleeve': True, 'flutterSleeve': True, 'sleeveX': (0.125, 0.220), 'sleeveY': (1.18, 1.36),
        'rejectSkin': False, 'rejectBlushSkin': True, 'boostSat': 1.24,
    },
    '07': {
        'baseId': 'female_adult_03', 'cut': 'line', 'fabric': '#fcf8ec', 'accent': '#e9dcc3',
        'yTop': 1.310, 'yWaist': 1.10, 'yBot': 0.060, 'coreTop': 0.108, 'coreWaist': 0.096, 'coreBot': 0.195,
        'hasSleeve': False, 'rejectSkin': True, 'rejectAllSkin': True,
    },
    '08': {
        'baseId': 'female_adult_03', 'cut': 'mermaid', 'fabric': '#cfa97a', 'accent': '#eed6aa',
        'yTop': 1.262, 'yWaist': 1.10, 'yBot': 0.050, 'coreTop': 0.100, 'coreWaist': 0.088, 'coreBot': 0.155,
        'hasSleeve': False, 'rejectSkin': False, 'rejectTopSkin': True,
    },
    '09': {
        'baseId': 'female_adult_11', 'cut': 'ao-dai', 'fabric': '#d8919e', 'accent': '#f5c6cf',
        'yTop': 1.402, 'yWaist': 1.09, 'yBot': 0.150, 'coreTop': 0.114, 'coreWaist': 0.102, 'coreBot': 0.150,
        'hasSleeve': True, 'sleeveX': (0.126, 0.180), 'sleeveY': (0.89, 1.22), 'rejectSkin': True, 'rejectHair': True, 'rejectSleeveDark': 150.0,
    },
    '10': {
        'baseId': 'female_adult_03', 'cut': 'column', 'fabric': '#f8f1e6', 'accent': '#dfc9b5',
        'yTop': 1.320, 'yWaist': 1.10, 'yBot': 0.050, 'coreTop': 0.106, 'coreWaist': 0.090, 'coreBot': 0.172,
        'hasSleeve': False, 'rejectSkin': True, 'rejectAllSkin': True,
    },
}

GROOM_SPECS = {
    '01': {
        'baseId': 'business_male_02', 'cut': 'ao-dai', 'fabric': '#1f324d', 'trouser': '#efe6d4', 'shoe': '#1d1b1c',
        'shirt': '#f6f4f0', 'tie': None, 'yTop': 1.512, 'yWaist': 1.05, 'yBot': 0.460,
        'coreTop': 0.155, 'coreWaist': 0.150, 'coreBot': 0.172, 'hasSleeve': True, 'sleeveX': (0.172, 0.232), 'sleeveY': (0.90, 1.43),
    },
    '02': {
        'baseId': 'business_male_02', 'cut': 'ao-dai', 'fabric': '#7d5238', 'trouser': '#efe6d4', 'shoe': '#3c2317',
        'shirt': '#f6f4f0', 'tie': None, 'yTop': 1.512, 'yWaist': 1.05, 'yBot': 0.460,
        'coreTop': 0.146, 'coreWaist': 0.142, 'coreBot': 0.166, 'hasSleeve': True, 'sleeveX': (0.160, 0.218), 'sleeveY': (0.90, 1.43),
    },
    '03': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#1c1d22', 'trouser': '#1b1c21', 'shoe': '#17171a', 'shirt': '#f7f5f1', 'tie': None},
    '04': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#424934', 'trouser': '#424934', 'shoe': '#231e1c', 'shirt': '#f7f5f0', 'tie': '#dfd0b4'},
    '05': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#1e2c44', 'trouser': '#1e2c44', 'shoe': '#1b1a1c', 'shirt': '#dce6f2', 'tie': None, 'pocketSquare': '#f7f5f1'},
    '06': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#8a9881', 'trouser': '#8a9881', 'shoe': '#7c4c2b', 'shirt': '#f5efe4', 'tie': None},
    '07': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#c9b79c', 'trouser': '#c9b79c', 'shoe': '#b5a184', 'shirt': '#f8f5ef', 'tie': None},
    '08': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#f3eee3', 'trouser': '#1b1b20', 'shoe': '#19191d', 'shirt': '#faf8f4', 'tie': None},
    '09': {
        'baseId': 'business_male_02', 'cut': 'ao-dai', 'fabric': '#1e4d3b', 'trouser': '#efe6d4', 'shoe': '#1e1d1e',
        'shirt': '#f6f4f0', 'tie': None, 'yTop': 1.512, 'yWaist': 1.05, 'yBot': 0.460,
        'coreTop': 0.155, 'coreWaist': 0.150, 'coreBot': 0.172, 'hasSleeve': True, 'sleeveX': (0.172, 0.232), 'sleeveY': (0.90, 1.43),
    },
    '10': {'baseId': 'business_male_02', 'cut': 'suit', 'fabric': '#4a1423', 'trouser': '#1b1b20', 'shoe': '#18181b', 'shirt': '#f8f6f2', 'tie': None},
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
    uv = acc_np(prim['attributes']['TEXCOORD_0']).astype(np.float32)
    idx = acc_np(prim['indices']).reshape(-1, 3)
    img_bv = doc['bufferViews'][doc['images'][0]['bufferView']]
    im = Image.open(io.BytesIO(data[bstart + img_bv.get('byteOffset', 0):bstart + img_bv.get('byteOffset', 0) + img_bv['byteLength']])).convert('RGB')
    return pos, uv, idx, np.array(im, dtype=np.float32)


def render_recon_ortho(pos: np.ndarray, uv: np.ndarray, idx: np.ndarray, tex: np.ndarray, back: bool = False, W: int = 360, H: int = 720):
    """Orthographic software rasterizer in exact metric coordinates:
    x in [-0.48, +0.48] -> [0, W-1]; y in [0.00, 1.84] -> [H-1, 0]."""
    rx = -pos[:, 0] if back else pos[:, 0]
    ry = pos[:, 1]
    rz = -pos[:, 2] if back else pos[:, 2]
    scale = H / 1.84
    sx = rx * scale + W * 0.5
    sy = (H - 1.0) - ry * scale

    canvas = np.zeros((H, W, 3), dtype=np.float32)
    zbuf = np.full((H, W), -1e9, dtype=np.float32)
    mask = np.zeros((H, W), dtype=bool)
    th_h, th_w = tex.shape[:2]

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

    return canvas, mask, scale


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


def bake_garment_and_sleeve(recon_path: Path, spec: dict, is_bride: bool) -> tuple[Image.Image, Image.Image | None]:
    """Bake 1024x1024 garment atlas (left 512=front, right 512=back) and optional 512x512 sleeve atlas."""
    pos, uv, idx, tex = load_recon_glb(recon_path)
    front_rgb, front_mask, scale = render_recon_ortho(pos, uv, idx, tex, back=False)
    back_rgb, back_mask, _ = render_recon_ortho(pos, uv, idx, tex, back=True)

    # Remove skin/hand pixels on front mask where appropriate so hands/arms never bake onto garment
    front_clean_mask = front_mask.copy()
    H, W = front_mask.shape
    yy_o, xx_o = np.mgrid[:H, :W].astype(np.float32)
    x_o = (xx_o - W * 0.5) / scale
    y_o = ((H - 1.0) - yy_o) / scale

    if spec.get('rejectSkin', False):
        skin_f = is_skin_pixel(front_rgb)
        if spec.get('rejectAllSkin', False):
            # White/ivory/blush gowns: reject ALL skin (chest cleavage + hands + arms)
            front_clean_mask = front_clean_mask & (~binary_dilation(skin_f, iterations=4))
        elif spec['fabric'] in ('#a71827', '#d8919e'):
            skin_f = skin_f & (((y_o > 0.66) & (y_o < 0.96) & (np.abs(x_o) > 0.088)) | (y_o > spec['yTop'] - 0.015))
            front_clean_mask = front_clean_mask & (~binary_dilation(skin_f, iterations=3))
        else:
            skin_f = skin_f & ((np.abs(x_o) > 0.085) | (y_o > spec['yTop'] - 0.02))
            front_clean_mask = front_clean_mask & (~binary_dilation(skin_f, iterations=3))
    if spec.get('rejectBlushSkin', False):
        # 06 Blush floral tulle: reject ONLY bare chest/neck skin above V-neck and outer bare arms — preserve ALL pink blossoms!
        r_f, g_f, b_f = front_rgb[:, :, 0], front_rgb[:, :, 1], front_rgb[:, :, 2]
        bare_skin = ((r_f - b_f) > 36.0) & ((r_f - g_f) > 14.0) & (
            ((y_o > 1.22) & (np.abs(x_o) < 0.085))
            | ((y_o > 0.68) & (y_o < 1.24) & (np.abs(x_o) > 0.125))
        )
        front_clean_mask = front_clean_mask & (~binary_dilation(bare_skin, iterations=3))
    if spec.get('rejectTopSkin', False):
        # 08 Champagne mermaid: reject warm peach skin above bust neckline & dark shadows along hips
        r_f, g_f, b_f = front_rgb[:, :, 0], front_rgb[:, :, 1], front_rgb[:, :, 2]
        l_f = r_f * 0.299 + g_f * 0.587 + b_f * 0.114
        top_skin = (y_o > 1.25) & ((r_f - g_f) > 15.0) & ((r_f - b_f) > 32.0)
        dark_gap = (l_f < 102.0)
        front_clean_mask = front_clean_mask & (~binary_dilation(top_skin | dark_gap, iterations=3))
    if spec.get('rejectHair', False):
        # 09 Bride: remove dark shoulder hair locks resting over pink Ao Dai collarbone
        l_f = front_rgb[:, :, 0] * 0.299 + front_rgb[:, :, 1] * 0.587 + front_rgb[:, :, 2] * 0.114
        hair_f = (y_o > 1.18) & (l_f < 115.0)
        front_clean_mask = front_clean_mask & (~binary_dilation(hair_f, iterations=4))

    # For Groom Ao Dai (01, 02, 09): reject hand skin pixels along tunic sides (y in 0.70..0.98) & neck skin
    if not is_bride and spec['cut'] == 'ao-dai':
        hand_f = is_skin_pixel(front_rgb) & (((y_o > 0.68) & (y_o < 0.98)) | (y_o > spec['yTop'] - 0.015))
        front_clean_mask = front_clean_mask & (~binary_dilation(hand_f, iterations=3))

    # Build 1024x1024 garment atlas: left [0..512] = FRONT, right [512..1024] = BACK
    out_h, half_w = 1024, 512
    v_grid, u_grid = np.mgrid[:out_h, :half_w].astype(np.float32)
    v_norm = v_grid / (out_h - 1.0)
    u_norm = u_grid / (half_w - 1.0)  # 0 (right side -PI/2) -> 0.5 (center 0) -> 1 (left side +PI/2)

    y_top, y_waist, y_bot = spec['yTop'], spec['yWaist'], spec['yBot']
    if spec['cut'] == 'ao-dai':
        y_sample = y_top + (y_bot - y_top) * v_norm
    else:
        tb = np.clip(v_norm / 0.32, 0.0, 1.0)
        ts = np.clip((v_norm - 0.32) / 0.68, 0.0, 1.0)
        y_sample = np.where(v_norm <= 0.32, y_top + (y_waist - y_top) * tb, y_waist + (y_bot - y_waist) * ts)

    # Measure per-row cloth horizontal centroid inside [-0.24..0.24] so slightly shifted models (like 06) stay dead-centered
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

    if spec['cut'] != 'ao-dai' and spec['fabric'] not in ('#cfa97a',):
        luma_f = front_tile[:, :, 0] * 0.299 + front_tile[:, :, 1] * 0.587 + front_tile[:, :, 2] * 0.114
        min_l = 108.0 if spec.get('rejectBlushSkin') else 135.0
        front_valid = front_valid & (luma_f > min_l)
    front_tile = fill_invalid_pixels(front_tile, front_valid)

    # Optional gentle blush/floral vibrancy boost (Look 06 blush floral tulle)
    if spec.get('boostSat'):
        sat = float(spec['boostSat'])
        lum_t = (front_tile[:, :, 0] * 0.299 + front_tile[:, :, 1] * 0.587 + front_tile[:, :, 2] * 0.114)[:, :, None]
        front_tile = np.clip(lum_t + (front_tile - lum_t) * sat, 0.0, 255.0)
        # Warm blush tint on 06 so pastel rose hue matches 06.webp cleanly
        front_tile = np.clip(front_tile * np.array([1.02, 0.97, 0.96], dtype=np.float32)[None, None, :], 0.0, 255.0)

    # Clean up subtle dark noise along the extreme side edges (u < 0.06 or u > 0.94)
    front_core = front_tile[:, 80:432, :]
    front_med = np.median(front_core.reshape(-1, 3), axis=0)

    # Sample BACK panel from back_rgb with AI back-smudge suppression
    back_clean_mask = back_mask.copy()
    if spec.get('rejectSkin', False):
        back_clean_mask = back_clean_mask & (~binary_dilation(is_skin_pixel(back_rgb), iterations=3))
    back_tile, back_valid = sample_ortho_rgb(back_rgb, back_clean_mask, -x_sample, y_clamped, scale)
    # Reject dark blotchy artifacts on reconstructed back compared to clean front fabric median
    back_luma = back_tile[:, :, 0] * 0.299 + back_tile[:, :, 1] * 0.587 + back_tile[:, :, 2] * 0.114
    f_med_luma = float(front_med[0] * 0.299 + front_med[1] * 0.587 + front_med[2] * 0.114)
    back_diff = np.linalg.norm(back_tile - front_med[None, None, :], axis=2)
    back_valid = back_valid & (back_luma > f_med_luma * 0.58) & (back_diff < max(62.0, f_med_luma * 0.42))
    if back_valid.mean() < 0.15:
        # Fallback: smooth mirrored front fabric tone + soft vertical pleats
        back_tile = np.broadcast_to(front_med[None, None, :], front_tile.shape).copy()
    else:
        back_tile = fill_invalid_pixels(back_tile, back_valid)
        # Smooth residual reconstruction grain on back while preserving natural drape folds
        back_smooth = gaussian_filter(back_tile, sigma=(4.5, 4.5, 0))
        back_tile = back_tile * 0.45 + back_smooth * 0.55
        # Harmonize overall back brightness to front fabric median so front/back side seam is invisible
        b_med = np.median(back_tile[:, 100:412, :].reshape(-1, 3), axis=0)
        back_tile = np.clip(back_tile + (front_med - b_med)[None, None, :] * 0.72, 0.0, 255.0)

    garment_atlas = np.concatenate([front_tile, back_tile], axis=1)
    garment_img = Image.fromarray(np.uint8(np.clip(garment_atlas, 0.0, 255.0)))

    # Optional dedicated 512x512 SLEEVE atlas for Ao Dai (01,02,09 Bride & Groom), 04 Lace, and 06 Flutter
    sleeve_img = None
    if spec.get('hasSleeve'):
        s_size = 512
        sv, su = np.mgrid[:s_size, :s_size].astype(np.float32) / (s_size - 1.0)
        sy_lo, sy_hi = spec['sleeveY']
        sx_in, sx_out = spec['sleeveX']
        sy_m = sy_hi + (sy_lo - sy_hi) * sv  # v=0 shoulder top -> v=1 wrist cuff

        # Mirror circumference seamlessly: u=0..0.5 left-to-right across outer sleeve, 0.5..1.0 mirrored back
        u_fold = 1.0 - np.abs(2.0 * su - 1.0)  # 0 inner -> 1 outer -> 0 inner
        x_right = sx_in + (sx_out - sx_in) * (0.15 + 0.70 * u_fold)
        x_left = -x_right

        # Sample right & left sleeves from front_rgb
        sl_mask = front_mask.copy()
        if not spec.get('laceSleeve'):
            sl_mask = sl_mask & (~binary_dilation(is_skin_pixel(front_rgb), iterations=2))
        s_r, v_r = sample_ortho_rgb(front_rgb, sl_mask, x_right, sy_m, scale)
        s_l, v_l = sample_ortho_rgb(front_rgb, sl_mask, x_left, sy_m, scale)

        # Prefer valid pixels from right sleeve, blend with left where both valid (keep sharp embroidery on 01!)
        if spec['fabric'] == '#a71827' and is_bride:
            # 01 Bride has crisp shoulder & wrist gold peonies on BOTH sleeves — pick sharper side cleanly
            sl_rgb = np.where(v_r[:, :, None], s_r, s_l)
            sl_valid = v_r | v_l
        else:
            both = v_r & v_l
            sl_rgb = np.where(both[:, :, None], 0.5 * (s_r + s_l), np.where(v_r[:, :, None], s_r, s_l))
            sl_valid = v_r | v_l

        # Reject dark hair shadows or background pixels on light sleeves (02 ivory, 04 lace, 09 pink)
        sl_luma = sl_rgb[:, :, 0] * 0.299 + sl_rgb[:, :, 1] * 0.587 + sl_rgb[:, :, 2] * 0.114
        min_sl_luma = spec.get('rejectSleeveDark', max(12.0, f_med_luma * 0.42))
        sl_valid = sl_valid & (sl_luma > min_sl_luma)
        if spec.get('rejectHair') or spec.get('laceSleeve'):
            # Also reject any dark brownish hair stray pixels (low saturation or high red-blue gap on dark strands)
            sl_valid = sl_valid & (np.linalg.norm(sl_rgb - front_med[None, None, :], axis=2) < 65.0)
        if sl_valid.any():
            sl_rgb = fill_invalid_pixels(sl_rgb, sl_valid)
            s_med = np.median(sl_rgb.reshape(-1, 3), axis=0)
            sl_rgb = np.clip(sl_rgb + (front_med - s_med)[None, None, :] * (0.55 if spec.get('laceSleeve') else 0.72), 0.0, 255.0)
        else:
            sl_rgb = np.broadcast_to(front_med[None, None, :], (s_size, s_size, 3)).copy()

        sleeve_img = Image.fromarray(np.uint8(np.clip(sl_rgb, 0.0, 255.0)))

    return garment_img, sleeve_img


def solve_similarity_and_affine(dst_pts: np.ndarray, src_pts: np.ndarray):
    A = np.column_stack([dst_pts, np.ones(len(dst_pts), dtype=np.float64)])
    coef_x, _, _, _ = np.linalg.lstsq(A, src_pts[:, 0], rcond=None)
    coef_y, _, _, _ = np.linalg.lstsq(A, src_pts[:, 1], rcond=None)
    return coef_x, coef_y


def build_face_atlas(base_id: str, photo_rgb: np.ndarray, lm: dict) -> tuple[Image.Image, np.ndarray]:
    """Bake aligned photorealistic portrait onto 1024x1024 base head texture preserving eyes & smile."""
    size = 1024
    base_raw = load_glb_texture(base_id, 'head').resize((size, size), Image.Resampling.LANCZOS)
    base_up = np.array(base_raw.transpose(Image.Transpose.ROTATE_180), dtype=np.float32)

    if base_id == 'female_adult_11':
        yy_c, _ = np.mgrid[:size, :size].astype(np.float32)
        yellow_earring = (
            (yy_c < size * 0.11)
            & (base_up[:, :, 0] > 95.0)
            & (base_up[:, :, 1] > 75.0)
            & ((base_up[:, :, 0] - base_up[:, :, 2]) > 35.0)
        )
        hair_fill = np.array([24.0, 19.0, 17.0], dtype=np.float32)
        mask_ear = gaussian_filter(yellow_earring.astype(np.float32), sigma=3.0)
        base_up = base_up + (hair_fill[None, None, :] - base_up) * np.clip(mask_ear * 1.4, 0.0, 1.0)[:, :, None]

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

    target_skin = np.clip(photo_skin * 1.04, np.array([180.0, 134.0, 106.0]), np.array([240.0, 200.0, 174.0]))
    orig_luma = base_up[:, :, 0] * 0.299 + base_up[:, :, 1] * 0.587 + base_up[:, :, 2] * 0.114
    skin_mask = (
        smoothstep(68.0, 112.0, orig_luma)
        * smoothstep(-2.0, 14.0, base_up[:, :, 0] - base_up[:, :, 1])
        * smoothstep(-6.0, 12.0, base_up[:, :, 1] - base_up[:, :, 2])
        * (1.0 - smoothstep(0.73 * size, 0.83 * size, yy))
    )
    skin_shift = np.clip((target_skin - base_skin) * 0.68, -28.0, 28.0)
    harmonized_base = np.clip(base_up + skin_shift[None, None, :] * skin_mask[:, :, None], 0.0, 255.0)
    harmonized_skin = np.median(harmonized_base[skin_zone], axis=0)

    sigma = size * 0.022
    base_low = gaussian_filter(harmonized_base, sigma=(sigma, sigma, 0))
    warped_low = gaussian_filter(warped, sigma=(sigma, sigma, 0))
    matched_global = warped + np.clip((harmonized_skin - photo_skin) * 0.45, -24.0, 24.0)
    matched_freq = np.clip(base_low + (warped - warped_low), 0.0, 255.0)

    cx = mid[0]
    cy = mid[1] + 0.032 * size
    r2 = ((xx - cx) / (0.108 * size)) ** 2 + ((yy - cy) / (0.152 * size)) ** 2
    tzone = 1.0 - smoothstep(0.32, 1.0, r2)
    center_weight = 1.0 - smoothstep(0.12, 0.68, r2)
    matched = matched_freq + (matched_global - matched_freq) * center_weight[:, :, None]

    # Preserve authentic smiling eyes, brows, nose & mouth from 01..10.webp while rejecting edge hair shadows
    warped_luma = warped[:, :, 0] * 0.40 + warped[:, :, 1] * 0.48 + warped[:, :, 2] * 0.12
    feature_zone = (
        (np.abs(xx - mid[0]) < 0.092 * size)
        & (yy > mid[1] - 0.038 * size)
        & (yy < mouth_dst[1] + 0.035 * size)
    )
    hair_gate = np.maximum(feature_zone.astype(np.float32), smoothstep(46.0, 92.0, warped_luma))
    blend = tzone * 0.96 * hair_gate
    # Keep 75%+ of the photo's real Asian eyes/eyelids; softly protect only the center pupil socket
    for ex, ey in (left_dst, right_dst):
        eye_r2 = ((xx - ex) / (size * 0.017)) ** 2 + ((yy - ey) / (size * 0.010)) ** 2
        blend *= 0.72 + 0.28 * smoothstep(0.30, 1.40, eye_r2)

    out_up = np.clip(harmonized_base + (matched - harmonized_base) * blend[:, :, None], 0.0, 255.0).astype(np.uint8)
    out_img = Image.fromarray(out_up).transpose(Image.Transpose.ROTATE_180)
    return out_img, harmonized_skin.astype(np.float32)


def tint_region(dest: np.ndarray, luma: np.ndarray, mask: np.ndarray, hex_color: str, gamma: float = 0.68) -> np.ndarray:
    sel = luma[mask > 0.65]
    if sel.size == 0:
        return dest
    ref = max(25.0, float(np.median(sel)))
    shade = np.clip(((luma + 36.0) / (ref + 36.0)) ** gamma, 0.52, 1.18)
    colored = rgb_tuple(hex_color) * shade[:, :, None]
    return dest + (colored - dest) * np.clip(mask, 0.0, 1.0)[:, :, None]


def build_bride_cloth(spec: dict, skin_target: np.ndarray) -> Image.Image:
    size = 1024
    base_id = spec['baseId']
    raw = load_glb_texture(base_id, 'body').resize((size, size), Image.Resampling.LANCZOS)
    src = np.array(raw, dtype=np.float32)
    yy, xx = np.mgrid[:size, :size].astype(np.float32) / (size - 1.0)
    red, green, blue = src[:, :, 0], src[:, :, 1], src[:, :, 2]
    luma = red * 0.213 + green * 0.715 + blue * 0.072

    if base_id == 'female_adult_11':
        skin_mask = (
            (red - blue > 24.0)
            & (luma > 95.0)
            & (
                ((yy > 0.70) & ((xx < 0.19) | (xx > 0.81)))
                | ((yy > 0.37) & (yy < 0.51) & (np.abs(xx - 0.50) < 0.07))
            )
        ).astype(np.float32)
        skin_mask = gaussian_filter(skin_mask, sigma=2.5)
        if (skin_mask > 0.5).any():
            cur_skin = np.median(src[skin_mask > 0.5], axis=0)
            src = np.clip(src + (skin_target - cur_skin)[None, None, :] * skin_mask[:, :, None], 0.0, 255.0)
        sleeve_region = (yy > 0.335) & (yy < 0.620) & (luma > 5.0) & (skin_mask < 0.25)
        smoothed_sleeves = gaussian_filter(src, sigma=(2.8, 4.5, 0))
        sleeve_f = gaussian_filter(sleeve_region.astype(np.float32), sigma=2.0)
        src = src + (smoothed_sleeves - src) * sleeve_f[:, :, None]
        luma2 = src[:, :, 0] * 0.213 + src[:, :, 1] * 0.715 + src[:, :, 2] * 0.072
        dest = tint_region(src.copy(), luma2, sleeve_f, spec['fabric'], gamma=0.66)
        return Image.fromarray(np.uint8(np.clip(dest, 0.0, 255.0)))

    # female_adult_03 (bare-shoulder / strapless gowns 03, 05, 06, 07, 08, 10)
    clean = src.copy()
    arm_skin_sample = np.median(clean[520:620, 365:425], axis=(0, 1))
    forearm_skin_sample = np.median(clean[540:640, 110:165], axis=(0, 1))
    tat_raw = ((xx > 0.19) & (xx < 0.365) & (yy > 0.48) & (yy < 0.645) & (luma < 162.0) & (luma > 8.0)).astype(np.float32)
    tat_mask = np.clip(gaussian_filter(tat_raw, sigma=5.5) * 2.6, 0.0, 1.0)
    tat_blur = gaussian_filter(clean, sigma=(18.0, 18.0, 0))
    tat_patch = tat_blur * 0.35 + arm_skin_sample[None, None, :] * 0.65
    clean = clean + (tat_patch - clean) * tat_mask[:, :, None]

    bracelet_raw = ((xx > 0.032) & (xx < 0.090) & (yy > 0.500) & (yy < 0.700)).astype(np.float32)
    bracelet_mask = np.clip(gaussian_filter(bracelet_raw, sigma=3.5) * 1.4, 0.0, 1.0)
    clean = clean + (forearm_skin_sample[None, None, :] - clean) * bracelet_mask[:, :, None]

    purple_any = (
        ((blue > green + 6.0) & (red > green + 1.0))
        | ((xx > 0.265) & (xx < 0.735) & ((yy < 0.468) | (yy > 0.726)) & (luma > 4.0))
        | ((xx < 0.105) & (yy > 0.48) & (yy < 0.71) & (blue > green + 4.0))
    ).astype(np.float32)
    purple_mask = np.clip(gaussian_filter(purple_any, sigma=2.5) * 1.6, 0.0, 1.0)
    clean = clean + (arm_skin_sample[None, None, :] - clean) * purple_mask[:, :, None]

    clean_luma = clean[:, :, 0] * 0.213 + clean[:, :, 1] * 0.715 + clean[:, :, 2] * 0.072
    skin_iso = (
        (clean_luma > 55.0)
        & (clean[:, :, 0] - clean[:, :, 2] > 18.0)
        & (clean[:, :, 0] > clean[:, :, 1] + 5.0)
        & (yy < 0.90)
    ).astype(np.float32)
    skin_iso = gaussian_filter(skin_iso, sigma=3.0)
    if (skin_iso > 0.55).any():
        cur_arm = np.median(clean[skin_iso > 0.55], axis=0)
        clean = np.clip(clean + (skin_target - cur_arm)[None, None, :] * 0.75 * skin_iso[:, :, None], 0.0, 255.0)

    return Image.fromarray(np.uint8(np.clip(clean, 0.0, 255.0)))


def build_male02_uv_xyz_map(size: int = 1024):
    """Rasterize business_male_02.glb front chest triangles into UV space -> (x_m, y_m, front_mask)."""
    prims = json.loads(MALE02_MESH_JSON.read_text(encoding='utf-8'))
    x_map = np.zeros((size, size), dtype=np.float32)
    y_map = np.zeros((size, size), dtype=np.float32)
    f_mask = np.zeros((size, size), dtype=bool)
    S = 0.9254  # exact normalized-to-metric scale verified on business_male_02.glb

    for p in prims:
        pos = np.asarray(p['pos'], dtype=np.float32)
        uv = np.asarray(p['uv'], dtype=np.float32)
        idx = np.asarray(p['idx'], dtype=np.int32).reshape(-1, 3)
        bones = p['bones']
        for i0, i1, i2 in idx:
            b0, b1, b2 = bones[i0], bones[i1], bones[i2]
            if not any(b in ('Bip01_Spine2', 'Bip01_Spine1', 'Bip01_Spine', 'Bip01_Neck') for b in (b0, b1, b2)):
                continue
            # Vertex metric coordinates: x_m = x*S, y_m = (z+1)*S, z_front = -y*S
            p0, p1, p2 = pos[i0], pos[i1], pos[i2]
            # Check triangle is front-facing in chest zone
            v01 = p1 - p0
            v02 = p2 - p0
            n = np.cross(v01, v02)
            # In preRotation [-90,0,0], front normal has -n[1] > 0 (or check y < -0.025 front surface)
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
        dest = np.clip(dest + (skin_target - cur_hand)[None, None, :] * 0.75 * hand_mask[:, :, None], 0.0, 255.0)

    tie_uv = (
        ((yy >= 0.068) & (yy < 0.145) & (xx > 0.350) & (xx < 0.602))
        | ((yy < 0.145) & (xx > 0.465) & (xx < 0.602))
    ).astype(np.float32)

    # 2. Sleeves down to shoulder-cap seam (yy = 0.566)
    l_clean = np.maximum(luma, 44.0)
    if spec['cut'] == 'ao-dai':
        sleeves = (((xx < 0.375) | (xx > 0.625)) & (yy > 0.145) & (yy < 0.568)).astype(np.float32)
        sleeves = gaussian_filter(sleeves, sigma=1.5)
        dest = tint_region(dest, l_clean, sleeves, spec['fabric'], gamma=0.58)
    else:
        sleeves = (((xx < 0.295) | (xx > 0.705)) & (yy > 0.145) & (yy < 0.566)).astype(np.float32)
        sleeves = gaussian_filter(sleeves, sigma=1.5)
        dest = tint_region(dest, l_clean, sleeves, spec['fabric'], gamma=0.68)

    # 3. Trousers strictly below the sleeve cap (yy > 0.568)
    trousers = (((xx < 0.288) | (xx > 0.712)) & (yy > 0.568)).astype(np.float32)
    trousers = gaussian_filter(trousers, sigma=1.2)
    l_trouser = np.maximum(luma, 36.0)
    dest = tint_region(dest, l_trouser, trousers, spec['trouser'], gamma=0.52 if spec['cut'] == 'ao-dai' else 0.68)

    # 4. Shoes
    shoes = (
        (yy < 0.138)
        & (((xx > 0.22) & (xx < 0.410)) | ((xx > 0.590) & (xx < 0.78)))
        & (luma > 4.0)
        & (tie_uv < 0.5)
    ).astype(np.float32)
    shoes = gaussian_filter(shoes, sigma=1.5)
    dest = tint_region(dest, luma, shoes, spec['shoe'], gamma=0.65)

    # 5. Center suit torso, shirt V, tie & REAL photo-projected suit chest/lapels from reconstruction/*.glb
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
        dest = tint_region(dest, l_clean, suit_torso, spec['fabric'], gamma=0.68)
        dest = tint_region(dest, luma, shirt_all, spec['shirt'], gamma=0.45)

        # Project ONLY contrasting jet-black satin shawl lapels & pocket square on 08 (white tux) & 10 (burgundy velvet)!
        if spec.get('blackLapelProject'):
            pos_r, uv_r, idx_r, tex_r = load_recon_glb(RECON / f'{num}-groom.glb')
            front_rgb, front_mask, sc = render_recon_ortho(pos_r, uv_r, idx_r, tex_r, back=False)
            x_map, y_map, f_mask = male02_uv_xyz
            proj_zone = (
                f_mask
                & (y_map > 1.08)
                & (y_map < 1.485)
                & (np.abs(x_map) < 0.150)
                & (yy > 0.155)
                & (yy < 0.66)
                & (xx > 0.295)
                & (xx < 0.705)
                & (shirt_all < 0.25)
            )
            if proj_zone.any():
                proj_rgb, proj_ok = sample_ortho_rgb(front_rgb, front_mask, x_map, y_map + 0.020, sc)
                proj_luma = proj_rgb[:, :, 0] * 0.299 + proj_rgb[:, :, 1] * 0.587 + proj_rgb[:, :, 2] * 0.114
                # Only paint the dark black satin lapel & pocket square pixels (luma < 65 on white 08, < 34 on burgundy 10)
                thresh = 72.0 if num == '08' else 36.0
                lapel_hit = proj_ok & (~is_skin_pixel(proj_rgb)) & proj_zone & (proj_luma < thresh)
                blend_m = gaussian_filter(lapel_hit.astype(np.float32), sigma=1.6) * (1.0 - np.clip(shirt_all * 2.5, 0.0, 1.0))
                lapel_col = np.array([22.0, 22.0, 26.0], dtype=np.float32) * np.clip((proj_luma + 18.0) / 36.0, 0.65, 1.35)[:, :, None]
                dest = dest + (lapel_col - dest) * np.clip(blend_m * 1.15, 0.0, 1.0)[:, :, None]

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

        # Re-apply crisp shirt & tie last so shirt V is 100% spotless white underneath our 3D bowtie
        dest = tint_region(dest, luma, shirt_all, spec['shirt'], gamma=0.45)

        tie_top = gaussian_filter(tie_uv, sigma=1.2)
        tie_col = spec['tie'] if spec['tie'] else spec['shirt']
        dest = dest + (rgb_tuple(tie_col)[None, None, :] - dest) * tie_top[:, :, None]

    return Image.fromarray(np.uint8(np.clip(dest, 0.0, 255.0)))


def main():
    import sys
    only = set(sys.argv[1:])
    landmarks = json.loads(LANDMARKS_JSON.read_text(encoding='utf-8'))
    male02_uv_xyz = build_male02_uv_xyz_map(1024)

    for idx in range(1, 11):
        num = f'{idx:02d}'
        if only and num not in only:
            continue
        photo = np.array(Image.open(LOOKS / f'{num}.webp').convert('RGB'), dtype=np.float32)
        lm_pair = landmarks[num]

        # Bride face, cloth, photo-baked garment & optional sleeve
        b_spec = BRIDE_SPECS[num]
        b_face_img, b_skin = build_face_atlas(b_spec['baseId'], photo, lm_pair['bride'])
        b_face_img.save(LOOKS / f'{num}-bride-face.webp', 'WEBP', quality=90, method=5)
        b_cloth_img = build_bride_cloth(b_spec, b_skin)
        b_cloth_img.save(LOOKS / f'{num}-bride-cloth.webp', 'WEBP', quality=88, method=5)
        b_garm_img, b_sleeve_img = bake_garment_and_sleeve(RECON / f'{num}-bride.glb', b_spec, is_bride=True)
        b_garm_img.save(LOOKS / f'{num}-bride-garment.webp', 'WEBP', quality=90, method=5)
        if b_sleeve_img is not None:
            b_sleeve_img.save(LOOKS / f'{num}-bride-sleeve.webp', 'WEBP', quality=88, method=5)

        # Groom face, cloth, and for Ao Dai photo-baked garment & sleeve
        g_spec = GROOM_SPECS[num]
        g_face_img, g_skin = build_face_atlas(g_spec['baseId'], photo, lm_pair['groom'])
        g_face_img.save(LOOKS / f'{num}-groom-face.webp', 'WEBP', quality=90, method=5)
        g_cloth_img = build_groom_cloth(num, g_spec, g_skin, male02_uv_xyz)
        g_cloth_img.save(LOOKS / f'{num}-groom-cloth.webp', 'WEBP', quality=88, method=5)
        if g_spec['cut'] == 'ao-dai':
            g_garm_img, g_sleeve_img = bake_garment_and_sleeve(RECON / f'{num}-groom.glb', g_spec, is_bride=False)
            g_garm_img.save(LOOKS / f'{num}-groom-garment.webp', 'WEBP', quality=90, method=5)
            if g_sleeve_img is not None:
                g_sleeve_img.save(LOOKS / f'{num}-groom-sleeve.webp', 'WEBP', quality=88, method=5)

        print(f'baked look {num}: bride+garment{"+sleeve" if b_sleeve_img else ""} | groom{"+garment+sleeve" if g_spec["cut"] == "ao-dai" else "+suit"}')


if __name__ == '__main__':
    main()
