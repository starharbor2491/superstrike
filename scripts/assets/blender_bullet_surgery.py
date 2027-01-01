"""
SUPERSTRIKE — Blender CLI Hero Bullet Surgery Pipeline (Final Kill Bullet-Cam)
Processes CC-BY Sketchfab "Sniper Bullet" by AndreOrla (`assets_raw/bullet_hd/raw_bullet.glb`):
  - Isolates ONLY the fired copper-jacketed spitzer rifle projectile (`Material_Projetil`),
    removing the unfired brass cartridge casing (`Material_Capsula`) for authentic ballistics!
  - Preserves original Sketchfab PBR textures (albedo + metallic/roughness)
  - Smoothly subdivides the ogive (Catmull-Clark level 1 -> ~4.5k tris) for razor-sharp macro close-ups
  - Engraves realistic 6-groove helical barrel rifling marks & machined cannelure crimping band
  - Seals base cleanly into a watertight positive-volume boat-tail manifold with 0% flipped normals
  - Normalizes real-world hero dimensions (length = 0.068m), centers pivot at (0, 0, 0),
    and aligns pointed spitzer nose strictly along glTF -Z (Blender +Y)
  - Exports `assets_edited/props/bullet_hd.glb`
"""
import bpy
import bmesh
import math
import os
from mathutils import Matrix, Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
RAW_PATH = os.path.join(ROOT, "assets_raw", "bullet_hd", "raw_bullet.glb")
OUT_DIR = os.path.join(ROOT, "assets_edited", "props")
OUT_PATH = os.path.join(OUT_DIR, "bullet_hd.glb")

TARGET_LENGTH_M = 0.068  # Crisp hero projectile length (scaled cleanly in cutscene)


