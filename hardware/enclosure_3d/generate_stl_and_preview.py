#!/usr/bin/env python3
"""
Passive Health v2.0 — Watertight 3D-Printable STL Generator + 4-View CAD Preview
Generates:
  1. passive_health_front_body.stl  (65.0 x 59.0 x 27.5 mm)
  2. passive_health_back_lid.stl    (65.0 x 59.0 x 4.0 mm incl. 1.5 mm lip)
  3. passive_health_3d_preview.png  (4-view 3D shaded render + exact mm blueprint)
"""
import os
import struct
import numpy as np
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = "/Users/narongsak/Desktop/system_health/hardware/enclosure_3d"
ARTIFACT_PREVIEW = "/Users/narongsak/.gemini/antigravity/brain/64f74bf2-6895-4dbf-859b-d52e0565c2a3/passive_health_3d_model_preview.png"

# Exact dimensions (mm) matching passive_health_enclosure_v2.scad
W = 65.0
H = 59.0
D_BODY = 27.5
D_LID = 2.5
LIP_H = 1.5
WALL = 2.5
FRONT_T = 2.0
CORNER_R = 4.0

DIV_X = 38.5
DIV_T = 2.0
RADAR_CX = 20.5
THERM_CX = 51.5

MLX_LENS_Y = 44.0
MLX_LENS_R = 6.0    # Dia 12.0 mm
MLX_M3_Y = 37.5
MLX_M3_DX = 5.0
MLX_M3_R = 1.6      # Dia 3.2 mm

BOSS_INSET = 5.5
BOSS_POS = [
    (BOSS_INSET, BOSS_INSET),
    (W - BOSS_INSET, BOSS_INSET),
    (BOSS_INSET, H - BOSS_INSET),
    (W - BOSS_INSET, H - BOSS_INSET),
]

STEP = 0.5  # 0.5 mm exact grid (divides all key dimensions cleanly!)


def rounded_rect_mask(X, Y, x0, y0, w, h, r):
    cx = np.clip(X, x0 + r, x0 + w - r)
    cy = np.clip(Y, y0 + r, y0 + h - r)
    return ((X - cx) ** 2 + (Y - cy) ** 2) <= (r ** 2 + 1e-6)


def stadium_mask(X, Y, cx, cy, length, width):
    r = width / 2.0
    half_seg = max(0.0, length / 2.0 - r)
    px = np.clip(X, cx - half_seg, cx + half_seg)
    return ((X - px) ** 2 + (Y - cy) ** 2) <= (r ** 2 + 1e-6)


