"""
SUPERSTRIKE — Blender 4.0 CLI Tactical Optics Surgery Pipeline
Processes all 6 curated CC-BY Sketchfab optics staged in `assets_raw/optics/<id>/`:
  - Strips all glass/lens/reticle plug meshes blocking the central viewing window/tube
  - Orients every optic deterministically into canonical right-handed glTF weapon space:
      Blender +Y -> glTF -Z (forward / objective front lens)
      Blender -Y -> glTF +Z (rear / ocular eyepiece)
      Blender +Z -> glTF +Y (up)
      Blender +X -> glTF +X (right)
  - Normalizes real-world metric Picatinny rail proportions
  - Seats bottom rail mount clamp flush at glTF Y = 0 (Blender minZ == 0)
  - Centers optical bore axis at X = 0 and overall length at Z = 0
  - Performs cylindrical surgical bore hollowing on enclosed scopes (ACOG, LPVO, Sniper)
    so ADS looks straight through a clean dark circular tube with ZERO opaque walls
  - Verifies 100% clear ADS sightline via dense 37-ray concentric bore raycast
  - Repairs outward triangle winding & normals (_ensure_outward_winding_and_normals)
  - Decimates cleanly to <= 6,200 triangles and <= 3 materials (double-sided, opaque)
  - Exports clean GLBs into `assets_edited/optics/` and writes `optic_surgery_report.json`
"""
import bpy
import bmesh
import json
import math
import os
import sys
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW_OPTICS_DIR = os.path.join(ROOT, "assets_raw", "optics")
EDITED_OPTICS_DIR = os.path.join(ROOT, "assets_edited", "optics")
REPORT_PATH = os.path.join(EDITED_OPTICS_DIR, "optic_surgery_report.json")

AXIS_VEC = {
    "+X": Vector((1.0, 0.0, 0.0)),
    "-X": Vector((-1.0, 0.0, 0.0)),
    "+Y": Vector((0.0, 1.0, 0.0)),
    "-Y": Vector((0.0, -1.0, 0.0)),
    "+Z": Vector((0.0, 0.0, 1.0)),
    "-Z": Vector((0.0, 0.0, -1.0)),
}

