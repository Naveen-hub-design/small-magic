"""
Generates structured, seam-aligned PBR PNG texture atlases (Albedo, Normal, ORM, Emissive)
for the original Magic Game Engine hero character (Kaelen, Astral Sanctum Warden) and
the Arcane Warden Staff.

Designed to run inside Blender 5.x's bundled Python (uses numpy + zlib/struct PNG writer)
with deterministic UV atlas rectangles so 3D UV projection aligns cleanly to details.
"""

import math
import os
import struct
import zlib
import numpy as np


def write_png_rgba(filepath, rgba_uint8):
    """Writes an (H, W, 4) uint8 array as a valid RGBA PNG file using pure zlib."""
    height, width, channels = rgba_uint8.shape
    assert channels == 4, "Expected RGBA image"
    raw_rows = b"".join(b"\x00" + rgba_uint8[y].tobytes() for y in range(height))
    compressed = zlib.compress(raw_rows, level=6)

    def chunk(tag, data):
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png_bytes = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", compressed)
        + chunk(b"IEND", b"")
    )
    os.makedirs(os.path.dirname(filepath), exist_ok=True)
    with open(filepath, "wb") as f:
        f.write(png_bytes)


def uv_slice(size, u0, v0, u1, v1):
    """Converts normalized bottom-left (u,v) bounds into top-left NumPy (ys, xs) slices."""
    x0 = max(0, min(size, int(round(u0 * size))))
    x1 = max(0, min(size, int(round(u1 * size))))
    y0 = max(0, min(size, int(round((1.0 - v1) * size))))
    y1 = max(0, min(size, int(round((1.0 - v0) * size))))
    return slice(y0, y1), slice(x0, x1)


def height_to_normal(height_map, strength=2.4):
    """Converts a [0, 1] scalar height map (H, W) into an OpenGL tangent-space normal RGBA uint8."""
    dy = np.roll(height_map, -1, axis=0) - np.roll(height_map, 1, axis=0)
    dx = np.roll(height_map, -1, axis=1) - np.roll(height_map, 1, axis=1)
    nx = -dx * strength
    ny = dy * strength
    nz = np.ones_like(height_map)
    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    n_rgb = np.stack([nx * inv_len * 0.5 + 0.5, ny * inv_len * 0.5 + 0.5, nz * inv_len * 0.5 + 0.5], axis=-1)
    alpha = np.ones_like(height_map)[..., None]
    return np.clip(np.concatenate([n_rgb, alpha], axis=-1) * 255.0, 0, 255).astype(np.uint8)


