"""
SUPERSTRIKE — Blender 4.0 CLI Surgery Pipeline for 6 New Sketchfab Map Props
Processes 6 curated CC0/CC-BY Sketchfab models staged in `assets_raw/new_props/`:
  1. prop_cargo_container    (~4.80m W x 2.55m H x 2.40m D, <= 8,000 tris)
  2. prop_server_rack        (~0.85m W x 2.15m H x 1.05m D, <= 4,000 tris)
  3. prop_oil_drum           (~0.60m W x 0.90m H x 0.60m D, <= 4,000 tris)
  4. prop_pallet_crates      (~1.25m W x 0.95m H x 1.15m D, <= 4,000 tris)
  5. prop_sandbags           (~2.10m W x 1.02m H x 0.72m D, <= 8,000 tris)
  6. prop_security_terminal  (~1.35m W x 1.30m H x 0.85m D, <= 8,000 tris)

Every prop exports a single clean `SM_<prop_name>_LOD0` mesh grounded strictly at
glTF Y = 0.0 (Blender Z = 0.0), centered on X = 0.0 and Z = 0.0, with:
  - Outward-consistent triangle winding & fresh normals (`_ensure_outward_winding_and_normals`)
  - Zero negative scale / reflection matrices
  - Grounded matte/metallic PBR roughness/metalness (no glowing plastic sheen)
  - <= 3 materials (draw calls) per prop
  - Full compatibility with `CqbMapBuilder` Thin-Instanced `_LOD0` loading
"""
import bpy
import bmesh
import json
import math
import os
import sys
import numpy as np
from mathutils import Euler, Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW_DIR = os.path.join(ROOT, "assets_raw", "new_props")
EDITED_DIR = os.path.join(ROOT, "assets_edited", "props")
REPORT_PATH = os.path.join(ROOT, "assets_edited", "new_props_surgery_report.json")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def bake_world_and_strip_non_meshes():
    """Bakes world transforms into every mesh's vertices and deletes non-mesh scene junk."""
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) > 0]
    for obj in meshes:
        mw = obj.matrix_world.copy()
        for mod in list(obj.modifiers):
            if mod.type == "ARMATURE":
                obj.modifiers.remove(mod)
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(mw)
        obj.data.update()
    for obj in list(bpy.data.objects):
        if obj.type != "MESH" or len(obj.data.vertices) == 0:
            bpy.data.objects.remove(obj, do_unlink=True)
    return [o for o in bpy.data.objects if o.type == "MESH"]


def count_tris(obj):
    return sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)


def _ensure_outward_winding_and_normals(mesh):
    """
    Enforces outward-consistent triangle winding and fresh split/vertex normals on every shell.
    Matches SUPERSTRIKE's weapon surgery standard and prevents negative-volume / flipped-normal audit errors.
    """
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00015)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    bm.normal_update()

    # Check every connected component: closed shells must have positive signed volume.
    vis = set()
    for f in bm.faces:
        if f.index in vis:
            continue
        stack = [f]
        vis.add(f.index)
        cfaces = []
        is_closed = True
        while stack:
            cf = stack.pop()
            cfaces.append(cf)
            for e in cf.edges:
                if len(e.link_faces) != 2:
                    is_closed = False
                for nf in e.link_faces:
                    if nf.index not in vis:
                        vis.add(nf.index)
                        stack.append(nf)
        if is_closed and len(cfaces) >= 4:
            ctr = sum((cf.calc_center_median() for cf in cfaces), Vector()) / float(len(cfaces))
            vol = 0.0
            for cf in cfaces:
                v0 = cf.verts[0].co - ctr
                for k in range(1, len(cf.verts) - 1):
                    v1 = cf.verts[k].co - ctr
                    v2 = cf.verts[k + 1].co - ctr
                    vol += v0.dot(v1.cross(v2)) / 6.0
            if vol < -1e-9:
                bmesh.ops.reverse_faces(bm, faces=cfaces)

    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.validate(verbose=False, clean_customdata=False)

    # Clear any stale custom split normals from raw Sketchfab exports that could contradict triangle winding
    if hasattr(mesh, "has_custom_normals") and mesh.has_custom_normals:
        bpy.ops.object.select_all(action="DESELECT")
        for o in bpy.data.objects:
            if o.data == mesh:
                o.select_set(True)
                bpy.context.view_layer.objects.active = o
                bpy.ops.mesh.customdata_custom_splitnormals_clear()
                break
    if hasattr(mesh, "use_auto_smooth"):
        mesh.use_auto_smooth = True
        mesh.auto_smooth_angle = math.radians(42.0)
    mesh.update()


