# SL Skin Studio

A browser-based skin photo-to-UV texture studio for Second Life and OpenSim.

## Features

- Import a front-facing portrait and detect facial landmarks with MediaPipe Face Landmarker.
- Edit facial control points and tune UV alignment.
- Preview texture output on a 3D head model with Three.js.\n- Import reference models in LLM, OBJ, DAE, GLB/GLTF and FBX formats.\n- Import portrait and base textures in PNG, JPEG, WEBP and TGA formats (including common Second Life TGA skin textures).
- Inspect distortion and UV mask visualizations.
- Export 1024 × 1024 PNG textures.

## Hosting

The repository includes a GitHub Actions workflow that publishes the site to GitHub Pages.

## Run

Open the GitHub Pages site in a modern desktop browser. The app loads MediaPipe, Three.js and model assets from public CDNs, so an internet connection is required for the first load.

## Import formats\n\nThe built-in model is the official Second Life classic avatar resource set. External models are reference inputs only: verify their UV layout against the classic avatar before using them as skin targets. Blender `.blend` projects should be exported to `.glb` for browser import; the web app does not execute Blender files.\n\n## Privacy

Photo processing is performed in the browser. This static GitHub Pages site does not provide an application server or upload endpoint for portraits. Do not use browser extensions or modified copies that add upload behavior.

## Important limitations

- A single front-facing photo cannot reconstruct hidden areas such as the back of the head, ears' backs or scalp. Use a suitable base texture/template for those areas.
- The current UV workflow is a visual texture-authoring aid; always test exported textures on the exact target avatar and viewer.
- Different avatar heads can use different UV layouts. Do not assume one UV layout fits every SL/OpenSim head.
- MediaPipe and Three.js are loaded from third-party CDNs.

## License

No license has been specified yet. All rights remain with their respective owners unless a license is added.
