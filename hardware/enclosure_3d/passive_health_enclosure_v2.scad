// ============================================================================
// Passive Health v2.0 — Unified 3D-Printable Bedside Sensor Enclosure
// ============================================================================
// Sensors housed side-by-side:
//   Left Bay : Seeed Studio XIAO MR60BHA2 60GHz mmWave Kit (54 x 35 x 22 mm ref)
//   Right Bay: GY-MCU90640 32x24 Thermal IR Camera (15.1 x 25.1 mm PCB)
//              + Dedicated lower/rear cavity for 4-pin DuPont / 90-deg Pin headers
//
// Outer Dimensions : 65.0 (W) x 59.0 (H) x 30.0 (D) mm
// Recommended Print: PLA / PETG, 0.20 mm layer height, 20% gyroid infill,
//                    NO supports needed (print Front Body face-down, Back Lid flat)
// ============================================================================

$fn = 64;

// --- Global Outer Dimensions (mm) ---
W = 65.0;          // Total width (X)
H = 59.0;          // Total height (Y)
D_BODY = 27.5;     // Main body depth (Z)
D_LID  = 2.5;      // Back lid plate thickness (total D = 30.0 mm)
WALL   = 2.5;      // Side/top/bottom wall thickness
FRONT_T = 2.0;     // Front faceplate thickness
CORNER_R = 4.0;    // Outer corner fillet radius

// --- Internal Bays (mm) ---
// Left Bay (MR60BHA2 + XIAO ESP32-C6): X = [2.5 .. 38.5] => 36.0 mm wide
// Divider Wall                       : X = [38.5 .. 40.5] => 2.0 mm thick
// Right Bay (GY-MCU90640 + Pin space): X = [40.5 .. 62.5] => 22.0 mm wide
DIV_X = 38.5;
DIV_T = 2.0;
RADAR_CX = 20.5;   // Center X of MR60BHA2 bay
THERM_CX = 51.5;   // Center X of GY-MCU90640 bay

// --- GY-MCU90640 Exact Reference (15.1 x 25.1 mm PCB) ---
MLX_LENS_Y = 44.0; // Lens center Y from bottom edge
MLX_LENS_D = 12.0; // Lens hole diameter (barrel ~9.8 mm, +2.2 mm clearance)
MLX_M3_Y   = 37.5; // Two M3 mounting holes (6.5 mm below lens center)
MLX_M3_DX  = 5.0;  // +/- 5.0 mm (10.0 mm center-to-center)

// --- Screw Bosses (4 corners, M2.5) ---
BOSS_INSET = 5.5;
BOSS_POS = [
    [BOSS_INSET,     BOSS_INSET],
    [W - BOSS_INSET, BOSS_INSET],
    [BOSS_INSET,     H - BOSS_INSET],
    [W - BOSS_INSET, H - BOSS_INSET]
];

module rounded_rect_2d(w, h, r) {
    offset(r = r) offset(delta = -r) square([w, h], center = false);
}

module stadium_2d(len, wid) {
    hull() {
        translate([-len/2 + wid/2, 0]) circle(d = wid);
        translate([ len/2 - wid/2, 0]) circle(d = wid);
    }
}

// Curved radar wave vent slots (matching Seeed Studio official case style)
module radar_wave_vents(cx, cy) {
    for (side = [-1, 1]) {
        for (rad = [6.5, 10.0]) {
            difference() {
                translate([cx, cy]) circle(r = rad + 1.0);
                translate([cx, cy]) circle(r = rad - 1.0);
                // Keep only left/right arcs (~ -45 deg to +45 deg)
                translate([cx, cy])
                    polygon([[0,0], [0, 30], [side*30, 30], [side*30, 12]]);
                translate([cx, cy])
                    polygon([[0,0], [0, -30], [side*30, -30], [side*30, -12]]);
                translate([cx - side*15, cy - 20]) square([15, 40]);
            }
        }
    }
}

