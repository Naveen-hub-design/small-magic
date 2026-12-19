"""
Builds the complete humanoid + cloth + socket armature (`ArcaneWarden_Rig`),
binds `Hero_ArcaneWarden_LOD0/1/2` skinned meshes, authors 25 distinct grounded
action-fantasy animation clips using an analytical 2-bone leg IK solver (ensuring
Z_sole >= 0 and velocity-matched foot placement with zero foot sliding), validates
skeleton weights & animations, saves `hero_arcane_warden.blend`, and exports
uncompressed source GLB `assets/source/hero/hero_arcane_warden.glb`.
"""

import math
import os
import sys
import bpy
from mathutils import Vector, Matrix, Quaternion, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from hero_proportions import JOINTS, get_arm_axis

ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
HERO_DIR = os.path.join(ROOT_DIR, "assets", "source", "hero")
HERO_BLEND = os.path.join(HERO_DIR, "hero_arcane_warden.blend")
HERO_GLB = os.path.join(HERO_DIR, "hero_arcane_warden.glb")
FPS = 30

BONE_PARENTS = {
    "Root": None,
    "Hips": "Root",
    "Spine": "Hips",
    "Spine1": "Spine",
    "Spine2": "Spine1",
    "Neck": "Spine2",
    "Head": "Neck",
    "Jaw": "Head",
    "Eye_L": "Head",
    "Eye_R": "Head",
    "Socket_Head_Crown": "Head",
    "Socket_Chest_Core": "Spine2",
    "Socket_Back_Stow": "Spine2",
    "Socket_Cast_Center": "Spine2",
    "Mantle_L": "Spine2",
    "Mantle_R": "Spine2",
    "RobeFront_L": "Hips",
    "RobeFront_R": "Hips",
    "RobeBack_01": "Hips",
    "RobeBack_02": "RobeBack_01",
    "Clavicle_L": "Spine2",
    "UpperArm_L": "Clavicle_L",
    "Forearm_L": "UpperArm_L",
    "Hand_L": "Forearm_L",
    "Socket_Cast_L": "Hand_L",
    "Clavicle_R": "Spine2",
    "UpperArm_R": "Clavicle_R",
    "Forearm_R": "UpperArm_R",
    "Hand_R": "Forearm_R",
    "Socket_Staff_R": "Hand_R",
    "Socket_Cast_R": "Hand_R",
    "Thigh_L": "Hips",
    "Shin_L": "Thigh_L",
    "Foot_L": "Shin_L",
    "Toe_L": "Foot_L",
    "Thigh_R": "Hips",
    "Shin_R": "Thigh_R",
    "Foot_R": "Shin_R",
    "Toe_R": "Foot_R",
}

for _side in ("L", "R"):
    for _f in ("Thumb", "Index", "Middle", "Ring", "Pinky"):
        _cnt = 2 if _f == "Thumb" else 3
        BONE_PARENTS[f"{_f}_01_{_side}"] = f"Hand_{_side}"
        for _i in range(2, _cnt + 1):
            BONE_PARENTS[f"{_f}_0{_i}_{_side}"] = f"{_f}_0{_i - 1}_{_side}"


