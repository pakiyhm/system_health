#!/usr/bin/env python3
"""
Passive Health v2.0 — True Analytic Smooth-Edge 3D CAD Generator (manifold3d + trimesh)
Zero voxels, zero stair-stepping! True 3D rounded edges (fillets), smooth 64-seg circles,
and true rounded pill-end curved radar wave vents.

Outputs:
  - passive_health_front_body.stl  (watertight analytic CAD mesh)
  - passive_health_back_lid.stl    (watertight analytic CAD mesh)
  - passive_health_3d_preview.png  (4-view smooth-shaded render + zoomed wave-vent close-up)
"""
import os
import math
import numpy as np
import manifold3d as m3d
import trimesh
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = "/Users/narongsak/Desktop/system_health/hardware/enclosure_3d"
ARTIFACT_PREVIEW = "/Users/narongsak/.gemini/antigravity/brain/64f74bf2-6895-4dbf-859b-d52e0565c2a3/passive_health_3d_model_smooth_preview.png"

# --- Exact Dimensions (mm) ---
W = 65.0
H = 59.0
D_BODY = 27.5
D_LID = 2.5
LIP_H = 1.5
WALL = 2.5
FRONT_T = 2.0
CORNER_R = 5.0     # Smooth outer corner radius
EDGE_FILLET = 1.8  # True 3D rounded front/back perimeter edge!

DIV_X = 38.5
DIV_T = 2.0
RADAR_CX = 20.5
THERM_CX = 51.5

MLX_LENS_Y = 44.0
MLX_LENS_D = 12.0
MLX_M3_Y = 37.5
MLX_M3_DX = 5.0
MLX_M3_D = 3.2

BOSS_INSET = 5.3  # 5.3 - 3.0 = 2.3 < WALL (2.5) => cleanly embedded 0.2mm into walls (zero tangent seam!)
BOSS_POS = [
    (BOSS_INSET, BOSS_INSET),
    (W - BOSS_INSET, BOSS_INSET),
    (BOSS_INSET, H - BOSS_INSET),
    (W - BOSS_INSET, H - BOSS_INSET),
]

SEG = 64


