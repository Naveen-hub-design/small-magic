"""
Shared anatomical & rig proportion specification for Kaelen (Hero_ArcaneWarden)
and Arcane Warden Staff so mesh construction and armature bone placement align cleanly.

Blender Coordinate Convention (exported with glTF export_yup=True):
  +Z = Up (glTF +Y)
  -Y = Character Forward (glTF +Z)
  +X = Character Left (_L) (glTF +X)
  -X = Character Right (_R) (glTF -X)
"""

import math

HERO_HEIGHT_M = 1.72

# Core humanoid skeleton joint positions (head/tail in Blender XYZ meters)
JOINTS = {
    "Root": ((0.0, 0.0, 0.0), (0.0, 0.0, 0.16)),
    "Hips": ((0.0, 0.005, 0.90), (0.0, 0.002, 1.01)),
    "Spine": ((0.0, 0.002, 1.01), (0.0, -0.002, 1.14)),
    "Spine1": ((0.0, -0.002, 1.14), (0.0, 0.004, 1.27)),
    "Spine2": ((0.0, 0.004, 1.27), (0.0, 0.006, 1.35)),
    "Neck": ((0.0, 0.006, 1.35), (0.0, 0.002, 1.43)),
    "Head": ((0.0, 0.002, 1.43), (0.0, -0.012, 1.66)),
    "Jaw": ((0.0, -0.015, 1.47), (0.0, -0.095, 1.43)),
    "Eye_L": ((0.032, -0.072, 1.545), (0.032, -0.112, 1.545)),
    "Eye_R": ((-0.032, -0.072, 1.545), (-0.032, -0.112, 1.545)),

    # Arms in natural 28-deg A-pose
    "Clavicle_L": ((0.025, 0.002, 1.29), (0.165, 0.008, 1.305)),
    "UpperArm_L": ((0.165, 0.008, 1.305), (0.395, 0.022, 1.182)),
    "Forearm_L": ((0.395, 0.022, 1.182), (0.605, -0.018, 1.068)),
    "Hand_L": ((0.605, -0.018, 1.068), (0.680, -0.032, 1.028)),

    "Clavicle_R": ((-0.025, 0.002, 1.29), (-0.165, 0.008, 1.305)),
    "UpperArm_R": ((-0.165, 0.008, 1.305), (-0.395, 0.022, 1.182)),
    "Forearm_R": ((-0.395, 0.022, 1.182), (-0.605, -0.018, 1.068)),
    "Hand_R": ((-0.605, -0.018, 1.068), (-0.680, -0.032, 1.028)),

    # Legs (grounded stance, slightly turned out naturally)
    "Thigh_L": ((0.095, 0.004, 0.875), (0.104, -0.014, 0.485)),
    "Shin_L": ((0.104, -0.014, 0.485), (0.106, 0.014, 0.095)),
    "Foot_L": ((0.106, 0.014, 0.095), (0.110, -0.100, 0.022)),
    "Toe_L": ((0.110, -0.100, 0.022), (0.112, -0.168, 0.016)),

    "Thigh_R": ((-0.095, 0.004, 0.875), (-0.104, -0.014, 0.485)),
    "Shin_R": ((-0.104, -0.014, 0.485), (-0.106, 0.014, 0.095)),
    "Foot_R": ((-0.106, 0.014, 0.095), (-0.110, -0.100, 0.022)),
    "Toe_R": ((-0.110, -0.100, 0.022), (-0.112, -0.168, 0.016)),

    # Secondary cloth & cloak motion bones
    "RobeFront_L": ((0.095, -0.095, 0.85), (0.115, -0.118, 0.34)),
    "RobeFront_R": ((-0.095, -0.095, 0.85), (-0.115, -0.118, 0.34)),
    "RobeBack_01": ((0.0, 0.115, 0.86), (0.0, 0.145, 0.60)),
    "RobeBack_02": ((0.0, 0.145, 0.60), (0.0, 0.175, 0.30)),
    "Mantle_L": ((0.140, 0.055, 1.30), (0.215, 0.095, 1.07)),
    "Mantle_R": ((-0.140, 0.055, 1.30), (-0.215, 0.095, 1.07)),

    # Equipment & Spell Casting Sockets
    # Socket_Staff_R points up along staff shaft in hand grip orientation
    "Socket_Staff_R": ((-0.642, -0.045, 1.040), (-0.655, -0.155, 1.180)),
    "Socket_Cast_R": ((-0.688, -0.050, 1.022), (-0.750, -0.110, 1.020)),
    "Socket_Cast_L": ((0.688, -0.050, 1.022), (0.750, -0.110, 1.020)),
    "Socket_Cast_Center": ((0.0, -0.42, 1.18), (0.0, -0.62, 1.18)),
    "Socket_Back_Stow": ((0.02, 0.165, 1.16), (-0.14, 0.175, 1.46)),
    "Socket_Head_Crown": ((0.0, -0.01, 1.74), (0.0, -0.01, 1.88)),
    "Socket_Chest_Core": ((0.0, -0.138, 1.225), (0.0, -0.26, 1.225)),
}