def decimate_to_budget(obj, max_tris, min_ratio=0.06):
    """Cleanly decimates an object until its triangle count is <= max_tris while preserving UVs and outward normals."""
    cur = count_tris(obj)
    if cur <= max_tris:
        return
    # Slight safety margin because Collapse decimate leaves a few % extra on UV seams
    target_ratio = max(min_ratio, (max_tris * 0.94) / float(cur))
    mod = obj.modifiers.new(name="SurgicalDecimate", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = target_ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_apply(modifier=mod.name)

    # Second gentle pass if UV seam pinning left it slightly over budget
    cur2 = count_tris(obj)
    if cur2 > max_tris:
        mod2 = obj.modifiers.new(name="SurgicalDecimate2", type="DECIMATE")
        mod2.decimate_type = "COLLAPSE"
        mod2.ratio = max(min_ratio, (max_tris * 0.95) / float(cur2))
        mod2.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod2.name)

    _ensure_outward_winding_and_normals(obj.data)


def join_meshes(objs, name):
    objs = [o for o in objs if o.name in bpy.data.objects and len(o.data.vertices) > 0]
    if not objs:
        raise RuntimeError(f"No valid mesh objects to join for {name}")
    if len(objs) == 1:
        obj = objs[0]
        obj.name = name
        obj.data.name = name
        return obj
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    joined = bpy.context.view_layer.objects.active
    joined.name = name
    joined.data.name = name
    return joined


def remove_unused_material_slots(obj):
    used = {p.material_index for p in obj.data.polygons}
    if not used:
        return
    for idx in range(len(obj.material_slots) - 1, -1, -1):
        if idx not in used:
            bpy.context.view_layer.objects.active = obj
            obj.active_material_index = idx
            bpy.ops.object.material_slot_remove()


def clamp_orm_image(img, rough_min, rough_max, metal_min, metal_max):
    """
    Clamps packed glTF Metallic-Roughness texture pixels directly (G = Roughness, B = Metallic)
    so grounded tactical roughness/metalness survives glTF export with zero shiny-plastic sheen.
    """
    if not img or img.size[0] == 0 or img.size[1] == 0:
        return
    w, h = img.size[0], img.size[1]
    arr = np.empty(w * h * 4, dtype=np.float32)
    img.pixels.foreach_get(arr)
    arr = arr.reshape((h, w, 4))
    arr[:, :, 1] = np.clip(arr[:, :, 1], rough_min, rough_max)
    arr[:, :, 2] = np.clip(arr[:, :, 2], metal_min, metal_max)
    img.pixels.foreach_set(arr.ravel())
    img.pack()


def find_linked_image(socket):
    """Traces upstream through SeparateColor / Math / MapRange nodes to find the source TEX_IMAGE."""
    if not socket or not socket.is_linked:
        return None
    visited = set()
    stack = [socket.links[0].from_node]
    while stack:
        node = stack.pop()
        if node in visited:
            continue
        visited.add(node)
        if node.type == "TEX_IMAGE" and node.image:
            return node.image
        for inp in node.inputs:
            if inp.is_linked:
                stack.append(inp.links[0].from_node)
    return None


