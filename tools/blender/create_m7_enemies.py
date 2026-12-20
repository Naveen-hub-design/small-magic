"""
Creates four original rigged, textured, animated M7 Enemy & Boss characters
in Blender 5.3.1 with LOD0/LOD1/LOD2 meshes, seamless 512x512 PBR atlases
(Albedo, Normal, ORM, Emissive), and reusable AnimationClips.

Outputs:
  assets/source/standard/enemy_arcane_stalker.{blend,glb}
  assets/source/standard/enemy_elemental_caster.{blend,glb}
  assets/source/standard/enemy_ancient_guardian.{blend,glb}
  assets/source/hero/boss_astral_warden.{blend,glb}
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

ROOT_DIR = os.path.abspath(os.path.join(THIS_DIR, "..", ".."))
TEX_DIR = os.path.join(ROOT_DIR, "assets", "source", "textures", "m7")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for col in list(bpy.data.collections):
        bpy.data.collections.remove(col)


def generate_enemy_textures(prefix, body_rgb, trim_rgb, rune_rgb, rough_body=0.58, rough_trim=0.30, metal_trim=0.82, seed=101):
    """Generates paired 512x512 Albedo, Normal, ORM, and Emissive RGBA PNGs with two horizontal atlas bands:
    bottom band (v: 0.0..0.55) = armored plates/fabric, top band (v: 0.55..0.82) = metallic trim,
    crest band (v: 0.82..1.0) = glowing rune conduit."""
    size = 512
    noise_a = fbm_noise(size, size, seed=seed, octaves=(8, 16, 32, 64))
    noise_b = fbm_noise(size, size, seed=seed + 17, octaves=(16, 32, 64))

    yy = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)[:, None]
    v = 1.0 - yy  # match bottom-left UV V coordinate
    xx = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)[None, :]

    albedo = np.zeros((size, size, 4), dtype=np.float32)
    albedo[..., 3] = 1.0
    orm = np.zeros((size, size, 4), dtype=np.float32)
    orm[..., 3] = 1.0
    emissive = np.zeros((size, size, 4), dtype=np.float32)
    emissive[..., 3] = 1.0
    height = np.zeros((size, size), dtype=np.float32)

    # Panel weave / stone micro-grooves
    grooves = 0.5 + 0.5 * np.sin(xx * math.pi * 24.0) * np.cos(v * math.pi * 20.0)
    mask_trim = (v >= 0.55) & (v < 0.82)
    mask_rune = v >= 0.82

    # Base body band
    for c in range(3):
        albedo[..., c] = np.clip(body_rgb[c] * (0.82 + 0.34 * noise_a + 0.08 * grooves), 0.02, 0.96)
    orm[..., 0] = np.clip(0.78 + 0.20 * noise_b, 0.4, 1.0)  # AO
    orm[..., 1] = np.clip(rough_body + (noise_a - 0.5) * 0.14, 0.12, 0.92)  # Roughness
    orm[..., 2] = 0.12  # Slight semi-mineral sheen
    height[:] = 0.35 + 0.38 * noise_a + 0.12 * grooves

    # Trim band
    for c in range(3):
        albedo[..., c] = np.where(mask_trim, np.clip(trim_rgb[c] * (0.86 + 0.26 * noise_b), 0.04, 0.98), albedo[..., c])
    orm[..., 1] = np.where(mask_trim, np.clip(rough_trim + (noise_b - 0.5) * 0.08, 0.10, 0.70), orm[..., 1])
    orm[..., 2] = np.where(mask_trim, metal_trim, orm[..., 2])
    height[:] = np.where(mask_trim, 0.58 + 0.26 * noise_b, height)

    # Rune emissive band + subtle etched circuit veins
    vein = np.exp(-((np.abs(np.sin(xx * math.pi * 10.0) + np.sin(v * math.pi * 14.0) * 0.45)) * 7.0))
    for c in range(3):
        rune_val = np.clip(rune_rgb[c] * (0.72 + 0.38 * vein), 0.0, 1.0)
        albedo[..., c] = np.where(mask_rune, rune_val * 0.55 + 0.12, albedo[..., c])
        emissive[..., c] = np.where(mask_rune, rune_val, rune_val * vein * 0.18)
    orm[..., 1] = np.where(mask_rune, 0.18, orm[..., 1])
    orm[..., 2] = np.where(mask_rune, 0.10, orm[..., 2])
    height[:] = np.where(mask_rune, 0.85 - 0.3 * vein, height)

    paths = {
        "albedo": os.path.join(TEX_DIR, f"{prefix}_albedo.png"),
        "normal": os.path.join(TEX_DIR, f"{prefix}_normal.png"),
        "orm": os.path.join(TEX_DIR, f"{prefix}_orm.png"),
        "emissive": os.path.join(TEX_DIR, f"{prefix}_emissive.png"),
    }
    write_png_rgba(paths["albedo"], np.clip(albedo * 255.0, 0, 255).astype(np.uint8))
    write_png_rgba(paths["normal"], height_to_normal(height, strength=2.6))
    write_png_rgba(paths["orm"], np.clip(orm * 255.0, 0, 255).astype(np.uint8))
    write_png_rgba(paths["emissive"], np.clip(emissive * 255.0, 0, 255).astype(np.uint8))
    return paths


def create_pbr_material(mat_name, tex_paths, emission_strength=2.2):
    mat = bpy.data.materials.new(name=mat_name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    bsdf.inputs["Emission Strength"].default_value = emission_strength
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")

    def add_img(filepath, colorspace, name_override):
        img = bpy.data.images.load(filepath)
        img.name = name_override
        img.colorspace_settings.name = colorspace
        img.pack()
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = img
        nt.links.new(tex_coord.outputs["UV"], node.inputs["Vector"])
        return node

    prefix = mat_name.lower()
    alb = add_img(tex_paths["albedo"], "sRGB", f"{prefix}_albedo")
    norm = add_img(tex_paths["normal"], "Non-Color", f"{prefix}_normal")
    orm = add_img(tex_paths["orm"], "Non-Color", f"{prefix}_orm")
    emi = add_img(tex_paths["emissive"], "sRGB", f"{prefix}_emissive")

    nt.links.new(alb.outputs["Color"], bsdf.inputs["Base Color"])

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.85
    nt.links.new(norm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    nt.links.new(emi.outputs["Color"], bsdf.inputs["Emission Color"])
    return mat


def append_bmesh_part(bm, mat_tf, builder_fn, bone_name, band="body", bone_index_map=None, deform_layer=None):
    """Appends a parameterized bmesh primitive transformed by mat_tf, paints band UVs, and tags vertex weights."""
    tmp = bmesh.new()
    builder_fn(tmp)
    tmp.transform(mat_tf)

    # Compute local UVs matching atlas bands:
    # body: v in [0.06, 0.50], trim: v in [0.58, 0.78], rune: v in [0.85, 0.96]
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
            u = 0.08 + 0.84 * (((co.x - min_x) / span_x + (co.y - min_x * 0.2)) % 1.0)
            v = v_min + (v_max - v_min) * ((co.z - min_z) / span_z)
            loop[tmp_uv].uv = (max(0.02, min(0.98, u)), max(0.02, min(0.98, v)))

    # Copy into main bmesh
    vert_map = {}
    main_uv = bm.loops.layers.uv.verify()
    gidx = bone_index_map[bone_name]
    for v in tmp.verts:
        nv = bm.verts.new(v.co)
        nv[deform_layer][gidx] = 1.0
        vert_map[v] = nv

    for face in tmp.faces:
        try:
            nf = bm.faces.new([vert_map[l.vert] for l in face.loops])
            nf.smooth = True
            for nl, ol in zip(nf.loops, face.loops):
                nl[main_uv].uv = ol[tmp_uv].uv
        except ValueError:
            pass
    tmp.free()


def xform(pos=(0, 0, 0), rot_deg=(0, 0, 0), scale=(1, 1, 1)):
    t = Matrix.Translation(Vector(pos))
    r = Euler((math.radians(rot_deg[0]), math.radians(rot_deg[1]), math.radians(rot_deg[2])), "XYZ").to_matrix().to_4x4()
    s = Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
    return t @ r @ s


def prim_box(bm, rx=0.2, ry=0.2, rz=0.2, bevel=0.025, sub=2):
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(rx * 2, ry * 2, rz * 2), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=min(bevel, min(rx, ry, rz) * 0.45), segments=sub, affect="EDGES")


def prim_cone_limb(bm, r1=0.14, r2=0.10, depth=0.4, segs=10):
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)


def prim_sphere(bm, rx=0.18, ry=0.18, rz=0.18, sub=2):
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1.0)
    bmesh.ops.scale(bm, vec=(rx, ry, rz), verts=bm.verts)


def prim_torus(bm, major_r=0.55, minor_r=0.045, major_seg=24, minor_seg=8):
    verts_grid = []
    for i in range(major_seg):
        theta = (2.0 * math.pi * i) / major_seg
        cx, cz = math.cos(theta) * major_r, math.sin(theta) * major_r
        ring = []
        for j in range(minor_seg):
            phi = (2.0 * math.pi * j) / minor_seg
            r = major_r + math.cos(phi) * minor_r
            vx = math.cos(theta) * r
            vz = math.sin(theta) * r
            vy = math.sin(phi) * minor_r
            ring.append(bm.verts.new((vx, vy, vz)))
        verts_grid.append(ring)
    for i in range(major_seg):
        ni = (i + 1) % major_seg
        for j in range(minor_seg):
            nj = (j + 1) % minor_seg
            bm.faces.new([verts_grid[i][j], verts_grid[ni][j], verts_grid[ni][nj], verts_grid[i][nj]])


def create_armature_from_spec(name, bone_specs):
    """bone_specs: list of (bone_name, parent_name, head_xyz, tail_xyz, use_deform)"""
    arm_data = bpy.data.armatures.new(name)
    arm_obj = bpy.data.objects.new(name, arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    ebones = {}
    for bname, parent, head, tail, deform in bone_specs:
        eb = arm_data.edit_bones.new(bname)
        eb.head = Vector(head)
        eb.tail = Vector(tail)
        eb.use_deform = deform
        if parent and parent in ebones:
            eb.parent = ebones[parent]
        ebones[bname] = eb

    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "QUATERNION"
    return arm_obj


def finalize_skinned_lods(mesh_name_prefix, bm, material, arm_obj, bone_names, lod_ratios=(1.0, 0.54, 0.27)):
    """Triangulates clean manifold geometry, builds LOD0/LOD1/LOD2, validates mesh integrity, and normalizes unit skin weights."""
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0015)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh0 = bpy.data.meshes.new(f"{mesh_name_prefix}_LOD0")
    bm.to_mesh(mesh0)
    bm.free()
    mesh0.validate(verbose=False)

    obj0 = bpy.data.objects.new(f"{mesh_name_prefix}_LOD0", mesh0)
    bpy.context.scene.collection.objects.link(obj0)
    obj0.data.materials.append(material)

    for bname in bone_names:
        obj0.vertex_groups.new(name=bname)

    def sanitize_weights(obj):
        obj.data.validate(verbose=False)
        vg_hips = obj.vertex_groups.get("Hips") or obj.vertex_groups[0]
        for v in obj.data.vertices:
            weights = [(g.group, max(0.0, g.weight)) for g in v.groups if g.weight > 1e-6]
            weights.sort(key=lambda x: x[1], reverse=True)
            weights = weights[:4]
            s = sum(w for _, w in weights)
            if s <= 1e-6:
                vg_hips.add([v.index], 1.0, "REPLACE")
            elif abs(s - 1.0) > 1e-4 or len(weights) != len(v.groups):
                for g in list(v.groups):
                    obj.vertex_groups[g.group].remove([v.index])
                for gidx, w in weights:
                    obj.vertex_groups[gidx].add([v.index], w / s, "REPLACE")

        mod = obj.modifiers.new("Armature", "ARMATURE")
        mod.object = arm_obj
        obj.parent = arm_obj

    objs = [obj0]
    for lod_idx, ratio in enumerate(lod_ratios[1:], start=1):
        dup = obj0.copy()
        dup.data = obj0.data.copy()
        dup.data.name = f"{mesh_name_prefix}_LOD{lod_idx}"
        dup.name = f"{mesh_name_prefix}_LOD{lod_idx}"
        bpy.context.scene.collection.objects.link(dup)
        dec = dup.modifiers.new("Decimate", "DECIMATE")
        dec.decimate_type = "COLLAPSE"
        dec.ratio = ratio
        dec.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=dec.name)
        dup.data.validate(verbose=False)
        objs.append(dup)

    for obj in objs:
        sanitize_weights(obj)

    return objs


def keyframe_enemy_clip(arm_obj, clip_name, num_frames, cyclic, pose_fn):
    """Keyframes clean procedural skeletal actions across frames matching Blender 5.3 NLA/ACTIONS glTF export."""
    if not arm_obj.animation_data:
        arm_obj.animation_data_create()
    act = bpy.data.actions.new(name=clip_name)
    arm_obj.animation_data.action = act

    pbones = {pb.name: pb for pb in arm_obj.pose.bones}
    fps = 24
    bpy.context.scene.render.fps = fps

    step = max(1, num_frames // 8)
    frames = list(range(0, num_frames + 1, step))
    if frames[-1] != num_frames:
        frames.append(num_frames)

    prev_quats = {}
    for fr in frames:
        t = 0.0 if (cyclic and fr == num_frames) else fr / max(1, num_frames)
        rots_deg, locs = pose_fn(t)
        for bname, pb in pbones.items():
            rx, ry, rz = rots_deg.get(bname, (0.0, 0.0, 0.0))
            q = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_quaternion()
            if bname in prev_quats and q.dot(prev_quats[bname]) < 0.0:
                q.negate()
            prev_quats[bname] = q.copy()
            pb.rotation_quaternion = q
            pb.location = Vector(locs.get(bname, (0.0, 0.0, 0.0)))
            pb.keyframe_insert(data_path="rotation_quaternion", frame=fr)
            if bname in ("Root", "Hips"):
                pb.keyframe_insert(data_path="location", frame=fr)

    return act


def export_asset(arm_obj, lod_objs, blend_path, glb_path):
    # Reset rest pose before save/export
    for pb in arm_obj.pose.bones:
        pb.rotation_quaternion = Euler((0, 0, 0), "XYZ").to_quaternion()
        pb.location = Vector((0, 0, 0))

    os.makedirs(os.path.dirname(blend_path), exist_ok=True)
    os.makedirs(os.path.dirname(glb_path), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    for o in lod_objs:
        o.select_set(True)

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_tangents=True,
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


# ---------------------------------------------------------------------------
# 1. ARCANE STALKER (enemy_arcane_stalker)
# ---------------------------------------------------------------------------
def build_arcane_stalker():
    clear_scene()
    tex = generate_enemy_textures(
        "enemy_stalker",
        body_rgb=(0.11, 0.12, 0.20),
        trim_rgb=(0.48, 0.50, 0.64),
        rune_rgb=(0.86, 0.34, 1.0),
        rough_body=0.44,
        rough_trim=0.24,
        metal_trim=0.86,
        seed=201,
    )
    mat = create_pbr_material("Mat_ArcaneStalker", tex, emission_strength=2.5)

    specs = [
        ("Root", None, (0, 0, 0), (0, 0, 0.22), False),
        ("Hips", "Root", (0, 0, 0.86), (0, 0.04, 1.04), True),
        ("Spine", "Hips", (0, 0.04, 1.04), (0, -0.06, 1.32), True),
        ("Chest", "Spine", (0, -0.06, 1.32), (0, -0.14, 1.54), True),
        ("Head", "Chest", (0, -0.14, 1.54), (0, -0.24, 1.76), True),
        ("Arm_L", "Chest", (0.28, -0.10, 1.44), (0.42, -0.24, 1.08), True),
        ("Blade_L", "Arm_L", (0.42, -0.24, 1.08), (0.46, -0.62, 0.94), True),
        ("Arm_R", "Chest", (-0.28, -0.10, 1.44), (-0.42, -0.24, 1.08), True),
        ("Blade_R", "Arm_R", (-0.42, -0.24, 1.08), (-0.46, -0.62, 0.94), True),
        ("Leg_L", "Hips", (0.16, 0.02, 0.86), (0.20, 0.0, 0.08), True),
        ("Leg_R", "Hips", (-0.16, 0.02, 0.86), (-0.20, 0.0, 0.08), True),
        ("Tail", "Hips", (0, 0.14, 0.88), (0, 0.68, 1.08), True),
    ]
    arm_obj = create_armature_from_spec("ArcaneStalker_Rig", specs)
    bnames = [s[0] for s in specs]
    bmap = {n: i for i, n in enumerate(bnames)}

    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()
    bm.loops.layers.uv.verify()

    # Pelvis & hunched torso + dorsal fins
    append_bmesh_part(bm, xform((0, 0.02, 0.90), (8, 0, 0)), lambda m: prim_box(m, 0.18, 0.13, 0.13, 0.03), "Hips", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.02, 1.18), (18, 0, 0)), lambda m: prim_cone_limb(m, 0.15, 0.21, 0.34, 8), "Spine", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.10, 1.42), (24, 0, 0)), lambda m: prim_box(m, 0.24, 0.16, 0.16, 0.035), "Chest", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, 0.08, 1.48), (-28, 0, 0)), lambda m: prim_cone_limb(m, 0.06, 0.012, 0.34, 6), "Chest", "rune", bmap, dl)
    # Horned predator skull + glowing slit visor
    append_bmesh_part(bm, xform((0, -0.22, 1.62), (16, 0, 0)), lambda m: prim_cone_limb(m, 0.14, 0.07, 0.28, 7), "Head", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.32, 1.61)), lambda m: prim_box(m, 0.09, 0.03, 0.025, 0.006, 1), "Head", "rune", bmap, dl)
    for sx in (-1, 1):
        append_bmesh_part(bm, xform((sx * 0.11, -0.10, 1.76), (-42, sx * 16, 0)), lambda m: prim_cone_limb(m, 0.045, 0.008, 0.28, 6), "Head", "trim", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.32, -0.14, 1.32), (18, 0, sx * 12)), lambda m: prim_cone_limb(m, 0.085, 0.06, 0.38, 8), f"Arm_{'L' if sx > 0 else 'R'}", "body", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.44, -0.44, 0.98), (72, 0, sx * 8)), lambda m: prim_cone_limb(m, 0.06, 0.008, 0.56, 4), f"Blade_{'L' if sx > 0 else 'R'}", "rune", bmap, dl)
        # Digitigrade legs
        append_bmesh_part(bm, xform((sx * 0.18, 0.02, 0.62), (-22, 0, 0)), lambda m: prim_cone_limb(m, 0.11, 0.075, 0.42, 8), f"Leg_{'L' if sx > 0 else 'R'}", "body", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.19, 0.06, 0.24), (18, 0, 0)), lambda m: prim_cone_limb(m, 0.075, 0.05, 0.44, 8), f"Leg_{'L' if sx > 0 else 'R'}", "trim", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.19, -0.04, 0.05)), lambda m: prim_box(m, 0.08, 0.14, 0.045, 0.015, 1), f"Leg_{'L' if sx > 0 else 'R'}", "body", bmap, dl)
    # Articulated void tail
    append_bmesh_part(bm, xform((0, 0.36, 0.96), (-68, 0, 0)), lambda m: prim_cone_limb(m, 0.07, 0.015, 0.54, 7), "Tail", "rune", bmap, dl)

    lods = finalize_skinned_lods("Enemy_ArcaneStalker", bm, mat, arm_obj, bnames, lod_ratios=(1.0, 0.54, 0.28))

    def pose_stalker_idle(t):
        b = math.sin(t * math.pi * 2)
        return (
            {"Spine": (4 * b, 0, 0), "Arm_L": (-8 + 6 * b, 0, 0), "Arm_R": (-8 - 6 * b, 0, 0), "Tail": (12 * b, 8 * math.cos(t * math.pi * 2), 0)},
            {"Hips": (0, 0, -0.03 * b)},
        )

    def pose_stalker_run(t):
        s = math.sin(t * math.pi * 2)
        return (
            {"Spine": (18, 10 * s, 0), "Leg_L": (-34 * s, 0, 0), "Leg_R": (34 * s, 0, 0), "Arm_L": (38 * s, 0, -10), "Arm_R": (-38 * s, 0, 10), "Tail": (-14 * s, 16 * math.cos(t * math.pi * 2), 0)},
            {"Hips": (0, 0, 0.05 * abs(s))},
        )

    def pose_stalker_telegraph(t):
        p = min(1.0, t * 1.4)
        return (
            {"Spine": (-16 * p, -20 * p, 0), "Arm_L": (-55 * p, 0, -28 * p), "Arm_R": (-55 * p, 0, 28 * p), "Blade_L": (-35 * p, 0, 0), "Blade_R": (-35 * p, 0, 0)},
            {"Hips": (0, 0.06 * p, -0.10 * p)},
        )

    def pose_stalker_attack(t):
        slash = math.sin(min(1.0, t * 1.5) * math.pi)
        return (
            {"Spine": (30 * slash, 26 * slash, 0), "Arm_L": (65 * slash, 0, 22 * slash), "Arm_R": (65 * slash, 0, -22 * slash), "Blade_L": (42 * slash, 0, 0), "Blade_R": (42 * slash, 0, 0)},
            {"Hips": (0, -0.12 * slash, -0.04 * slash)},
        )

    def pose_stalker_dodge(t):
        s = math.sin(t * math.pi)
        return ({"Spine": (24 * s, -22 * s, 18 * s), "Arm_L": (25 * s, 0, -25 * s)}, {"Hips": (0.18 * s, 0, -0.14 * s)})

    def pose_stalker_stagger(t):
        s = math.sin(t * math.pi)
        return ({"Spine": (-32 * s, 14 * s, 0), "Head": (-28 * s, 0, 0), "Arm_L": (-20 * s, 0, -35 * s), "Arm_R": (-20 * s, 0, 35 * s)}, {"Hips": (0, 0.1 * s, -0.08 * s)})

    def pose_stalker_death(t):
        f = min(1.0, t * 1.25)
        return ({"Hips": (82 * f, 0, 12 * f), "Spine": (24 * f, 0, 0), "Arm_L": (30 * f, 0, -50 * f), "Arm_R": (30 * f, 0, 50 * f)}, {"Hips": (0, 0, -0.72 * f)})

    for cname, nf, cyc, fn in [
        ("Idle", 24, True, pose_stalker_idle),
        ("Patrol", 24, True, lambda t: pose_stalker_run(t)),
        ("Walk", 24, True, lambda t: pose_stalker_run(t)),
        ("Run", 18, True, pose_stalker_run),
        ("Telegraph", 12, False, pose_stalker_telegraph),
        ("Attack", 14, False, pose_stalker_attack),
        ("Dodge", 12, False, pose_stalker_dodge),
        ("Stagger", 16, False, pose_stalker_stagger),
        ("Death", 20, False, pose_stalker_death),
    ]:
        keyframe_enemy_clip(arm_obj, cname, nf, cyc, fn)

    export_asset(
        arm_obj,
        lods,
        os.path.join(ROOT_DIR, "assets", "source", "standard", "enemy_arcane_stalker.blend"),
        os.path.join(ROOT_DIR, "assets", "source", "standard", "enemy_arcane_stalker.glb"),
    )
    return len(lods)


# ---------------------------------------------------------------------------
# 2. ELEMENTAL CASTER (enemy_elemental_caster)
# ---------------------------------------------------------------------------
def build_elemental_caster():
    clear_scene()
    tex = generate_enemy_textures(
        "enemy_caster",
        body_rgb=(0.14, 0.19, 0.34),
        trim_rgb=(0.76, 0.56, 0.24),
        rune_rgb=(1.0, 0.52, 0.20),
        rough_body=0.66,
        rough_trim=0.28,
        metal_trim=0.80,
        seed=307,
    )
    mat = create_pbr_material("Mat_ElementalCaster", tex, emission_strength=2.6)

    specs = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25), False),
        ("Hips", "Root", (0, 0, 0.98), (0, 0, 1.18), True),
        ("LowerRobe", "Hips", (0, 0, 0.96), (0, 0, 0.22), True),
        ("Spine", "Hips", (0, 0, 1.18), (0, 0, 1.56), True),
        ("Head", "Spine", (0, 0, 1.56), (0, 0, 1.88), True),
        ("Halo", "Spine", (0, 0.22, 1.54), (0, 0.24, 1.90), True),
        ("Arm_L", "Spine", (0.28, 0, 1.48), (0.48, -0.18, 1.38), True),
        ("Orb_L", "Arm_L", (0.50, -0.26, 1.42), (0.50, -0.32, 1.56), True),
        ("Arm_R", "Spine", (-0.28, 0, 1.48), (-0.42, -0.20, 1.18), True),
        ("Staff_R", "Arm_R", (-0.44, -0.24, 1.16), (-0.44, -0.28, 1.86), True),
    ]
    arm_obj = create_armature_from_spec("ElementalCaster_Rig", specs)
    bnames = [s[0] for s in specs]
    bmap = {n: i for i, n in enumerate(bnames)}

    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()
    bm.loops.layers.uv.verify()

    # Floating flared mage robe skirt
    append_bmesh_part(bm, xform((0, 0, 0.60)), lambda m: prim_cone_limb(m, 0.38, 0.18, 0.78, 12), "LowerRobe", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, 0, 0.96)), lambda m: prim_torus(m, 0.22, 0.035, 16, 6), "Hips", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0, 0, 1.32)), lambda m: prim_cone_limb(m, 0.19, 0.26, 0.44, 10), "Spine", "body", bmap, dl)
    # Hooded crest & glowing visage
    append_bmesh_part(bm, xform((0, 0.02, 1.72), (-14, 0, 0)), lambda m: prim_cone_limb(m, 0.22, 0.05, 0.38, 9), "Head", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.10, 1.66)), lambda m: prim_sphere(m, 0.08, 0.08, 0.11, 2), "Head", "rune", bmap, dl)
    # Dorsal celestial ring conduit
    append_bmesh_part(bm, xform((0, 0.24, 1.56), (90, 0, 0)), lambda m: prim_torus(m, 0.36, 0.03, 24, 6), "Halo", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0, 0.24, 1.94)), lambda m: prim_sphere(m, 0.06, 0.06, 0.10, 1), "Halo", "rune", bmap, dl)
    # Left hand floating focus orb
    append_bmesh_part(bm, xform((0.36, -0.08, 1.44), (72, 0, -28)), lambda m: prim_cone_limb(m, 0.08, 0.055, 0.36, 8), "Arm_L", "body", bmap, dl)
    append_bmesh_part(bm, xform((0.50, -0.26, 1.52)), lambda m: prim_sphere(m, 0.12, 0.12, 0.12, 2), "Orb_L", "rune", bmap, dl)
    # Right arm + catalyst wand
    append_bmesh_part(bm, xform((-0.34, -0.08, 1.34), (48, 0, 22)), lambda m: prim_cone_limb(m, 0.08, 0.055, 0.36, 8), "Arm_R", "body", bmap, dl)
    append_bmesh_part(bm, xform((-0.44, -0.26, 1.44)), lambda m: prim_cone_limb(m, 0.03, 0.022, 1.05, 8), "Staff_R", "trim", bmap, dl)
    append_bmesh_part(bm, xform((-0.44, -0.26, 1.98)), lambda m: prim_cone_limb(m, 0.08, 0.01, 0.22, 6), "Staff_R", "rune", bmap, dl)

    lods = finalize_skinned_lods("Enemy_ElementalCaster", bm, mat, arm_obj, bnames, lod_ratios=(1.0, 0.55, 0.28))

    def pose_caster_idle(t):
        f = math.sin(t * math.pi * 2)
        return (
            {"Halo": (0, 25 * f, 0), "Arm_L": (8 * f, 0, 0), "Orb_L": (0, 90 * t, 0)},
            {"Hips": (0, 0, 0.08 * f)},
        )

    def pose_caster_move(t):
        f = math.sin(t * math.pi * 2)
        return (
            {"Spine": (14, 0, 0), "LowerRobe": (-18, 0, 0), "Halo": (10, 35 * f, 0)},
            {"Hips": (0, 0, 0.06 * f)},
        )

    def pose_caster_retreat(t):
        f = math.sin(t * math.pi * 2)
        return (
            {"Spine": (-16, 0, 0), "LowerRobe": (20, 0, 0), "Arm_L": (-35, 0, 18), "Arm_R": (-35, 0, -18)},
            {"Hips": (0, 0.08 * f, 0.04)},
        )

    def pose_caster_telegraph(t):
        p = min(1.0, t * 1.35)
        return (
            {"Spine": (-14 * p, 0, 0), "Arm_L": (-62 * p, 0, -18 * p), "Arm_R": (-58 * p, 0, 18 * p), "Halo": (0, 180 * p, 0)},
            {"Hips": (0, 0, 0.14 * p)},
        )

    def pose_caster_cast(t):
        s = math.sin(min(1.0, t * 1.5) * math.pi)
        return (
            {"Spine": (24 * s, 0, 0), "Arm_L": (48 * s, 0, 12 * s), "Arm_R": (48 * s, 0, -12 * s)},
            {"Hips": (0, -0.10 * s, 0.06)},
        )

    def pose_caster_stagger(t):
        s = math.sin(t * math.pi)
        return ({"Spine": (-26 * s, 16 * s, 0), "Head": (-22 * s, 0, 0)}, {"Hips": (0, 0.08 * s, -0.08 * s)})

    def pose_caster_death(t):
        f = min(1.0, t * 1.25)
        return ({"Hips": (78 * f, 0, 16 * f), "Arm_L": (25 * f, 0, -45 * f), "Arm_R": (25 * f, 0, 45 * f)}, {"Hips": (0, 0, -0.82 * f)})

    for cname, nf, cyc, fn in [
        ("Idle", 24, True, pose_caster_idle),
        ("Patrol", 24, True, pose_caster_move),
        ("Walk", 24, True, pose_caster_move),
        ("MaintainDistance", 24, True, pose_caster_move),
        ("Retreat", 18, True, pose_caster_retreat),
        ("Telegraph", 14, False, pose_caster_telegraph),
        ("Cast", 16, False, pose_caster_cast),
        ("ApplyStatus", 14, False, pose_caster_idle),
        ("Stagger", 16, False, pose_caster_stagger),
        ("Death", 22, False, pose_caster_death),
    ]:
        keyframe_enemy_clip(arm_obj, cname, nf, cyc, fn)

    export_asset(
        arm_obj,
        lods,
        os.path.join(ROOT_DIR, "assets", "source", "standard", "enemy_elemental_caster.blend"),
        os.path.join(ROOT_DIR, "assets", "source", "standard", "enemy_elemental_caster.glb"),
    )
    return len(lods)


# ---------------------------------------------------------------------------
# 3. ANCIENT GUARDIAN (enemy_ancient_guardian)
# ---------------------------------------------------------------------------
def build_ancient_guardian():
    clear_scene()
    tex = generate_enemy_textures(
        "enemy_guardian",
        body_rgb=(0.30, 0.34, 0.30),
        trim_rgb=(0.70, 0.52, 0.23),
        rune_rgb=(1.0, 0.78, 0.26),
        rough_body=0.78,
        rough_trim=0.34,
        metal_trim=0.84,
        seed=409,
    )
    mat = create_pbr_material("Mat_AncientGuardian", tex, emission_strength=2.1)

    specs = [
        ("Root", None, (0, 0, 0), (0, 0, 0.25), False),
        ("Hips", "Root", (0, 0, 1.05), (0, 0, 1.32), True),
        ("Spine", "Hips", (0, 0, 1.32), (0, 0, 1.88), True),
        ("Head", "Spine", (0, -0.05, 1.88), (0, -0.05, 2.26), True),
        ("Arm_L", "Spine", (0.56, 0, 1.82), (0.64, -0.10, 1.18), True),
        ("Shield_L", "Arm_L", (0.72, -0.16, 1.24), (0.72, -0.22, 1.72), True),
        ("Arm_R", "Spine", (-0.56, 0, 1.82), (-0.64, -0.12, 1.16), True),
        ("Hammer_R", "Arm_R", (-0.66, -0.20, 1.12), (-0.66, -0.88, 1.12), True),
        ("Leg_L", "Hips", (0.28, 0, 1.05), (0.28, 0, 0.08), True),
        ("Leg_R", "Hips", (-0.28, 0, 1.05), (-0.28, 0, 0.08), True),
    ]
    arm_obj = create_armature_from_spec("AncientGuardian_Rig", specs)
    bnames = [s[0] for s in specs]
    bmap = {n: i for i, n in enumerate(bnames)}

    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()
    bm.loops.layers.uv.verify()

    # Massive stone-bronze torso & core
    append_bmesh_part(bm, xform((0, 0, 1.12)), lambda m: prim_box(m, 0.36, 0.24, 0.20, 0.04), "Hips", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, 0, 1.56)), lambda m: prim_box(m, 0.48, 0.30, 0.32, 0.05), "Spine", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.26, 1.58)), lambda m: prim_box(m, 0.14, 0.06, 0.18, 0.02, 1), "Spine", "rune", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.04, 2.04)), lambda m: prim_box(m, 0.20, 0.22, 0.22, 0.04), "Head", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.22, 2.05)), lambda m: prim_box(m, 0.12, 0.04, 0.04, 0.008, 1), "Head", "rune", bmap, dl)

    # Pauldrons, heavy legs, Left Kite Shield, Right Siege Warhammer
    for sx in (-1, 1):
        bone_arm = f"Arm_{'L' if sx > 0 else 'R'}"
        bone_leg = f"Leg_{'L' if sx > 0 else 'R'}"
        append_bmesh_part(bm, xform((sx * 0.56, 0, 1.78)), lambda m: prim_box(m, 0.22, 0.22, 0.20, 0.04), bone_arm, "trim", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.60, -0.06, 1.38)), lambda m: prim_box(m, 0.13, 0.14, 0.30, 0.03), bone_arm, "body", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.28, 0, 0.54)), lambda m: prim_cone_limb(m, 0.18, 0.22, 0.96, 8), bone_leg, "body", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.28, -0.05, 0.08)), lambda m: prim_box(m, 0.18, 0.22, 0.08, 0.02, 1), bone_leg, "trim", bmap, dl)

    # Great Kite Shield on Shield_L
    append_bmesh_part(bm, xform((0.76, -0.18, 1.38)), lambda m: prim_box(m, 0.06, 0.38, 0.60, 0.025, 1), "Shield_L", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0.81, -0.18, 1.38)), lambda m: prim_box(m, 0.02, 0.14, 0.32, 0.01, 1), "Shield_L", "rune", bmap, dl)

    # Great Warhammer on Hammer_R
    append_bmesh_part(bm, xform((-0.66, -0.45, 1.12), (90, 0, 0)), lambda m: prim_cone_limb(m, 0.04, 0.04, 1.12, 8), "Hammer_R", "trim", bmap, dl)
    append_bmesh_part(bm, xform((-0.66, -0.96, 1.12)), lambda m: prim_box(m, 0.24, 0.20, 0.30, 0.03), "Hammer_R", "body", bmap, dl)
    append_bmesh_part(bm, xform((-0.66, -0.96, 1.12)), lambda m: prim_box(m, 0.26, 0.12, 0.12, 0.01, 1), "Hammer_R", "rune", bmap, dl)

    lods = finalize_skinned_lods("Enemy_AncientGuardian", bm, mat, arm_obj, bnames, lod_ratios=(1.0, 0.56, 0.28))

    def pose_guardian_idle(t):
        b = math.sin(t * math.pi * 2)
        return ({"Spine": (3 * b, 0, 0), "Arm_L": (0, 0, 6 * b), "Arm_R": (-6 * b, 0, 0)}, {"Hips": (0, 0, -0.025 * b)})

    def pose_guardian_walk(t):
        s = math.sin(t * math.pi * 2)
        return ({"Leg_L": (-24 * s, 0, 0), "Leg_R": (24 * s, 0, 0), "Spine": (6, 8 * s, 0)}, {"Hips": (0, 0, 0.04 * abs(s))})

    def pose_guardian_telegraph(t):
        p = min(1.0, t * 1.25)
        return ({"Spine": (-18 * p, -22 * p, 0), "Arm_R": (-110 * p, 0, 18 * p), "Arm_L": (-24 * p, 14 * p, 0)}, {"Hips": (0, 0.06 * p, -0.06 * p)})

    def pose_guardian_attack(t):
        s = math.sin(min(1.0, t * 1.45) * math.pi)
        return ({"Spine": (34 * s, 28 * s, 0), "Arm_R": (72 * s, 0, -14 * s), "Hammer_R": (30 * s, 0, 0)}, {"Hips": (0, -0.10 * s, -0.10 * s)})

    def pose_guardian_defend(t):
        p = min(1.0, t * 2.5)
        return ({"Arm_L": (-42 * p, 58 * p, -32 * p), "Shield_L": (0, 42 * p, 0), "Spine": (10 * p, -22 * p, 0)}, {"Hips": (0, 0, -0.12 * p)})

    def pose_guardian_stagger(t):
        s = math.sin(t * math.pi)
        return ({"Spine": (-26 * s, 16 * s, 0), "Arm_L": (-18 * s, 0, -24 * s), "Arm_R": (-18 * s, 0, 24 * s)}, {"Hips": (0, 0.08 * s, -0.06 * s)})

    def pose_guardian_death(t):
        f = min(1.0, t * 1.25)
        return ({"Hips": (84 * f, 0, -14 * f), "Arm_L": (25 * f, 0, -40 * f), "Arm_R": (25 * f, 0, 40 * f)}, {"Hips": (0, 0, -0.88 * f)})

    for cname, nf, cyc, fn in [
        ("Idle", 24, True, pose_guardian_idle),
        ("Patrol", 28, True, pose_guardian_walk),
        ("Walk", 26, True, pose_guardian_walk),
        ("Telegraph", 16, False, pose_guardian_telegraph),
        ("Attack", 16, False, pose_guardian_attack),
        ("Attack_Heavy", 20, False, pose_guardian_attack),
        ("Defend", 18, False, pose_guardian_defend),
        ("Recover", 18, False, pose_guardian_idle),
        ("Stagger", 18, False, pose_guardian_stagger),
        ("Death", 24, False, pose_guardian_death),
    ]:
        keyframe_enemy_clip(arm_obj, cname, nf, cyc, fn)

    export_asset(
        arm_obj,
        lods,
        os.path.join(ROOT_DIR, "assets", "source", "standard", "enemy_ancient_guardian.blend"),
        os.path.join(ROOT_DIR, "assets", "source", "standard", "enemy_ancient_guardian.glb"),
    )
    return len(lods)


# ---------------------------------------------------------------------------
# 4. THE ANCIENT ASTRAL WARDEN BOSS (boss_astral_warden)
# ---------------------------------------------------------------------------
def build_astral_warden_boss():
    clear_scene()
    tex = generate_enemy_textures(
        "boss_astral_warden",
        body_rgb=(0.12, 0.16, 0.30),
        trim_rgb=(0.86, 0.72, 0.34),
        rune_rgb=(0.32, 0.92, 1.0),
        rough_body=0.42,
        rough_trim=0.22,
        metal_trim=0.90,
        seed=521,
    )
    mat = create_pbr_material("Mat_AstralWardenBoss", tex, emission_strength=2.8)

    specs = [
        ("Root", None, (0, 0, 0), (0, 0, 0.32), False),
        ("Hips", "Root", (0, 0, 1.38), (0, 0, 1.68), True),
        ("Spine", "Hips", (0, 0, 1.68), (0, 0, 2.38), True),
        ("Head", "Spine", (0, -0.04, 2.38), (0, -0.04, 2.98), True),
        ("Halo_Inner", "Spine", (0, 0.34, 2.25), (0, 0.36, 2.80), True),
        ("Halo_Outer", "Spine", (0, 0.40, 2.25), (0, 0.42, 3.10), True),
        ("Cloak", "Spine", (0, 0.24, 2.22), (0, 0.38, 0.46), True),
        ("Arm_L", "Spine", (0.58, 0, 2.28), (0.68, -0.15, 1.48), True),
        ("Arm_R", "Spine", (-0.58, 0, 2.28), (-0.68, -0.15, 1.48), True),
        ("Weapon_R", "Arm_R", (-0.70, -0.22, 1.46), (-0.70, -1.25, 1.46), True),
        ("Leg_L", "Hips", (0.28, 0, 1.38), (0.28, 0, 0.08), True),
        ("Leg_R", "Hips", (-0.28, 0, 1.38), (-0.28, 0, 0.08), True),
    ]
    arm_obj = create_armature_from_spec("AstralWardenBoss_Rig", specs)
    bnames = [s[0] for s in specs]
    bmap = {n: i for i, n in enumerate(bnames)}

    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()
    bm.loops.layers.uv.verify()

    # Armored Sovereign Cuirass, Tassets & Winged Astrolabe Crown
    append_bmesh_part(bm, xform((0, 0, 1.42)), lambda m: prim_box(m, 0.34, 0.24, 0.24, 0.045), "Hips", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0, 0, 2.02)), lambda m: prim_cone_limb(m, 0.32, 0.46, 0.68, 10), "Spine", "body", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.34, 2.04)), lambda m: prim_sphere(m, 0.14, 0.08, 0.22, 2), "Spine", "rune", bmap, dl)
    append_bmesh_part(bm, xform((0, 0.32, 1.28), (12, 0, 0)), lambda m: prim_box(m, 0.48, 0.05, 0.88, 0.02, 1), "Cloak", "body", bmap, dl)

    # Crowned Helm + Wings
    append_bmesh_part(bm, xform((0, -0.02, 2.58)), lambda m: prim_cone_limb(m, 0.22, 0.12, 0.42, 8), "Head", "trim", bmap, dl)
    append_bmesh_part(bm, xform((0, -0.18, 2.58)), lambda m: prim_box(m, 0.12, 0.05, 0.05, 0.01, 1), "Head", "rune", bmap, dl)
    for sx in (-1, 1):
        append_bmesh_part(bm, xform((sx * 0.22, 0.02, 2.74), (-16, sx * 24, sx * 18)), lambda m: prim_cone_limb(m, 0.07, 0.01, 0.48, 5), "Head", "rune", bmap, dl)
        # Pauldrons & Greaves
        abone = f"Arm_{'L' if sx > 0 else 'R'}"
        lbone = f"Leg_{'L' if sx > 0 else 'R'}"
        append_bmesh_part(bm, xform((sx * 0.56, 0, 2.24)), lambda m: prim_box(m, 0.24, 0.22, 0.22, 0.04), abone, "trim", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.62, -0.10, 1.72)), lambda m: prim_cone_limb(m, 0.13, 0.10, 0.62, 8), abone, "body", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.28, 0, 0.70)), lambda m: prim_cone_limb(m, 0.17, 0.19, 1.24, 9), lbone, "body", bmap, dl)
        append_bmesh_part(bm, xform((sx * 0.28, -0.06, 0.08)), lambda m: prim_box(m, 0.16, 0.24, 0.09, 0.02, 1), lbone, "trim", bmap, dl)

    # Twin Astral Halo Rings
    append_bmesh_part(bm, xform((0, 0.36, 2.38), (90, 0, 0)), lambda m: prim_torus(m, 0.62, 0.045, 28, 6), "Halo_Inner", "rune", bmap, dl)
    append_bmesh_part(bm, xform((0, 0.42, 2.38), (90, 0, 0)), lambda m: prim_torus(m, 0.92, 0.04, 32, 6), "Halo_Outer", "trim", bmap, dl)

    # Starforged Astral Halberd on Weapon_R
    append_bmesh_part(bm, xform((-0.70, -0.62, 1.46), (90, 0, 0)), lambda m: prim_cone_limb(m, 0.045, 0.045, 2.35, 8), "Weapon_R", "trim", bmap, dl)
    append_bmesh_part(bm, xform((-0.70, -1.78, 1.46), (90, 0, 0)), lambda m: prim_cone_limb(m, 0.22, 0.02, 0.62, 4), "Weapon_R", "rune", bmap, dl)
    append_bmesh_part(bm, xform((-0.70, -1.48, 1.46)), lambda m: prim_box(m, 0.26, 0.14, 0.08, 0.015, 1), "Weapon_R", "trim", bmap, dl)

    lods = finalize_skinned_lods("Boss_AstralWarden", bm, mat, arm_obj, bnames, lod_ratios=(1.0, 0.56, 0.28))

    def pose_boss_idle(t):
        s = math.sin(t * math.pi * 2)
        return (
            {"Spine": (4 * s, 0, 0), "Halo_Inner": (0, 180 * t, 0), "Halo_Outer": (0, -120 * t, 0), "Cloak": (8 * s, 0, 0)},
            {"Hips": (0, 0, 0.05 * s)},
        )

    def pose_boss_walk(t):
        s = math.sin(t * math.pi * 2)
        return (
            {"Leg_L": (-26 * s, 0, 0), "Leg_R": (26 * s, 0, 0), "Spine": (10, 10 * s, 0), "Halo_Inner": (0, 360 * t, 0)},
            {"Hips": (0, 0, 0.05 * abs(s))},
        )

    def pose_boss_tele_sweep(t):
        p = min(1.0, t * 1.3)
        return ({"Spine": (-12 * p, -38 * p, 0), "Arm_R": (-58 * p, 0, 42 * p), "Halo_Inner": (0, 240 * p, 0)}, {"Hips": (0, 0.06 * p, -0.06 * p)})

    def pose_boss_tele_slam(t):
        p = min(1.0, t * 1.2)
        return ({"Spine": (-24 * p, 0, 0), "Arm_R": (-145 * p, 0, 15 * p), "Arm_L": (-110 * p, 0, -25 * p)}, {"Hips": (0, 0, 0.14 * p)})

    def pose_boss_attack(t):
        s = math.sin(min(1.0, t * 1.4) * math.pi)
        return ({"Spine": (32 * s, 40 * s, 0), "Arm_R": (88 * s, 0, -22 * s), "Weapon_R": (35 * s, 0, 0)}, {"Hips": (0, -0.14 * s, -0.12 * s)})

    def pose_boss_cast(t):
        s = math.sin(t * math.pi)
        return (
            {"Spine": (-14 * s, 0, 0), "Arm_L": (-75 * s, 0, -35 * s), "Arm_R": (-75 * s, 0, 35 * s), "Halo_Inner": (0, 360 * t, 0), "Halo_Outer": (0, -360 * t, 0)},
            {"Hips": (0, 0, 0.16 * s)},
        )

    def pose_boss_phase(t):
        s = math.sin(t * math.pi)
        return (
            {"Spine": (-28 * s, 0, 0), "Head": (-22 * s, 0, 0), "Arm_L": (-95 * s, 0, -60 * s), "Arm_R": (-95 * s, 0, 60 * s), "Halo_Inner": (0, 720 * t, 0), "Halo_Outer": (0, -540 * t, 0)},
            {"Hips": (0, 0, 0.28 * s)},
        )

    def pose_boss_stagger(t):
        s = math.sin(t * math.pi)
        return ({"Spine": (-30 * s, 16 * s, 0), "Head": (-24 * s, 0, 0), "Arm_L": (-20 * s, 0, -35 * s), "Arm_R": (-20 * s, 0, 35 * s)}, {"Hips": (0, 0.10 * s, -0.12 * s)})

    def pose_boss_death(t):
        f = min(1.0, t * 1.2)
        return ({"Hips": (86 * f, 0, 14 * f), "Spine": (24 * f, 0, 0), "Arm_L": (30 * f, 0, -55 * f), "Arm_R": (30 * f, 0, 55 * f)}, {"Hips": (0, 0, -1.18 * f)})

    for cname, nf, cyc, fn in [
        ("Idle", 24, True, pose_boss_idle),
        ("Walk", 24, True, pose_boss_walk),
        ("Run", 18, True, pose_boss_walk),
        ("Telegraph_Sweep", 16, False, pose_boss_tele_sweep),
        ("Telegraph_Slam", 18, False, pose_boss_tele_slam),
        ("Attack_Heavy", 18, False, pose_boss_attack),
        ("Attack_Combo", 22, False, pose_boss_attack),
        ("Cast_Astral", 18, False, pose_boss_cast),
        ("PhaseShift", 24, False, pose_boss_phase),
        ("Recover", 20, False, pose_boss_idle),
        ("Stagger", 18, False, pose_boss_stagger),
        ("Death", 28, False, pose_boss_death),
    ]:
        keyframe_enemy_clip(arm_obj, cname, nf, cyc, fn)

    export_asset(
        arm_obj,
        lods,
        os.path.join(ROOT_DIR, "assets", "source", "hero", "boss_astral_warden.blend"),
        os.path.join(ROOT_DIR, "assets", "source", "hero", "boss_astral_warden.glb"),
    )
    return len(lods)


def main():
    os.makedirs(TEX_DIR, exist_ok=True)
    c1 = build_arcane_stalker()
    c2 = build_elemental_caster()
    c3 = build_ancient_guardian()
    c4 = build_astral_warden_boss()
    print(f"M7 Blender generation complete: Stalker({c1} LODs), Caster({c2} LODs), Guardian({c3} LODs), Boss({c4} LODs).")


if __name__ == "__main__":
    main()