def build_front_body_voxels():
    nx = int(round(W / STEP))
    ny = int(round(H / STEP))
    nz = int(round(D_BODY / STEP))
    xs = (np.arange(nx) + 0.5) * STEP
    ys = (np.arange(ny) + 0.5) * STEP
    zs = (np.arange(nz) + 0.5) * STEP
    X, Y = np.meshgrid(xs, ys, indexing="ij")

    # 2D masks
    outer_2d = rounded_rect_mask(X, Y, 0.0, 0.0, W, H, CORNER_R)
    inner_2d = rounded_rect_mask(X, Y, WALL, WALL, W - 2 * WALL, H - 2 * WALL, 2.0)

    vol = np.zeros((nx, ny, nz), dtype=bool)
    z_front = zs < FRONT_T

    # Outer shell
    vol[:, :, :] = outer_2d[:, :, None]
    vol[:, :, ~z_front] &= ~inner_2d[:, :, None]

    # Internal divider wall with bottom wire-pass notch for 4-pin jumpers
    div_2d = (X >= DIV_X) & (X <= DIV_X + DIV_T) & (Y >= WALL) & (Y <= H - WALL)
    z_div = (zs >= FRONT_T) & (zs <= D_BODY - 2.0)
    vol[div_2d[:, :, None] & z_div[None, None, :]] = True

    # Wire-pass notch (Y: 6..28 mm, Z: FRONT_T+2 .. FRONT_T+22 mm)
    notch_2d = (X >= DIV_X - 0.5) & (X <= DIV_X + DIV_T + 0.5) & (Y >= 6.0) & (Y <= 28.0)
    z_notch = (zs >= FRONT_T + 2.0) & (zs <= FRONT_T + 22.0)
    vol[notch_2d[:, :, None] & z_notch[None, None, :]] = False

    # 4 corner M2.5 screw bosses
    z_boss = (zs >= FRONT_T) & (zs <= D_BODY - 1.5)
    z_pilot = zs >= FRONT_T + 4.0
    for bx, by in BOSS_POS:
        b_outer = ((X - bx) ** 2 + (Y - by) ** 2) <= 3.0 ** 2
        b_hole = ((X - bx) ** 2 + (Y - by) ** 2) <= 1.1 ** 2
        vol[b_outer[:, :, None] & z_boss[None, None, :]] = True
        vol[b_hole[:, :, None] & z_pilot[None, None, :]] = False

    # GY-MCU90640 PCB alignment rails (15.1 x 25.1 mm PCB centered at THERM_CX)
    z_rail = (zs >= FRONT_T) & (zs <= FRONT_T + 6.0)
    rail_l = (X >= THERM_CX - 15.1 / 2 - 1.5) & (X <= THERM_CX - 15.1 / 2) & (Y >= 24.0) & (Y <= 50.0)
    rail_r = (X >= THERM_CX + 15.1 / 2) & (X <= THERM_CX + 15.1 / 2 + 1.5) & (Y >= 24.0) & (Y <= 50.0)
    vol[(rail_l | rail_r)[:, :, None] & z_rail[None, None, :]] = True

    # --- FRONT FACE CUTOUTS (through FRONT_T) ---
    # 1. MR60BHA2 top horizontal vent slot (Seeed official style)
    cut_vent = stadium_mask(X, Y, RADAR_CX, 50.0, 22.0, 3.0)

    # 2. MR60BHA2 light sensor / RGB LED rounded square window
    cut_led = rounded_rect_mask(X, Y, RADAR_CX - 3.25, 39.5, 6.5, 6.5, 1.5)

    # 3. MR60BHA2 curved radar wave vents (dual arcs left/right)
    dx_r = X - RADAR_CX
    dy_r = Y - 22.0
    r_rad = np.sqrt(dx_r ** 2 + dy_r ** 2)
    ang = np.abs(np.arctan2(dy_r, np.abs(dx_r)))
    arc_band = (((r_rad >= 5.5) & (r_rad <= 7.5)) | ((r_rad >= 9.0) & (r_rad <= 11.0)))
    cut_waves = arc_band & (ang <= np.deg2rad(42.0)) & (np.abs(dx_r) >= 3.0)

    # 4. GY-MCU90640 IR Lens hole (12.0 mm dia + flared outer rim for 110 deg FOV)
    r_lens = np.sqrt((X - THERM_CX) ** 2 + (Y - MLX_LENS_Y) ** 2)
    cut_lens_base = r_lens <= MLX_LENS_R

    # 5. GY-MCU90640 2x M3 mounting holes
    cut_m3 = (
        (((X - (THERM_CX - MLX_M3_DX)) ** 2 + (Y - MLX_M3_Y) ** 2) <= MLX_M3_R ** 2) |
        (((X - (THERM_CX + MLX_M3_DX)) ** 2 + (Y - MLX_M3_Y) ** 2) <= MLX_M3_R ** 2)
    )

    front_cuts = cut_vent | cut_led | cut_waves | cut_lens_base | cut_m3
    vol[front_cuts[:, :, None] & z_front[None, None, :]] = False

    # Outer 45-deg flare on IR lens (first 1.2 mm of front wall)
    for k, z_val in enumerate(zs):
        if z_val < 1.2:
            flare_r = MLX_LENS_R + (1.2 - z_val) * 1.2
            vol[r_lens <= flare_r, k] = False

    # --- TOP FACE CUTOUT: USB-C Port (12.5 x 7.5 mm stadium) ---
    # Located on top wall (Y >= H - WALL - 0.5), centered at X=RADAR_CX, Z=13.5
    X_xz, Z_xz = np.meshgrid(xs, zs, indexing="ij")
    usbc_xz = stadium_mask(X_xz, Z_xz, RADAR_CX, 13.5, 12.5, 7.5)
    y_top = ys >= H - WALL - 0.5
    vol[usbc_xz[:, None, :] & y_top[None, :, None]] = False

    return vol