def fbm_noise(h, w, seed=42, octaves=(16, 32, 64, 128)):
    """Generates smooth deterministic tileable value noise interpolated to (h, w)."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.5
    total_amp = 0.0
    yy = np.linspace(0, 1, h, endpoint=False, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, w, endpoint=False, dtype=np.float32)[None, :]
    for freq in octaves:
        grid = rng.random((freq, freq), dtype=np.float32)
        gy = yy * freq
        gx = xx * freq
        iy = np.floor(gy).astype(np.int32) % freq
        ix = np.floor(gx).astype(np.int32) % freq
        fy = gy - np.floor(gy)
        fx = gx - np.floor(gx)
        sy = fy * fy * (3.0 - 2.0 * fy)
        sx = fx * fx * (3.0 - 2.0 * fx)
        iy1 = (iy + 1) % freq
        ix1 = (ix + 1) % freq
        c00 = grid[iy, ix]
        c10 = grid[iy, ix1]
        c01 = grid[iy1, ix]
        c11 = grid[iy1, ix1]
        interp = (c00 * (1 - sx) + c10 * sx) * (1 - sy) + (c01 * (1 - sx) + c11 * sx) * sy
        acc += interp * amp
        total_amp += amp
        amp *= 0.5
    return acc / max(total_amp, 1e-6)


def generate_face_hair_atlas(out_dir, size=1024):
    """Generates Mat_Hero_FaceAndHair textures (face skin, iris/eyes, hair strands, ears/hands)."""
    alb = np.zeros((size, size, 4), dtype=np.float32)
    alb[..., 3] = 1.0
    hmap = np.full((size, size), 0.5, dtype=np.float32)
    ao = np.ones((size, size), dtype=np.float32)
    rough = np.full((size, size), 0.58, dtype=np.float32)
    metal = np.zeros((size, size), dtype=np.float32)

    noise = fbm_noise(size, size, seed=101, octaves=(24, 64, 160))

    # UV grid (u left->right, v bottom->top)
    u = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(1, 0, size, endpoint=False, dtype=np.float32)[:, None]

    # 1. Face & Neck Skin region: u in [0, 0.55], v in [0, 0.62]
    ys, xs = uv_slice(size, 0.0, 0.0, 0.55, 0.62)
    fu = (u[:, xs] - 0.275) / 0.275  # -1..1 centered at nose bridge u=0.275
    fv = (v[ys, :] - 0.0) / 0.62     # 0 chin/neck .. 1 forehead
    base_skin = np.array([0.89, 0.69, 0.57], dtype=np.float32)
    edge_shadow = np.array([0.74, 0.53, 0.45], dtype=np.float32)
    blush = np.array([0.93, 0.56, 0.47], dtype=np.float32)

    # Jaw / temple contour shading + warm cheek & nose blush aligned cleanly to project_face_uv:
    # fv = (z - 1.34) / 0.34 -> chin=0.28, mouth=0.405, cheeks/nose=0.506, eyes=0.610, brows=0.665
    cheek_l = np.exp(-(((fu + 0.36) / 0.22) ** 2 + ((fv - 0.51) / 0.11) ** 2))
    cheek_r = np.exp(-(((fu - 0.36) / 0.22) ** 2 + ((fv - 0.51) / 0.11) ** 2))
    nose_tip = np.exp(-((fu / 0.09) ** 2 + ((fv - 0.50) / 0.08) ** 2))
    blush_mask = np.clip((cheek_l + cheek_r) * 0.38 + nose_tip * 0.22, 0.0, 0.50)[..., None]

    contour_mask = np.clip((np.abs(fu) ** 2.2) * 0.52 + np.clip(0.32 - fv, 0, 1) * 1.4, 0.0, 0.62)[..., None]
    skin_rgb = base_skin * (1.0 - contour_mask) + edge_shadow * contour_mask
    skin_rgb = skin_rgb * (1.0 - blush_mask) + blush * blush_mask

    # Soft eye socket crease AO aligned to eye height fv ~ 0.610
    eye_l = np.exp(-(((fu + 0.25) / 0.14) ** 2 + ((fv - 0.610) / 0.065) ** 2))
    eye_r = np.exp(-(((fu - 0.25) / 0.14) ** 2 + ((fv - 0.610) / 0.065) ** 2))
    socket_mask = np.clip(eye_l + eye_r, 0.0, 1.0)
    skin_rgb *= (1.0 - socket_mask[..., None] * 0.14)

    # Soft under-brow shadow on skin (crisp 3D sculpted eyebrows sit over this area)
    brow_l = np.exp(-(((fu + 0.34) / 0.14) ** 2 + ((fv - (0.665 - 0.02 * np.abs(fu + 0.34))) / 0.020) ** 2))
    brow_r = np.exp(-(((fu - 0.34) / 0.14) ** 2 + ((fv - (0.665 - 0.02 * np.abs(fu - 0.34))) / 0.020) ** 2))
    brow_mask = np.clip((brow_l + brow_r) * 0.20, 0.0, 0.20)[..., None]
    skin_rgb = skin_rgb * (1.0 - brow_mask) + np.array([0.48, 0.32, 0.28], dtype=np.float32) * brow_mask

    # Natural stylized lips aligned strictly to mouth line fv = 0.405
    lip_upper = np.exp(-((fu / 0.17) ** 2 + ((fv - 0.422) / 0.022) ** 2))
    lip_lower = np.exp(-((fu / 0.14) ** 2 + ((fv - 0.386) / 0.024) ** 2))
    lip_line = np.exp(-((fu / 0.18) ** 2 + ((fv - 0.404) / 0.007) ** 2))
    lip_mask = np.clip((lip_upper + lip_lower) * 0.72, 0.0, 0.76)[..., None]
    skin_rgb = skin_rgb * (1.0 - lip_mask) + np.array([0.74, 0.42, 0.39], dtype=np.float32) * lip_mask
    skin_rgb *= (1.0 - lip_line[..., None] * 0.30)

    # Fine pores & skin texture modulation
    pore = (noise[ys, xs] - 0.5) * 0.03
    alb[ys, xs, :3] = np.clip(skin_rgb + pore[..., None], 0.0, 1.0)
    hmap[ys, xs] = 0.5 + (noise[ys, xs] - 0.5) * 0.08 + socket_mask * -0.10 + (lip_upper + lip_lower) * 0.08
    ao[ys, xs] = 1.0 - socket_mask * 0.22 - lip_line * 0.28
    rough[ys, xs] = np.clip(0.58 - (nose_tip + cheek_l + cheek_r) * 0.14 - (lip_upper + lip_lower) * 0.16, 0.32, 0.72)

    # 2. Eyes region: u in [0, 0.55], v in [0.62, 1.0] -> iris centered at (0.275, 0.81)
    ys, xs = uv_slice(size, 0.0, 0.62, 0.55, 1.0)
    eu = (u[:, xs] - 0.275) / 0.18
    ev = (v[ys, :] - 0.81) / 0.18
    dist = np.sqrt(eu * eu + ev * ev)
    ang = np.arctan2(ev, eu)

    sclera = np.array([0.96, 0.95, 0.94], dtype=np.float32)[None, None, :]
    eyeball = sclera * np.clip(1.0 - np.maximum(0.0, dist - 0.55) * 0.16, 0.88, 1.0)[..., None]
    # Iris fibers: radial teal-cerulean with warm gold inner corona
    radial = 0.5 + 0.5 * np.sin(ang * 26.0 + noise[ys, xs] * 6.0)
    iris_t = np.clip((dist - 0.20) / 0.34, 0.0, 1.0)
    iris_inner = np.array([0.85, 0.68, 0.34], dtype=np.float32)
    iris_mid = np.array([0.22, 0.64, 0.84], dtype=np.float32)
    iris_outer = np.array([0.08, 0.18, 0.36], dtype=np.float32)
    iris_col = np.where(
        iris_t[..., None] < 0.30,
        iris_inner * (1.0 - iris_t[..., None] / 0.30) + iris_mid * (iris_t[..., None] / 0.30),
        iris_mid * (1.0 - (iris_t[..., None] - 0.30) / 0.70) + iris_outer * ((iris_t[..., None] - 0.30) / 0.70),
    )
    iris_col *= (0.82 + 0.30 * radial[..., None])
    # Specular painted glint + limbal dark ring
    limbal = np.exp(-(((dist - 0.52) / 0.04) ** 2))[..., None]
    iris_col = iris_col * (1.0 - limbal * 0.65)

    in_iris = (dist <= 0.55)[..., None]
    in_pupil = (dist <= 0.21)[..., None]
    eye_rgb = np.where(in_iris, iris_col, eyeball)
    eye_rgb = np.where(in_pupil, np.array([0.03, 0.04, 0.06], dtype=np.float32), eye_rgb)

    alb[ys, xs, :3] = np.clip(eye_rgb, 0.0, 1.0)
    hmap[ys, xs] = 0.5 + np.where(dist <= 0.55, 0.08 - (dist / 0.55) * 0.04, 0.0)
    rough[ys, xs] = 0.10
    ao[ys, xs] = 1.0

    # 3. Hair Strands region: u in [0.55, 1.0], v in [0.32, 1.0]
    ys, xs = uv_slice(size, 0.55, 0.32, 1.0, 1.0)
    hu = (u[:, xs] - 0.55) / 0.45
    hv = (v[ys, :] - 0.32) / 0.68
    strand_freq = np.sin(hu * 74.0 + noise[ys, xs] * 3.8) * 0.5 + 0.5
    fine_strand = np.sin(hu * 210.0 + noise[ys, xs] * 6.0) * 0.5 + 0.5
    hair_root = np.array([0.11, 0.08, 0.18], dtype=np.float32)
    hair_mid = np.array([0.23, 0.16, 0.34], dtype=np.float32)
    hair_tip = np.array([0.38, 0.30, 0.54], dtype=np.float32)
    grad = np.clip(1.0 - hv, 0.0, 1.0)[..., None]
    hair_rgb = np.where(
        grad < 0.65,
        hair_root * (1.0 - grad / 0.65) + hair_mid * (grad / 0.65),
        hair_mid * (1.0 - (grad - 0.65) / 0.35) + hair_tip * ((grad - 0.65) / 0.35),
    )
    sheen_band = np.exp(-(((hv - 0.60) / 0.16) ** 2))[..., None] * 0.14
    hair_rgb = hair_rgb * (0.82 + 0.28 * strand_freq[..., None] + 0.10 * fine_strand[..., None]) + sheen_band
    alb[ys, xs, :3] = np.clip(hair_rgb, 0.0, 1.0)
    hmap[ys, xs] = 0.35 + strand_freq * 0.45 + fine_strand * 0.20
    ao[ys, xs] = 0.72 + strand_freq * 0.28
    rough[ys, xs] = 0.42 - sheen_band[..., 0] * 0.5

    # 4. Hands / Ears Skin fill: u in [0.55, 1.0], v in [0.0, 0.32]
    ys, xs = uv_slice(size, 0.55, 0.0, 1.0, 0.32)
    hand_col = np.array([0.85, 0.64, 0.52], dtype=np.float32)[None, None, :]
    alb[ys, xs, :3] = np.clip(hand_col + (noise[ys, xs] - 0.5)[..., None] * 0.05, 0.0, 1.0)
    hmap[ys, xs] = 0.5 + (noise[ys, xs] - 0.5) * 0.10
    ao[ys, xs] = 0.96
    rough[ys, xs] = 0.58

    alb_u8 = np.clip(alb * 255.0, 0, 255).astype(np.uint8)
    nrm_u8 = height_to_normal(hmap, strength=2.6)
    orm_u8 = np.stack([
        np.clip(ao * 255.0, 0, 255).astype(np.uint8),
        np.clip(rough * 255.0, 0, 255).astype(np.uint8),
        np.clip(metal * 255.0, 0, 255).astype(np.uint8),
        np.full((size, size), 255, dtype=np.uint8),
    ], axis=-1)

    write_png_rgba(os.path.join(out_dir, "hero_face_hair_albedo.png"), alb_u8)
    write_png_rgba(os.path.join(out_dir, "hero_face_hair_normal.png"), nrm_u8)
    write_png_rgba(os.path.join(out_dir, "hero_face_hair_orm.png"), orm_u8)


def generate_robe_cloth_atlas(out_dir, size=1024):
    """Generates Mat_Hero_RobesAndCloth (cerulean coat + rune hem trim, quilted tunic, sash, breeches, focus gem)."""
    alb = np.zeros((size, size, 4), dtype=np.float32)
    alb[..., 3] = 1.0
    ems = np.zeros((size, size, 4), dtype=np.float32)
    ems[..., 3] = 1.0
    hmap = np.full((size, size), 0.5, dtype=np.float32)
    ao = np.ones((size, size), dtype=np.float32)
    rough = np.full((size, size), 0.80, dtype=np.float32)
    metal = np.zeros((size, size), dtype=np.float32)

    noise = fbm_noise(size, size, seed=202, octaves=(16, 48, 128))
    u = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(1, 0, size, endpoint=False, dtype=np.float32)[:, None]

    # Twill weave pattern across full sheet
    weave = 0.5 + 0.5 * np.sin((u * 380.0 + v * 380.0) * math.pi) * np.cos((u * 380.0 - v * 380.0) * math.pi)

    # 1. Cerulean Outer Mage Coat & Mantle: u in [0, 0.55], v in [0, 0.55]
    ys, xs = uv_slice(size, 0.0, 0.0, 0.55, 0.55)
    cu = u[:, xs] / 0.55
    cv = v[ys, :] / 0.55
    deep_navy = np.array([0.09, 0.16, 0.31], dtype=np.float32)
    cerulean = np.array([0.16, 0.31, 0.53], dtype=np.float32)
    coat_col = deep_navy * (1.0 - np.clip(cv, 0, 1)[..., None]) + cerulean * np.clip(cv, 0, 1)[..., None]
    coat_col = coat_col * (0.90 + 0.14 * weave[ys, xs, None] + (noise[ys, xs, None] - 0.5) * 0.12)

    # Embroidered Gold Border + Glowing Arcane Cyan Rune Band along hem cv in [0.02, 0.15]
    gold_border = ((cv > 0.02) & (cv < 0.045)) | ((cv > 0.13) & (cv < 0.155))
    rune_band = (cv >= 0.045) & (cv <= 0.13)
    phase = cu * 8.0 - np.floor(cu * 8.0) - 0.5
    ry = (cv - 0.0875) / 0.036
    diam_val = np.abs(phase * 2.2) + np.abs(ry)
    lozenge_ring = (diam_val >= 0.42) & (diam_val <= 0.66)
    center_pip = (phase ** 2 + (ry * 0.45) ** 2) < 0.028
    mid_dot = (np.abs(phase) > 0.42) & (np.abs(ry) < 0.16)
    rune_glyph = rune_band & (lozenge_ring | center_pip)
    rune_gold_accent = rune_band & mid_dot

    gold_col = np.array([0.82, 0.63, 0.28], dtype=np.float32)
    cyan_col = np.array([0.24, 0.90, 1.00], dtype=np.float32)
    coat_col = np.where((gold_border | rune_gold_accent)[..., None], gold_col, coat_col)
    coat_col = np.where(rune_glyph[..., None], cyan_col, coat_col)

    alb[ys, xs, :3] = np.clip(coat_col, 0.0, 1.0)
    ems[ys, xs, :3] = np.where(rune_glyph[..., None], np.array([0.22, 0.88, 1.0], dtype=np.float32), 0.0)
    hmap[ys, xs] = 0.5 + weave[ys, xs] * 0.14 + gold_border * 0.18 + rune_glyph * 0.15
    rough[ys, xs] = np.where(gold_border, 0.30, np.where(rune_glyph, 0.22, 0.84))
    metal[ys, xs] = np.where(gold_border, 0.85, 0.0)
    ao[ys, xs] = 0.82 + 0.18 * np.clip(cv * 2.2, 0.2, 1.0)

    # 2. Quilted Inner Tunic: u in [0.55, 1.0], v in [0, 0.55]
    ys, xs = uv_slice(size, 0.55, 0.0, 1.0, 0.55)
    qu = (u[:, xs] - 0.55) / 0.45
    qv = v[ys, :] / 0.55
    d1 = np.abs(np.mod(qu * 8.0 + qv * 8.0, 1.0) - 0.5)
    d2 = np.abs(np.mod(qu * 8.0 - qv * 8.0, 1.0) - 0.5)
    stitch_seam = np.minimum(d1, d2) < 0.06
    puff = np.clip(np.minimum(d1, d2) * 2.2, 0.0, 1.0)
    tunic_base = np.array([0.15, 0.29, 0.38], dtype=np.float32) * (0.85 + 0.20 * puff[..., None])
    tunic_base = np.where(stitch_seam[..., None], np.array([0.09, 0.16, 0.22], dtype=np.float32), tunic_base)
    alb[ys, xs, :3] = np.clip(tunic_base, 0.0, 1.0)
    hmap[ys, xs] = 0.4 + puff * 0.40 + weave[ys, xs] * 0.08
    ao[ys, xs] = np.where(stitch_seam, 0.62, 0.94)
    rough[ys, xs] = 0.78

    # 3. Crimson-Garnet Sash & Mantle Lining: u in [0, 0.55], v in [0.55, 1.0]
    ys, xs = uv_slice(size, 0.0, 0.55, 0.55, 1.0)
    sv = (v[ys, :] - 0.55) / 0.45
    sash_base = np.array([0.42, 0.13, 0.20], dtype=np.float32) * (0.88 + 0.22 * weave[ys, xs, None])
    edge_trim = (sv < 0.08) | (sv > 0.92)
    alb[ys, xs, :3] = np.clip(np.where(edge_trim[..., None], gold_col, sash_base), 0.0, 1.0)
    hmap[ys, xs] = 0.5 + weave[ys, xs] * 0.18 + edge_trim * 0.15
    rough[ys, xs] = np.where(edge_trim, 0.32, 0.66)
    metal[ys, xs] = np.where(edge_trim, 0.80, 0.0)

    # 4. Breeches / Trousers: u in [0.55, 1.0], v in [0.55, 0.84]
    ys, xs = uv_slice(size, 0.55, 0.55, 1.0, 0.84)
    alb[ys, xs, :3] = np.clip(
        np.array([0.14, 0.17, 0.24], dtype=np.float32) * (0.88 + 0.18 * weave[ys, xs, None]), 0.0, 1.0
    )
    hmap[ys, xs] = 0.5 + weave[ys, xs] * 0.14
    rough[ys, xs] = 0.86

    # 5. Chest Focus Arcane Gem: u in [0.55, 1.0], v in [0.84, 1.0]
    ys, xs = uv_slice(size, 0.55, 0.84, 1.0, 1.0)
    gu = (u[:, xs] - 0.775) / 0.225
    gv = (v[ys, :] - 0.92) / 0.08
    gr = np.sqrt(gu * gu + gv * gv)
    gem_col = np.array([0.36, 0.96, 1.0], dtype=np.float32) * np.clip(1.25 - gr * 0.55, 0.35, 1.0)[..., None]
    alb[ys, xs, :3] = np.clip(gem_col, 0.0, 1.0)
    ems[ys, xs, :3] = np.clip(gem_col * 1.1, 0.0, 1.0)
    rough[ys, xs] = 0.10
    metal[ys, xs] = 0.10

    write_png_rgba(os.path.join(out_dir, "hero_robe_cloth_albedo.png"), np.clip(alb * 255, 0, 255).astype(np.uint8))
    write_png_rgba(os.path.join(out_dir, "hero_robe_cloth_normal.png"), height_to_normal(hmap, strength=2.8))
    write_png_rgba(os.path.join(out_dir, "hero_robe_cloth_orm.png"), np.stack([
        np.clip(ao * 255, 0, 255).astype(np.uint8),
        np.clip(rough * 255, 0, 255).astype(np.uint8),
        np.clip(metal * 255, 0, 255).astype(np.uint8),
        np.full((size, size), 255, dtype=np.uint8),
    ], axis=-1))
    write_png_rgba(os.path.join(out_dir, "hero_robe_cloth_emissive.png"), np.clip(ems * 255, 0, 255).astype(np.uint8))


def generate_leather_metal_atlas(out_dir, size=1024):
    """Generates Mat_Hero_LeatherAndMetal (tooled chestnut leather, boot leather, brushed antique bronze)."""
    alb = np.zeros((size, size, 4), dtype=np.float32)
    alb[..., 3] = 1.0
    hmap = np.full((size, size), 0.5, dtype=np.float32)
    ao = np.ones((size, size), dtype=np.float32)
    rough = np.full((size, size), 0.52, dtype=np.float32)
    metal = np.zeros((size, size), dtype=np.float32)

    noise = fbm_noise(size, size, seed=303, octaves=(24, 64, 192))
    pebble = fbm_noise(size, size, seed=404, octaves=(96, 192, 256))
    u = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(1, 0, size, endpoint=False, dtype=np.float32)[:, None]

    # 1. Tooled Chestnut Leather (Belts, Bracers, Satchel, Gloves): u in [0, 0.55], v in [0, 0.55]
    ys, xs = uv_slice(size, 0.0, 0.0, 0.55, 0.55)
    lu = u[:, xs] / 0.55
    lv = v[ys, :] / 0.55
    chestnut = np.array([0.33, 0.19, 0.12], dtype=np.float32) * (0.85 + 0.30 * noise[ys, xs, None])
    stitch_row = ((np.abs(lv - 0.07) < 0.012) | (np.abs(lv - 0.93) < 0.012)) & (np.sin(lu * 140.0) > 0.1)
    edge_burnish = np.clip(np.minimum(lv, 1.0 - lv) * 14.0, 0.65, 1.0)[..., None]
    l_col = chestnut * edge_burnish
    l_col = np.where(stitch_row[..., None], np.array([0.78, 0.60, 0.34], dtype=np.float32), l_col)
    alb[ys, xs, :3] = np.clip(l_col, 0.0, 1.0)
    hmap[ys, xs] = 0.45 + pebble[ys, xs] * 0.25 + stitch_row * 0.22
    rough[ys, xs] = 0.52 - pebble[ys, xs] * 0.10
    ao[ys, xs] = 0.78 + 0.22 * edge_burnish[..., 0]

    # 2. Dark Oiled Boot & Glove Cuff Leather: u in [0, 0.55], v in [0.55, 1.0]
    ys, xs = uv_slice(size, 0.0, 0.55, 0.55, 1.0)
    bv = (v[ys, :] - 0.55) / 0.45
    boot_col = np.array([0.16, 0.11, 0.09], dtype=np.float32) * (0.82 + 0.32 * noise[ys, xs, None])
    sole_band = bv < 0.14
    boot_col = np.where(sole_band[..., None], np.array([0.08, 0.06, 0.06], dtype=np.float32), boot_col)
    alb[ys, xs, :3] = np.clip(boot_col, 0.0, 1.0)
    hmap[ys, xs] = 0.45 + pebble[ys, xs] * 0.22 - sole_band * 0.15
    rough[ys, xs] = np.where(sole_band, 0.78, 0.44 + (1.0 - bv) * 0.12)

    # 3. Antiqued Gilded Bronze / Brass Hardware: u in [0.55, 1.0], v in [0.0, 1.0]
    ys, xs = uv_slice(size, 0.55, 0.0, 1.0, 1.0)
    brush = fbm_noise(size, size, seed=505, octaves=(16, 96))[ys, xs]
    brass = np.array([0.82, 0.63, 0.30], dtype=np.float32)
    patina = np.array([0.36, 0.27, 0.14], dtype=np.float32)
    m_col = patina * (1.0 - brush[..., None] * 0.7) + brass * (0.35 + brush[..., None] * 0.65)
    alb[ys, xs, :3] = np.clip(m_col, 0.0, 1.0)
    hmap[ys, xs] = 0.5 + (brush - 0.5) * 0.25
    rough[ys, xs] = np.clip(0.24 + (1.0 - brush) * 0.16, 0.18, 0.48)
    metal[ys, xs] = 0.88
    ao[ys, xs] = 0.80 + brush * 0.20

    write_png_rgba(os.path.join(out_dir, "hero_leather_metal_albedo.png"), np.clip(alb * 255, 0, 255).astype(np.uint8))
    write_png_rgba(os.path.join(out_dir, "hero_leather_metal_normal.png"), height_to_normal(hmap, strength=3.0))
    write_png_rgba(os.path.join(out_dir, "hero_leather_metal_orm.png"), np.stack([
        np.clip(ao * 255, 0, 255).astype(np.uint8),
        np.clip(rough * 255, 0, 255).astype(np.uint8),
        np.clip(metal * 255, 0, 255).astype(np.uint8),
        np.full((size, size), 255, dtype=np.uint8),
    ], axis=-1))


def generate_staff_atlas(out_dir, size=512):
    """Generates Arcane Warden Staff textures (carved moon-ash wood, grip leather, bronze finial, cyan crystal)."""
    alb = np.zeros((size, size, 4), dtype=np.float32)
    alb[..., 3] = 1.0
    ems = np.zeros((size, size, 4), dtype=np.float32)
    ems[..., 3] = 1.0
    hmap = np.full((size, size), 0.5, dtype=np.float32)
    ao = np.ones((size, size), dtype=np.float32)
    rough = np.full((size, size), 0.55, dtype=np.float32)
    metal = np.zeros((size, size), dtype=np.float32)

    noise = fbm_noise(size, size, seed=606, octaves=(16, 48, 128))
    u = np.linspace(0, 1, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(1, 0, size, endpoint=False, dtype=np.float32)[:, None]

    # 1. Moon-Ash Carved Stave Wood: u in [0, 0.60], v in [0, 0.65]
    ys, xs = uv_slice(size, 0.0, 0.0, 0.60, 0.65)
    wu = u[:, xs] / 0.60
    grain = 0.5 + 0.5 * np.sin(wu * 55.0 + noise[ys, xs] * 9.0)
    wood_dark = np.array([0.21, 0.14, 0.11], dtype=np.float32)
    wood_light = np.array([0.39, 0.28, 0.21], dtype=np.float32)
    alb[ys, xs, :3] = np.clip(wood_dark * (1 - grain[..., None]) + wood_light * grain[..., None], 0, 1)
    hmap[ys, xs] = 0.38 + grain * 0.42
    rough[ys, xs] = 0.54 + (1.0 - grain) * 0.16
    ao[ys, xs] = 0.80 + grain * 0.20

    # 2. Grip Leather Wrap: u in [0.60, 1.0], v in [0, 0.45]
    ys, xs = uv_slice(size, 0.60, 0.0, 1.0, 0.45)
    gu = (u[:, xs] - 0.60) / 0.40
    gv = v[ys, :] / 0.45
    spiral = np.abs(np.mod(gu * 4.0 + gv * 6.0, 1.0) - 0.5)
    wrap_seam = spiral < 0.07
    alb[ys, xs, :3] = np.where(wrap_seam[..., None], [0.12, 0.06, 0.06], [0.27, 0.13, 0.11])
    hmap[ys, xs] = 0.35 + np.clip(spiral * 1.4, 0, 0.65)
    rough[ys, xs] = 0.50
    ao[ys, xs] = np.where(wrap_seam, 0.58, 0.94)

    # 3. Engraved Astrolabe Bronze: u in [0, 0.60], v in [0.65, 1.0]
    ys, xs = uv_slice(size, 0.0, 0.65, 0.60, 1.0)
    au = u[:, xs] / 0.60
    rune_ring = (np.sin(au * 48.0) > 0.68) & (np.abs((v[ys, :] - 0.825) / 0.175) < 0.35)
    alb[ys, xs, :3] = np.where(rune_ring[..., None], [0.26, 0.86, 0.98], [0.84, 0.66, 0.32])
    ems[ys, xs, :3] = np.where(rune_ring[..., None], [0.22, 0.84, 1.0], 0.0)
    hmap[ys, xs] = 0.55 - rune_ring * 0.25 + (noise[ys, xs] - 0.5) * 0.1
    rough[ys, xs] = np.where(rune_ring, 0.20, 0.24)
    metal[ys, xs] = np.where(rune_ring, 0.10, 0.90)

    # 4. Faceted Arcane Crystal Core: u in [0.60, 1.0], v in [0.45, 1.0]
    ys, xs = uv_slice(size, 0.60, 0.45, 1.0, 1.0)
    cu = (u[:, xs] - 0.80) / 0.20
    cv = (v[ys, :] - 0.725) / 0.275
    radial = np.clip(1.15 - np.sqrt(cu * cu + cv * cv) * 0.55, 0.45, 1.0)[..., None]
    crystal_col = np.array([0.55, 0.96, 1.0], dtype=np.float32) * radial
    alb[ys, xs, :3] = np.clip(crystal_col, 0, 1)
    ems[ys, xs, :3] = np.clip(crystal_col * 1.15, 0, 1)
    rough[ys, xs] = 0.08
    metal[ys, xs] = 0.12

    write_png_rgba(os.path.join(out_dir, "staff_arcane_albedo.png"), np.clip(alb * 255, 0, 255).astype(np.uint8))
    write_png_rgba(os.path.join(out_dir, "staff_arcane_normal.png"), height_to_normal(hmap, strength=2.6))
    write_png_rgba(os.path.join(out_dir, "staff_arcane_orm.png"), np.stack([
        np.clip(ao * 255, 0, 255).astype(np.uint8),
        np.clip(rough * 255, 0, 255).astype(np.uint8),
        np.clip(metal * 255, 0, 255).astype(np.uint8),
        np.full((size, size), 255, dtype=np.uint8),
    ], axis=-1))
    write_png_rgba(os.path.join(out_dir, "staff_arcane_emissive.png"), np.clip(ems * 255, 0, 255).astype(np.uint8))


def generate_all_hero_textures(out_dir):
    os.makedirs(out_dir, exist_ok=True)
    generate_face_hair_atlas(out_dir, 1024)
    generate_robe_cloth_atlas(out_dir, 1024)
    generate_leather_metal_atlas(out_dir, 1024)
    generate_staff_atlas(out_dir, 512)
    print(f"Generated hero & staff PBR textures in {out_dir}")


if __name__ == "__main__":
    script_dir = os.path.dirname(os.path.abspath(__file__))
    root = os.path.abspath(os.path.join(script_dir, "..", ".."))
    generate_all_hero_textures(os.path.join(root, "assets", "source", "hero", "textures"))
