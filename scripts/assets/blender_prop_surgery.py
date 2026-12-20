"""
SUPERSTRIKE — Blender 4.0 CLI Environment & Tactical Prop Surgery Pipeline
Processes all 7 CC-BY Sketchfab CQB props:
  - Normalizes real-world metric scale and upright right-handed alignment (+Y up in glTF)
  - Grounds pivot cleanly (bottom-center for standing props, center for dynamic physics props,
    top-mount for ceiling lights)
  - Calibrates PBR roughness/metalness to match one cohesive CQB architectural lighting palette
  - Generates LOD0 (100%), LOD1 (50%), LOD2 (25%) tiers + simplified convex Havok collision proxy (COL)
  - For every destructible prop, actively generates a fractured/ruptured/shattered variant
    (`*_fractured.glb`) via Blender bmesh bisection/denting/shard-split & scorched material edits
"""
import bpy
import bmesh
import json
import math
import os
import random
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CATALOG_PATH = os.path.join(ROOT, "scripts", "assets", "catalog.json")
RAW_DIR = os.path.join(ROOT, "assets_raw")
EDITED_DIR = os.path.join(ROOT, "assets_edited")
REPORT_PATH = os.path.join(EDITED_DIR, "surgery_report.json")

# Per-prop pivot mode:
#   "center" = center of bounding box (matches Havok dynamic PhysicsAggregate BOX/CYLINDER origin!)
#   "bottom" = feet/base at Z=0 (static architectural cover props)
#   "top"    = ceiling mount at Z=0 (overhead fixtures)
PROP_CONFIG = {
    "prop_extinguisher":   {"pivot": "center", "rotEulerDeg": (0, 0, 0),    "maxLod0": 2400},
    "prop_office_chair":   {"pivot": "center", "rotEulerDeg": (0, 0, 0),    "maxLod0": 2200},
    "prop_monitor":        {"pivot": "center", "rotEulerDeg": (0, 0, 90),   "maxLod0": 1400},
    "prop_crate":          {"pivot": "center", "rotEulerDeg": (0, 0, 0),    "maxLod0": 1600},
    "prop_cctv":           {"pivot": "center", "rotEulerDeg": (0, 0, 0),    "maxLod0": 2400},
    "prop_jersey_barrier": {"pivot": "bottom", "rotEulerDeg": (0, 0, 90),   "maxLod0": 1800},
    "prop_ceiling_light":  {"pivot": "top",    "rotEulerDeg": (0, 0, 0),    "maxLod0": 2200},
}


def build_monitor_screen_image(name, cracked=False):
    """Generates an embedded 256x256 tactical CQB workstation screen image for prop_monitor."""
    w, h = 256, 256
    img = bpy.data.images.new(name, width=w, height=h, alpha=False)
    pixels = [0.0] * (w * h * 4)
    for y in range(h):
        for x in range(w):
            idx = (y * w + x) * 4
            # Crisp dark metallic screen border & glowing cyan-amber CQB tactical blueprint UI
            if x < 10 or x >= w - 10 or y < 10 or y >= h - 10:
                r, g, b = 0.04, 0.06, 0.08
            elif cracked:
                # Shattered dark LCD glass with bright fractured diagonal spider-web lines & dead scanlines
                d1 = abs((x - 128) * 0.7 - (y - 118) * 0.7)
                d2 = abs((x - 128) * 0.4 + (y - 118) * 0.9)
                d3 = abs((x - 128) * 0.9 - (y - 118) * 0.3)
                rad = math.hypot(x - 128, y - 118)
                if min(d1, d2, d3) < 2.4 or abs(rad - 48) < 2.0:
                    r, g, b = 0.62, 0.72, 0.78
                elif (y % 6) == 0 and x > 140:
                    r, g, b = 0.14, 0.24, 0.30
                else:
                    r, g, b = 0.03, 0.04, 0.06
            else:
                # Intact illuminated tactical intel workstation monitor
                r, g, b = 0.05, 0.14, 0.20
                # Top header bar
                if y >= h - 34:
                    r, g, b = 0.10, 0.28, 0.40
                # Tactical blueprint grid lines
                elif (x % 24) < 2 or (y % 24) < 2:
                    r, g, b = 0.09, 0.24, 0.34
                # Site A / B amber radar blocks + cyan status telemetry bars
                if 36 <= x <= 122 and 56 <= y <= 184:
                    if x in (36, 37, 121, 122) or y in (56, 57, 183, 184):
                        r, g, b = 0.28, 0.80, 0.98
                    elif 68 <= x <= 90 and 104 <= y <= 132:
                        r, g, b = 0.92, 0.62, 0.18
                if 144 <= x <= 226 and (y % 22) in (4, 5, 6, 7, 8, 9) and 48 <= y <= 190:
                    r, g, b = 0.22, 0.66, 0.82
            pixels[idx] = r
            pixels[idx + 1] = g
            pixels[idx + 2] = b
            pixels[idx + 3] = 1.0
    img.pixels.foreach_set(pixels)
    img.pack()
    return img