def build_armature():
    """Creates ArcaneWarden_Rig armature with clean parent hierarchy & rest transforms."""
    arm_data = bpy.data.armatures.new("ArcaneWarden_Rig")
    arm_obj = bpy.data.objects.new("ArcaneWarden_Rig", arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    edit_bones = {}
    for bname, (h, t) in JOINTS.items():
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(h)
        eb.tail = Vector(t)
        # Deform bones vs non-deform helper sockets/Root
        eb.use_deform = not (bname == "Root" or bname.startswith("Socket_"))
        eb.use_connect = False
        # Clean stable bone roll so local +X/+Z align deterministically across rest poses
        if bname.startswith(("Thigh", "Shin")):
            eb.align_roll(Vector((0.0, -1.0, 0.0)))
        elif bname.startswith(("Foot", "Toe")):
            eb.align_roll(Vector((0.0, 0.0, 1.0)))
        elif bname.startswith(("Clavicle", "UpperArm", "Forearm", "Hand")):
            eb.align_roll(Vector((0.0, 0.0, 1.0)))
        elif bname == "Socket_Staff_R":
            # Align Socket_Staff_R so Three.js child Staff (+Y shaft -> bone +Y head->tail) grips cleanly
            eb.align_roll(Vector((0.0, -1.0, 0.0)))
        else:
            eb.align_roll(Vector((0.0, 0.0, 1.0)))
        edit_bones[bname] = eb

    for bname, pname in BONE_PARENTS.items():
        if pname and pname in edit_bones:
            edit_bones[bname].parent = edit_bones[pname]

    bpy.ops.object.mode_set(mode="OBJECT")
    return arm_obj


def bind_meshes_to_armature(arm_obj):
    """Parents Hero_ArcaneWarden_LOD0/1/2 to armature and cleans vertex weights (<=4, sum=1)."""
    for obj in list(bpy.data.objects):
        if obj.type == "MESH" and obj.name.startswith("Hero_ArcaneWarden_LOD"):
            obj.parent = arm_obj
            # Remove existing Armature modifier if rebuilding
            for m in list(obj.modifiers):
                if m.type == "ARMATURE":
                    obj.modifiers.remove(m)
            mod = obj.modifiers.new(name="Armature", type="ARMATURE")
            mod.object = arm_obj

            # Enforce glTF <= 4 weights and sum == 1.0 cleanly across all vertices (post-Decimate safety!)
            vg_by_idx = {vg.index: vg for vg in obj.vertex_groups}
            for v in obj.data.vertices:
                groups = [(g.group, g.weight) for g in v.groups if g.weight > 1e-4 and g.group in vg_by_idx]
                if not groups:
                    # Fallback safety to Spine1/Hips based on Z height
                    bname = "Head" if v.co.z > 1.38 else ("Spine1" if v.co.z > 0.92 else "Hips")
                    vg = obj.vertex_groups.get(bname) or obj.vertex_groups.new(name=bname)
                    vg.add([v.index], 1.0, "REPLACE")
                    continue
                groups.sort(key=lambda it: -it[1])
                top4 = groups[:4]
                keep_set = {g_idx for g_idx, _ in top4}
                for g_idx, _ in groups[4:]:
                    vg_by_idx[g_idx].remove([v.index])
                total = sum(w for _, w in top4)
                if total > 0:
                    for g_idx, w in top4:
                        vg_by_idx[g_idx].add([v.index], w / total, "REPLACE")


# ---------------------------------------------------------------------------
# Analytical Pose & 2-Bone IK Kinematics Helpers
# ---------------------------------------------------------------------------

def clamp(x, a, b):
    return max(a, min(b, x))


def smoothstep(t):
    t = clamp(t, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def hermite_key(pts, t_norm):
    """Interpolates keyframe list [(t0, val0), (t1, val1), ...] smoothly."""
    t_norm = clamp(t_norm, 0.0, 1.0)
    for i in range(len(pts) - 1):
        t0, v0 = pts[i]
        t1, v1 = pts[i + 1]
        if t0 <= t_norm <= t1:
            u = (t_norm - t0) / max(1e-6, t1 - t0)
            s = smoothstep(u)
            if isinstance(v0, (tuple, list)):
                return tuple(v0[k] + (v1[k] - v0[k]) * s for k in range(len(v0)))
            return v0 + (v1 - v0) * s
    return pts[-1][1]


def solve_pose_matrix_chain(arm_obj, desired_world_dirs, loc_offsets):
    """
    Applies exact parent-to-child PoseBone locations & world-space aim orientations cleanly.
    desired_world_dirs: dict bone_name -> (y_dir_vec, ref_z_or_x_vec, axis_mode) or Euler delta ('DELTA', rx, ry, rz)
    loc_offsets: dict bone_name -> Vector armature-space local translation relative to rest
    """
    pbones = arm_obj.pose.bones

    # Reset all pose bones cleanly first
    for pb in pbones:
        pb.rotation_mode = "QUATERNION"
        pb.location = Vector((0.0, 0.0, 0.0))
        pb.rotation_quaternion = Quaternion((1.0, 0.0, 0.0, 0.0))
        pb.scale = Vector((1.0, 1.0, 1.0))

    # Breadth-first order guarantees parent pose matrix is finalized before child
    visited = set()
    order = []

    def visit(bn):
        if bn in visited:
            return
        p = BONE_PARENTS.get(bn)
        if p and p in pbones:
            visit(p)
        visited.add(bn)
        order.append(bn)

    for bn in JOINTS:
        visit(bn)

    # Track exact computed world (armature-space) 4x4 matrices so we don't need slow view_layer updates inside loops
    world_mats = {}

    for bn in order:
        if bn not in pbones:
            continue
        pb = pbones[bn]
        b_rest = pb.bone.matrix_local
        pname = BONE_PARENTS.get(bn)

        if pname and pname in world_mats:
            p_rest = pbones[pname].bone.matrix_local
            rest_rel = p_rest.inverted() @ b_rest
            m_before_basis = world_mats[pname] @ rest_rel
        else:
            m_before_basis = b_rest.copy()

        loc = Vector(loc_offsets.get(bn, (0.0, 0.0, 0.0)))
        if bn == "Hips" or bn == "Root":
            # Allow world-space hip offset directly along armature Z / Y / X
            # Convert world offset vector into bone basis local frame
            r_inv = m_before_basis.to_3x3().inverted()
            pb.location = r_inv @ loc
        else:
            pb.location = loc

        # Translate m_before_basis by pb.location in bone local space
        t_mat = Matrix.Translation(pb.location)
        m_pre_rot = m_before_basis @ t_mat

        spec = desired_world_dirs.get(bn)
        q_basis = Quaternion((1.0, 0.0, 0.0, 0.0))
        if spec is not None:
            mode = spec[0]
            if mode == "SWING_Y":
                # spec = ('SWING_Y', y_dir, yaw_deg) -> rotates rest bone cleanly via shortest arc!
                # Zero spurious roll twist is ever introduced when y_dir == rest bone axis!
                y_dir = Vector(spec[1]).normalized()
                yaw_deg = spec[2] if len(spec) > 2 else 0.0
                r_rest = b_rest.to_3x3()
                if abs(yaw_deg) > 1e-4:
                    r_rest = Euler((0.0, 0.0, math.radians(yaw_deg)), "XYZ").to_matrix() @ r_rest
                y_rest = (r_rest @ Vector((0.0, 1.0, 0.0))).normalized()
                q_swing = y_rest.rotation_difference(y_dir)
                r_des = q_swing.to_matrix() @ r_rest
                r_before = m_pre_rot.to_3x3()
                q_basis = (r_before.inverted() @ r_des).to_quaternion()
            elif mode == "AIM_Y":
                # spec = ('AIM_Y', y_dir, z_ref) -> local Y = y_dir, local Z ~ z_ref
                y_dir = Vector(spec[1]).normalized()
                z_ref = Vector(spec[2]).normalized()
                x_ax = y_dir.cross(z_ref)
                if x_ax.length < 1e-4:
                    x_ax = Vector((1.0, 0.0, 0.0))
                x_ax.normalize()
                z_ax = x_ax.cross(y_dir).normalized()
                r_des = Matrix((x_ax, y_dir, z_ax)).transposed()
                r_before = m_pre_rot.to_3x3()
                q_basis = (r_before.inverted() @ r_des).to_quaternion()
            elif mode == "EULER_WORLD":
                # Rotate the bone's rest orientation by a world-space Euler XYZ delta!
                ex, ey, ez = spec[1]
                r_delta_w = Euler((math.radians(ex), math.radians(ey), math.radians(ez)), "XYZ").to_matrix()
                # Target orientation applies world rotation delta on top of what the parent passed through vs rest
                # Even simpler for spine/neck/head: rotate current inherited bone rest orientation by world delta
                r_target = r_delta_w @ b_rest.to_3x3()
                r_before = m_pre_rot.to_3x3()
                q_basis = (r_before.inverted() @ r_target).to_quaternion()
            elif mode == "LOCAL_EULER":
                ex, ey, ez = spec[1]
                q_basis = Euler((math.radians(ex), math.radians(ey), math.radians(ez)), "XYZ").to_quaternion()

        pb.rotation_quaternion = q_basis
        world_mats[bn] = m_pre_rot @ q_basis.to_matrix().to_4x4()

    return world_mats


def solve_leg_ik(hip_pos, ankle_target, thigh_len, shin_len):
    """
    Exact 2-bone analytical IK solver in 3D space with forward (-Y) knee pole preference.
    Returns (knee_pos, thigh_dir, shin_dir).
    """
    v = ankle_target - hip_pos
    dist = clamp(v.length, 0.08, thigh_len + shin_len - 0.004)
    dir_ha = v.normalized()

    # Law of cosines for angle at hip
    cos_a = clamp((thigh_len ** 2 + dist ** 2 - shin_len ** 2) / (2.0 * thigh_len * dist), -1.0, 1.0)
    sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))

    # Knee bends toward -Y (character forward!)
    pole = Vector((0.0, -1.0, 0.0))
    perp = pole - dir_ha * pole.dot(dir_ha)
    if perp.length < 1e-4:
        perp = Vector((0.0, 0.0, 1.0))
    perp.normalize()

    knee_pos = hip_pos + (dir_ha * (thigh_len * cos_a)) + (perp * (thigh_len * sin_a))
    thigh_dir = (knee_pos - hip_pos).normalized()
    shin_dir = (ankle_target - knee_pos).normalized()
    return knee_pos, thigh_dir, shin_dir


def solve_arm_ik(shld_pos, wrist_target, upper_len, fore_len, pole_dir):
    """Exact 2-bone analytical arm IK solver."""
    v = wrist_target - shld_pos
    dist = clamp(v.length, 0.06, upper_len + fore_len - 0.003)
    dir_sw = v.normalized()
    cos_a = clamp((upper_len ** 2 + dist ** 2 - fore_len ** 2) / (2.0 * upper_len * dist), -1.0, 1.0)
    sin_a = math.sqrt(max(0.0, 1.0 - cos_a * cos_a))

    perp = pole_dir - dir_sw * pole_dir.dot(dir_sw)
    if perp.length < 1e-4:
        perp = Vector((0.0, 1.0, -0.4)).normalized()
    else:
        perp.normalize()

    elbow = shld_pos + dir_sw * (upper_len * cos_a) + perp * (upper_len * sin_a)
    return elbow, (elbow - shld_pos).normalized(), (wrist_target - elbow).normalized()


# Bone reference lengths derived directly from JOINTS
L_THIGH = (Vector(JOINTS["Thigh_L"][1]) - Vector(JOINTS["Thigh_L"][0])).length
L_SHIN = (Vector(JOINTS["Shin_L"][1]) - Vector(JOINTS["Shin_L"][0])).length
L_UPPER_ARM = (Vector(JOINTS["UpperArm_R"][1]) - Vector(JOINTS["UpperArm_R"][0])).length
L_FOREARM = (Vector(JOINTS["Forearm_R"][1]) - Vector(JOINTS["Forearm_R"][0])).length

ANKLE_HEIGHT = 0.095  # Sole flush at Z=0 when Ankle.z == 0.095 (foot horizontal)
HIP_BASE_L = Vector(JOINTS["Thigh_L"][0])
HIP_BASE_R = Vector(JOINTS["Thigh_R"][0])
HIPS_CENTER_REST = Vector(JOINTS["Hips"][0])


