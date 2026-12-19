"""
Non-destructive Blender 5.3 animation generator for Milestone 6 elemental cast
and Arcane Shield reaction clips.
Reads assets/source/hero/hero_arcane_warden.blend read-only (never overwrites it!),
authors 6 grounded 2-bone-IK clips, saves assets/source/hero/hero_magic_animations.blend,
and exports public/assets/hero_magic_animations.glb.
"""

import os
import sys
import math
import bpy
from mathutils import Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

import rig_and_animate_hero as hero_rig

ROOT_DIR = os.path.abspath(os.path.join(THIS_DIR, "..", ".."))
SOURCE_HERO_BLEND = os.path.join(ROOT_DIR, "assets", "source", "hero", "hero_arcane_warden.blend")
OUT_BLEND = os.path.join(ROOT_DIR, "assets", "source", "hero", "hero_magic_animations.blend")
OUT_GLB = os.path.join(ROOT_DIR, "public", "assets", "hero_magic_animations.glb")


def gen_cast_fire(t, p):
    # Energetic two-stage coil back -> explosive pyromantic push forward
    windup = math.sin(hero_rig.clamp(t / 0.36, 0.0, 1.0) * math.pi * 0.5)
    push = hero_rig.smoothstep(hero_rig.clamp((t - 0.30) / 0.22, 0.0, 1.0))
    recover = hero_rig.smoothstep(hero_rig.clamp((t - 0.62) / 0.38, 0.0, 1.0))
    f = push * (1.0 - recover * 0.72)

    yaw_tor = 22.0 * windup * (1.0 - push) - 24.0 * f
    lean = -10.0 * windup * (1.0 - push) + 18.0 * f
    return hero_rig.build_frame_pose(
        t,
        hips_off=(0.0, 0.0, -0.055 * windup - 0.045 * f),
        hips_rot=(lean * 0.35, 0.0, yaw_tor * 0.45),
        spine_rot=(lean * 0.35, 0.0, yaw_tor * 0.35),
        spine1_rot=(lean * 0.35, 0.0, yaw_tor * 0.35),
        spine2_rot=(lean * 0.25, 0.0, yaw_tor * 0.25),
        head_rot=(-lean * 0.65, 0.0, -yaw_tor * 0.4),
        foot_l_pos=(0.145, -0.18 * (1.0 - recover * 0.5), hero_rig.ANKLE_HEIGHT),
        foot_r_pos=(-0.155, 0.14 * (1.0 - recover * 0.5), hero_rig.ANKLE_HEIGHT),
        hand_l_target=(0.30 - 0.24 * f, -0.02 + 0.22 * windup - 0.56 * f, 1.06 + 0.14 * windup - 0.04 * f),
        hand_r_target=(-0.36 + 0.14 * f, -0.08 + 0.25 * windup - 0.42 * f, 1.08 + 0.16 * windup),
        finger_curl_l=0.45 - 0.35 * f,
        finger_curl_r=0.88,
        staff_world_dir=(-0.15 + 0.10 * f, -0.78 * f + 0.25 * windup, 0.62 + 0.35 * windup),
        cloth_sway=(-8.0 * f + 12.0 * windup, yaw_tor * 0.3, 4.0 * windup),
    )


def gen_cast_ice(t, p):
    # Sharp precision spear thrust forward along aim axis
    prep = hero_rig.smoothstep(hero_rig.clamp(t / 0.28, 0.0, 1.0))
    thrust = hero_rig.smoothstep(hero_rig.clamp((t - 0.26) / 0.16, 0.0, 1.0))
    recover = hero_rig.smoothstep(hero_rig.clamp((t - 0.54) / 0.46, 0.0, 1.0))
    active = thrust * (1.0 - recover * 0.78)
    coil = prep * (1.0 - thrust)

    return hero_rig.build_frame_pose(
        t,
        hips_off=(0.0, -0.04 * active, -0.04 * coil - 0.03 * active),
        hips_rot=(8.0 * active, 0.0, -18.0 * active + 14.0 * coil),
        spine_rot=(10.0 * active, 0.0, -14.0 * active + 10.0 * coil),
        spine1_rot=(8.0 * active, 0.0, -10.0 * active),
        head_rot=(-8.0 * active, 0.0, 12.0 * active),
        foot_l_pos=(0.135, -0.22 * active, hero_rig.ANKLE_HEIGHT),
        foot_r_pos=(-0.140, 0.18 * (1.0 - recover * 0.4), hero_rig.ANKLE_HEIGHT),
        hand_l_target=(0.34 - 0.14 * active, -0.14 - 0.28 * active, 1.10 + 0.06 * coil),
        hand_r_target=(-0.28 + 0.16 * active, 0.14 * coil - 0.52 * active, 1.18 + 0.08 * coil),
        finger_curl_l=0.35,
        finger_curl_r=0.92,
        staff_world_dir=(-0.05, -0.96 * active - 0.2 * (1.0 - active), 0.28 + 0.65 * coil),
        cloth_sway=(-6.0 * active, -8.0 * active, 0.0),
    )