def calibrate_prop_materials(obj, rough_range=(0.45, 0.88), metal_range=(0.04, 0.65), emissive_mats=None):
    """
    Calibrates all materials on `obj`:
      - Disables backface culling (`use_backface_culling = False`) for audit & thin-shell resilience
      - Clamps scalar OR image-driven Roughness/Metallic channels into realistic tactical ranges
      - Ensures emissive display materials have clean matte-glass roughness & balanced glow
    """
    emissive_mats = emissive_mats or set()
    patched_images = set()
    for slot in obj.material_slots:
        mat = slot.material
        if not mat:
            continue
        mat.use_nodes = True
        mat.use_backface_culling = False
        mat.blend_method = "OPAQUE"
        nt = mat.node_tree
        bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if not bsdf:
            continue

        # Remove extraneous Specular IOR Level links that can create wet plastic highlights
        spec_in = bsdf.inputs.get("Specular IOR Level")
        if spec_in:
            for lnk in list(spec_in.links):
                nt.links.remove(lnk)
            spec_in.default_value = 0.42

        if mat.name in emissive_mats:
            em_in = bsdf.inputs.get("Emission Color")
            em_str = bsdf.inputs.get("Emission Strength")
            base_in = bsdf.inputs.get("Base Color")
            # Wire screen texture to Base Color too so screens read crisply even under bright direct light
            if em_in and em_in.is_linked and base_in and not base_in.is_linked:
                src_sock = em_in.links[0].from_socket
                nt.links.new(src_sock, base_in)
            if em_str:
                em_str.default_value = 0.82
            bsdf.inputs["Roughness"].default_value = 0.28
            bsdf.inputs["Metallic"].default_value = 0.08
            continue

        r_in = bsdf.inputs.get("Roughness")
        m_in = bsdf.inputs.get("Metallic")
        orm_img = find_linked_image(r_in) or find_linked_image(m_in)
        if orm_img and orm_img.name not in patched_images:
            clamp_orm_image(orm_img, rough_range[0], rough_range[1], metal_range[0], metal_range[1])
            patched_images.add(orm_img.name)

        if r_in and not r_in.is_linked:
            r_in.default_value = max(rough_range[0], min(rough_range[1], float(r_in.default_value)))
        if m_in and not m_in.is_linked:
            m_in.default_value = max(metal_range[0], min(metal_range[1], float(m_in.default_value)))


def measure_bounds_blender(obj):
    vs = [v.co for v in obj.data.vertices]
    xs = [v.x for v in vs]
    ys = [v.y for v in vs]
    zs = [v.z for v in vs]
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def scale_and_ground(obj, target_w, target_d, target_h):
    """
    Scales mesh vertices to exact real-world dimensions in Blender space:
      X -> target_w (glTF width X)
      Y -> target_d (glTF depth Z)
      Z -> target_h (glTF height Y)
    Then centers X=0, Y=0 and grounds bottom strictly at Z=0.0 (glTF minY = 0.0)!
    """
    x0, x1, y0, y1, z0, z1 = measure_bounds_blender(obj)
    sx = target_w / max(x1 - x0, 1e-6)
    sy = target_d / max(y1 - y0, 1e-6)
    sz = target_h / max(z1 - z0, 1e-6)
    obj.data.transform(Matrix.Diagonal((sx, sy, sz, 1.0)))
    x0, x1, y0, y1, z0, z1 = measure_bounds_blender(obj)
    cx = 0.5 * (x0 + x1)
    cy = 0.5 * (y0 + y1)
    obj.data.transform(Matrix.Translation(Vector((-cx, -cy, -z0))))
    obj.data.update()


def resize_oversized_images(max_dim=512):
    """Caps very large embedded textures gently if needed (keeps aspect ratio cleanly)."""
    for img in bpy.data.images:
        if img.size[0] > max_dim or img.size[1] > max_dim:
            scale = max_dim / float(max(img.size[0], img.size[1]))
            nw = max(64, int(round(img.size[0] * scale)))
            nh = max(64, int(round(img.size[1] * scale)))
            img.scale(nw, nh)
            img.pack()