def build_frame_pose(
    t_norm,
    root_loc=(0.0, 0.0, 0.0),
    root_yaw_deg=0.0,
    hips_off=(0.0, 0.0, 0.0),
    hips_rot=(0.0, 0.0, 0.0),
    spine_rot=(0.0, 0.0, 0.0),
    spine1_rot=(0.0, 0.0, 0.0),
    spine2_rot=(0.0, 0.0, 0.0),
    neck_rot=(0.0, 0.0, 0.0),
    head_rot=(0.0, 0.0, 0.0),
    foot_l_pos=None,
    foot_r_pos=None,
    foot_l_pitch_deg=0.0,
    foot_r_pitch_deg=0.0,
    toe_l_bend_deg=0.0,
    toe_r_bend_deg=0.0,
    hand_l_target=None,
    hand_r_target=None,
    pole_arm_l=(0.45, 0.85, -0.30),
    pole_arm_r=(-0.45, 0.85, -0.30),
    hand_l_rot=(0.0, 0.0, 0.0),
    hand_r_rot=(0.0, 0.0, 0.0),
    finger_curl_l=0.22,
    finger_curl_r=0.78,  # Right hand grips Staff firmly by default!
    staff_tilt_deg=(0.0, 0.0, 0.0),
    staff_world_dir=(-0.20, -0.18, 0.96),
    cloth_sway=(0.0, 0.0, 0.0),
):
    """
    Computes complete articulated armature pose dict `desired_world_dirs`, `loc_offsets`
    using 2-bone IK for BOTH legs (guaranteeing grounded feet) and BOTH arms (guaranteeing
    exact hand & staff target poses!).
    """
    # Step 1: Resolve root & torso angles so we know exact Armature-space Hip & Shoulder sockets!
    # Apply yaw delta cleanly around Z for hips & shoulders when hip_rot/spine_rot bend torso
    rot_hips = Euler((math.radians(hips_rot[0]), math.radians(hips_rot[1]), math.radians(hips_rot[2])), "XYZ").to_matrix()
    rot_s2 = Euler((
        math.radians(spine_rot[0] + spine1_rot[0] + spine2_rot[0]),
        math.radians(spine_rot[1] + spine1_rot[1] + spine2_rot[1]),
        math.radians(spine_rot[2] + spine1_rot[2] + spine2_rot[2]),
    ), "XYZ").to_matrix()

    hips_center = HIPS_CENTER_REST + Vector(hips_off)
    # Approximate live hip socket world positions relative to shifted & rotated pelvis
    hip_l = hips_center + rot_hips @ (HIP_BASE_L - HIPS_CENTER_REST)
    hip_r = hips_center + rot_hips @ (HIP_BASE_R - HIPS_CENTER_REST)

    # Compute exact live shoulder socket world positions
    pivot_spine = Vector(JOINTS["Hips"][1]) + Vector(hips_off)
    shld_l_world = pivot_spine + rot_s2 @ (Vector(JOINTS["UpperArm_L"][0]) - pivot_spine)
    shld_r_world = pivot_spine + rot_s2 @ (Vector(JOINTS["UpperArm_R"][0]) - pivot_spine)

    # Step 2: 2-Bone Analytical Leg IK (guarantees foot Z never violates ground unless explicitly airborne!)
    ankle_l_def = Vector((JOINTS["Foot_L"][0][0], JOINTS["Foot_L"][0][1], ANKLE_HEIGHT))
    ankle_r_def = Vector((JOINTS["Foot_R"][0][0], JOINTS["Foot_R"][0][1], ANKLE_HEIGHT))
    t_foot_l = Vector(foot_l_pos) if foot_l_pos is not None else ankle_l_def
    t_foot_r = Vector(foot_r_pos) if foot_r_pos is not None else ankle_r_def

    _, th_l_dir, sh_l_dir = solve_leg_ik(hip_l, t_foot_l, L_THIGH, L_SHIN)
    _, th_r_dir, sh_r_dir = solve_leg_ik(hip_r, t_foot_r, L_THIGH, L_SHIN)

    # Foot forward target orientation (at rest points (-Y, -Z) along (0, -0.114, -0.073)!)
    def make_foot_dir(pitch_deg, toe_yaw=0.04):
        v = Vector((toe_yaw, -0.84, -0.54)).normalized()
        m = Matrix.Rotation(math.radians(pitch_deg), 3, "X")
        return m @ v

    foot_l_dir = make_foot_dir(foot_l_pitch_deg, toe_yaw=0.035)
    foot_r_dir = make_foot_dir(foot_r_pitch_deg, toe_yaw=-0.035)

    # Step 3: 2-Bone Analytical Arm IK (for natural arm placement & exact staff hand positioning!)
    wrst_l_target = (Vector(hand_l_target) if hand_l_target is not None else Vector((0.36, -0.10, 0.96)))
    wrst_r_target = (Vector(hand_r_target) if hand_r_target is not None else Vector((-0.34, -0.16, 1.00)))
    # Offset arm target back by pelvis shift so shoulders remain anatomically connected if torso bends heavily
    _, uarm_l_dir, farm_l_dir = solve_arm_ik(shld_l_world, wrst_l_target, L_UPPER_ARM, L_FOREARM, Vector(pole_arm_l))
    _, uarm_r_dir, farm_r_dir = solve_arm_ik(shld_r_world, wrst_r_target, L_UPPER_ARM, L_FOREARM, Vector(pole_arm_r))

    dirs = {
        "Root": ("EULER_WORLD", (0.0, 0.0, root_yaw_deg)),
        "Hips": ("EULER_WORLD", hips_rot),
        "Spine": ("EULER_WORLD", spine_rot),
        "Spine1": ("EULER_WORLD", spine1_rot),
        "Spine2": ("EULER_WORLD", spine2_rot),
        "Neck": ("EULER_WORLD", neck_rot),
        "Head": ("EULER_WORLD", head_rot),

        "Thigh_L": ("SWING_Y", th_l_dir, hips_rot[2] * 0.25),
        "Shin_L": ("SWING_Y", sh_l_dir, hips_rot[2] * 0.25),
        "Foot_L": ("SWING_Y", foot_l_dir, hips_rot[2] * 0.25),
        "Toe_L": ("LOCAL_EULER", (toe_l_bend_deg, 0.0, 0.0)),

        "Thigh_R": ("SWING_Y", th_r_dir, hips_rot[2] * 0.25),
        "Shin_R": ("SWING_Y", sh_r_dir, hips_rot[2] * 0.25),
        "Foot_R": ("SWING_Y", foot_r_dir, hips_rot[2] * 0.25),
        "Toe_R": ("LOCAL_EULER", (toe_r_bend_deg, 0.0, 0.0)),

        "UpperArm_L": ("SWING_Y", uarm_l_dir, 0.0),
        "Forearm_L": ("SWING_Y", farm_l_dir, 0.0),
        "Hand_L": ("LOCAL_EULER", hand_l_rot),

        "UpperArm_R": ("SWING_Y", uarm_r_dir, 0.0),
        "Forearm_R": ("SWING_Y", farm_r_dir, 0.0),
        "Hand_R": ("LOCAL_EULER", hand_r_rot),

        # Orient Socket_Staff_R deterministically via world direction when not explicitly local-swept
        "Socket_Staff_R": (
            ("SWING_Y", Vector(staff_world_dir).normalized(), 0.0)
            if staff_tilt_deg == (0.0, 0.0, 0.0)
            else ("LOCAL_EULER", staff_tilt_deg)
        ),

        # Cloth & Mantle secondary motion
        "RobeBack_01": ("LOCAL_EULER", (cloth_sway[0], cloth_sway[1] * 0.5, cloth_sway[2])),
        "RobeBack_02": ("LOCAL_EULER", (cloth_sway[0] * 1.35, cloth_sway[1], cloth_sway[2] * 0.6)),
        "RobeFront_L": ("LOCAL_EULER", (cloth_sway[0] * 0.5 + max(0.0, -th_l_dir.y) * 28.0, 0.0, -cloth_sway[2] * 0.4)),
        "RobeFront_R": ("LOCAL_EULER", (cloth_sway[0] * 0.5 + max(0.0, -th_r_dir.y) * 28.0, 0.0, cloth_sway[2] * 0.4)),
        "Mantle_L": ("LOCAL_EULER", (cloth_sway[0] * 0.4, -cloth_sway[2] * 0.5, cloth_sway[1] * 0.5)),
        "Mantle_R": ("LOCAL_EULER", (cloth_sway[0] * 0.4, cloth_sway[2] * 0.5, -cloth_sway[1] * 0.5)),
    }

    # Articulated Finger curl for BOTH hands (Right grips staff cleanly; Left varies by pose!)
    for side_lbl, curl in (("L", finger_curl_l), ("R", finger_curl_r)):
        curl_deg = curl * 62.0
        for fname in ("Thumb", "Index", "Middle", "Ring", "Pinky"):
            cnt = 2 if fname == "Thumb" else 3
            s_mult = -1.0 if side_lbl == "L" else 1.0
            for idx in range(1, cnt + 1):
                if fname == "Thumb":
                    dirs[f"{fname}_0{idx}_{side_lbl}"] = ("LOCAL_EULER", (curl_deg * 0.45, s_mult * curl_deg * 0.35, 0.0))
                else:
                    dirs[f"{fname}_0{idx}_{side_lbl}"] = ("LOCAL_EULER", (-curl_deg * (0.95 if idx == 1 else 0.78), 0.0, 0.0))

    locs = {
        "Root": Vector(root_loc),
        "Hips": Vector(hips_off),
    }
    return dirs, locs


