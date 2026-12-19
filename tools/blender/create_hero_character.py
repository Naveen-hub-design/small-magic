"""
Models the original Hero Wizard ("Kaelen, Astral Sanctum Warden") and the Arcane Warden
Staff in Blender 5.3.1 using bmesh anatomical/tailored geometry, structured UV projection,
shape keys for facial expressions/blink, clean joint-region skin weights, and LOD0/1/2.

Outputs:
  - assets/source/hero/hero_arcane_warden.blend
  - assets/source/hero/arcane_warden_staff.blend
  - assets/source/hero/arcane_warden_staff.glb (uncompressed source GLB)
"""

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

from generate_hero_textures import generate_all_hero_textures
from hero_proportions import JOINTS, get_arm_axis

ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
HERO_DIR = os.path.join(ROOT_DIR, "assets", "source", "hero")
TEX_DIR = os.path.join(HERO_DIR, "textures")

# Material slot indices on Hero_ArcaneWarden
MAT_FACE_HAIR = 0
MAT_ROBE_CLOTH = 1
MAT_LEATHER_METAL = 2


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_image_cached(filepath, non_color=False):
    name = os.path.splitext(os.path.basename(filepath))[0]
    if name in bpy.data.images:
        img = bpy.data.images[name]
    else:
        img = bpy.data.images.load(filepath, check_existing=True)
        img.name = name
    img.colorspace_settings.name = "Non-Color" if non_color else "sRGB"
    return img


def get_or_create_gltf_occ_group():
    grp_name = "glTF Material Output"
    if grp_name in bpy.data.node_groups:
        return bpy.data.node_groups[grp_name]
    grp = bpy.data.node_groups.new(grp_name, "ShaderNodeTree")
    grp.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    return grp


