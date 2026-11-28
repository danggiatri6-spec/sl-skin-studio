# SL Skin Studio — Blender geometry bridge

The browser app does not embed or execute Blender. It exchanges a versioned JSON geometry package with Blender, so end users only need the web app.

## Workflow

1. Open the deployed SL Skin Studio and wait for the official Second Life classic head mesh to load.
2. In the 3D panel, click **导出 Blender 输入 JSON**. This exports the native mesh vertices, triangle indices, per-corner UV coordinates, and the source LLM transform.
3. Run Blender in background mode from the repository root:

   ```bash
   blender -b --python tools/blender/process_sl_geometry.py -- sl_classic_head_blender_input.json sl_classic_head_blender_result.json
   ```

4. Back in the web app, choose **导入 Blender 结果** and select the result JSON.
5. The app validates the schema and displays the UV triangle coverage and geometry counts.

## Data contract

Schema: `sl-skin-blender-geometry-v1`

- `mesh.vertices`: source vertices (before LLM object transform)
- `mesh.triangles`: triangle vertex indices
- `mesh.corner_uvs`: three UV coordinates per triangle; this preserves UV seams
- `mesh.source_transform`: original LLM position/rotation/scale, when present
- `analysis.face_normals`: Blender-computed polygon normals
- `analysis.face_curvature`: mean vertex-normal deviation from each polygon normal; a curvature-like indicator, not principal curvature
- `analysis.face_regions`: coarse UV-space region hints only

The current region labels are intentionally heuristic. They are not verified anatomical segmentation and do not automatically modify the skin texture. The official Second Life UV layout remains authoritative.
