"""
Blender 4.0.2 headless sculpting + Cycles Multi-Bounce RGB GI & AO baker for
Dead Letters — Wave 25 ("10/10 Monument Valley Multi-Level 3D & True Alabaster Materiality").

Run:
  blender --background --python scripts/blender/bake_alabaster_kit.py

Outputs:
  - src/assets/models/splashDioramaMesh.js      (SPLASH_DIORAMA_MESH — exact ref_alabaster_splash!)
  - src/assets/models/hubDioramaMesh.js         (HUB_DIORAMA_MESH — exact pack1_alabaster_hub!)
  - src/assets/models/lighthouseDioramaMesh.js  (LIGHTHOUSE_DIORAMA_MESH — exact pack1_alabaster_sealed!)
  - src/assets/models/underMapKitMeshes.js      (UNDERMAP_KIT_MESHES — multi-level Monument Valley citadel!)

Coordinate convention:
  Three.js right-handed Y-up (+X east, +Y up, +Z front/south) mapped cleanly into
  Blender Z-up via (bx, by, bz) = (tx, -tz, ty) (det = +1, outward winding preserved!).
  Isometric camera at azimuth=pi/4 sits in (+X, +Y, +Z) looking toward (0, 0, 0).
"""

import base64
import json
import math
import os
import struct
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(REPO_ROOT, "src", "assets", "models")
os.makedirs(OUT_DIR, exist_ok=True)


def t2b(x, y, z):
    """Convert Three.js (x, y_up, z_front) -> Blender (x, -z, y_up)."""
    return Vector((x, -z, y))


def b2t(v):
    """Convert Blender (bx, by, bz) -> Three.js (bx, bz, -by)."""
    return (v.x, v.z, -v.y)


def clear_scene_with_gi_lights(point_lights=None, sun_energy=2.15, sky_strength=0.96):
    """
    Soft luminous coastal sunlit Cycles multi-bounce GI lighting:
      - Keeps sunlit travertine bright ivory (0.72..1.00) and shaded crevices warm sandstone (0.50..0.68)
      - ZERO muddy dark grey bell-tower columns and ZERO yellow light bleed on top crenellations!
    """
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 3
    scene.cycles.diffuse_bounces = 2
    scene.cycles.glossy_bounces = 1
    scene.cycles.ao_bounces = 2
    scene.cycles.ao_bounces_render = 2

    if not scene.world:
        scene.world = bpy.data.worlds.new("CoastalSkyWorld")
    scene.world.use_nodes = True
    nt = scene.world.node_tree
    bg = nt.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.91, 0.93, 0.96, 1.0)
        bg.inputs[1].default_value = sky_strength
    if hasattr(scene.world, "light_settings"):
        scene.world.light_settings.distance = 2.2

    # Soft sunlit warm directional SUN from upper-left (26-deg angular softness)
    sun_data = bpy.data.lights.new(name="CoastalSun", type="SUN")
    sun_data.energy = sun_energy
    sun_data.color = (1.0, 0.968, 0.905)
    sun_data.angle = math.radians(26.0)
    sun_obj = bpy.data.objects.new(name="CoastalSun", object_data=sun_data)
    sun_dir_blender = Vector((0.44, 0.34, -0.83)).normalized()
    sun_obj.rotation_euler = sun_dir_blender.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(sun_obj)

    # Luminous warm-mist fill SUN from front-right so front-facing columns stay sculpted ivory (never muddy grey!)
    fill_data = bpy.data.lights.new(name="CoastalFill", type="SUN")
    fill_data.energy = 0.78
    fill_data.color = (0.93, 0.95, 0.98)
    fill_data.angle = math.radians(54.0)
    fill_obj = bpy.data.objects.new(name="CoastalFill", object_data=fill_data)
    fill_dir = Vector((-0.52, -0.28, -0.80)).normalized()
    fill_obj.rotation_euler = fill_dir.to_track_quat("-Z", "Y").to_euler()
    bpy.context.collection.objects.link(fill_obj)

    # Focused warm amber lantern POINT lights strictly enclosed inside arches/chambers!
    if point_lights:
        for idx, pl in enumerate(point_lights):
            pt_data = bpy.data.lights.new(name=f"LanternPt_{idx}", type="POINT")
            pt_data.energy = pl.get("energy", 11.0)
            pt_data.color = pl.get("color", (1.0, 0.82, 0.46))
            pt_data.shadow_soft_size = pl.get("radius", 0.16)
            pt_obj = bpy.data.objects.new(name=f"LanternPt_{idx}", object_data=pt_data)
            pt_obj.location = t2b(pl["x"], pl["y"], pl["z"])
            bpy.context.collection.objects.link(pt_obj)