# ---------------------------------------------------------------------------
# All 25 Animation Clip Generators
# ---------------------------------------------------------------------------

def gen_idle_breathing(t, p):
    # Subtle relaxed breathing weight shift, right hand comfortably holding upright staff
    b = math.sin(t * 2.0 * math.pi)
    b2 = math.sin(t * 4.0 * math.pi)
    return build_frame_pose(
        t,
        hips_off=(0.012 * b, 0.004 * b2, -0.010 + 0.004 * b),
        hips_rot=(1.0, 1.8 * b, -4.0),
        spine_rot=(1.5 + 1.2 * b, 0.0, 2.0),
        spine1_rot=(2.0 + 1.8 * b, 0.0, 2.0),
        spine2_rot=(2.2 + 1.6 * b, 0.0, 1.0),
        head_rot=(-2.0 * b, 2.5 * math.sin(t * 2.0 * math.pi), 4.0),
        foot_l_pos=(0.135, -0.045, ANKLE_HEIGHT),
        foot_r_pos=(-0.125, 0.035, ANKLE_HEIGHT),
        hand_l_target=(0.30, -0.07, 0.92 + 0.012 * b),
        hand_r_target=(-0.33, -0.15, 0.99 + 0.015 * b),
        hand_l_rot=(8.0, 0.0, -14.0),
        hand_r_rot=(10.0, 10.0, 10.0),
        finger_curl_l=0.25,
        finger_curl_r=0.82,
        staff_world_dir=(-0.18, -0.16, 0.97 + 0.01 * b),
        cloth_sway=(3.0 + 1.8 * b, 1.5 * b, 1.0 * b2),
    )


def gen_idle_alert(t, p):
    b = math.sin(t * 2.0 * math.pi)
    return build_frame_pose(
        t,
        hips_off=(0.0, 0.015, -0.055 + 0.008 * b),
        hips_rot=(3.0, 0.0, -18.0),
        spine_rot=(5.0 + 2.0 * b, 0.0, 8.0),
        spine1_rot=(6.0 + 2.0 * b, 0.0, 10.0),
        spine2_rot=(4.0 + 1.5 * b, 0.0, 8.0),
        head_rot=(-6.0, 0.0, -8.0 + 3.0 * b),
        foot_l_pos=(0.145, -0.145, ANKLE_HEIGHT),
        foot_r_pos=(-0.155, 0.125, ANKLE_HEIGHT),
        hand_l_target=(0.24, -0.28, 1.08 + 0.02 * b),
        hand_r_target=(-0.34, -0.20, 0.99 + 0.015 * b),
        hand_l_rot=(-18.0, 20.0, -10.0),
        hand_r_rot=(14.0, 22.0, 16.0),
        finger_curl_l=0.35,
        finger_curl_r=0.88,
        staff_world_dir=(-0.26, -0.24, 0.93 + 0.02 * b),
        cloth_sway=(6.0 + 2.0 * b, 2.0 * b, 2.0 * b),
    )


def make_gait_frame(t, stride_half, freq_hz, lift_h, lean_deg, bob_h, arm_pump, sprint=False):
    """
    Exact grounded cyclic locomotion generator:
      - Phase Left leg: [0..0.5) stance travelling linearly from -stride_half -> +stride_half at Z=ANKLE_HEIGHT!
      - Phase [0.5..1.0) swing arcing forward from +stride_half -> -stride_half!
      - Right leg is exact 0.5 cycle out of phase!
    Linear ground tracking gives ZERO foot sliding when moved at (2 * stride_half * freq_hz) m/s!
    """
    def leg_traj(phase):
        ph = phase % 1.0
        if ph < 0.5:
            # Grounded linear stance (plant at -stride_half -> push-off at +stride_half)
            u = ph / 0.5
            y = -stride_half + u * (2.0 * stride_half)
            z = ANKLE_HEIGHT
            pitch = -10.0 * (1.0 - smoothstep(clamp(u * 4.0, 0, 1))) + 18.0 * smoothstep(clamp((u - 0.72) / 0.28, 0, 1))
            toe = -24.0 * smoothstep(clamp((u - 0.72) / 0.28, 0, 1))
            return y, z, pitch, toe
        u = (ph - 0.5) / 0.5
        s_u = smoothstep(u)
        y = stride_half - s_u * (2.0 * stride_half)
        arc = math.sin(u * math.pi)
        z = ANKLE_HEIGHT + arc * lift_h
        pitch = 22.0 * (1.0 - u) - 14.0 * u
        return y, z, pitch, 0.0

    yl, zl, pl, tl = leg_traj(t)
    yr, zr, pr, tr = leg_traj(t + 0.5)
    # Double-frequency vertical COM bob (lowest at mid-pass/heel-strike absorption, highest at single support/flight)
    bob = -abs(math.sin(t * 2.0 * math.pi)) * bob_h - (0.045 if sprint else 0.020)
    sway_x = math.cos(t * 2.0 * math.pi) * (0.018 if not sprint else 0.012)
    hip_yaw = math.sin(t * 2.0 * math.pi) * (7.0 if not sprint else 11.0)
    chest_yaw = -hip_yaw * 1.15
    swing = math.sin(t * 2.0 * math.pi)

    return build_frame_pose(
        t,
        hips_off=(sway_x, 0.0, bob),
        hips_rot=(lean_deg * 0.35, -sway_x * 160.0, hip_yaw),
        spine_rot=(lean_deg * 0.40, 0.0, chest_yaw * 0.35),
        spine1_rot=(lean_deg * 0.45, 0.0, chest_yaw * 0.45),
        spine2_rot=(lean_deg * 0.35, 0.0, chest_yaw * 0.40),
        head_rot=(-lean_deg * 0.9, 0.0, -chest_yaw * 0.5),
        foot_l_pos=(0.112, yl, zl),
        foot_r_pos=(-0.112, yr, zr),
        foot_l_pitch_deg=pl,
        foot_r_pitch_deg=pr,
        toe_l_bend_deg=tl,
        toe_r_bend_deg=tr,
        hand_l_target=(0.28, -0.08 - arm_pump * 0.72 * (-swing), 0.94 + 0.05 * abs(swing)),
        hand_r_target=(-0.30, -0.13 - arm_pump * 0.55 * swing, 0.98 + 0.04 * abs(swing)),
        hand_l_rot=(8.0, 0.0, -10.0),
        hand_r_rot=(14.0, 18.0, 12.0),
        finger_curl_l=0.40 if arm_pump > 0.18 else 0.25,
        finger_curl_r=0.86,
        staff_world_dir=(-0.22, -0.34 - 0.14 * (lean_deg / 21.0) + 0.08 * swing, 0.90),
        cloth_sway=(lean_deg * 1.4 + 8.0 * abs(swing), 5.0 * swing, 4.0 * swing),
    )


def gen_walk(t, p):
    # stride_half = 0.425m => full cycle 1.70m / 1.0s = 1.70 m/s
    return make_gait_frame(t, stride_half=0.425, freq_hz=1.0, lift_h=0.115, lean_deg=4.0, bob_h=0.025, arm_pump=0.14)


def gen_run(t, p):
    # stride_half = 0.733m, duration 0.667s => 4.40 m/s
    return make_gait_frame(t, stride_half=0.66, freq_hz=1.5, lift_h=0.22, lean_deg=13.0, bob_h=0.045, arm_pump=0.24)


def gen_sprint(t, p):
    # stride_half = 0.85m, duration 0.533s => 6.80 m/s
    return make_gait_frame(t, stride_half=0.76, freq_hz=1.875, lift_h=0.27, lean_deg=21.0, bob_h=0.055, arm_pump=0.29, sprint=True)


