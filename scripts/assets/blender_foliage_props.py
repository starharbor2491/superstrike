"""
SUPERSTRIKE — Blender 4.0 Sculpted Exterior Foliage Asset Authoring
Generates production-grade organic PBR exterior vegetation GLBs (Thin-Instanced at runtime,
eliminating all primitive stacked-cone trees and flat green CreateBox hedges):
  1. assets_edited/props/prop_pine_tree.glb       (Temperate Douglas Fir / Pine for Suburban Compound)
  2. assets_edited/props/prop_pine_tree_snow.glb  (Snow-dusted Alpine Fir for Mountain Chalet)
  3. assets_edited/props/prop_hedge_bush.glb      (Sculpted organic multi-lobe Boxwood shrub with alpha leaf cards)

Each asset exports a clean `*_LOD0` mesh hierarchy compatible with `CqbMapBuilder` Thin Instances,
with real 512x512 alpha-cutout BaseColor + Normal maps (packed for Meshopt + WebP optimization).
"""
import bpy
import bmesh
import math
import os
import random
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


def make_bark_material(name):
    """512x512 deeply fissured pine/cedar bark BaseColor + Normal map."""
    w, h = 512, 512
    xs = np.arange(w, dtype=np.float32)
    ys = np.arange(h, dtype=np.float32)
    xx, yy = np.meshgrid(xs, ys)
    rng = np.random.default_rng(701)
    noise = rng.uniform(-1.0, 1.0, (h, w)).astype(np.float32)

    # Vertical furrowed bark ridges with gnarly horizontal crack interruptions
    warp = np.sin(yy * 0.035 + np.sin(xx * 0.05) * 1.6) * 5.0
    ridge = np.sin((xx + warp) * 0.24) * 0.5 + np.sin((xx + warp * 0.6) * 0.58) * 0.35
    cracks = (np.sin(yy * 0.17 + np.cos(xx * 0.08) * 2.0) < -0.78).astype(np.float32) * -0.45
    h_field = ridge * 0.45 + cracks * 0.35 + noise * 0.14

    base = np.ones((h, w, 4), dtype=np.float32)
    t = np.clip(0.5 + h_field * 0.65, 0.0, 1.0)
    # Dark weathered brown-grey cedar bark (#2f2219 -> #5c4433)
    base[:, :, 0] = 0.045 + t * 0.145
    base[:, :, 1] = 0.032 + t * 0.095
    base[:, :, 2] = 0.022 + t * 0.062

    dx = np.roll(h_field, -1, axis=1) - np.roll(h_field, 1, axis=1)
    dy = np.roll(h_field, -1, axis=0) - np.roll(h_field, 1, axis=0)
    nx, ny, nz = -dx * 2.8, -dy * 2.8, np.ones_like(h_field)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    norm = np.ones((h, w, 4), dtype=np.float32)
    norm[:, :, 0] = np.clip(nx * inv_l * 0.5 + 0.5, 0.0, 1.0)
    norm[:, :, 1] = np.clip(ny * inv_l * 0.5 + 0.5, 0.0, 1.0)
    norm[:, :, 2] = np.clip(nz * inv_l * 0.5 + 0.5, 0.5, 1.0)

    base_img = pack_rgba_image(f"TEX_{name}_Base", base, "sRGB", has_alpha=False)
    norm_img = pack_rgba_image(f"TEX_{name}_Norm", norm, "Non-Color", has_alpha=False)

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bt = nt.nodes.new("ShaderNodeTexImage")
    bt.image = base_img
    nt.links.new(bt.outputs["Color"], bsdf.inputs["Base Color"])
    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = norm_img
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.9
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.92
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def make_pine_bough_material(name, snow_dusted=False):
    """
    512x512 RGBA alpha-cutout evergreen pine bough fan texture + Normal map!
    Renders a branching woody twig radiating 140+ sharp conifer needle clusters so
    crossed drooping bough cards form realistic feathery pine silhouettes against sky.
    """
    w, h = 512, 512
    rgba = np.zeros((h, w, 4), dtype=np.float32)
    height = np.zeros((h, w), dtype=np.float32)

    rng = random.Random(2026 if not snow_dusted else 3036)

    def draw_segment(x0, y0, x1, y1, radius, col, hval):
        steps = max(2, int(math.hypot(x1 - x0, y1 - y0) * 1.4))
        for s in range(steps + 1):
            t = s / float(steps)
            cx = int(round(x0 + (x1 - x0) * t))
            cy = int(round(y0 + (y1 - y0) * t))
            r = max(1, int(round(radius * (1.0 - 0.35 * t))))
            y_lo = max(0, cy - r)
            y_hi = min(h, cy + r + 1)
            x_lo = max(0, cx - r)
            x_hi = min(w, cx + r + 1)
            if y_lo >= y_hi or x_lo >= x_hi:
                continue
            yy, xx = np.ogrid[y_lo:y_hi, x_lo:x_hi]
            mask = (xx - cx) ** 2 + (yy - cy) ** 2 <= r * r
            rgba[y_lo:y_hi, x_lo:x_hi, 0][mask] = col[0]
            rgba[y_lo:y_hi, x_lo:x_hi, 1][mask] = col[1]
            rgba[y_lo:y_hi, x_lo:x_hi, 2][mask] = col[2]
            rgba[y_lo:y_hi, x_lo:x_hi, 3][mask] = 1.0
            height[y_lo:y_hi, x_lo:x_hi][mask] = hval

    # Central woody stem + 5 lateral woody twigs fanning upward (y=12 -> y=470)
    branches = [
        (256, 14, 256, 468, 6.0),
        (256, 105, 118, 252, 4.2),
        (256, 118, 396, 260, 4.2),
        (256, 205, 92, 368, 3.8),
        (256, 215, 422, 376, 3.8),
        (256, 310, 145, 442, 3.2),
        (256, 316, 368, 446, 3.2),
    ]
    for bx0, by0, bx1, by1, br in branches:
        draw_segment(bx0, by0, bx1, by1, br, (0.095, 0.068, 0.044), 0.35)

    # Dense feathered conifer needle sprays sprouting off every woody branch
    for bx0, by0, bx1, by1, _ in branches:
        blen = math.hypot(bx1 - bx0, by1 - by0)
        b_ang = math.atan2(by1 - by0, bx1 - bx0)
        n_needles = int(blen * 0.42)
        for i in range(n_needles):
            t = 0.08 + 0.90 * (i / max(1.0, float(n_needles)))
            px = bx0 + (bx1 - bx0) * t
            py = by0 + (by1 - by0) * t
            for side in (-1.0, 1.0):
                spread = side * rng.uniform(0.45, 1.08) + rng.uniform(-0.15, 0.15)
                ang = b_ang + spread
                nlen = rng.uniform(28.0, 62.0) * (1.05 - 0.38 * t)
                nx = px + math.cos(ang) * nlen
                ny = py + math.sin(ang) * nlen
                # Natural depth variation: darker inner needles, richer sunlit olive-pine outer tips
                bright = 0.65 + 0.55 * t + rng.uniform(-0.14, 0.16)
                if snow_dusted and t > 0.52 and rng.random() < 0.44:
                    col = (
                        min(0.88, 0.68 + rng.uniform(0.0, 0.12)),
                        min(0.91, 0.72 + rng.uniform(0.0, 0.12)),
                        min(0.95, 0.76 + rng.uniform(0.0, 0.12)),
                    )
                    hv = 0.92
                else:
                    col = (
                        max(0.025, min(0.18, 0.052 * bright)),
                        max(0.055, min(0.30, 0.118 * bright)),
                        max(0.025, min(0.14, 0.048 * bright)),
                    )
                    hv = 0.55 + 0.35 * t
                draw_segment(px, py, nx, ny, rng.uniform(3.2, 5.2), col, hv)

    # Normal map from needle silhouette depth
    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    nx, ny, nz = -dx * 2.0, -dy * 2.0, np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    norm = np.ones((h, w, 4), dtype=np.float32)
    norm[:, :, 0] = np.clip(nx * inv_l * 0.5 + 0.5, 0.0, 1.0)
    norm[:, :, 1] = np.clip(ny * inv_l * 0.5 + 0.5, 0.0, 1.0)
    norm[:, :, 2] = np.clip(nz * inv_l * 0.5 + 0.5, 0.5, 1.0)

    base_img = pack_rgba_image(f"TEX_{name}_Base", rgba, "sRGB", has_alpha=True)
    norm_img = pack_rgba_image(f"TEX_{name}_Norm", norm, "Non-Color", has_alpha=False)

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.blend_method = "CLIP"
    mat.alpha_threshold = 0.42
    mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bt = nt.nodes.new("ShaderNodeTexImage")
    bt.image = base_img
    nt.links.new(bt.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bt.outputs["Alpha"], bsdf.inputs["Alpha"])

    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = norm_img
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.72
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.86
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def make_boxwood_leaf_material(name):
    """512x512 dappled glossy-matte boxwood hedge leaf cluster texture (with alpha edge sprigs) + Normal map."""
    w, h = 512, 512
    rgba = np.zeros((h, w, 4), dtype=np.float32)
    height = np.zeros((h, w), dtype=np.float32)

    rng = random.Random(909)
    # Dense organic cluster of 340 overlapping elliptical boxwood leaves with sunlit highlights & deep cavity shadows
    # Leaves sit inside radius 215px around center (256, 256) so edges form crisp individual protruding leaf silhouettes!
    for i in range(380):
        rad = math.sqrt(rng.random()) * 214.0
        ang = rng.uniform(0.0, math.tau)
        cx = int(round(256 + math.cos(ang) * rad))
        cy = int(round(256 + math.sin(ang) * rad))
        rx = rng.uniform(14.0, 26.0)
        ry = rng.uniform(9.0, 16.0)
        rot = rng.uniform(0.0, math.pi)
        ca, sa = math.cos(rot), math.sin(rot)

        # Inner leaves slightly darker for lush natural self-occlusion; outer crown leaves catch warm sun
        depth = 0.42 + 0.58 * (i / 380.0)
        tint = rng.uniform(0.84, 1.18)
        col = (
            max(0.02, min(0.24, 0.068 * depth * tint)),
            max(0.04, min(0.36, 0.142 * depth * tint)),
            max(0.02, min(0.16, 0.048 * depth * tint)),
        )
        pad = int(max(rx, ry)) + 2
        y_lo = max(0, cy - pad)
        y_hi = min(h, cy + pad + 1)
        x_lo = max(0, cx - pad)
        x_hi = min(w, cx + pad + 1)
        yy, xx = np.ogrid[y_lo:y_hi, x_lo:x_hi]
        dx = xx - cx
        dy = yy - cy
        lx = dx * ca + dy * sa
        ly = -dx * sa + dy * ca
        dist = (lx / rx) ** 2 + (ly / ry) ** 2
        mask = dist <= 1.0
        # Subtle center leaf vein brightening
        vein = np.clip(1.0 - np.abs(ly) / (ry * 0.25), 0.0, 1.0) * 0.025
        rgba[y_lo:y_hi, x_lo:x_hi, 0][mask] = col[0] + vein[mask] * 0.8
        rgba[y_lo:y_hi, x_lo:x_hi, 1][mask] = col[1] + vein[mask] * 1.1
        rgba[y_lo:y_hi, x_lo:x_hi, 2][mask] = col[2] + vein[mask] * 0.5
        rgba[y_lo:y_hi, x_lo:x_hi, 3][mask] = 1.0
        height[y_lo:y_hi, x_lo:x_hi][mask] = 0.35 + 0.65 * (1.0 - np.sqrt(np.clip(dist[mask], 0.0, 1.0))) * depth

    dx = np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)
    dy = np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)
    nx, ny, nz = -dx * 2.2, -dy * 2.2, np.ones_like(height)
    inv_l = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    norm = np.ones((h, w, 4), dtype=np.float32)
    norm[:, :, 0] = np.clip(nx * inv_l * 0.5 + 0.5, 0.0, 1.0)
    norm[:, :, 1] = np.clip(ny * inv_l * 0.5 + 0.5, 0.0, 1.0)
    norm[:, :, 2] = np.clip(nz * inv_l * 0.5 + 0.5, 0.5, 1.0)

    base_img = pack_rgba_image(f"TEX_{name}_Base", rgba, "sRGB", has_alpha=True)
    norm_img = pack_rgba_image(f"TEX_{name}_Norm", norm, "Non-Color", has_alpha=False)

    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.blend_method = "CLIP"
    mat.alpha_threshold = 0.42
    mat.use_backface_culling = False
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bt = nt.nodes.new("ShaderNodeTexImage")
    bt.image = base_img
    nt.links.new(bt.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(bt.outputs["Alpha"], bsdf.inputs["Alpha"])

    ntex = nt.nodes.new("ShaderNodeTexImage")
    ntex.image = norm_img
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.85
    nt.links.new(ntex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.78
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def build_organic_pine_tree(filename, snow_dusted=False):
    """
    Sculpts a realistic 6.0m conifer pine tree (origin at ground base Z=0 in Blender -> Y=0 in glTF):
      - Crooked multi-ring tapered bark trunk with root flare + visible woody branch limbs
      - 88 drooping, organically curved, crossed alpha-cutout pine bough fronds across 13 spiral whorls
      - ZERO geometric cones!
    """
    clear_scene()
    bark_mat = make_bark_material("MAT_PineBark")
    bough_mat = make_pine_bough_material("MAT_PineNeedles", snow_dusted=snow_dusted)

    # 1. Organic curved bark trunk + structural primary branches (mesh 1: opaque bark)
    trunk_mesh = bpy.data.meshes.new("SM_PineTrunk_LOD0")
    trunk_obj = bpy.data.objects.new("SM_PineTrunk_LOD0", trunk_mesh)
    bpy.context.collection.objects.link(trunk_obj)
    trunk_obj.data.materials.append(bark_mat)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rng = random.Random(440 if not snow_dusted else 550)

    # 9-ring crooked tapered trunk with root flare (Z: -0.08m to 5.45m)
    stations = [
        (-0.08, 0.00, 0.00, 0.25),
        (0.28,  0.01, -0.01, 0.19),
        (0.95,  0.03, -0.02, 0.16),
        (1.85,  0.05, 0.01,  0.14),
        (2.75,  0.02, 0.04,  0.12),
        (3.65, -0.02, 0.03,  0.095),
        (4.50, -0.03, 0.00,  0.068),
        (5.25, -0.01, -0.02, 0.038),
        (5.78,  0.00, 0.00,  0.012),
    ]
    n_seg = 10
    rings = []
    for si, (z, ox, oy, rad) in enumerate(stations):
        ring = []
        for k in range(n_seg):
            ang = (math.tau * k) / n_seg
            flare = 1.0 + (0.20 * math.sin(ang * 4.0) if si == 0 else 0.05 * math.sin(ang * 3.0 + si))
            pt = Vector((ox + math.cos(ang) * rad * flare, oy + math.sin(ang) * rad * flare, z))
            ring.append(bm.verts.new(pt))
        rings.append((ring, z * 0.45))

    for si in range(len(rings) - 1):
        r0, v0 = rings[si]
        r1, v1 = rings[si + 1]
        for k in range(n_seg):
            kn = (k + 1) % n_seg
            f = bm.faces.new((r0[k], r0[kn], r1[kn], r1[k]))
            f.smooth = True
            u0, u1 = k / float(n_seg), (k + 1) / float(n_seg)
            for loop, uvp in zip(f.loops, [(u0, v0), (u1, v0), (u1, v1), (u0, v1)]):
                loop[uv].uv = uvp

    # Add 16 visible wooden structural bough limbs extending outward under the lower/mid whorls
    for wi in range(16):
        z = 1.35 + (wi / 16.0) * 3.1
        ang = wi * 2.39996 + rng.uniform(-0.18, 0.18)
        t_h = (z - 1.35) / 3.4
        limb_len = (1.15 - 0.55 * t_h) * rng.uniform(0.85, 1.15)
        r_base = 0.048 * (1.0 - 0.5 * t_h)
        p0 = Vector((0.0, 0.0, z))
        p1 = Vector((math.cos(ang) * limb_len, math.sin(ang) * limb_len, z - 0.22))
        d = (p1 - p0).normalized()
        side = d.cross(Vector((0, 0, 1))).normalized()
        up_v = side.cross(d).normalized()
        base_r, tip_r = [], []
        for k in range(5):
            a = (math.tau * k) / 5.0
            base_r.append(bm.verts.new(p0 + side * math.cos(a) * r_base + up_v * math.sin(a) * r_base))
            tip_r.append(bm.verts.new(p1 + side * math.cos(a) * (r_base * 0.28) + up_v * math.sin(a) * (r_base * 0.28)))
        for k in range(5):
            kn = (k + 1) % 5
            f = bm.faces.new((base_r[k], base_r[kn], tip_r[kn], tip_r[k]))
            f.smooth = True
            for loop in f.loops:
                loop[uv].uv = (0.25, 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(trunk_mesh)
    bm.free()
    trunk_mesh.update()

    # 2. Organic curved drooping conifer bough fronds (mesh 2: alpha-cutout needles!)
    bough_mesh = bpy.data.meshes.new("SM_PineFoliage_LOD0")
    bough_obj = bpy.data.objects.new("SM_PineFoliage_LOD0", bough_mesh)
    bpy.context.collection.objects.link(bough_obj)
    bough_obj.data.materials.append(bough_mat)

    bm2 = bmesh.new()
    uv2 = bm2.loops.layers.uv.new("UVMap")

    def add_arched_bough_card(origin, yaw, pitch, roll, width, length, arch_drop):
        """Creates a 2x2 subdivided gently arched pine bough spray (zero flat cardboard planks!)."""
        rot = Euler((pitch, roll, yaw), "XYZ").to_matrix().to_4x4()
        grid = []
        for iy in range(3):
            v = iy / 2.0
            row = []
            for ix in range(3):
                u = ix / 2.0
                lx = (u - 0.5) * width * (1.0 - 0.22 * v)
                ly = v * length
                # Gentle natural bough droop + V-cup cross-section for 3D volume from every view angle
                lz = -arch_drop * (v * v) + abs(u - 0.5) * (-0.16 * width)
                pt = origin + (rot @ Vector((lx, ly, lz)))
                row.append(bm2.verts.new(pt))
            grid.append(row)
        for iy in range(2):
            for ix in range(2):
                v00 = grid[iy][ix]
                v10 = grid[iy][ix + 1]
                v11 = grid[iy + 1][ix + 1]
                v01 = grid[iy + 1][ix]
                f = bm2.faces.new((v00, v10, v11, v01))
                f.smooth = True
                u0, u1 = ix / 2.0, (ix + 1) / 2.0
                vv0, vv1 = iy / 2.0, (iy + 1) / 2.0
                for loop, uvp in zip(f.loops, [(u0, vv0), (u1, vv0), (u1, vv1), (u0, vv1)]):
                    loop[uv2].uv = uvp

    # 15 irregular spiral whorls from Z=1.25m up to Z=5.75m (dense natural conifer taper right to the apex!)
    num_whorls = 15
    for wi in range(num_whorls):
        frac = wi / float(num_whorls - 1)  # 0=bottom widest, 1=crown
        z_base = 1.26 + frac * 4.46
        # Smooth organic conifer taper right to the leader apex (zero bare neck gap!)
        profile = (1.0 - 0.84 * (frac ** 1.08)) * (0.92 + 0.14 * math.sin(wi * 1.9))
        fronds_in_whorl = max(5, int(round(9 - frac * 4)))
        for fi in range(fronds_in_whorl):
            yaw = (math.tau * fi) / fronds_in_whorl + wi * 0.73 + rng.uniform(-0.22, 0.22)
            # Lower boughs droop downward; upper crown boughs sweep gently upward into a pointed spire
            pitch = rng.uniform(-0.32, -0.08) if frac < 0.70 else rng.uniform(0.12, 0.56)
            roll = rng.uniform(-0.38, 0.38)
            flen = max(0.38, (1.72 * profile) * rng.uniform(0.86, 1.16))
            fwid = max(0.32, (1.18 * profile) * rng.uniform(0.88, 1.14))
            origin = Vector((
                math.cos(yaw) * 0.06,
                math.sin(yaw) * 0.06,
                z_base + rng.uniform(-0.10, 0.10),
            ))
            add_arched_bough_card(origin, yaw - math.pi * 0.5, pitch, roll, fwid, flen, flen * 0.20)
            # Add a tilted cross-spray card on lower/mid boughs for rich vertical fullness from low angles!
            if frac < 0.82 and (fi % 2 == 0):
                add_arched_bough_card(
                    origin + Vector((0, 0, 0.06)),
                    yaw - math.pi * 0.5 + rng.uniform(-0.22, 0.22),
                    pitch + 0.18,
                    roll + (0.68 if fi % 4 == 0 else -0.68),
                    fwid * 0.88,
                    flen * 0.88,
                    flen * 0.15,
                )

    # Compact tapered leader spire seamlessly seated into the top whorls (Z=5.30..6.02m, zero pom-pom!)
    for ci in range(4):
        yaw = (math.pi * ci) / 4.0 + 0.2
        add_arched_bough_card(Vector((0, 0, 5.26)), yaw, 1.38, rng.uniform(-0.14, 0.14), 0.42, 0.76, 0.04)

    bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
    bm2.to_mesh(bough_mesh)
    bm2.free()
    bough_mesh.update()

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    print(f"[FOLIAGE] Exported {filename}: trunk={len(trunk_mesh.polygons)} polys, foliage={len(bough_mesh.polygons)} polys")


def build_organic_hedge_bush(filename):
    """
    Sculpts a realistic organic multi-lobe trimmed Boxwood / Ornamental Hedge shrub (`1.0m W x 0.78m H x 0.75m D`,
    origin at bottom center Z=0) composed of an organic bumpy inner foliage core PLUS 68 protruding angled
    alpha-cutout leafy sprig cards breaking up the silhouette into real individual leaves!
    ZERO flat rectangular green boxes!
    """
    clear_scene()
    leaf_mat = make_boxwood_leaf_material("MAT_BoxwoodLeaves")

    mesh = bpy.data.meshes.new("SM_HedgeBush_LOD0")
    obj = bpy.data.objects.new("SM_HedgeBush_LOD0", mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(leaf_mat)

    bm = bmesh.new()
    uv = bm.loops.layers.uv.new("UVMap")
    rng = random.Random(777)

    # 1. Sculpted organic multi-lobe leafy bush inner core (6 overlapping organically displaced clusters)
    lobes = [
        (0.00, 0.00, 0.34, 0.44, 0.34, 0.34),
        (-0.28, 0.04, 0.30, 0.28, 0.28, 0.29),
        (0.28, -0.04, 0.31, 0.28, 0.28, 0.30),
        (-0.14, -0.10, 0.48, 0.26, 0.24, 0.24),
        (0.16, 0.08, 0.46, 0.27, 0.25, 0.25),
        (0.00, 0.00, 0.56, 0.26, 0.22, 0.20),
    ]
    for lx, ly, lz, rx, ry, rz in lobes:
        prev_faces = set(bm.faces)
        res = bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
        for v in res["verts"]:
            p = v.co
            bump = 1.0 + 0.14 * math.sin(p.x * 5.2 + lx * 8.0) * math.cos(p.y * 4.8 + lz * 6.0)
            v.co = Vector((lx + p.x * rx * bump, ly + p.y * ry * bump, max(0.02, lz + p.z * rz * bump)))
        for f in bm.faces:
            if f not in prev_faces:
                f.smooth = True
                for loop in f.loops:
                    co = loop.vert.co
                    # Map inner core strictly inside opaque central leaf region [0.22..0.78]
                    u = 0.22 + ((co.x * 0.9 + co.y * 0.7 + 0.5) % 0.54)
                    v_c = 0.22 + ((co.z * 1.1 + co.x * 0.4) % 0.54)
                    loop[uv].uv = (u, v_c)

    # 2. 72 protruding alpha-cutout leafy sprig cards bursting organically around the crown & flanks
    for i in range(72):
        # Uniform distribution over upper ellipsoid shell
        phi = math.acos(1.0 - 1.75 * ((i + 0.5) / 72.0))  # upper 88% of sphere
        theta = i * 2.399963 + rng.uniform(-0.12, 0.12)
        sx = math.sin(phi) * math.cos(theta)
        sy = math.sin(phi) * math.sin(theta)
        sz = math.cos(phi)
        center = Vector((
            sx * 0.48 * rng.uniform(0.88, 1.08),
            sy * 0.36 * rng.uniform(0.88, 1.08),
            max(0.14, 0.34 + sz * 0.36 * rng.uniform(0.88, 1.10)),
        ))
        card_sz = rng.uniform(0.24, 0.36)
        rot = Euler((rng.uniform(-1.1, 1.1), rng.uniform(-1.1, 1.1), rng.uniform(0.0, math.tau)), "XYZ").to_matrix().to_4x4()
        hsz = card_sz * 0.5
        v0 = bm.verts.new(center + (rot @ Vector((-hsz, -hsz, 0.0))))
        v1 = bm.verts.new(center + (rot @ Vector((hsz, -hsz, 0.0))))
        v2 = bm.verts.new(center + (rot @ Vector((hsz, hsz, 0.0))))
        v3 = bm.verts.new(center + (rot @ Vector((-hsz, hsz, 0.0))))
        f = bm.faces.new((v0, v1, v2, v3))
        f.smooth = True
        for loop, uvp in zip(f.loops, [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]):
            loop[uv].uv = uvp

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

    os.makedirs(OUT_DIR, exist_ok=True)
    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
        export_normals=True,
    )
    print(f"[FOLIAGE] Exported {filename}: {len(mesh.polygons)} polys")


if __name__ == "__main__":
    build_organic_pine_tree("prop_pine_tree.glb", snow_dusted=False)
    build_organic_pine_tree("prop_pine_tree_snow.glb", snow_dusted=True)
    build_organic_hedge_bush("prop_hedge_bush.glb")