def export_clean_glb(obj, prop_id):
    """Exports ONLY `obj` named `SM_<prop_id>_LOD0` as Y-up glTF GLB into assets_edited/props/."""
    obj.name = f"SM_{prop_id}_LOD0"
    obj.data.name = f"SM_{prop_id}_LOD0"
    obj.location = Vector((0.0, 0.0, 0.0))
    obj.rotation_euler = Euler((0.0, 0.0, 0.0), "XYZ")
    obj.scale = Vector((1.0, 1.0, 1.0))

    # Ensure zero orphan objects exist in scene
    for o in list(bpy.data.objects):
        if o != obj:
            bpy.data.objects.remove(o, do_unlink=True)

    # Final grounding guarantee to exact floating-point zero & valid mesh topology
    obj.data.validate(verbose=False, clean_customdata=False)
    x0, x1, y0, y1, z0, z1 = measure_bounds_blender(obj)
    if abs(z0) > 1e-6 or abs(0.5 * (x0 + x1)) > 1e-5 or abs(0.5 * (y0 + y1)) > 1e-5:
        obj.data.transform(Matrix.Translation(Vector((-0.5 * (x0 + x1), -0.5 * (y0 + y1), -z0))))
        obj.data.update()
        x0, x1, y0, y1, z0, z1 = measure_bounds_blender(obj)

    os.makedirs(EDITED_DIR, exist_ok=True)
    out_path = os.path.join(EDITED_DIR, f"{prop_id}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )

    tris = count_tris(obj)
    mats = [s.material.name for s in obj.material_slots if s.material]
    # Note: Blender (X, Y, Z) -> glTF (X=width, Y=height=Z, Z=depth=Y)
    info = {
        "propId": prop_id,
        "lod0Node": obj.name,
        "triCount": tris,
        "materialCount": len(mats),
        "materials": mats,
        "boundsM": {
            "width": round(x1 - x0, 4),
            "height": round(z1 - z0, 4),
            "depth": round(y1 - y0, 4),
            "minY": round(z0, 5),
        },
        "editedPath": out_path,
    }
    print(
        f"[SURGERY OK] {prop_id:24s} | tris={tris:5d} | mats={len(mats)} "
        f"| W={info['boundsM']['width']:.2f}m H={info['boundsM']['height']:.2f}m D={info['boundsM']['depth']:.2f}m minY={info['boundsM']['minY']:.4f}"
    )
    return info


# ==============================================================================
# 1. PROP_CARGO_CONTAINER (~4.80m L(X) x 2.55m H(Y) x 2.40m W(Z), <= 8,000 tris)
# ==============================================================================
def process_cargo_container():
    prop_id = "prop_cargo_container"
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, prop_id, "raw.glb"))
    bpy.context.view_layer.update()
    meshes = bake_world_and_strip_non_meshes()
    base = join_meshes(meshes, f"SM_{prop_id}_LOD0")

    # Rotate +90 deg around Z so long axis (raw Y) aligns along X (width=4.80m), short axis along Y (glTF Z=2.40m)
    base.data.transform(Matrix.Rotation(math.pi * 0.5, 4, "Z"))
    scale_and_ground(base, target_w=4.80, target_d=2.40, target_h=2.55)
    _ensure_outward_winding_and_normals(base.data)
    decimate_to_budget(base, max_tris=6800)
    remove_unused_material_slots(base)
    if base.material_slots and base.material_slots[0].material:
        base.material_slots[0].material.name = "MAT_CargoContainer_Steel"
    calibrate_prop_materials(base, rough_range=(0.48, 0.88), metal_range=(0.08, 0.62))
    return export_clean_glb(base, prop_id)


# ==============================================================================
# 2. PROP_SERVER_RACK (~0.85m W x 2.15m H x 1.05m D, <= 4,000 tris)
# ==============================================================================
def process_server_rack():
    prop_id = "prop_server_rack"
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, prop_id, "raw.glb"))
    bpy.context.view_layer.update()
    meshes = bake_world_and_strip_non_meshes()

    # Delete opaque mirror-glass door sheet (`StingrayPBS5`, 8 tris) so server hardware & LEDs read clearly
    # and material count stays strictly <= 3 draw calls!
    kept = []
    for o in meshes:
        if "glass" in o.name.lower():
            bpy.data.objects.remove(o, do_unlink=True)
            continue
        kept.append(o)

    # Selectively decimate ONLY the 4 dense inner hardware submeshes so the outer rack cabinet,
    # ventilated front door frame, and standard blades retain 100% razor-sharp fidelity!
    per_mesh_caps = {
        "sm_server_8": 650,
        "sm_back": 420,
        "sm_server_7": 420,
    }
    for o in kept:
        low = o.name.lower()
        for prefix, cap in per_mesh_caps.items():
            if prefix in low and count_tris(o) > cap:
                _ensure_outward_winding_and_normals(o.data)
                decimate_to_budget(o, max_tris=cap, min_ratio=0.04)

    base = join_meshes(kept, f"SM_{prop_id}_LOD0")
    # Front door is already at Blender -Y -> glTF +Z!
    scale_and_ground(base, target_w=0.85, target_d=1.05, target_h=2.15)
    _ensure_outward_winding_and_normals(base.data)
    decimate_to_budget(base, max_tris=3850)
    remove_unused_material_slots(base)

    # Rename materials cleanly and calibrate grounded brushed-steel / powder-coat PBR
    mat_rename = {
        "StingrayPBS2": "MAT_ServerRack_HardwareA",
        "StingrayPBS3": "MAT_ServerRack_HardwareB",
        "StingrayPBS4": "MAT_ServerRack_Cabinet",
    }
    for slot in base.material_slots:
        if slot.material and slot.material.name in mat_rename:
            slot.material.name = mat_rename[slot.material.name]

    calibrate_prop_materials(base, rough_range=(0.38, 0.82), metal_range=(0.12, 0.72))
    # Cap 9 textures at 512px so 3-material server rack stays razor-sharp AND well under 450 KB!
    resize_oversized_images(max_dim=512)
    return export_clean_glb(base, prop_id)


