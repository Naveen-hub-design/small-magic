"""
Creates original Milestone 8 Blender 5.3.1 assets with LOD0/LOD1/LOD2 chains,
512x512 paired PBR atlases (Albedo, Normal, ORM, Emissive), and reusable animations:

  1. assets/source/standard/npc_world_wanderer.{blend,glb}  (Rigged 10-joint NPC + 4 animations)
  2. assets/source/environment/region_forest_shrine.{blend,glb}
  3. assets/source/environment/region_ember_forge.{blend,glb}
  4. assets/source/environment/region_astral_monolith.{blend,glb}
"""

import math
import os
import sys
import numpy as np
import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

THIS_DIR = os.path.dirname(os.path.abspath(__file__))
if THIS_DIR not in sys.path:
    sys.path.insert(0, THIS_DIR)

from generate_hero_textures import fbm_noise, height_to_normal, write_png_rgba
from create_m7_enemies import (
    clear_scene,
    generate_enemy_textures,
    create_pbr_material,
    append_bmesh_part,
    xform,
    prim_box,
    prim_cone_limb,
    prim_sphere,
    prim_torus,
    create_armature_from_spec,
    finalize_skinned_lods,
    keyframe_enemy_clip,
    export_asset,
)

ROOT_DIR = os.path.abspath(os.path.join(THIS_DIR, "..", ".."))
TEX_DIR = os.path.join(ROOT_DIR, "assets", "source", "textures", "m8")


def append_static_bmesh(bm, mat_tf, builder_fn, band="body"):
    tmp = bmesh.new()
    builder_fn(tmp)
    tmp.transform(mat_tf)

    v_min, v_max = {
        "body": (0.06, 0.50),
        "trim": (0.58, 0.78),
        "rune": (0.85, 0.96),
    }.get(band, (0.06, 0.50))

    bmesh.ops.recalc_face_normals(tmp, faces=tmp.faces)
    tmp_uv = tmp.loops.layers.uv.verify()
    coords = [v.co for v in tmp.verts]
    xs = [c.x for c in coords] or [0.0]
    zs = [c.z for c in coords] or [0.0]
    min_x, max_x = min(xs), max(xs)
    min_z, max_z = min(zs), max(zs)
    span_x = max(1e-4, max_x - min_x)
    span_z = max(1e-4, max_z - min_z)

    for face in tmp.faces:
        for loop in face.loops:
            co = loop.vert.co
            u = 0.08 + 0.84 * (((co.x - min_x) / span_x + (co.y - min_x * 0.15)) % 1.0)
            v = v_min + (v_max - v_min) * ((co.z - min_z) / span_z)
            loop[tmp_uv].uv = (max(0.02, min(0.98, u)), max(0.02, min(0.98, v)))

    vert_map = {}
    main_uv = bm.loops.layers.uv.verify()
    for v in tmp.verts:
        vert_map[v] = bm.verts.new(v.co)
    for face in tmp.faces:
        try:
            nf = bm.faces.new([vert_map[l.vert] for l in face.loops])
            nf.smooth = True
            for nl, ol in zip(nf.loops, face.loops):
                nl[main_uv].uv = ol[tmp_uv].uv
        except ValueError:
            pass
    tmp.free()


def finalize_and_export_static_prop(mesh_prefix, bm, material, blend_path, glb_path, lod_ratios=(1.0, 0.54, 0.27)):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0015)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh0 = bpy.data.meshes.new(f"{mesh_prefix}_LOD0")
    bm.to_mesh(mesh0)
    bm.free()
    mesh0.validate(verbose=False)

    obj0 = bpy.data.objects.new(f"{mesh_prefix}_LOD0", mesh0)
    bpy.context.scene.collection.objects.link(obj0)
    obj0.data.materials.append(material)

    lods = [obj0]
    for lod_idx, ratio in enumerate(lod_ratios[1:], start=1):
        dup = obj0.copy()
        dup.data = obj0.data.copy()
        dup.data.name = f"{mesh_prefix}_LOD{lod_idx}"
        dup.name = f"{mesh_prefix}_LOD{lod_idx}"
        bpy.context.scene.collection.objects.link(dup)
        dec = dup.modifiers.new("Decimate", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = ratio
        dec.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=dec.name)
        dup.data.validate(verbose=False)
        lods.append(dup)

    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    bpy.ops.object.select_all(action="DESELECT")
    for o in lods:
        o.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_tangents=True,
        export_skins=False,
        export_morph=False,
        export_animations=False,
    )
    return len(lods)


# Override TEX_DIR used by create_m7_enemies texture helper via monkey-patch module global
import create_m7_enemies as _m7
_m7.TEX_DIR = TEX_DIR


