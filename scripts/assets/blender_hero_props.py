"""
SUPERSTRIKE — Blender 4.0 Sculpted Hero Exterior Prop Authoring
Generates AAA multi-part PBR hero props (eliminating greybox block-trucks and primitive fountains):
  1. assets_edited/props/prop_swat_bearcat.glb      (Lenco BearCat G3 Armored Tactical Rescue Vehicle)
  2. assets_edited/props/prop_embassy_fountain.glb  (European Neoclassical Octagonal Marble & Bronze Fountain)

Both assets export clean `*_LOD0` meshes grounded at Z = 0.0m, compatible with
`CqbMapBuilder` Thin Instances and Meshopt + WebP optimization via `scripts/assets/optimize_glb.mjs`.
"""
import bpy
import bmesh
import math
import os
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT_DIR = os.path.join(ROOT, "assets_edited", "props")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def pack_rgba_image(name, arr, colorspace="sRGB", has_alpha=False):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, width=w, height=h, alpha=has_alpha)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(arr.astype(np.float32).ravel())
    img.pack()
    return img


def make_pbr_from_arrays(name, base_arr, orm_arr=None, norm_arr=None, roughness=0.65, metallic=0.0, norm_strength=0.85, emissive_arr=None, emissive_strength=1.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")

    base_img = pack_rgba_image(f"TEX_{name}_Base", base_arr, "sRGB", has_alpha=False)
    bt = nt.nodes.new("ShaderNodeTexImage")
    bt.image = base_img
    nt.links.new(bt.outputs["Color"], bsdf.inputs["Base Color"])

    if orm_arr is not None:
        orm_img = pack_rgba_image(f"TEX_{name}_ORM", orm_arr, "Non-Color", has_alpha=False)
        ot = nt.nodes.new("ShaderNodeTexImage")
        ot.image = orm_img
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(ot.outputs["Color"], sep.inputs["Color"])
        nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
        nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])
    else:
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic

    if norm_arr is not None:
        norm_img = pack_rgba_image(f"TEX_{name}_Norm", norm_arr, "Non-Color", has_alpha=False)
        ntex = nt.nodes.new("ShaderNodeTexImage")
        ntex.image = norm_img
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.inputs["Strength"].default_value = norm_strength
        nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    if emissive_arr is not None and "Emission Color" in bsdf.inputs:
        em_img = pack_rgba_image(f"TEX_{name}_Emissive", emissive_arr, "sRGB", has_alpha=False)
        et = nt.nodes.new("ShaderNodeTexImage")
        et.image = em_img
        nt.links.new(et.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = emissive_strength

    return mat


def height_to_normal(h_field, strength=2.0):
    dx = np.roll(h_field, -1, axis=1) - np.roll(h_field, 1, axis=1)
    dy = np.roll(h_field, -1, axis=0) - np.roll(h_field, 1, axis=0)
    nx = -dx * strength
    ny = -dy * strength
    nz = np.ones_like(h_field)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    norm = np.ones((h_field.shape[0], h_field.shape[1], 4), dtype=np.float32)
    norm[:, :, 0] = np.clip(nx * inv_l * 0.5 + 0.5, 0.0, 1.0)
    norm[:, :, 1] = np.clip(ny * inv_l * 0.5 + 0.5, 0.0, 1.0)
    norm[:, :, 2] = np.clip(nz * inv_l * 0.5 + 0.5, 0.5, 1.0)
    return norm


def set_auto_smooth(mesh, angle_deg=38.0):
    if hasattr(mesh, "use_auto_smooth"):
        mesh.use_auto_smooth = True
        mesh.auto_smooth_angle = math.radians(angle_deg)
    mesh.update()


def assign_box_uvs_zone(bm, uv_layer, faces, u0, u1, v0=0.04, v1=0.96, scale=0.45):
    u_span = u1 - u0
    v_span = v1 - v0
    for f in faces:
        n = f.normal
        nx, ny, nz = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            if nx >= ny and nx >= nz:
                pu, pv = (co.y * scale) % 1.0, (co.z * scale) % 1.0
            elif ny >= nx and ny >= nz:
                pu, pv = (co.x * scale) % 1.0, (co.z * scale) % 1.0
            else:
                pu, pv = (co.x * scale) % 1.0, (co.y * scale) % 1.0
            loop[uv_layer].uv = (u0 + pu * u_span, v0 + pv * v_span)


def add_lathe_solid(bm, profile_rz, segments=24, z_offset=0.0, smooth=True, mat_idx=0):
    """Revolves a 2D (radius, z) profile around the Z axis into watertight quads."""
    rings = []
    for r, z in profile_rz:
        ring = []
        for k in range(segments):
            ang = (2.0 * math.pi * k) / segments
            ring.append(bm.verts.new(Vector((math.cos(ang) * r, math.sin(ang) * r, z + z_offset))))
        rings.append(ring)

    created_faces = []
    for ri in range(len(rings) - 1):
        r0 = rings[ri]
        r1 = rings[ri + 1]
        for k in range(segments):
            kn = (k + 1) % segments
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = smooth
            f.material_index = mat_idx
            created_faces.append(f)

    # Cap bottom & top if open
    if profile_rz[0][0] > 1e-4:
        fb = bm.faces.new(list(reversed(rings[0])))
        fb.smooth = False
        fb.material_index = mat_idx
        created_faces.append(fb)
    if profile_rz[-1][0] > 1e-4:
        ft = bm.faces.new(rings[-1])
        ft.smooth = False
        ft.material_index = mat_idx
        created_faces.append(ft)
    return created_faces, rings


# ==============================================================================
# 1. LENCO BEARCAT G3 ARMORED SWAT RESCUE VEHICLE (prop_swat_bearcat.glb)
# ==============================================================================
def build_swat_bearcat_materials():
    """
    1024x512 4-Zone Tactical SWAT Armor Atlas:
      - Zone 0 (u: 0.00..0.38): Weathered Matte Dark Slate-Navy Ballistic Armor (riveted panels, subtle tactical wear)
      - Zone 1 (u: 0.38..0.62): Black Powder-Coated Heavy Steel Bullbar, Louvers, Diamond-Plate Steps & Rack
      - Zone 2 (u: 0.62..0.82): Heavy Knobby Vulcanized Rubber Tire Tread + Sidewall
      - Zone 3 (u: 0.82..1.00): Machined Alloy Heavy-Duty Wheel Rim & Chrome Hardware
    Plus dedicated Ballistic Tinted Glass + Emissive Headlight/Strobe material.
    """
    w, h = 1024, 512
    xs = np.arange(w, dtype=np.float32)
    ys = np.arange(h, dtype=np.float32)
    xx, yy = np.meshgrid(xs, ys)
    rng = np.random.default_rng(4401)
    noise = rng.uniform(-1.0, 1.0, (h, w)).astype(np.float32)

    z0 = xx < int(w * 0.38)
    z1 = (xx >= int(w * 0.38)) & (xx < int(w * 0.62))
    z2 = (xx >= int(w * 0.62)) & (xx < int(w * 0.82))
    z3 = xx >= int(w * 0.82)

    base = np.ones((h, w, 4), dtype=np.float32)
    orm = np.ones((h, w, 4), dtype=np.float32)
    h_field = np.zeros((h, w), dtype=np.float32)

    # Zone 0: Matte Tactical Slate-Navy Armor (#1f2630) with panel seams, bolt rows & lower road-dust gradient
    seam_v = ((xx.astype(np.int32) % 96) < 3).astype(np.float32)
    seam_h = ((yy.astype(np.int32) % 128) < 3).astype(np.float32)
    seam = np.maximum(seam_v, seam_h)
    rivet = ((((xx.astype(np.int32) - 8) % 24) < 3) & (((yy.astype(np.int32) - 8) % 64) < 3)).astype(np.float32)
    # Subtle dusty road patina near bottom of UV (v < 0.28)
    dust = np.clip((145.0 - yy) / 145.0, 0.0, 1.0) ** 1.8 * (0.55 + noise * 0.25)
    # Crisp tactical gold/amber identification stripe band in mid-lower UV (v ~ 0.36..0.40)
    stripe = ((yy >= 182) & (yy <= 198)).astype(np.float32)

    r0 = 0.145 + noise * 0.012 - seam * 0.036 + rivet * 0.036 + dust * 0.072
    g0 = 0.170 + noise * 0.012 - seam * 0.040 + rivet * 0.038 + dust * 0.068
    b0 = 0.212 + noise * 0.014 - seam * 0.046 + rivet * 0.040 + dust * 0.056
    r0 = r0 * (1.0 - stripe) + 0.68 * stripe
    g0 = g0 * (1.0 - stripe) + 0.52 * stripe
    b0 = b0 * (1.0 - stripe) + 0.15 * stripe

    base[z0, 0] = np.clip(r0[z0], 0.045, 0.80)
    base[z0, 1] = np.clip(g0[z0], 0.052, 0.70)
    base[z0, 2] = np.clip(b0[z0], 0.064, 0.58)
    orm[z0, 0] = np.clip(0.96 - seam[z0] * 0.28, 0.65, 1.0)
    orm[z0, 1] = np.clip(0.46 + noise[z0] * 0.05 + dust[z0] * 0.22 - stripe[z0] * 0.14, 0.30, 0.84)
    orm[z0, 2] = np.clip(0.42 - dust[z0] * 0.20 - stripe[z0] * 0.24, 0.08, 0.52)
    h_field[z0] = -seam[z0] * 0.48 + rivet[z0] * 0.38 + noise[z0] * 0.05

    # Zone 1: Heavy Powder-Coated Matte Black Steel Bullbar & Diamond-Plate Tread
    dia = (np.sin((xx + yy) * 0.38) * np.sin((xx - yy) * 0.38) > 0.35).astype(np.float32)
    g1 = 0.052 + noise * 0.008 + dia * 0.018
    base[z1, 0] = np.clip(g1[z1] * 0.96, 0.020, 0.18)
    base[z1, 1] = np.clip(g1[z1] * 0.98, 0.020, 0.19)
    base[z1, 2] = np.clip(g1[z1] * 1.04, 0.022, 0.20)
    orm[z1, 0] = 0.94
    orm[z1, 1] = np.clip(0.60 + noise[z1] * 0.05 - dia[z1] * 0.06, 0.46, 0.76)
    orm[z1, 2] = 0.48
    h_field[z1] = dia[z1] * 0.38 + noise[z1] * 0.05

    # Zone 2: Heavy Off-Road Vulcanized Tire Rubber with Deep Diagonal Tread Grooves
    chevron = np.sin(yy * 0.28 + np.abs((xx - int(w * 0.72)) * 0.16))
    tread = (chevron > 0.05).astype(np.float32)
    g2 = 0.032 + tread * 0.018 + noise * 0.006
    base[z2, 0] = np.clip(g2[z2] * 1.02, 0.015, 0.11)
    base[z2, 1] = np.clip(g2[z2] * 1.00, 0.015, 0.11)
    base[z2, 2] = np.clip(g2[z2] * 0.98, 0.015, 0.11)
    orm[z2, 0] = np.clip(0.84 + tread[z2] * 0.14, 0.72, 1.0)
    orm[z2, 1] = np.clip(0.84 + noise[z2] * 0.04, 0.74, 0.94)
    orm[z2, 2] = 0.02
    h_field[z2] = tread[z2] * 0.65 + noise[z2] * 0.05

    # Zone 3: Gunmetal Alloy Wheel Rim & Heavy Hardware
    g3 = 0.38 + noise * 0.022 + np.sin(xx * 0.35) * 0.014
    base[z3, 0] = np.clip(g3[z3] * 0.96, 0.20, 0.56)
    base[z3, 1] = np.clip(g3[z3] * 0.99, 0.20, 0.58)
    base[z3, 2] = np.clip(g3[z3] * 1.04, 0.22, 0.60)
    orm[z3, 0] = 0.95
    orm[z3, 1] = np.clip(0.34 + noise[z3] * 0.04, 0.24, 0.46)
    orm[z3, 2] = 0.78
    h_field[z3] = noise[z3] * 0.08

    norm = height_to_normal(h_field, strength=1.8)
    mat_armor = make_pbr_from_arrays("MAT_BearCat_ArmorAtlas", base, orm_arr=orm, norm_arr=norm, norm_strength=0.90)

    # Glass / Headlight / Emergency Lightbar Atlas (256x256, 4 horizontal bands)
    gw, gh = 256, 256
    gbase = np.ones((gh, gw, 4), dtype=np.float32)
    gem = np.zeros((gh, gw, 4), dtype=np.float32)
    gem[:, :, 3] = 1.0
    # Band 0 (y 0..128): Smoked ballistic glass (#0f1e30)
    gbase[:128, :, 0] = 0.045
    gbase[:128, :, 1] = 0.075
    gbase[:128, :, 2] = 0.118
    # Band 1 (y 128..172): Warm-white tactical LED headlight
    gbase[128:172, :, :3] = [0.95, 0.92, 0.80]
    gem[128:172, :, :3] = [0.95, 0.90, 0.72]
    # Band 2 (y 172..214): Police Red strobe / taillight
    gbase[172:214, :, :3] = [0.82, 0.08, 0.08]
    gem[172:214, :, :3] = [0.95, 0.12, 0.10]
    # Band 3 (y 214..256): Police Blue strobe beacon
    gbase[214:256, :, :3] = [0.10, 0.34, 0.95]
    gem[214:256, :, :3] = [0.14, 0.44, 1.00]

    mat_glass = make_pbr_from_arrays(
        "MAT_BearCat_GlassLights",
        gbase,
        roughness=0.10,
        metallic=0.18,
        emissive_arr=gem,
        emissive_strength=1.45,
    )
    return mat_armor, mat_glass


def build_swat_bearcat():
    clear_scene()
    mat_armor, mat_glass = build_swat_bearcat_materials()

    root = bpy.data.objects.new("prop_swat_bearcat_root", None)
    bpy.context.collection.objects.link(root)

    # --- 1. Sculpted Armored Hull + Bullbar + Roof Turret + Running Boards + 4 Deep-Tread Wheels (1 draw call!) ---
    hull_mesh = bpy.data.meshes.new("BearCat_Body_LOD0")
    hull_obj = bpy.data.objects.new("BearCat_Body_LOD0", hull_mesh)
    bpy.context.collection.objects.link(hull_obj)
    hull_obj.parent = root
    hull_obj.data.materials.append(mat_armor)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    def add_box(cx, cy, cz, sx, sy, sz, u0, u1, rot_x=0.0, rot_y=0.0, rot_z=0.0, bevel_w=0.0, smooth=False, scale_uv=0.45):
        prev_f = set(bm.faces)
        res = bmesh.ops.create_cube(bm, size=1.0)
        xf = (
            Matrix.Translation(Vector((cx, cy, cz)))
            @ Euler((rot_x, rot_y, rot_z), "XYZ").to_matrix().to_4x4()
            @ Matrix.Diagonal((sx, sy, sz, 1.0))
        )
        bmesh.ops.transform(bm, matrix=xf, verts=res["verts"])
        if bevel_w > 0.0:
            edges = list({e for v in res["verts"] for e in v.link_edges})
            bmesh.ops.bevel(bm, geom=edges, offset=bevel_w, segments=2, affect="EDGES", clamp_overlap=True)
        new_f = [f for f in bm.faces if f not in prev_f]
        for f in new_f:
            f.smooth = smooth
        assign_box_uvs_zone(bm, uv, new_f, u0, u1, scale=scale_uv)

    def add_cyl(cx, cy, cz, r1, r2, depth, segs, u0, u1, rot_x=0.0, rot_y=0.0, rot_z=0.0, smooth=True):
        prev_f = set(bm.faces)
        res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
        xf = (
            Matrix.Translation(Vector((cx, cy, cz)))
            @ Euler((rot_x, rot_y, rot_z), "XYZ").to_matrix().to_4x4()
        )
        bmesh.ops.transform(bm, matrix=xf, verts=res["verts"])
        new_f = [f for f in bm.faces if f not in prev_f]
        for f in new_f:
            f.smooth = smooth
        assign_box_uvs_zone(bm, uv, new_f, u0, u1, scale=0.8)

    # Sculpted Lenco BearCat side profile lofted across X = [-1.06 .. +1.06] with chamfered upper ballistic tumblehome!
    profile_yz = [
        (2.84, 0.56),   # Front lower glacis nose
        (2.90, 1.24),   # Front vertical armored grille face
        (2.74, 1.48),   # Sloped hood front lip
        (1.48, 1.66),   # Hood cowl at windshield base
        (0.92, 2.54),   # Raked ballistic windshield top header
        (0.68, 2.66),   # Chamfered front roof brow
        (-2.68, 2.66),  # Armored flat roof deck
        (-2.90, 2.52),  # Rear roof chamfer
        (-2.92, 0.58),  # Rear armored twin-door face
        (-2.60, 0.44),  # Rear underbody kickup
        (2.55, 0.44),   # Heavy chassis skid plate floor
    ]
    prev_f = set(bm.faces)
    loops_v = []
    for xi, x_base in enumerate([-1.06, -0.96, 0.96, 1.06]):
        ring = []
        is_outer = xi in (0, 3)
        for py, pz in profile_yz:
            taper = 0.0
            if pz > 1.65:
                taper = ((pz - 1.65) / 1.02) * 0.14
            if py > 1.50:
                taper += ((py - 1.50) / 1.40) * 0.08
            sx = math.copysign(max(0.1, abs(x_base) - taper), x_base)
            sz = pz
            if is_outer and pz > 2.56:
                sz -= 0.07
            elif is_outer and pz < 0.52:
                sz += 0.06
            ring.append(bm.verts.new(Vector((sx, py, sz))))
        loops_v.append(ring)

    n_p = len(profile_yz)
    for si in range(len(loops_v) - 1):
        r0 = loops_v[si]
        r1 = loops_v[si + 1]
        for k in range(n_p):
            kn = (k + 1) % n_p
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = False
    fl = bm.faces.new(list(reversed(loops_v[0])))
    fr = bm.faces.new(loops_v[-1])
    fl.smooth = False
    fr.smooth = False
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f not in prev_f])
    hull_faces = [f for f in bm.faces if f not in prev_f]
    for f in hull_faces:
        n = f.normal
        nx, ny, nz = abs(n.x), abs(n.y), abs(n.z)
        for loop in f.loops:
            co = loop.vert.co
            v_norm = max(0.02, min(0.98, (co.z - 0.35) / 2.40))
            if nx >= ny and nx >= nz:
                u_norm = ((co.y + 3.0) / 6.0) % 1.0
            elif ny >= nx and ny >= nz:
                u_norm = ((co.x + 1.2) / 2.4) % 1.0
            else:
                u_norm = ((co.x + 1.2) / 2.4) % 1.0
                v_norm = 0.72 + ((co.y + 3.0) / 24.0) % 0.24
            loop[uv].uv = (0.015 + u_norm * 0.35, v_norm)

    # Flared Trapezoidal Armored Wheel-Well Fenders (4 corners — correct wheel-arch flare angles!)
    wheel_ys = [1.88, -1.62]
    for wy in wheel_ys:
        for side in (-1.0, 1.0):
            add_box(side * 1.08, wy, 1.12, 0.14, 0.72, 0.09, 0.39, 0.60, bevel_w=0.02)
            add_box(side * 1.08, wy + 0.48, 0.86, 0.14, 0.10, 0.56, 0.39, 0.60, rot_x=0.46, bevel_w=0.02)
            add_box(side * 1.08, wy - 0.48, 0.86, 0.14, 0.10, 0.56, 0.39, 0.60, rot_x=-0.46, bevel_w=0.02)
            add_box(side * 0.92, wy, 0.72, 0.32, 1.12, 0.68, 0.39, 0.60)

    # Heavy Armored Front Push-Bumper / Ram Bullbar (Zone 1 Black Powder-Coated Steel)
    add_box(0.0, 3.02, 0.70, 2.26, 0.26, 0.32, 0.39, 0.60, bevel_w=0.035)
    for sx in (-0.54, 0.54):
        add_box(sx, 3.10, 1.08, 0.085, 0.14, 0.68, 0.39, 0.60, rot_x=-0.12, bevel_w=0.015)
        add_cyl(sx, 3.18, 0.66, 0.055, 0.055, 0.05, 12, 0.83, 0.98, rot_y=math.pi * 0.5)
    for gz in (0.94, 1.16, 1.34):
        add_cyl(0.0, 3.12 + (1.16 - gz) * 0.12, gz, 0.028, 0.028, 1.12, 12, 0.39, 0.60, rot_y=math.pi * 0.5)
    # Recessed armored front radiator louver slats
    add_box(0.0, 2.91, 1.12, 1.24, 0.06, 0.42, 0.39, 0.60)
    for lz in (0.97, 1.05, 1.13, 1.21, 1.29):
        add_box(0.0, 2.94, lz, 1.14, 0.05, 0.026, 0.83, 0.98)
    # Flush low-profile sloped hood power-dome (rot_x = -0.142 matches exact hood slope (2.74,1.48)->(1.48,1.66)!)
    add_box(0.0, 2.12, 1.59, 0.88, 1.04, 0.06, 0.02, 0.36, rot_x=-0.142, bevel_w=0.02)
    for ly, lz in [(1.76, 1.65), (1.92, 1.63), (2.08, 1.60)]:
        add_box(0.0, ly, lz, 0.68, 0.05, 0.024, 0.39, 0.60, rot_x=-0.142)

    # Rear Heavy Step Bumper + Spare Rear Door Hinges & Ladder
    add_box(0.0, -3.02, 0.62, 2.22, 0.24, 0.22, 0.39, 0.60, bevel_w=0.03)
    for rz in (0.95, 1.35, 1.75, 2.15):
        add_cyl(0.68, -2.97, rz, 0.018, 0.018, 0.42, 8, 0.39, 0.60, rot_y=math.pi * 0.5)
    for sx in (0.48, 0.88):
        add_cyl(sx, -2.96, 1.56, 0.018, 0.018, 1.55, 8, 0.39, 0.60)

    # Full-Length Tactical Side Running Boards + Armored Door Handles + Side Gunports + Wing Mirrors
    for side in (-1.0, 1.0):
        add_box(side * 1.15, 0.13, 0.50, 0.22, 2.26, 0.075, 0.39, 0.60, bevel_w=0.018)
        add_cyl(side * 0.96, -0.75, 2.54, 0.020, 0.020, 3.10, 10, 0.39, 0.60, rot_x=math.pi * 0.5)
        for py in (-2.20, -0.75, 0.72):
            add_box(side * 0.92, py, 2.54, 0.10, 0.04, 0.04, 0.39, 0.60)
        for gy in (-0.30, -1.15, -2.05):
            add_box(side * 1.01, gy, 1.88, 0.05, 0.26, 0.22, 0.39, 0.60, bevel_w=0.01)
            add_cyl(side * 1.04, gy, 1.88, 0.055, 0.055, 0.04, 12, 0.83, 0.98, rot_y=math.pi * 0.5)
        for hz in (1.05, 1.55):
            add_box(side * 1.04, 1.18, hz, 0.05, 0.11, 0.055, 0.39, 0.60)
        add_box(side * 1.03, 0.42, 1.38, 0.055, 0.16, 0.045, 0.39, 0.60)
        add_box(side * 1.16, 1.24, 1.88, 0.08, 0.14, 0.32, 0.39, 0.60, bevel_w=0.015)
        add_cyl(side * 1.04, 1.24, 2.02, 0.014, 0.014, 0.24, 8, 0.39, 0.60, rot_y=math.pi * 0.5)
        add_cyl(side * 1.04, 1.24, 1.72, 0.014, 0.014, 0.24, 8, 0.39, 0.60, rot_y=math.pi * 0.5)

    # Roof Tactical Equipment: Circular Gunner Hatch + Armored Turret Shield + Spare Equipment Box + Whip Antenna
    add_cyl(0.0, -0.75, 2.74, 0.48, 0.46, 0.16, 20, 0.39, 0.60, smooth=True)
    add_cyl(0.0, -0.75, 2.83, 0.42, 0.42, 0.05, 20, 0.02, 0.36, smooth=True)
    add_box(0.0, -0.26, 2.86, 0.72, 0.08, 0.24, 0.02, 0.36, rot_x=0.28, bevel_w=0.015)
    add_box(0.0, -2.02, 2.78, 1.22, 0.86, 0.22, 0.39, 0.60, bevel_w=0.03)
    add_box(0.0, 0.58, 2.75, 1.38, 0.24, 0.11, 0.39, 0.60, bevel_w=0.02)
    for ax in (-0.72, 0.72):
        add_cyl(ax, -2.55, 3.12, 0.010, 0.005, 0.92, 6, 0.39, 0.60)

    # Undercarriage Heavy Solid Axles + Differential Pumpkins
    for wy in wheel_ys:
        add_cyl(0.0, wy, 0.50, 0.075, 0.075, 1.88, 12, 0.39, 0.60, rot_y=math.pi * 0.5)
        add_cyl(0.0, wy, 0.50, 0.17, 0.17, 0.28, 12, 0.39, 0.60, rot_x=math.pi * 0.5)

    # 4 Deep-Treaded 3D Heavy Off-Road Wheels (Radius = 0.50m, Width = 0.34m, 20 3D tread lugs + 6-lug alloy rims!)
    for wy in wheel_ys:
        for side in (-1.0, 1.0):
            wx = side * 0.96
            wz = 0.50
            add_cyl(wx, wy, wz, 0.485, 0.485, 0.33, 28, 0.63, 0.81, rot_y=math.pi * 0.5, smooth=True)
            add_cyl(wx, wy, wz, 0.500, 0.500, 0.25, 28, 0.63, 0.81, rot_y=math.pi * 0.5, smooth=True)
            for li in range(20):
                ang = (2.0 * math.pi * li) / 20.0
                ly = wy + math.cos(ang) * 0.495
                lz = wz + math.sin(ang) * 0.495
                add_box(wx, ly, lz, 0.30, 0.075, 0.036, 0.63, 0.81, rot_x=ang, smooth=False)
            add_cyl(wx + side * 0.145, wy, wz, 0.285, 0.265, 0.075, 20, 0.83, 0.98, rot_y=math.pi * 0.5, smooth=True)
            add_cyl(wx + side * 0.175, wy, wz, 0.115, 0.095, 0.07, 14, 0.39, 0.60, rot_y=math.pi * 0.5, smooth=True)
            for ni in range(6):
                nang = (2.0 * math.pi * ni) / 6.0
                ny = wy + math.cos(nang) * 0.175
                nz = wz + math.sin(nang) * 0.175
                add_cyl(wx + side * 0.178, ny, nz, 0.022, 0.022, 0.04, 6, 0.83, 0.98, rot_y=math.pi * 0.5, smooth=False)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(hull_mesh)
    bm.free()
    set_auto_smooth(hull_mesh, 38.0)

    # --- 2. Ballistic Smoked Glass + Headlights + Red/Blue Emergency Lightbar (1 draw call!) ---
    glass_mesh = bpy.data.meshes.new("BearCat_Glass_LOD0")
    glass_obj = bpy.data.objects.new("BearCat_Glass_LOD0", glass_mesh)
    bpy.context.collection.objects.link(glass_obj)
    glass_obj.parent = root
    glass_obj.data.materials.append(mat_glass)

    bm_g = bmesh.new()
    uv_g = bm_g.loops.layers.uv.new("UVMap")

    def add_glass_box(cx, cy, cz, sx, sy, sz, v0, v1, rot_x=0.0, rot_y=0.0, rot_z=0.0):
        prev_f = set(bm_g.faces)
        res = bmesh.ops.create_cube(bm_g, size=1.0)
        xf = (
            Matrix.Translation(Vector((cx, cy, cz)))
            @ Euler((rot_x, rot_y, rot_z), "XYZ").to_matrix().to_4x4()
            @ Matrix.Diagonal((sx, sy, sz, 1.0))
        )
        bmesh.ops.transform(bm_g, matrix=xf, verts=res["verts"])
        for f in bm_g.faces:
            if f not in prev_f:
                f.smooth = False
                for loop in f.loops:
                    loop[uv_g].uv = (0.5, (v0 + v1) * 0.5)

    # Split armored ballistic front windshield seated FLUSH on the raked front cab face (rot_x = +0.567!)
    for sx in (-0.40, 0.40):
        add_glass_box(sx, 1.21, 2.09, 0.68, 0.04, 0.78, 0.08, 0.42, rot_x=0.567)
    # Cab side armored windows + troop compartment armored viewing slits + rear door windows
    for side in (-1.0, 1.0):
        add_glass_box(side * 0.94, 0.66, 2.06, 0.05, 0.74, 0.42, 0.08, 0.42, rot_y=side * -0.14)
        for wy in (-0.30, -1.15, -2.05):
            add_glass_box(side * 0.94, wy, 2.12, 0.05, 0.42, 0.24, 0.08, 0.42, rot_y=side * -0.14)
    for sx in (-0.38, 0.38):
        add_glass_box(sx, -2.93, 2.06, 0.52, 0.05, 0.42, 0.08, 0.42)

    # Recessed Warm-White Tactical LED Headlights (left & right front fascia)
    for sx in (-0.78, 0.78):
        add_glass_box(sx, 2.91, 1.12, 0.28, 0.06, 0.16, 0.54, 0.64)
        add_glass_box(sx, -2.93, 1.06, 0.22, 0.05, 0.26, 0.70, 0.80)

    # Aerodynamic Roof Red/Blue LED Emergency Lightbar Lenses
    add_glass_box(-0.40, 0.58, 2.75, 0.52, 0.25, 0.09, 0.70, 0.80)
    add_glass_box(0.40, 0.58, 2.75, 0.52, 0.25, 0.09, 0.86, 0.96)

    bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
    bm_g.to_mesh(glass_mesh)
    bm_g.free()
    set_auto_smooth(glass_mesh, 35.0)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_glb = os.path.join(OUT_DIR, "prop_swat_bearcat.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_tangents=False,
        export_skins=False,
        export_animations=False,
    )
    total_polys = len(hull_mesh.polygons) + len(glass_mesh.polygons)
    print(f"[HERO PROP] prop_swat_bearcat.glb -> {total_polys} polys (2 draw calls: Armor+Wheels & Ballistic Glass/LEDs)")


