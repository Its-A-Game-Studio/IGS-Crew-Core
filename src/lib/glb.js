export const maxGlbBytes = 2 * 1024 * 1024;

// Shared by the browser and Apps Script (whose byte arrays are signed).
export function inspectGlb(bytes, decode) {
  const check = (ok, message = 'Invalid or incomplete GLB file.') => {
    if (!ok) throw new Error(message);
  };
  const word = i => (bytes[i] & 255) + (bytes[i+1] & 255) * 256 +
    (bytes[i+2] & 255) * 65536 + (bytes[i+3] & 255) * 16777216;
  check(bytes.length <= maxGlbBytes, 'The GLB exceeds 2 MB.');
  check(bytes.length >= 32 && word(0) === 0x46546c67 && word(4) === 2 &&
    word(8) === bytes.length && word(16) === 0x4e4f534a);
  const end = 20 + word(12);
  check(end + 8 < bytes.length && word(end + 4) === 0x004e4942 && end + 8 + word(end) === bytes.length);
  const gltf = JSON.parse(decode(bytes.slice(20, end)));
  check(gltf.asset?.version === '2.0' && gltf.buffers?.length === 1 &&
    gltf.buffers[0].uri === undefined && gltf.buffers[0].byteLength <= word(end), 'Embed the entire model in one GLB.');
  check(gltf.meshes?.length && gltf.nodes?.length && gltf.scenes?.length);
  check((gltf.images?.length ?? 0) <= 32, 'Embed up to 32 textures in the GLB.');
  for (const view of gltf.bufferViews) {
    check(view.buffer === 0 && (view.byteOffset ?? 0) >= 0 && view.byteLength > 0 &&
      (view.byteOffset ?? 0) + view.byteLength <= word(end));
  }
  for (const image of gltf.images ?? []) {
    check(image.uri === undefined && gltf.bufferViews[image.bufferView] &&
      ['image/png','image/jpeg','image/webp'].includes(image.mimeType), 'Embed PNG, JPEG or WebP textures.');
  }
  let triangles = 0;
  const used = new Set();
  const sources = new Set();
  let hasUv = true;
  for (const mesh of gltf.meshes) for (const part of mesh.primitives) {
    check((part.mode ?? 4) === 4, 'Export triangles for review.');
    const pos = gltf.accessors[part.attributes.POSITION];
    const uv = gltf.accessors[part.attributes.TEXCOORD_0];
    check(pos?.type === 'VEC3', 'Mesh is missing vertex positions.');
    if (!uv || uv.type !== 'VEC2' || uv.count !== pos.count) hasUv = false;
    const count = part.indices == null ? pos.count : gltf.accessors[part.indices]?.count;
    check(Number.isSafeInteger(count) && count > 0 && count % 3 === 0);
    triangles += count / 3;
    const mat = gltf.materials?.[part.material];
    if (!mat) continue;
    used.add(part.material);
    const pbr = mat.pbrMetallicRoughness;
    for (const slot of [pbr?.baseColorTexture, pbr?.metallicRoughnessTexture,
      mat.normalTexture, mat.emissiveTexture, mat.occlusionTexture]) {
      if (!slot) continue;
      const tx = gltf.textures[slot.index];
      const source = tx.extensions?.EXT_texture_webp?.source ?? tx.source;
      check(gltf.images?.[source]);
      sources.add(source);
    }
  }
  check(!sources.size || hasUv, 'Every mesh needs UV0 mapping.');
  check(triangles > 0, 'No triangle geometry found.');
  const textures = Array.from(sources, i => String(gltf.images[i].name || '').trim().slice(0,100));
  return { triangles, materials: used.size, textures };
}

export function inspectFbx(bytes, decode) {
  const check = (ok, message = 'Invalid or incomplete FBX file.') => {
    if (!ok) throw new Error(message);
  };
  check(bytes.length <= maxGlbBytes, 'The FBX exceeds 2 MB.');
  check(bytes.length >= 27);
  const header = decode(bytes.slice(0, 21));
  const isBinary = header === 'Kaydara FBX Binary  \0';
  const isAscii = !isBinary && /^;\s*FBX\b/i.test(header);
  check(isBinary || isAscii);
  return { triangles: 0, materials: 0, textures: [] };
}

export function validTextureName(value) {
  return typeof value === 'string' && value.length <= 100 && !!value.trim() &&
    !/^(?:image|texture|material|untitled|default)(?:[ ._-]*\d+)?(?:\.(?:png|jpg|jpeg|webp))?$/i.test(value.trim()) &&
    !/[\x00-\x1f]/.test(value);
}