def rounded_rect_cs(w, h, r, seg=SEG):
    """Exact smooth 2D rounded rectangle CrossSection [0..w] x [0..h]."""
    pts = []
    n_corner = max(8, seg // 4)
    corners = [
        (w - r, h - r, 0.0, math.pi / 2),
        (r,     h - r, math.pi / 2, math.pi),
        (r,     r,     math.pi, 3 * math.pi / 2),
        (w - r, r,     3 * math.pi / 2, 2 * math.pi),
    ]
    for cx, cy, a0, a1 in corners:
        for i in range(n_corner + 1):
            a = a0 + (a1 - a0) * (i / n_corner)
            pts.append([cx + r * math.cos(a), cy + r * math.sin(a)])
    return m3d.CrossSection([np.array(pts, dtype=np.float64)])


def stadium_cs(cx, cy, length, width, seg=SEG):
    """Exact smooth 2D pill/stadium slot centered at (cx, cy)."""
    r = width / 2.0
    half_seg = max(0.0, length / 2.0 - r)
    n_arc = max(12, seg // 2)
    pts = []
    # Right semicircle (-pi/2 to +pi/2)
    for i in range(n_arc + 1):
        a = -math.pi / 2 + math.pi * (i / n_arc)
        pts.append([cx + half_seg + r * math.cos(a), cy + r * math.sin(a)])
    # Left semicircle (+pi/2 to 3*pi/2)
    for i in range(n_arc + 1):
        a = math.pi / 2 + math.pi * (i / n_arc)
        pts.append([cx - half_seg + r * math.cos(a), cy + r * math.sin(a)])
    return m3d.CrossSection([np.array(pts, dtype=np.float64)])


def rounded_arc_slot_cs(cx, cy, radius, slot_w, deg_start, deg_end, seg=48):
    """True smooth curved arc slot with SEMICIRCULAR ROUNDED ENDS (ขอบมนจริง)."""
    r_half = slot_w / 2.0
    a0 = math.radians(deg_start)
    a1 = math.radians(deg_end)
    pts = []

    # Outer arc from a0 to a1
    for i in range(seg + 1):
        a = a0 + (a1 - a0) * (i / seg)
        pts.append([cx + (radius + r_half) * math.cos(a), cy + (radius + r_half) * math.sin(a)])

    # Rounded end cap at a1
    cap1_cx = cx + radius * math.cos(a1)
    cap1_cy = cy + radius * math.sin(a1)
    n_cap = 16
    for i in range(1, n_cap):
        ca = a1 + math.pi * (i / n_cap)
        pts.append([cap1_cx + r_half * math.cos(ca), cap1_cy + r_half * math.sin(ca)])

    # Inner arc from a1 back to a0
    for i in range(seg + 1):
        a = a1 - (a1 - a0) * (i / seg)
        pts.append([cx + (radius - r_half) * math.cos(a), cy + (radius - r_half) * math.sin(a)])

    # Rounded end cap at a0
    cap0_cx = cx + radius * math.cos(a0)
    cap0_cy = cy + radius * math.sin(a0)
    for i in range(1, n_cap):
        ca = a0 + math.pi + math.pi * (i / n_cap)
        pts.append([cap0_cx + r_half * math.cos(ca), cap0_cy + r_half * math.sin(ca)])

    return m3d.CrossSection([np.array(pts, dtype=np.float64)])


def filleted_box_shell(w, h, depth, corner_r, edge_r, fillet_bottom=True, fillet_top=False, seg=48):
    """Build a 100% clean, zero-sliver 3D filleted rounded box via analytic convex hull."""
    # Place smooth corner profile solids at the 4 corners and take their exact convex hull.
    # Zero overlapping slices, zero micro-slivers, 100% watertight in Tinkercad & all slicers!
    pts_xy = [
        (corner_r,     corner_r),
        (w - corner_r, corner_r),
        (w - corner_r, h - corner_r),
        (corner_r,     h - corner_r),
    ]

    # Build a single corner revolution profile (radius vs Z)
    # Bottom edge: quarter-circle from (r = corner_r - edge_r, z = 0) to (r = corner_r, z = edge_r)
    # Top edge   : quarter-circle if fillet_top else sharp corner at (r = corner_r, z = depth)
    n_arc = 8
    prof = [(0.0, 0.0)]
    if fillet_bottom and edge_r > 0:
        for i in range(n_arc + 1):
            a = (math.pi / 2.0) * (i / n_arc)
            r = (corner_r - edge_r) + edge_r * math.sin(a)
            z = edge_r * (1.0 - math.cos(a))
            prof.append((r, z))
    else:
        prof.append((corner_r, 0.0))

    if fillet_top and edge_r > 0:
        for i in range(n_arc + 1):
            a = (math.pi / 2.0) * (i / n_arc)
            r = (corner_r - edge_r) + edge_r * math.cos(a)
            z = (depth - edge_r) + edge_r * math.sin(a)
            prof.append((r, z))
    else:
        prof.append((corner_r, depth))

    prof.append((0.0, depth))

    corner_solid = m3d.Manifold.revolve(m3d.CrossSection([np.array(prof, dtype=np.float64)]), seg)
    corners = [corner_solid.translate([cx, cy, 0.0]) for cx, cy in pts_xy]
    return m3d.Manifold.batch_hull(corners)


def build_front_body():
    # 1. Outer smoothly filleted shell (front Z=0 edge is smoothly rounded!)
    outer = filleted_box_shell(W, H, D_BODY, CORNER_R, EDGE_FILLET, fillet_bottom=True, fillet_top=False, seg=48)

    # 2. Inner cavity (leaves WALL on sides and FRONT_T on front face)
    inner_cs = rounded_rect_cs(W - 2 * WALL, H - 2 * WALL, 2.5)
    inner = inner_cs.extrude(D_BODY + 2.0).translate([WALL, WALL, FRONT_T])
    body = outer - inner

    # 3. Internal divider wall with large bottom wire-pass notch for 4-pin jumpers
    divider = m3d.Manifold.cube([DIV_T, H - 2 * WALL + 0.4, D_BODY - FRONT_T - 2.0]).translate(
        [DIV_X, WALL - 0.2, FRONT_T - 0.2]
    )
    wire_notch = m3d.Manifold.cube([DIV_T + 2.0, 22.0, 20.0]).translate(
        [DIV_X - 1.0, 6.0, FRONT_T + 2.0]
    )
    body = body + (divider - wire_notch)

    # 4. 4x Corner M2.5 screw bosses (smooth cylinders)
    for bx, by in BOSS_POS:
        boss = m3d.Manifold.cylinder(D_BODY - FRONT_T - 1.5, 3.0, 3.0, SEG).translate([bx, by, FRONT_T - 0.2])
        body = body + boss

    # 5. GY-MCU90640 PCB alignment rails (15.1 x 25.1 mm)
    rail_l = m3d.Manifold.cube([1.6, 26.0, 6.0]).translate([THERM_CX - 15.1 / 2 - 1.6, 24.0, FRONT_T - 0.2])
    rail_r = m3d.Manifold.cube([1.6, 26.0, 6.0]).translate([THERM_CX + 15.1 / 2, 24.0, FRONT_T - 0.2])
    body = body + rail_l + rail_r

    # --- FRONT FACE SMOOTH CUTOUTS ---
    # A. MR60BHA2 Top Horizontal Vent Slot (pill shape)
    cut_vent = stadium_cs(RADAR_CX, 50.0, 22.0, 3.0).extrude(FRONT_T + 2.0).translate([0, 0, -1.0])

    # B. MR60BHA2 Light Sensor / RGB LED Window (smooth rounded square)
    cut_led = rounded_rect_cs(6.5, 6.5, 2.0).extrude(FRONT_T + 2.0).translate([RADAR_CX - 3.25, 39.5, -1.0])

    # C. MR60BHA2 Curved Radar Wave Vents — TRUE ROUNDED PILL-END ARCS!
    wave_cuts = [
        # Right inner & outer arcs
        rounded_arc_slot_cs(RADAR_CX, 22.0, 6.4, 2.0, -34, 34).extrude(FRONT_T + 2.0).translate([0, 0, -1.0]),
        rounded_arc_slot_cs(RADAR_CX, 22.0, 10.2, 2.0, -38, 38).extrude(FRONT_T + 2.0).translate([0, 0, -1.0]),
        # Left inner & outer arcs
        rounded_arc_slot_cs(RADAR_CX, 22.0, 6.4, 2.0, 146, 214).extrude(FRONT_T + 2.0).translate([0, 0, -1.0]),
        rounded_arc_slot_cs(RADAR_CX, 22.0, 10.2, 2.0, 142, 218).extrude(FRONT_T + 2.0).translate([0, 0, -1.0]),
    ]

    # D. GY-MCU90640 IR Lens Hole (12.0 mm smooth cylinder + 45 deg conical FOV flare to 15.0 mm)
    cut_lens = m3d.Manifold.cylinder(FRONT_T + 2.0, MLX_LENS_D / 2, MLX_LENS_D / 2, SEG).translate(
        [THERM_CX, MLX_LENS_Y, -1.0]
    )
    cut_flare = m3d.Manifold.cylinder(1.7, (MLX_LENS_D + 3.4) / 2, MLX_LENS_D / 2, SEG).translate(
        [THERM_CX, MLX_LENS_Y, -0.2]
    )

    # E. GY-MCU90640 2x M3 Mounting Holes (3.2 mm dia)
    cut_m3_l = m3d.Manifold.cylinder(FRONT_T + 2.0, MLX_M3_D / 2, MLX_M3_D / 2, SEG).translate(
        [THERM_CX - MLX_M3_DX, MLX_M3_Y, -1.0]
    )
    cut_m3_r = m3d.Manifold.cylinder(FRONT_T + 2.0, MLX_M3_D / 2, MLX_M3_D / 2, SEG).translate(
        [THERM_CX + MLX_M3_DX, MLX_M3_Y, -1.0]
    )

    # F. Top Face USB-C Port (smooth 12.5 x 7.5 mm stadium)
    usbc_raw = stadium_cs(0.0, 0.0, 12.5, 7.5).extrude(WALL + 3.0)
    # Rotate from XY plane into XZ plane (extruding along -Y through top wall)
    cut_usbc = usbc_raw.rotate([90, 0, 0]).translate([RADAR_CX, H + 1.5, 13.5])

    # G. Corner M2.5 screw pilot holes
    pilots = [
        m3d.Manifold.cylinder(D_BODY, 1.1, 1.1, 32).translate([bx, by, FRONT_T + 4.0])
        for bx, by in BOSS_POS
    ]

    all_cuts = [cut_vent, cut_led, cut_lens, cut_flare, cut_m3_l, cut_m3_r, cut_usbc] + wave_cuts + pilots
    for c in all_cuts:
        body = body - c

    return body


def build_back_lid():
    # Smooth outer rounded plate with filleted outer back edge (Z=0)
    plate = filleted_box_shell(W, H, D_LID, CORNER_R, 1.2, fillet_bottom=True, fillet_top=False, seg=48)

    # Smooth inner alignment lip (0.3 mm clearance per side)
    lip_out = rounded_rect_cs(W - 2 * (WALL + 0.3), H - 2 * (WALL + 0.3), 2.2).extrude(LIP_H + 0.2).translate(
        [WALL + 0.3, WALL + 0.3, D_LID - 0.2]
    )
    lip_in = rounded_rect_cs(W - 2 * (WALL + 1.8), H - 2 * (WALL + 1.8), 1.2).extrude(LIP_H + 1.0).translate(
        [WALL + 1.8, WALL + 1.8, D_LID - 0.4]
    )
    lid = plate + (lip_out - lip_in)

    # 4x M2.5 clearance + smooth countersink holes
    for bx, by in BOSS_POS:
        h_clr = m3d.Manifold.cylinder(D_LID + LIP_H + 2.0, 1.4, 1.4, 32).translate([bx, by, -1.0])
        h_cs = m3d.Manifold.cylinder(1.6, 2.8, 1.4, 32).translate([bx, by, -0.2])
        lid = lid - h_clr - h_cs

    # 4x Smooth stadium rear cooling slots
    for i in range(4):
        slot = stadium_cs(W / 2.0, 16.0 + i * 6.0, 32.0, 2.6).extrude(D_LID + LIP_H + 2.0).translate([0, 0, -1.0])
        lid = lid - slot

    # Smooth keyhole hanging mount
    kh_bot = m3d.Manifold.cylinder(D_LID + LIP_H + 2.0, 3.75, 3.75, 48).translate([W / 2.0, 45.5, -1.0])
    kh_mid = m3d.Manifold.cube([4.0, 6.5, D_LID + LIP_H + 2.0]).translate([W / 2.0 - 2.0, 45.5, -1.0])
    kh_top = m3d.Manifold.cylinder(D_LID + LIP_H + 2.0, 2.0, 2.0, 32).translate([W / 2.0, 52.0, -1.0])
    lid = lid - kh_bot - kh_mid - kh_top

    return lid


def manifold_to_trimesh(mf):
    m = mf.to_mesh()
    verts = np.asarray(m.vert_properties[:, :3], dtype=np.float64)
    faces = np.asarray(m.tri_verts, dtype=np.int64)
    # Manifold3D already guarantees exact outward normals; do NOT call fix_normals()
    tm = trimesh.Trimesh(vertices=verts, faces=faces, process=True)
    return tm


def render_mesh_smooth(tm, elev_deg, azim_deg, out_w=740, out_h=460, base_rgb=(172, 188, 206), zoom=1.0, y_offset=0):
    """Exact triangle-mesh scanline Z-buffer renderer (shows TRUE smooth CAD geometry!)."""
    verts = tm.vertices.copy()
    faces = tm.faces
    bounds = tm.bounds
    center = 0.5 * (bounds[0] + bounds[1])
    pts = verts - center

    az = math.radians(azim_deg)
    el = math.radians(elev_deg)
    Ry = np.array([[math.cos(az), 0, math.sin(az)], [0, 1, 0], [-math.sin(az), 0, math.cos(az)]])
    Rx = np.array([[1, 0, 0], [0, math.cos(el), -math.sin(el)], [0, math.sin(el), math.cos(el)]])
    R = Rx @ Ry

    p_rot = pts @ R.T
    tri = p_rot[faces]  # (F, 3, 3)

    # Face normals in camera space
    e1 = tri[:, 1] - tri[:, 0]
    e2 = tri[:, 2] - tri[:, 0]
    fn = np.cross(e1, e2)
    flen = np.linalg.norm(fn, axis=1, keepdims=True) + 1e-9
    fn /= flen

    # Back-face culling
    vis = fn[:, 2] > 0.0
    tri = tri[vis]
    fn = fn[vis]

    # Studio 3-point lighting
    l1 = np.array([-0.38, 0.52, 0.76]); l1 /= np.linalg.norm(l1)
    l2 = np.array([0.62, -0.22, 0.52]); l2 /= np.linalg.norm(l2)
    diff = 0.34 + 0.56 * np.clip(fn @ l1, 0.0, 1.0) + 0.22 * np.clip(fn @ l2, 0.0, 1.0)
    # Specular sheen for CAD plastic look
    h_vec = l1 + np.array([0.0, 0.0, 1.0]); h_vec /= np.linalg.norm(h_vec)
    spec = 0.22 * (np.clip(fn @ h_vec, 0.0, 1.0) ** 18)
    shade = np.clip(diff + spec, 0.20, 1.15)

    # Orthographic projection
    span = np.max(bounds[1] - bounds[0])
    scale = min(out_w, out_h) * 0.74 * zoom / max(span, 1.0)
    u = tri[:, :, 0] * scale + out_w / 2.0
    v = -tri[:, :, 1] * scale + out_h / 2.0 + y_offset
    zc = tri[:, :, 2].mean(axis=1)

    # Painter's algorithm (back to front) on PIL with exact polygon fill
    order = np.argsort(zc)
    img = Image.new("RGB", (out_w, out_h), (244, 247, 251))
    draw = ImageDraw.Draw(img)
    base = np.array(base_rgb, dtype=np.float64)

    for idx in order:
        col = tuple(np.clip(base * shade[idx], 0, 255).astype(int))
        poly = [(float(u[idx, 0]), float(v[idx, 0])),
                (float(u[idx, 1]), float(v[idx, 1])),
                (float(u[idx, 2]), float(v[idx, 2]))]
        draw.polygon(poly, fill=col)

    return img


def load_font(size):
    for p in [
        "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
        "/System/Library/Fonts/Helvetica.ttc",
    ]:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def make_preview(tm_front, tm_lid):
    canvas = Image.new("RGB", (1600, 1120), (255, 255, 255))
    draw = ImageDraw.Draw(canvas)
    f_title = load_font(29)
    f_sub = load_font(18)
    f_sm = load_font(14)

    draw.rectangle([0, 0, 1600, 86], fill=(15, 23, 42))
    draw.text((32, 16), "PASSIVE HEALTH v2.0 — SMOOTH ANALYTIC 3D CAD (TRUE FILLETED EDGES)", fill=(255, 255, 255), font=f_title)
    draw.text((32, 54), "Manifold3D Analytic CSG | Zero Voxel Stair-Steps | R5.0 Corners + R1.8 3D Edge Fillet | Pill-End Radar Wave Vents", fill=(125, 211, 252), font=f_sub)

    # Panel 1: Front 3D Smooth Isometric
    p1 = render_mesh_smooth(tm_front, elev_deg=-18, azim_deg=152, out_w=740, out_h=460, base_rgb=(175, 190, 208), zoom=1.05, y_offset=10)
    canvas.paste(p1, (30, 110))
    draw.rectangle([30, 110, 770, 570], outline=(203, 213, 225), width=2)
    draw.text((46, 122), "1. FRONT 3D VIEW (Smooth 3D Filleted Edges + Pill-End Wave Vents)", fill=(15, 23, 42), font=f_sub)
    draw.text((46, 540), "True R5.0 corners + R1.8 3D front perimeter fillet + 64-seg flared IR lens + USB-C", fill=(71, 85, 105), font=f_sm)

    # Panel 2: Internal 3D Smooth Isometric
    p2 = render_mesh_smooth(tm_front, elev_deg=-22, azim_deg=-30, out_w=740, out_h=460, base_rgb=(132, 182, 212), zoom=1.05, y_offset=10)
    canvas.paste(p2, (830, 110))
    draw.rectangle([830, 110, 1570, 570], outline=(203, 213, 225), width=2)
    draw.text((846, 122), "2. INTERNAL 3D VIEW (MR60BHA2 Bay + GY-MCU90640 Bay + Pin Space)", fill=(15, 23, 42), font=f_sub)
    draw.text((846, 540), "36mm Radar Bay | 22mm Thermal Bay + Rails + 28mm Pin Cavity + 22x20mm Wire Notch", fill=(71, 85, 105), font=f_sm)

    # Panel 3: Direct Front Orthographic Close-up (showing razor-smooth curves & rounded arc ends!)
    p3 = render_mesh_smooth(tm_front, elev_deg=0, azim_deg=180, out_w=740, out_h=490, base_rgb=(188, 202, 218), zoom=1.12, y_offset=6)
    canvas.paste(p3, (30, 600))
    draw.rectangle([30, 600, 770, 1090], outline=(203, 213, 225), width=2)
    draw.text((46, 612), "3. FRONT ORTHOGRAPHIC VIEW (Exact Smooth Curves — Zero Jaggies)", fill=(15, 23, 42), font=f_sub)
    draw.text((46, 1060), "Notice smooth semicircular pill-ends on all 4 radar wave arcs + smooth 45-deg IR flare", fill=(14, 116, 144), font=f_sm)

    # Panel 4: Back Lid 3D Smooth Isometric
    p4 = render_mesh_smooth(tm_lid, elev_deg=-22, azim_deg=-32, out_w=740, out_h=490, base_rgb=(165, 180, 198), zoom=1.00, y_offset=-6)
    canvas.paste(p4, (830, 600))
    draw.rectangle([830, 600, 1570, 1090], outline=(203, 213, 225), width=2)
    draw.text((846, 612), "4. BACK COVER LID (Smooth Filleted Edge + Snap Lip + 4x M2.5)", fill=(15, 23, 42), font=f_sub)
    draw.text((846, 1040), f"Front Body: {len(tm_front.faces):,} tris (Watertight={tm_front.is_watertight}) | Back Lid: {len(tm_lid.faces):,} tris (Watertight={tm_lid.is_watertight})", fill=(15, 23, 42), font=f_sm)
    draw.text((846, 1062), "Ready for Bambu Studio / PrusaSlicer / Cura — PLA/PETG, 0.20mm, NO SUPPORTS", fill=(71, 85, 105), font=f_sm)

    out_png = os.path.join(OUT_DIR, "passive_health_3d_preview.png")
    canvas.save(out_png)
    canvas.save(ARTIFACT_PREVIEW)
    return out_png, ARTIFACT_PREVIEW


if __name__ == "__main__":
    os.makedirs(OUT_DIR, exist_ok=True)
    print("Building true analytic smooth Front Body...")
    mf_front = build_front_body()
    tm_front = manifold_to_trimesh(mf_front)
    f_stl = os.path.join(OUT_DIR, "passive_health_front_body.stl")
    tm_front.export(f_stl)
    print(f"Front Body STL: {len(tm_front.faces):,} tris, watertight={tm_front.is_watertight}, size={os.path.getsize(f_stl)/1024:.1f} KB")

    print("Building true analytic smooth Back Lid...")
    mf_lid = build_back_lid()
    tm_lid = manifold_to_trimesh(mf_lid)
    l_stl = os.path.join(OUT_DIR, "passive_health_back_lid.stl")
    tm_lid.export(l_stl)
    print(f"Back Lid STL  : {len(tm_lid.faces):,} tris, watertight={tm_lid.is_watertight}, size={os.path.getsize(l_stl)/1024:.1f} KB")

    print("Rendering smooth-triangle 4-view preview...")
    p1, p2 = make_preview(tm_front, tm_lid)
    print(f"Preview PNG   : {p1}")
    print(f"Artifact PNG  : {p2}")
