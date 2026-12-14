import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

import js from 'three/examples/jsm/libs/draco/gltf/draco_wasm_wrapper.js?url';
import wasm from 'three/examples/jsm/libs/draco/gltf/draco_decoder.wasm?url';

export type Surface = { mesh: T.Mesh; material: T.MeshStandardMaterial; slot: number };
export type Selection = { surface: Surface; uv?: T.Vector2 };
export type Building = { root: T.Object3D; surfaces: Surface[]; triangles: number };
export type WireMode = 'Transparent' | 'Solid' | 'Textured';

export function createInspector(canvas: HTMLCanvasElement, select: (pick: Selection) => void) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(38, 1, 0.05, 500);
  const controls = new OrbitControls(camera, canvas);
  controls.minDistance = 1;
  controls.maxDistance = 130;
  const sun = new T.DirectionalLight(0xfff5de, 2);
  sun.position.set(-4, 8, 5);
  scene.add(new T.HemisphereLight(0xffffff, 0xb5bdce, 2), sun);
  const grid = new T.GridHelper(80, 40, 0x606262, 0x404344);
  scene.add(grid);
  const draco = new DRACOLoader().setDecoderPath({ js, wasm });
  const buildings: Building[] = [];
  const rear = new T.MeshBasicMaterial({
    wireframe: true, color: 0x929da2, depthTest: false, depthWrite: false, side: T.DoubleSide,
  });
  const depth = new T.MeshBasicMaterial({
    colorWrite: false, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: T.DoubleSide,
  });
  const solid = new T.MeshBasicMaterial({
    color: 0xdbe2e2, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: T.DoubleSide,
  });
  const front = new T.MeshBasicMaterial({
    wireframe: true, color: 0x080d10, depthWrite: false, side: T.DoubleSide,
  });
  const highlight = new T.MeshBasicMaterial({
    wireframe: true, color: 0x000000, depthWrite: false, side: T.DoubleSide,
  });
  const passes = {
    Transparent: [rear, depth, front],
    Solid: [solid, front],
    Textured: [null, highlight],
  };
  let mode: WireMode | null = null;
  let current: Building | undefined;
  let disposed = false;
  function draw() {
    if (!mode) return renderer.render(scene, camera);
    // Preserve depth between passes. Transparent mode draws the rear edges
    // first, then uses a colourless depth pass to darken just the front edges.
    renderer.autoClear = false;
    try {
      renderer.clear();
      for (const material of passes[mode]) {
        scene.overrideMaterial = material;
        renderer.render(scene, camera);
      }
    } finally {
      scene.overrideMaterial = null;
      renderer.autoClear = true;
    }
  }
  controls.addEventListener('change', draw);

  function reset() {
    if (!current) return;
    const box = new T.Box3().setFromObject(current.root);
    box.getCenter(controls.target);
    grid.position.y = box.min.y - 0.02;
    const size = box.getSize(new T.Vector3());
    controls.target.y -= size.y * 0.065;
    const distance = Math.max(size.y * 2.4, Math.hypot(size.x, size.z) * 1.85 / camera.aspect);
    camera.position.set(-0.68, 0.39, 1).normalize().multiplyScalar(distance).add(controls.target);
    controls.update();
    draw();
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);

  const start = new T.Vector2();
  function down(e: PointerEvent) { start.set(e.clientX, e.clientY); }
  function pick(e: MouseEvent) {
    if (!current || start.distanceTo(new T.Vector2(e.clientX, e.clientY)) > 5) return;
    const rect = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(new T.Vector2(2 * (e.clientX - rect.left) / rect.width - 1,
      1 - 2 * (e.clientY - rect.top) / rect.height), camera);
    const hit = ray.intersectObject(current.root, true)[0];
    if (hit) {
      const surface = current.surfaces.find(s => s.mesh === hit.object && s.slot === (hit.face?.materialIndex ?? 0));
      if (!surface) return;
      select({ surface, uv: hit.uv && surface.material.map ? surface.material.map.transformUv(hit.uv) : undefined });
    }
  }
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('click', pick);

  function releaseModels() {
    for (const { surfaces } of buildings) for (const { mesh, material, slot } of surfaces) {
      if (slot === 0) mesh.geometry.dispose();
      for (const value of Object.values(material)) {
        if (!(value instanceof T.Texture)) continue;
        if (typeof ImageBitmap !== 'undefined' && value.image instanceof ImageBitmap) value.image.close();
        value.dispose();
      }
      material.dispose();
    }
  }

  return {
    reset,
    async load(source?: string, isFbx = false) {
      let roots: T.Object3D[];
      if (source && isFbx) {
        const { loadFbxPreview } = await import('./fbxPreview');
        roots = [await loadFbxPreview(source)];
      } else {
        const loader = new GLTFLoader().setDRACOLoader(draco);
        const gltf = await loader.loadAsync(source || import.meta.env.BASE_URL + 'buildings.glb').finally(() => draco.dispose());
        roots = source ? [gltf.scene] : [...gltf.scene.children];
      }
      for (const root of roots) {
        const surfaces: Surface[] = [];
        let triangles = 0;
        root.traverse(mesh => {
          if (!(mesh instanceof T.Mesh)) return;
          if (!source && !mesh.geometry.attributes.uv) return;
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          materials.forEach((material, slot) => {
            if (!material) return;
            if (!isFbx && !material.map) material.map = material.normalMap || material.emissiveMap || material.roughnessMap || material.aoMap;
            if (!source && !material.map) return;
            surfaces.push({ mesh, material, slot });
            if (!isFbx && material.transparent) {
              material.transparent = false;
              material.alphaTest = 0.45;
              material.depthWrite = true;
            }
          });
          triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3;
        });
        if (surfaces.length) buildings.push({ root, surfaces, triangles });
      }
      if (disposed) { releaseModels(); return []; }
      if (!buildings.length) throw new Error('No 3D geometry found');
      return buildings;
    },
    show(building: Building) {
      if (current) scene.remove(current.root);
      current = building;
      scene.add(current.root);
      select({ surface: current.surfaces[0] });
      reset();
    },
    wireframe(next: WireMode | null) {
      mode = next;
      grid.visible = mode === null;
      for (const { surfaces } of buildings) for (const { material } of surfaces) {
        material.polygonOffset = mode === 'Textured';
        material.polygonOffsetFactor = 1;
        material.polygonOffsetUnits = 1;
      }
      draw();
    },
    dispose() {
      disposed = true;
      observer.disconnect();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('click', pick);
      controls.removeEventListener('change', draw);
      controls.dispose();
      releaseModels();
      rear.dispose();
      depth.dispose();
      solid.dispose();
      front.dispose();
      highlight.dispose();
      grid.dispose();
      renderer.dispose();
    },
  };
}