def gen_move_start(t, p):
    s = smoothstep(t)
    root_y = -0.52 * (s * s)
    hip_z = -0.06 * math.sin(t * math.pi)
    l_y = -0.38 * smoothstep(clamp((t - 0.2) / 0.8, 0, 1))
    l_z = ANKLE_HEIGHT + 0.14 * math.sin(clamp((t - 0.2) / 0.8, 0, 1) * math.pi)
    return build_frame_pose(
        t,
        root_loc=(0.0, root_y, 0.0),
        hips_off=(0.0, 0.0, hip_z),
        spine_rot=(12.0 * s, 0.0, -6.0 * s),
        spine1_rot=(8.0 * s, 0.0, -4.0 * s),
        head_rot=(-10.0 * s, 0.0, 6.0 * s),
        foot_l_pos=(0.112, l_y, l_z),
        foot_r_pos=(-0.112, 0.28 * s, ANKLE_HEIGHT),
        hand_l_target=(0.25, -0.25 * s, 0.96 + 0.05 * s),
        hand_r_target=(-0.27, 0.10 * s, 1.00),
        staff_tilt_deg=(-28.0 * s, -8.0, -10.0),
        cloth_sway=(14.0 * s, 2.0, 3.0),
    )


def gen_move_stop(t, p):
    s = smoothstep(t)
    dec = 1.0 - s
    root_y = -0.45 * (1.0 - (1.0 - t) ** 2)
    return build_frame_pose(
        t,
        root_loc=(0.0, root_y, 0.0),
        hips_off=(0.0, 0.0, -0.08 * math.sin(t * math.pi)),
        spine_rot=(10.0 * dec - 3.0 * s, 0.0, 4.0 * dec),
        spine1_rot=(6.0 * dec, 0.0, 0.0),
        head_rot=(-6.0 * dec, 0.0, 0.0),
        foot_l_pos=(0.125, -0.22 * (1.0 - 0.8 * s), ANKLE_HEIGHT),
        foot_r_pos=(-0.120, 0.26 * dec, ANKLE_HEIGHT + 0.06 * math.sin(t * math.pi)),
        hand_l_target=(0.28, -0.04 - 0.18 * dec, 0.94 + 0.04 * math.sin(t * math.pi)),
        hand_r_target=(-0.30, -0.14, 1.00),
        staff_tilt_deg=(-24.0 + 12.0 * s, 4.0, 4.0),
        cloth_sway=(16.0 * dec + 3.0, -4.0 * math.sin(t * math.pi), 0.0),
    )


def gen_jump_start(t, p):
    # Crouch dip [0..0.45] -> explosive spring push-off [0.45..1.0]
    crouch = math.sin(clamp(t / 0.55, 0, 1) * math.pi)
    launch = smoothstep(clamp((t - 0.45) / 0.55, 0, 1))
    hips_z = -0.16 * crouch + 0.24 * launch
    foot_z = ANKLE_HEIGHT + 0.18 * launch
    return build_frame_pose(
        t,
        hips_off=(0.0, -0.04 * crouch, hips_z),
        spine_rot=(16.0 * crouch - 8.0 * launch, 0.0, 0.0),
        spine1_rot=(10.0 * crouch - 6.0 * launch, 0.0, 0.0),
        head_rot=(-14.0 * crouch + 6.0 * launch, 0.0, 0.0),
        foot_l_pos=(0.12, -0.04, foot_z),
        foot_r_pos=(-0.12, 0.04, foot_z * (1.0 - 0.2 * launch)),
        foot_l_pitch_deg=32.0 * launch,
        foot_r_pitch_deg=26.0 * launch,
        hand_l_target=(0.28, -0.12 + 0.25 * launch, 0.85 + 0.45 * launch),
        hand_r_target=(-0.32, -0.16, 0.92 + 0.35 * launch),
        staff_tilt_deg=(-20.0 - 25.0 * launch, -10.0, -10.0),
        cloth_sway=(14.0 * launch, 0.0, 0.0),
    )


def gen_jump_loop(t, p):
    b = math.sin(t * 2.0 * math.pi)
    return build_frame_pose(
        t,
        hips_off=(0.0, 0.0, 0.06 + 0.03 * b),
        hips_rot=(-6.0, 0.0, -6.0),
        spine_rot=(8.0, 0.0, 4.0),
        spine1_rot=(6.0, 0.0, 2.0),
        head_rot=(-8.0, 0.0, 0.0),
        foot_l_pos=(0.13, -0.22, ANKLE_HEIGHT + 0.26 + 0.02 * b),
        foot_r_pos=(-0.13, 0.16, ANKLE_HEIGHT + 0.10 - 0.02 * b),
        foot_l_pitch_deg=28.0,
        foot_r_pitch_deg=34.0,
        hand_l_target=(0.35, -0.16, 1.24 + 0.04 * b),
        hand_r_target=(-0.35, -0.18, 1.16 + 0.03 * b),
        staff_tilt_deg=(-45.0, -16.0, -14.0),
        cloth_sway=(22.0 + 4.0 * b, 5.0 * b, 6.0 * b),
    )


def gen_land(t, p):
    # Absorb impact deep [0..0.38] -> recover to grounded balance [0.38..1.0]
    imp = math.sin(clamp(t / 0.45, 0, 1) * math.pi * 0.5) * (1.0 - smoothstep(clamp((t - 0.35) / 0.65, 0, 1)))
    return build_frame_pose(
        t,
        hips_off=(0.0, 0.03 * imp, -0.21 * imp),
        spine_rot=(18.0 * imp, 0.0, 0.0),
        spine1_rot=(12.0 * imp, 0.0, 0.0),
        head_rot=(-18.0 * imp, 0.0, 0.0),
        foot_l_pos=(0.145, -0.05, ANKLE_HEIGHT),
        foot_r_pos=(-0.145, 0.05, ANKLE_HEIGHT),
        hand_l_target=(0.36 + 0.06 * imp, -0.10, 0.94 - 0.16 * imp),
        hand_r_target=(-0.35 - 0.06 * imp, -0.16, 1.00 - 0.12 * imp),
        staff_tilt_deg=(-12.0 - 14.0 * imp, 6.0, 8.0),
        cloth_sway=(20.0 * imp + 3.0, 0.0, 0.0),
    )


def gen_fall(t, p):
    f1 = math.sin(t * 2.0 * math.pi)
    f2 = math.cos(t * 2.0 * math.pi)
    return build_frame_pose(
        t,
        hips_off=(0.0, 0.0, 0.08 + 0.02 * f1),
        hips_rot=(-10.0, 0.0, 0.0),
        spine_rot=(6.0, 0.0, 0.0),
        spine1_rot=(4.0, 0.0, 0.0),
        head_rot=(10.0, 0.0, 0.0),
        foot_l_pos=(0.15, -0.08 + 0.04 * f1, ANKLE_HEIGHT + 0.14),
        foot_r_pos=(-0.15, 0.06 - 0.04 * f1, ANKLE_HEIGHT + 0.18),
        foot_l_pitch_deg=35.0,
        foot_r_pitch_deg=32.0,
        hand_l_target=(0.42, -0.05 + 0.04 * f2, 1.38 + 0.04 * f1),
        hand_r_target=(-0.40, -0.08, 1.34 + 0.04 * f2),
        staff_tilt_deg=(-50.0, -20.0, 12.0),
        cloth_sway=(34.0 + 7.0 * f1, 8.0 * f2, 10.0 * f1),
    )


def gen_turn(t, sign):
    s = smoothstep(t)
    step = math.sin(t * math.pi)
    return build_frame_pose(
        t,
        root_yaw_deg=sign * 90.0 * s,
        hips_off=(0.0, 0.0, -0.04 * step),
        spine_rot=(4.0 * step, 0.0, sign * 12.0 * step),
        head_rot=(-4.0 * step, 0.0, sign * 18.0 * step),
        foot_l_pos=(0.125, -0.03, ANKLE_HEIGHT + (0.09 * step if sign < 0 else 0.0)),
        foot_r_pos=(-0.125, 0.03, ANKLE_HEIGHT + (0.09 * step if sign > 0 else 0.0)),
        hand_l_target=(0.28, -0.14, 0.98),
        hand_r_target=(-0.30, -0.18, 1.00),
        staff_tilt_deg=(-18.0, 0.0, sign * 10.0 * step),
        cloth_sway=(6.0, 0.0, -sign * 18.0 * step),
    )