# ==============================================================================
# 2. EUROPEAN NEOCLASSICAL OCTAGONAL MARBLE & BRONZE FOUNTAIN (prop_embassy_fountain.glb)
# ==============================================================================
def build_embassy_fountain_materials():
    """
    Authors 3 rich 1024px/512px PBR materials:
      1. Honed Italian Cream Travertine / Carrara Veined Marble (BaseColor + ORM + Normal)
      2. Antique Verdigris Patinated Bronze Sculptural Trim (BaseColor + ORM + Normal)
      3. Deep Slate-Teal Caustic Ripple Water Surface (BaseColor + Normal, roughness 0.06)
    """
    # --- 1. Veined Travertine / Carrara Marble (1024x1024) ---
    w, h = 1024, 1024
    xs = np.arange(w, dtype=np.float32)
    ys = np.arange(h, dtype=np.float32)
    xx, yy = np.meshgrid(xs, ys)
    rng = np.random.default_rng(7702)
    noise = rng.uniform(-1.0, 1.0, (h, w)).astype(np.float32)

    warp = np.sin(xx * 0.014 + np.cos(yy * 0.018) * 2.2) * 22.0 + np.cos(yy * 0.025) * 10.0
    vein1 = np.abs(np.sin((xx + yy * 0.45 + warp) * 0.024))
    vein2 = np.abs(np.sin((yy * 0.9 - xx * 0.3 + warp * 0.7) * 0.038))
    dark_vein = (1.0 - np.clip(vein1 * 3.8, 0.0, 1.0)) * 0.14 + (1.0 - np.clip(vein2 * 5.2, 0.0, 1.0)) * 0.08
    # Subtle cut ashlar block joints & water mineral patina near bottom
    joint_h = ((yy.astype(np.int32) % 256) < 3).astype(np.float32) * 0.09
    joint_v = (((xx.astype(np.int32) + (yy.astype(np.int32) // 256) * 128) % 256) < 3).astype(np.float32) * 0.07
    joints = np.maximum(joint_h, joint_v)

    base = np.ones((h, w, 4), dtype=np.float32)
    # Warm sunlit European Travertine cream (#dfd5c3) with soft ochre/taupe veining
    base[:, :, 0] = np.clip(0.68 - dark_vein * 1.15 - joints * 1.1 + noise * 0.018, 0.18, 0.86)
    base[:, :, 1] = np.clip(0.62 - dark_vein * 1.18 - joints * 1.1 + noise * 0.017, 0.16, 0.80)
    base[:, :, 2] = np.clip(0.52 - dark_vein * 1.10 - joints * 1.0 + noise * 0.015, 0.13, 0.70)

    orm = np.ones((h, w, 4), dtype=np.float32)
    orm[:, :, 0] = np.clip(0.96 - joints * 2.5 - dark_vein * 0.35, 0.60, 1.0)
    orm[:, :, 1] = np.clip(0.58 + dark_vein * 0.45 + joints * 1.2 + noise * 0.04, 0.42, 0.88)
    orm[:, :, 2] = 0.02

    h_field = -joints * 0.75 - dark_vein * 0.25 + noise * 0.05
    norm = height_to_normal(h_field, strength=1.5)
    mat_marble = make_pbr_from_arrays("MAT_EmbassyFountain_Marble", base, orm_arr=orm, norm_arr=norm, norm_strength=0.80)

    # --- 2. Antique Verdigris Patinated Bronze (512x512) ---
    bw, bh = 512, 512
    bxs = np.arange(bw, dtype=np.float32)
    bys = np.arange(bh, dtype=np.float32)
    bxx, byy = np.meshgrid(bxs, bys)
    bnoise = rng.uniform(-1.0, 1.0, (bh, bw)).astype(np.float32)
    patina = np.clip(np.sin(bxx * 0.04) * np.cos(byy * 0.05) + bnoise * 0.35, 0.0, 1.0) ** 1.6

    bbase = np.ones((bh, bw, 4), dtype=np.float32)
    # Dark statuary bronze (#3e3324) blended with oxidized teal-green verdigris (#3b6d62) in recesses
    bbase[:, :, 0] = np.clip(0.14 * (1.0 - patina * 0.6) + 0.08 * patina + bnoise * 0.012, 0.03, 0.35)
    bbase[:, :, 1] = np.clip(0.11 * (1.0 - patina * 0.4) + 0.24 * patina + bnoise * 0.014, 0.03, 0.42)
    bbase[:, :, 2] = np.clip(0.06 * (1.0 - patina * 0.3) + 0.19 * patina + bnoise * 0.012, 0.02, 0.36)

    borm = np.ones((bh, bw, 4), dtype=np.float32)
    borm[:, :, 0] = 0.94
    borm[:, :, 1] = np.clip(0.38 + patina * 0.44 + bnoise * 0.04, 0.26, 0.88)
    borm[:, :, 2] = np.clip(0.84 - patina * 0.62, 0.14, 0.90)
    bnorm = height_to_normal(patina * 0.25 + bnoise * 0.08, strength=1.2)
    mat_bronze = make_pbr_from_arrays("MAT_EmbassyFountain_Bronze", bbase, orm_arr=borm, norm_arr=bnorm, norm_strength=0.75)

    # --- 3. Deep Reflective Caustic Ripple Water (512x512) ---
    cx, cy = bw * 0.5, bh * 0.5
    rad = np.sqrt((bxx - cx) ** 2 + (byy - cy) ** 2)
    ang = np.arctan2(byy - cy, bxx - cx)
    ripples = np.sin(rad * 0.22 + np.sin(ang * 8.0) * 0.65) * 0.5 + np.cos(rad * 0.46 - ang * 4.0) * 0.3
    caustic = np.clip(ripples * 0.5 + 0.5, 0.0, 1.0) ** 3.2

    wbase = np.ones((bh, bw, 4), dtype=np.float32)
    # Deep Mediterranean slate-teal fountain basin water with sunlit shimmering caustics & gentle foam rings
    foam = np.clip(np.exp(-((rad - 92.0) ** 2) / 140.0) + np.exp(-((rad - 178.0) ** 2) / 190.0), 0.0, 1.0) * 0.45
    wbase[:, :, 0] = np.clip(0.045 + caustic * 0.14 + foam * 0.68, 0.02, 0.85)
    wbase[:, :, 1] = np.clip(0.145 + caustic * 0.24 + foam * 0.72, 0.06, 0.90)
    wbase[:, :, 2] = np.clip(0.195 + caustic * 0.28 + foam * 0.75, 0.10, 0.94)

    wnorm = height_to_normal(ripples * 0.35 + foam * 0.2, strength=1.6)
    mat_water = make_pbr_from_arrays("MAT_EmbassyFountain_Water", wbase, norm_arr=wnorm, roughness=0.07, metallic=0.08, norm_strength=0.65)

    return mat_marble, mat_bronze, mat_water


def build_embassy_fountain():
    clear_scene()
    mat_marble, mat_bronze, mat_water = build_embassy_fountain_materials()

    root = bpy.data.objects.new("prop_embassy_fountain_root", None)
    bpy.context.collection.objects.link(root)

    # --- 1. Sculpted Classical Octagonal Marble Basin + Fluted Multi-Tier Pedestal & Scalloped Bowls ---
    marble_mesh = bpy.data.meshes.new("EmbassyFountain_Marble_LOD0")
    marble_obj = bpy.data.objects.new("EmbassyFountain_Marble_LOD0", marble_mesh)
    bpy.context.collection.objects.link(marble_obj)
    marble_obj.parent = root
    marble_obj.data.materials.append(mat_marble)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")

    # A. Two-tier stepped octagonal marble plaza plinth (outer R=3.82m -> 3.58m)
    # Build annular stepped octagon + thick carved basin coping rim (hollow water basin inside!)
    oct_segs = 8
    rot_oct = math.pi / 8.0  # Flat faces aligned cleanly to N/S/E/W!

    def make_oct_ring(r, z):
        verts = []
        for k in range(oct_segs):
            a = rot_oct + (2.0 * math.pi * k) / oct_segs
            verts.append(bm.verts.new(Vector((math.cos(a) * r, math.sin(a) * r, z))))
        return verts

    # Closed cross-section profile of the octagonal stepped plinth + classical bullnose coping basin wall + basin floor
    basin_profile = [
        (0.05, 0.00),   # Center underside
        (3.84, 0.00),   # Lower step outer base
        (3.84, 0.14),   # Lower step top outer
        (3.60, 0.14),   # Upper step outer base
        (3.60, 0.28),   # Upper step top outer
        (3.42, 0.28),   # Basin wall base molding
        (3.38, 0.34),   # Basin wall recessed dado
        (3.38, 0.66),   # Basin wall upper dado
        (3.50, 0.72),   # Overhanging carved ogee coping lip
        (3.50, 0.80),   # Coping top outer bevel
        (3.44, 0.84),   # Coping top flat
        (3.04, 0.84),   # Coping inner top
        (2.98, 0.79),   # Coping inner lip
        (3.02, 0.72),   # Inner basin wall top
        (3.02, 0.24),   # Inner basin floor rim
        (0.05, 0.24),   # Inner basin floor center
    ]
    basin_rings = [make_oct_ring(r, z) for r, z in basin_profile]
    for ri in range(len(basin_rings) - 1):
        r0 = basin_rings[ri]
        r1 = basin_rings[ri + 1]
        for k in range(oct_segs):
            kn = (k + 1) % oct_segs
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = False

    # 8 Carved Corner Pedestal Bollards / Pilasters framing the octagonal coping corners!
    for k in range(oct_segs):
        a = rot_oct + (2.0 * math.pi * k) / oct_segs
        px, py = math.cos(a) * 3.30, math.sin(a) * 3.30
        res = bmesh.ops.create_cube(bm, size=1.0)
        xf = (
            Matrix.Translation(Vector((px, py, 0.56)))
            @ Matrix.Rotation(a, 4, "Z")
            @ Matrix.Diagonal((0.46, 0.46, 0.64, 1.0))
        )
        bmesh.ops.transform(bm, matrix=xf, verts=res["verts"])
        # Carved top cap stone on each corner pier
        res_c = bmesh.ops.create_cube(bm, size=1.0)
        xf_c = (
            Matrix.Translation(Vector((px, py, 0.91)))
            @ Matrix.Rotation(a, 4, "Z")
            @ Matrix.Diagonal((0.54, 0.54, 0.08, 1.0))
        )
        bmesh.ops.transform(bm, matrix=xf_c, verts=res_c["verts"])

    # B. Grand Central Carved Classical Baluster Pedestal + Wide Lower Scalloped Bowl + Upper Chalice Bowl + Finial!
    # Lathe revolution (32 segments smooth) with sculpted 16-flute radial modulation on column & bowls!
    pedestal_profile = [
        # Base octagonal-to-round classical pedestal plinth (Z=0.22..0.82)
        (1.06, 0.22),
        (1.04, 0.36),
        (0.92, 0.44),
        (0.84, 0.52),
        (0.76, 0.72),
        (0.82, 0.80),
        # Fluted classical column shaft & bulbous urn (Z=0.80..1.38)
        (0.64, 0.88),
        (0.54, 1.02),
        (0.60, 1.16),
        (0.48, 1.30),
        (0.62, 1.38),
        # Wide lower carved lotus bowl underside -> rolled rim -> concave inner basin (R=1.54m at Z=1.58m!)
        (0.98, 1.43),
        (1.34, 1.49),
        (1.54, 1.56),
        (1.56, 1.62),
        (1.48, 1.66),
        (1.36, 1.62),
        (1.12, 1.51),
        (0.54, 1.48),
        # Upper carved baluster neck (Z=1.48..2.06)
        (0.44, 1.56),
        (0.34, 1.72),
        (0.42, 1.88),
        (0.32, 2.02),
        # Upper sculpted chalice bowl (R=0.88m at Z=2.24m!)
        (0.56, 2.09),
        (0.84, 2.18),
        (0.88, 2.24),
        (0.82, 2.27),
        (0.68, 2.22),
        (0.34, 2.16),
        # Carved classical pinecone/acorn finial pinnacle (Z=2.16..2.68m!)
        (0.24, 2.26),
        (0.28, 2.40),
        (0.22, 2.54),
        (0.10, 2.64),
        (0.02, 2.69),
    ]
    n_lathe = 32
    lathe_rings = []
    for r, z in pedestal_profile:
        ring = []
        # Apply delicate architectural 16-flute carving on the column shaft & undersides of bowls!
        is_fluted = (0.86 <= z <= 1.56) or (1.60 <= z <= 2.20)
        flute_amp = 0.036 if (1.36 <= z <= 1.56) else (0.024 if is_fluted else 0.0)
        for k in range(n_lathe):
            a = (2.0 * math.pi * k) / n_lathe
            flute = 1.0 + flute_amp * math.cos(a * 16.0)
            ring.append(bm.verts.new(Vector((math.cos(a) * r * flute, math.sin(a) * r * flute, z))))
        lathe_rings.append(ring)

    for ri in range(len(lathe_rings) - 1):
        r0 = lathe_rings[ri]
        r1 = lathe_rings[ri + 1]
        for k in range(n_lathe):
            kn = (k + 1) % n_lathe
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = True

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # Seamless triplanar world UVs across all marble stonework
    assign_box_uvs_zone(bm, uv, list(bm.faces), 0.02, 0.98, 0.02, 0.98, scale=0.42)
    bm.to_mesh(marble_mesh)
    bm.free()
    set_auto_smooth(marble_mesh, 42.0)

    # --- 2. Antique Patinated Bronze Sculptural Accents, Finial Collar & 8 Carved Spouts ---
    bronze_mesh = bpy.data.meshes.new("EmbassyFountain_Bronze_LOD0")
    bronze_obj = bpy.data.objects.new("EmbassyFountain_Bronze_LOD0", bronze_mesh)
    bpy.context.collection.objects.link(bronze_obj)
    bronze_obj.parent = root
    bronze_obj.data.materials.append(mat_bronze)

    bm_b = bmesh.new()
    uv_b = bm_b.loops.layers.uv.new("UVMap")

    # Molded bronze decorative torus collars & finial crown
    for cz, cr, tube_r in [(0.82, 0.80, 0.045), (1.62, 1.54, 0.032), (2.25, 0.87, 0.026), (2.34, 0.26, 0.035)]:
        prev_f = set(bm_b.faces)
        tor_rings = []
        for i in range(28):
            a = (2.0 * math.pi * i) / 28.0
            ca, sa = math.cos(a), math.sin(a)
            tr = []
            for j in range(10):
                b = (2.0 * math.pi * j) / 10.0
                rr = cr + math.cos(b) * tube_r
                zz = cz + math.sin(b) * tube_r
                tr.append(bm_b.verts.new(Vector((ca * rr, sa * rr, zz))))
            tor_rings.append(tr)
        for i in range(28):
            inext = (i + 1) % 28
            for j in range(10):
                jnext = (j + 1) % 10
                f = bm_b.faces.new((tor_rings[i][j], tor_rings[inext][j], tor_rings[inext][jnext], tor_rings[i][jnext]))
                f.smooth = True

    # 8 Carved Bronze Classical Spout Gargoyles / Medallions on the octagonal corner piers & central bowl!
    for k in range(8):
        a = (2.0 * math.pi * k) / 8.0
        # Bronze finial urn orbs on each of the 8 octagonal basin corner piers!
        pa = rot_oct + a
        px, py = math.cos(pa) * 3.30, math.sin(pa) * 3.30
        res_u = bmesh.ops.create_uvsphere(bm_b, u_segments=12, v_segments=8, radius=0.12)
        bmesh.ops.transform(bm_b, matrix=Matrix.Translation(Vector((px, py, 1.07))), verts=res_u["verts"])
        res_stem = bmesh.ops.create_cone(bm_b, cap_ends=True, segments=10, radius1=0.09, radius2=0.05, depth=0.09)
        bmesh.ops.transform(bm_b, matrix=Matrix.Translation(Vector((px, py, 0.96))), verts=res_stem["verts"])

        # 8 Lower bowl bronze nozzle spouts projecting water into the octagonal basin
        sx, sy = math.cos(a) * 1.46, math.sin(a) * 1.46
        res_sp = bmesh.ops.create_cone(bm_b, cap_ends=True, segments=10, radius1=0.065, radius2=0.036, depth=0.22)
        xf_sp = (
            Matrix.Translation(Vector((sx, sy, 1.56)))
            @ Matrix.Rotation(a + math.pi * 0.5, 4, "Z")
            @ Matrix.Rotation(math.pi * 0.58, 4, "X")
        )
        bmesh.ops.transform(bm_b, matrix=xf_sp, verts=res_sp["verts"])

    for f in bm_b.faces:
        f.smooth = True
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    assign_box_uvs_zone(bm_b, uv_b, list(bm_b.faces), 0.04, 0.96, 0.04, 0.96, scale=1.2)
    bm_b.to_mesh(bronze_mesh)
    bm_b.free()
    set_auto_smooth(bronze_mesh, 45.0)

    # --- 3. Deep Reflective Caustic Basin Water + Sculpted Parabolic Water-Arc Jets ---
    water_mesh = bpy.data.meshes.new("EmbassyFountain_Water_LOD0")
    water_obj = bpy.data.objects.new("EmbassyFountain_Water_LOD0", water_mesh)
    bpy.context.collection.objects.link(water_obj)
    water_obj.parent = root
    water_obj.data.materials.append(mat_water)

    bm_w = bmesh.new()
    uv_w = bm_w.loops.layers.uv.new("UVMap")

    def add_water_disc(radius, z, segs, rot_offset=0.0):
        center_v = bm_w.verts.new(Vector((0.0, 0.0, z)))
        ring_v = []
        for k in range(segs):
            a = rot_offset + (2.0 * math.pi * k) / segs
            ring_v.append(bm_w.verts.new(Vector((math.cos(a) * radius, math.sin(a) * radius, z))))
        for k in range(segs):
            kn = (k + 1) % segs
            f = bm_w.faces.new((center_v, ring_v[k], ring_v[kn]))
            f.smooth = True
            for loop in f.loops:
                co = loop.vert.co
                loop[uv_w].uv = (0.5 + (co.x / (radius * 2.05)), 0.5 + (co.y / (radius * 2.05)))

    # Main octagonal pool water surface + lower & upper bowl water surfaces
    add_water_disc(3.04, 0.68, 8, rot_offset=rot_oct)
    add_water_disc(1.42, 1.60, 24, rot_offset=0.0)
    add_water_disc(0.76, 2.21, 20, rot_offset=0.0)

    # 8 Graceful Parabolic Water Arcs spilling from lower spouts into main basin + 8 from upper bowl to lower bowl!
    def add_water_arc(angle, r0, z0, r1, z1, peak_boost, tube_r):
        steps = 10
        segs = 6
        arc_rings = []
        ca, sa = math.cos(angle), math.sin(angle)
        rad_dir = Vector((ca, sa, 0.0))
        tan_dir = Vector((-sa, ca, 0.0))
        pts = []
        for s in range(steps + 1):
            t = s / float(steps)
            r = r0 + (r1 - r0) * t
            z = z0 * (1.0 - t) + z1 * t + math.sin(t * math.pi) * peak_boost
            pts.append(Vector((ca * r, sa * r, z)))
        for s, p in enumerate(pts):
            if s == 0:
                d = (pts[1] - pts[0]).normalized()
            elif s == len(pts) - 1:
                d = (pts[-1] - pts[-2]).normalized()
            else:
                d = (pts[s + 1] - pts[s - 1]).normalized()
            up_n = d.cross(tan_dir).normalized()
            tr = []
            for j in range(segs):
                b = (2.0 * math.pi * j) / segs
                pt = p + tan_dir * (math.cos(b) * tube_r) + up_n * (math.sin(b) * tube_r)
                tr.append(bm_w.verts.new(pt))
            arc_rings.append(tr)
        for s in range(len(arc_rings) - 1):
            r_a, r_b = arc_rings[s], arc_rings[s + 1]
            for j in range(segs):
                jn = (j + 1) % segs
                f = bm_w.faces.new((r_a[j], r_a[jn], r_b[jn], r_b[j]))
                f.smooth = True
                for loop in f.loops:
                    loop[uv_w].uv = (0.72, 0.72)

    for k in range(8):
        a = (2.0 * math.pi * k) / 8.0
        add_water_arc(a, 1.54, 1.56, 2.38, 0.66, 0.16, 0.022)
        add_water_arc(a + math.pi / 8.0, 0.84, 2.21, 1.24, 1.59, 0.12, 0.018)

    bmesh.ops.recalc_face_normals(bm_w, faces=bm_w.faces)
    bm_w.to_mesh(water_mesh)
    bm_w.free()
    set_auto_smooth(water_mesh, 50.0)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_glb = os.path.join(OUT_DIR, "prop_embassy_fountain.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_tangents=False,
        export_skins=False,
        export_animations=False,
    )
    total_polys = len(marble_mesh.polygons) + len(bronze_mesh.polygons) + len(water_mesh.polygons)
    print(f"[HERO PROP] prop_embassy_fountain.glb -> {total_polys} polys (3 draw calls: Marble, Patinated Bronze, Caustic Water)")


# ==============================================================================
# 3. SCULPTED EXECUTIVE 3-SEATER WOVEN-FABRIC & WALNUT SOFA (prop_tactical_sofa.glb)
# ==============================================================================
def build_tactical_sofa_material():
    """
    1024x512 4-Zone Interior Upholstered Furniture PBR Atlas (1 draw call total!):
      - Zone 0 (u: 0.00..0.48): Woven Charcoal-Slate Herringbone Fabric (micro-weave normal + matte roughness 0.90)
      - Zone 1 (u: 0.48..0.72): Deep Satin Walnut Hardwood Plinth & Tapered Legs (longitudinal wood grain)
      - Zone 2 (u: 0.72..0.90): Warm Cognac Saddle-Leather Throw Pillows (pebbled grain + stitch border)
      - Zone 3 (u: 0.90..1.00): Brushed Antique Brass Leg Ferrules
    """
    w, h = 1024, 512
    xs = np.arange(w, dtype=np.float32)
    ys = np.arange(h, dtype=np.float32)
    xx, yy = np.meshgrid(xs, ys)
    rng = np.random.default_rng(7731)
    noise = rng.uniform(-1.0, 1.0, (h, w)).astype(np.float32)

    z0 = xx < int(w * 0.48)
    z1 = (xx >= int(w * 0.48)) & (xx < int(w * 0.72))
    z2 = (xx >= int(w * 0.72)) & (xx < int(w * 0.90))
    z3 = xx >= int(w * 0.90)

    base = np.ones((h, w, 4), dtype=np.float32)
    orm = np.ones((h, w, 4), dtype=np.float32)
    h_field = np.zeros((h, w), dtype=np.float32)

    # Zone 0: Rich Woven Slate-Charcoal Twill Upholstery (warm-cool neutral fabric that pairs with wood floors!)
    twill_a = np.sin((xx * 0.85 + yy * 0.85)) * 0.5 + 0.5
    twill_b = np.sin((xx * 0.85 - yy * 0.85)) * 0.5 + 0.5
    weave = np.where(((xx.astype(np.int32) // 6) % 2) == 0, twill_a, twill_b)
    slub = np.sin(yy * 0.14 + np.sin(xx * 0.04) * 2.0) * 0.5 + 0.5
    # Subtle soft piping / seam variation
    r0 = 0.215 + weave * 0.036 + slub * 0.018 + noise * 0.016
    g0 = 0.238 + weave * 0.038 + slub * 0.018 + noise * 0.016
    b0 = 0.270 + weave * 0.040 + slub * 0.016 + noise * 0.018
    base[z0, 0] = np.clip(r0[z0], 0.12, 0.40)
    base[z0, 1] = np.clip(g0[z0], 0.14, 0.42)
    base[z0, 2] = np.clip(b0[z0], 0.16, 0.46)
    orm[z0, 0] = np.clip(0.86 + weave[z0] * 0.12, 0.74, 1.0)
    orm[z0, 1] = np.clip(0.89 + noise[z0] * 0.04 - weave[z0] * 0.04, 0.78, 0.96)
    orm[z0, 2] = 0.0
    h_field[z0] = weave[z0] * 0.42 + slub[z0] * 0.12 + noise[z0] * 0.08

    # Zone 1: Deep Satin Walnut Hardwood Frame & Tapered Legs
    grain = np.sin(yy * 0.22 + np.sin(xx * 0.06) * 3.5) * 0.5 + 0.5
    streak = np.sin(yy * 0.05 + xx * 0.015) * 0.5 + 0.5
    r1 = 0.225 + grain * 0.085 + streak * 0.040 + noise * 0.012
    g1 = 0.135 + grain * 0.052 + streak * 0.025 + noise * 0.008
    b1 = 0.075 + grain * 0.028 + streak * 0.014 + noise * 0.006
    base[z1, 0] = np.clip(r1[z1], 0.09, 0.42)
    base[z1, 1] = np.clip(g1[z1], 0.05, 0.26)
    base[z1, 2] = np.clip(b1[z1], 0.03, 0.15)
    orm[z1, 0] = 0.92
    orm[z1, 1] = np.clip(0.48 + grain[z1] * 0.10 + noise[z1] * 0.03, 0.36, 0.66)
    orm[z1, 2] = 0.04
    h_field[z1] = grain[z1] * 0.26 + noise[z1] * 0.05

    # Zone 2: Warm Cognac Saddle-Leather Accent Throw Pillows
    pebble = (np.sin(xx * 0.62) * np.cos(yy * 0.62)) * 0.5 + 0.5
    fold = np.sin(xx * 0.045 + yy * 0.035) * 0.5 + 0.5
    r2 = 0.415 + fold * 0.075 + pebble * 0.024 + noise * 0.014
    g2 = 0.238 + fold * 0.046 + pebble * 0.016 + noise * 0.010
    b2 = 0.132 + fold * 0.025 + pebble * 0.010 + noise * 0.008
    base[z2, 0] = np.clip(r2[z2], 0.20, 0.62)
    base[z2, 1] = np.clip(g2[z2], 0.11, 0.38)
    base[z2, 2] = np.clip(b2[z2], 0.06, 0.22)
    orm[z2, 0] = np.clip(0.90 + pebble[z2] * 0.08, 0.80, 1.0)
    orm[z2, 1] = np.clip(0.56 - fold[z2] * 0.08 + noise[z2] * 0.04, 0.42, 0.72)
    orm[z2, 2] = 0.04
    h_field[z2] = pebble[z2] * 0.24 + fold[z2] * 0.18 + noise[z2] * 0.04

    # Zone 3: Brushed Antique Brass Leg Ferrules
    brush = np.sin(xx * 0.7) * 0.02
    base[z3, 0] = np.clip(0.68 + brush[z3] + noise[z3] * 0.02, 0.45, 0.82)
    base[z3, 1] = np.clip(0.54 + brush[z3] + noise[z3] * 0.02, 0.34, 0.68)
    base[z3, 2] = np.clip(0.28 + brush[z3] + noise[z3] * 0.01, 0.18, 0.40)
    orm[z3, 0] = 0.94
    orm[z3, 1] = 0.32
    orm[z3, 2] = 0.82
    h_field[z3] = brush[z3] * 2.0 + noise[z3] * 0.04

    norm = height_to_normal(h_field, strength=1.65)
    return make_pbr_from_arrays("MAT_TacticalSofa_Atlas", base, orm_arr=orm, norm_arr=norm, norm_strength=0.85)


def build_tactical_sofa():
    """
    Sculpts a realistic mid-century modern 3-seater residential/lodge sofa (`2.68m W x 1.02m D x 0.94m H`):
      - Grounded at Z = 0.0, front seats facing +Y in Blender (-> -Z in glTF!)
      - 4 splayed tapered walnut legs with brushed brass foot ferrules
      - Recessed beveled solid walnut plinth frame
      - Rounded padded side armrests + contoured outer backrest shell
      - 3 plump, generously beveled seat cushions with subtle crown & tufted seams
      - 3 tilted, plump backrest pillows with beveled edges
      - 2 angled cognac saddle-leather throw pillows tucked into the armrest corners
    Single consolidated `SM_prop_tactical_sofa_LOD0` mesh -> 1 draw call via Thin Instances!
    """
    clear_scene()
    mat_sofa = build_tactical_sofa_material()

    root = bpy.data.objects.new("prop_tactical_sofa_root", None)
    bpy.context.collection.objects.link(root)

    mesh = bpy.data.meshes.new("SM_prop_tactical_sofa_LOD0")
    obj = bpy.data.objects.new("SM_prop_tactical_sofa_LOD0", mesh)
    obj.parent = root
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat_sofa)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    def add_beveled_part(size_xyz, center_xyz, rot_deg=(0, 0, 0), bevel_w=0.04, bevel_segs=3, u0=0.02, u1=0.46, uv_scale=1.2, puff_top=0.0):
        sub_bm = bmesh.new()
        bmesh.ops.create_cube(sub_bm, size=1.0)
        sx, sy, sz = size_xyz
        for v in sub_bm.verts:
            v.co.x *= sx
            v.co.y *= sy
            v.co.z *= sz
        if bevel_w > 0.001:
            bmesh.ops.bevel(
                sub_bm,
                geom=list(sub_bm.edges),
                offset=bevel_w,
                offset_type="OFFSET",
                segments=bevel_segs,
                profile=0.55,
                affect="EDGES",
                clamp_overlap=True,
            )
        if puff_top > 0.0:
            # Gently dome top & front faces like stuffed foam cushions
            for v in sub_bm.verts:
                nx = v.co.x / max(0.01, sx * 0.5)
                ny = v.co.y / max(0.01, sy * 0.5)
                dome = max(0.0, 1.0 - (nx * nx * 0.55 + ny * ny * 0.55))
                if v.co.z > 0:
                    v.co.z += puff_top * dome
        rot_m = Euler((math.radians(rot_deg[0]), math.radians(rot_deg[1]), math.radians(rot_deg[2])), "XYZ").to_matrix().to_4x4()
        xf = Matrix.Translation(Vector(center_xyz)) @ rot_m
        bmesh.ops.transform(sub_bm, matrix=xf, verts=sub_bm.verts)

        # Transfer into main bmesh and assign clean zoned box UVs
        vert_map = {}
        for v in sub_bm.verts:
            vert_map[v.index] = bm.verts.new(v.co)
        new_faces = []
        for f in sub_bm.faces:
            nf = bm.faces.new([vert_map[v.index] for v in f.verts])
            nf.smooth = True
            nf.material_index = 0
            new_faces.append(nf)
        sub_bm.free()
        bm.normal_update()
        assign_box_uvs_zone(bm, uv_layer, new_faces, u0, u1, v0=0.04, v1=0.96, scale=uv_scale)

    def add_tapered_leg(x_top, y_top, splay_x, splay_y):
        # Walnut upper leg (Z = 0.045..0.175) + brushed brass foot ferrule (Z = 0.00..0.048)
        for z_bot, z_top, r_bot, r_top, u0, u1 in [
            (0.000, 0.048, 0.018, 0.022, 0.91, 0.99),  # Brass foot ferrule grounded at Z=0.0!
            (0.046, 0.180, 0.022, 0.032, 0.50, 0.70),  # Tapered walnut leg
        ]:
            segs = 12
            ring0, ring1 = [], []
            for k in range(segs):
                a = (2.0 * math.pi * k) / segs
                t0 = (0.18 - z_bot) / 0.18
                t1 = (0.18 - z_top) / 0.18
                cx0, cy0 = x_top + splay_x * t0, y_top + splay_y * t0
                cx1, cy1 = x_top + splay_x * t1, y_top + splay_y * t1
                ring0.append(bm.verts.new(Vector((cx0 + math.cos(a) * r_bot, cy0 + math.sin(a) * r_bot, z_bot))))
                ring1.append(bm.verts.new(Vector((cx1 + math.cos(a) * r_top, cy1 + math.sin(a) * r_top, z_top))))
            faces = []
            for k in range(segs):
                kn = (k + 1) % segs
                f = bm.faces.new((ring0[k], ring0[kn], ring1[kn], ring1[k]))
                f.smooth = True
                faces.append(f)
            fb = bm.faces.new(list(reversed(ring0)))
            fb.smooth = False
            faces.append(fb)
            bm.normal_update()
            assign_box_uvs_zone(bm, uv_layer, faces, u0, u1, v0=0.06, v1=0.94, scale=2.0)

    # 1. Four splayed tapered walnut legs with brass ferrules (seated cleanly at Z = 0.0)
    add_tapered_leg(-1.16, 0.34, -0.055, 0.045)
    add_tapered_leg(+1.16, 0.34, +0.055, 0.045)
    add_tapered_leg(-1.16, -0.34, -0.055, -0.045)
    add_tapered_leg(+1.16, -0.34, +0.055, -0.045)

    # 2. Recessed solid walnut hardwood plinth rail (Zone 1)
    add_beveled_part((2.52, 0.88, 0.105), (0.0, -0.01, 0.21), bevel_w=0.018, bevel_segs=2, u0=0.50, u1=0.70, uv_scale=1.1)

    # 3. Upholstered base deck & rounded outer backrest shell (Zone 0 woven herringbone)
    add_beveled_part((2.28, 0.86, 0.09), (0.0, 0.02, 0.285), bevel_w=0.022, bevel_segs=2, u0=0.02, u1=0.46, uv_scale=1.35)
    add_beveled_part((2.64, 0.20, 0.62), (0.0, -0.39, 0.56), rot_deg=(-5, 0, 0), bevel_w=0.045, bevel_segs=3, u0=0.02, u1=0.46, uv_scale=1.35)

    # 4. Left & right sculpted rounded padded armrests (Zone 0)
    add_beveled_part((0.22, 0.94, 0.45), (-1.22, 0.00, 0.465), bevel_w=0.055, bevel_segs=3, u0=0.02, u1=0.46, uv_scale=1.35, puff_top=0.018)
    add_beveled_part((0.22, 0.94, 0.45), (+1.22, 0.00, 0.465), bevel_w=0.055, bevel_segs=3, u0=0.02, u1=0.46, uv_scale=1.35, puff_top=0.018)

    # 5. Three contoured plump seat cushions with visible gaps & domed tops (Zone 0)
    for cx in (-0.755, 0.0, +0.755):
        add_beveled_part((0.735, 0.78, 0.185), (cx, 0.09, 0.415), bevel_w=0.052, bevel_segs=3, u0=0.02, u1=0.46, uv_scale=1.45, puff_top=0.028)

    # 6. Three angled plush backrest pillows (Zone 0)
    for cx in (-0.745, 0.0, +0.745):
        add_beveled_part((0.715, 0.22, 0.45), (cx, -0.22, 0.695), rot_deg=(-12, 0, 0), bevel_w=0.062, bevel_segs=3, u0=0.02, u1=0.46, uv_scale=1.45, puff_top=0.016)

    # 7. Two warm cognac saddle-leather accent throw pillows tucked into the corners (Zone 2)
    add_beveled_part((0.36, 0.14, 0.36), (-0.96, -0.02, 0.62), rot_deg=(-14, 10, 26), bevel_w=0.052, bevel_segs=3, u0=0.74, u1=0.88, uv_scale=1.6, puff_top=0.02)
    add_beveled_part((0.36, 0.14, 0.36), (+0.96, -0.02, 0.62), rot_deg=(-14, -10, -24), bevel_w=0.052, bevel_segs=3, u0=0.74, u1=0.88, uv_scale=1.6, puff_top=0.02)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    set_auto_smooth(mesh, 46.0)

    os.makedirs(OUT_DIR, exist_ok=True)
    out_glb = os.path.join(OUT_DIR, "prop_tactical_sofa.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
        export_tangents=False,
        export_skins=False,
        export_animations=False,
    )
    print(f"[HERO PROP] prop_tactical_sofa.glb -> {len(mesh.polygons)} polys (1 draw call: Woven Herringbone + Walnut + Leather + Brass)")


def main():
    build_swat_bearcat()
    build_embassy_fountain()
    build_tactical_sofa()
    print("Hero prop authoring complete.")


if __name__ == "__main__":
    main()