def get_arm_axis(side):
    """Returns normalized shoulder->wrist direction, palm-down normal, and thumb-forward vector."""
    s = 1.0 if side == "L" else -1.0
    hand_start = JOINTS[f"Hand_{side}"][0]
    forearm_start = JOINTS[f"Forearm_{side}"][0]
    dx = hand_start[0] - forearm_start[0]
    dy = hand_start[1] - forearm_start[1]
    dz = hand_start[2] - forearm_start[2]
    inv = 1.0 / math.sqrt(dx * dx + dy * dy + dz * dz)
    along = (dx * inv, dy * inv, dz * inv)
    # Forward toward -Y in Blender (where thumb faces slightly forward-down)
    fwd_raw = (0.0, -1.0, 0.0)
    # palm_down ~ cross(along, fwd) adjusted per side so palm faces downward (-Z)
    down = (0.0, 0.0, -1.0)
    # Orthogonalize fwd perpendicular to along and down
    dot_da = along[0] * down[0] + along[1] * down[1] + along[2] * down[2]
    down_o = (down[0] - dot_da * along[0], down[1] - dot_da * along[1], down[2] - dot_da * along[2])
    dl = math.sqrt(sum(v * v for v in down_o))
    down_o = tuple(v / dl for v in down_o)
    # fwd_o = cross(along, down_o) scaled by side so thumb (+forward -Y) points toward -Y
    fwd_o = (
        along[1] * down_o[2] - along[2] * down_o[1],
        along[2] * down_o[0] - along[0] * down_o[2],
        along[0] * down_o[1] - along[1] * down_o[0],
    )
    if fwd_o[1] > 0:
        fwd_o = (-fwd_o[0], -fwd_o[1], -fwd_o[2])
    return along, fwd_o, down_o


def build_finger_chain_positions(side):
    """Computes exact 3-segment knuckle/joint positions for Thumb + Index/Middle/Ring/Pinky."""
    along, fwd, down = get_arm_axis(side)
    wrist = JOINTS[f"Hand_{side}"][0]

    def pt(a, f, d):
        return (
            wrist[0] + along[0] * a + fwd[0] * f + down[0] * d,
            wrist[1] + along[1] * a + fwd[1] * f + down[1] * d,
            wrist[2] + along[2] * a + fwd[2] * f + down[2] * d,
        )

    specs = {
        "Thumb": [
            pt(0.022, 0.022, 0.006),
            pt(0.048, 0.038, 0.014),
            pt(0.072, 0.046, 0.022),
            pt(0.092, 0.048, 0.028),
        ],
        "Index": [
            pt(0.074, 0.024, 0.000),
            pt(0.104, 0.026, 0.005),
            pt(0.126, 0.026, 0.012),
            pt(0.144, 0.025, 0.019),
        ],
        "Middle": [
            pt(0.077, 0.007, -0.002),
            pt(0.110, 0.007, 0.003),
            pt(0.135, 0.007, 0.011),
            pt(0.155, 0.006, 0.019),
        ],
        "Ring": [
            pt(0.074, -0.011, 0.000),
            pt(0.105, -0.012, 0.006),
            pt(0.127, -0.012, 0.014),
            pt(0.145, -0.013, 0.022),
        ],
        "Pinky": [
            pt(0.068, -0.027, 0.003),
            pt(0.092, -0.030, 0.009),
            pt(0.110, -0.031, 0.017),
            pt(0.124, -0.032, 0.024),
        ],
    }

    chains = {}
    for fname, pts in specs.items():
        seg_count = 2 if fname == "Thumb" else 3
        for idx in range(seg_count):
            bname = f"{fname}_0{idx + 1}_{side}"
            chains[bname] = (pts[idx], pts[idx + 1])
    return chains


# Populate all finger joints automatically into JOINTS
for _side in ("L", "R"):
    JOINTS.update(build_finger_chain_positions(_side))