# Verified orientation, metric scale, lens-mesh strip keywords, and surgical bore specs
# fwd_axis -> Blender +Y (glTF -Z objective), up_axis -> Blender +Z (glTF +Y up)
OPTIC_SPECS = [
    {
        "id": "optic_holo",
        "fwd_axis": "+Y",
        "up_axis": "+Z",
        "target_length_m": 0.095,
        "ref_keywords": ["glass_back", "glass_front"],
        "drop_keywords": ["glass_back", "glass_front", "red_dot"],
        "bore_profile": None,       # Open rectangular holographic window
        "verify_radius_m": 0.0090,  # Verify central 18mm circle is 100% clear
        "max_tris": 5800,
    },
    {
        "id": "optic_red_dot",
        "fwd_axis": "-Y",
        "up_axis": "+Z",
        "target_length_m": 0.078,
        "ref_keywords": ["m_glass"],
        "drop_keywords": ["m_glass", "m_reticle"],
        "bore_profile": None,       # Already hollow tube once glass & reticle are removed
        "verify_radius_m": 0.0070,  # Verify central 14mm tube bore is 100% clear
        "max_tris": 5800,
    },
    {
        "id": "optic_reflex",
        "fwd_axis": "+X",
        "up_axis": "+Z",
        "target_length_m": 0.056,
        "ref_keywords": ["object_4"],
        "drop_keywords": ["object_2", "object_3", "object_4", "object_5"],
        "bore_profile": None,       # Open-window reflex arch
        "verify_radius_m": 0.0070,  # Verify central 14mm arch window is 100% clear
        "max_tris": 5800,
    },
    {
        "id": "optic_acog",
        "fwd_axis": "-Y",
        "up_axis": "+Z",
        "target_length_m": 0.148,
        "ref_keywords": ["circle.002"],
        "drop_keywords": [],
        # Profiled optical cavity (y_m, radius_m): wide ocular bezel -> clean mid-prism -> flared objective bell
        "bore_profile": [
            (-0.115, 0.0138),
            (-0.052, 0.0136),
            (-0.036, 0.0112),
            (+0.014, 0.0112),
            (+0.032, 0.0146),
            (+0.115, 0.0150),
        ],
        "verify_radius_m": 0.0100,
        "max_tris": 5800,
    },
    {
        "id": "optic_lpvo",
        "fwd_axis": "-X",
        "up_axis": "+Z",
        "target_length_m": 0.265,
        "ref_keywords": [],         # Computed from front/rear circular tube rims
        "drop_keywords": [],
        # Profiled optical cavity: thin 3mm Vortex ocular rim (r=18.6mm) -> 30mm tube (r=13.0mm) -> 24mm front (r=12.6mm)
        "bore_profile": [
            (-0.175, 0.0186),
            (-0.072, 0.0182),
            (-0.044, 0.0132),
            (+0.095, 0.0130),
            (+0.118, 0.0126),
            (+0.175, 0.0126),
        ],
        "verify_radius_m": 0.0114,
        "max_tris": 5800,
    },
    {
        "id": "optic_sniper",
        "fwd_axis": "-Y",
        "up_axis": "+Z",
        "target_length_m": 0.315,
        "ref_keywords": ["cylinder112", "cylinder113", "cylinder114", "cylinder115"],
        "drop_keywords": ["cylinder112", "cylinder113", "cylinder114", "cylinder115"],
        # Sniper scope already has hollow thin-walled ocular & objective bells once Cylinder112..115 are removed;
        # keep bore cleanly inside its 30mm main tube (outer r~13.4mm) to clear internal bulkheads without touching walls
        "bore_profile": [
            (-0.180, 0.0108),
            (-0.075, 0.0108),
            (+0.075, 0.0106),
            (+0.180, 0.0108),
        ],
        "verify_radius_m": 0.0094,
        "max_tris": 5800,
    },
]


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def build_alignment_matrix(fwd_key, up_key):
    """Right-handed rotation matrix mapping raw fwd->+Y (glTF -Z) and raw up->+Z (glTF +Y)."""
    fwd = AXIS_VEC[fwd_key].normalized()
    up = AXIS_VEC[up_key].normalized()
    right = fwd.cross(up).normalized()
    up = right.cross(fwd).normalized()
    rot = Matrix((
        (right.x, right.y, right.z, 0.0),
        (fwd.x,   fwd.y,   fwd.z,   0.0),
        (up.x,    up.y,    up.z,    0.0),
        (0.0,     0.0,     0.0,     1.0),
    ))
    assert rot.determinant() > 0.99, f"Non-right-handed matrix det={rot.determinant()}"
    return rot


def bake_world_and_clear_parents(meshes):
    """Bake world transforms into mesh vertices and remove armature/empty hierarchies."""
    for obj in meshes:
        mw = obj.matrix_world.copy()
        for mod in list(obj.modifiers):
            if mod.type == "ARMATURE":
                obj.modifiers.remove(mod)
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(mw)
        obj.data.update()


def count_mesh_tris(mesh):
    return sum(max(1, len(p.vertices) - 2) for p in mesh.polygons)


def make_inner_bore_material():
    """Matte anti-reflective optical baffle black for surgical interior scope tube walls."""
    name = "MAT_Optic_InnerBore"
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    mat.blend_method = "OPAQUE"
    bsdf = next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (0.032, 0.034, 0.038, 1.0)
        bsdf.inputs["Metallic"].default_value = 0.14
        bsdf.inputs["Roughness"].default_value = 0.88
    return mat