# ==============================================================================
# 3. PROP_OIL_DRUM (~0.60m dia x 0.90m H, <= 4,000 tris)
# ==============================================================================
def process_oil_drum():
    prop_id = "prop_oil_drum"
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, prop_id, "raw.glb"))
    bpy.context.view_layer.update()
    meshes = bake_world_and_strip_non_meshes()
    base = join_meshes(meshes, f"SM_{prop_id}_LOD0")

    scale_and_ground(base, target_w=0.60, target_d=0.60, target_h=0.90)
    _ensure_outward_winding_and_normals(base.data)
    decimate_to_budget(base, max_tris=3800)
    remove_unused_material_slots(base)
    if base.material_slots and base.material_slots[0].material:
        base.material_slots[0].material.name = "MAT_OilDrum_Steel"
    calibrate_prop_materials(base, rough_range=(0.44, 0.86), metal_range=(0.10, 0.68))
    return export_clean_glb(base, prop_id)


# ==============================================================================
# 4. PROP_PALLET_CRATES (~1.25m W x 0.95m H x 1.15m D, <= 4,000 tris)
# ==============================================================================
def process_pallet_crates():
    prop_id = "prop_pallet_crates"
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, prop_id, "raw.glb"))
    bpy.context.view_layer.update()
    meshes = bake_world_and_strip_non_meshes()

    # Keep ONLY the complete intact wooden shipping pallet (`Circle_old_0`) and the slatted wooden
    # cargo crate (`Cube_old_0`), discarding the 2 broken showcase pallets beside them!
    pallet_obj = None
    crate_obj = None
    for o in list(meshes):
        if o.name == "Circle_old_0":
            pallet_obj = o
        elif o.name == "Cube_old_0":
            crate_obj = o
        else:
            bpy.data.objects.remove(o, do_unlink=True)

    if pallet_obj is None or crate_obj is None:
        raise RuntimeError("Expected Circle_old_0 and Cube_old_0 inside prop_pallet_crates raw GLB")

    # Clean & decimate pallet + crate individually before composing a real stacked cargo pallet!
    _ensure_outward_winding_and_normals(pallet_obj.data)
    decimate_to_budget(pallet_obj, max_tris=900)
    scale_and_ground(pallet_obj, target_w=1.25, target_d=1.15, target_h=0.155)

    _ensure_outward_winding_and_normals(crate_obj.data)
    decimate_to_budget(crate_obj, max_tris=950)

    # Compose an authentic tactical supply stack ON the pallet (all from real Sketchfab crate geometry,
    # sharing the exact same 1 PBR material = 1 draw call!):
    #   - Main heavy supply crate on left-rear of pallet (0.74m W x 0.76m D x 0.795m H, top = 0.945m)
    #   - Secondary mid-size supply crate on right side, slightly angled +6.5 deg
    #   - Compact ammo/supply crate stacked cleanly atop secondary crate, angled -8.5 deg
    crate_main = crate_obj
    scale_and_ground(crate_main, target_w=0.74, target_d=0.76, target_h=0.795)
    crate_main.data.transform(Matrix.Translation(Vector((-0.21, 0.05, 0.150))))

    crate_side = crate_main.copy()
    crate_side.data = crate_main.data.copy()
    bpy.context.collection.objects.link(crate_side)
    scale_and_ground(crate_side, target_w=0.44, target_d=0.68, target_h=0.45)
    crate_side.data.transform(
        Matrix.Translation(Vector((0.36, -0.06, 0.150)))
        @ Matrix.Rotation(math.radians(6.5), 4, "Z")
    )

    crate_top = crate_main.copy()
    crate_top.data = crate_main.data.copy()
    bpy.context.collection.objects.link(crate_top)
    scale_and_ground(crate_top, target_w=0.40, target_d=0.44, target_h=0.28)
    crate_top.data.transform(
        Matrix.Translation(Vector((0.34, -0.04, 0.595)))
        @ Matrix.Rotation(math.radians(-8.5), 4, "Z")
    )

    base = join_meshes([pallet_obj, crate_main, crate_side, crate_top], f"SM_{prop_id}_LOD0")
    scale_and_ground(base, target_w=1.25, target_d=1.15, target_h=0.95)
    _ensure_outward_winding_and_normals(base.data)
    decimate_to_budget(base, max_tris=3850)
    remove_unused_material_slots(base)
    if base.material_slots and base.material_slots[0].material:
        base.material_slots[0].material.name = "MAT_PalletCrates_Wood"
    calibrate_prop_materials(base, rough_range=(0.64, 0.94), metal_range=(0.00, 0.28))
    return export_clean_glb(base, prop_id)