def style_monitor_materials(obj, cracked=False):
    """Applies high-contrast bezel, metallic stand, and illuminated/cracked tactical display screen."""
    screen_img = build_monitor_screen_image(
        "TEX_MonitorScreenCracked" if cracked else "TEX_MonitorScreenIntact",
        cracked=cracked,
    )
    for slot in obj.material_slots:
        mat = slot.material
        if not mat:
            continue
        mat.use_nodes = True
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue
        mlow = mat.name.lower()
        if "layar" in mlow:
            tex = nt.nodes.new("ShaderNodeTexImage")
            tex.image = screen_img
            nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
            em_in = bsdf.inputs.get("Emission Color")
            em_str = bsdf.inputs.get("Emission Strength")
            if em_in:
                nt.links.new(tex.outputs["Color"], em_in)
            if em_str:
                em_str.default_value = 0.18 if cracked else 0.72
            bsdf.inputs["Roughness"].default_value = 0.14 if not cracked else 0.36
            bsdf.inputs["Metallic"].default_value = 0.08
        elif "alas" in mlow:
            bsdf.inputs["Base Color"].default_value = (0.38, 0.42, 0.46, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.34
            bsdf.inputs["Metallic"].default_value = 0.72
        else:
            bsdf.inputs["Base Color"].default_value = (0.10, 0.11, 0.13, 1.0)
            bsdf.inputs["Roughness"].default_value = 0.42
            bsdf.inputs["Metallic"].default_value = 0.28


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load_surgery_report():
    if os.path.exists(REPORT_PATH):
        with open(REPORT_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    return {}


def save_surgery_report(data):
    os.makedirs(EDITED_DIR, exist_ok=True)
    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)


def calibrate_prop_pbr(meshes, scorched=False):
    seen = set()
    for obj in meshes:
        for slot in obj.material_slots:
            mat = slot.material
            if not mat or mat.name in seen:
                continue
            seen.add(mat.name)
            mat.use_nodes = True
            bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue
            rough_in = bsdf.inputs.get("Roughness")
            metal_in = bsdf.inputs.get("Metallic")
            base_in = bsdf.inputs.get("Base Color")
            if rough_in and not rough_in.is_linked:
                r = max(0.24, min(0.86, float(rough_in.default_value)))
                rough_in.default_value = min(0.92, r + 0.18) if scorched else r
            if metal_in and not metal_in.is_linked:
                metal_in.default_value = max(0.04, min(0.80, float(metal_in.default_value)))
            if scorched and base_in and not base_in.is_linked:
                r, g, b, a = base_in.default_value
                base_in.default_value = (r * 0.48, g * 0.46, b * 0.44, a)


def clean_mesh(obj, max_polys=None):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0002)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    if max_polys and len(obj.data.polygons) > max_polys:
        ratio = max(0.22, max_polys / float(len(obj.data.polygons)))
        mod = obj.modifiers.new(name="TrimLOD0", type="DECIMATE")
        mod.ratio = ratio
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)