def calibrate_optic_materials(meshes):
    """
    Ensure every optic body material is crisp opaque double-sided PBR without stray
    Sketchfab alpha-blend artifacts (e.g., housing sharing an atlas with deleted glass).
    """
    seen = set()
    for obj in meshes:
        for slot in obj.material_slots:
            mat = slot.material
            if not mat or mat.name in seen:
                continue
            seen.add(mat.name)
            mat.use_nodes = True
            mat.use_backface_culling = False
            mat.blend_method = "OPAQUE"
            nt = mat.node_tree
            bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if not bsdf:
                continue

            # Sever any alpha or transmission links on solid optic housing materials
            alpha_in = bsdf.inputs.get("Alpha")
            if alpha_in:
                for link in list(alpha_in.links):
                    nt.links.remove(link)
                alpha_in.default_value = 1.0

            trans_in = bsdf.inputs.get("Transmission Weight") or bsdf.inputs.get("Transmission")
            if trans_in:
                for link in list(trans_in.links):
                    nt.links.remove(link)
                trans_in.default_value = 0.0

            rough_in = bsdf.inputs.get("Roughness")
            metal_in = bsdf.inputs.get("Metallic")
            base_in = bsdf.inputs.get("Base Color")
            if rough_in and not rough_in.is_linked:
                rough_in.default_value = max(0.36, min(0.78, float(rough_in.default_value)))
            if metal_in and not metal_in.is_linked:
                metal_in.default_value = max(0.08, min(0.55, float(metal_in.default_value)))
            if base_in and not base_in.is_linked and mat.name != "MAT_Optic_InnerBore":
                r, g, b, a = base_in.default_value
                lum = 0.299 * r + 0.587 * g + 0.114 * b
                if lum < 0.12:
                    lift = 0.13 + lum * 0.60
                    base_in.default_value = (
                        max(r, lift * 0.96),
                        max(g, lift * 1.00),
                        max(b, lift * 1.06),
                        1.0,
                    )


def _ensure_outward_winding_and_normals(mesh):
    """
    Matches blender_weapon_surgery.py exact convention:
    Enforces outward-consistent triangle winding and fresh split/vertex normals on every shell.
    """
    # Clear stale custom split normals first so bmesh / join / boolean cannot leave mismatched loops
    if hasattr(mesh, "has_custom_normals") and mesh.has_custom_normals:
        bpy.ops.object.select_all(action="DESELECT")
        for o in bpy.data.objects:
            if o.data == mesh:
                o.select_set(True)
                bpy.context.view_layer.objects.active = o
                bpy.ops.mesh.customdata_custom_splitnormals_clear()
                break

    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00012)
    # Remove degenerate zero-area / duplicate-vert faces before normal calculation
    bmesh.ops.dissolve_degenerate(bm, dist=1e-6, edges=bm.edges)
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.faces.ensure_lookup_table()
    bm.normal_update()

    # For each connected closed shell, guarantee positive signed volume (outward winding)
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

    # Validate geometry integrity so glTF 2.0 exporter never drops invalid loops/polygons
    mesh.validate(verbose=False, clean_customdata=True)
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


def _interp_bore_radius(bore_profile, y):
    if y <= bore_profile[0][0]:
        return bore_profile[0][1]
    if y >= bore_profile[-1][0]:
        return bore_profile[-1][1]
    for i in range(len(bore_profile) - 1):
        y0, r0 = bore_profile[i]
        y1, r1 = bore_profile[i + 1]
        if y0 <= y <= y1:
            t = (y - y0) / max(y1 - y0, 1e-9)
            return r0 + (r1 - r0) * t
    return bore_profile[-1][1]


