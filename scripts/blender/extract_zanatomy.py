#!/usr/bin/env python3
"""
Blender Headless Z-Anatomy Extractor for Human Atlas.

Usage:
  blender --background .local-sources/Z-Anatomy/Z-Anatomy/Startup.blend \
    --python scripts/blender/extract_zanatomy.py -- \
    --atlas public/models/atlas.json \
    --backlog data/audit/medical-upgrade-backlog.json \
    --inventory .local-sources/z-anatomy/inventory.json \
    --out-dir .local-sources/z-anatomy/extracted \
    [--targets scripts/blender/batch-2a-targets.json] \
    [--web-max-tris 3000] \
    [--export-glb]
"""

import argparse
import json
import math
import os
import re
import struct
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

ATTACHMENT_SUFFIX_RE = re.compile(r"(\.(i|j|t|ol|or|el|er|o\d+[lr]|e\d+[lr])|-txt)$", re.IGNORECASE)
MID_SAGITTAL_X = -0.000702


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1:]
    else:
        argv = []
    parser = argparse.ArgumentParser(description="Extract and align Z-Anatomy meshes for Human Atlas.")
    parser.add_argument("--atlas", default="public/models/atlas.json")
    parser.add_argument("--backlog", default="data/audit/medical-upgrade-backlog.json")
    parser.add_argument("--inventory", default=".local-sources/z-anatomy/inventory.json")
    parser.add_argument("--out-dir", default=".local-sources/z-anatomy/extracted")
    parser.add_argument("--targets", default=None, help="Optional JSON manifest listing target Z-Anatomy object names.")
    parser.add_argument("--web-max-tris", type=int, default=3000)
    parser.add_argument("--export-glb", action="store_true")
    parser.add_argument("--inventory-only", action="store_true")
    return parser.parse_args(argv)


def blender_to_yup(v):
    """Convert Z-Anatomy Blender Z-up (+X Left, -Y Anterior, +Z Up) to Three.js Y-up (+X Left, +Y Up, +Z Anterior)."""
    return Vector((v.x, v.z, -v.y))


def collect_collection_paths():
    paths = {}
    root = bpy.context.scene.collection

    def walk(col, prefix):
        cur = f"{prefix} / {col.name}" if prefix else col.name
        for obj in col.objects:
            paths.setdefault(obj.name, []).append(cur)
        for child in col.children:
            walk(child, cur)

    walk(root, "")
    return paths


def extract_fma_id(obj):
    for key in ("fma", "FMA", "fma_id", "FMA_ID", "conceptId"):
        if key in obj:
            val = str(obj[key]).strip()
            if val:
                return val if val.upper().startswith("FMA") else f"FMA{val}"
    match = re.search(r"\b(FMA\d+)\b", obj.name, re.IGNORECASE)
    return match.group(1).upper() if match else None


def world_bbox_yup(obj):
    pts = [blender_to_yup(obj.matrix_world @ Vector(corner)) for corner in obj.bound_box]
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    return [[min(xs), min(ys), min(zs)], [max(xs), max(ys), max(zs)]]


def build_inventory(col_paths):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    items = []
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        is_overlay = bool(ATTACHMENT_SUFFIX_RE.search(obj.name))
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        vert_count = len(mesh.vertices)
        tri_count = len(mesh.loop_triangles)
        eval_obj.to_mesh_clear()

        bbox = world_bbox_yup(obj)
        items.append({
            "name": obj.name,
            "isOverlay": is_overlay,
            "collections": col_paths.get(obj.name, []),
            "fmaId": extract_fma_id(obj),
            "modifiers": [m.type for m in obj.modifiers],
            "vertices": vert_count,
            "triangles": tri_count,
            "boundsYup": bbox,
        })
    items.sort(key=lambda x: x["name"])
    return items