module front_body() {
    difference() {
        union() {
            // Outer shell
            difference() {
                linear_extrude(D_BODY) rounded_rect_2d(W, H, CORNER_R);
                translate([WALL, WALL, FRONT_T])
                    linear_extrude(D_BODY) rounded_rect_2d(W - 2*WALL, H - 2*WALL, 2.0);
            }

            // Internal divider wall with large bottom wire-pass notch for 4-pin jumpers
            difference() {
                translate([DIV_X, WALL, FRONT_T])
                    cube([DIV_T, H - 2*WALL, D_BODY - FRONT_T - 2.0]);
                // Wire-pass channel (height 22 mm from bottom, depth 18 mm)
                translate([DIV_X - 1, 6.0, FRONT_T + 2.0])
                    cube([DIV_T + 2, 22.0, 20.0]);
            }

            // 4 corner M2.5 screw bosses
            for (p = BOSS_POS) {
                translate([p[0], p[1], FRONT_T])
                    cylinder(d = 6.0, h = D_BODY - FRONT_T - 1.5);
            }

            // GY-MCU90640 PCB alignment rails & standoffs (15.1 x 25.1 mm)
            translate([THERM_CX - 15.1/2 - 1.5, 24.0, FRONT_T]) cube([1.5, 26.0, 6.0]);
            translate([THERM_CX + 15.1/2,       24.0, FRONT_T]) cube([1.5, 26.0, 6.0]);
        }

        // --- FRONT FACE CUTOUTS ---
        // 1. MR60BHA2 Top Horizontal Vent Slot (Seeed style)
        translate([RADAR_CX, 50.0, -0.5])
            linear_extrude(FRONT_T + 1.0) stadium_2d(22.0, 3.0);

        // 2. MR60BHA2 Light Sensor / RGB LED Window (Seeed style)
        translate([RADAR_CX - 3.25, 39.5, -0.5])
            linear_extrude(FRONT_T + 1.0) rounded_rect_2d(6.5, 6.5, 1.5);

        // 3. MR60BHA2 Curved Radar Wave Vents (Seeed style)
        translate([0, 0, -0.5])
            linear_extrude(FRONT_T + 1.0) radar_wave_vents(RADAR_CX, 22.0);

        // 4. GY-MCU90640 IR Lens Hole (12.0 mm dia + 45 deg FOV flare)
        translate([THERM_CX, MLX_LENS_Y, -0.5])
            cylinder(d = MLX_LENS_D, h = FRONT_T + 1.0);
        translate([THERM_CX, MLX_LENS_Y, -0.1])
            cylinder(d1 = MLX_LENS_D + 3.0, d2 = MLX_LENS_D, h = 1.4);

        // 5. GY-MCU90640 Two M3 Mounting Holes
        for (dx = [-MLX_M3_DX, MLX_M3_DX]) {
            translate([THERM_CX + dx, MLX_M3_Y, -0.5])
                cylinder(d = 3.2, h = FRONT_T + 1.0);
        }

        // --- TOP FACE CUTOUT ---
        // 6. USB-C Port Cutout (aligned with MR60BHA2 carrier top USB-C)
        translate([RADAR_CX, H + 0.5, 13.5])
            rotate([90, 0, 0])
            linear_extrude(WALL + 1.0) stadium_2d(12.5, 7.5);

        // --- CORNER SCREW PILOT HOLES (M2.5) ---
        for (p = BOSS_POS) {
            translate([p[0], p[1], FRONT_T + 4.0])
                cylinder(d = 2.2, h = D_BODY);
        }
    }
}

module back_lid() {
    difference() {
        union() {
            // Outer lid plate
            linear_extrude(D_LID) rounded_rect_2d(W, H, CORNER_R);
            // Inner alignment lip (0.3 mm clearance per side)
            translate([WALL + 0.3, WALL + 0.3, D_LID])
                difference() {
                    linear_extrude(1.5) rounded_rect_2d(W - 2*(WALL + 0.3), H - 2*(WALL + 0.3), 1.8);
                    translate([1.5, 1.5, -0.5])
                        linear_extrude(2.5) rounded_rect_2d(W - 2*(WALL + 1.8), H - 2*(WALL + 1.8), 1.0);
                }
        }

        // 4 corner M2.5 clearance + countersink holes
        for (p = BOSS_POS) {
            translate([p[0], p[1], -0.5]) cylinder(d = 2.8, h = D_LID + 3.0);
            translate([p[0], p[1], -0.1]) cylinder(d1 = 5.2, d2 = 2.8, h = 1.4);
        }

        // Rear ventilation slots (heat dissipation)
        for (i = [0:3]) {
            translate([W/2, 16.0 + i*6.0, -0.5])
                linear_extrude(D_LID + 1.0) stadium_2d(32.0, 2.5);
        }

        // Keyhole hanging slot (upper center)
        translate([W/2, 46.0, -0.5]) cylinder(d = 7.5, h = D_LID + 1.0);
        translate([W/2 - 2.0, 46.0, -0.5]) cube([4.0, 6.0, D_LID + 1.0]);
        translate([W/2, 52.0, -0.5]) cylinder(d = 4.0, h = D_LID + 1.0);
    }
}

// Render both parts side-by-side for printing
front_body();
translate([W + 10, 0, 0]) back_lid();