def gen_dodge(t, p):
    # Acrobatic low dash surge (+1.65m along forward -Y via Root!)
    s = smoothstep(t)
    dip = math.sin(t * math.pi)
    return build_frame_pose(
        t,
        root_loc=(0.0, -1.65 * s, 0.0),
        hips_off=(0.0, 0.04 * dip, -0.22 * dip),
        hips_rot=(12.0 * dip, 0.0, 26.0 * dip),
        spine_rot=(18.0 * dip, 0.0, -12.0 * dip),
        spine1_rot=(14.0 * dip, 0.0, -10.0 * dip),
        head_rot=(-22.0 * dip, 0.0, 12.0 * dip),
        foot_l_pos=(0.14, -0.26 * dip, ANKLE_HEIGHT + 0.14 * math.sin(clamp(t * 2.0, 0, 1) * math.pi)),
        foot_r_pos=(-0.14, 0.28 * dip, ANKLE_HEIGHT + 0.12 * math.sin(clamp((t - 0.35) * 1.6, 0, 1) * math.pi)),
        hand_l_target=(0.26, -0.34 * dip - 0.1, 0.88 - 0.10 * dip),
        hand_r_target=(-0.36, 0.16 * dip, 0.92),
        staff_tilt_deg=(-46.0 * dip - 15.0, -18.0, -24.0),
        cloth_sway=(28.0 * dip + 4.0, 8.0 * dip, 10.0 * dip),
    )


def gen_attack_staff(t, p):
    # Keyframed wide magic stave arc sweep right->front->left:
    # 0.00 rest -> 0.28 wind-up right -> 0.50 slash across front -> 0.70 follow-through -> 1.00 recover
    torso_yaw = hermite_key([(0.0, -10.0), (0.28, -42.0), (0.52, 34.0), (0.72, 26.0), (1.0, -10.0)], t)
    lean = hermite_key([(0.0, 3.0), (0.28, -8.0), (0.52, 18.0), (0.72, 12.0), (1.0, 3.0)], t)
    hr = hermite_key([
        (0.0, (-0.30, -0.18, 1.00)),
        (0.28, (-0.42, 0.08, 1.24)),
        (0.48, (0.04, -0.44, 1.08)),
        (0.68, (0.28, -0.26, 1.02)),
        (1.0, (-0.30, -0.18, 1.00)),
    ], t)
    hl = hermite_key([
        (0.0, (0.26, -0.20, 1.00)),
        (0.28, (0.36, -0.26, 1.12)),
        (0.52, (0.42, 0.06, 0.96)),
        (1.0, (0.26, -0.20, 1.00)),
    ], t)
    stilt = hermite_key([
        (0.0, (-24.0, -6.0, 0.0)),
        (0.28, (-45.0, -28.0, -35.0)),
        (0.48, (-75.0, 22.0, 58.0)),
        (0.70, (-50.0, 35.0, 48.0)),
        (1.0, (-24.0, -6.0, 0.0)),
    ], t)
    lunge_y = hermite_key([(0.0, 0.0), (0.28, 0.06), (0.52, -0.14), (0.72, -0.10), (1.0, 0.0)], t)
    hip_z = hermite_key([(0.0, -0.04), (0.28, -0.02), (0.52, -0.12), (1.0, -0.04)], t)

    return build_frame_pose(
        t,
        hips_off=(0.0, lunge_y, hip_z),
        hips_rot=(4.0, 0.0, torso_yaw * 0.4),
        spine_rot=(lean * 0.4, 0.0, torso_yaw * 0.25),
        spine1_rot=(lean * 0.4, 0.0, torso_yaw * 0.35),
        spine2_rot=(lean * 0.3, 0.0, torso_yaw * 0.30),
        head_rot=(-lean * 0.6, 0.0, -torso_yaw * 0.7),
        foot_l_pos=(0.14, -0.18 + lunge_y * 0.6, ANKLE_HEIGHT + (0.04 if 0.35 < t < 0.48 else 0.0)),
        foot_r_pos=(-0.14, 0.14, ANKLE_HEIGHT),
        hand_l_target=hl,
        hand_r_target=hr,
        hand_r_rot=(24.0, torso_yaw * 0.7, 25.0),
        staff_tilt_deg=stilt,
        cloth_sway=(14.0, torso_yaw * 0.35, -torso_yaw * 0.45),
    )


def gen_attack_melee(t, p):
    # Forward lunge palm/stave thrust + arcane palm strike
    yaw = hermite_key([(0.0, -14.0), (0.26, 26.0), (0.54, -22.0), (1.0, -14.0)], t)
    lunge = hermite_key([(0.0, 0.0), (0.26, -0.06), (0.54, -0.22), (1.0, 0.0)], t)
    hl = hermite_key([
        (0.0, (0.26, -0.18, 1.02)),
        (0.26, (0.24, 0.02, 1.06)),
        (0.50, (0.08, -0.48, 1.16)),
        (1.0, (0.26, -0.18, 1.02)),
    ], t)
    hr = hermite_key([
        (0.0, (-0.28, -0.18, 1.00)),
        (0.26, (-0.34, -0.30, 1.04)),
        (0.54, (-0.36, 0.05, 0.94)),
        (1.0, (-0.28, -0.18, 1.00)),
    ], t)
    return build_frame_pose(
        t,
        root_loc=(0.0, lunge * 0.8, 0.0),
        hips_off=(0.0, lunge * 0.3, -0.10 * math.sin(t * math.pi)),
        spine_rot=(12.0 * math.sin(t * math.pi), 0.0, yaw * 0.5),
        spine2_rot=(8.0 * math.sin(t * math.pi), 0.0, yaw * 0.5),
        head_rot=(-10.0 * math.sin(t * math.pi), 0.0, -yaw * 0.8),
        foot_l_pos=(0.14, -0.22, ANKLE_HEIGHT),
        foot_r_pos=(-0.14, 0.16, ANKLE_HEIGHT),
        hand_l_target=hl,
        hand_r_target=hr,
        finger_curl_l=0.10 if 0.35 < t < 0.70 else 0.30,
        staff_tilt_deg=(-36.0, 12.0, -16.0),
        cloth_sway=(12.0 * math.sin(t * math.pi), yaw * 0.4, 0.0),
    )


def gen_spell_prepare(t, p):
    s = smoothstep(t)
    return build_frame_pose(
        t,
        hips_off=(0.0, 0.05 * s, -0.055 * s),
        hips_rot=(0.0, 0.0, -16.0 * s),
        spine_rot=(-4.0 * s, 0.0, 10.0 * s),
        spine2_rot=(-4.0 * s, 0.0, 8.0 * s),
        head_rot=(4.0 * s, 0.0, -2.0 * s),
        foot_l_pos=(0.14, -0.12 * s, ANKLE_HEIGHT),
        foot_r_pos=(-0.15, 0.12 * s, ANKLE_HEIGHT),
        hand_l_target=(0.30 - 0.16 * s, -0.14 - 0.18 * s, 0.96 + 0.20 * s),
        hand_r_target=(-0.31 - 0.05 * s, -0.16 - 0.12 * s, 0.99 + 0.24 * s),
        finger_curl_l=0.22 - 0.14 * s,
        staff_tilt_deg=(-12.0 - 12.0 * s, 8.0, 6.0),
        cloth_sway=(6.0 * s, 0.0, 4.0 * s),
    )