def fit_similarity_umeyama(src_pts, dst_pts):
    """Exact 3D similarity transform (s, R, t) mapping src_pts -> dst_pts using Horn/Umeyama via numpy if available, else isotropic + centroid."""
    n = len(src_pts)
    if n < 3:
        raise ValueError("Need at least 3 landmark pairs for similarity alignment.")
    ms = sum(src_pts, Vector((0, 0, 0))) / n
    md = sum(dst_pts, Vector((0, 0, 0))) / n
    try:
        import numpy as np
        A = np.array([[p.x - ms.x, p.y - ms.y, p.z - ms.z] for p in src_pts], dtype=np.float64)
        B = np.array([[p.x - md.x, p.y - md.y, p.z - md.z] for p in dst_pts], dtype=np.float64)
        H = (A.T @ B) / n
        U, S, Vt = np.linalg.svd(H)
        D = np.eye(3)
        if np.linalg.det(U) * np.linalg.det(Vt) < 0:
            D[2, 2] = -1.0
        R_np = (U @ D @ Vt).T
        var_src = np.sum(A * A) / n
        scale = float(np.sum(S * np.diag(D)) / max(var_src, 1e-12))
        R = Matrix((
            (float(R_np[0, 0]), float(R_np[0, 1]), float(R_np[0, 2])),
            (float(R_np[1, 0]), float(R_np[1, 1]), float(R_np[1, 2])),
            (float(R_np[2, 0]), float(R_np[2, 1]), float(R_np[2, 2])),
        ))
        t = md - scale * (R @ ms)
    except ImportError:
        num = sum((p - ms).dot(q - md) for p, q in zip(src_pts, dst_pts))
        den = sum((p - ms).length_squared for p in src_pts)
        scale = num / max(den, 1e-12)
        R = Matrix.Identity(3)
        t = md - scale * ms

    sq_err = 0.0
    for p, q in zip(src_pts, dst_pts):
        mapped = scale * (R @ p) + t
        sq_err += (mapped - q).length_squared
    rmse_mm = math.sqrt(sq_err / n) * 1000.0
    return {"scale": scale, "R": R, "t": t, "rmseMm": rmse_mm}


def load_atlas_bone_centroids(atlas_path):
    with open(atlas_path, "r", encoding="utf-8") as f:
        atlas = json.load(f)
    models_dir = os.path.dirname(os.path.abspath(atlas_path))
    chunk_bufs = {}
    for ci, c in enumerate(atlas["chunks"]):
        p = os.path.join(models_dir, os.path.basename(c["url"]))
        with open(p, "rb") as bf:
            chunk_bufs[ci] = bf.read()

    def centroid_for_pattern(pat):
        re_pat = re.compile(pat, re.IGNORECASE)
        hits = [p for p in atlas["parts"] if p["system"] == "skeletal" and re_pat.search(p["name"])]
        if not hits:
            return None
        sx = sy = sz = 0.0
        n = 0
        for part in hits:
            buf = chunk_bufs[part["chunk"]]
            floats = struct.unpack_from(f"<{part['vertexCount'] * 3}f", buf, part["positions"])
            for i in range(0, len(floats), 3):
                sx += floats[i]
                sy += floats[i + 1]
                sz += floats[i + 2]
                n += 1
        return Vector((sx / n, sy / n, sz / n))

    return centroid_for_pattern


def compute_global_alignment(atlas_path):
    atlas_centroid = load_atlas_bone_centroids(atlas_path)
    anchors = [
        ("Femur.l", r"^Left femur$"),
        ("Femur.r", r"^Right femur$"),
        ("Hip bone.l", r"^Left hip bone$"),
        ("Hip bone.r", r"^Right hip bone$"),
        ("Body of sternum", r"^Body of sternum$"),
        ("Frontal bone", r"^Frontal bone$"),
        ("Occipital bone", r"^Occipital bone$"),
        ("Mandible", r"^Mandible$"),
        ("Sacrum", r"^Sacrum$"),
        ("Patella.l", r"^Left patella$"),
        ("Patella.r", r"^Right patella$"),
    ]
    src_pts, dst_pts, names = [], [], []
    for za_name, pat in anchors:
        obj = bpy.data.objects.get(za_name)
        ac = atlas_centroid(pat)
        if not obj or ac is None:
            continue
        verts = [blender_to_yup(obj.matrix_world @ v.co) for v in obj.data.vertices]
        zc = sum(verts, Vector((0, 0, 0))) / len(verts)
        src_pts.append(zc)
        dst_pts.append(ac)
        names.append(za_name)
    fit = fit_similarity_umeyama(src_pts, dst_pts)
    fit["anchors"] = names
    return fit