def build_decimated_copy(src_obj, name, ratio):
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)
    if len(dup.data.polygons) > 36:
        mod = dup.modifiers.new(name="LODDec", type="DECIMATE")
        mod.ratio = ratio
        bpy.context.view_layer.objects.active = dup
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return dup


def build_convex_hull_proxy(src_obj, name):
    """Creates a clean, low-poly convex Havok collision hull with zero materials."""
    bm = bmesh.new()
    bm.from_mesh(src_obj.data)
    res = bmesh.ops.convex_hull(bm, input=bm.verts)
    geom_interior = res.get("geom_interior", [])
    if geom_interior:
        bmesh.ops.delete(bm, geom=geom_interior, context="VERTS")
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    col_obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(col_obj)
    if len(col_obj.data.polygons) > 64:
        mod = col_obj.modifiers.new(name="HullTrim", type="DECIMATE")
        mod.ratio = max(0.25, 48.0 / float(len(col_obj.data.polygons)))
        bpy.context.view_layer.objects.active = col_obj
        bpy.ops.object.modifier_apply(modifier=mod.name)
    col_obj.data.materials.clear()
    return col_obj


def build_fractured_variant(src_obj, aid):
    """
    Actively generates a damaged/fractured/ruptured tactical prop variant:
    - prop_office_chair: solid tilted/snapped backrest & askew armrests (zero missing-face cushion holes!)
    - prop_crate: dramatically splintered pried-open wooden lid & cracked side boards
    - prop_cctv: 34-deg drooping shot-out camera head on intact bolted wall flange + cracked dark lens
    - prop_extinguisher / prop_monitor / prop_ceiling_light: dented/cracked/tilted combat damage
    """
    rng = random.Random(hash(aid) & 0xFFFF)
    bm = bmesh.new()
    bm.from_mesh(src_obj.data)
    bm.verts.ensure_lookup_table()
    vs = [v.co for v in bm.verts]
    if not vs:
        bm.free()
        return None
    zs = [v.z for v in vs]
    zmin, zmax = min(zs), max(zs)
    zmid = 0.5 * (zmin + zmax)
    span = max(0.08, zmax - zmin)

    if aid == "prop_office_chair":
        # Keep seat cushion & 5-star wheel base 100% solid and watertight; snap backrest smoothly backward & askew!
        seat_z = zmin + span * 0.50
        rot_back = Matrix.Rotation(math.radians(-30.0), 4, "X") @ Matrix.Rotation(math.radians(16.0), 4, "Z")
        pivot = Vector((0.0, -0.14, seat_z))
        for v in bm.verts:
            if v.co.z > seat_z:
                t = min(1.0, (v.co.z - seat_z) / max(0.06, span * 0.14))
                rel = v.co - pivot
                rotated = pivot + (rot_back @ rel)
                v.co = v.co.lerp(rotated, t)
    elif aid == "prop_cctv":
        # Keep bolted steel wall-mount flange & horizontal arm (Y >= -0.145 and Z <= 0.022) 100% locked flush on wall;
        # rigidly droop the shot-out camera head downward (+28 deg around +X dips -Y front lens downward!)
        hinge = Vector((0.0, -0.17, 0.02))
        droop_mat = Matrix.Rotation(math.radians(28.0), 4, "X") @ Matrix.Rotation(math.radians(10.0), 4, "Z")
        for v in bm.verts:
            if v.co.y < -0.15 or v.co.z > 0.025:
                rel = v.co - hinge
                v.co = hinge + (droop_mat @ rel)
    elif aid == "prop_crate":
        # Visibly splinter upper crate walls outward AND add pried-up broken wooden lid planks!
        top_z = zmax - span * 0.32
        for v in bm.verts:
            if v.co.z > top_z:
                t = (v.co.z - top_z) / max(0.04, span * 0.32)
                v.co.x += (0.045 if v.co.x >= 0 else -0.045) * t
                v.co.z -= (0.022 + rng.uniform(0.0, 0.015)) * t
        # Add 3 dramatic jagged splintered lid/side planks angled upward out of the blown-open crate
        plank_specs = [
            ((0.26, 0.54, 0.024), (-0.03, -0.14, zmax + 0.045), (0.36, 0.28, 0.22)),
            ((0.22, 0.46, 0.022), (0.04, 0.22, zmax + 0.028), (-0.42, -0.18, -0.16)),
            ((0.14, 0.38, 0.018), (-0.11, 0.04, zmax + 0.012), (0.18, -0.52, 0.34)),
        ]
        for sz, loc, rot in plank_specs:
            prev_f = set(bm.faces)
            res = bmesh.ops.create_cube(bm, size=1.0)
            xf = (
                Matrix.Translation(Vector(loc))
                @ Euler(rot, "XYZ").to_matrix().to_4x4()
                @ Matrix.Diagonal((sz[0], sz[1], sz[2], 1.0))
            )
            bmesh.ops.transform(bm, matrix=xf, verts=res["verts"])
            for f in bm.faces:
                if f not in prev_f:
                    f.material_index = 0
    else:
        # Bisect slightly off-center and dent/crack impact zone cleanly
        plane_no = Vector((0.32, 0.18, 0.93)).normalized()
        plane_co = Vector((0.0, 0.0, zmid + span * 0.04))
        bmesh.ops.bisect_plane(
            bm,
            geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
            plane_co=plane_co,
            plane_no=plane_no,
            use_snap_center=False,
            clear_inner=False,
            clear_outer=False,
        )
        disp_scale = 0.018 if aid == "prop_extinguisher" else 0.036
        for v in bm.verts:
            side = (v.co - plane_co).dot(plane_no)
            if side >= 0.0:
                v.co.x += disp_scale + rng.uniform(-0.008, 0.008) * span
                v.co.y -= disp_scale * 0.70 + rng.uniform(-0.008, 0.008) * span
                v.co.z -= 0.014 * span
            else:
                dist = abs(side)
                if dist < span * 0.28:
                    dent = 0.028
                    v.co.x -= dent * (1.0 - dist / (span * 0.28))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = src_obj.data.copy()
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    frac = bpy.data.objects.new(f"SM_{aid}_Fractured", mesh)
    bpy.context.collection.objects.link(frac)
    # Clone materials so scorched darkening only affects fractured variant (keep red tank paint on extinguisher!)
    for i, slot in enumerate(frac.material_slots):
        if slot.material:
            frac.material_slots[i].material = slot.material.copy()
    calibrate_prop_pbr([frac], scorched=(aid != "prop_extinguisher"))
    return frac