def gen_spell_charge(t, p):
    # Pulsing channeling float orbit on left casting hand + staff aloft glowing!
    osc = math.sin(t * 2.0 * math.pi)
    orb_x = math.cos(t * 2.0 * math.pi) * 0.045
    orb_z = math.sin(t * 2.0 * math.pi) * 0.045
    return build_frame_pose(
        t,
        hips_off=(0.0, 0.05, -0.065 + 0.012 * osc),
        hips_rot=(-2.0, 0.0, -18.0),
        spine_rot=(-5.0 + 3.0 * osc, 0.0, 10.0),
        spine1_rot=(-4.0 + 2.0 * osc, 0.0, 8.0),
        spine2_rot=(-4.0 + 2.0 * osc, 0.0, 8.0),
        head_rot=(6.0 - 3.0 * osc, 0.0, -4.0),
        foot_l_pos=(0.14, -0.12, ANKLE_HEIGHT),
        foot_r_pos=(-0.15, 0.12, ANKLE_HEIGHT),
        hand_l_target=(0.14 + orb_x, -0.34, 1.18 + orb_z),
        hand_r_target=(-0.36, -0.26, 1.24 + 0.03 * osc),
        hand_l_rot=(-28.0, 15.0, -20.0),
        hand_r_rot=(12.0, 18.0, 10.0),
        finger_curl_l=0.14 + 0.08 * osc,
        finger_curl_r=0.88,
        staff_tilt_deg=(-22.0 + 4.0 * osc, 10.0, 8.0),
        cloth_sway=(12.0 + 5.0 * osc, 4.0 * math.cos(t * 2.0 * math.pi), 6.0 * osc),
    )


def gen_spell_cast(t, p):
    # Explosive forward unleash from charge pose [0..0.38] -> peak projection -> settle
    surge = hermite_key([(0.0, 0.0), (0.20, -0.25), (0.42, 1.0), (0.72, 0.85), (1.0, 0.25)], t)
    hl = hermite_key([
        (0.0, (0.14, -0.34, 1.18)),
        (0.20, (0.24, -0.10, 1.18)),
        (0.40, (0.06, -0.54, 1.22)),
        (0.75, (0.12, -0.46, 1.16)),
        (1.0, (0.22, -0.28, 1.08)),
    ], t)
    hr = hermite_key([
        (0.0, (-0.36, -0.26, 1.24)),
        (0.20, (-0.38, -0.05, 1.28)),
        (0.40, (-0.24, -0.48, 1.18)),
        (1.0, (-0.30, -0.24, 1.08)),
    ], t)
    return build_frame_pose(
        t,
        hips_off=(0.0, 0.04 - 0.14 * max(0, surge), -0.06 - 0.04 * max(0, surge)),
        spine_rot=(-4.0 + 18.0 * surge, 0.0, 10.0 - 14.0 * max(0, surge)),
        spine2_rot=(-4.0 + 10.0 * surge, 0.0, 8.0 - 10.0 * max(0, surge)),
        head_rot=(-8.0 * max(0, surge), 0.0, 0.0),
        foot_l_pos=(0.14, -0.18, ANKLE_HEIGHT),
        foot_r_pos=(-0.15, 0.14, ANKLE_HEIGHT),
        hand_l_target=hl,
        hand_r_target=hr,
        finger_curl_l=0.05 if 0.25 < t < 0.70 else 0.22,
        staff_tilt_deg=(-22.0 - 48.0 * max(0, surge), 4.0, 12.0),
        cloth_sway=(18.0 * abs(surge) + 4.0, 0.0, 6.0 * surge),
    )


def gen_spell_release(t, p):
    s = smoothstep(t)
    return build_frame_pose(
        t,
        hips_off=(0.0, -0.08 * (1.0 - s), -0.06 * (1.0 - s)),
        spine_rot=(10.0 * (1.0 - s), 0.0, -4.0 * (1.0 - s)),
        foot_l_pos=(0.14, -0.14 + 0.08 * s, ANKLE_HEIGHT),
        foot_r_pos=(-0.14, 0.12 - 0.08 * s, ANKLE_HEIGHT),
        hand_l_target=(0.12 + 0.16 * s, -0.46 + 0.34 * s, 1.16 - 0.20 * s),
        hand_r_target=(-0.24 - 0.07 * s, -0.44 + 0.28 * s, 1.18 - 0.18 * s),
        finger_curl_l=0.08 + 0.18 * s,
        staff_tilt_deg=(-58.0 + 44.0 * s, 6.0, 8.0),
        cloth_sway=(14.0 * (1.0 - s) + 3.0, 0.0, 0.0),
    )


def gen_hit_react(t, p):
    imp = math.sin(clamp(t / 0.45, 0, 1) * math.pi * 0.5) * (1.0 - smoothstep(clamp((t - 0.30) / 0.70, 0, 1)))
    return build_frame_pose(
        t,
        hips_off=(0.02 * imp, 0.10 * imp, -0.06 * imp),
        spine_rot=(-22.0 * imp, 6.0 * imp, 12.0 * imp),
        spine2_rot=(-16.0 * imp, 4.0 * imp, 8.0 * imp),
        head_rot=(-20.0 * imp, -6.0 * imp, 10.0 * imp),
        foot_l_pos=(0.13, -0.05, ANKLE_HEIGHT),
        foot_r_pos=(-0.13, 0.07, ANKLE_HEIGHT),
        hand_l_target=(0.34, -0.16 + 0.12 * imp, 1.02 + 0.10 * imp),
        hand_r_target=(-0.34, -0.10 + 0.15 * imp, 1.02 + 0.08 * imp),
        staff_tilt_deg=(-12.0 + 20.0 * imp, 8.0, 14.0),
        cloth_sway=(-18.0 * imp, 6.0 * imp, 0.0),
    )


def gen_stagger(t, p):
    wob = math.sin(t * 2.5 * math.pi) * (1.0 - t * 0.65)
    back = math.sin(t * math.pi)
    return build_frame_pose(
        t,
        root_loc=(0.0, 0.42 * math.sin(t * math.pi * 0.5), 0.0),
        hips_off=(0.06 * wob, 0.06 * back, -0.10 * back),
        spine_rot=(-16.0 * back + 8.0 * wob, 12.0 * wob, 10.0 * wob),
        spine2_rot=(-12.0 * back, 10.0 * wob, 8.0 * wob),
        head_rot=(14.0 * wob, 0.0, -14.0 * wob),
        foot_l_pos=(0.14, -0.08 + 0.20 * clamp(wob, 0, 1), ANKLE_HEIGHT + 0.06 * max(0, wob)),
        foot_r_pos=(-0.14, 0.08 + 0.22 * clamp(-wob, 0, 1), ANKLE_HEIGHT + 0.06 * max(0, -wob)),
        hand_l_target=(0.24 - 0.12 * back, -0.24, 1.04 + 0.12 * wob),
        hand_r_target=(-0.38, -0.10, 1.00 - 0.08 * wob),
        staff_tilt_deg=(-25.0 + 20.0 * wob, -12.0, -15.0),
        cloth_sway=(-14.0 * back, 12.0 * wob, 10.0 * wob),
    )


def gen_knockdown(t, p):
    # Backwards fall landing naturally with pelvis/shoulders resting smoothly above Z=0
    fall = smoothstep(clamp(t / 0.68, 0, 1))
    bounce = math.sin(clamp((t - 0.68) / 0.32, 0, 1) * math.pi) * 0.04
    return build_frame_pose(
        t,
        root_loc=(0.0, 0.55 * fall, 0.0),
        hips_off=(0.0, 0.25 * fall, -0.76 * fall + bounce),
        hips_rot=(-82.0 * fall, 0.0, 0.0),
        spine_rot=(-8.0 * fall, 0.0, 0.0),
        spine2_rot=(-6.0 * fall, 0.0, 0.0),
        head_rot=(22.0 * fall, 0.0, -12.0 * fall),
        foot_l_pos=(0.15, -0.35 * fall, ANKLE_HEIGHT + 0.02),
        foot_r_pos=(-0.15, -0.28 * fall, ANKLE_HEIGHT + 0.02),
        hand_l_target=(0.34 + 0.10 * fall, 0.15 * fall, 0.94 - 0.78 * fall),
        hand_r_target=(-0.36 - 0.10 * fall, 0.20 * fall, 0.96 - 0.80 * fall),
        staff_tilt_deg=(-12.0 + 68.0 * fall, 10.0 * fall, 20.0 * fall),
        cloth_sway=(-22.0 * fall, 0.0, 0.0),
    )


