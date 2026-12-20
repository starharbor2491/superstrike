"""
Blender 4.0 CLI inspection utility: scans every raw Sketchfab GLB in assets_raw/
and outputs exact bounding box dimensions, mesh object names, material counts,
armatures, bone lists, and animation actions to assets_raw/inspection_report.json.
"""
import bpy
import json
import os
import sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CATALOG_PATH = os.path.join(ROOT, "scripts", "assets", "catalog.json")
RAW_DIR = os.path.join(ROOT, "assets_raw")
REPORT_PATH = os.path.join(RAW_DIR, "inspection_report.json")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def world_bbox(mesh_objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    found = False
    for obj in mesh_objs:
        if obj.type != "MESH" or not obj.data or len(obj.data.vertices) == 0:
            continue
        found = True
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x)
            mins.y = min(mins.y, wc.y)
            mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x)
            maxs.y = max(maxs.y, wc.y)
            maxs.z = max(maxs.z, wc.z)
    if not found:
        return None
    size = maxs - mins
    return {
        "min": [round(mins.x, 4), round(mins.y, 4), round(mins.z, 4)],
        "max": [round(maxs.x, 4), round(maxs.y, 4), round(maxs.z, 4)],
        "size": [round(size.x, 4), round(size.y, 4), round(size.z, 4)],
    }


def main():
    with open(CATALOG_PATH, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    report = {}
    for asset in catalog["assets"]:
        aid = asset["id"]
        cat = asset["category"]
        glb_path = os.path.join(RAW_DIR, cat, aid, "raw.glb")
        if not os.path.exists(glb_path):
            report[aid] = {"error": "missing raw.glb"}
            continue

        clear_scene()
        bpy.ops.import_scene.gltf(filepath=glb_path)
        bpy.context.view_layer.update()

        meshes = [o for o in bpy.data.objects if o.type == "MESH"]
        armatures = [o for o in bpy.data.objects if o.type == "ARMATURE"]
        tris = sum(len(o.data.polygons) for o in meshes)
        mesh_names = [o.name for o in meshes[:40]]
        mat_names = [m.name for m in bpy.data.materials]
        bone_names = []
        if armatures:
            bone_names = [b.name for b in armatures[0].data.bones]
        actions = [a.name for a in bpy.data.actions]

        report[aid] = {
            "category": cat,
            "meshCount": len(meshes),
            "polyCount": tris,
            "materialCount": len(bpy.data.materials),
            "imageCount": len(bpy.data.images),
            "bbox": world_bbox(meshes),
            "meshNames": mesh_names,
            "materialNames": mat_names[:20],
            "armatureCount": len(armatures),
            "boneCount": len(bone_names),
            "boneNames": bone_names[:65],
            "actions": actions,
        }
        print(
            f"[INSPECT] {aid:20s} meshes={len(meshes):2d} polys={tris:6d} mats={len(bpy.data.materials):2d} "
            f"bones={len(bone_names):2d} anims={len(actions):2d} size={report[aid]['bbox']['size'] if report[aid]['bbox'] else None}"
        )

    with open(REPORT_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"Wrote {REPORT_PATH}")


if __name__ == "__main__":
    main()