// glTF uses the top left as the UV origin. Repeat triangles across tile boundaries
// instead of wrapping their vertices individually, which would draw false diagonals.
export function paintAtlas(canvas: HTMLCanvasElement, surface: Surface, overlay: boolean) {
  const image = surface.material.map!.image as ImageBitmap | HTMLImageElement;
  const ctx = canvas.getContext('2d')!;
  const w = canvas.width = image.width;
  const h = canvas.height = image.height;
  ctx.drawImage(image, 0, 0);
  if (!overlay) return;
  const { index, attributes: { uv } } = surface.mesh.geometry;
  if (!uv) return;
  const path = new Path2D();
  const ranges = Array.isArray(surface.mesh.material)
    ? surface.mesh.geometry.groups.filter(group => group.materialIndex === surface.slot)
    : [{ start: 0, count: index?.count ?? uv.count }];
  for (const { start, count } of ranges) for (let i = start; i < start + count; i += 3) {
    const ids = [i, i+1, i+2].map(j => index ? index.getX(j) : j);
    const u = ids.map(j => uv.getX(j));
    const v = ids.map(j => surface.material.map!.flipY ? 1 - uv.getY(j) : uv.getY(j));
    if (![...u, ...v].every(Number.isFinite) || [...u,...v].some(value => Math.abs(value) > 10000) ||
        Math.max(...u) - Math.min(...u) > 16 || Math.max(...v) - Math.min(...v) > 16) continue;
    for (let x = Math.floor(Math.min(...u)); x <= Math.floor(Math.max(...u)); x++) {
      for (let y = Math.floor(Math.min(...v)); y <= Math.floor(Math.max(...v)); y++) {
        path.moveTo((u[0]-x)*w, (v[0]-y)*h);
        path.lineTo((u[1]-x)*w, (v[1]-y)*h);
        path.lineTo((u[2]-x)*w, (v[2]-y)*h);
        path.closePath();
      }
    }
  }
  ctx.lineWidth = Math.max(2, w / 440);
  ctx.strokeStyle = '#101316bb';
  ctx.stroke(path);
  ctx.lineWidth *= 0.55;
  ctx.strokeStyle = '#4fffea';
  ctx.stroke(path);
}