def export_object_lod(obj, transform, out_dir, max_tris, export_glb):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()

    # Duplicate into a temporary mesh object for safe decimation & normal recalculation
    tmp_mesh = mesh.copy()
    eval_obj.to_mesh_clear()

    bm = bmesh.new()
    bm.from_mesh(tmp_mesh)
    bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)
    for v in bm.verts:
        p = blender_to_yup(v.co)
        v.co = transform["scale"] * (transform["R"] @ p) + transform["t"]
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    bm.to_mesh(tmp_mesh)
    bm.free()

    safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "_", obj.name)
    os.makedirs(out_dir, exist_ok=True)

    # High-LOD GLB export
    if export_glb:
        high_obj = bpy.data.objects.new(f"HL_{safe_name}", tmp_mesh)
        bpy.context.scene.collection.objects.link(high_obj)
        bpy.ops.object.select_all(action="DESELECT")
        high_obj.select_set(True)
        bpy.context.view_layer.objects.active = high_obj
        glb_path = os.path.join(out_dir, f"{safe_name}.high.glb")
        bpy.ops.export_scene.gltf(
            filepath=glb_path,
            export_format="GLB",
            use_selection=True,
            export_yup=False,
            export_normals=True,
            export_apply=True,
        )
        bpy.data.objects.remove(high_obj, do_unlink=True)

    # Web LOD decimation if over triangle budget
    web_obj = bpy.data.objects.new(f"WL_{safe_name}", tmp_mesh.copy())
    bpy.context.scene.collection.objects.link(web_obj)
    tri_count = sum(max(0, len(p.vertices) - 2) for p in web_obj.data.polygons)
    if tri_count > max_tris and max_tris > 0:
        dec = web_obj.modifiers.new(name="WebLOD", type="DECIMATE")
        dec.ratio = max(0.05, min(1.0, max_tris / float(tri_count)))
        bpy.context.view_layer.objects.active = web_obj
        bpy.ops.object.modifier_apply(modifier=dec.name)

    web_mesh = web_obj.data
    web_mesh.calc_normals_split()
    web_mesh.calc_loop_triangles()

    positions = []
    normals = []
    indices = []
    for v in web_mesh.vertices:
        positions.extend([float(v.co.x), float(v.co.y), float(v.co.z)])
        normals.extend([float(v.normal.x), float(v.normal.y), float(v.normal.z)])
    for tri in web_mesh.loop_triangles:
        indices.extend([int(tri.vertices[0]), int(tri.vertices[1]), int(tri.vertices[2])])

    bin_path = os.path.join(out_dir, f"{safe_name}.web.bin")
    meta_path = os.path.join(out_dir, f"{safe_name}.web.json")
    with open(bin_path, "wb") as bf:
        bf.write(struct.pack(f"<{len(positions)}f", *positions))
        norm_off = bf.tell()
        bf.write(struct.pack(f"<{len(normals)}f", *normals))
        idx_off = bf.tell()
        bf.write(struct.pack(f"<{len(indices)}I", *indices))

    meta = {
        "sourceName": obj.name,
        "safeName": safe_name,
        "binFile": os.path.basename(bin_path),
        "positionsOffset": 0,
        "normalsOffset": norm_off,
        "indicesOffset": idx_off,
        "vertexCount": len(web_mesh.vertices),
        "indexCount": len(indices),
        "midSagittalX": MID_SAGITTAL_X,
    }
    with open(meta_path, "w", encoding="utf-8") as mf:
        json.dump(meta, mf, indent=2)

    bpy.data.objects.remove(web_obj, do_unlink=True)
    bpy.data.meshes.remove(tmp_mesh)
    return meta


def main():
    args = parse_args()
    col_paths = collect_collection_paths()
    inventory = build_inventory(col_paths)
    os.makedirs(os.path.dirname(os.path.abspath(args.inventory)), exist_ok=True)
    with open(args.inventory, "w", encoding="utf-8") as f:
        json.dump({
            "schemaVersion": 1,
            "sourceBlend": bpy.data.filepath,
            "totalObjects": len(inventory),
            "cleanMeshObjects": sum(1 for x in inventory if not x["isOverlay"]),
            "objects": inventory,
        }, f, indent=2)
    print(f"[Z-Anatomy] Wrote inventory ({len(inventory)} meshes) -> {args.inventory}")

    if args.inventory_only:
        return

    fit = compute_global_alignment(args.atlas)
    print(f"[Z-Anatomy] Global similarity fit: scale={fit['scale']:.6f}, RMSE={fit['rmseMm']:.2f} mm ({len(fit['anchors'])} anchors)")

    if args.targets:
        with open(args.targets, "r", encoding="utf-8") as f:
            target_cfg = json.load(f)
        target_names = target_cfg if isinstance(target_cfg, list) else target_cfg.get("objects", [])
        exported = []
        for name in target_names:
            obj = bpy.data.objects.get(name)
            if not obj or obj.type != "MESH":
                print(f"[Z-Anatomy] SKIP missing object: {name}")
                continue
            exported.append(export_object_lod(obj, fit, args.out_dir, args.web_max_tris, args.export_glb))
        print(f"[Z-Anatomy] Exported {len(exported)} target meshes -> {args.out_dir}")


if __name__ == "__main__":
    main()
