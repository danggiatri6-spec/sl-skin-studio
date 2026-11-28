import { bakeProjectedView } from './uv-projector.js';

// Capture one visible Three.js camera view and bake it into the mesh's existing UVs.
// This is a diagnostic round-trip: it does not alter the source mesh or the active skin.
export function bakeVisibleMeshViewToUv({ THREE, renderer, scene, camera, mesh, outputSize = 1024 }) {
  if (!THREE || !renderer || !scene || !camera || !mesh?.isMesh) {
    throw new Error('Three.js renderer, scene, camera and target mesh are required');
  }
  const width = Math.max(1, Math.floor(renderer.domElement.width));
  const height = Math.max(1, Math.floor(renderer.domElement.height));
  if (width < 2 || height < 2) throw new Error('3D preview has no drawable size');

  scene.updateMatrixWorld(true);
  camera.updateMatrixWorld(true);
  mesh.updateMatrixWorld(true);
  const geometry = mesh.geometry;
  const position = geometry?.attributes?.position;
  const uv = geometry?.attributes?.uv;
  const index = geometry?.index;
  if (!position || !uv || !index) throw new Error('Target mesh must have indexed positions and UVs');

  const renderTarget = new THREE.WebGLRenderTarget(width, height, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    depthBuffer: true,
    stencilBuffer: false,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter
  });
  const oldTarget = renderer.getRenderTarget();
  const oldClearColor = renderer.getClearColor(new THREE.Color()).clone();
  const oldClearAlpha = renderer.getClearAlpha();
  const oldMaterial = mesh.material;
  const visibility = [];
  const makeBasicMaterial = material => new THREE.MeshBasicMaterial({
    map: material?.map || null,
    color: 0xffffff,
    transparent: false,
    side: THREE.DoubleSide
  });
  const basicMaterial = Array.isArray(oldMaterial)
    ? oldMaterial.map(makeBasicMaterial)
    : makeBasicMaterial(oldMaterial);

  try {
    // Isolate the selected head mesh. Keep lights and camera but hide other geometry.
    scene.traverse(object => {
      if (object.isMesh && object !== mesh) {
        visibility.push([object, object.visible]);
        object.visible = false;
      }
    });
    mesh.material = basicMaterial;
    renderer.setRenderTarget(renderTarget);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, true);
    renderer.render(scene, camera);

    // WebGL readback is bottom-left origin; convert to top-left RGBA for the rasterizer.
    const raw = new Uint8Array(width * height * 4);
    renderer.readRenderTargetPixels(renderTarget, 0, 0, width, height, raw);
    const sourcePixels = new Uint8ClampedArray(raw.length);
    for (let y = 0; y < height; y++) {
      const srcRow = (height - 1 - y) * width * 4;
      sourcePixels.set(raw.subarray(srcRow, srcRow + width * 4), y * width * 4);
    }

    const projected = new Float32Array(position.count * 3);
    const world = new THREE.Vector3();
    const view = new THREE.Vector3();
    const ndc = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      world.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      view.copy(world).applyMatrix4(camera.matrixWorldInverse);
      ndc.copy(world).project(camera);
      projected[i * 3] = (ndc.x * 0.5 + 0.5) * width;
      projected[i * 3 + 1] = (1 - (ndc.y * 0.5 + 0.5)) * height;
      projected[i * 3 + 2] = -view.z;
    }

    const triangleCount = Math.floor(index.count / 3);
    const triangleMask = new Uint8Array(triangleCount);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const ab = new THREE.Vector3(), ac = new THREE.Vector3(), normal = new THREE.Vector3();
    const centroid = new THREE.Vector3(), toCamera = new THREE.Vector3();
    const cameraPosition = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    for (let t = 0; t < triangleCount; t++) {
      const ia = index.getX(t * 3), ib = index.getX(t * 3 + 1), ic = index.getX(t * 3 + 2);
      a.fromBufferAttribute(position, ia).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(position, ib).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(position, ic).applyMatrix4(mesh.matrixWorld);
      ab.subVectors(b, a); ac.subVectors(c, a);
      normal.crossVectors(ab, ac).normalize();
      centroid.copy(a).add(b).add(c).multiplyScalar(1 / 3);
      toCamera.subVectors(cameraPosition, centroid).normalize();
      triangleMask[t] = normal.dot(toCamera) > 0.001 ? 1 : 0;
    }

    const uvs = new Float32Array(position.count * 2);
    for (let i = 0; i < uv.count; i++) {
      uvs[i * 2] = uv.getX(i);
      uvs[i * 2 + 1] = uv.getY(i);
    }
    const indices = new Uint32Array(index.count);
    for (let i = 0; i < index.count; i++) indices[i] = index.getX(i);

    const result = bakeProjectedView({
      sourcePixels, sourceWidth: width, sourceHeight: height,
      uvs, projected, indices, triangleMask, outputSize,
      perspectiveCorrect: !!camera.isPerspectiveCamera
    });
    const visibleTriangles = triangleMask.reduce((n, v) => n + v, 0);
    return {
      ...result, sourceWidth: width, sourceHeight: height,
      visibleTriangles, totalTriangles: triangleCount,
      backfaceRejectedTriangles: triangleCount - visibleTriangles
    };
  } finally {
    mesh.material = oldMaterial;
    if (Array.isArray(basicMaterial)) basicMaterial.forEach(material => material.dispose());
    else basicMaterial.dispose();
    for (const [object, wasVisible] of visibility) object.visible = wasVisible;
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(oldClearColor, oldClearAlpha);
    renderTarget.dispose();
    renderer.render(scene, camera);
  }
}