def surgical_hollow_scope_bore(body_obj, bore_z, bore_profile, length_m):
    """
    Carves a profiled multi-station circular optical cavity straight through an enclosed
    scope along the Blender +Y (glTF -Z) viewing axis at (X=0, Z=bore_z):
      1. Builds a watertight 24-segment lofted revolution solid following the real ocular,
         central main tube, and flared objective contour (leaving thin realistic metallic rims
         with ZERO flat grey ocular/objective lens donuts!)
      2. Applies BOOLEAN DIFFERENCE (EXACT, hole-tolerant) assigning MAT_Optic_InnerBore
      3. Sweeps & removes any leftover non-manifold end-cap / internal baffle faces inside the profile
      4. Iteratively removes any remaining stray faces hit by dense central sightline rays
    """
    inner_mat = make_inner_bore_material()
    if inner_mat.name not in [s.material.name for s in body_obj.material_slots if s.material]:
        body_obj.data.materials.append(inner_mat)

    n_seg = 24
    cutter_mesh = bpy.data.meshes.new("BoreCutterMesh")
    cutter_obj = bpy.data.objects.new("BoreCutter", cutter_mesh)
    bpy.context.collection.objects.link(cutter_obj)
    bm_c = bmesh.new()
    rings = []
    for y_st, r_st in bore_profile:
        ring = []
        for k in range(n_seg):
            ang = (2.0 * math.pi * k) / float(n_seg)
            pt = Vector((math.cos(ang) * r_st, y_st, bore_z + math.sin(ang) * r_st))
            ring.append(bm_c.verts.new(pt))
        rings.append(ring)

    for si in range(len(rings) - 1):
        r0 = rings[si]
        r1 = rings[si + 1]
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            f = bm_c.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = True

    bm_c.faces.new(list(reversed(rings[0])))
    bm_c.faces.new(list(rings[-1]))
    bmesh.ops.recalc_face_normals(bm_c, faces=bm_c.faces)
    bm_c.to_mesh(cutter_mesh)
    bm_c.free()
    cutter_mesh.materials.append(inner_mat)
    cutter_mesh.update()

    # Apply BOOLEAN DIFFERENCE (EXACT solver handles multi-island & overlapping Sketchfab shells cleanly)
    bpy.ops.object.select_all(action="DESELECT")
    body_obj.select_set(True)
    bpy.context.view_layer.objects.active = body_obj
    mod = body_obj.modifiers.new(name="SurgicalBoreCut", type="BOOLEAN")
    mod.operation = "DIFFERENCE"
    mod.solver = "EXACT"
    mod.use_self = False
    mod.use_hole_tolerant = True
    mod.object = cutter_obj
    bpy.ops.object.modifier_apply(modifier=mod.name)

    bpy.data.objects.remove(cutter_obj, do_unlink=True)
    bpy.data.meshes.remove(cutter_mesh, do_unlink=True)

    # Secondary bmesh sweep: delete any leftover thin/non-manifold baffle/cap faces strictly inside the cavity profile
    bm = bmesh.new()
    bm.from_mesh(body_obj.data)
    bm.normal_update()
    del_faces = []
    for f in bm.faces:
        c = f.calc_center_median()
        r_local = _interp_bore_radius(bore_profile, c.y)
        rc = math.hypot(c.x, c.z - bore_z)
        max_vr = max(math.hypot(v.co.x, v.co.z - bore_z) for v in f.verts)
        if rc < r_local * 0.96 and (max_vr < r_local * 1.04 or abs(f.normal.y) > 0.42):
            del_faces.append(f)
    if del_faces:
        bmesh.ops.delete(bm, geom=del_faces, context="FACES")
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(body_obj.data)
    bm.free()
    body_obj.data.update()

    # Tertiary ray-sweep cleanup across minimum neck radius so central through-bore is 100% unobstructed
    min_bore_r = min(r for _, r in bore_profile)
    for _pass in range(4):
        bpy.context.view_layer.update()
        depsgraph = bpy.context.evaluated_depsgraph_get()
        hit_poly_indices = set()
        ray_offsets = [(0.0, 0.0)]
        for frac in (0.35, 0.72, 0.90):
            for k in range(16):
                ang = (2.0 * math.pi * k) / 16.0
                ray_offsets.append((math.cos(ang) * min_bore_r * frac, math.sin(ang) * min_bore_r * frac))

        for ox, oz in ray_offsets:
            cur_o = Vector((ox, -length_m * 0.75, bore_z + oz))
            direction = Vector((0.0, 1.0, 0.0))
            for _step in range(12):
                ok, loc, norm, idx, obj, _mat = bpy.context.scene.ray_cast(depsgraph, cur_o, direction)
                if not ok:
                    break
                if obj == body_obj:
                    hit_poly_indices.add(idx)
                cur_o = loc + direction * 0.0003

        if not hit_poly_indices:
            break
        bm2 = bmesh.new()
        bm2.from_mesh(body_obj.data)
        bm2.faces.ensure_lookup_table()
        to_del = [bm2.faces[i] for i in hit_poly_indices if i < len(bm2.faces)]
        if to_del:
            bmesh.ops.delete(bm2, geom=to_del, context="FACES")
            loose = [v for v in bm2.verts if not v.link_faces]
            if loose:
                bmesh.ops.delete(bm2, geom=loose, context="VERTS")
            bm2.to_mesh(body_obj.data)
        bm2.free()
        body_obj.data.update()