def build_pbr_material(name, tex_prefix, tex_dir, use_emissive=False, emissive_strength=1.4):
    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    def add_tex(suffix, non_color=False):
        path = os.path.join(tex_dir, f"{tex_prefix}_{suffix}.png")
        node = nt.nodes.new("ShaderNodeTexImage")
        node.image = load_image_cached(path, non_color=non_color)
        return node

    t_alb = add_tex("albedo", non_color=False)
    t_nrm = add_tex("normal", non_color=True)
    t_orm = add_tex("orm", non_color=True)

    nt.links.new(t_alb.outputs["Color"], bsdf.inputs["Base Color"])

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(t_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    gltf_node = nt.nodes.new("ShaderNodeGroup")
    gltf_node.node_tree = get_or_create_gltf_occ_group()
    nt.links.new(sep.outputs["Red"], gltf_node.inputs["Occlusion"])

    nrm_node = nt.nodes.new("ShaderNodeNormalMap")
    nrm_node.inputs["Strength"].default_value = 0.85
    nt.links.new(t_nrm.outputs["Color"], nrm_node.inputs["Color"])
    nt.links.new(nrm_node.outputs["Normal"], bsdf.inputs["Normal"])

    if use_emissive:
        ems_path = os.path.join(tex_dir, f"{tex_prefix}_emissive.png")
        if os.path.exists(ems_path):
            t_ems = add_tex("emissive", non_color=False)
            nt.links.new(t_ems.outputs["Color"], bsdf.inputs["Emission Color"])
            bsdf.inputs["Emission Strength"].default_value = emissive_strength

    return mat


class HeroMeshBuilder:
    """
    Constructs detailed sculpted character geometry directly into a single unified BMesh
    while recording per-vertex skin weights and shape-key deltas for facial expressions.
    """

    def __init__(self):
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")
        self.vert_weights = {}  # bm_vert -> { bone_name: float }
        self.shape_deltas = {
            "Blink": {},
            "Smile": {},
            "CastFocus": {},
            "Effort": {},
            "HitWince": {},
        }

    def set_weight(self, vert, weights):
        self.vert_weights[vert] = dict(weights)

    def add_delta(self, key_name, vert, delta_vec):
        d = Vector(delta_vec)
        if vert in self.shape_deltas[key_name]:
            self.shape_deltas[key_name][vert] += d
        else:
            self.shape_deltas[key_name][vert] = d

    def loft_rings(
        self,
        rings,
        uv_rect,
        mat_idx,
        closed_cap_bottom=False,
        closed_cap_top=False,
        weight_fn=None,
        flip_uv_v=False,
    ):
        """
        Lofts a sequence of rings [ [(x,y,z), ...], ... ] with identical vertex count.
        Assigns clean cylindrical UV grid mapped strictly inside uv_rect=(u0, v0, u1, v1).
        """
        n_rings = len(rings)
        n_seg = len(rings[0])
        u0, v0, u1, v1 = uv_rect
        ring_verts = []

        for ri, ring in enumerate(rings):
            rv = []
            for si, pos in enumerate(ring):
                v = self.bm.verts.new(Vector(pos))
                if weight_fn:
                    self.set_weight(v, weight_fn(v.co, ri / max(1, n_rings - 1), si / n_seg))
                rv.append(v)
            ring_verts.append(rv)

        for ri in range(n_rings - 1):
            tv0 = ri / max(1, n_rings - 1)
            tv1 = (ri + 1) / max(1, n_rings - 1)
            if flip_uv_v:
                tv0, tv1 = 1.0 - tv0, 1.0 - tv1
            vv0 = v0 + (v1 - v0) * tv0
            vv1 = v0 + (v1 - v0) * tv1
            for si in range(n_seg):
                sj = (si + 1) % n_seg
                tu0 = si / n_seg
                tu1 = (si + 1) / n_seg
                uu0 = u0 + (u1 - u0) * tu0
                uu1 = u0 + (u1 - u0) * tu1

                v_a = ring_verts[ri][si]
                v_b = ring_verts[ri][sj]
                v_c = ring_verts[ri + 1][sj]
                v_d = ring_verts[ri + 1][si]
                try:
                    f = self.bm.faces.new((v_a, v_b, v_c, v_d))
                    f.material_index = mat_idx
                    f.smooth = True
                    uvs = [(uu0, vv0), (uu1, vv0), (uu1, vv1), (uu0, vv1)]
                    for loop, uv in zip(f.loops, uvs):
                        loop[self.uv_layer].uv = uv
                except ValueError:
                    pass

        if closed_cap_bottom:
            center_co = sum((v.co for v in ring_verts[0]), Vector()) / n_seg
            cv = self.bm.verts.new(center_co)
            if weight_fn:
                self.set_weight(cv, weight_fn(cv.co, 0.0, 0.5))
            uc, vc = (u0 + u1) * 0.5, v0
            for si in range(n_seg):
                sj = (si + 1) % n_seg
                try:
                    f = self.bm.faces.new((cv, ring_verts[0][sj], ring_verts[0][si]))
                    f.material_index = mat_idx
                    f.smooth = True
                    for loop in f.loops:
                        loop[self.uv_layer].uv = (uc, vc)
                except ValueError:
                    pass

        if closed_cap_top:
            center_co = sum((v.co for v in ring_verts[-1]), Vector()) / n_seg
            cv = self.bm.verts.new(center_co)
            if weight_fn:
                self.set_weight(cv, weight_fn(cv.co, 1.0, 0.5))
            uc, vc = (u0 + u1) * 0.5, v1
            for si in range(n_seg):
                sj = (si + 1) % n_seg
                try:
                    f = self.bm.faces.new((cv, ring_verts[-1][si], ring_verts[-1][sj]))
                    f.material_index = mat_idx
                    f.smooth = True
                    for loop in f.loops:
                        loop[self.uv_layer].uv = (uc, vc)
                except ValueError:
                    pass

        return ring_verts

    def sweep_solid_panel(self, grid_points, thickness, uv_rect, mat_idx, weight_fn=None):
        """
        Builds a curved solidified cloth/armor shell from a (rows x cols) grid of outer surface points.
        Front faces and extruded back/hem faces form an airtight thin solid shell with crisp hems!
        Map vertical v from bottom row (row=0 -> hem v0!) up to top waist row (v1) so runes hug bottom hems!
        """
        rows = len(grid_points)
        cols = len(grid_points[0])
        u0, v0, u1, v1 = uv_rect

        outer_v = [[None] * cols for _ in range(rows)]
        inner_v = [[None] * cols for _ in range(rows)]

        for r in range(rows):
            for c in range(cols):
                p = Vector(grid_points[r][c])
                # Compute local inward surface normal
                pu = Vector(grid_points[r][min(cols - 1, c + 1)]) - Vector(grid_points[r][max(0, c - 1)])
                pv = Vector(grid_points[min(rows - 1, r + 1)][c]) - Vector(grid_points[max(0, r - 1)][c])
                n = pu.cross(pv)
                if n.length < 1e-6:
                    n = Vector((0, -1, 0))
                else:
                    n.normalize()
                # Ensure shell offsets inward slightly toward center axis (0,0,p.z)
                to_center = Vector((-p.x, -p.y, 0.0))
                if n.dot(to_center) < 0:
                    n = -n

                vo = self.bm.verts.new(p)
                vi = self.bm.verts.new(p + n * thickness)
                outer_v[r][c] = vo
                inner_v[r][c] = vi
                if weight_fn:
                    w = weight_fn(p, r / max(1, rows - 1), c / max(1, cols - 1))
                    self.set_weight(vo, w)
                    self.set_weight(vi, w)

        def add_quad(va, vb, vc, vd, uvs):
            try:
                f = self.bm.faces.new((va, vb, vc, vd))
                f.material_index = mat_idx
                f.smooth = True
                for loop, uv in zip(f.loops, uvs):
                    loop[self.uv_layer].uv = uv
            except ValueError:
                pass

        for r in range(rows - 1):
            tv0 = v0 + (v1 - v0) * (r / max(1, rows - 1))
            tv1 = v0 + (v1 - v0) * ((r + 1) / max(1, rows - 1))
            for c in range(cols - 1):
                tu0 = u0 + (u1 - u0) * (c / max(1, cols - 1))
                tu1 = u0 + (u1 - u0) * ((c + 1) / max(1, cols - 1))
                add_quad(
                    outer_v[r][c], outer_v[r][c + 1], outer_v[r + 1][c + 1], outer_v[r + 1][c],
                    [(tu0, tv0), (tu1, tv0), (tu1, tv1), (tu0, tv1)]
                )
                add_quad(
                    inner_v[r][c + 1], inner_v[r][c], inner_v[r + 1][c], inner_v[r + 1][c + 1],
                    [(tu1, tv0), (tu0, tv0), (tu0, tv1), (tu1, tv1)]
                )

        # Seal all 4 perimeter hems cleanly
        for c in range(cols - 1):
            tu0 = u0 + (u1 - u0) * (c / max(1, cols - 1))
            tu1 = u0 + (u1 - u0) * ((c + 1) / max(1, cols - 1))
            add_quad(outer_v[0][c + 1], outer_v[0][c], inner_v[0][c], inner_v[0][c + 1],
                     [(tu1, v0), (tu0, v0), (tu0, v0 + 0.01), (tu1, v0 + 0.01)])
            add_quad(outer_v[-1][c], outer_v[-1][c + 1], inner_v[-1][c + 1], inner_v[-1][c],
                     [(tu0, v1 - 0.01), (tu1, v1 - 0.01), (tu1, v1), (tu0, v1)])
        for r in range(rows - 1):
            tv0 = v0 + (v1 - v0) * (r / max(1, rows - 1))
            tv1 = v0 + (v1 - v0) * ((r + 1) / max(1, rows - 1))
            add_quad(outer_v[r][0], outer_v[r + 1][0], inner_v[r + 1][0], inner_v[r][0],
                     [(u0, tv0), (u0, tv1), (u0 + 0.01, tv1), (u0 + 0.01, tv0)])
            add_quad(outer_v[r + 1][-1], outer_v[r][-1], inner_v[r][-1], inner_v[r + 1][-1],
                     [(u1 - 0.01, tv1), (u1 - 0.01, tv0), (u1, tv0), (u1, tv1)])

        return outer_v, inner_v

    def add_sculpted_head_and_face(self):
        """
        Builds anatomical sculpted cranium, jawline, cheek planes, brow ridge, nose bridge/tip,
        lips, chin, recessed eye sockets, glossy textured eyeballs, animated eyelids, 3D eyebrows,
        pointed ears, layered swept hair locks, and bronze mage circlet.
        """
        # 1. Head + Face + Neck contiguous anatomical lofted loops (32 segments around)
        # Compact heroic stylized proportions, recessed orbital sockets, clean chin & brow
        n_seg = 32
        # (z, rx, ry_back, ry_front, jaw_taper, nose_push, mouth_push, socket_depth, chin_push)
        slices = [
            (1.325, 0.070, 0.064, 0.060, 0.0, 0.000, 0.000, 0.000, 0.000),  # Neck collar base
            (1.370, 0.056, 0.056, 0.054, 0.0, 0.000, 0.000, 0.000, 0.000),  # Mid neck
            (1.416, 0.057, 0.058, 0.062, 0.1, 0.000, 0.000, 0.000, 0.018),  # Under-chin jaw root
            (1.442, 0.066, 0.066, 0.086, 0.42, 0.000, 0.003, 0.000, 0.020), # Rounded jawline / chin
            (1.464, 0.072, 0.072, 0.092, 0.32, 0.000, 0.006, 0.000, 0.006), # Lower lip fullness
            (1.477, 0.074, 0.075, 0.092, 0.22, 0.001, 0.002, 0.000, 0.000), # Soft lip line (no deep pinch!)
            (1.490, 0.077, 0.079, 0.094, 0.14, 0.007, 0.006, 0.000, 0.000), # Upper lip / philtrum
            (1.512, 0.081, 0.084, 0.096, 0.06, 0.017, 0.001, 0.003, 0.000), # Nose tip & cheekbones
            (1.533, 0.083, 0.088, 0.095, 0.0, 0.014, 0.000, 0.014, 0.000),  # Lower orbital rim
            (1.547, 0.085, 0.090, 0.095, 0.0, 0.010, 0.000, 0.020, 0.000),  # Eye socket cavity
            (1.566, 0.086, 0.092, 0.099, 0.0, 0.004, 0.000, 0.003, 0.000),  # Brow ridge overhang
            (1.598, 0.085, 0.093, 0.096, 0.0, 0.000, 0.000, 0.000, 0.000),  # Mid forehead
            (1.630, 0.078, 0.088, 0.085, 0.0, 0.000, 0.000, 0.000, 0.000),  # Upper forehead
            (1.658, 0.062, 0.074, 0.068, 0.0, 0.000, 0.000, 0.000, 0.000),  # Crown
            (1.678, 0.036, 0.044, 0.038, 0.0, 0.000, 0.000, 0.000, 0.000),  # Crown cap loop
        ]

        rings = []
        ring_verts = []
        # Map face front cleanly onto [0.00..0.55] x [0.00..0.62]
        # Note: back of head still safely sits inside warm skin UV so zero dark seams
        for z, rx, ry_b, ry_f, jtap, npush, mpush, sdepth, cpush in slices:
            row = []
            for si in range(n_seg):
                th = (si / n_seg) * 2.0 * math.pi  # 0 at front (-Y)
                sx = math.sin(th)
                cy = math.cos(th)
                front = max(0.0, cy)
                back = max(0.0, -cy)

                x = sx * rx
                y = -front * ry_f + back * ry_b

                # Cheek / jaw narrowing forward
                if front > 0 and jtap > 0:
                    x *= (1.0 - 0.16 * jtap * (front ** 1.4))

                # Tightly bounded nose bridge & recessed orbital sockets so face mesh NEVER pierces eyeballs
                if front > 0.7 and npush > 0:
                    nose_bell = math.exp(-((sx / 0.12) ** 2))
                    nostril_flare = math.exp(-(((abs(sx) - 0.14) / 0.06) ** 2)) * 0.25 if z < 1.525 else 0.0
                    y -= (npush * nose_bell + npush * nostril_flare)

                # Recessed eye sockets across entire eyeball span [0.014..0.048]
                if front > 0.55 and sdepth != 0:
                    sock_l = math.exp(-(((x - 0.032) / 0.021) ** 2))
                    sock_r = math.exp(-(((x + 0.032) / 0.021) ** 2))
                    y += sdepth * (sock_l + sock_r)

                # Lips protrusion / crease
                if front > 0.65 and mpush != 0:
                    lip_w = math.exp(-((x / 0.026) ** 2))
                    y -= mpush * lip_w

                # Rounded chin prominence
                if front > 0.75 and cpush > 0:
                    y -= cpush * math.exp(-((x / 0.028) ** 2))

                row.append((x, y, z))
            rings.append(row)

        def head_weight(co, t_z, _t_s):
            if co.z < 1.375:
                return {"Spine2": 0.45, "Neck": 0.55}
            if co.z < 1.425:
                f = (co.z - 1.375) / 0.05
                return {"Neck": 1.0 - f * 0.7, "Head": f * 0.7}
            if co.z < 1.445:
                f = (co.z - 1.425) / 0.02
                return {"Neck": 0.3 * (1.0 - f), "Head": 0.7 + 0.3 * f}
            return {"Head": 1.0}

        # Create vertices with custom planar-front UV projection for facial features!
        for ri, ring in enumerate(rings):
            rv = []
            for pos in ring:
                v = self.bm.verts.new(Vector(pos))
                self.set_weight(v, head_weight(v.co, ri / (len(rings) - 1), 0.0))

                # Facial expression deltas by anatomical position
                x, y, z = pos
                if y < -0.05:
                    # Smile lifts lip corners and cheek puffs
                    corner = math.exp(-(((abs(x) - 0.024) / 0.014) ** 2 + ((z - 1.480) / 0.018) ** 2))
                    cheek = math.exp(-(((abs(x) - 0.044) / 0.022) ** 2 + ((z - 1.515) / 0.022) ** 2))
                    self.add_delta("Smile", v, (math.copysign(0.002 * corner, x), 0.003 * (corner + cheek), 0.004 * corner + 0.0025 * cheek))
                    # Effort/CastFocus opens mouth subtly and sets jaw
                    jaw_part = math.exp(-((x / 0.032) ** 2 + ((z - 1.462) / 0.022) ** 2))
                    self.add_delta("Effort", v, (0.0, 0.002 * jaw_part, -0.006 * jaw_part))
                    self.add_delta("HitWince", v, (math.copysign(0.003 * corner, x), 0.002 * corner, -0.002 * corner))

                rv.append(v)
            ring_verts.append(rv)

        def project_face_uv(co):
            # Front vertices [-0.085..0.085] x [1.38..1.66] project strictly into Face skin tile u=[0.02..0.53], v=[0.02..0.60]
            # Wrap back vertices cleanly into outer skin perimeter u=[0.01..0.06] or [0.49..0.54]
            if co.y <= 0.02:
                u = 0.275 + (co.x / 0.125) * 0.23
            else:
                u = 0.03 if co.x < 0 else 0.52
            v = 0.02 + ((co.z - 1.34) / 0.34) * 0.58
            return (max(0.01, min(0.54, u)), max(0.01, min(0.61, v)))

        for ri in range(len(ring_verts) - 1):
            for si in range(n_seg):
                sj = (si + 1) % n_seg
                va, vb, vc, vd = ring_verts[ri][si], ring_verts[ri][sj], ring_verts[ri + 1][sj], ring_verts[ri + 1][si]
                f = self.bm.faces.new((va, vb, vc, vd))
                f.material_index = MAT_FACE_HAIR
                f.smooth = True
                for loop in f.loops:
                    loop[self.uv_layer].uv = project_face_uv(loop.vert.co)

        # Cap cranium top cleanly
        cap_v = self.bm.verts.new(Vector((0.0, 0.005, 1.694)))
        self.set_weight(cap_v, {"Head": 1.0})
        for si in range(n_seg):
            sj = (si + 1) % n_seg
            f = self.bm.faces.new((cap_v, ring_verts[-1][si], ring_verts[-1][sj]))
            f.material_index = MAT_FACE_HAIR
            f.smooth = True
            for loop in f.loops:
                loop[self.uv_layer].uv = project_face_uv(loop.vert.co)

        # 2. Glossy Recessed Eyeballs seated cleanly INSIDE orbital cavity (bound to Eye_L/R!)
        for side, bone in ((1.0, "Eye_L"), (-1.0, "Eye_R")):
            ex, ey, ez = side * 0.031, -0.077, 1.547
            tmp_bm = bmesh.new()
            bmesh.ops.create_uvsphere(tmp_bm, u_segments=22, v_segments=14, radius=0.0124)
            for v in tmp_bm.verts:
                v.co.y *= 1.02
                v.co += Vector((ex, ey, ez))
            vmap = {}
            for tv in tmp_bm.verts:
                nv = self.bm.verts.new(tv.co)
                self.set_weight(nv, {bone: 1.0})
                vmap[tv] = nv
            for tf in tmp_bm.faces:
                nf = self.bm.faces.new([vmap[tv] for tv in tf.verts])
                nf.material_index = MAT_FACE_HAIR
                nf.smooth = True
                for loop in nf.loops:
                    lx = loop.vert.co.x - ex
                    lz = loop.vert.co.z - ez
                    ly = loop.vert.co.y - ey
                    scale = 1.0 if ly <= 0.001 else 2.6
                    iu = 0.275 + (lx / 0.0124) * 0.132 * scale
                    iv = 0.81 + (lz / 0.0124) * 0.132 * scale
                    loop[self.uv_layer].uv = (max(0.02, min(0.53, iu)), max(0.64, min(0.98, iv)))
            tmp_bm.free()

        # 3. Sleek Almond Eyelid Hoods tucked directly into orbital skin (NO protruding flaps!)
        for side in (1.0, -1.0):
            ex, ey, ez = side * 0.031, -0.077, 1.547
            for lid_is_upper in (True, False):
                rows = []
                n_u, n_v = 9, 3
                for rv_i in range(n_v):
                    t_lat = rv_i / (n_v - 1)  # 0 crisp eyelid margin -> 1 tucked completely behind facial skin
                    row = []
                    for cu_i in range(n_u):
                        tu = (cu_i / (n_u - 1)) * 2.0 - 1.0
                        ang_x = tu * 0.85
                        rad = 0.0135
                        if lid_is_upper:
                            z_open = 0.0042 * (1.0 - tu * tu * 0.88) + 0.0004
                            z_tuck = z_open + 0.0085 * (1.0 - tu * tu * 0.35)
                            pz = ez + z_open * (1.0 - t_lat) + z_tuck * t_lat
                            py = ey - math.cos(ang_x) * (rad * (1.0 - 0.14 * (t_lat ** 2)))
                        else:
                            z_open = -0.0048 * (1.0 - tu * tu * 0.88) - 0.0004
                            z_tuck = z_open - 0.0075 * (1.0 - tu * tu * 0.35)
                            pz = ez + z_open * (1.0 - t_lat) + z_tuck * t_lat
                            py = ey - math.cos(ang_x) * (rad * (1.0 - 0.16 * (t_lat ** 2)))
                        px = ex + math.sin(ang_x) * rad
                        row.append((px, py, pz))
                    rows.append(row)

                # Thin lash/skin strip built with single-sided outward face quad + clean inward wrap
                verts_grid = []
                for rv_i in range(n_v):
                    row_v = []
                    for cu_i in range(n_u):
                        v = self.bm.verts.new(Vector(rows[rv_i][cu_i]))
                        self.set_weight(v, {"Head": 1.0})
                        close_w = 1.0 - (rv_i / (n_v - 1)) * 0.72
                        edge_taper = 1.0 - ((cu_i / (n_u - 1)) * 2.0 - 1.0) ** 2 * 0.70
                        dz = (-0.0092 if lid_is_upper else 0.0014) * close_w * edge_taper
                        dy = -0.0006 * close_w * edge_taper
                        self.add_delta("Blink", v, (0.0, dy, dz))
                        self.add_delta("HitWince", v, (0.0, dy, dz * 0.88))
                        self.add_delta("CastFocus", v, (0.0, dy * 0.2, (-0.0024 if lid_is_upper else 0.0016) * close_w * edge_taper))
                        self.add_delta("Smile", v, (0.0, 0.0, (0.0008 if lid_is_upper else 0.0016) * close_w * edge_taper))
                        row_v.append(v)
                    verts_grid.append(row_v)

                for rv_i in range(n_v - 1):
                    for cu_i in range(n_u - 1):
                        va, vb = verts_grid[rv_i][cu_i], verts_grid[rv_i][cu_i + 1]
                        vc, vd = verts_grid[rv_i + 1][cu_i + 1], verts_grid[rv_i + 1][cu_i]
                        f = self.bm.faces.new((va, vb, vc, vd) if lid_is_upper else (va, vd, vc, vb))
                        f.material_index = MAT_FACE_HAIR
                        f.smooth = True
                        for lp in f.loops:
                            # Warm skin across lids; deeper orbital shade on upper lash rim
                            is_lash = (rv_i == 0 and lid_is_upper and lp.vert in verts_grid[0])
                            lp[self.uv_layer].uv = (0.20, 0.44) if is_lash else (0.275, 0.36)

        # 4. Sculpted 3D Arched Eyebrows sitting proud over brow ridge (clearly visible!)
        for side in (1.0, -1.0):
            grid = []
            for r in range(3):
                row = []
                for c in range(6):
                    t = c / 5.0
                    bx = side * (0.015 + t * 0.032)
                    arch = math.sin(t * math.pi * 0.85) * 0.0042
                    bz = 1.565 + arch + (r - 1) * 0.0024
                    by = -0.100 + (t ** 1.4) * 0.015 + abs(r - 1) * 0.0014
                    row.append((bx, by, bz))
                grid.append(row)
            vo, vi = self.sweep_solid_panel(
                grid,
                thickness=0.0026,
                uv_rect=(0.60, 0.40, 0.92, 0.85),
                mat_idx=MAT_FACE_HAIR,
                weight_fn=lambda _c, _r, _s: {"Head": 1.0},
            )
            for r in range(3):
                for c in range(6):
                    t = c / 5.0
                    inner_w = 1.0 - t * 0.65
                    for v in (vo[r][c], vi[r][c]):
                        self.add_delta("CastFocus", v, (-side * 0.0028 * inner_w, -0.0006, -0.0038 * inner_w))
                        self.add_delta("Effort", v, (-side * 0.0030 * inner_w, -0.0006, -0.0042 * inner_w))
                        self.add_delta("HitWince", v, (-side * 0.0034 * inner_w, 0.0, -0.0046 * inner_w))
                        self.add_delta("Smile", v, (0.0, 0.0, 0.0020))

        # 5. Sculpted Pointed Stylized Ears (warm skin tone UV, subtle swept contour)
        for side in (1.0, -1.0):
            ear_rings = [
                [(side * 0.077, 0.001, 1.522), (side * 0.077, 0.012, 1.522), (side * 0.077, 0.014, 1.546), (side * 0.077, 0.001, 1.549)],
                [(side * 0.089, -0.001, 1.522), (side * 0.092, 0.017, 1.527), (side * 0.093, 0.020, 1.555), (side * 0.087, 0.001, 1.554)],
                [(side * 0.096, 0.006, 1.534), (side * 0.100, 0.023, 1.544), (side * 0.101, 0.027, 1.564), (side * 0.094, 0.009, 1.558)],
                [(side * 0.099, 0.015, 1.554), (side * 0.103, 0.029, 1.560), (side * 0.103, 0.031, 1.571), (side * 0.098, 0.018, 1.565)],
            ]
            self.loft_rings(
                ear_rings,
                uv_rect=(0.18, 0.14, 0.36, 0.32),
                mat_idx=MAT_FACE_HAIR,
                closed_cap_top=True,
                weight_fn=lambda _c, _rz, _rs: {"Head": 1.0},
            )

        # 6. Layered Hair (Compact Cranium Cap tucked behind ears + Tapered Curved Blade Locks)
        cap_rings = []
        for ri, z in enumerate((1.555, 1.585, 1.615, 1.640, 1.662, 1.682, 1.696)):
            t = ri / 6.0
            rx = 0.088 * math.sin(max(0.18, (1.0 - t * 0.78)) * math.pi * 0.5)
            ry = 0.097 * math.sin(max(0.18, (1.0 - t * 0.78)) * math.pi * 0.5)
            row = []
            wrap_span = 2.0 * math.pi if z >= 1.622 else math.pi * 1.38
            start_a = -math.pi * 0.5 if z >= 1.622 else -math.pi * 0.19
            for si in range(20):
                ang = start_a + (si / 19.0) * wrap_span
                x = math.cos(ang) * rx
                y = math.sin(ang) * ry + 0.005
                row.append((x, y, z))
            cap_rings.append(row)
        self.loft_rings(
            cap_rings,
            uv_rect=(0.57, 0.35, 0.97, 0.97),
            mat_idx=MAT_FACE_HAIR,
            closed_cap_top=True,
            weight_fn=lambda _c, _rz, _rs: {"Head": 1.0},
        )

        # Swept stylized blade-ribbon hair locks tapering to a crisp fine tip (never blunt tubes!)
        def add_hair_lock(ctrl_pts, base_w, base_t):
            # Subdivide control spline smoothly via Catmull-like midpoint averaging for silky flow
            pts_f = [Vector(p) for p in ctrl_pts]
            smooth_pts = [pts_f[0]]
            for i in range(len(pts_f) - 1):
                smooth_pts.append(pts_f[i].lerp(pts_f[i + 1], 0.48))
                smooth_pts.append(pts_f[i + 1])
            n_len = len(smooth_pts)

            rings = []
            for i, p in enumerate(smooth_pts):
                t = i / max(1, n_len - 1)
                # Taper smoothly from full root breadth to razor-sharp tip
                if t < 0.15:
                    w_scale = 0.72 + (t / 0.15) * 0.28
                else:
                    w_scale = max(0.04, (1.0 - (t - 0.15) / 0.85) ** 0.78)
                w = base_w * w_scale
                th = max(0.0012, base_t * (1.0 - t * 0.86))
                tangent = (smooth_pts[min(n_len - 1, i + 1)] - smooth_pts[max(0, i - 1)]).normalized()
                out_dir = Vector((p.x, p.y, (p.z - 1.56) * 0.45)).normalized()
                side_dir = tangent.cross(out_dir)
                if side_dir.length < 1e-4:
                    side_dir = Vector((1, 0, 0))
                side_dir.normalize()
                out_n = side_dir.cross(tangent).normalized()

                ring = []
                for k in range(8):
                    a = (k / 8.0) * 2.0 * math.pi
                    # Diamond/lenticular crescent section (convex outer blade, flat inner face)
                    outer_arch = math.sin(a) * th + (0.28 * th if math.sin(a) >= 0 else 0.0)
                    ring.append(p + side_dir * (math.cos(a) * w) + out_n * outer_arch)
                rings.append(ring)

            self.loft_rings(
                rings,
                uv_rect=(0.58, 0.34, 0.97, 0.97),
                mat_idx=MAT_FACE_HAIR,
                closed_cap_bottom=True,
                closed_cap_top=True,
                flip_uv_v=True,
                weight_fn=lambda c, _rz, _rs: {"Head": 0.90, "Neck": 0.10} if c.z < 1.43 else {"Head": 1.0},
            )

        # Back & side layered crown-to-nape locks (13 broader overlapping locks for solid hair mass)
        for idx in range(13):
            frac = idx / 12.0
            ang = math.radians(200 - frac * 220)  # +left temple -> back -> -right temple
            ca, sa = math.cos(ang), math.sin(ang)
            r0 = 0.024
            r1 = 0.094
            r2 = 0.100
            r3 = 0.096
            pts = [
                (ca * r0, sa * r0 + 0.012, 1.706),
                (ca * r1 * 0.86, sa * r1 * 0.9 + 0.010, 1.662),
                (ca * r2, sa * r2 + 0.010, 1.572),
                (ca * r2 * 0.98, sa * r2 + 0.014, 1.472),
                (ca * r3 * 0.92, sa * r3 + 0.022, 1.385 + 0.022 * abs(frac - 0.5)),
            ]
            add_hair_lock(pts, base_w=0.028, base_t=0.0085)

        # Sculpted swept front bangs arching across forehead + framing temples (9 overlapping tapered locks)
        bang_specs = [
            [(0.048, -0.020, 1.690), (0.068, -0.064, 1.650), (0.080, -0.078, 1.596), (0.084, -0.070, 1.545)],
            [(0.022, -0.024, 1.698), (0.046, -0.076, 1.656), (0.064, -0.093, 1.606), (0.072, -0.088, 1.564)],
            [(0.004, -0.024, 1.702), (0.020, -0.085, 1.662), (0.036, -0.099, 1.612), (0.048, -0.096, 1.578)],
            [(-0.014, -0.024, 1.700), (-0.002, -0.089, 1.660), (0.010, -0.100, 1.614), (0.022, -0.097, 1.584)],
            [(-0.032, -0.022, 1.696), (-0.030, -0.088, 1.656), (-0.028, -0.100, 1.612), (-0.018, -0.098, 1.582)],
            [(-0.048, -0.020, 1.690), (-0.054, -0.082, 1.650), (-0.058, -0.094, 1.604), (-0.048, -0.094, 1.572)],
            [(-0.064, -0.014, 1.682), (-0.076, -0.068, 1.642), (-0.084, -0.076, 1.588), (-0.084, -0.066, 1.536)],
            # Cheek-framing temple locks
            [(0.078, -0.024, 1.622), (0.088, -0.050, 1.560), (0.084, -0.062, 1.500), (0.072, -0.064, 1.455)],
            [(-0.078, -0.024, 1.622), (-0.088, -0.050, 1.560), (-0.084, -0.062, 1.500), (-0.072, -0.064, 1.455)],
        ]
        for pts in bang_specs:
            add_hair_lock(pts, base_w=0.022, base_t=0.0075)

        # Top voluminous crown locks (7 sleek overlapping arched locks)
        for idx in range(7):
            frac = (idx / 6.0) - 0.5
            pts = [
                (frac * 0.055, 0.028, 1.690),
                (frac * 0.082, -0.012, 1.714),
                (frac * 0.105, -0.056, 1.692),
                (frac * 0.108, -0.086, 1.646),
            ]
            add_hair_lock(pts, base_w=0.024, base_t=0.0078)

        # Snug Engraved Bronze Mage Circlet resting neatly under outer bang fringe
        circlet_rings = []
        for si in range(24):
            ang = (si / 24.0) * 2.0 * math.pi
            x = math.sin(ang) * 0.086
            y = -math.cos(ang) * 0.097 + 0.004
            z = 1.615 + (math.cos(ang) * 0.005 if math.cos(ang) < 0 else -math.cos(ang) * 0.007)
            pt = Vector((x, y, z))
            out = Vector((math.sin(ang), -math.cos(ang), 0.0)).normalized()
            ring = [
                pt - Vector((0, 0, 0.0040)),
                pt + out * 0.004 - Vector((0, 0, 0.0040)),
                pt + out * 0.004 + Vector((0, 0, 0.0040)),
                pt + Vector((0, 0, 0.0040)),
            ]
            circlet_rings.append(ring)
        for si in range(24):
            sj = (si + 1) % 24
            for k in range(4):
                kn = (k + 1) % 4
                va, vb, vc, vd = circlet_rings[si][k], circlet_rings[sj][k], circlet_rings[sj][kn], circlet_rings[si][kn]
                nv = [self.bm.verts.new(v) for v in (va, vb, vc, vd)]
                for vert in nv:
                    self.set_weight(vert, {"Head": 1.0})
                f = self.bm.faces.new(nv)
                f.material_index = MAT_LEATHER_METAL
                f.smooth = True
                for loop in f.loops:
                    loop[self.uv_layer].uv = (0.76, 0.50)

    def add_torso_coat_and_mantle(self):
        """Builds quilted inner tunic, high collar, split open mage coat tails, shoulder mantle, waist sash, belts & focus crest."""
        # 1. Quilted Inner Tunic & High Chest Torso (Z = 0.54 .. 1.35)
        n_seg = 24
        # (z, rx, ry_back, ry_front, chest_flare)
        tunic_slices = [
            (0.560, 0.168, 0.135, 0.140, 0.0),  # Tunic lower hem around mid-thigh
            (0.700, 0.150, 0.120, 0.122, 0.0),  # Upper thigh skirt
            (0.840, 0.138, 0.106, 0.108, 0.0),  # Hip swell
            (0.940, 0.124, 0.094, 0.096, 0.0),  # Tapered waist
            (1.060, 0.136, 0.098, 0.104, 0.0),  # Mid ribcage
            (1.180, 0.158, 0.106, 0.118, 0.014),# Chest / pectoral plane
            (1.290, 0.172, 0.106, 0.114, 0.010),# Upper chest / shoulder yoke
            (1.345, 0.088, 0.072, 0.074, 0.0),  # Base of neck collar
        ]
        tunic_rings = []
        for z, rx, rymb, rymf, cfl in tunic_slices:
            row = []
            for si in range(n_seg):
                th = (si / n_seg) * 2.0 * math.pi
                sx, cy = math.sin(th), math.cos(th)
                front = max(0.0, cy)
                back = max(0.0, -cy)
                x = sx * rx
                y = -front * (rymf + cfl * front) + back * rymb
                row.append((x, y, z))
            tunic_rings.append(row)

        def torso_weight(co, _rz, _rs):
            z = co.z
            if z < 0.88:
                # Below waist tunic skirt assists thighs gently so strides stay natural
                side_l = max(0.0, min(1.0, (co.x + 0.05) / 0.10))
                th_w = min(0.45, max(0.0, (0.88 - z) / 0.34) * 0.45)
                if co.x >= 0:
                    return {"Hips": 1.0 - th_w * side_l, "Thigh_L": th_w * side_l}
                return {"Hips": 1.0 - th_w * (1.0 - side_l), "Thigh_R": th_w * (1.0 - side_l)}
            if z < 1.00:
                f = (z - 0.88) / 0.12
                return {"Hips": 1.0 - f, "Spine": f}
            if z < 1.14:
                f = (z - 1.00) / 0.14
                return {"Spine": 1.0 - f, "Spine1": f}
            if z < 1.27:
                f = (z - 1.14) / 0.13
                return {"Spine1": 1.0 - f, "Spine2": f}
            f = min(1.0, (z - 1.27) / 0.10)
            sh_w = min(0.35, max(0.0, (abs(co.x) - 0.09) / 0.09) * 0.35)
            cl_bone = "Clavicle_L" if co.x >= 0 else "Clavicle_R"
            w = {"Spine2": max(0.0, (1.0 - f * 0.65) - sh_w), "Neck": f * 0.65}
            if sh_w > 0.02:
                w[cl_bone] = sh_w
            return w

        self.loft_rings(
            tunic_rings,
            uv_rect=(0.56, 0.02, 0.98, 0.53),
            mat_idx=MAT_ROBE_CLOTH,
            closed_cap_top=False,
            weight_fn=torso_weight,
        )

        # 2. Split Open Outer Mage Coat Panels (FrontLeft, FrontRight, BackCoat -> Solidified Shells!)
        # Coat bottom hem maps directly to v=0.01..0.54 in Mat_Hero_RobesAndCloth so embroidered glowing cyan rune trim hugs bottom hems!
        z_levels = [0.32, 0.44, 0.58, 0.72, 0.86]
        # Build Front-Left (+X) and Front-Right (-X) coat panels with generous thigh clearance
        for side in (1.0, -1.0):
            grid = []
            for ri, z in enumerate(z_levels):
                t_up = ri / (len(z_levels) - 1)
                flare_x = (1.0 - t_up) * 0.145
                flare_y = (1.0 - t_up) * 0.125
                hip_bell = math.sin(min(1.0, (1.0 - t_up) * 1.1) * math.pi * 0.85) * 0.032
                row = []
                for ci in range(7):
                    tc = ci / 6.0  # 0 inner split edge -> 1 outer hip wrap
                    ang = side * (0.48 + tc * 1.32)
                    rx = 0.148 + flare_x + hip_bell
                    ry = 0.122 + flare_y + hip_bell
                    pleat = math.sin(tc * math.pi * 2.5) * 0.012 * (1.0 - t_up)
                    px = math.sin(ang) * (rx + pleat)
                    py = -math.cos(ang) * (ry + pleat)
                    row.append((px, py, z))
                grid.append(row)

            rb_name = "RobeFront_L" if side > 0 else "RobeFront_R"
            th_name = "Thigh_L" if side > 0 else "Thigh_R"

            def front_coat_weight(co, t_up, _tc):
                # Waist (t_up=1) binds cleanly to Hips; entire below-hip drape tracks Thigh + RobeFront strongly
                # so front thigh strides never clip through coat panels!
                bend = 1.0 - (t_up ** 2.2)
                th_w = 0.72 * bend
                rb_w = 0.25 * bend
                hips_w = max(0.0, 1.0 - th_w - rb_w)
                return {rb_name: rb_w, th_name: th_w, "Hips": hips_w}

            self.sweep_solid_panel(
                grid,
                thickness=0.009,
                uv_rect=(0.01, 0.01, 0.54, 0.54),
                mat_idx=MAT_ROBE_CLOTH,
                weight_fn=front_coat_weight,
            )

        # Back Sweeping Cloak / Coat Tail (+Y side behind legs)
        back_z = [0.27, 0.40, 0.55, 0.70, 0.87]
        back_grid = []
        for ri, z in enumerate(back_z):
            t_up = ri / (len(back_z) - 1)
            flare = (1.0 - t_up) * 0.095
            row = []
            for ci in range(9):
                tc = (ci / 8.0) * 2.0 - 1.0  # -1 right hip .. +1 left hip across back
                ang = tc * 1.42
                rx = 0.148 + flare * 0.85
                ry = 0.118 + flare
                pleat = math.cos(tc * math.pi * 2.0) * 0.014 * (1.0 - t_up)
                px = math.sin(ang) * rx
                py = math.cos(ang) * (ry + pleat) + 0.015
                row.append((px, py, z))
            back_grid.append(row)

        def back_coat_weight(co, t_up, _tc):
            if t_up > 0.75:
                f = (1.0 - t_up) / 0.25
                return {"Hips": 1.0 - f * 0.4, "RobeBack_01": f * 0.4}
            if t_up > 0.38:
                f = (0.75 - t_up) / 0.37
                return {"Hips": 0.6 * (1.0 - f), "RobeBack_01": 0.4 + 0.45 * f, "RobeBack_02": 0.15 * f}
            f = 1.0 - t_up / 0.38
            return {"RobeBack_01": 0.65 * (1.0 - f * 0.65), "RobeBack_02": 0.35 + 0.42 * f}

        self.sweep_solid_panel(
            back_grid,
            thickness=0.009,
            uv_rect=(0.01, 0.01, 0.54, 0.54),
            mat_idx=MAT_ROBE_CLOTH,
            weight_fn=back_coat_weight,
        )

        # 3. Tailored Fitted Shoulder Mantle & High Crimson-Lined Standing Collar (Z = 1.10 .. 1.40)
        mantle_grid = []
        m_rows = 6
        m_cols = 15
        for ri in range(m_rows):
            t_up = ri / (m_rows - 1)  # 0 draped hem hugging upper chest/shoulders -> 1 turned-up collar
            row = []
            for ci in range(m_cols):
                tc = (ci / (m_cols - 1)) * 2.0 - 1.0  # -1 front right lapel -> 0 back center -> +1 front left lapel
                ang = tc * 2.48
                back_drop = math.cos(tc * math.pi * 0.45) * 0.14
                # Smoothly hug shoulder yoke instead of jutting horizontally outward
                if t_up < 0.72:
                    s_t = t_up / 0.72
                    r_shoulder = 0.172 - 0.068 * (s_t ** 1.6)
                    r_front_back = 0.122 - 0.036 * (s_t ** 1.6)
                    z = (1.13 - back_drop) + s_t * (0.20 + back_drop * 0.88)
                else:
                    c_t = (t_up - 0.72) / 0.28
                    r_shoulder = 0.104 - 0.012 * c_t
                    r_front_back = 0.086 - 0.002 * c_t
                    z = 1.33 + c_t * (0.065 * (1.0 - abs(tc) * 0.35))
                px = math.sin(ang) * r_shoulder
                py = math.cos(ang) * r_front_back
                row.append((px, py, z))
            mantle_grid.append(row)

        def mantle_weight(co, t_up, _tc):
            if t_up > 0.72:
                return {"Spine2": 0.75, "Neck": 0.25}
            if co.x > 0.09:
                f = min(0.55, (co.x - 0.09) / 0.10 * 0.55)
                return {"Spine2": 1.0 - f, "Mantle_L": f * 0.65, "Clavicle_L": f * 0.35}
            if co.x < -0.09:
                f = min(0.55, (-co.x - 0.09) / 0.10 * 0.55)
                return {"Spine2": 1.0 - f, "Mantle_R": f * 0.65, "Clavicle_R": f * 0.35}
            return {"Spine2": 0.70, "Spine1": 0.30}

        # Map mantle cleanly to deep cerulean fabric WITHOUT hem runes (v=0.18..0.53)
        self.sweep_solid_panel(
            mantle_grid,
            thickness=0.008,
            uv_rect=(0.02, 0.20, 0.53, 0.53),
            mat_idx=MAT_ROBE_CLOTH,
            weight_fn=mantle_weight,
        )

        # Gold-trimmed Crimson Sash Scarf accent tucked cleanly around shoulder collar base
        collar_trim_rings = []
        for z_off, rad_mul in ((1.305, 1.0), (1.332, 0.94)):
            row = []
            for si in range(15):
                tc = (si / 14.0) * 2.0 - 1.0
                ang = tc * 2.45
                row.append((math.sin(ang) * 0.114 * rad_mul, math.cos(ang) * 0.092 * rad_mul, z_off))
            collar_trim_rings.append(row)
        self.sweep_solid_panel(
            collar_trim_rings,
            thickness=0.007,
            uv_rect=(0.03, 0.57, 0.52, 0.97),
            mat_idx=MAT_ROBE_CLOTH,
            weight_fn=lambda _c, _rz, _rs: {"Spine2": 0.85, "Neck": 0.15},
        )

        # 4. Crimson-Garnet Waist Sash (Z = 0.83 .. 0.96)
        sash_rings = []
        for ri, (z, rx, rymb, rymf) in enumerate([
            (0.835, 0.145, 0.114, 0.114),
            (0.895, 0.136, 0.106, 0.106),
            (0.955, 0.132, 0.102, 0.104),
        ]):
            tilt = math.sin(ri * 0.7) * 0.008
            sash_rings.append([
                (math.sin(si / 20.0 * 2 * math.pi) * rx,
                 -max(0, math.cos(si / 20.0 * 2 * math.pi)) * rymf + max(0, -math.cos(si / 20.0 * 2 * math.pi)) * rymb,
                 z + math.sin(si / 20.0 * 2 * math.pi) * 0.014 + tilt)
                for si in range(20)
            ])
        self.loft_rings(
            sash_rings,
            uv_rect=(0.02, 0.56, 0.53, 0.98),
            mat_idx=MAT_ROBE_CLOTH,
            weight_fn=lambda c, _rz, _rs: {"Hips": 0.75, "Spine": 0.25},
        )

        # 5. Tooled Leather Utility Belt + Octagonal Bronze Clasp + Left Hip Grimoire Satchel
        belt_rings = []
        for z, rad_x, rad_y in [(0.862, 0.146, 0.116), (0.916, 0.142, 0.113)]:
            belt_rings.append([
                (math.sin(si / 20.0 * 2 * math.pi) * rad_x,
                 -math.cos(si / 20.0 * 2 * math.pi) * rad_y,
                 z)
                for si in range(20)
            ])
        self.loft_rings(
            belt_rings,
            uv_rect=(0.02, 0.02, 0.53, 0.53),
            mat_idx=MAT_LEATHER_METAL,
            weight_fn=lambda c, _rz, _rs: {"Hips": 0.85, "Spine": 0.15},
        )

        # Sculpted octagonal Bronze Belt Buckle + Chest Mantle Clasp + Luminous Cyan Arcane Core Gem
        def add_filigree_buckle(center, rx, ry, rz, bone_w, mat_idx, uv_rect):
            tmp = bmesh.new()
            bmesh.ops.create_icosphere(tmp, subdivisions=2, radius=1.0)
            vmap = {}
            for tv in tmp.verts:
                co = Vector((tv.co.x * rx, tv.co.y * ry, tv.co.z * rz)) + Vector(center)
                nv = self.bm.verts.new(co)
                self.set_weight(nv, bone_w)
                vmap[tv] = nv
            for tf in tmp.faces:
                nf = self.bm.faces.new([vmap[tv] for tv in tf.verts])
                nf.material_index = mat_idx
                nf.smooth = False
                for loop in nf.loops:
                    loop[self.uv_layer].uv = ((uv_rect[0] + uv_rect[2]) * 0.5, (uv_rect[1] + uv_rect[3]) * 0.5)
            tmp.free()

        add_filigree_buckle((0.0, -0.120, 0.889), 0.036, 0.015, 0.034, {"Hips": 0.85, "Spine": 0.15}, MAT_LEATHER_METAL, (0.60, 0.10, 0.95, 0.90))
        add_filigree_buckle((0.0, -0.124, 1.225), 0.028, 0.014, 0.028, {"Spine2": 0.85, "Spine1": 0.15}, MAT_LEATHER_METAL, (0.60, 0.10, 0.95, 0.90))
        add_filigree_buckle((0.0, -0.135, 1.225), 0.016, 0.010, 0.018, {"Spine2": 0.85, "Spine1": 0.15}, MAT_ROBE_CLOTH, (0.66, 0.88, 0.88, 0.96))

        # Left Hip Leather Grimoire Satchel Pouch
        satchel_rings = [
            [(0.145, -0.045, 0.72), (0.188, -0.042, 0.72), (0.190, 0.055, 0.72), (0.145, 0.052, 0.72)],
            [(0.148, -0.048, 0.79), (0.194, -0.044, 0.79), (0.196, 0.058, 0.79), (0.148, 0.054, 0.79)],
            [(0.144, -0.044, 0.85), (0.188, -0.040, 0.85), (0.190, 0.054, 0.85), (0.144, 0.050, 0.85)],
        ]
        self.loft_rings(
            satchel_rings,
            uv_rect=(0.03, 0.03, 0.52, 0.52),
            mat_idx=MAT_LEATHER_METAL,
            closed_cap_bottom=True,
            closed_cap_top=True,
            weight_fn=lambda _c, _rz, _rs: {"Hips": 0.80, "Thigh_L": 0.20},
        )

    def add_legs_and_boots(self):
        """Builds breeches + sculpted adventurer boots with folded leather cuffs, welt soles, & brass straps flush at Z=0.000."""
        for side in (1.0, -1.0):
            s_name = "L" if side > 0 else "R"
            hx, hy, hz = JOINTS[f"Thigh_{s_name}"][0]
            kx, ky, kz = JOINTS[f"Shin_{s_name}"][0]
            ax, ay, az = JOINTS[f"Foot_{s_name}"][0]

            # 1. Breeches (Hip -> Knee -> Upper Calf inside boot)
            n_seg = 16
            leg_profile = [
                (0.280, 0.052, 0.052),  # Inside boot cuff
                (0.380, 0.058, 0.058),  # Calf swell
                (0.485, 0.056, 0.058),  # Knee
                (0.620, 0.068, 0.072),  # Mid thigh
                (0.760, 0.078, 0.082),  # Upper thigh
                (0.875, 0.082, 0.084),  # Hip joint socket
            ]
            leg_rings = []
            for z, rx, ry in leg_profile:
                if z >= kz:
                    t = (z - kz) / (hz - kz)
                    cx, cy = kx + (hx - kx) * t, ky + (hy - ky) * t
                else:
                    t = (z - az) / (kz - az)
                    cx, cy = ax + (kx - ax) * t, ay + (ky - ay) * t
                leg_rings.append([
                    (cx + math.sin(si / n_seg * 2 * math.pi) * rx,
                     cy - math.cos(si / n_seg * 2 * math.pi) * ry,
                     z)
                    for si in range(n_seg)
                ])

            def leg_weight(co, _rz, _rs):
                z = co.z
                if z > 0.80:
                    f = min(1.0, (z - 0.80) / 0.12)
                    return {f"Thigh_{s_name}": 1.0 - f * 0.55, "Hips": f * 0.55}
                if z > 0.54:
                    return {f"Thigh_{s_name}": 1.0}
                if z > 0.43:
                    f = (z - 0.43) / 0.11
                    return {f"Shin_{s_name}": 1.0 - f, f"Thigh_{s_name}": f}
                return {f"Shin_{s_name}": 1.0}

            self.loft_rings(
                leg_rings,
                uv_rect=(0.56, 0.56, 0.98, 0.83),
                mat_idx=MAT_ROBE_CLOTH,
                weight_fn=leg_weight,
            )

            # 2. Cuffed Leather Boots + Sole flush at Z = 0.000!
            # Continuous loft from sole footprint (z=0.000) -> toe/instep -> ankle -> turned leather boot cuff (z=0.335)
            # (z, rx, ry_back, ry_front, cy_shift)
            boot_slices = [
                (0.000, 0.056, 0.064, 0.195, -0.020), # Grounded welt sole flush at Z=0
                (0.018, 0.057, 0.066, 0.198, -0.020), # Sole edge rim
                (0.042, 0.052, 0.058, 0.175, -0.015), # Instep / toe box taper
                (0.072, 0.048, 0.050, 0.088, 0.004),  # Ankle front arch
                (0.115, 0.050, 0.050, 0.055, 0.010),  # Above ankle
                (0.220, 0.060, 0.058, 0.062, 0.008),  # Boot shaft mid-calf
                (0.295, 0.066, 0.064, 0.066, 0.006),  # Boot top rim
                (0.328, 0.073, 0.072, 0.074, 0.006),  # Turned-down folded cuff lip
                (0.292, 0.068, 0.066, 0.068, 0.006),  # Folded cuff bottom overlap
            ]
            boot_rings = []
            for z, rx, rymb, rymf, cy_s in boot_slices:
                cx = ax
                row = []
                for si in range(n_seg):
                    th = (si / n_seg) * 2.0 * math.pi
                    sx, cy_v = math.sin(th), math.cos(th)
                    front = max(0.0, cy_v)
                    back = max(0.0, -cy_v)
                    # Sculpt realistic boot silhouette narrowing gently at toes
                    toe_taper = (1.0 - 0.25 * (front ** 2)) if z < 0.065 else 1.0
                    px = cx + sx * rx * toe_taper
                    py = cy_s - front * rymf + back * rymb
                    row.append((px, py, z))
                boot_rings.append(row)

            def boot_weight(co, _rz, _rs):
                z = co.z
                if z < 0.075:
                    if co.y < -0.095:
                        f = min(1.0, (-co.y - 0.095) / 0.045)
                        return {f"Foot_{s_name}": 1.0 - f, f"Toe_{s_name}": f}
                    return {f"Foot_{s_name}": 1.0}
                if z < 0.13:
                    f = (z - 0.075) / 0.055
                    return {f"Foot_{s_name}": 1.0 - f, f"Shin_{s_name}": f}
                return {f"Shin_{s_name}": 1.0}

            self.loft_rings(
                boot_rings,
                uv_rect=(0.02, 0.57, 0.53, 0.98),
                mat_idx=MAT_LEATHER_METAL,
                closed_cap_bottom=True,
                weight_fn=boot_weight,
            )

            # Brass Boot Ankle Strap & Cuff Stud Accent
            strap_rings = []
            for z, r_ext in [(0.088, 0.054), (0.106, 0.054)]:
                strap_rings.append([
                    (ax + math.sin(si / 12.0 * 2 * math.pi) * r_ext,
                     0.008 - math.cos(si / 12.0 * 2 * math.pi) * (r_ext + 0.012),
                     z)
                    for si in range(12)
                ])
            self.loft_rings(
                strap_rings,
                uv_rect=(0.62, 0.15, 0.94, 0.85),
                mat_idx=MAT_LEATHER_METAL,
                weight_fn=lambda _c, _rz, _rs: {f"Foot_{s_name}": 0.6, f"Shin_{s_name}": 0.4},
            )

    def add_arms_bracers_and_hands(self):
        """Builds sleeves, rolled cuffs, leather forearm bracers, articulated mage glove palms, and 5 sculpted 3-joint fingers."""
        for side_lbl in ("L", "R"):
            s = 1.0 if side_lbl == "L" else -1.0
            along, fwd, down = get_arm_axis(side_lbl)
            va = Vector(along)
            vf = Vector(fwd)
            vd = Vector(down)

            p_clav = Vector(JOINTS[f"Clavicle_{side_lbl}"][0])
            p_shld = Vector(JOINTS[f"UpperArm_{side_lbl}"][0])
            p_elbw = Vector(JOINTS[f"Forearm_{side_lbl}"][0])
            p_wrst = Vector(JOINTS[f"Hand_{side_lbl}"][0])

            # 1. Sleeve & Bracer Loft from Shoulder -> Elbow -> Rolled Cuff -> Leather Bracer -> Wrist
            n_seg = 14
            arm_len_u = (p_elbw - p_shld).length
            arm_len_f = (p_wrst - p_elbw).length

            def frame_at(pos, dir_vec):
                d = dir_vec.normalized()
                f = (vf - d * vf.dot(d)).normalized()
                u = d.cross(f).normalized()
                return pos, d, f, u

            # Build Sleeve with denser elbow loops so 90-degree bends preserve clean volume
            sleeve_pts = [
                (p_shld - va * 0.045, 0.068, 0.064),
                (p_shld + va * 0.025, 0.062, 0.058),
                (p_shld.lerp(p_elbw, 0.45), 0.056, 0.053),
                (p_shld.lerp(p_elbw, 0.82), 0.053, 0.050),
                (p_elbw, 0.052, 0.050),
                (p_elbw.lerp(p_wrst, 0.14), 0.053, 0.051),
                (p_elbw.lerp(p_wrst, 0.25), 0.056, 0.054),  # flared bell cuff roll
                (p_elbw.lerp(p_wrst, 0.30), 0.044, 0.042),
            ]
            sl_rings = []
            for p_c, r1, r2 in sleeve_pts:
                _, d_ax, f_ax, u_ax = frame_at(p_c, (p_wrst - p_shld))
                sl_rings.append([
                    tuple(p_c + f_ax * (math.cos(si / n_seg * 2 * math.pi) * r1) + u_ax * (math.sin(si / n_seg * 2 * math.pi) * r2))
                    for si in range(n_seg)
                ])

            def sleeve_weight(_co, rz, _rs):
                if rz < 0.14:
                    return {f"Clavicle_{side_lbl}": 0.60, f"UpperArm_{side_lbl}": 0.40}
                if rz < 0.38:
                    return {f"UpperArm_{side_lbl}": 1.0}
                if rz < 0.72:
                    f = (rz - 0.38) / 0.34
                    return {f"UpperArm_{side_lbl}": 1.0 - f, f"Forearm_{side_lbl}": f}
                return {f"Forearm_{side_lbl}": 1.0}

            self.loft_rings(
                sl_rings,
                uv_rect=(0.02, 0.06, 0.53, 0.53),
                mat_idx=MAT_ROBE_CLOTH,
                weight_fn=sleeve_weight,
            )

            # 2. Tooeld Leather Forearm Bracer + Bronze Trim (22% .. 95% along Forearm)
            br_pts = [
                (p_elbw.lerp(p_wrst, 0.24), 0.048, 0.044),
                (p_elbw.lerp(p_wrst, 0.55), 0.044, 0.040),
                (p_elbw.lerp(p_wrst, 0.85), 0.036, 0.032),
                (p_wrst, 0.031, 0.025),
            ]
            br_rings = []
            for p_c, r1, r2 in br_pts:
                _, d_ax, f_ax, u_ax = frame_at(p_c, (p_wrst - p_elbw))
                br_rings.append([
                    tuple(p_c + f_ax * (math.cos(si / n_seg * 2 * math.pi) * r1) + u_ax * (math.sin(si / n_seg * 2 * math.pi) * r2))
                    for si in range(n_seg)
                ])

            def bracer_weight(_co, rz, _rs):
                if rz > 0.85:
                    f = (rz - 0.85) / 0.15
                    return {f"Forearm_{side_lbl}": 1.0 - f * 0.45, f"Hand_{side_lbl}": f * 0.45}
                return {f"Forearm_{side_lbl}": 1.0}

            self.loft_rings(
                br_rings,
                uv_rect=(0.02, 0.02, 0.53, 0.53),
                mat_idx=MAT_LEATHER_METAL,
                closed_cap_bottom=True,
                weight_fn=bracer_weight,
            )

            # 3. Sculpted Glove Palm / Metacarpal Shell (Wrist -> Knuckles)
            palm_rings = []
            palm_specs = [
                (-0.005, 0.030, 0.015),  # Wrist cuff
                (0.022, 0.034, 0.015),   # Thumb saddle
                (0.052, 0.037, 0.014),   # Mid palm
                (0.075, 0.036, 0.013),   # Knuckle bridge
            ]
            for dist_a, w_f, t_d in palm_specs:
                center = p_wrst + va * dist_a + vf * (0.003 if dist_a > 0.01 else 0.0)
                palm_rings.append([
                    tuple(center + vf * (math.cos(si / 12.0 * 2 * math.pi) * w_f) + vd * (math.sin(si / 12.0 * 2 * math.pi) * t_d))
                    for si in range(12)
                ])
            self.loft_rings(
                palm_rings,
                uv_rect=(0.03, 0.57, 0.52, 0.98),
                mat_idx=MAT_LEATHER_METAL,
                closed_cap_top=True,
                weight_fn=lambda _co, rz, _rs: (
                    {f"Forearm_{side_lbl}": 0.25, f"Hand_{side_lbl}": 0.75} if rz < 0.2 else {f"Hand_{side_lbl}": 1.0}
                ),
            )

            # 4. Five Individual Articulated 3-Segment Fingers (each mapped strictly to its exact finger chain!)
            finger_rads = {
                "Thumb": 0.0102,
                "Index": 0.0086,
                "Middle": 0.0088,
                "Ring": 0.0082,
                "Pinky": 0.0072,
            }
            for fname, r_base in finger_rads.items():
                seg_count = 2 if fname == "Thumb" else 3
                bone_chain = [f"{fname}_0{i + 1}_{side_lbl}" for i in range(seg_count)]
                pts = [Vector(JOINTS[b][0]) for b in bone_chain] + [Vector(JOINTS[bone_chain[-1]][1])]

                # Sample intermediate loops cleanly at joints & mid-phalanxes
                f_rings = []
                loop_params = []
                total_segs = len(pts) - 1
                steps_per_seg = 2
                for seg_idx in range(total_segs):
                    for sub in range(steps_per_seg):
                        frac = sub / steps_per_seg
                        p = pts[seg_idx].lerp(pts[seg_idx + 1], frac)
                        global_t = (seg_idx + frac) / total_segs
                        rad = r_base * (1.0 - global_t * 0.26)
                        d_dir = (pts[seg_idx + 1] - pts[seg_idx]).normalized()
                        u_dir = d_dir.cross(vf)
                        if u_dir.length < 1e-4:
                            u_dir = vd
                        else:
                            u_dir.normalize()
                        f_dir = u_dir.cross(d_dir).normalized()
                        f_rings.append([
                            tuple(p + f_dir * (math.cos(si / 8.0 * 2 * math.pi) * rad) + u_dir * (math.sin(si / 8.0 * 2 * math.pi) * rad * 0.90))
                            for si in range(8)
                        ])
                        loop_params.append((seg_idx, frac))
                # Fingertip loop
                p_tip = pts[-1]
                d_dir = (pts[-1] - pts[-2]).normalized()
                u_dir = d_dir.cross(vf)
                u_dir = u_dir.normalized() if u_dir.length > 1e-4 else vd
                f_dir = u_dir.cross(d_dir).normalized()
                f_rings.append([
                    tuple(p_tip + f_dir * (math.cos(si / 8.0 * 2 * math.pi) * r_base * 0.62) + u_dir * (math.sin(si / 8.0 * 2 * math.pi) * r_base * 0.56))
                    for si in range(8)
                ])
                loop_params.append((total_segs - 1, 1.0))

                def make_finger_w(bchain, lp):
                    def _w(_co, rz, _rs):
                        idx_f = min(len(lp) - 1, int(round(rz * (len(lp) - 1))))
                        s_i, f_i = lp[idx_f]
                        if s_i == 0 and f_i < 0.25:
                            return {f"Hand_{side_lbl}": 0.45, bchain[0]: 0.55}
                        if f_i > 0.75 and s_i + 1 < len(bchain):
                            return {bchain[s_i]: 0.55, bchain[s_i + 1]: 0.45}
                        return {bchain[s_i]: 1.0}
                    return _w

                # Reinforced armored leather finger gloves vs bare skin fingertips (open-finger mage glove detail!)
                self.loft_rings(
                    f_rings,
                    uv_rect=(0.04, 0.58, 0.50, 0.95),
                    mat_idx=MAT_LEATHER_METAL,
                    closed_cap_bottom=True,
                    closed_cap_top=True,
                    weight_fn=make_finger_w(bone_chain, loop_params),
                )

    def finalize_object(self, name, mats, armature_obj=None):
        """Converts BMesh into a Blender Object, creates Shape Keys, assigns vertex groups, and normalizes weights."""
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        mesh = bpy.data.meshes.new(name)
        self.bm.verts.ensure_lookup_table()
        self.bm.to_mesh(mesh)

        obj = bpy.data.objects.new(name, mesh)
        bpy.context.scene.collection.objects.link(obj)
        for m in mats:
            obj.data.materials.append(m)

        # Create Vertex Groups cleanly from tracked vert_weights (max 4 normalized influences)
        bone_names = sorted({b for ws in self.vert_weights.values() for b in ws})
        vg_map = {b: obj.vertex_groups.new(name=b) for b in bone_names}

        for bm_v, ws in self.vert_weights.items():
            # Keep top 4 weights and renormalize to exact 1.0
            items = sorted(((b, w) for b, w in ws.items() if w > 1e-4), key=lambda kv: -kv[1])[:4]
            total = sum(w for _, w in items)
            if total <= 0:
                continue
            v_idx = bm_v.index
            for b, w in items:
                vg_map[b].add([v_idx], w / total, "REPLACE")

        # Create Basis + Expression Shape Keys cleanly by exact vertex index
        basis = obj.shape_key_add(name="Basis", from_mix=False)
        for key_name, d_map in self.shape_deltas.items():
            if not d_map:
                continue
            sk = obj.shape_key_add(name=key_name, from_mix=False)
            sk.value = 0.0
            for bm_v, delta in d_map.items():
                sk.data[bm_v.index].co = basis.data[bm_v.index].co + delta

        self.bm.free()
        return obj


def build_lod_variants(lod0_obj):
    """Generates LOD1 and LOD2 decimated skinned variants while keeping vertex weights & 3 materials intact."""
    lods = [lod0_obj]
    for lod_idx, ratio in ((1, 0.56), (2, 0.28)):
        dup = lod0_obj.copy()
        dup.data = lod0_obj.data.copy()
        dup.name = f"Hero_ArcaneWarden_LOD{lod_idx}"
        dup.data.name = f"Hero_ArcaneWarden_LOD{lod_idx}"
        bpy.context.scene.collection.objects.link(dup)

        # Must remove shape keys on LOD1/LOD2 duplicate so Decimate modifier can be applied cleanly
        if dup.data.shape_keys:
            dup.shape_key_clear()

        bpy.ops.object.select_all(action="DESELECT")
        bpy.context.view_layer.objects.active = dup
        dup.select_set(True)
        mod = dup.modifiers.new(name="DecimateLOD", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        lods.append(dup)

    return lods


def build_arcane_warden_staff():
    """
    Builds original Arcane Warden Staff (`arcane_warden_staff.blend` & `.glb`) with LOD0/LOD1/LOD2:
      - Origin (0,0,0) = center of right-hand grip; +Z up along stave (+0.92m finial) & -Z down (-0.86m pommel)
      - Organic spiral fluted moon-ash shaft, leather cross-wrap grip, brass pommel & bifurcated antler finial,
        engraved astrolabe rune ring, and glowing faceted cyan core crystal.
    """
    clear_scene()
    mat_staff = build_pbr_material("Mat_Staff_Arcane", "staff_arcane", TEX_DIR, use_emissive=True, emissive_strength=1.7)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    def loft_staff(rings, uv_rect, cap_b=False, cap_t=False, smooth=True):
        n_r = len(rings)
        n_s = len(rings[0])
        u0, v0, u1, v1 = uv_rect
        rverts = [[bm.verts.new(Vector(p)) for p in ring] for ring in rings]
        for ri in range(n_r - 1):
            vv0 = v0 + (v1 - v0) * (ri / max(1, n_r - 1))
            vv1 = v0 + (v1 - v0) * ((ri + 1) / max(1, n_r - 1))
            for si in range(n_s):
                sj = (si + 1) % n_s
                uu0 = u0 + (u1 - u0) * (si / n_s)
                uu1 = u0 + (u1 - u0) * ((si + 1) / n_s)
                try:
                    f = bm.faces.new((rverts[ri][si], rverts[ri][sj], rverts[ri + 1][sj], rverts[ri + 1][si]))
                    f.material_index = 0
                    f.smooth = smooth
                    for lp, uv in zip(f.loops, [(uu0, vv0), (uu1, vv0), (uu1, vv1), (uu0, vv1)]):
                        lp[uv_layer].uv = uv
                except ValueError:
                    pass
        if cap_b:
            cv = bm.verts.new(sum((v.co for v in rverts[0]), Vector()) / n_s)
            for si in range(n_s):
                f = bm.faces.new((cv, rverts[0][(si + 1) % n_s], rverts[0][si]))
                f.smooth = smooth
                for lp in f.loops:
                    lp[uv_layer].uv = ((u0 + u1) * 0.5, v0)
        if cap_t:
            cv = bm.verts.new(sum((v.co for v in rverts[-1]), Vector()) / n_s)
            for si in range(n_s):
                f = bm.faces.new((cv, rverts[-1][si], rverts[-1][(si + 1) % n_s]))
                f.smooth = smooth
                for lp in f.loops:
                    lp[uv_layer].uv = ((u0 + u1) * 0.5, v1)

    # 1. Carved Moon-Ash Stave Shaft (-0.82m .. +0.64m) with subtle S-bend + spiral flute
    shaft_rings = []
    for ri in range(22):
        t = ri / 21.0
        z = -0.82 + t * 1.46
        rad = 0.017 + 0.005 * math.sin(t * math.pi) + (0.008 if t > 0.88 else 0.0)
        bend_x = math.sin(t * math.pi * 1.35) * 0.016
        bend_y = -math.cos(t * math.pi * 0.9) * 0.008
        row = []
        for si in range(14):
            a = (si / 14.0) * 2.0 * math.pi
            flute = 1.0 + 0.08 * math.sin(a * 5.0 + t * 9.0)
            row.append((bend_x + math.cos(a) * rad * flute, bend_y + math.sin(a) * rad * flute, z))
        shaft_rings.append(row)
    loft_staff(shaft_rings, (0.02, 0.02, 0.58, 0.63), cap_b=True, cap_t=True)

    # 2. Leather Grip Wrap (-0.14m .. +0.14m)
    grip_rings = []
    for ri in range(8):
        t = ri / 7.0
        z = -0.14 + t * 0.28
        rad = 0.0225 + 0.002 * math.sin(t * math.pi)
        bend_x = math.sin(((z + 0.82) / 1.46) * math.pi * 1.35) * 0.016
        grip_rings.append([(bend_x + math.cos(si / 12.0 * 2 * math.pi) * rad, math.sin(si / 12.0 * 2 * math.pi) * rad, z) for si in range(12)])
    loft_staff(grip_rings, (0.62, 0.02, 0.98, 0.43), cap_b=True, cap_t=True)

    # 3. Brass Pommel Spike & Mid-Collar Collar Rings
    pommel = [[(math.cos(si / 10.0 * 2 * math.pi) * r, math.sin(si / 10.0 * 2 * math.pi) * r, z) for si in range(10)]
              for z, r in [(-0.90, 0.004), (-0.85, 0.024), (-0.80, 0.021)]]
    loft_staff(pommel, (0.02, 0.67, 0.58, 0.98), cap_b=True, cap_t=True)

    # 4. Bifurcated Antler-Crescent Bronze Finial Prongs (+0.62m .. +0.94m)
    for side in (1.0, -1.0):
        prong_rings = []
        pts = [
            (0.014 * side, -0.006, 0.62),
            (0.055 * side, -0.010, 0.69),
            (0.088 * side, -0.004, 0.78),
            (0.072 * side, 0.004, 0.87),
            (0.032 * side, 0.008, 0.94),
        ]
        rads = [0.020, 0.018, 0.015, 0.011, 0.005]
        for (px, py, pz), rad in zip(pts, rads):
            prong_rings.append([(px + math.cos(si / 8.0 * 2 * math.pi) * rad, py + math.sin(si / 8.0 * 2 * math.pi) * rad, pz) for si in range(8)])
        loft_staff(prong_rings, (0.02, 0.67, 0.58, 0.98), cap_b=True, cap_t=True)

    # 5. Engraved Tilted Astrolabe Rune Halo Ring around Crystal Center (0, 0, 0.79)
    ring_pts = []
    tilt_m = Matrix.Rotation(math.radians(22), 4, "X") @ Matrix.Rotation(math.radians(-14), 4, "Y")
    for si in range(20):
        a = (si / 20.0) * 2.0 * math.pi
        c_p = Vector((math.cos(a) * 0.078, math.sin(a) * 0.078, 0.0))
        o_p = c_p.normalized()
        sec = []
        for k in range(6):
            ka = (k / 6.0) * 2.0 * math.pi
            lp = c_p + o_p * (math.cos(ka) * 0.007) + Vector((0, 0, math.sin(ka) * 0.009))
            wp = tilt_m @ lp + Vector((0.0, 0.0, 0.79))
            sec.append(tuple(wp))
        ring_pts.append(sec)
    ring_pts.append(ring_pts[0])
    loft_staff(ring_pts, (0.02, 0.67, 0.58, 0.98))

    # 6. Faceted Orbiting Arcane Core Crystal (at (0, 0, 0.79), crisp flat-shaded diamond prism!)
    c_rings = [
        [(math.cos(si / 6.0 * 2 * math.pi) * 0.004, math.sin(si / 6.0 * 2 * math.pi) * 0.004, 0.71) for si in range(6)],
        [(math.cos(si / 6.0 * 2 * math.pi) * 0.036, math.sin(si / 6.0 * 2 * math.pi) * 0.036, 0.78) for si in range(6)],
        [(math.cos(si / 6.0 * 2 * math.pi) * 0.030, math.sin(si / 6.0 * 2 * math.pi) * 0.030, 0.82) for si in range(6)],
        [(math.cos(si / 6.0 * 2 * math.pi) * 0.004, math.sin(si / 6.0 * 2 * math.pi) * 0.004, 0.89) for si in range(6)],
    ]
    loft_staff(c_rings, (0.63, 0.48, 0.97, 0.97), cap_b=True, cap_t=True, smooth=False)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh0 = bpy.data.meshes.new("Staff_ArcaneWarden_LOD0")
    bm.to_mesh(mesh0)
    bm.free()

    obj0 = bpy.data.objects.new("Staff_ArcaneWarden_LOD0", mesh0)
    bpy.context.scene.collection.objects.link(obj0)
    obj0.data.materials.append(mat_staff)

    for lod_idx, ratio in ((1, 0.55), (2, 0.28)):
        dup = obj0.copy()
        dup.data = obj0.data.copy()
        dup.name = f"Staff_ArcaneWarden_LOD{lod_idx}"
        dup.data.name = f"Staff_ArcaneWarden_LOD{lod_idx}"
        bpy.context.scene.collection.objects.link(dup)
        bpy.context.view_layer.objects.active = dup
        mod = dup.modifiers.new("DecimateLOD", "DECIMATE")
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)

    os.makedirs(HERO_DIR, exist_ok=True)
    staff_blend = os.path.join(HERO_DIR, "arcane_warden_staff.blend")
    staff_glb = os.path.join(HERO_DIR, "arcane_warden_staff.glb")
    bpy.ops.wm.save_as_mainfile(filepath=staff_blend)
    bpy.ops.export_scene.gltf(
        filepath=staff_glb,
        export_format="GLB",
        export_tangents=True,
        export_yup=True,
    )
    print(f"Built & exported {staff_glb}")


def build_hero_model():
    """Builds Hero_ArcaneWarden LOD0/1/2 + materials + shape keys + saves .blend."""
    clear_scene()
    mat_face = build_pbr_material("Mat_Hero_FaceAndHair", "hero_face_hair", TEX_DIR, use_emissive=False)
    mat_robe = build_pbr_material("Mat_Hero_RobesAndCloth", "hero_robe_cloth", TEX_DIR, use_emissive=True, emissive_strength=1.5)
    mat_leather = build_pbr_material("Mat_Hero_LeatherAndMetal", "hero_leather_metal", TEX_DIR, use_emissive=False)
    mats = [mat_face, mat_robe, mat_leather]

    builder = HeroMeshBuilder()
    builder.add_sculpted_head_and_face()
    builder.add_torso_coat_and_mantle()
    builder.add_legs_and_boots()
    builder.add_arms_bracers_and_hands()

    lod0 = builder.finalize_object("Hero_ArcaneWarden_LOD0", mats)
    lods = build_lod_variants(lod0)
    for o in lods:
        print(f"  {o.name}: {len(o.data.vertices)} verts, {len(o.data.polygons)} polys, shape_keys={len(o.data.shape_keys.key_blocks) if o.data.shape_keys else 0}")

    hero_blend = os.path.join(HERO_DIR, "hero_arcane_warden.blend")
    bpy.ops.wm.save_as_mainfile(filepath=hero_blend)
    print(f"Saved Hero source blend: {hero_blend}")


if __name__ == "__main__":
    generate_all_hero_textures(TEX_DIR)
    build_arcane_warden_staff()
    build_hero_model()