class SculptBuilder:
    """Multi-material Monument Valley architectural builder with smooth/faceted pavilions, arches, stairs, & balustrades."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mat_names = []
        self.mat_map = {}

    def mat_idx(self, mat_name):
        if mat_name not in self.mat_map:
            self.mat_map[mat_name] = len(self.mat_names)
            self.mat_names.append(mat_name)
        return self.mat_map[mat_name]

    def _assign_mat(self, faces, mat_name, smooth=False):
        mi = self.mat_idx(mat_name)
        for el in faces:
            if isinstance(el, bmesh.types.BMFace):
                el.material_index = mi
                el.smooth = smooth

    def add_box(self, cx, cy, cz, sx, sy, sz, mat="alabaster", bevel=0.014, rot_y=0.0, smooth=False):
        res = bmesh.ops.create_cube(self.bm, size=1.0)
        verts = res["verts"]
        mat_scale = Matrix.Diagonal((sx, sz, sy, 1.0))
        mat_rot = Matrix.Rotation(rot_y, 4, "Z") if abs(rot_y) > 1e-6 else Matrix.Identity(4)
        mat_trans = Matrix.Translation(t2b(cx, cy, cz))
        bmesh.ops.transform(self.bm, matrix=mat_trans @ mat_rot @ mat_scale, verts=verts)

        faces = list({f for v in verts for f in v.link_faces})
        self._assign_mat(faces, mat, smooth=smooth)

        if bevel > 0.001:
            max_bev = min(sx, sy, sz) * 0.24
            bw = min(bevel, max_bev)
            edges = list({e for f in faces for e in f.edges})
            bev_res = bmesh.ops.bevel(
                self.bm,
                geom=edges,
                offset=bw,
                offset_type="OFFSET",
                segments=1,
                profile=0.5,
                affect="EDGES",
                clamp_overlap=True,
            )
            self._assign_mat(bev_res.get("faces", []), mat, smooth=smooth)

    def add_cylinder(self, cx, cy, cz, r_bottom, r_top, height, segs=16, mat="alabaster", rot_x=0.0, rot_y=0.0, rot_z=0.0, smooth=False):
        res = bmesh.ops.create_cone(
            self.bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=r_bottom,
            radius2=r_top,
            depth=height,
        )
        verts = res["verts"]
        m = Matrix.Translation(t2b(cx, cy, cz))
        if abs(rot_y) > 1e-6:
            m = m @ Matrix.Rotation(rot_y, 4, "Z")
        if abs(rot_x) > 1e-6:
            m = m @ Matrix.Rotation(rot_x, 4, "X")
        if abs(rot_z) > 1e-6:
            m = m @ Matrix.Rotation(-rot_z, 4, "Y")
        bmesh.ops.transform(self.bm, matrix=m, verts=verts)
        faces = list({f for v in verts for f in v.link_faces})
        mi = self.mat_idx(mat)
        for f in faces:
            f.material_index = mi
            f.smooth = bool(smooth and len(f.verts) <= 4)

    def add_sphere(self, cx, cy, cz, radius, segs=16, rings=10, mat="alabaster", scale=(1.0, 1.0, 1.0), smooth=True):
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=segs, v_segments=rings, radius=radius)
        verts = res["verts"]
        m = Matrix.Translation(t2b(cx, cy, cz)) @ Matrix.Diagonal((scale[0], scale[2], scale[1], 1.0))
        bmesh.ops.transform(self.bm, matrix=m, verts=verts)
        faces = list({f for v in verts for f in v.link_faces})
        self._assign_mat(faces, mat, smooth=smooth)

    def add_lathe(self, cx, cz, profile_ry, segs=20, mat="alabaster", smooth=True, rot_y=0.0):
        rings = []
        for r, y in profile_ry:
            ring = []
            for si in range(segs):
                a = rot_y + (si / segs) * math.pi * 2
                ring.append(self.bm.verts.new(t2b(cx + r * math.cos(a), y, cz + r * math.sin(a))))
            rings.append(ring)
        created = []
        for ri in range(len(rings) - 1):
            r0 = rings[ri]
            r1 = rings[ri + 1]
            for si in range(segs):
                sn = (si + 1) % segs
                created.append(self.bm.faces.new((r0[si], r0[sn], r1[sn], r1[si])))
        bc = self.bm.verts.new(t2b(cx, profile_ry[0][1], cz))
        tc = self.bm.verts.new(t2b(cx, profile_ry[-1][1], cz))
        cap_faces = []
        for si in range(segs):
            sn = (si + 1) % segs
            cap_faces.append(self.bm.faces.new((rings[0][sn], rings[0][si], bc)))
            cap_faces.append(self.bm.faces.new((rings[-1][si], rings[-1][sn], tc)))
        self._assign_mat(created, mat, smooth=smooth)
        self._assign_mat(cap_faces, mat, smooth=False)

    def add_dome(self, cx, y_base, cz, radius, height, segs=28, rings=12, mat="alabaster", smooth=True, rot_y=0.0):
        """Curved cupola dome (smooth or crisp faceted architectural pavilion cupola!)."""
        ring_verts = []
        for ri in range(rings):
            phi = (ri / rings) * (math.pi * 0.5)
            r = radius * math.cos(phi)
            y = y_base + height * math.sin(phi)
            ring = []
            for si in range(segs):
                a = rot_y + (si / segs) * math.pi * 2
                ring.append(self.bm.verts.new(t2b(cx + r * math.cos(a), y, cz + r * math.sin(a))))
            ring_verts.append(ring)
        apex = self.bm.verts.new(t2b(cx, y_base + height, cz))
        base_center = self.bm.verts.new(t2b(cx, y_base, cz))
        dome_faces = []
        base_faces = []
        for ri in range(rings - 1):
            r0 = ring_verts[ri]
            r1 = ring_verts[ri + 1]
            for si in range(segs):
                sn = (si + 1) % segs
                dome_faces.append(self.bm.faces.new((r0[si], r0[sn], r1[sn], r1[si])))
        top_ring = ring_verts[-1]
        for si in range(segs):
            sn = (si + 1) % segs
            dome_faces.append(self.bm.faces.new((top_ring[si], top_ring[sn], apex)))
            base_faces.append(self.bm.faces.new((ring_verts[0][sn], ring_verts[0][si], base_center)))
        self._assign_mat(dome_faces, mat, smooth=smooth)
        self._assign_mat(base_faces, mat, smooth=False)

    def add_arch_wall(
        self,
        cx,
        y_base,
        cz,
        width,
        height,
        depth,
        arch_w,
        arch_h,
        axis="z",
        segs=12,
        mat="alabaster",
        recess_mat=None,
    ):
        half_w = width * 0.5
        half_aw = min(arch_w * 0.5, half_w - 0.05)
        pier_w = half_w - half_aw
        radius = half_aw
        spring_y = max(y_base + 0.05, y_base + arch_h - radius)
        top_y = max(spring_y + radius + 0.05, y_base + height)

        def place_box(u_c, y_c, v_c, su, sy, sv, m_name=mat, bev=0.011):
            if axis == "z":
                self.add_box(cx + u_c, y_c, cz + v_c, su, sy, sv, mat=m_name, bevel=bev)
            else:
                self.add_box(cx + v_c, y_c, cz + u_c, sv, sy, su, mat=m_name, bevel=bev)

        if pier_w > 0.01:
            place_box(-half_aw - pier_w * 0.5, (y_base + top_y) * 0.5, 0.0, pier_w, top_y - y_base, depth)
            place_box(half_aw + pier_w * 0.5, (y_base + top_y) * 0.5, 0.0, pier_w, top_y - y_base, depth)

        half_d = depth * 0.5
        front_in, front_out, back_in, back_out = [], [], [], []
        for i in range(segs + 1):
            ang = math.pi * (1.0 - i / segs)
            u_in = math.cos(ang) * radius
            y_in = spring_y + math.sin(ang) * radius
            if axis == "z":
                p_fi = t2b(cx + u_in, y_in, cz + half_d)
                p_fo = t2b(cx + u_in, top_y, cz + half_d)
                p_bi = t2b(cx + u_in, y_in, cz - half_d)
                p_bo = t2b(cx + u_in, top_y, cz - half_d)
            else:
                p_fi = t2b(cx + half_d, y_in, cz + u_in)
                p_fo = t2b(cx + half_d, top_y, cz + u_in)
                p_bi = t2b(cx - half_d, y_in, cz + u_in)
                p_bo = t2b(cx - half_d, top_y, cz + u_in)
            front_in.append(self.bm.verts.new(p_fi))
            front_out.append(self.bm.verts.new(p_fo))
            back_in.append(self.bm.verts.new(p_bi))
            back_out.append(self.bm.verts.new(p_bo))

        flat_faces = []
        vault_faces = []
        for i in range(segs):
            flat_faces.append(self.bm.faces.new((front_in[i], front_in[i + 1], front_out[i + 1], front_out[i])))
            flat_faces.append(self.bm.faces.new((back_in[i + 1], back_in[i], back_out[i], back_out[i + 1])))
            vault_faces.append(self.bm.faces.new((back_in[i], back_in[i + 1], front_in[i + 1], front_in[i])))
            flat_faces.append(self.bm.faces.new((front_out[i], front_out[i + 1], back_out[i + 1], back_out[i])))
        flat_faces.append(self.bm.faces.new((back_in[0], front_in[0], front_out[0], back_out[0])))
        flat_faces.append(self.bm.faces.new((front_in[-1], back_in[-1], back_out[-1], front_out[-1])))
        self._assign_mat(flat_faces, mat, smooth=False)
        self._assign_mat(vault_faces, mat, smooth=True)

        if recess_mat:
            recess_h = (spring_y + radius * 0.96) - y_base
            place_box(0.0, y_base + recess_h * 0.5, -depth * 0.24, arch_w * 1.02, recess_h, depth * 0.18, m_name=recess_mat, bev=0.0)

    def add_stairs(self, x0, z0, y_bottom, y_top, run_len, width, steps=6, direction="+x", mat="alabaster"):
        step_run = run_len / steps
        step_rise = (y_top - y_bottom) / steps
        for i in range(steps):
            h = step_rise * (i + 1)
            cy = y_bottom + h * 0.5
            offset = step_run * (i + 0.5)
            if direction == "+x":
                self.add_box(x0 + offset, cy, z0, step_run + 0.008, h, width, mat=mat, bevel=0.007)
            elif direction == "-x":
                self.add_box(x0 - offset, cy, z0, step_run + 0.008, h, width, mat=mat, bevel=0.007)
            elif direction == "+z":
                self.add_box(x0, cy, z0 + offset, width, h, step_run + 0.008, mat=mat, bevel=0.007)
            elif direction == "-z":
                self.add_box(x0, cy, z0 - offset, width, h, step_run + 0.008, mat=mat, bevel=0.007)

    def add_open_balustrade(self, x0, z0, x1, z1, y_base, height=0.28, posts=7, mat="alabaster"):
        dx = x1 - x0
        dz = z1 - z0
        length = math.sqrt(dx * dx + dz * dz)
        if length < 0.05:
            return
        ang = math.atan2(-dz, dx)
        mx = (x0 + x1) * 0.5
        mz = (z0 + z1) * 0.5
        self.add_box(mx, y_base + 0.025, mz, length, 0.05, 0.09, mat=mat, bevel=0.006, rot_y=ang)
        self.add_box(mx, y_base + height - 0.028, mz, length + 0.04, 0.055, 0.115, mat=mat, bevel=0.009, rot_y=ang)
        for i in range(posts + 1):
            t = i / posts
            px = x0 + dx * t
            pz = z0 + dz * t
            is_end = i == 0 or i == posts
            if is_end:
                self.add_box(px, y_base + height * 0.5, pz, 0.10, height - 0.03, 0.10, mat=mat, bevel=0.008, rot_y=ang)
            else:
                self.add_cylinder(px, y_base + height * 0.5, pz, 0.024, 0.020, height - 0.06, segs=8, mat=mat, smooth=True)

    def add_crenellations(self, cx, y_base, cz, sx, sz, tooth_w=0.22, tooth_h=0.17, mat="alabaster"):
        hx = sx * 0.5 - tooth_w * 0.5
        hz = sz * 0.5 - tooth_w * 0.5
        positions = [
            (-hx, -hz), (0.0, -hz), (hx, -hz),
            (-hx, hz), (0.0, hz), (hx, hz),
            (-hx, 0.0), (hx, 0.0),
        ]
        for px, pz in positions:
            self.add_box(cx + px, y_base + tooth_h * 0.5, cz + pz, tooth_w, tooth_h, tooth_w, mat=mat, bevel=0.01)

    def add_hanging_lantern(self, cx, y_top, cz, scale=1.0):
        """Prominent ornate hanging brass lantern suspended cleanly from y_top with glowing amber core."""
        s = scale
        self.add_cylinder(cx, y_top - 0.12 * s, cz, 0.018 * s, 0.018 * s, 0.24 * s, segs=6, mat="brass")
        self.add_cylinder(cx, y_top - 0.26 * s, cz, 0.165 * s, 0.032 * s, 0.11 * s, segs=4, mat="brass", rot_y=math.pi / 4)
        self.add_box(cx, y_top - 0.42 * s, cz, 0.16 * s, 0.23 * s, 0.16 * s, mat="lanternGlow", bevel=0.012 * s)
        for dx in (-0.09 * s, 0.09 * s):
            for dz in (-0.09 * s, 0.09 * s):
                self.add_box(cx + dx, y_top - 0.42 * s, cz + dz, 0.024 * s, 0.25 * s, 0.024 * s, mat="brass", bevel=0.0)
        self.add_box(cx, y_top - 0.55 * s, cz, 0.21 * s, 0.036 * s, 0.21 * s, mat="brass", bevel=0.005 * s)
        self.add_sphere(cx, y_top - 0.60 * s, cz, 0.032 * s, segs=8, rings=5, mat="brass")

    def _subdivide_long_edges(self, max_len=0.55, passes=2):
        for _ in range(passes):
            long_edges = [e for e in self.bm.edges if e.calc_length() > max_len]
            if not long_edges:
                break
            bmesh.ops.subdivide_edges(self.bm, edges=long_edges, cuts=1, use_grid_fill=True)

    def build_and_bake(self, uv_scale=0.22, gi_samples=24, ao_samples=16, subdivide_len=0.55):
        if subdivide_len and subdivide_len > 0:
            self._subdivide_long_edges(max_len=subdivide_len, passes=2)
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)

        mesh = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(mesh)
        self.bm.free()

        for mname in self.mat_names:
            mat = bpy.data.materials.new(f"{self.name}_{mname}")
            mat.use_nodes = True
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                if mname == "shadedStone":
                    bsdf.inputs["Base Color"].default_value = (0.80, 0.76, 0.71, 1.0)
                else:
                    bsdf.inputs["Base Color"].default_value = (0.96, 0.95, 0.93, 1.0)
                if "Roughness" in bsdf.inputs:
                    bsdf.inputs["Roughness"].default_value = 0.85
            mesh.materials.append(mat)

        # Seamless world-space triplanar UVs (zero horizontal plinth seam bands!)
        uv_layer = mesh.uv_layers.new(name="UVMap")
        for poly in mesh.polygons:
            n = poly.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for li in poly.loop_indices:
                v = mesh.vertices[mesh.loops[li].vertex_index].co
                if az >= ax and az >= ay:
                    u, w = v.x * uv_scale, v.y * uv_scale
                elif ax >= ay and ax >= az:
                    u, w = v.y * uv_scale, v.z * uv_scale
                else:
                    u, w = v.x * uv_scale, v.z * uv_scale
                uv_layer.data[li].uv = (u, w)

        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)

        # Pass 1: Cycles Multi-Bounce RGB GI
        gi_attr = mesh.color_attributes.new(name="GI", type="FLOAT_COLOR", domain="CORNER")
        mesh.color_attributes.active_color = gi_attr
        mesh.color_attributes.render_color_index = 0
        bpy.context.scene.cycles.samples = gi_samples
        bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT"}, target="VERTEX_COLORS")

        # Pass 2: Cycles Ambient Occlusion crevices
        ao_attr = mesh.color_attributes.new(name="AO", type="BYTE_COLOR", domain="CORNER")
        mesh.color_attributes.active_color = ao_attr
        mesh.color_attributes.render_color_index = 1
        bpy.context.scene.cycles.samples = ao_samples
        bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")

        mesh.calc_normals_split()
        gi_data = mesh.color_attributes["GI"].data
        ao_data = mesh.color_attributes["AO"].data
        uv_data = mesh.uv_layers.active.data

        def tone_soft(c):
            c = max(0.0, c)
            mapped = c / (0.68 + c) * 1.46
            return max(0.0, min(1.0, mapped ** 0.68))

        parts_out = []
        for mi, mname in enumerate(self.mat_names):
            polys = [p for p in mesh.polygons if p.material_index == mi]
            if not polys:
                continue

            is_emissive = mname in ("lanternGlow", "crystalGlow", "crystalShell", "crystalCore", "riftGlow")
            is_water = mname == "waterSurface"

            v_lookup = {}
            positions = []
            normals = []
            uvs = []
            vcs = []
            aos = []
            indices = []

            for poly in polys:
                if len(poly.loop_indices) != 3:
                    continue
                for li in poly.loop_indices:
                    loop = mesh.loops[li]
                    co = b2t(mesh.vertices[loop.vertex_index].co)
                    no = b2t(loop.normal)
                    uv = uv_data[li].uv
                    gi_col = gi_data[li].color
                    ao_col = ao_data[li].color
                    ao_luma = max(0.0, min(1.0, (ao_col[0] + ao_col[1] + ao_col[2]) / 3.0))

                    if is_emissive:
                        vr, vg, vb = 255, 255, 255
                        qao = 255
                    elif is_water:
                        vr, vg, vb = 240, 250, 250
                        qao = 246
                    else:
                        r_bl = max(0.0, min(1.0, 0.70 * tone_soft(gi_col[0]) + 0.30 * ao_luma))
                        g_bl = max(0.0, min(1.0, 0.70 * tone_soft(gi_col[1]) + 0.30 * ao_luma))
                        b_bl = max(0.0, min(1.0, 0.70 * tone_soft(gi_col[2]) + 0.30 * ao_luma))
                        vr = max(0, min(255, int(round(r_bl * 127.0)) * 2))
                        vg = max(0, min(255, int(round(g_bl * 127.0)) * 2))
                        vb = max(0, min(255, int(round(b_bl * 127.0)) * 2))
                        qao = max(0, min(255, int(round(ao_luma * 255.0))))

                    qx = max(-32767, min(32767, int(round(co[0] * 1000.0))))
                    qy = max(-32767, min(32767, int(round(co[1] * 1000.0))))
                    qz = max(-32767, min(32767, int(round(co[2] * 1000.0))))
                    nx = max(-127, min(127, int(round(no[0] * 127.0))))
                    ny = max(-127, min(127, int(round(no[1] * 127.0))))
                    nz = max(-127, min(127, int(round(no[2] * 127.0))))
                    qu = max(-32767, min(32767, int(round(uv[0] * 2000.0))))
                    qv = max(-32767, min(32767, int(round(uv[1] * 2000.0))))

                    key = (qx, qy, qz, nx, ny, nz, qu, qv, vr, vg, vb)
                    vi = v_lookup.get(key)
                    if vi is None:
                        vi = len(aos)
                        if vi >= 65535:
                            raise RuntimeError(f"Mesh part {self.name}/{mname} exceeded uint16 vertex cap")
                        v_lookup[key] = vi
                        positions.extend((qx, qy, qz))
                        normals.extend((nx, ny, nz))
                        uvs.extend((qu, qv))
                        vcs.extend((vr, vg, vb))
                        aos.append(qao)
                    indices.append(vi)

            parts_out.append({
                "name": f"{self.name}_{mname}",
                "material": mname,
                "posScale": 0.001,
                "uvScale": 0.0005,
                "verts": len(aos),
                "tris": len(indices) // 3,
                "pos": base64.b64encode(struct.pack(f"<{len(positions)}h", *positions)).decode("ascii"),
                "norm": base64.b64encode(struct.pack(f"<{len(normals)}b", *normals)).decode("ascii"),
                "uv": base64.b64encode(struct.pack(f"<{len(uvs)}h", *uvs)).decode("ascii"),
                "vc": base64.b64encode(bytes(vcs)).decode("ascii"),
                "ao": base64.b64encode(bytes(aos)).decode("ascii"),
                "idx": base64.b64encode(struct.pack(f"<{len(indices)}H", *indices)).decode("ascii"),
            })

        bpy.data.objects.remove(obj, do_unlink=True)
        bpy.data.meshes.remove(mesh, do_unlink=True)
        return {"name": self.name, "parts": parts_out}


# ═════════════════════════════════════════════════════════════════════════════
# 1. DEDICATED SPLASH DIORAMA (exact ref_alabaster_splash_1798488047899.jpg!)
# ═════════════════════════════════════════════════════════════════════════════
def bake_splash_diorama():
    tx, tz = -0.18, -1.62
    clear_scene_with_gi_lights(
        point_lights=[
            # Focused warm amber glow strictly centered inside the open belfry arch (no yellow bleed!)
            {"x": tx, "y": 2.94, "z": tz, "energy": 14.0, "color": (1.0, 0.80, 0.44), "radius": 0.18},
        ],
        sun_energy=2.15,
        sky_strength=0.96,
    )
    b = SculptBuilder("splash_diorama")

    # ── CONTINUOUS SEAMLESS ISLAND PLINTH AROUND RECESSED L-POOL (ZERO HORIZONTAL SEAM BANDS!) ──
    # Single continuous back slab (y = -0.96 .. 0.0), continuous left wing, continuous pool rim walls!
    b.add_box(0.0, -0.48, -0.92, 4.80, 0.96, 2.96, mat="alabaster", bevel=0.022)
    b.add_box(-1.59, -0.48, 1.48, 1.62, 0.96, 1.84, mat="alabaster", bevel=0.022)
    b.add_box(0.81, -0.48, 2.22, 3.18, 0.96, 0.36, mat="alabaster", bevel=0.018)
    b.add_box(2.20, -0.48, 1.30, 0.40, 0.96, 1.56, mat="alabaster", bevel=0.018)
    # Recessed pool basin floor (y = -0.96 .. -0.38)
    b.add_box(0.62, -0.67, 1.30, 2.80, 0.58, 1.52, mat="alabaster", bevel=0.0)

    # CONTINUOUS 3-STEP SUBMERGED MARBLE STAIRS strictly >= 0.07 BELOW waterY (-0.06)!
    # Top step top = -0.14 (0.08 below water surface!), descending cleanly to -0.22 and -0.30!
    b.add_box(-0.66, -0.26, 1.44, 0.26, 0.24, 1.18, mat="alabaster", bevel=0.007)
    b.add_box(-0.42, -0.30, 1.44, 0.26, 0.16, 1.18, mat="alabaster", bevel=0.007)
    b.add_box(-0.18, -0.34, 1.44, 0.26, 0.08, 1.18, mat="alabaster", bevel=0.007)

    # Translucent coastal sea-glass water surface at y = -0.06
    b.add_box(0.62, -0.06, 1.30, 2.76, 0.024, 1.48, mat="waterSurface", bevel=0.0)

    # ── LEFT ARCHED ROMAN COLONNADE WALKWAY + FULL-WIDTH FRONT-LEFT SWEEPING STAIRS ──
    b.add_box(-1.62, 0.26, 1.18, 1.56, 0.52, 1.44, mat="alabaster", bevel=0.02)
    b.add_stairs(-1.42, 1.98, 0.0, 0.52, 0.88, 0.92, steps=6, direction="+z", mat="alabaster")
    b.add_arch_wall(-2.06, 0.52, 0.18, width=1.18, height=1.52, depth=0.44, arch_w=0.68, arch_h=1.02, axis="x", segs=12, mat="alabaster")
    b.add_arch_wall(-2.06, 0.52, -1.00, width=1.18, height=1.52, depth=0.44, arch_w=0.68, arch_h=1.02, axis="x", segs=12, mat="alabaster")
    b.add_box(-2.06, 2.08, -0.41, 0.52, 0.09, 2.48, mat="alabaster", bevel=0.012)
    b.add_box(-1.12, 1.02, -1.72, 1.48, 2.04, 0.92, mat="alabaster", bevel=0.02)

    # ── CENTRAL GRAND STAIRCASE + PROMINENT SUNLIT ARCHED CRIMSON WAX SEAL NICHE (FACING +X/+Z!) ──
    b.add_stairs(-0.92, -0.78, 0.0, 1.46, 1.16, 0.88, steps=9, direction="-z", mat="alabaster")
    # Prominent central sunlit arched shrine pavilion in courtyard heart
    b.add_box(0.28, 0.60, -0.18, 1.00, 1.20, 0.78, mat="alabaster", bevel=0.018)
    b.add_arch_wall(0.28, 0.0, 0.18, width=1.00, height=1.20, depth=0.18, arch_w=0.56, arch_h=0.90, axis="z", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(0.75, 0.0, -0.18, width=0.72, height=0.92, depth=0.14, arch_w=0.28, arch_h=0.50, axis="x", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_box(0.28, 1.24, -0.18, 1.06, 0.08, 0.84, mat="alabaster", bevel=0.012)
    # UNMISTAKABLE EMBOSSED CRIMSON WAX SEAL (`radius = 0.22`, raised relief rings!) framed dead-center in sunlit niche!
    b.add_cylinder(0.28, 0.58, 0.16, 0.225, 0.220, 0.038, segs=24, mat="crimsonWax", rot_x=math.pi / 2, smooth=True)
    b.add_cylinder(0.28, 0.58, 0.184, 0.175, 0.160, 0.024, segs=24, mat="crimsonWax", rot_x=math.pi / 2, smooth=True)
    b.add_cylinder(0.28, 0.58, 0.200, 0.095, 0.085, 0.018, segs=12, mat="crimsonWax", rot_x=math.pi / 2, smooth=True)

    # ── CLEAN OPEN ROMAN RIGHT ARCHWAY (REMOVED CLUMSY PARAPET STEPS!) ──
    b.add_stairs(0.76, -1.24, 0.62, 1.56, 0.78, 0.68, steps=6, direction="-z", mat="alabaster")
    b.add_arch_wall(1.88, 0.0, -0.16, width=1.48, height=1.48, depth=0.46, arch_w=0.92, arch_h=1.14, axis="x", segs=12, mat="alabaster")
    b.add_box(1.88, 1.52, -0.16, 0.54, 0.09, 1.56, mat="alabaster", bevel=0.012)

    # ── FACETED 8-SIDED PAVILION CUPOLA WATCHTOWER + UNMISTAKABLE 1.6x HANGING BRASS LANTERN ──
    b.add_box(tx, 1.12, tz, 1.28, 2.24, 1.28, mat="alabaster", bevel=0.022)
    b.add_box(tx, 2.28, tz, 1.44, 0.11, 1.44, mat="alabaster", bevel=0.014)
    # Tall open 4-pier curved Roman belfry (`y = 2.34 .. 3.56`)
    b.add_arch_wall(tx, 2.34, tz + 0.52, width=1.26, height=1.22, depth=0.22, arch_w=0.76, arch_h=0.98, axis="z", segs=12, mat="alabaster")
    b.add_arch_wall(tx, 2.34, tz - 0.52, width=1.26, height=1.22, depth=0.22, arch_w=0.76, arch_h=0.98, axis="z", segs=12, mat="alabaster")
    b.add_arch_wall(tx + 0.52, 2.34, tz, width=1.26, height=1.22, depth=0.22, arch_w=0.76, arch_h=0.98, axis="x", segs=12, mat="alabaster")
    b.add_arch_wall(tx - 0.52, 2.34, tz, width=1.26, height=1.22, depth=0.22, arch_w=0.76, arch_h=0.98, axis="x", segs=12, mat="alabaster")
    # Stepped cornice + CRISP 8-SIDED FACETED ARCHITECTURAL PAVILION CUPOLA CAP (exact ref_alabaster_splash!)
    b.add_box(tx, 3.60, tz, 1.48, 0.10, 1.48, mat="alabaster", bevel=0.014)
    b.add_box(tx, 3.69, tz, 1.30, 0.08, 1.30, mat="alabaster", bevel=0.012)
    b.add_dome(tx, 3.73, tz, radius=0.68, height=0.62, segs=8, rings=6, mat="alabaster", smooth=False, rot_y=math.pi / 8)
    b.add_sphere(tx, 4.38, tz, radius=0.072, segs=12, rings=8, mat="alabaster", smooth=True)
    # UNMISTAKABLE 1.6x HANGING ORNATE BRASS LANTERN centered squarely in the middle of the tall open arch!
    b.add_hanging_lantern(tx, 3.52, tz, scale=1.42)

    baked = b.build_and_bake(uv_scale=0.22, gi_samples=24, ao_samples=16, subdivide_len=0.55)
    baked["anchors"] = {
        "caseAnchor": {"x": 0.28, "y": 1.28, "z": -0.18},
        "dailyAnchor": {"x": -1.62, "y": 0.62, "z": 1.18},
        "archiveAnchor": {"x": 1.88, "y": 1.56, "z": -0.16},
        "lanternPos": {"x": tx, "y": 2.94, "z": tz},
    }
    return baked


# ═════════════════════════════════════════════════════════════════════════════
# 2. DEDICATED HUB DIORAMA (exact pack1_alabaster_hub_1798483012388.jpg!)
# ═════════════════════════════════════════════════════════════════════════════
def bake_hub_diorama():
    tx, tz = 0.42, -1.56
    clear_scene_with_gi_lights(
        point_lights=[
            # Focused warm amber glow strictly inside the crenellated belfry arch (no yellow bleed on top merlons!)
            {"x": tx, "y": 2.94, "z": tz, "energy": 13.0, "color": (1.0, 0.80, 0.44), "radius": 0.16},
        ],
        sun_energy=2.15,
        sky_strength=0.96,
    )
    b = SculptBuilder("hub_diorama")

    # Continuous seamless plinth slabs framing the L-shaped sea-glass pool (ZERO horizontal UV seam!)
    b.add_box(0.0, -0.48, -0.975, 4.80, 0.96, 2.85, mat="alabaster", bevel=0.022)
    b.add_box(-1.61, -0.48, 1.425, 1.58, 0.96, 1.95, mat="alabaster", bevel=0.022)
    b.add_box(-0.47, -0.48, 0.80, 0.70, 0.96, 0.70, mat="alabaster", bevel=0.018)
    b.add_box(0.80, -0.48, 2.21, 3.20, 0.96, 0.38, mat="alabaster", bevel=0.018)
    b.add_box(2.18, -0.48, 1.24, 0.44, 0.96, 1.62, mat="alabaster", bevel=0.018)
    # Recessed pool floor beneath water (y = -0.96 .. -0.38)
    b.add_box(0.55, -0.67, 1.38, 2.90, 0.58, 1.70, mat="alabaster", bevel=0.0)

    # Continuous submerged marble stairs strictly >= 0.07 BELOW water surface (`waterY = -0.06`)!
    b.add_box(-0.02, -0.26, 1.54, 0.24, 0.24, 0.88, mat="alabaster", bevel=0.007)
    b.add_box(0.22, -0.30, 1.54, 0.24, 0.16, 0.88, mat="alabaster", bevel=0.007)
    b.add_box(0.46, -0.34, 1.54, 0.24, 0.08, 0.88, mat="alabaster", bevel=0.007)

    # Translucent smooth coastal water at y = -0.06
    b.add_box(0.92, -0.06, 1.24, 2.08, 0.024, 1.56, mat="waterSurface", bevel=0.0)
    b.add_box(-0.47, -0.06, 1.59, 0.72, 0.024, 0.86, mat="waterSurface", bevel=0.0)

    # ── LEFT WING: CRENELLATED CORNER TERRACE (DAILY MAP LANDING) ──
    b.add_box(-1.68, 0.28, 1.28, 1.44, 0.56, 2.22, mat="alabaster", bevel=0.02)
    b.add_box(-2.31, 0.68, 1.28, 0.18, 0.24, 2.22, mat="alabaster", bevel=0.011)
    b.add_box(-1.68, 0.68, 2.30, 1.44, 0.24, 0.18, mat="alabaster", bevel=0.011)
    for tz_m in (0.48, 1.28, 2.08):
        b.add_box(-2.31, 0.88, tz_m, 0.18, 0.16, 0.28, mat="alabaster", bevel=0.008)
    for tx_m in (-2.04, -1.24):
        b.add_box(tx_m, 0.88, 2.30, 0.28, 0.16, 0.18, mat="alabaster", bevel=0.008)
    b.add_box(-2.14, 0.82, -0.45, 0.48, 1.64, 1.32, mat="alabaster", bevel=0.018)
    b.add_box(-2.14, 1.18, -1.35, 0.48, 1.12, 0.60, mat="alabaster", bevel=0.016)

    # ── CENTER ELEVATED PORTAL TERRACE FLANKED BY DUAL GRAND STAIRCASES (CASE 001 LANDING) ──
    b.add_arch_wall(-0.42, 0.0, 0.12, width=1.18, height=1.12, depth=0.96, arch_w=0.58, arch_h=0.78, axis="z", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_box(-0.42, 0.56, -0.92, 1.38, 1.12, 1.16, mat="alabaster", bevel=0.02)
    b.add_arch_wall(-0.68, 1.12, -1.58, width=1.68, height=1.28, depth=0.34, arch_w=0.76, arch_h=0.92, axis="z", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_box(-0.68, 2.43, -1.58, 1.78, 0.09, 0.44, mat="alabaster", bevel=0.012)

    b.add_stairs(-1.46, -0.15, 0.56, 1.12, 0.82, 0.72, steps=6, direction="+x", mat="alabaster")
    b.add_stairs(0.28, -0.42, 0.42, 1.12, 0.84, 0.74, steps=7, direction="-z", mat="alabaster")
    b.add_stairs(0.18, 0.35, 0.0, 0.42, 0.56, 0.62, steps=5, direction="-z", mat="alabaster")

    # ── WIDER RIGHT BALUSTRADED TERRACE + TWIN ROMAN BLIND ARCHES + SCULPTED SEAL STELE (ARCHIVE!) ──
    b.add_box(1.50, 0.22, -0.84, 1.84, 0.44, 2.66, mat="alabaster", bevel=0.02)
    b.add_open_balustrade(0.64, 0.40, 2.32, 0.40, 0.44, height=0.30, posts=9, mat="alabaster")
    # Twin recessed Roman blind arches framing the Archive stele behind it
    b.add_arch_wall(1.78, 0.44, -1.62, width=1.24, height=1.24, depth=0.30, arch_w=0.62, arch_h=0.88, axis="z", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(2.26, 0.44, -0.58, width=1.22, height=1.24, depth=0.30, arch_w=0.64, arch_h=0.88, axis="x", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_box(1.78, 1.71, -1.62, 1.32, 0.08, 0.38, mat="alabaster", bevel=0.01)
    b.add_box(2.26, 1.71, -0.58, 0.38, 0.08, 1.32, mat="alabaster", bevel=0.01)

    # Prominent freestanding stepped stone stele pedestal holding the embossed crimson wax seal!
    b.add_box(1.68, 0.50, -0.54, 0.60, 0.12, 0.60, mat="alabaster", bevel=0.012)
    b.add_box(1.68, 0.69, -0.54, 0.44, 0.26, 0.44, mat="alabaster", bevel=0.012)
    b.add_box(1.68, 1.04, -0.54, 0.32, 0.44, 0.24, mat="alabaster", bevel=0.012)
    b.add_cylinder(1.68, 1.06, -0.41, 0.185, 0.180, 0.038, segs=24, mat="crimsonWax", rot_x=math.pi / 2, smooth=True)
    b.add_cylinder(1.68, 1.06, -0.388, 0.130, 0.120, 0.022, segs=24, mat="crimsonWax", rot_x=math.pi / 2, smooth=True)

    # ── TALL CRENELLATED WATCHTOWER + UNMISTAKABLE 1.6x HANGING BRASS LANTERN ──
    b.add_box(tx, 1.36, tz, 1.26, 1.84, 1.26, mat="alabaster", bevel=0.022)
    b.add_arch_wall(tx, 0.44, tz + 0.56, width=0.72, height=0.76, depth=0.18, arch_w=0.34, arch_h=0.56, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(tx, 1.48, tz + 0.57, width=0.54, height=0.50, depth=0.16, arch_w=0.20, arch_h=0.34, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_box(tx, 2.30, tz, 1.40, 0.10, 1.40, mat="alabaster", bevel=0.014)

    b.add_arch_wall(tx, 2.35, tz + 0.51, width=1.26, height=1.18, depth=0.22, arch_w=0.76, arch_h=0.94, axis="z", segs=12, mat="alabaster")
    b.add_arch_wall(tx, 2.35, tz - 0.51, width=1.26, height=1.18, depth=0.22, arch_w=0.76, arch_h=0.94, axis="z", segs=12, mat="alabaster")
    b.add_arch_wall(tx + 0.51, 2.35, tz, width=1.26, height=1.18, depth=0.22, arch_w=0.76, arch_h=0.94, axis="x", segs=12, mat="alabaster")
    b.add_arch_wall(tx - 0.51, 2.35, tz, width=1.26, height=1.18, depth=0.22, arch_w=0.76, arch_h=0.94, axis="x", segs=12, mat="alabaster")

    b.add_box(tx, 3.57, tz, 1.46, 0.11, 1.46, mat="alabaster", bevel=0.014)
    b.add_crenellations(tx, 3.625, tz, 1.42, 1.42, tooth_w=0.25, tooth_h=0.18, mat="alabaster")
    # Prominent 1.6x hanging brass lantern centered in the open belfry arch!
    b.add_hanging_lantern(tx, 3.52, tz, scale=1.40)

    baked = b.build_and_bake(uv_scale=0.22, gi_samples=24, ao_samples=16, subdivide_len=0.55)
    baked["anchors"] = {
        "caseAnchor": {"x": -0.42, "y": 1.25, "z": -0.82},
        "dailyAnchor": {"x": -1.68, "y": 0.65, "z": 1.30},
        "archiveAnchor": {"x": 1.68, "y": 1.28, "z": -0.54},
        "lanternPos": {"x": tx, "y": 2.94, "z": tz},
    }
    return baked


# ═════════════════════════════════════════════════════════════════════════════
# 3. SEALED FINALE COASTAL LIGHTHOUSE DIORAMA (exact pack1_alabaster_sealed!)
# ═════════════════════════════════════════════════════════════════════════════
def bake_lighthouse_diorama():
    lx, lz = -0.58, -0.58
    clear_scene_with_gi_lights(
        point_lights=[
            {"x": lx, "y": 3.44, "z": lz, "energy": 20.0, "color": (1.0, 0.85, 0.50), "radius": 0.24},
        ],
        sun_energy=2.25,
        sky_strength=1.02,
    )
    b = SculptBuilder("lighthouse_diorama")

    # Continuous base slabs framing the open translucent harbor bay (ZERO horizontal plinth seam!)
    b.add_box(-0.98, -0.30, -0.98, 2.64, 1.08, 2.64, mat="alabaster", bevel=0.022)
    b.add_box(-1.72, -0.28, 1.58, 1.16, 1.12, 1.44, mat="alabaster", bevel=0.02)
    b.add_box(1.58, -0.28, -1.72, 1.44, 1.12, 1.16, mat="alabaster", bevel=0.02)
    b.add_box(-1.72, -0.30, 0.60, 1.16, 1.06, 0.62, mat="alabaster", bevel=0.018)
    b.add_box(0.60, -0.30, -1.72, 0.62, 1.06, 1.16, mat="alabaster", bevel=0.018)
    # Deep submerged harbor bay floor (`y = -0.84 .. -0.44`)
    b.add_box(0.86, -0.64, 0.86, 2.88, 0.40, 2.88, mat="alabaster", bevel=0.02)

    # Submerged marble staircases strictly >= 0.08 BELOW water surface (`waterY = -0.10`) so ZERO poke-through!
    # Above-water upper stair flights descend cleanly to water edge, submerged flights sit strictly at y <= -0.18!
    b.add_stairs(-1.14, 1.66, -0.42, -0.18, 0.64, 0.62, steps=4, direction="-x", mat="alabaster")
    b.add_stairs(1.66, -1.14, -0.42, -0.18, 0.64, 0.62, steps=4, direction="-z", mat="alabaster")
    b.add_stairs(0.05, 0.25, -0.18, 0.24, 0.48, 0.58, steps=4, direction="-z", mat="alabaster")

    # Flat silky coastal water plane cleanly ABOVE all submerged treads (`y = -0.10`)!
    b.add_box(0.86, -0.10, 0.86, 2.84, 0.022, 2.84, mat="waterSurface", bevel=0.0)

    # TWO CURVED ROMAN FOOTBRIDGES WITH TRUE OPEN MARBLE BALUSTRADES
    b.add_arch_wall(-0.62, -0.24, 1.24, width=1.24, height=0.54, depth=0.66, arch_w=0.82, arch_h=0.40, axis="z", segs=12, mat="alabaster")
    b.add_open_balustrade(-1.18, 1.50, -0.06, 1.50, 0.30, height=0.24, posts=6, mat="alabaster")
    b.add_open_balustrade(-1.18, 0.96, -0.06, 0.96, 0.30, height=0.24, posts=6, mat="alabaster")

    b.add_arch_wall(1.24, -0.24, -0.62, width=1.24, height=0.54, depth=0.66, arch_w=0.82, arch_h=0.40, axis="x", segs=12, mat="alabaster")
    b.add_open_balustrade(1.50, -1.18, 1.50, -0.06, 0.30, height=0.24, posts=6, mat="alabaster")
    b.add_open_balustrade(0.96, -1.18, 0.96, -0.06, 0.30, height=0.24, posts=6, mat="alabaster")

    # SUBSTANTIAL SCULPTED CLASSICAL STONE PERGOLAS (thick travertine columns + molded architrave + stone slats!)
    for px, pz in ((-1.76, 1.72), (1.72, -1.76)):
        for dx in (-0.34, 0.34):
            for dz in (-0.34, 0.34):
                # Stepped column plinth + substantial carved travertine column + capital!
                b.add_box(px + dx, 0.32, pz + dz, 0.16, 0.08, 0.16, mat="alabaster", bevel=0.008)
                b.add_box(px + dx, 0.65, pz + dz, 0.115, 0.58, 0.115, mat="alabaster", bevel=0.010)
                b.add_box(px + dx, 0.95, pz + dz, 0.15, 0.06, 0.15, mat="alabaster", bevel=0.006)
        # Molded stone architrave beams
        b.add_box(px, 1.01, pz - 0.34, 0.94, 0.10, 0.13, mat="alabaster", bevel=0.008)
        b.add_box(px, 1.01, pz + 0.34, 0.94, 0.10, 0.13, mat="alabaster", bevel=0.008)
        # Stepped carved stone pergola roof rafters
        for slat in (-0.32, -0.16, 0.0, 0.16, 0.32):
            b.add_box(px + slat, 1.08, pz, 0.072, 0.068, 0.96, mat="alabaster", bevel=0.006)

    # Back colonnaded curved Roman arch loggia
    b.add_arch_wall(-1.55, 0.24, -1.96, width=1.18, height=1.08, depth=0.28, arch_w=0.70, arch_h=0.82, axis="z", segs=12, mat="alabaster")
    b.add_arch_wall(-0.38, 0.24, -1.96, width=1.18, height=1.08, depth=0.28, arch_w=0.70, arch_h=0.82, axis="z", segs=12, mat="alabaster")
    b.add_arch_wall(-1.96, 0.24, -0.78, width=1.18, height=1.08, depth=0.28, arch_w=0.70, arch_h=0.82, axis="x", segs=12, mat="alabaster")
    b.add_box(-0.96, 1.35, -1.96, 2.48, 0.08, 0.36, mat="alabaster", bevel=0.01)
    b.add_box(-1.96, 1.35, -0.78, 0.36, 0.08, 1.34, mat="alabaster", bevel=0.01)

    # SMOOTH 28-SEG TAPERED LIGHTHOUSE + CRISP DARK-SHADED RECESSED ARCHED WINDOWS + SPIRAL STAIRS!
    b.add_cylinder(lx, 0.48, lz, 0.94, 0.84, 0.48, segs=28, mat="alabaster", smooth=True)
    b.add_cylinder(lx, 1.79, lz, 0.72, 0.49, 2.14, segs=28, mat="alabaster", smooth=True)
    # Recessed sunlit arched portal + crisp recessed arched lighthouse windows clearly visible along front facets!
    b.add_arch_wall(lx + 0.48, 0.24, lz + 0.48, width=0.52, height=0.66, depth=0.22, arch_w=0.26, arch_h=0.48, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(lx + 0.42, 1.88, lz + 0.32, width=0.30, height=0.40, depth=0.14, arch_w=0.16, arch_h=0.30, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(lx + 0.32, 1.88, lz + 0.42, width=0.30, height=0.40, depth=0.14, arch_w=0.16, arch_h=0.30, axis="x", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(lx + 0.38, 1.24, lz + 0.46, width=0.28, height=0.36, depth=0.14, arch_w=0.14, arch_h=0.26, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")

    spiral_steps = 18
    for i in range(spiral_steps):
        t = i / (spiral_steps - 1)
        ang = 0.55 - t * (math.pi * 1.15)
        r_mid = 0.82 - t * 0.17
        y_step = 0.32 + t * 1.28
        sx = lx + math.cos(ang) * r_mid
        sz = lz + math.sin(ang) * r_mid
        b.add_box(sx, (0.24 + y_step) * 0.5, sz, 0.25, max(0.14, y_step - 0.24), 0.27, mat="alabaster", bevel=0.008, rot_y=-ang)

    # Corbeled stone balcony + open slender balustrade gallery + brass rail
    b.add_cylinder(lx, 2.91, lz, 0.52, 0.74, 0.16, segs=28, mat="alabaster", smooth=True)
    b.add_cylinder(lx, 3.04, lz, 0.74, 0.74, 0.09, segs=28, mat="alabaster", smooth=True)
    for i in range(16):
        a = (i / 16) * math.pi * 2
        b.add_cylinder(lx + math.cos(a) * 0.66, 3.21, lz + math.sin(a) * 0.66, 0.022, 0.020, 0.26, segs=8, mat="alabaster", smooth=True)
    b.add_cylinder(lx, 3.35, lz, 0.70, 0.70, 0.045, segs=28, mat="brass", smooth=True)

    # Open 8-mullioned glowing amber lantern chamber + smooth satin-gold cupola dome
    b.add_cylinder(lx, 3.42, lz, 0.39, 0.39, 0.62, segs=24, mat="lanternGlow", smooth=True)
    for i in range(8):
        a = (i / 8) * math.pi * 2
        b.add_cylinder(lx + math.cos(a) * 0.43, 3.42, lz + math.sin(a) * 0.43, 0.022, 0.022, 0.64, segs=8, mat="brass", smooth=True)
    b.add_cylinder(lx, 3.74, lz, 0.51, 0.47, 0.08, segs=28, mat="brass", smooth=True)
    b.add_dome(lx, 3.78, lz, radius=0.46, height=0.40, segs=28, rings=12, mat="brass", smooth=True)
    b.add_sphere(lx, 4.20, lz, radius=0.068, segs=14, rings=8, mat="brass", smooth=True)
    b.add_cylinder(lx, 4.33, lz, 0.022, 0.005, 0.24, segs=10, mat="brass", smooth=True)

    baked = b.build_and_bake(uv_scale=0.22, gi_samples=24, ao_samples=16, subdivide_len=0.55)
    baked["anchors"] = {
        "lanternPos": {"x": lx, "y": 3.44, "z": lz},
    }
    return baked


# ═════════════════════════════════════════════════════════════════════════════
# 4. UNDER-MAP MULTI-LEVEL MONUMENT VALLEY CITADEL KIT (WAVE 28 MASTER SCULPT!)
# ═════════════════════════════════════════════════════════════════════════════
def bake_undermap_kit():
    kit = {}

    # 4.1 Monolithic Seamless Flush Temple Pavement Slabs (`tilePlinth` & `tilePlinthTall`, width 1.006, ZERO gutters!)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("tilePlinth")
    b.add_box(0.0, 0.11, 0.0, 1.006, 0.22, 1.006, mat="tileTop", bevel=0.002)
    kit["tilePlinth"] = b.build_and_bake(uv_scale=0.26, gi_samples=18, ao_samples=14, subdivide_len=0.55)

    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("tilePlinthTall")
    b.add_box(0.0, -0.16, 0.0, 1.006, 0.76, 1.006, mat="alabaster", bevel=0.003)
    kit["tilePlinthTall"] = b.build_and_bake(uv_scale=0.26, gi_samples=18, ao_samples=14, subdivide_len=0.55)

    # 4.2 Compact 4-Step Multi-Level Terrace Connecting Staircase (`tierStairs`, y = 0.22..0.46)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("tierStairs")
    b.add_stairs(-0.22, 0.0, 0.22, 0.46, 0.44, 0.92, steps=4, direction="+x", mat="alabaster")
    kit["tierStairs"] = b.build_and_bake(uv_scale=0.28, gi_samples=18, ao_samples=14, subdivide_len=0.0)

    # 4.3 SMOOTH SUBSURFACE GLOSSY INK-WATER BASIN (`breachBasin`, y = 0.06 obsidianPool + 2 smooth curved ember arcs!)
    clear_scene_with_gi_lights(
        point_lights=[{"x": 0.0, "y": 0.14, "z": 0.0, "energy": 1.6, "color": (0.85, 0.16, 0.12), "radius": 0.12}],
        sun_energy=2.25,
        sky_strength=0.90,
    )
    b = SculptBuilder("breachBasin")
    # Solid lower footing slab sitting cleanly below the chasm (`y = 0.00 .. 0.045`)
    b.add_box(0.0, 0.022, 0.0, 1.006, 0.044, 1.006, mat="alabaster", bevel=0.003)
    # Flush outer travertine border collar (`y = 0.04 .. 0.21`)
    for px, pz, sx, sz in (
        (0.0, -0.452, 1.006, 0.102),
        (0.0, 0.452, 1.006, 0.102),
        (-0.452, 0.0, 0.102, 0.802),
        (0.452, 0.0, 0.102, 0.802),
    ):
        b.add_box(px, 0.128, pz, sx, 0.172, sz, mat="alabaster", bevel=0.006)
    # Carved dark-slate stepped masonry coping with subtle drainage notches (`darkSlateRim`, y = 0.23 -> 0.05!)
    for px, pz, sx, sz in (
        (-0.23, -0.394, 0.40, 0.088),
        (0.23, -0.394, 0.40, 0.088),
        (-0.23, 0.394, 0.40, 0.088),
        (0.23, 0.394, 0.40, 0.088),
        (-0.394, -0.21, 0.088, 0.34),
        (-0.394, 0.21, 0.088, 0.34),
        (0.394, -0.21, 0.088, 0.34),
        (0.394, 0.21, 0.088, 0.34),
    ):
        b.add_box(px, 0.142, pz, sx, 0.184, sz, mat="darkSlateRim", bevel=0.007)
    # Recessed lower sill inside the 4 drainage notches
    for px, pz, sx, sz in (
        (0.0, -0.394, 0.12, 0.084),
        (0.0, 0.394, 0.12, 0.084),
        (-0.394, 0.0, 0.084, 0.12),
        (0.394, 0.0, 0.084, 0.12),
    ):
        b.add_box(px, 0.105, pz, sx, 0.11, sz, mat="darkSlateRim", bevel=0.004)
    # Smooth glossy reflective dark obsidian ink-water surface cleanly at y = 0.060!
    b.add_box(0.0, 0.054, 0.0, 0.72, 0.012, 0.72, mat="obsidianPool", bevel=0.0)
    # 2 ultra-delicate smooth curved subsurface crimson glow arcs (`0.012` thin, right at y = 0.063 — ZERO jagged sticks!)
    for arc_idx, (r_arc, a0, a1, ox, oz) in enumerate((
        (0.22, -0.65, 1.35, -0.06, -0.04),
        (0.18, 2.25, 4.10, 0.07, 0.05),
    )):
        segs = 8
        for si in range(segs):
            t0 = a0 + (a1 - a0) * (si / segs)
            t1 = a0 + (a1 - a0) * ((si + 1) / segs)
            tm = 0.5 * (t0 + t1)
            px0, pz0 = ox + math.cos(t0) * r_arc, oz + math.sin(t0) * r_arc
            px1, pz1 = ox + math.cos(t1) * r_arc, oz + math.sin(t1) * r_arc
            seg_len = math.hypot(px1 - px0, pz1 - pz0) + 0.004
            seg_ang = math.atan2(-(pz1 - pz0), px1 - px0)
            b.add_box(0.5 * (px0 + px1), 0.063, 0.5 * (pz0 + pz1), seg_len, 0.004, 0.012, mat="riftGlow", bevel=0.0, rot_y=seg_ang)
    kit["breachBasin"] = b.build_and_bake(uv_scale=0.28, gi_samples=20, ao_samples=14, subdivide_len=0.45)

    # 4.4 COHESIVE FULL-FOOTPRINT BASTION TEMPLE BLOCK (`wallFortress`, 0.98 x 1.12 x 0.98 — ZERO tiny Monopoly gazebo!)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("wallFortress")
    # Solid full-footprint carved lower bastion (`y = 0.22 .. 1.24`, 0.98 x 0.98!)
    b.add_box(0.0, 0.73, 0.0, 0.98, 1.02, 0.98, mat="alabaster", bevel=0.015)
    # Deep dark recessed Roman arched doorway on front +Z face & side +X face
    b.add_arch_wall(0.0, 0.22, 0.43, width=0.84, height=0.66, depth=0.14, arch_w=0.38, arch_h=0.52, axis="z", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(0.43, 0.22, 0.0, width=0.84, height=0.66, depth=0.14, arch_w=0.38, arch_h=0.52, axis="x", segs=12, mat="alabaster", recess_mat="shadedStone")
    # Narrow architectural upper blind slit windows on +Z and +X
    b.add_arch_wall(0.0, 0.92, 0.45, width=0.42, height=0.28, depth=0.10, arch_w=0.13, arch_h=0.22, axis="z", segs=8, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(0.45, 0.92, 0.0, width=0.42, height=0.28, depth=0.10, arch_w=0.13, arch_h=0.22, axis="x", segs=8, mat="alabaster", recess_mat="shadedStone")
    # Solid beveled monumental cornice roof slab (`y = 1.24 .. 1.34`, total height 1.12 above tile!)
    b.add_box(0.0, 1.275, 0.0, 1.02, 0.07, 1.02, mat="alabaster", bevel=0.012)
    b.add_box(0.0, 1.325, 0.0, 0.86, 0.04, 0.86, mat="alabaster", bevel=0.008)
    kit["wallFortress"] = b.build_and_bake(uv_scale=0.26, gi_samples=20, ao_samples=16, subdivide_len=0.45)

    # 4.5 Serene Stepped Temple Facade (`perimeterTempleWall`, ZERO sconces!)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("perimeterTempleWall")
    b.add_box(0.0, 0.12, 0.0, 1.08, 0.24, 0.42, mat="alabaster", bevel=0.010)
    b.add_arch_wall(0.0, 0.24, 0.0, width=1.08, height=0.84, depth=0.38, arch_w=0.44, arch_h=0.68, axis="z", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_box(0.0, 1.11, 0.0, 1.10, 0.06, 0.42, mat="alabaster", bevel=0.009)
    b.add_arch_wall(-0.27, 1.14, 0.0, width=0.54, height=0.54, depth=0.34, arch_w=0.16, arch_h=0.34, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(0.27, 1.14, 0.0, width=0.54, height=0.54, depth=0.34, arch_w=0.16, arch_h=0.34, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_box(0.0, 1.72, 0.0, 1.12, 0.08, 0.44, mat="alabaster", bevel=0.012)
    b.add_box(0.0, 1.78, -0.02, 1.08, 0.05, 0.34, mat="alabaster", bevel=0.008)
    kit["perimeterTempleWall"] = b.build_and_bake(uv_scale=0.24, gi_samples=20, ao_samples=16, subdivide_len=0.45)

    # 4.6 Tall Monument Valley Stepped Sanctuary Pavilion (`perimeterTempleTower`, height 2.25)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("perimeterTempleTower")
    b.add_box(0.0, 0.59, -0.06, 1.06, 1.18, 0.52, mat="alabaster", bevel=0.014)
    b.add_arch_wall(0.0, 0.22, 0.16, width=0.96, height=0.88, depth=0.18, arch_w=0.40, arch_h=0.68, axis="z", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_box(0.0, 1.21, -0.04, 1.14, 0.07, 0.62, mat="alabaster", bevel=0.011)
    b.add_box(0.0, 1.68, -0.06, 0.90, 0.88, 0.48, mat="alabaster", bevel=0.014)
    b.add_arch_wall(-0.22, 1.36, 0.16, width=0.38, height=0.64, depth=0.12, arch_w=0.14, arch_h=0.48, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(0.22, 1.36, 0.16, width=0.38, height=0.64, depth=0.12, arch_w=0.14, arch_h=0.48, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_box(0.0, 2.16, -0.06, 1.02, 0.08, 0.58, mat="alabaster", bevel=0.012)
    b.add_box(0.0, 2.23, -0.06, 0.80, 0.06, 0.42, mat="alabaster", bevel=0.010)
    kit["perimeterTempleTower"] = b.build_and_bake(uv_scale=0.24, gi_samples=20, ao_samples=16, subdivide_len=0.48)

    # 4.7 Dramatic Cantilevered Upper Perimeter Roman Arch Bridge (`perimeterCantileverBridge`, height 1.85)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("perimeterCantileverBridge")
    b.add_arch_wall(0.0, 0.22, 0.0, width=1.08, height=1.44, depth=0.44, arch_w=0.66, arch_h=1.18, axis="z", segs=14, mat="alabaster")
    b.add_box(0.0, 0.11, -0.02, 1.08, 0.22, 0.46, mat="alabaster", bevel=0.010)
    b.add_box(0.0, 1.70, 0.02, 1.10, 0.08, 0.56, mat="alabaster", bevel=0.012)
    b.add_box(0.0, 1.80, 0.24, 1.10, 0.12, 0.09, mat="alabaster", bevel=0.009)
    b.add_box(0.0, 1.80, -0.20, 1.10, 0.12, 0.09, mat="alabaster", bevel=0.009)
    kit["perimeterCantileverBridge"] = b.build_and_bake(uv_scale=0.24, gi_samples=20, ao_samples=16, subdivide_len=0.48)

    # 4.8 TALL ELEVATED Perimeter U-Groove Channel Ledge (`frontChannelLedge`: height 0.74, +0.52 above courtyard!)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("frontChannelLedge")
    # Tall solid retaining wall (`y = 0.0..0.62`, width 1.08 along X, depth 0.48 along Z)
    b.add_box(0.0, 0.31, 0.0, 1.08, 0.62, 0.48, mat="alabaster", bevel=0.011)
    # Deeply carved wide U-groove channel (`width 0.20`, floor `y = 0.62`, chiseled curbs `y = 0.62..0.74`)!
    b.add_box(0.0, 0.68, -0.17, 1.08, 0.12, 0.14, mat="alabaster", bevel=0.010)
    b.add_box(0.0, 0.68, 0.17, 1.08, 0.12, 0.14, mat="alabaster", bevel=0.010)
    kit["frontChannelLedge"] = b.build_and_bake(uv_scale=0.26, gi_samples=18, ao_samples=14, subdivide_len=0.45)

    # 4.9 Tall Stepped Crenellated Perimeter Bastion Corner Turret (`perimeterTowerCorner`, height = 2.38)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("perimeterTowerCorner")
    b.add_box(0.0, 1.08, 0.0, 0.86, 2.16, 0.86, mat="alabaster", bevel=0.018)
    b.add_arch_wall(0.0, 1.22, 0.39, width=0.76, height=0.78, depth=0.14, arch_w=0.32, arch_h=0.56, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_arch_wall(0.39, 1.22, 0.0, width=0.76, height=0.78, depth=0.14, arch_w=0.32, arch_h=0.56, axis="x", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_box(0.0, 2.19, 0.0, 0.96, 0.10, 0.96, mat="alabaster", bevel=0.013)
    b.add_crenellations(0.0, 2.24, 0.0, 0.94, 0.94, tooth_w=0.21, tooth_h=0.15, mat="alabaster")
    kit["perimeterTowerCorner"] = b.build_and_bake(uv_scale=0.24, gi_samples=20, ao_samples=16, subdivide_len=0.50)

    # 4.10 BROADER SWEEPING 10-Step Amphitheater Staircase (`perimeterGrandStair`, width 1.18, y = 1.65 -> 0.22!)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("perimeterGrandStair")
    b.add_box(0.0, 0.88, -0.16, 1.18, 1.76, 0.28, mat="alabaster", bevel=0.014)
    b.add_box(0.0, 1.79, -0.16, 1.20, 0.09, 0.36, mat="alabaster", bevel=0.012)
    b.add_box(-0.42, 0.94, 0.32, 0.34, 1.44, 0.82, mat="alabaster", bevel=0.012)
    b.add_stairs(-0.25, 0.32, 0.22, 1.65, 0.98, 0.80, steps=10, direction="-x", mat="alabaster")
    b.add_box(0.22, 0.45, 0.72, 0.98, 0.44, 0.09, mat="alabaster", bevel=0.009)
    kit["perimeterGrandStair"] = b.build_and_bake(uv_scale=0.24, gi_samples=20, ao_samples=16, subdivide_len=0.45)
    kit["perimeterStairWall"] = kit["perimeterGrandStair"]
    kit["perimeterStairCorner"] = kit["perimeterGrandStair"]

    # 4.11 Tall Vaulted Perimeter Arch Wall + Hanging Brass Sconce Lantern (`perimeterArchWall` for Hard 7x7!)
    clear_scene_with_gi_lights(
        point_lights=[{"x": 0.30, "y": 1.24, "z": 0.36, "energy": 6.5, "color": (1.0, 0.80, 0.44), "radius": 0.12}],
        sun_energy=2.25,
        sky_strength=0.90,
    )
    b = SculptBuilder("perimeterArchWall")
    b.add_arch_wall(0.0, 0.20, 0.0, width=1.08, height=1.52, depth=0.36, arch_w=0.52, arch_h=0.96, axis="z", segs=12, mat="alabaster", recess_mat="shadedStone")
    b.add_box(0.0, 0.10, 0.0, 1.08, 0.20, 0.40, mat="alabaster", bevel=0.011)
    b.add_box(0.0, 1.76, 0.0, 1.10, 0.10, 0.44, mat="alabaster", bevel=0.012)
    b.add_box(0.30, 1.44, 0.26, 0.045, 0.045, 0.18, mat="brass", bevel=0.0)
    b.add_hanging_lantern(0.30, 1.44, 0.34, scale=0.56)
    kit["perimeterArchWall"] = b.build_and_bake(uv_scale=0.24, gi_samples=20, ao_samples=16, subdivide_len=0.45)

    # 4.12 Tall Stepped Monument Valley Battlement Parapet Wall (`perimeterParapetWall`)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("perimeterParapetWall")
    b.add_box(0.0, 0.78, -0.02, 1.08, 1.56, 0.34, mat="alabaster", bevel=0.014)
    b.add_box(-0.42, 0.78, 0.14, 0.20, 1.52, 0.12, mat="alabaster", bevel=0.01)
    b.add_box(0.42, 0.78, 0.14, 0.20, 1.52, 0.12, mat="alabaster", bevel=0.01)
    b.add_arch_wall(0.0, 0.78, 0.13, width=0.48, height=0.54, depth=0.09, arch_w=0.22, arch_h=0.38, axis="z", segs=10, mat="alabaster", recess_mat="shadedStone")
    b.add_box(0.0, 1.60, 0.0, 1.10, 0.09, 0.42, mat="alabaster", bevel=0.012)
    b.add_box(-0.32, 1.72, 0.0, 0.34, 0.16, 0.32, mat="alabaster", bevel=0.01)
    b.add_box(0.32, 1.72, 0.0, 0.34, 0.16, 0.32, mat="alabaster", bevel=0.01)
    kit["perimeterParapetWall"] = b.build_and_bake(uv_scale=0.24, gi_samples=20, ao_samples=16, subdivide_len=0.45)

    # 4.13 SOARING REGAL 2-ARCH ROMAN TRAVERTINE AQUEDUCT BRIDGE (`aqueductBridge`, height 1.36!)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("aqueductBridge")
    b.add_arch_wall(-0.27, 0.22, 0.0, width=0.54, height=0.94, depth=0.50, arch_w=0.36, arch_h=0.76, axis="z", segs=12, mat="alabaster")
    b.add_arch_wall(0.27, 0.22, 0.0, width=0.54, height=0.94, depth=0.50, arch_w=0.36, arch_h=0.76, axis="z", segs=12, mat="alabaster")
    for kx in (-0.27, 0.27):
        b.add_box(kx, 1.00, 0.26, 0.09, 0.12, 0.05, mat="alabaster", bevel=0.006)
        b.add_box(kx, 1.00, -0.26, 0.09, 0.12, 0.05, mat="alabaster", bevel=0.006)
    b.add_box(0.0, 1.20, 0.0, 1.08, 0.08, 0.58, mat="alabaster", bevel=0.011)
    b.add_box(0.0, 1.31, -0.24, 1.08, 0.14, 0.09, mat="alabaster", bevel=0.010)
    b.add_box(0.0, 1.31, 0.24, 1.08, 0.14, 0.09, mat="alabaster", bevel=0.010)
    kit["aqueductBridge"] = b.build_and_bake(uv_scale=0.26, gi_samples=20, ao_samples=16, subdivide_len=0.45)

    # 4.14 DELICATE FILIGREE BRASS PAVILION LANTERN (`totemLantern`, refined `0.024` antique-brass struts!)
    clear_scene_with_gi_lights(
        point_lights=[{"x": 0.0, "y": 0.86, "z": 0.0, "energy": 6.5, "color": (1.0, 0.82, 0.44), "radius": 0.10}],
        sun_energy=2.25,
        sky_strength=0.90,
    )
    b = SculptBuilder("totemLantern")
    b.add_box(0.0, 0.27, 0.0, 0.58, 0.10, 0.58, mat="alabaster", bevel=0.012)
    b.add_box(0.0, 0.40, 0.0, 0.44, 0.16, 0.44, mat="alabaster", bevel=0.011)
    b.add_box(0.0, 0.51, 0.0, 0.48, 0.055, 0.48, mat="alabaster", bevel=0.009)
    b.add_box(0.0, 0.565, 0.0, 0.34, 0.045, 0.34, mat="brass", bevel=0.006)
    # Tall luminous warm honey-amber glass chamber framed by slender 0.024 antique-brass filigree struts!
    b.add_box(0.0, 0.81, 0.0, 0.27, 0.44, 0.27, mat="lanternGlow", bevel=0.010)
    for dx in (-0.145, 0.145):
        for dz in (-0.145, 0.145):
            b.add_box(dx, 0.81, dz, 0.024, 0.46, 0.024, mat="brass", bevel=0.002)
    b.add_box(0.0, 1.045, 0.0, 0.34, 0.035, 0.34, mat="brass", bevel=0.004)
    b.add_cylinder(0.0, 1.14, 0.0, 0.26, 0.038, 0.16, segs=4, mat="brass", rot_y=math.pi / 4)
    b.add_sphere(0.0, 1.24, 0.0, 0.042, segs=12, rings=8, mat="brass", smooth=True)
    kit["totemLantern"] = b.build_and_bake(uv_scale=0.30, gi_samples=20, ao_samples=16, subdivide_len=0.0)

    # 4.15 ONE SINGLE SLEEK, ELEGANT 6-SIDED GEM-CUT CRYSTAL PRISM (`totemCrystal` — ZERO messy side shards!)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("totemCrystal")
    b.add_box(0.0, 0.27, 0.0, 0.56, 0.10, 0.56, mat="alabaster", bevel=0.012)
    b.add_box(0.0, 0.39, 0.0, 0.42, 0.14, 0.42, mat="alabaster", bevel=0.011)
    # Inner glowing faceted 6-sided heart crystal (`crystalCore`)
    b.add_cylinder(0.0, 0.78, 0.0, 0.095, 0.075, 0.54, segs=6, mat="crystalCore", smooth=False)
    b.add_cylinder(0.0, 1.15, 0.0, 0.075, 0.003, 0.22, segs=6, mat="crystalCore", smooth=False)
    # ONE clean, slender, razor-sharp 6-sided vertical crystal obelisk prism (`crystalShell`, height 0.90 above plinth!)
    b.add_cylinder(0.0, 0.78, 0.0, 0.17, 0.14, 0.64, segs=6, mat="crystalShell", smooth=False)
    b.add_cylinder(0.0, 1.23, 0.0, 0.14, 0.004, 0.26, segs=6, mat="crystalShell", smooth=False)
    kit["totemCrystal"] = b.build_and_bake(uv_scale=0.30, gi_samples=18, ao_samples=14, subdivide_len=0.0)

    # 4.16 SLEEK TAPERED CLASSICAL CRIMSON STELE OBELISK (`totemWaxObelisk` — ZERO boxy mailbox!)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("totemWaxObelisk")
    # Refined carved 2-tier travertine architectural pedestal (`y = 0.22..0.48`)
    b.add_box(0.0, 0.265, 0.0, 0.58, 0.09, 0.58, mat="alabaster", bevel=0.012)
    b.add_box(0.0, 0.38, 0.0, 0.44, 0.14, 0.44, mat="alabaster", bevel=0.011)
    b.add_box(0.0, 0.465, 0.0, 0.48, 0.036, 0.48, mat="alabaster", bevel=0.007)
    # Sleek tapered 4-sided ceremonial crimson stele obelisk (`base 0.34 -> neck 0.17 -> sharp pyramidion`, height 0.86!)
    # Note: for a 4-sided cylinder rotated 45 deg, side width = r * sqrt(2), so r_bot = 0.240 (w=0.34), r_top = 0.120 (w=0.17)!
    b.add_cylinder(0.0, 0.81, 0.0, 0.240, 0.120, 0.66, segs=4, mat="crimsonWax", rot_y=math.pi / 4, smooth=False)
    b.add_cylinder(0.0, 1.24, 0.0, 0.120, 0.005, 0.20, segs=4, mat="crimsonWax", rot_y=math.pi / 4, smooth=False)
    # Crisp circular embossed wax-seal crest medallion (`radius 0.13`, recessed ring relief) cleanly centered on +Z and +X!
    b.add_cylinder(0.0, 0.80, 0.136, 0.132, 0.124, 0.026, segs=24, mat="crimsonWax", rot_x=math.pi / 2, smooth=True)
    b.add_cylinder(0.0, 0.80, 0.152, 0.088, 0.082, 0.016, segs=24, mat="crimsonWax", rot_x=math.pi / 2, smooth=True)
    b.add_cylinder(0.136, 0.80, 0.0, 0.132, 0.124, 0.026, segs=24, mat="crimsonWax", rot_z=math.pi / 2, smooth=True)
    b.add_cylinder(0.152, 0.80, 0.0, 0.088, 0.082, 0.016, segs=24, mat="crimsonWax", rot_z=math.pi / 2, smooth=True)
    kit["totemWaxObelisk"] = b.build_and_bake(uv_scale=0.30, gi_samples=20, ao_samples=16, subdivide_len=0.0)

    # 4.17 Sentinel Pawn 3 (`totemMoonSpire`) on prominent 8-petal carved stone floor rosette (`radius 0.40`)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("totemMoonSpire")
    b.add_cylinder(0.0, 0.245, 0.0, 0.40, 0.37, 0.05, segs=16, mat="alabaster", smooth=True)
    for i in range(8):
        ang = (i / 8) * math.pi * 2
        b.add_box(math.cos(ang) * 0.30, 0.285, math.sin(ang) * 0.30, 0.14, 0.045, 0.08, mat="alabaster", bevel=0.008, rot_y=-ang)
    b.add_cylinder(0.0, 0.31, 0.0, 0.28, 0.25, 0.06, segs=16, mat="alabaster", smooth=True)
    b.add_lathe(
        0.0,
        0.0,
        [
            (0.24, 0.34),
            (0.22, 0.41),
            (0.15, 0.49),
            (0.11, 0.70),
            (0.175, 0.80),
            (0.105, 0.87),
            (0.18, 1.00),
            (0.175, 1.09),
            (0.095, 1.17),
            (0.025, 1.22),
        ],
        segs=20,
        mat="alabaster",
        smooth=True,
    )
    kit["totemMoonSpire"] = b.build_and_bake(uv_scale=0.30, gi_samples=20, ao_samples=16, subdivide_len=0.0)

    # 4.18 Sentinel Pawn 4 (`totemSundial`) on prominent 8-petal carved stone floor rosette (`radius 0.40`)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("totemSundial")
    b.add_cylinder(0.0, 0.245, 0.0, 0.40, 0.37, 0.05, segs=16, mat="alabaster", smooth=True)
    for i in range(8):
        ang = (i / 8) * math.pi * 2
        b.add_box(math.cos(ang) * 0.30, 0.285, math.sin(ang) * 0.30, 0.14, 0.045, 0.08, mat="alabaster", bevel=0.008, rot_y=-ang)
    b.add_cylinder(0.0, 0.31, 0.0, 0.28, 0.25, 0.06, segs=16, mat="alabaster", smooth=True)
    b.add_lathe(
        0.0,
        0.0,
        [
            (0.25, 0.34),
            (0.23, 0.42),
            (0.17, 0.51),
            (0.12, 0.68),
            (0.19, 0.78),
            (0.12, 0.86),
            (0.035, 1.06),
        ],
        segs=16,
        mat="alabaster",
        smooth=True,
    )
    b.add_sphere(0.0, 1.10, 0.0, 0.072, segs=12, rings=8, mat="brass", smooth=True)
    kit["totemSundial"] = b.build_and_bake(uv_scale=0.30, gi_samples=20, ao_samples=16, subdivide_len=0.0)

    # 4.19 Carved Octagonal Alabaster Compass Signal Relay Medallion (`relayMedallion`)
    clear_scene_with_gi_lights(sun_energy=2.25, sky_strength=0.90)
    b = SculptBuilder("relayMedallion")
    b.add_cylinder(0.0, 0.255, 0.0, 0.38, 0.34, 0.07, segs=8, mat="alabaster")
    b.add_cylinder(0.0, 0.305, 0.0, 0.27, 0.25, 0.045, segs=8, mat="alabaster")
    b.add_cylinder(0.0, 0.335, 0.0, 0.19, 0.18, 0.025, segs=18, mat="brass", smooth=True)
    b.add_cylinder(0.0, 0.355, 0.0, 0.11, 0.09, 0.024, segs=8, mat="alabaster")
    b.add_sphere(0.0, 0.375, 0.0, 0.044, segs=10, rings=6, mat="lanternGlow", smooth=True)
    kit["relayMedallion"] = b.build_and_bake(uv_scale=0.30, gi_samples=18, ao_samples=14, subdivide_len=0.0)

    return kit


def write_js_module(filename, export_name, data):
    path = os.path.join(OUT_DIR, filename)
    payload = json.dumps(data, separators=(",", ":"))
    header = (
        "// Auto-generated by scripts/blender/bake_alabaster_kit.py (Blender 4.0.2 + Cycles RGB GI & AO, Wave 28).\n"
        "// Do not hand-edit; re-run blender --background --python scripts/blender/bake_alabaster_kit.py.\n"
    )
    with open(path, "w", encoding="utf-8") as f:
        f.write(header)
        f.write(f"export const {export_name} = {payload};\n")
        f.write(f"export default {export_name};\n")
    kb = os.path.getsize(path) / 1024.0
    print(f"[bake_alabaster_kit] wrote {filename} ({kb:.1f} KB)")
    return kb


def summarize_model(label, model):
    verts = sum(p["verts"] for p in model["parts"])
    tris = sum(p["tris"] for p in model["parts"])
    mats = [p["material"] for p in model["parts"]]
    print(f"  -> {label}: {verts} verts, {tris} tris, materials={mats}")


def main():
    only_kit = "--only-kit" in sys.argv
    print(f"[bake_alabaster_kit] Starting Wave 28 Blender 4.0.2 Cycles Multi-Bounce RGB GI bake (only_kit={only_kit})...")

    total_kb = 0.0
    if not only_kit:
        splash = bake_splash_diorama()
        summarize_model("splashDioramaMesh", splash)
        total_kb += write_js_module("splashDioramaMesh.js", "SPLASH_DIORAMA_MESH", splash)

        hub = bake_hub_diorama()
        summarize_model("hubDioramaMesh", hub)
        total_kb += write_js_module("hubDioramaMesh.js", "HUB_DIORAMA_MESH", hub)

        lighthouse = bake_lighthouse_diorama()
        summarize_model("lighthouseDioramaMesh", lighthouse)
        total_kb += write_js_module("lighthouseDioramaMesh.js", "LIGHTHOUSE_DIORAMA_MESH", lighthouse)

    kit = bake_undermap_kit()
    kit_tris = 0
    for kname, kmodel in kit.items():
        if kname in ("perimeterStairWall", "perimeterStairCorner"):
            continue
        summarize_model(f"underMapKit.{kname}", kmodel)
        kit_tris += sum(p["tris"] for p in kmodel["parts"])
    kb_kit = write_js_module("underMapKitMeshes.js", "UNDERMAP_KIT_MESHES", kit)
    total_kb += kb_kit

    print(f"[bake_alabaster_kit] DONE! Baked output size: {total_kb:.1f} KB (kit tris={kit_tris})")


if __name__ == "__main__":
    main()
