import * as T from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';

// A submission is a single file. Never fetch paths or websites referenced by an FBX.
class EmbeddedTextures extends T.TextureLoader {
  load(url) {
    if (!url.startsWith('blob:') && !/^data:image\//i.test(url)) return new T.Texture();
    const release = () => { if (url.startsWith('blob:')) URL.revokeObjectURL(url); };
    return super.load(url, release, undefined, release);
  }
}

export async function loadFbxPreview(source) {
  const bytes = await (await fetch(source)).arrayBuffer();
  const manager = new T.LoadingManager();
  manager.addHandler(/.*/, new EmbeddedTextures(manager));
  const imagesReady = new Promise(resolve => { manager.onLoad = () => resolve(true); });
  manager.itemStart(source);
  let model;
  try {
    model = new FBXLoader(manager).parse(bytes, '');
  } finally {
    manager.itemEnd(source);
  }
  await imagesReady;
  model.traverse(object => {
    if (object.isLight || object.isCamera) object.visible = false;
    if (!object.isMesh) return;
    for (const material of [].concat(object.material)) {
      for (const [key, value] of Object.entries(material)) {
        if (value?.isTexture && !value.image) material[key] = null;
      }
    }
  });

  // FBX exporters use different units. Fit the preview without editing the model.
  const box = new T.Box3().setFromObject(model);
  const span = box.getSize(new T.Vector3()).length();
  if (!Number.isFinite(span) || !span) throw new Error('No visible FBX geometry.');
  const root = new T.Group();
  root.add(model);
  root.scale.setScalar(10 / span);
  box.getCenter(root.position).multiplyScalar(-10 / span);
  return root;
}
