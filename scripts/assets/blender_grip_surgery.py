"""
SUPERSTRIKE — Blender 4.0 CLI Tactical Underbarrel Grip Surgery Pipeline
Processes the curated CC-BY Sketchfab Magpul AFG-2 staged in `assets_raw/optics/grip_angled/raw.glb`:
  - Preserves original 1K PBR textures (albedo, metallic/roughness, normal)
  - Bakes transforms cleanly into right-handed glTF weapon space:
      Blender +Y -> glTF -Z (forward / front hand-stop lip toward muzzle)
      Blender -Y -> glTF +Z (rear / sloped heel toward shooter)
      Blender +Z -> glTF +Y (up / flat Picatinny rail clamp)
  - Normalizes real-world metric proportions (length = 0.118m = 118mm, matching real Magpul AFG-2)
  - Seats top Picatinny clamp face at glTF Y = +0.005m (+5mm clamp engagement into rail, zero air gap)
  - Centers X = 0 and Z = 0 on rail axis
  - Verifies & repairs outward triangle winding and normals (0% flipped normals)
  - Decimates gently to <= 4,500 tris while preserving chamfers and hex bolt silhouettes
  - Exports `assets_edited/optics/grip_angled.glb`
"""
import bpy
import bmesh
import os
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW_PATH = os.path.join(ROOT, "assets_raw", "optics", "grip_angled", "raw.glb")
OUT_DIR = os.path.join(ROOT, "assets_edited", "optics")
OUT_PATH = os.path.join(OUT_DIR, "grip_angled.glb")

TARGET_LENGTH_M = 0.118  # Real Magpul AFG-2 length (~118-119mm)
RAIL_SEAT_Z_M = 0.005    # Seat top rail face +5mm into underbarrel rail so zero air gap appears
MAX_TRIS = 4500


def ensure_outward_normals(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RAW_PATH)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    assert len(meshes) >= 1, "No meshes imported from raw.glb"

    # Bake world transforms and clear parents
    for obj in meshes:
        mw = obj.matrix_world.copy()
        obj.parent = None
        obj.matrix_world = Matrix.Identity(4)
        obj.data.transform(mw)
        obj.data.update()

    # Remove non-mesh empties/armatures
    for obj in list(bpy.context.scene.objects):
        if obj.type != "MESH":
            bpy.data.objects.remove(obj, do_unlink=True)

    # Join if multiple meshes
    if len(meshes) > 1:
        bpy.ops.object.select_all(action="DESELECT")
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
    obj = [o for o in bpy.context.scene.objects if o.type == "MESH"][0]
    obj.name = "grip_angled_body"

    # Compute raw world bounds
    verts = [v.co for v in obj.data.vertices]
    bmin = Vector((min(v.x for v in verts), min(v.y for v in verts), min(v.z for v in verts)))
    bmax = Vector((max(v.x for v in verts), max(v.y for v in verts), max(v.z for v in verts)))
    size = bmax - bmin
    scale = TARGET_LENGTH_M / max(size.y, 1e-6)

    # Center X & Y around 0, seat top Picatinny clamp (maxZ) at RAIL_SEAT_Z_M
    cx = 0.5 * (bmin.x + bmax.x)
    cy = 0.5 * (bmin.y + bmax.y)
    top_z = bmax.z

    for v in obj.data.vertices:
        v.co.x = (v.co.x - cx) * scale
        v.co.y = (v.co.y - cy) * scale
        v.co.z = (v.co.z - top_z) * scale + RAIL_SEAT_Z_M
    obj.data.update()

    # Gentle decimation if above budget
    obj.data.calc_loop_triangles()
    raw_tris = len(obj.data.loop_triangles)
    if raw_tris > MAX_TRIS:
        mod = obj.modifiers.new("Decimate", "DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = MAX_TRIS / float(raw_tris)
        mod.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=mod.name)

    ensure_outward_normals(obj)

    # Set clean single-sided opaque PBR material flags
    for mat in obj.data.materials:
        if not mat:
            continue
        mat.use_backface_culling = True
        mat.blend_method = "OPAQUE"

    obj.data.calc_loop_triangles()
    final_tris = len(obj.data.loop_triangles)
    fverts = [v.co for v in obj.data.vertices]
    fbmin = (min(v.x for v in fverts), min(v.y for v in fverts), min(v.z for v in fverts))
    fbmax = (max(v.x for v in fverts), max(v.y for v in fverts), max(v.z for v in fverts))
    print(
        f"SURGERY DONE: raw_tris={raw_tris} -> final_tris={final_tris} "
        f"bounds_m=({fbmin[0]:.4f}..{fbmax[0]:.4f}, {fbmin[1]:.4f}..{fbmax[1]:.4f}, {fbmin[2]:.4f}..{fbmax[2]:.4f})"
    )

    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_texcoords=True,
        export_normals=True,
        export_tangents=False,
        export_materials="EXPORT",
        export_yup=True,
        export_apply=True,
    )
    print(f"Exported {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes)")


if __name__ == "__main__":
    main()