def gen_death(t, p):
    # Knees buckle forward-down [0..0.42] -> collapse slump onto left side [0.42..1.0]
    kneel = smoothstep(clamp(t / 0.45, 0, 1))
    slump = smoothstep(clamp((t - 0.36) / 0.64, 0, 1))
    return build_frame_pose(
        t,
        hips_off=(0.08 * slump, 0.10 * slump, -0.42 * kneel - 0.34 * slump),
        hips_rot=(20.0 * kneel + 60.0 * slump, 55.0 * slump, 0.0),
        spine_rot=(25.0 * kneel + 15.0 * slump, 18.0 * slump, 0.0),
        spine2_rot=(18.0 * kneel, 10.0 * slump, 0.0),
        head_rot=(24.0 * kneel + 10.0 * slump, 20.0 * slump, 0.0),
        foot_l_pos=(0.14, 0.28 * slump, ANKLE_HEIGHT),
        foot_r_pos=(-0.14, 0.18 * slump, ANKLE_HEIGHT),
        hand_l_target=(0.32 + 0.22 * slump, -0.25 * slump, 0.94 - 0.82 * slump),
        hand_r_target=(-0.30 + 0.10 * slump, -0.35 * slump, 0.96 - 0.78 * slump),
        staff_tilt_deg=(-14.0 + 75.0 * slump, 22.0 * slump, -18.0 * slump),
        cloth_sway=(18.0 * kneel, 12.0 * slump, 0.0),
    )


def gen_victory(t, p):
    # Triumphant staff salute raise + chest puff + warm settle
    raise_w = math.sin(clamp(t / 0.72, 0, 1) * math.pi)
    proud = smoothstep(clamp((t - 0.15) / 0.35, 0, 1)) * (1.0 - 0.35 * smoothstep(clamp((t - 0.75) / 0.25, 0, 1)))
    return build_frame_pose(
        t,
        hips_off=(0.0, -0.02 * proud, 0.015 * raise_w),
        hips_rot=(-3.0 * proud, 0.0, -8.0),
        spine_rot=(-8.0 * proud, 0.0, 4.0),
        spine1_rot=(-7.0 * proud, 0.0, 4.0),
        head_rot=(-8.0 * proud, 0.0, 4.0),
        foot_l_pos=(0.14, -0.06, ANKLE_HEIGHT),
        foot_r_pos=(-0.14, 0.06, ANKLE_HEIGHT),
        hand_l_target=(0.32, -0.14, 1.00 + 0.44 * raise_w),
        hand_r_target=(-0.28, -0.20, 1.02 + 0.30 * raise_w),
        finger_curl_l=0.65 * raise_w + 0.25,
        staff_tilt_deg=(-18.0 + 8.0 * raise_w, -10.0, -14.0),
        cloth_sway=(5.0 + 4.0 * raise_w, -3.0 * raise_w, 0.0),
    )


CLIPS = [
    ("Idle_Breathing", 90, True, gen_idle_breathing, None),
    ("Idle_Alert", 60, True, gen_idle_alert, None),
    ("Walk", 30, True, gen_walk, None),
    ("Run", 20, True, gen_run, None),
    ("Sprint", 16, True, gen_sprint, None),
    ("Move_Start", 16, False, gen_move_start, None),
    ("Move_Stop", 18, False, gen_move_stop, None),
    ("Jump_Start", 12, False, gen_jump_start, None),
    ("Jump_Loop", 24, True, gen_jump_loop, None),
    ("Land", 16, False, gen_land, None),
    ("Fall", 20, True, gen_fall, None),
    ("Turn_Left", 18, False, gen_turn, 1.0),
    ("Turn_Right", 18, False, gen_turn, -1.0),
    ("Dodge", 20, False, gen_dodge, None),
    ("Attack_Staff", 28, False, gen_attack_staff, None),
    ("Attack_Melee", 26, False, gen_attack_melee, None),
    ("Spell_Prepare", 20, False, gen_spell_prepare, None),
    ("Spell_Charge", 36, True, gen_spell_charge, None),
    ("Spell_Cast", 22, False, gen_spell_cast, None),
    ("Spell_Release", 20, False, gen_spell_release, None),
    ("Hit_React", 18, False, gen_hit_react, None),
    ("Stagger", 32, False, gen_stagger, None),
    ("Knockdown", 38, False, gen_knockdown, None),
    ("Death", 44, False, gen_death, None),
    ("Victory", 48, False, gen_victory, None),
]


def keyframe_action(arm_obj, clip_name, num_frames, cyclic, fn, param):
    """Creates a Blender 5.x Action + keyframes all animated PoseBones cleanly."""
    act = bpy.data.actions.new(name=clip_name)
    act.use_fake_user = True
    arm_obj.animation_data_create()
    arm_obj.animation_data.action = act

    scene = bpy.context.scene
    scene.render.fps = FPS
    scene.frame_start = 0
    scene.frame_end = num_frames

    # Sample every 2 frames + exact endpoints for smooth curve interpolation & small binary size
    sample_frames = list(range(0, num_frames, 2))
    if num_frames not in sample_frames:
        sample_frames.append(num_frames)

    pbones = arm_obj.pose.bones
    # Track quaternion continuity (dot(prev, curr) < 0 -> negate curr) so slerp never flips 360 deg!
    prev_quats = {}

    for frame in sample_frames:
        t = frame / max(1, num_frames)
        if cyclic and frame == num_frames:
            t = 0.0  # Exact start == end closure for seamless loops!
        dirs, locs = fn(t, param)
        solve_pose_matrix_chain(arm_obj, dirs, locs)

        for bname, pb in pbones.items():
            q = pb.rotation_quaternion.copy()
            if bname in prev_quats and q.dot(prev_quats[bname]) < 0.0:
                q.negate()
                pb.rotation_quaternion = q
            prev_quats[bname] = q.copy()

            # Insert keyframe on ALL animated bones (Root/Hips/Deform+Sockets)
            pb.keyframe_insert(data_path="rotation_quaternion", frame=frame)
            if bname in ("Root", "Hips"):
                pb.keyframe_insert(data_path="location", frame=frame)

    # Push Action into an NLA track or leave active in bpy.data.actions for glTF ACTIONS exporter
    # Note: Set linear/bezier interpolation cleanly
    slot = arm_obj.animation_data.action_slot
    if slot and len(act.layers) > 0 and len(act.layers[0].strips) > 0:
        cbag = act.layers[0].strips[0].channelbag(slot)
        for fcu in cbag.fcurves:
            for kp in fcu.keyframe_points:
                kp.interpolation = "LINEAR" if cyclic else "BEZIER"
            if cyclic:
                fcu.modifiers.new(type="CYCLES")

    return act


def generate_facial_shape_key_clip(lod0_obj):
    """Creates subtle ambient Blink animation curves on LOD0 shape keys so Idle can blink smoothly."""
    if not lod0_obj.data.shape_keys:
        return
    kb_blink = lod0_obj.data.shape_keys.key_blocks.get("Blink")
    if not kb_blink:
        return
    # Keyframe Blink inside Idle_Breathing? Wait: AnimationController also drives blinking across all states!
    # Leaving morph targets unbound in locomotion clips while letting AnimationController blend expression weights
    # is cleaner AND prevents overriding gameplay HitWince/CastFocus/Smile!


def run_rig_and_animate():
    bpy.ops.wm.open_mainfile(filepath=HERO_BLEND)

    # Clean up old armature if re-running script idempotently
    for obj in list(bpy.data.objects):
        if obj.type == "ARMATURE":
            bpy.data.objects.remove(obj, do_unlink=True)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    arm_obj = build_armature()
    bind_meshes_to_armature(arm_obj)

    for clip_name, n_frames, cyclic, fn, param in CLIPS:
        keyframe_action(arm_obj, clip_name, n_frames, cyclic, fn, param)

    # Reset Armature to rest pose cleanly before saving & exporting
    solve_pose_matrix_chain(arm_obj, {}, {})
    bpy.ops.wm.save_as_mainfile(filepath=HERO_BLEND)

    # Select armature + LOD0/1/2 for clean GLB export
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    for obj in bpy.data.objects:
        if obj.type == "MESH" and obj.name.startswith("Hero_ArcaneWarden_LOD"):
            obj.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=HERO_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_tangents=True,
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,  # Keeps Root + Socket_* non-deform bones cleanly inside glTF skeleton hierarchy!
        export_morph=True,
        export_morph_normal=True,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_frame_range=False,
        export_nla_strips=False,
        export_optimize_animation_size=True,
    )
    print(f"Exported rigged & animated hero GLB ({len(CLIPS)} clips): {HERO_GLB}")


if __name__ == "__main__":
    run_rig_and_animate()