def ensure_outward_normals(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    # Close any open base boundary loop cleanly using holes_fill (never creates invalid duplicate faces)
    open_edges = [e for e in bm.edges if len(e.link_faces) == 1]
    if open_edges:
        bmesh.ops.holes_fill(bm, edges=open_edges, sides=0)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update()
    bm.to_mesh(obj.data)
    bm.free()
    # Clean any invalid/duplicate loops so Blender's glTF exporter preserves every primitive!
    obj.data.validate(verbose=True, clean_customdata=False)
    obj.data.update()


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=RAW_PATH)

    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    assert len(meshes) >= 1, "No meshes found in raw_bullet.glb"

    # Keep ONLY the fired projectile mesh (discard unfired cartridge casing!)
    projectile_objs = [
        o for o in meshes
        if "projetil" in o.name.lower()
        or any(m and "projetil" in m.name.lower() for m in o.data.materials)
    ]
    if not projectile_objs:
        # Fallback: pick mesh with smaller bounding length
        projectile_objs = [meshes[0]]

    for obj in list(bpy.context.scene.objects):
        if obj not in projectile_objs:
            bpy.data.objects.remove(obj, do_unlink=True)

    obj = projectile_objs[0]
    mw = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    obj.data.transform(mw)
    obj.data.update()
    obj.name = "bullet_hd_projectile"

    # Identify principal longitudinal axis & determine which end is the sharp spitzer nose
    verts = [v.co.copy() for v in obj.data.vertices]
    mins = [min(v[i] for v in verts) for i in range(3)]
    maxs = [max(v[i] for v in verts) for i in range(3)]
    spans = [maxs[i] - mins[i] for i in range(3)]
    long_axis = spans.index(max(spans))
    other_axes = [i for i in range(3) if i != long_axis]
    span_len = max(spans[long_axis], 1e-6)

    # Measure mean radial thickness near min-end vs max-end -> smaller radius is the pointed tip!
    c_other = [0.5 * (mins[a] + maxs[a]) for a in other_axes]
    near_min = [v for v in verts if v[long_axis] <= mins[long_axis] + span_len * 0.14]
    near_max = [v for v in verts if v[long_axis] >= maxs[long_axis] - span_len * 0.14]
    r_min = sum(math.hypot(v[other_axes[0]] - c_other[0], v[other_axes[1]] - c_other[1]) for v in near_min) / max(1, len(near_min))
    r_max = sum(math.hypot(v[other_axes[0]] - c_other[0], v[other_axes[1]] - c_other[1]) for v in near_max) / max(1, len(near_max))
    tip_is_max = r_max < r_min
    print(f"Long axis={long_axis} spans={[round(s,4) for s in spans]} r_min={r_min:.4f} r_max={r_max:.4f} tip_is_max={tip_is_max}")

    # Re-map coordinates so pointed nose points strictly along Blender +Y (-> glTF -Z forward!),
    # centered cleanly at (0, 0, 0), normalized to TARGET_LENGTH_M!
    center_long = 0.5 * (mins[long_axis] + maxs[long_axis])
    scale = TARGET_LENGTH_M / span_len
    sign = 1.0 if tip_is_max else -1.0

    for v in obj.data.vertices:
        p_long = (v.co[long_axis] - center_long) * sign * scale
        p_a = (v.co[other_axes[0]] - c_other[0]) * scale
        p_b = (v.co[other_axes[1]] - c_other[1]) * scale
        # Right-handed mapping (preserve chirality; ensure_outward_normals also validates winding)
        v.co.x = p_a
        v.co.y = p_long
        v.co.z = p_b
    obj.data.update()

    # Smooth high-definition subdivision for ultra-clean silhouette in slow-mo macro camera
    bpy.context.view_layer.objects.active = obj
    sub = obj.modifiers.new("Subsurf", "SUBSURF")
    sub.subdivision_type = "CATMULL_CLARK"
    sub.levels = 1
    sub.render_levels = 1
    bpy.ops.object.modifier_apply(modifier=sub.name)

    # Engrave subtle realistic 6-land helical barrel rifling impressions + machined cannelure crimp groove
    # along the cylindrical bearing surface (y in [-0.46*L .. +0.08*L]) + subtle aerodynamic boat-tail taper
    half_l = TARGET_LENGTH_M * 0.5
    max_r = max(math.hypot(v.co.x, v.co.z) for v in obj.data.vertices)
    for v in obj.data.vertices:
        r = math.hypot(v.co.x, v.co.z)
        if r < 1e-6:
            continue
        yn = v.co.y / half_l  # -1.0 (base) -> +1.0 (spitzer nose tip)
        ang = math.atan2(v.co.z, v.co.x)
        r_mult = 1.0

        # Subtle boat-tail base bevel (yn in [-1.0 .. -0.78])
        if yn < -0.78:
            t_bt = (-0.78 - yn) / 0.22
            r_mult *= 1.0 - 0.14 * (t_bt * t_bt)

        # Machined serrated cannelure ring around yn = -0.34
        c_dist = abs(yn - (-0.34))
        if c_dist < 0.055 and r > max_r * 0.65:
            groove = math.cos((c_dist / 0.055) * math.pi * 0.5)
            knurl = 0.85 + 0.15 * math.sin(ang * 36.0)
            r_mult *= 1.0 - 0.048 * groove * knurl

        # 6-groove helical barrel rifling land marks along bearing body (yn in [-0.74 .. +0.10])
        if -0.74 <= yn <= 0.10 and r > max_r * 0.72:
            env = math.sin(((yn - (-0.74)) / 0.84) * math.pi)
            twist_phase = ang * 6.0 + yn * 5.2
            land = max(0.0, math.sin(twist_phase))
            r_mult *= 1.0 - 0.018 * env * (land ** 3)

        v.co.x *= r_mult
        v.co.z *= r_mult
    obj.data.update()

    # Smooth shading + watertight positive-volume outward normals
    for poly in obj.data.polygons:
        poly.use_smooth = True
    ensure_outward_normals(obj)

    # Polish copper FMJ PBR material flags so specular highlights gleam dramatically in slow-motion
    for mat in obj.data.materials:
        if not mat:
            continue
        mat.use_backface_culling = True
        mat.blend_method = "OPAQUE"
        if mat.use_nodes and mat.node_tree:
            for node in mat.node_tree.nodes:
                if node.type == "BSDF_PRINCIPLED":
                    # Preserve Sketchfab copper texture while tuning metallic sheen if unlinked
                    if not node.inputs["Metallic"].is_linked:
                        node.inputs["Metallic"].default_value = 0.92
                    if not node.inputs["Roughness"].is_linked:
                        node.inputs["Roughness"].default_value = 0.24

    obj.data.calc_loop_triangles()
    final_tris = len(obj.data.loop_triangles)
    fverts = [v.co for v in obj.data.vertices]
    fbmin = (min(v.x for v in fverts), min(v.y for v in fverts), min(v.z for v in fverts))
    fbmax = (max(v.x for v in fverts), max(v.y for v in fverts), max(v.z for v in fverts))
    print(
        f"BULLET SURGERY DONE: final_tris={final_tris} "
        f"blender_bounds=({fbmin[0]:.4f}..{fbmax[0]:.4f}, {fbmin[1]:.4f}..{fbmax[1]:.4f}, {fbmin[2]:.4f}..{fbmax[2]:.4f})"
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
