# Blender background processor for SL Skin Studio.
# Usage:
# blender -b --python tools/blender/process_sl_geometry.py -- input.json output.json
# Input is exported by the web app from the official Linden avatar_head.llm.
import bpy
import json
import math
import sys
from mathutils import Vector, Euler, Matrix

SCHEMA = "sl-skin-blender-geometry-v1"

def args_after_separator():
    args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if len(args) != 2:
        raise SystemExit("Expected: input.json output.json")
    return args

def uv_region(u, v):
    # Coarse UV-space hints only; these are not anatomical segmentation.
    # The app may later replace these hints with reviewed SL-head region masks.
    if v < 0.12: return "forehead"
    if 0.18 <= v < 0.29 and 0.27 <= u <= 0.73: return "eyes"
    if 0.28 <= v < 0.39 and 0.42 <= u <= 0.58: return "nose"
    if 0.29 <= v < 0.43 and (0.27 <= u < 0.42 or 0.58 < u <= 0.73): return "cheeks"
    if 0.38 <= v < 0.47 and 0.37 <= u <= 0.63: return "mouth"
    if 0.47 <= v < 0.60: return "chin"
    return "other"

def main():
    input_path, output_path = args_after_separator()
    with open(input_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if data.get("schema") != SCHEMA:
        raise SystemExit("Unsupported geometry schema")
    src = data["mesh"]
    source_transform = src.get("source_transform")
    raw_verts = [Vector(v) for v in src["vertices"]]
    if source_transform:
        loc = Vector(source_transform.get("position") or (0, 0, 0))
        rot = Euler(source_transform.get("rotation") or (0, 0, 0), 'XYZ')
        scale = Vector(source_transform.get("scale") or (1, 1, 1))
        transform = Matrix.LocRotScale(loc, rot, scale)
        verts = [transform @ v for v in raw_verts]
    else:
        verts = raw_verts
    tris = src["triangles"]
    corner_uvs = src["corner_uvs"]
    if len(tris) != len(corner_uvs):
        raise SystemExit("Triangle/UV corner count mismatch")

    # Build a real Blender mesh so normals and adjacency are calculated by Blender.
    mesh = bpy.data.meshes.new("SL_Classic_Head")
    mesh.from_pydata([tuple(v) for v in verts], [], tris)
    mesh.update()
    obj = bpy.data.objects.new("SL_Classic_Head", mesh)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)

    uv_layer = mesh.uv_layers.new(name="SL_Official_UV")
    for poly in mesh.polygons:
        for loop_index in poly.loop_indices:
            poly_index = poly.index
            local_corner = list(poly.loop_indices).index(loop_index)
            uv = corner_uvs[poly_index][local_corner]
            uv_layer.data[loop_index].uv = (uv[0], uv[1])

    mesh.calc_loop_triangles()
    normals = [list(v.normal) for v in mesh.vertices]
    face_normals = []
    face_curvature = []
    face_regions = []
    for poly in mesh.polygons:
        face_normals.append(list(poly.normal))
        # Mean normal deviation across face vertices: a stable curvature-like
        # indicator, not a physical principal-curvature measurement.
        deviations = []
        for vi in poly.vertices:
            n = mesh.vertices[vi].normal
            deviations.append(1.0 - max(-1.0, min(1.0, n.dot(poly.normal))))
        face_curvature.append(sum(deviations) / max(1, len(deviations)))
        u = sum(corner_uvs[poly.index][k][0] for k in range(3)) / 3.0
        v = sum(corner_uvs[poly.index][k][1] for k in range(3)) / 3.0
        face_regions.append(uv_region(u, v))

    result = {
        "schema": SCHEMA,
        "stage": "blender-processed",
        "source": data.get("source", "unknown"),
        "processor": {"name": "Blender", "version": bpy.app.version_string},
        "coordinate_system": data.get("coordinate_system", "SL local mesh"),
        "uv_origin": data.get("uv_origin", "bottom-left"),
        "mesh": {
            "vertices": [list(v) for v in verts],
            "normals": normals,
            "triangles": tris,
            "corner_uvs": corner_uvs
        },
        "analysis": {
            "face_normals": face_normals,
            "face_curvature": face_curvature,
            "face_regions": face_regions,
            "region_method": "coarse UV-space heuristic; not anatomical ground truth",
            "curvature_method": "mean vertex-normal deviation from polygon normal"
        },
        "counts": {"vertices": len(verts), "triangles": len(tris)}
    }
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, separators=(",", ":"))
    print("Exported", len(verts), "vertices and", len(tris), "triangles to", output_path)

if __name__ == "__main__":
    main()