def gen_cast_lightning(t, p):
    # Skyward conduit lift followed by sharp downward lightning snap
    raise_p = hero_rig.smoothstep(hero_rig.clamp(t / 0.26, 0.0, 1.0))
    strike = hero_rig.smoothstep(hero_rig.clamp((t - 0.24) / 0.14, 0.0, 1.0))
    recover = hero_rig.smoothstep(hero_rig.clamp((t - 0.50) / 0.50, 0.0, 1.0))
    elev = raise_p * (1.0 - strike * 0.65)
    snap = strike * (1.0 - recover * 0.80)

    return hero_rig.build_frame_pose(
        t,
        hips_off=(0.0, 0.0, -0.06 * snap + 0.02 * elev),
        hips_rot=(-10.0 * elev + 16.0 * snap, 0.0, 0.0),
        spine_rot=(-12.0 * elev + 14.0 * snap, 0.0, 0.0),
        spine1_rot=(-10.0 * elev + 12.0 * snap, 0.0, 0.0),
        head_rot=(12.0 * elev - 10.0 * snap, 0.0, 0.0),
        foot_l_pos=(0.14, -0.10, hero_rig.ANKLE_HEIGHT),
        foot_r_pos=(-0.14, 0.10, hero_rig.ANKLE_HEIGHT),
        hand_l_target=(0.32 - 0.12 * snap, -0.22 - 0.28 * snap, 1.24 + 0.22 * elev - 0.26 * snap),
        hand_r_target=(-0.24, -0.18 - 0.30 * snap, 1.28 + 0.26 * elev - 0.28 * snap),
        finger_curl_l=0.18,
        finger_curl_r=0.88,
        staff_world_dir=(-0.08, -0.22 * (1.0 - snap) - 0.82 * snap, 0.96 * (1.0 - snap) + 0.42 * snap),
        cloth_sway=(-14.0 * snap + 10.0 * elev, 0.0, 0.0),
    )


def gen_cast_arcane(t, p):
    # Circular ceremonial rune weave with left hand -> dual astral release
    weave = math.sin(hero_rig.clamp(t / 0.50, 0.0, 1.0) * math.pi)
    surge = hero_rig.smoothstep(hero_rig.clamp((t - 0.32) / 0.20, 0.0, 1.0))
    recover = hero_rig.smoothstep(hero_rig.clamp((t - 0.62) / 0.38, 0.0, 1.0))
    f = surge * (1.0 - recover * 0.72)

    theta = t * math.pi * 2.0
    return hero_rig.build_frame_pose(
        t,
        hips_off=(0.0, 0.0, -0.03 * weave - 0.03 * f),
        hips_rot=(6.0 * f, 0.0, 12.0 * weave * (1.0 - f)),
        spine_rot=(8.0 * f, 0.0, -14.0 * f + 10.0 * weave),
        spine1_rot=(8.0 * f, 0.0, -10.0 * f),
        head_rot=(-6.0 * f, 0.0, 10.0 * f),
        foot_l_pos=(0.13, -0.12, hero_rig.ANKLE_HEIGHT),
        foot_r_pos=(-0.13, 0.12, hero_rig.ANKLE_HEIGHT),
        hand_l_target=(0.30 + 0.12 * math.cos(theta), -0.24 - 0.22 * f, 1.06 + 0.16 * weave + 0.12 * math.sin(theta)),
        hand_r_target=(-0.28 + 0.06 * f, -0.20 - 0.22 * f, 1.04 + 0.10 * weave),
        finger_curl_l=0.14,
        finger_curl_r=0.84,
        staff_world_dir=(-0.16, -0.45 * f - 0.15 * weave, 0.88),
        cloth_sway=(-8.0 * f, 10.0 * weave, 6.0 * math.sin(theta)),
    )