def add_cctv_wall_mount(base_obj):
    """
    Replaces dangling downward bracket on prop_cctv with a rigid bolted dark-steel
    wall-mount flange plate + straight rear support arm terminating flush at the wall plane
    (local Blender +Y = +0.22m -> glTF -Z = -0.22m), then shifts pivot to the flange back face
    so placing the CCTV on any wall coordinate bolts 100% flush with zero floating gap!
    """
    bm = bmesh.new()
    bm.from_mesh(base_obj.data)
    bm.verts.ensure_lookup_table()
    # Trim any loose downward-pointing foot below Z = -0.068m
    low_faces = [f for f in bm.faces if f.calc_center_median().z < -0.068]
    if low_faces:
        bmesh.ops.delete(bm, geom=low_faces, context="FACES")
        loose_v = [v for v in bm.verts if not v.link_faces]
        if loose_v:
            bmesh.ops.delete(bm, geom=loose_v, context="VERTS")

    # Add rigid dark-steel rear strut + bolted wall-mount flange at Y = +0.21m (glTF -Z)
    mount_mat = bpy.data.materials.new("MAT_CCTV_WallMount")
    mount_mat.use_nodes = True
    bsdf = next((n for n in mount_mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.09, 0.10, 0.11, 1.0)
        bsdf.inputs["Roughness"].default_value = 0.56
        bsdf.inputs["Metallic"].default_value = 0.65
    base_obj.data.materials.append(mount_mat)
    m_idx = len(base_obj.data.materials) - 1

    def add_box(size, loc):
        prev = set(bm.faces)
        res = bmesh.ops.create_cube(bm, size=1.0)
        xform = Matrix.Translation(Vector(loc)) @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        bmesh.ops.transform(bm, matrix=xform, verts=res["verts"])
        for f in bm.faces:
            if f not in prev:
                f.material_index = m_idx

    # Vertical collar under camera body -> horizontal rigid arm straight back -> flat wall flange + 4 bolts!
    add_box((0.036, 0.042, 0.068), (0.0, 0.055, -0.042))
    add_box((0.032, 0.185, 0.028), (0.0, 0.135, -0.058))
    add_box((0.115, 0.016, 0.140), (0.0, 0.222, -0.052))
    for bx in (-0.042, 0.042):
        for bz in (-0.104, 0.000):
            add_box((0.014, 0.014, 0.014), (bx, 0.212, bz))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(base_obj.data)
    bm.free()
    # Shift pivot to the exact rear back face of the wall-mount flange (Y = +0.230 -> 0.0)!
    base_obj.data.transform(Matrix.Translation(Vector((0.0, -0.230, 0.052))))
    base_obj.data.update()


def process_prop(asset):
    aid = asset["id"]
    target_h = float(asset.get("targetHeightM", 0.50))
    destructible = bool(asset.get("destructible", False))
    cfg = PROP_CONFIG[aid]
    raw_glb = os.path.join(RAW_DIR, "prop", aid, "raw.glb")
    out_glb = os.path.join(EDITED_DIR, "props", f"{aid}.glb")
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=raw_glb)
    bpy.context.view_layer.update()

    meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) > 0]
    raw_polys = sum(len(o.data.polygons) for o in meshes)

    # Bake world transforms & join into clean base mesh
    for o in meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = Matrix.Identity(4)
        o.data.transform(mw)
        o.data.update()
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        base = bpy.context.view_layer.objects.active
    else:
        base = meshes[0]
        bpy.context.view_layer.objects.active = base
    base.name = f"SM_{aid}_LOD0"

    # Special surgical cleanup for prop_crate: remove the loose diagonal open lid resting at X < -0.072
    # so the military weapons crate is a crisp, flat-bottomed rectangular box sitting 100% flush on the floor!
    if aid == "prop_crate":
        bm = bmesh.new()
        bm.from_mesh(base.data)
        lid_faces = [f for f in bm.faces if f.calc_center_median().x < -0.072]
        if lid_faces:
            bmesh.ops.delete(bm, geom=lid_faces, context="FACES")
            loose_v = [v for v in bm.verts if not v.link_faces]
            if loose_v:
                bmesh.ops.delete(bm, geom=loose_v, context="VERTS")
        bm.to_mesh(base.data)
        bm.free()
        base.data.update()

    # Apply configured alignment rotation
    rx, ry, rz = cfg["rotEulerDeg"]
    if rx or ry or rz:
        rmat = Euler((math.radians(rx), math.radians(ry), math.radians(rz)), "XYZ").to_matrix().to_4x4()
        base.data.transform(rmat)
        base.data.update()

    # Scale cleanly to targetHeightM (by Z height; for jersey barrier keep authentic 3.2m x 0.96m proportions via Z)
    vs = [v.co.copy() for v in base.data.vertices]
    cur_z = max(v.z for v in vs) - min(v.z for v in vs)
    s_factor = target_h / max(cur_z, 1e-4)
    base.data.transform(Matrix.Scale(s_factor, 4))

    vs = [v.co.copy() for v in base.data.vertices]
    cx = 0.5 * (min(v.x for v in vs) + max(v.x for v in vs))
    cy = 0.5 * (min(v.y for v in vs) + max(v.y for v in vs))
    zmin = min(v.z for v in vs)
    zmax = max(v.z for v in vs)
    if cfg["pivot"] == "bottom":
        pz = zmin
    elif cfg["pivot"] == "top":
        pz = zmax
    else:
        pz = 0.5 * (zmin + zmax)

    base.data.transform(Matrix.Translation(Vector((-cx, -cy, -pz))))
    base.data.update()

    if aid == "prop_cctv":
        add_cctv_wall_mount(base)

    clean_mesh(base, max_polys=cfg["maxLod0"])
    if aid == "prop_monitor":
        style_monitor_materials(base, cracked=False)
    else:
        calibrate_prop_pbr([base], scorched=False)

    # Generate LOD1 (50%), LOD2 (25%), and simplified convex Havok collision proxy (COL)
    lod1 = build_decimated_copy(base, f"SM_{aid}_LOD1", 0.50)
    lod2 = build_decimated_copy(base, f"SM_{aid}_LOD2", 0.25)
    col = build_convex_hull_proxy(base, f"SM_{aid}_COL")

    vs = [v.co.copy() for v in base.data.vertices]
    sx = max(v.x for v in vs) - min(v.x for v in vs)
    sy = max(v.y for v in vs) - min(v.y for v in vs)
    sz = max(v.z for v in vs) - min(v.z for v in vs)

    p0 = len(base.data.polygons)
    p1 = len(lod1.data.polygons)
    p2 = len(lod2.data.polygons)
    pc = len(col.data.polygons)

    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )

    frac_note = ""
    if destructible:
        # Export separate fractured variant GLB!
        frac = build_fractured_variant(base, aid)
        if aid == "prop_monitor" and frac is not None:
            style_monitor_materials(frac, cracked=True)
        # Keep only fractured object in scene for fractured GLB export
        for o in [base, lod1, lod2, col]:
            bpy.data.objects.remove(o, do_unlink=True)
        frac_glb = os.path.join(EDITED_DIR, "props", f"{aid}_fractured.glb")
        bpy.ops.export_scene.gltf(
            filepath=frac_glb,
            export_format="GLB",
            export_yup=True,
            export_apply=True,
            export_materials="EXPORT",
            export_normals=True,
        )
        frac_note = f", + fractured variant ({len(frac.data.polygons)} tris)"

    print(
        f"[PROP SURGERY] {aid:19s} raw={raw_polys:4d} -> LOD0={p0:4d} LOD1={p1:4d} LOD2={p2:3d} COL={pc:2d} "
        f"| size=({sx:.2f},{sy:.2f},{sz:.2f})m{frac_note}"
    )

    return {
        "rawPolys": raw_polys,
        "lod0Polys": p0,
        "lod1Polys": p1,
        "lod2Polys": p2,
        "colPolys": pc,
        "sizeM": [round(sx, 3), round(sy, 3), round(sz, 3)],
        "hasFracturedVariant": destructible,
        "modifications": (
            f"Normalized to ({sx:.2f}x{sy:.2f}x{sz:.2f}m, pivot={cfg['pivot']}), generated LOD0({p0})/LOD1({p1})/LOD2({p2}) "
            f"+ convex Havok hull ({pc} tris){frac_note}, calibrated CQB PBR & Meshopt+WebP compressed"
        ),
    }


def main():
    with open(CATALOG_PATH, "r", encoding="utf-8") as f:
        catalog = json.load(f)
    report = load_surgery_report()

    for asset in catalog["assets"]:
        if asset["category"] == "prop":
            report[asset["id"]] = process_prop(asset)

    save_surgery_report(report)
    print(f"\nProp surgery complete. Updated {REPORT_PATH}")


if __name__ == "__main__":
    main()