def build_back_lid_voxels():
    nx = int(round(W / STEP))
    ny = int(round(H / STEP))
    nz = int(round((D_LID + LIP_H) / STEP))
    xs = (np.arange(nx) + 0.5) * STEP
    ys = (np.arange(ny) + 0.5) * STEP
    zs = (np.arange(nz) + 0.5) * STEP
    X, Y = np.meshgrid(xs, ys, indexing="ij")

    outer_2d = rounded_rect_mask(X, Y, 0.0, 0.0, W, H, CORNER_R)
    lip_out = rounded_rect_mask(X, Y, WALL + 0.5, WALL + 0.5, W - 2 * (WALL + 0.5), H - 2 * (WALL + 0.5), 1.8)
    lip_in = rounded_rect_mask(X, Y, WALL + 2.0, WALL + 2.0, W - 2 * (WALL + 2.0), H - 2 * (WALL + 2.0), 1.0)
    lip_2d = lip_out & ~lip_in

    vol = np.zeros((nx, ny, nz), dtype=bool)
    z_plate = zs < D_LID
    vol[:, :, z_plate] = outer_2d[:, :, None]
    vol[:, :, ~z_plate] = lip_2d[:, :, None]

    # 4x M2.5 clearance holes + countersink
    for bx, by in BOSS_POS:
        h_clr = ((X - bx) ** 2 + (Y - by) ** 2) <= 1.4 ** 2
        vol[h_clr, :] = False
        h_cs = ((X - bx) ** 2 + (Y - by) ** 2) <= 2.4 ** 2
        vol[h_cs[:, :, None] & (zs < 1.0)[None, None, :]] = False

    # Rear cooling slots
    for i in range(4):
        s_mask = stadium_mask(X, Y, W / 2.0, 16.0 + i * 6.0, 32.0, 2.5)
        vol[s_mask, :] = False

    # Keyhole mount
    kh1 = ((X - W / 2.0) ** 2 + (Y - 46.0) ** 2) <= 3.75 ** 2
    kh2 = (np.abs(X - W / 2.0) <= 2.0) & (Y >= 46.0) & (Y <= 52.0)
    kh3 = ((X - W / 2.0) ** 2 + (Y - 52.0) ** 2) <= 2.0 ** 2
    vol[kh1 | kh2 | kh3, :] = False

    return vol


def voxels_to_triangles(vol, step=STEP):
    """Extract exact watertight surface triangles with outward normals."""
    nx, ny, nz = vol.shape
    padded = np.pad(vol, 1, mode="constant", constant_values=False)
    tris_list = []

    def add_quads(mask, normal, p0_off, p1_off, p2_off, p3_off):
        idx = np.argwhere(mask)
        if len(idx) == 0:
            return
        base = idx.astype(np.float32) * step
        p0 = base + np.array(p0_off, dtype=np.float32) * step
        p1 = base + np.array(p1_off, dtype=np.float32) * step
        p2 = base + np.array(p2_off, dtype=np.float32) * step
        p3 = base + np.array(p3_off, dtype=np.float32) * step
        t1 = np.stack([p0, p1, p2], axis=1)
        t2 = np.stack([p0, p2, p3], axis=1)
        n = np.broadcast_to(np.array(normal, dtype=np.float32), (len(idx) * 2, 3))
        tris_list.append((np.concatenate([t1, t2], axis=0), n))

    # +X faces
    m = vol & ~padded[2:, 1:-1, 1:-1]
    add_quads(m, (1, 0, 0), (1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1))
    # -X faces
    m = vol & ~padded[:-2, 1:-1, 1:-1]
    add_quads(m, (-1, 0, 0), (0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0))
    # +Y faces
    m = vol & ~padded[1:-1, 2:, 1:-1]
    add_quads(m, (0, 1, 0), (0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0))
    # -Y faces
    m = vol & ~padded[1:-1, :-2, 1:-1]
    add_quads(m, (0, -1, 0), (0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1))
    # +Z faces
    m = vol & ~padded[1:-1, 1:-1, 2:]
    add_quads(m, (0, 0, 1), (0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1))
    # -Z faces
    m = vol & ~padded[1:-1, 1:-1, :-2]
    add_quads(m, (0, 0, -1), (0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0))

    verts = np.concatenate([t[0] for t in tris_list], axis=0)
    norms = np.concatenate([t[1] for t in tris_list], axis=0)
    return verts, norms