# ---------------------------------------------------------------------------
# 1. NPC WORLD WANDERER (assets/source/standard/npc_world_wanderer.glb)
# ---------------------------------------------------------------------------
def build_npc_world_wanderer():
    clear_scene()
    tex = generate_enemy_textures(
        "npc_wanderer",
        body_rgb=(0.56, 0.58, 0.64),  # Light cloth base so NPCBase tints multiply cleanly
        trim_rgb=(0.82, 0.72, 0.44),
        rune_rgb=(0.45, 0.92, 1.0),
        rough_body=0.68,
        rough_trim=0.32,
        metal_trim=0.72,
        seed=801,
    )
    mat_cloak = create_pbr_material("Mat_NPC_Cloak", tex, emission_strength=1.4)

    specs = [
        ("Root", None, (0, 0, 0), (0, 0, 0.2), False),
        ("Hips", "Root", (0, 0, 0.88), (0, 0, 1.08), True),
        ("Spine", "Hips", (0, 0, 1.08), (0, 0, 1.42), True),
        ("Chest", "Spine", (0, 0, 1.42), (0, 0, 1.62), True),
        ("Head", "Chest", (0, 0, 1.62), (0, 0, 1.92), True),
        ("Arm_L", "Chest", (0.24, 0, 1.48), (0.34, -0.05, 0.96), True),
        ("Arm_R", "Chest", (-0.24, 0, 1.48), (-0.34, -0.08, 0.98), True),
        ("Staff_R", "Arm_R", (-0.36, -0.14, 0.98), (-0.36, -0.14, 1.82), True),
        ("Leg_L", "Hips", (0.11, 0, 0.86), (0.12, 0, 0.06), True),
        ("Leg_R", "Hips", (-0.11, 0, 0.86), (-0.12, 0, 0.06), True),
    ]
    arm_obj = create_armature_from_spec("NPCWorldWanderer_Rig", specs)
    bnames = [s[0] for s in specs]
    bmap = {n: i for i, n in enumerate(bnames)}

    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()

    # Robe skirt & traveling boots
    append_bmesh_part(bm, xform((0, 0, 0.48)), lambda m: prim_cone_limb(m, 0.36, 0.20, 0.92, 12), "Hips", "body", bmap, dl)
    append_bmesh_part(bm, xform((0.12, -0.03, 0.14)), lambda m: prim_box(m, 0.075, 0.12, 0.10, 0.015, 1), "Leg_L", "trim", bmap, dl)
    append_bmesh_part(bm, xform((-0.12, -0.03, 0.14)), lambda m: prim_box(m, 0.075, 0.12, 0.10, 0.015, 1), "Leg_R", "trim", bmap, dl)

    # Torso coat, sash & satchel
    append_bmesh_part(bm, xform((0, 0, 1.24)), lambda m: prim_cone_limb(m, 0.20, 0.24, 0.56, 12), "Spine", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, 0, 1.00)), lambda m: prim_torus(m, 0.23, 0.035, 16, 6), "Hips", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0.20, 0.06, 0.92)), lambda m: prim_box(m, 0.08, 0.12, 0.13, 0.02, 1), "Hips", "trim", bmap, dl)

    # Shoulder mantle & cape cowl
    append_bmesh_part(bm, xform((0, 0.03, 1.48)), lambda m: prim_box(m, 0.28, 0.14, 0.08, 0.03, 2), "Chest", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, 0.18, 1.05), (8, 0, 0)), lambda m: prim_box(m, 0.24, 0.04, 0.44, 0.015, 1), "Spine", "body", bmap, dl)

    # Head & tapered scholar hood
    append_bmesh_part(bm, xform((0, 0, 1.72)), lambda m: prim_sphere(m, 0.13, 0.14, 0.15, 2), "Head", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0, 0.03, 1.78), (-12, 0, 0)), lambda m: prim_cone_limb(m, 0.18, 0.05, 0.34, 10), "Head", "body", bmap, dl)

    # Arms & hands
    append_bmesh_part(bm, xform((0.28, -0.02, 1.24), (0, 0, -10)), lambda m: prim_cone_limb(m, 0.075, 0.055, 0.50, 8), "Arm_L", "body", bmap, dl)
    append_bmesh_part(bm, xform((-0.28, -0.02, 1.24), (0, 0, 10)), lambda m: prim_cone_limb(m, 0.075, 0.055, 0.50, 8), "Arm_R", "body", bmap, dl)

    # Lantern Staff in right hand
    append_bmesh_part(bm, xform((-0.36, -0.14, 1.04)), lambda m: prim_cone_limb(m, 0.026, 0.028, 1.85, 8), "Staff_R", "trim", bmap, dl)
    append_bmesh_part(bm, xform((-0.36, -0.14, 1.98)), lambda m: prim_torus(m, 0.10, 0.02, 14, 6), "Staff_R", "trim", bmap, dl)
    append_bmesh_part(bm, xform((-0.36, -0.14, 1.98)), lambda m: prim_sphere(m, 0.065, 0.065, 0.085, 2), "Staff_R", "rune", bmap, dl)

    lods = finalize_skinned_lods("NPC_WorldWanderer", bm, mat_cloak, arm_obj, bnames, lod_ratios=(1.0, 0.54, 0.28))

    def pose_idle(t):
        s = math.sin(t * math.pi * 2)
        return ({"Spine": (3 * s, 0, 0), "Head": (-2 * s, 4 * math.sin(t * math.pi), 0), "Arm_L": (4 * s, 0, -4)}, {"Hips": (0, 0, 0.015 * s)})

    def pose_talk(t):
        s = math.sin(t * math.pi * 2)
        c = math.cos(t * math.pi * 2)
        return (
            {
                "Spine": (6 * s, 6 * c, 0),
                "Head": (8 * s, 10 * c, 0),
                "Arm_L": (-36 - 16 * s, 0, -14 * c),
                "Arm_R": (-18 + 10 * c, 0, 8),
            },
            {"Hips": (0, 0, 0.02 * abs(s))},
        )

    def pose_wave(t):
        s = math.sin(t * math.pi * 2)
        return ({"Arm_L": (-110 + 18 * s, 0, -25), "Head": (5, 6 * s, 0)}, {"Hips": (0, 0, 0.02)})

    def pose_bow(t):
        s = math.sin(t * math.pi)
        return ({"Spine": (28 * s, 0, 0), "Head": (18 * s, 0, 0), "Arm_L": (12 * s, 0, -10)}, {"Hips": (0, 0, -0.05 * s)})

    for cname, nf, cyc, fn in [
        ("Idle", 28, True, pose_idle),
        ("Talk", 24, True, pose_talk),
        ("Wave", 22, False, pose_wave),
        ("Bow", 22, False, pose_bow),
    ]:
        keyframe_enemy_clip(arm_obj, cname, nf, cyc, fn)

    export_asset(
        arm_obj,
        lods,
        os.path.join(ROOT_DIR, "assets", "source", "standard", "npc_world_wanderer.blend"),
        os.path.join(ROOT_DIR, "assets", "source", "standard", "npc_world_wanderer.glb"),
    )
    return len(lods)