def gen_shield_activate(t, p):
    # Cross-body staff guard & forward palm sweep projecting the spherical Aegis barrier
    rise = hero_rig.smoothstep(hero_rig.clamp(t / 0.34, 0.0, 1.0))
    hold = 1.0 - hero_rig.smoothstep(hero_rig.clamp((t - 0.65) / 0.35, 0.0, 1.0)) * 0.65
    g = rise * hold

    return hero_rig.build_frame_pose(
        t,
        hips_off=(0.0, 0.0, -0.065 * g),
        hips_rot=(6.0 * g, 0.0, -16.0 * g),
        spine_rot=(8.0 * g, 0.0, 14.0 * g),
        spine1_rot=(6.0 * g, 0.0, 10.0 * g),
        head_rot=(-6.0 * g, 0.0, -12.0 * g),
        foot_l_pos=(0.15, -0.16 * g, hero_rig.ANKLE_HEIGHT),
        foot_r_pos=(-0.16, 0.16 * g, hero_rig.ANKLE_HEIGHT),
        hand_l_target=(0.24 - 0.10 * g, -0.34 * g - 0.10, 1.12 + 0.10 * g),
        hand_r_target=(-0.16, -0.26 * g - 0.08, 1.06 + 0.08 * g),
        finger_curl_l=0.10,
        finger_curl_r=0.90,
        staff_world_dir=(0.45 * g - 0.18, -0.28 * g - 0.15, 0.85),
        cloth_sway=(-8.0 * g, -6.0 * g, 4.0 * g),
    )


def gen_shield_react(t, p):
    # Solid braced absorption shock without breaking footing
    shock = math.sin(hero_rig.clamp(t / 0.45, 0.0, 1.0) * math.pi)
    return hero_rig.build_frame_pose(
        t,
        hips_off=(0.0, 0.08 * shock, -0.08 * shock),
        hips_rot=(-12.0 * shock, 0.0, -10.0 * shock),
        spine_rot=(-10.0 * shock, 0.0, 8.0 * shock),
        head_rot=(12.0 * shock, 0.0, 6.0 * shock),
        foot_l_pos=(0.15, -0.16, hero_rig.ANKLE_HEIGHT),
        foot_r_pos=(-0.16, 0.18, hero_rig.ANKLE_HEIGHT),
        hand_l_target=(0.20, -0.36 + 0.08 * shock, 1.14),
        hand_r_target=(-0.18, -0.28 + 0.08 * shock, 1.08),
        finger_curl_l=0.22,
        finger_curl_r=0.92,
        staff_world_dir=(0.38, -0.24, 0.89),
        cloth_sway=(14.0 * shock, -6.0 * shock, 0.0),
    )


MAGIC_CLIPS = [
    ("Cast_Fire", 20, False, gen_cast_fire, None),
    ("Cast_Ice", 18, False, gen_cast_ice, None),
    ("Cast_Lightning", 16, False, gen_cast_lightning, None),
    ("Cast_Arcane", 20, False, gen_cast_arcane, None),
    ("Shield_Activate", 16, False, gen_shield_activate, None),
    ("Shield_React", 12, False, gen_shield_react, None),
]


def run_generate_magic_animations():
    if not os.path.exists(SOURCE_HERO_BLEND):
        raise FileNotFoundError(f"Missing hero blend file: {SOURCE_HERO_BLEND}")

    bpy.ops.wm.open_mainfile(filepath=SOURCE_HERO_BLEND)

    arm_obj = None
    for obj in bpy.data.objects:
        if obj.type == "ARMATURE":
            arm_obj = obj
            break
    if arm_obj is None:
        raise RuntimeError("ArcaneWarden_Rig armature not found in hero_arcane_warden.blend")

    # Clear actions only in our in-memory copy before saving to separate OUT_BLEND
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    for clip_name, n_frames, cyclic, fn, param in MAGIC_CLIPS:
        hero_rig.keyframe_action(arm_obj, clip_name, n_frames, cyclic, fn, param)

    hero_rig.solve_pose_matrix_chain(arm_obj, {}, {})
    os.makedirs(os.path.dirname(OUT_BLEND), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)

    # Export Armature + LOD2 mesh (small proxy skin so glTF animation exporter keeps full skin hierarchy)
    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    lod2 = bpy.data.objects.get("Hero_ArcaneWarden_LOD2")
    if lod2:
        lod2.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=OUT_GLB,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_tangents=False,
        export_skins=True,
        export_all_influences=False,
        export_def_bones=False,
        export_morph=False,
        export_animations=True,
        export_animation_mode="ACTIONS",
        export_frame_range=False,
        export_nla_strips=False,
        export_optimize_animation_size=True,
    )
    print(f"Exported M6 supplemental magic animations ({len(MAGIC_CLIPS)} clips): {OUT_GLB}")


if __name__ == "__main__":
    run_generate_magic_animations()