def write_binary_stl(path, verts, norms):
    n = len(verts)
    header = b"Passive Health v2.0 Enclosure - Watertight Binary STL".ljust(80, b"\x00")
    dtype = np.dtype([
        ("normal", "<f4", (3,)),
        ("v1", "<f4", (3,)),
        ("v2", "<f4", (3,)),
        ("v3", "<f4", (3,)),
        ("attr", "<u2"),
    ])
    data = np.zeros(n, dtype=dtype)
    data["normal"] = norms
    data["v1"] = verts[:, 0, :]
    data["v2"] = verts[:, 1, :]
    data["v3"] = verts[:, 2, :]
    with open(path, "wb") as f:
        f.write(header)
        f.write(struct.pack("<I", n))
        data.tofile(f)
    return n, os.path.getsize(path)


def render_voxel_iso(vol, step, elev_deg, azim_deg, out_w=740, out_h=460, base_rgb=(195, 208, 222), y_offset=0):
    """Studio-lit depth-buffered 3D orthographic render with smooth face shading."""
    padded = np.pad(vol, 1, mode="constant", constant_values=False)
    surf = vol & (
        ~padded[2:, 1:-1, 1:-1] | ~padded[:-2, 1:-1, 1:-1] |
        ~padded[1:-1, 2:, 1:-1] | ~padded[1:-1, :-2, 1:-1] |
        ~padded[1:-1, 1:-1, 2:] | ~padded[1:-1, 1:-1, :-2]
    )
    idx = np.argwhere(surf).astype(np.float32) * step
    nx_arr = (~padded[2:, 1:-1, 1:-1][surf]).astype(np.float32) - (~padded[:-2, 1:-1, 1:-1][surf]).astype(np.float32)
    ny_arr = (~padded[1:-1, 2:, 1:-1][surf]).astype(np.float32) - (~padded[1:-1, :-2, 1:-1][surf]).astype(np.float32)
    nz_arr = (~padded[1:-1, 1:-1, 2:][surf]).astype(np.float32) - (~padded[1:-1, 1:-1, :-2][surf]).astype(np.float32)
    norms = np.stack([nx_arr, ny_arr, nz_arr], axis=1)
    norms /= (np.linalg.norm(norms, axis=1, keepdims=True) + 1e-6)

    # Center on the actual occupied bounding box
    center = np.array([vol.shape[0] * step / 2.0, vol.shape[1] * step / 2.0, vol.shape[2] * step / 2.0], dtype=np.float32)
    pts = idx - center

    az = np.deg2rad(azim_deg)
    el = np.deg2rad(elev_deg)
    Ry = np.array([[np.cos(az), 0, np.sin(az)], [0, 1, 0], [-np.sin(az), 0, np.cos(az)]], dtype=np.float32)
    Rx = np.array([[1, 0, 0], [0, np.cos(el), -np.sin(el)], [0, np.sin(el), np.cos(el)]], dtype=np.float32)
    R = Rx @ Ry

    p_rot = pts @ R.T
    n_rot = norms @ R.T

    # 3-point CAD studio lighting
    l_key = np.array([-0.40, 0.55, 0.73], dtype=np.float32)
    l_key /= np.linalg.norm(l_key)
    l_fill = np.array([0.65, -0.20, 0.50], dtype=np.float32)
    l_fill /= np.linalg.norm(l_fill)
    l_rim = np.array([0.0, 0.85, -0.52], dtype=np.float32)

    shade = (
        0.34
        + 0.58 * np.clip(n_rot @ l_key, 0.0, 1.0)
        + 0.22 * np.clip(n_rot @ l_fill, 0.0, 1.0)
        + 0.10 * np.clip(n_rot @ l_rim, 0.0, 1.0)
    )
    # Subtle depth cueing (ambient occlusion-like clarity inside cavity)
    z_min, z_max = p_rot[:, 2].min(), p_rot[:, 2].max()
    z_norm = (p_rot[:, 2] - z_min) / (z_max - z_min + 1e-5)
    shade *= (0.78 + 0.24 * z_norm)
    shade = np.clip(shade, 0.20, 1.18)

    scale = min(out_w / 108.0, out_h / 98.0)
    u = np.round(p_rot[:, 0] * scale + out_w / 2.0).astype(np.int32)
    v = np.round(-p_rot[:, 1] * scale + out_h / 2.0 + y_offset).astype(np.int32)
    z_cam = p_rot[:, 2]

    order = np.argsort(z_cam)
    u, v, shade = u[order], v[order], shade[order]

    img = np.full((out_h, out_w, 3), (244, 247, 251), dtype=np.uint8)
    valid = (u >= 3) & (u < out_w - 3) & (v >= 3) & (v < out_h - 3)
    u, v, shade = u[valid], v[valid], shade[valid]

    cols = np.clip(np.outer(shade, np.array(base_rgb, dtype=np.float32)), 0, 255).astype(np.uint8)
    # Solid 5x5 disk footprint at 0.5mm grid eliminates all gaps/moire
    for du in (-2, -1, 0, 1, 2):
        for dv in (-2, -1, 0, 1, 2):
            if du * du + dv * dv <= 5:
                img[v + dv, u + du] = cols

    return Image.fromarray(img)