def verify_clear_sightline(bore_z, verify_radius, length_m):
    """
    Casts 37 rays (center + 2 concentric rings up to verify_radius) straight through the optic
    along Blender +Y (glTF -Z) and returns (clear_count, total_count, blocking_details).
    """
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    ray_offsets = [(0.0, 0.0)]
    for frac in (0.45, 0.90):
        for k in range(18):
            ang = (2.0 * math.pi * k) / 18.0
            ray_offsets.append((math.cos(ang) * verify_radius * frac, math.sin(ang) * verify_radius * frac))

    clear = 0
    blocked = []
    for ox, oz in ray_offsets:
        origin = Vector((ox, -length_m * 0.85, bore_z + oz))
        direction = Vector((0.0, 1.0, 0.0))
        ok, loc, norm, idx, obj, _mat = bpy.context.scene.ray_cast(depsgraph, origin, direction)
        if not ok:
            clear += 1
        else:
            blocked.append((round(ox, 4), round(oz, 4), obj.name, round(loc.y, 4)))
    return clear, len(ray_offsets), blocked


def clean_and_decimate(obj, max_tris=5800):
    """Triangulate-aware decimation keeping sharp 42 deg creases and clean outward winding."""
    _ensure_outward_winding_and_normals(obj.data)
    cur_tris = count_mesh_tris(obj.data)
    if cur_tris > max_tris:
        ratio = max(0.32, (max_tris * 0.95) / float(cur_tris))
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        mod = obj.modifiers.new(name="OpticDecimate", type="DECIMATE")
        mod.ratio = ratio
        bpy.ops.object.modifier_apply(modifier=mod.name)
        _ensure_outward_winding_and_normals(obj.data)

    # Triangulate cleanly so reported triCount == exported GLB triCount
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    _ensure_outward_winding_and_normals(obj.data)


def prune_unused_materials(obj):
    """Drop unused material slots and enforce <= 3 materials per optic."""
    used_indices = {p.material_index for p in obj.data.polygons}
    # Rebuild material slot list keeping only used slots
    old_mats = [s.material for s in obj.material_slots]
    remap = {}
    new_mats = []
    for idx in sorted(used_indices):
        if idx < len(old_mats) and old_mats[idx] is not None:
            remap[idx] = len(new_mats)
            new_mats.append(old_mats[idx])
    for p in obj.data.polygons:
        if p.material_index in remap:
            p.material_index = remap[p.material_index]
    obj.data.materials.clear()
    for m in new_mats:
        obj.data.materials.append(m)