# ==============================================================================
# 5. PROP_SANDBAGS (~2.10m W x 1.02m H x 0.72m D, <= 8,000 tris)
# ==============================================================================
def process_sandbags():
    prop_id = "prop_sandbags"
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, prop_id, "raw.glb"))
    bpy.context.view_layer.update()
    meshes = bake_world_and_strip_non_meshes()
    base = join_meshes(meshes, f"SM_{prop_id}_LOD0")

    # Preserve BOTH original sculpted, closed, sloped burlap end-caps of the 4.59m sandbag wall
    # while excising ONLY the redundant center bags (|cx| < 0.65m) and cleanly interlocking the
    # left and right halves inward by +-0.76m! This keeps 100% sealed rounded ends on both sides
    # with zero exposed hollow interior mouths and natural bag proportions at 2.10m width!
    bm = bmesh.new()
    bm.from_mesh(base.data)
    bm.verts.ensure_lookup_table()
    vis = set()
    to_delete = []
    for v in bm.verts:
        if v.index in vis:
            continue
        stack = [v]
        vis.add(v.index)
        comp = []
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.link_edges:
                nv = e.other_vert(cur)
                if nv.index not in vis:
                    vis.add(nv.index)
                    stack.append(nv)
        xs = [cv.co.x for cv in comp]
        zs = [cv.co.z for cv in comp]
        cx = 0.5 * (min(xs) + max(xs))
        zmin = min(zs)
        # Delete tiny stray 3-30 vert dust specks and redundant center bags,
        # while keeping the single row-3 center bag (`cx ~ -0.44`) centered at X=0 to seal the middle seam!
        if len(comp) < 40:
            to_delete.extend(comp)
            continue
        if abs(cx) < 0.62:
            if 0.34 <= zmin <= 0.44 and -0.55 <= cx <= -0.30:
                shift_x = -cx
                for cv in comp:
                    cv.co.x += shift_x
            else:
                to_delete.extend(comp)
            continue
        # Slide intact left end-cap & flank rightward (+0.76m) and right end-cap & flank leftward (-0.76m)
        # so the two halves interlock seamlessly in the center while keeping 100% sealed outer ends!
        shift_x = 0.76 if cx < 0.0 else -0.76
        for cv in comp:
            cv.co.x += shift_x

    if to_delete:
        bmesh.ops.delete(bm, geom=to_delete, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(base.data)
    bm.free()
    base.data.update()

    scale_and_ground(base, target_w=2.10, target_d=0.72, target_h=1.02)
    _ensure_outward_winding_and_normals(base.data)
    decimate_to_budget(base, max_tris=6400)
    # Re-normalize strictly after decimation so exact target bounds & minY=0.0 hold to sub-mm precision
    scale_and_ground(base, target_w=2.10, target_d=0.72, target_h=1.02)
    remove_unused_material_slots(base)
    if base.material_slots and base.material_slots[0].material:
        base.material_slots[0].material.name = "MAT_Sandbags_Burlap"
    calibrate_prop_materials(base, rough_range=(0.78, 0.98), metal_range=(0.00, 0.04))
    return export_clean_glb(base, prop_id)


# ==============================================================================
# 6. PROP_SECURITY_TERMINAL (~1.35m W x 1.30m H x 0.85m D, <= 8,000 tris)
# ==============================================================================
def process_security_terminal():
    prop_id = "prop_security_terminal"
    clear_scene()
    bpy.ops.import_scene.gltf(filepath=os.path.join(RAW_DIR, prop_id, "raw.glb"))
    bpy.context.view_layer.update()
    meshes = bake_world_and_strip_non_meshes()
    base = join_meshes(meshes, f"SM_{prop_id}_LOD0")

    # First uniformly scale width to 1.35m and ground at Z=0 so upper monitors stay 100% undistorted
    x0, x1, y0, y1, z0, z1 = measure_bounds_blender(base)
    s_u = 1.35 / max(x1 - x0, 1e-6)
    base.data.transform(Matrix.Scale(s_u, 4))
    x0, x1, y0, y1, z0, z1 = measure_bounds_blender(base)
    base.data.transform(Matrix.Translation(Vector((-0.5 * (x0 + x1), -0.5 * (y0 + y1), -z0))))
    base.data.update()

    # Extend ONLY the straight lower pedestal leg region (Z < 0.30m) smoothly downward so
    # standing operator desk height reaches ~0.83m and total height hits 1.30m with ZERO
    # vertical stretching on the circular cyan telemetry screens!
    x0, x1, y0, y1, z0, z1 = measure_bounds_blender(base)
    cur_h = z1 - z0
    leg_cut = cur_h * 0.38
    extra_h = max(0.0, 1.30 - cur_h)
    if extra_h > 0.01:
        for v in base.data.vertices:
            if v.co.z < leg_cut:
                t = v.co.z / max(leg_cut, 1e-6)  # 0 at feet -> 1 at underside of desk
                v.co.z = -extra_h * (1.0 - t) + v.co.z
        base.data.update()

    # Final exact metric normalization & grounding (screens face Blender -Y -> glTF +Z!)
    scale_and_ground(base, target_w=1.35, target_d=0.85, target_h=1.30)
    _ensure_outward_winding_and_normals(base.data)
    decimate_to_budget(base, max_tris=7500)
    remove_unused_material_slots(base)

    # Rename ugly FBXASC material names and calibrate tactical matte-gunmetal chassis + crisp cyan HUD displays
    emissive_names = set()
    for slot in base.material_slots:
        mat = slot.material
        if not mat:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat.use_nodes else None
        is_em = bool(bsdf and bsdf.inputs.get("Emission Color") and bsdf.inputs["Emission Color"].is_linked)
        if "11186" in mat.name or (is_em and "MAT_Terminal_Displays" not in emissive_names):
            mat.name = "MAT_Terminal_Displays"
            emissive_names.add(mat.name)
        elif "2142146802" in mat.name or is_em:
            mat.name = "MAT_Terminal_Keypad"
            emissive_names.add(mat.name)
        else:
            mat.name = "MAT_Terminal_Chassis"

    calibrate_prop_materials(
        base,
        rough_range=(0.38, 0.80),
        metal_range=(0.14, 0.68),
        emissive_mats=emissive_names,
    )
    return export_clean_glb(base, prop_id)


PROCESSORS = {
    "prop_cargo_container": process_cargo_container,
    "prop_server_rack": process_server_rack,
    "prop_oil_drum": process_oil_drum,
    "prop_pallet_crates": process_pallet_crates,
    "prop_sandbags": process_sandbags,
    "prop_security_terminal": process_security_terminal,
}


def main():
    argv = sys.argv
    only = set()
    if "--" in argv:
        only = set(argv[argv.index("--") + 1 :])

    report = {}
    if os.path.exists(REPORT_PATH):
        with open(REPORT_PATH, "r", encoding="utf-8") as f:
            report = json.load(f)

    for prop_id, fn in PROCESSORS.items():
        if only and prop_id not in only:
            continue
        report[prop_id] = fn()

    os.makedirs(os.path.dirname(REPORT_PATH), exist_ok=True)
    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"\nNew map props surgery complete. Wrote {REPORT_PATH}")


if __name__ == "__main__":
    main()