def load_font(size):
    for p in [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
        "/System/Library/Fonts/Supplemental/Arial.ttf",
    ]:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def draw_preview_sheet(vol_front, vol_lid):
    canvas = Image.new("RGB", (1600, 1120), (255, 255, 255))
    draw = ImageDraw.Draw(canvas)
    f_title = load_font(30)
    f_sub = load_font(18)
    f_lbl = load_font(16)
    f_sm = load_font(14)

    # Header bar
    draw.rectangle([0, 0, 1600, 86], fill=(15, 23, 42))
    draw.text((32, 16), "PASSIVE HEALTH v2.0 — 3D PRINTABLE ENCLOSURE CAD (65 x 59 x 30 mm)", fill=(255, 255, 255), font=f_title)
    draw.text((32, 54), "MR60BHA2 60GHz Radar (Seeed-style cutouts) + GY-MCU90640 Thermal IR (15.1x25.1 mm) + Dedicated 4-Pin Wiring Cavity", fill=(148, 210, 255), font=f_sub)

    # 1. Top-Left: Front 3D Isometric View (looking at Z=0 face)
    # Note: Z=0 is front face, so azim=150..210 looks at -Z face!
    iso_front = render_voxel_iso(vol_front, STEP, elev_deg=-18, azim_deg=155, out_w=740, out_h=460, base_rgb=(140, 160, 182), y_offset=6)
    canvas.paste(iso_front, (30, 110))
    draw.rectangle([30, 110, 770, 570], outline=(203, 213, 225), width=2)
    draw.text((46, 122), "1. FRONT 3D VIEW (Sensor Face — facing bed)", fill=(15, 23, 42), font=f_sub)
    draw.text((46, 540), "Left: Top Vent + Light/LED + Radar Wave Vents  |  Right: IR Lens 12mm (flared) + 2x M3  |  Top: USB-C", fill=(71, 85, 105), font=f_sm)

    # 2. Top-Right: Rear/Internal 3D Isometric View (looking into Z=D_BODY cavity)
    iso_back = render_voxel_iso(vol_front, STEP, elev_deg=-22, azim_deg=-28, out_w=740, out_h=460, base_rgb=(110, 168, 202), y_offset=6)
    canvas.paste(iso_back, (830, 110))
    draw.rectangle([830, 110, 1570, 570], outline=(203, 213, 225), width=2)
    draw.text((846, 122), "2. INTERNAL 3D VIEW (PCB Bays + Pin Wire-Pass Channel)", fill=(15, 23, 42), font=f_sub)
    draw.text((846, 540), "36mm Radar Bay | 22mm Thermal Bay + 28mm Lower Pin Cavity + 22x20mm Divider Wire Notch", fill=(71, 85, 105), font=f_sm)

    # 3. Bottom-Left: Exact 2D Front Face Blueprint (mm)
    px0, py0 = 30, 600
    draw.rectangle([px0, py0, 770, 1090], fill=(248, 250, 252), outline=(203, 213, 225), width=2)
    draw.text((px0 + 16, py0 + 12), "3. FRONT FACE BLUEPRINT (Exact Cutouts in mm)", fill=(15, 23, 42), font=f_sub)

    sc = 5.5
    ox, oy = px0 + 170, py0 + 415  # bottom-left of box in pixels (Y goes up)
    def mm2px(x, y):
        return (ox + x * sc, oy - y * sc)

    # Outer box
    x1, y1 = mm2px(0, H)
    x2, y2 = mm2px(W, 0)
    draw.rounded_rectangle([x1, y1, x2, y2], radius=CORNER_R * sc, fill=(226, 232, 240), outline=(15, 23, 42), width=3)

    # Internal divider dashed reference
    dx1, dy1 = mm2px(DIV_X, H - WALL)
    dx2, dy2 = mm2px(DIV_X + DIV_T, WALL)
    draw.rectangle([dx1, dy1, dx2, dy2], outline=(148, 163, 184), width=1)

    # Top Vent Slot
    vx1, vy1 = mm2px(RADAR_CX - 11.0, 51.5)
    vx2, vy2 = mm2px(RADAR_CX + 11.0, 48.5)
    draw.rounded_rectangle([vx1, vy1, vx2, vy2], radius=1.5 * sc, fill=(30, 41, 59))

    # LED Window
    lx1, ly1 = mm2px(RADAR_CX - 3.25, 46.0)
    lx2, ly2 = mm2px(RADAR_CX + 3.25, 39.5)
    draw.rounded_rectangle([lx1, ly1, lx2, ly2], radius=1.5 * sc, fill=(30, 41, 59))

    # Radar Wave Vents (schematic arcs)
    rcx, rcy = mm2px(RADAR_CX, 22.0)
    for rr in (6.5 * sc, 10.0 * sc):
        draw.arc([rcx - rr, rcy - rr, rcx + rr, rcy + rr], start=-42, end=42, fill=(30, 41, 59), width=int(2.0 * sc))
        draw.arc([rcx - rr, rcy - rr, rcx + rr, rcy + rr], start=138, end=222, fill=(30, 41, 59), width=int(2.0 * sc))

    # GY-MCU90640 PCB outline reference (15.1 x 25.1 mm)
    gx1, gy1 = mm2px(THERM_CX - 15.1 / 2, 50.0)
    gx2, gy2 = mm2px(THERM_CX + 15.1 / 2, 24.9)
    draw.rectangle([gx1, gy1, gx2, gy2], outline=(14, 165, 233), width=2)

    # IR Lens cutout (12.0 mm + flare 15.0 mm)
    tcx, tcy = mm2px(THERM_CX, MLX_LENS_Y)
    r_f = 7.5 * sc
    r_i = 6.0 * sc
    draw.ellipse([tcx - r_f, tcy - r_f, tcx + r_f, tcy + r_f], fill=(100, 116, 139), outline=(15, 23, 42), width=2)
    draw.ellipse([tcx - r_i, tcy - r_i, tcx + r_i, tcy + r_i], fill=(15, 23, 42))

    # 2x M3 holes
    for dx in (-MLX_M3_DX, MLX_M3_DX):
        mx, my = mm2px(THERM_CX + dx, MLX_M3_Y)
        rm = 1.6 * sc
        draw.ellipse([mx - rm, my - rm, mx + rm, my + rm], fill=(30, 41, 59), outline=(217, 119, 6), width=2)

    # Pin header clearance zone highlight
    px_a, py_a = mm2px(THERM_CX - 9.0, 24.0)
    px_b, py_b = mm2px(THERM_CX + 9.0, 5.0)
    draw.rectangle([px_a, py_a, px_b, py_b], outline=(22, 163, 74), width=2)
    draw.text((px_a + 6, py_a + 28), "4-PIN WIRE", fill=(22, 163, 74), font=f_sm)
    draw.text((px_a + 14, py_a + 46), "CAVITY", fill=(22, 163, 74), font=f_sm)

    # Dimension labels
    draw.line([x1, y2 + 24, x2, y2 + 24], fill=(220, 38, 38), width=2)
    draw.text(((x1 + x2) / 2 - 42, y2 + 30), "65.0 mm (W)", fill=(220, 38, 38), font=f_lbl)
    draw.line([x1 - 24, y1, x1 - 24, y2], fill=(220, 38, 38), width=2)
    draw.text((x1 - 118, (y1 + y2) / 2 - 10), "59.0 mm (H)", fill=(220, 38, 38), font=f_lbl)

    # Callouts on right side of blueprint
    draw.text((x2 + 18, y1 + 10), "Top USB-C: 12.5 x 7.5 mm", fill=(15, 23, 42), font=f_sm)
    draw.text((x2 + 18, y1 + 52), "IR Lens: Dia 12.0 mm", fill=(14, 116, 144), font=f_sm)
    draw.text((x2 + 18, y1 + 72), "  + 45 deg FOV flare", fill=(14, 116, 144), font=f_sm)
    draw.text((x2 + 18, y1 + 112), "2x M3: Dia 3.2 mm", fill=(180, 83, 9), font=f_sm)
    draw.text((x2 + 18, y1 + 132), "  (10 mm spacing)", fill=(180, 83, 9), font=f_sm)
    draw.text((x2 + 18, y1 + 178), "GY-MCU90640 PCB:", fill=(14, 165, 233), font=f_sm)
    draw.text((x2 + 18, y1 + 198), "  15.1 x 25.1 mm", fill=(14, 165, 233), font=f_sm)
    draw.text((x2 + 18, y1 + 242), "Pin Wire Space:", fill=(22, 163, 74), font=f_sm)
    draw.text((x2 + 18, y1 + 262), "  26 mm depth +", fill=(22, 163, 74), font=f_sm)
    draw.text((x2 + 18, y1 + 282), "  22x20 mm pass-thru", fill=(22, 163, 74), font=f_sm)

    # 4. Bottom-Right: Back Lid 3D View + Print Specs
    iso_lid = render_voxel_iso(vol_lid, STEP, elev_deg=-22, azim_deg=-32, out_w=740, out_h=490, base_rgb=(148, 165, 184), y_offset=-14)
    canvas.paste(iso_lid, (830, 600))
    draw.rectangle([830, 600, 1570, 1090], outline=(203, 213, 225), width=2)
    draw.text((846, 612), "4. BACK COVER LID (Snap Lip + 4x M2.5 + Cooling + Keyhole)", fill=(15, 23, 42), font=f_sub)
    draw.text((846, 1038), "Print Spec: PLA/PETG | 0.20mm Layer | 20% Infill | NO SUPPORTS (Front face down)", fill=(15, 23, 42), font=f_sm)
    draw.text((846, 1060), "Files: passive_health_front_body.stl + passive_health_back_lid.stl + .scad source", fill=(71, 85, 105), font=f_sm)

    out_png = os.path.join(OUT_DIR, "passive_health_3d_preview.png")
    canvas.save(out_png)
    canvas.save(ARTIFACT_PREVIEW)
    return out_png, ARTIFACT_PREVIEW


if __name__ == "__main__":
    os.makedirs(OUT_DIR, exist_ok=True)
    print("Building Front Body voxels...")
    v_front = build_front_body_voxels()
    verts_f, norms_f = voxels_to_triangles(v_front)
    f_stl = os.path.join(OUT_DIR, "passive_health_front_body.stl")
    nf, sf = write_binary_stl(f_stl, verts_f, norms_f)
    print(f"Front Body STL: {nf:,} triangles, {sf/1024/1024:.2f} MB -> {f_stl}")

    print("Building Back Lid voxels...")
    v_lid = build_back_lid_voxels()
    verts_l, norms_l = voxels_to_triangles(v_lid)
    l_stl = os.path.join(OUT_DIR, "passive_health_back_lid.stl")
    nl, sl = write_binary_stl(l_stl, verts_l, norms_l)
    print(f"Back Lid STL  : {nl:,} triangles, {sl/1024/1024:.2f} MB -> {l_stl}")

    print("Rendering 4-view 3D preview PNG...")
    p1, p2 = draw_preview_sheet(v_front, v_lid)
    print(f"Preview PNG   : {p1}")
    print(f"Artifact PNG  : {p2}")