# ---------------------------------------------------------------------------
# 2. FOREST SHRINE ARCHWAY (assets/source/environment/region_forest_shrine.glb)
# ---------------------------------------------------------------------------
def build_forest_shrine():
    clear_scene()
    tex = generate_enemy_textures(
        "env_forest_shrine",
        body_rgb=(0.24, 0.34, 0.25),
        trim_rgb=(0.36, 0.44, 0.36),
        rune_rgb=(0.28, 0.96, 0.65),
        rough_body=0.84,
        rough_trim=0.65,
        metal_trim=0.18,
        seed=811,
    )
    mat = create_pbr_material("Mat_ForestShrine", tex, emission_strength=2.2)

    bm = bmesh.new()
    # Two-tier stone shrine dais
    append_static_bmesh(bm, xform((0, 0, 0.22)), lambda m: prim_cone_limb(m, 2.35, 2.10, 0.44, 8), "body")
    append_static_bmesh(bm, xform((0, 0, 0.56)), lambda m: prim_cone_limb(m, 1.75, 1.60, 0.28, 8), "trim")
    # 3 Curved elder-stone arch piers + capstone crown
    for i in range(3):
        ang = (i / 3.0) * math.pi * 2.0
        px = math.cos(ang) * 1.45
        py = math.sin(ang) * 1.45
        append_static_bmesh(bm, xform((px, py, 1.65), (0, 0, math.degrees(ang))), lambda m: prim_box(m, 0.28, 0.34, 1.15, 0.04, 2), "body")
        append_static_bmesh(bm, xform((px * 0.72, py * 0.72, 2.85), (25, 0, math.degrees(ang))), lambda m: prim_box(m, 0.22, 0.24, 0.65, 0.03, 1), "trim")
    # Center glowing Sylvan Seed crystal
    append_static_bmesh(bm, xform((0, 0, 1.55)), lambda m: prim_cone_limb(m, 0.42, 0.04, 1.05, 6), "rune")
    append_static_bmesh(bm, xform((0, 0, 2.95)), lambda m: prim_torus(m, 0.92, 0.14, 18, 8), "body")

    return finalize_and_export_static_prop(
        "Region_ForestShrine",
        bm,
        mat,
        os.path.join(ROOT_DIR, "assets", "source", "environment", "region_forest_shrine.blend"),
        os.path.join(ROOT_DIR, "assets", "source", "environment", "region_forest_shrine.glb"),
    )