def process_optic(spec):
    oid = spec["id"]
    target_len = float(spec["target_length_m"])
    raw_dir = os.path.join(RAW_OPTICS_DIR, oid)
    meta_path = os.path.join(raw_dir, "meta.json")
    with open(meta_path, "r", encoding="utf-8") as f:
        meta = json.load(f)
    raw_glb = os.path.join(raw_dir, meta.get("rawFile", "raw.glb"))
    if not os.path.exists(raw_glb):
        raw_glb = os.path.join(raw_dir, "raw.glb")

    out_glb = os.path.join(EDITED_OPTICS_DIR, f"{oid}.glb")
    os.makedirs(os.path.dirname(out_glb), exist_ok=True)

    clear_scene()
    bpy.ops.import_scene.gltf(filepath=raw_glb)
    bpy.context.view_layer.update()

    # 1. Strip any Blender glTF bone widget icospheres
    for o in list(bpy.data.objects):
        if o.type == "MESH" and "icosphere" in o.name.lower():
            bpy.data.objects.remove(o, do_unlink=True)

    meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.vertices) > 0]
    raw_tris = sum(count_mesh_tris(o.data) for o in meshes)

    # 2. Bake world transforms and drop raw armature/empty hierarchies
    bake_world_and_clear_parents(meshes)
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            bpy.data.objects.remove(o, do_unlink=True)

    # 3. Rotate deterministically into canonical Blender optic space (+Y forward/obj, +Z up, +X right)
    rot = build_alignment_matrix(spec["fwd_axis"], spec["up_axis"])
    for o in meshes:
        o.data.transform(rot)
        o.data.update()

    # Separate body meshes from lens/reticle drop meshes (keep lens meshes momentarily to sample exact optical axis!)
    drop_kws = [k.lower() for k in spec["drop_keywords"]]
    ref_kws = [k.lower() for k in spec["ref_keywords"]]
    body_meshes = [o for o in meshes if not any(k in o.name.lower() for k in drop_kws)]
    drop_meshes = [o for o in meshes if any(k in o.name.lower() for k in drop_kws)]

    # 4. Normalize metric length strictly from body meshes
    bv = [v.co.copy() for o in body_meshes for v in o.data.vertices]
    cur_len = max(v.y for v in bv) - min(v.y for v in bv)
    scale = target_len / max(cur_len, 1e-6)
    for o in meshes:
        o.data.transform(Matrix.Scale(scale, 4))
        o.data.update()

    # 5. Compute exact rail base (minZ == 0), length center (Y == 0), AND exact optical bore center (bore_x, bore_z)
    bv = [v.co.copy() for o in body_meshes for v in o.data.vertices]
    min_y, max_y = min(v.y for v in bv), max(v.y for v in bv)
    min_z = min(v.z for v in bv)
    cy = 0.5 * (min_y + max_y)

    # First seat minZ -> 0 and Y center -> 0 across ALL meshes (including ref meshes)
    pre_shift = Matrix.Translation(Vector((0.0, -cy, -min_z)))
    for o in meshes:
        o.data.transform(pre_shift)
        o.data.update()

    if ref_kws:
        ref_objs = [o for o in meshes if any(k in o.name.lower() for k in ref_kws)]
        rv = [v.co.copy() for o in ref_objs for v in o.data.vertices]
        bore_x = 0.5 * (min(v.x for v in rv) + max(v.x for v in rv))
        bore_z = 0.5 * (min(v.z for v in rv) + max(v.z for v in rv))
    else:
        # Derive exact optical bore center from front + rear circular scope rims (e.g., LPVO)
        bv = [v.co.copy() for o in body_meshes for v in o.data.vertices]
        front_v = [v for v in bv if v.y >= (target_len * 0.5 - 0.015)]
        rear_v = [v for v in bv if v.y <= (-target_len * 0.5 + 0.015)]
        fx = 0.5 * (min(v.x for v in front_v) + max(v.x for v in front_v))
        fz = 0.5 * (min(v.z for v in front_v) + max(v.z for v in front_v))
        rx = 0.5 * (min(v.x for v in rear_v) + max(v.x for v in rear_v))
        rz = 0.5 * (min(v.z for v in rear_v) + max(v.z for v in rear_v))
        bore_x = 0.5 * (fx + rx)
        bore_z = 0.5 * (fz + rz)

    # Center optical bore X -> 0.0000m (seats Picatinny rail + reticle dead-center on X=0!)
    x_shift = Matrix.Translation(Vector((-bore_x, 0.0, 0.0)))
    for o in meshes:
        o.data.transform(x_shift)
        o.data.update()

    # 6. Delete all glass / reticle / lens plug meshes permanently
    dropped_names = []
    for o in drop_meshes:
        dropped_names.append(o.name)
        bpy.data.objects.remove(o, do_unlink=True)

    # 7. Join all remaining optic body meshes into 1 clean draw-call mesh
    remaining = [o for o in body_meshes if o.name in bpy.data.objects and len(o.data.vertices) > 0]
    if len(remaining) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for o in remaining:
            o.select_set(True)
        bpy.context.view_layer.objects.active = remaining[0]
        bpy.ops.object.join()
        body_obj = bpy.context.view_layer.objects.active
    else:
        body_obj = remaining[0]
    body_obj.name = f"SM_{oid}"

    # 8. For enclosed tube scopes, perform profiled circular bore hollowing straight through the tube!
    if spec["bore_profile"] is not None:
        surgical_hollow_scope_bore(body_obj, bore_z, spec["bore_profile"], target_len)

    # 9. Clean, repair winding/normals, decimate <= max_tris, calibrate PBR materials
    clean_and_decimate(body_obj, max_tris=int(spec["max_tris"]))
    prune_unused_materials(body_obj)
    calibrate_optic_materials([body_obj])

    # Re-seat minZ strictly to 0.0000 after any decimation micro-drift & keep length centered
    final_v = [v.co.copy() for v in body_obj.data.vertices]
    f_min_z = min(v.z for v in final_v)
    f_min_y, f_max_y = min(v.y for v in final_v), max(v.y for v in final_v)
    post_cy = 0.5 * (f_min_y + f_max_y)
    if abs(f_min_z) > 1e-6 or abs(post_cy) > 1e-6:
        body_obj.data.transform(Matrix.Translation(Vector((0.0, -post_cy, -f_min_z))))
        body_obj.data.update()
        bore_z -= f_min_z

    # 10. Strict 37-ray sightline verification!
    clear_n, total_n, blocked = verify_clear_sightline(bore_z, float(spec["verify_radius_m"]), target_len)
    clear_pct = 100.0 * clear_n / max(1, total_n)
    if clear_n < total_n:
        raise RuntimeError(
            f"{oid}: ADS sightline NOT 100% clear! {clear_n}/{total_n} clear; blocked samples: {blocked[:6]}"
        )

    # 11. Measure final exact glTF coordinates (Blender X->glTF X, Blender Z->glTF Y, Blender -Y->glTF Z)
    fv = [v.co.copy() for v in body_obj.data.vertices]
    bx_min, bx_max = min(v.x for v in fv), max(v.x for v in fv)
    by_min, by_max = min(v.y for v in fv), max(v.y for v in fv)
    bz_min, bz_max = min(v.z for v in fv), max(v.z for v in fv)

    width_m = round(bx_max - bx_min, 5)
    height_m = round(bz_max - bz_min, 5)
    length_m = round(by_max - by_min, 5)
    optical_center_y = round(bore_z, 5)
    # glTF Z = -Blender Y: ocular (rear, Blender -Y) is +Z; objective (front, Blender +Y) is -Z
    ocular_z = round(-by_min, 5)
    objective_z = round(-by_max, 5)
    final_tris = count_mesh_tris(body_obj.data)
    mat_count = len([s for s in body_obj.material_slots if s.material])

    assert final_tris <= 6500, f"{oid}: tri count {final_tris} exceeds 6,500 budget!"
    assert mat_count <= 3, f"{oid}: material count {mat_count} exceeds 3 budget!"
    assert abs(bz_min) < 1e-4, f"{oid}: rail base minY={bz_min} not seated at 0!"
    assert abs(length_m - target_len) < 0.003, (
        f"{oid}: length {length_m:.4f}m drifted from target {target_len:.4f}m (outer tube clipped!)"
    )

    body_obj.data.name = f"SM_{oid}_Mesh"
    body_obj.data.validate(verbose=False, clean_customdata=True)
    body_obj.data.update()

    # 12. Export GLB with canonical Y-up right-handed glTF export
    bpy.ops.export_scene.gltf(
        filepath=out_glb,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    assert os.path.exists(out_glb) and os.path.getsize(out_glb) > 8192, (
        f"{oid}: exported GLB is missing or unexpectedly empty ({os.path.getsize(out_glb) if os.path.exists(out_glb) else 0} bytes)!"
    )

    print(
        f"[OPTIC SURGERY OK] {oid:14s} | tris={raw_tris:5d}->{final_tris:4d} | mats={mat_count} "
        f"| WxHxL=({width_m:.4f},{height_m:.4f},{length_m:.4f})m | optCenterY={optical_center_y:.4f}m "
        f"| ocularZ={ocular_z:+.4f}m objZ={objective_z:+.4f}m | ADS_clear={clear_n}/{total_n} ({clear_pct:.0f}%)"
    )

    return {
        "id": oid,
        "glbRel": f"optics/{oid}.glb",
        "uid": meta["uid"],
        "title": meta["title"],
        "author": meta["author"],
        "url": meta["viewerUrl"],
        "license": meta["licenseLabel"],
        "licenseSlug": meta["licenseSlug"],
        "rawTris": raw_tris,
        "triCount": final_tris,
        "materialCount": mat_count,
        "boundsM": [width_m, height_m, length_m],
        "minY": round(bz_min, 6),
        "opticalCenterY": optical_center_y,
        "ocularZ": ocular_z,
        "objectiveZ": objective_z,
        "droppedLensMeshes": dropped_names,
        "surgicalBoreMinRadiusM": min(r for _, r in spec["bore_profile"]) if spec["bore_profile"] else None,
        "sightlineClearRays": f"{clear_n}/{total_n}",
    }


def main():
    only_ids = None
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        if args:
            only_ids = set(args)

    report = {}
    if os.path.exists(REPORT_PATH):
        with open(REPORT_PATH, "r", encoding="utf-8") as f:
            report = json.load(f)

    for spec in OPTIC_SPECS:
        if only_ids is not None and spec["id"] not in only_ids:
            continue
        report[spec["id"]] = process_optic(spec)

    os.makedirs(EDITED_OPTICS_DIR, exist_ok=True)
    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"\nOptic surgery complete. Report saved to {REPORT_PATH}")


if __name__ == "__main__":
    main()