# ---------------------------------------------------------------------------
# 3. EMBERFALL SUMMIT FORGE (assets/source/environment/region_ember_forge.glb)
# ---------------------------------------------------------------------------
def build_ember_forge():
    clear_scene()
    tex = generate_enemy_textures(
        "env_ember_forge",
        body_rgb=(0.18, 0.14, 0.14),
        trim_rgb=(0.44, 0.32, 0.24),
        rune_rgb=(1.0, 0.38, 0.08),
        rough_body=0.72,
        rough_trim=0.35,
        metal_trim=0.84,
        seed=821,
    )
    mat = create_pbr_material("Mat_EmberForge", tex, emission_strength=2.8)

    bm = bmesh.new()
    # Heavy basalt hearth base & crucible basin
    append_static_bmesh(bm, xform((0, 0, 0.28)), lambda m: prim_cone_limb(m, 2.45, 2.15, 0.56, 8), "body")
    append_static_bmesh(bm, xform((0, 0, 0.72)), lambda m: prim_torus(m, 1.42, 0.24, 16, 8), "trim")
    # Glowing molten crucible core
    append_static_bmesh(bm, xform((0, 0, 0.66)), lambda m: prim_cone_limb(m, 1.25, 1.15, 0.24, 12), "rune")
    # Central iron forge anvil
    append_static_bmesh(bm, xform((0, 0, 1.05)), lambda m: prim_box(m, 0.44, 0.28, 0.36, 0.04, 2), "trim")
    append_static_bmesh(bm, xform((0, 0, 1.38)), lambda m: prim_box(m, 0.68, 0.30, 0.14, 0.03, 2), "trim")
    # Twin buttress forge chimneys flanking North edge
    for sx in (-1.38, 1.38):
        append_static_bmesh(bm, xform((sx, 0.65, 1.75)), lambda m: prim_cone_limb(m, 0.44, 0.28, 2.8, 6), "body")
        append_static_bmesh(bm, xform((sx, 0.65, 3.05)), lambda m: prim_box(m, 0.36, 0.36, 0.18, 0.03, 1), "rune")

    return finalize_and_export_static_prop(
        "Region_EmberForge",
        bm,
        mat,
        os.path.join(ROOT_DIR, "assets", "source", "environment", "region_ember_forge.blend"),
        os.path.join(ROOT_DIR, "assets", "source", "environment", "region_ember_forge.glb"),
    )


# ---------------------------------------------------------------------------
# 4. ASTRAL FLOATING MONOLITH (assets/source/environment/region_astral_monolith.glb)
# ---------------------------------------------------------------------------
def build_astral_monolith():
    clear_scene()
    tex = generate_enemy_textures(
        "env_astral_monolith",
        body_rgb=(0.20, 0.22, 0.36),
        trim_rgb=(0.76, 0.68, 0.42),
        rune_rgb=(0.45, 0.90, 1.0),
        rough_body=0.45,
        rough_trim=0.22,
        metal_trim=0.88,
        seed=831,
    )
    mat = create_pbr_material("Mat_AstralMonolith", tex, emission_strength=2.6)

    bm = bmesh.new()
    # Tapered floating obelisk halves separated around a radiant starlight core
    append_static_bmesh(bm, xform((0, 0, -0.75), (180, 0, 0)), lambda m: prim_cone_limb(m, 0.72, 0.10, 1.4, 6), "body")
    append_static_bmesh(bm, xform((0, 0, 1.25)), lambda m: prim_cone_limb(m, 0.72, 0.08, 2.1, 6), "body")
    append_static_bmesh(bm, xform((0, 0, 0.15)), lambda m: prim_sphere(m, 0.42, 0.42, 0.42, 2), "rune")
    append_static_bmesh(bm, xform((0, 0, 0.15), (32, 22, 0)), lambda m: prim_torus(m, 1.08, 0.075, 22, 8), "trim")
    append_static_bmesh(bm, xform((0, 0, 0.15), (-48, 30, 15)), lambda m: prim_torus(m, 0.86, 0.055, 20, 6), "trim")

    return finalize_and_export_static_prop(
        "Region_AstralMonolith",
        bm,
        mat,
        os.path.join(ROOT_DIR, "assets", "source", "environment", "region_astral_monolith.blend"),
        os.path.join(ROOT_DIR, "assets", "source", "environment", "region_astral_monolith.glb"),
    )


def main():
    os.makedirs(TEX_DIR, exist_ok=True)
    n1 = build_npc_world_wanderer()
    n2 = build_forest_shrine()
    n3 = build_ember_forge()
    n4 = build_astral_monolith()
    print(f"M8 Blender assets generated: NPC({n1} LODs), ForestShrine({n2} LODs), EmberForge({n3} LODs), AstralMonolith({n4} LODs).")


if __name__ == "__main__":
    main()
