/**
 * Loader for Blender 4.0.2 Cycles Multi-Bounce GI + AO quantized mesh bundles (Wave 27).
 * Decodes full RGB Cycles GI vertex colors (`part.vc`) with deep Monument Valley contact AO
 * (`0.34 + 0.66 * raw`), blending cool slate-lavender crevices (`[0.94, 0.96, 1.05]`) smoothly
 * up to warm sunlit ivory tops (`[1.00, 0.99, 0.96]`)!
 */

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const BASE64_LOOKUP = new Uint8Array(128);
for (let i = 0; i < BASE64_CHARS.length; i += 1) {
  BASE64_LOOKUP[BASE64_CHARS.charCodeAt(i)] = i;
}

function clamp01(v) {
  return v < 0 ? 0 : (v > 1 ? 1 : v);
}

function decodeBase64ToBytes(b64) {
  if (typeof b64 !== 'string' || b64.length === 0) return new Uint8Array(0);
  const len = b64.length;
  let pad = 0;
  if (b64[len - 1] === '=') pad += 1;
  if (b64[len - 2] === '=') pad += 1;
  const outLen = Math.floor((len * 3) / 4) - pad;
  const out = new Uint8Array(outLen);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = BASE64_LOOKUP[b64.charCodeAt(i)] || 0;
    const c1 = BASE64_LOOKUP[b64.charCodeAt(i + 1)] || 0;
    const c2 = BASE64_LOOKUP[b64.charCodeAt(i + 2)] || 0;
    const c3 = BASE64_LOOKUP[b64.charCodeAt(i + 3)] || 0;
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (p < outLen) out[p++] = (triple >> 16) & 255;
    if (p < outLen) out[p++] = (triple >> 8) & 255;
    if (p < outLen) out[p++] = triple & 255;
  }
  return out;
}

function decodeInt16Array(input, scale = 1) {
  if (typeof input === 'string') {
    const bytes = decodeBase64ToBytes(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = Math.floor(bytes.byteLength / 2);
    const out = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      out[i] = view.getInt16(i * 2, true) * scale;
    }
    return out;
  }
  if (Array.isArray(input) || ArrayBuffer.isView(input)) {
    const out = new Float32Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      out[i] = input[i] * scale;
    }
    return out;
  }
  return new Float32Array(0);
}

function decodeInt8Normals(input) {
  if (typeof input === 'string') {
    const bytes = decodeBase64ToBytes(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = bytes.byteLength;
    const out = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      out[i] = view.getInt8(i) / 127;
    }
    return out;
  }
  if (Array.isArray(input) || ArrayBuffer.isView(input)) {
    const out = new Float32Array(input.length);
    for (let i = 0; i < input.length; i += 1) {
      out[i] = Math.abs(input[i]) > 1.01 ? input[i] / 127 : input[i];
    }
    return out;
  }
  return new Float32Array(0);
}

/**
 * Blend Monument Valley cool slate-lavender crevices `[0.94, 0.96, 1.05]`
 * smoothly up to warm sunlit ivory tops `[1.00, 0.99, 0.96]` along luminance `luma`.
 */
function applyMonumentTint(rRaw, gRaw, bRaw) {
  const luma = (rRaw + gRaw + bRaw) / 3;
  const t = clamp01((luma - 0.15) / 0.72);
  const tr = 0.94 + (1.00 - 0.94) * t;
  const tg = 0.96 + (0.99 - 0.96) * t;
  const tb = 1.05 + (0.96 - 1.05) * t;
  return [
    Math.min(1.0, (0.34 + 0.66 * rRaw) * tr),
    Math.min(1.0, (0.34 + 0.66 * gRaw) * tg),
    Math.min(1.0, (0.34 + 0.66 * bRaw) * tb),
  ];
}

function decodeRGBVertexColors(vcInput, aoInput, vertexCount) {
  const colors = new Float32Array(vertexCount * 3);

  // Priority 1: Full RGB Cycles Multi-Bounce GI vertex colors (`vc`, 3 bytes per vertex)
  if (vcInput) {
    const bytes = typeof vcInput === 'string'
      ? decodeBase64ToBytes(vcInput)
      : vcInput;
    if (bytes && bytes.length >= vertexCount * 3) {
      for (let i = 0; i < vertexCount; i += 1) {
        const bIdx = i * 3;
        const rRaw = bytes[bIdx] > 1.01 ? bytes[bIdx] / 255 : bytes[bIdx];
        const gRaw = bytes[bIdx + 1] > 1.01 ? bytes[bIdx + 1] / 255 : bytes[bIdx + 1];
        const bRaw = bytes[bIdx + 2] > 1.01 ? bytes[bIdx + 2] / 255 : bytes[bIdx + 2];
        const [r, g, b] = applyMonumentTint(rRaw, gRaw, bRaw);
        colors[bIdx] = r;
        colors[bIdx + 1] = g;
        colors[bIdx + 2] = b;
      }
      return colors;
    }
  }

  // Fallback: Scalar Cycles AO (`ao`, 1 byte per vertex)
  if (typeof aoInput === 'string') {
    const bytes = decodeBase64ToBytes(aoInput);
    for (let i = 0; i < vertexCount; i += 1) {
      const raw = i < bytes.length ? bytes[i] / 255 : 1;
      const [r, g, b] = applyMonumentTint(raw, raw, raw);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }
    return colors;
  }
  if (Array.isArray(aoInput) || ArrayBuffer.isView(aoInput)) {
    for (let i = 0; i < vertexCount; i += 1) {
      const v = i < aoInput.length ? aoInput[i] : 255;
      const raw = v > 1.01 ? v / 255 : v;
      const [r, g, b] = applyMonumentTint(raw, raw, raw);
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }
    return colors;
  }
  for (let i = 0; i < vertexCount; i += 1) {
    colors[i * 3] = 1;
    colors[i * 3 + 1] = 0.99;
    colors[i * 3 + 2] = 0.96;
  }
  return colors;
}

function decodeIndices(input) {
  if (typeof input === 'string') {
    const bytes = decodeBase64ToBytes(input);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const count = Math.floor(bytes.byteLength / 2);
    const out = new Uint16Array(count);
    for (let i = 0; i < count; i += 1) {
      out[i] = view.getUint16(i * 2, true);
    }
    return out;
  }
  if (Array.isArray(input) || ArrayBuffer.isView(input)) {
    return new Uint16Array(input);
  }
  return null;
}

const NON_SHADOW_CASTER_MATS = new Set([
  'waterSurface',
  'lanternGlow',
  'crystalGlow',
  'crystalShell',
  'crystalCore',
  'riftGlow',
  'iceFreeze',
  'obsidianPool',
]);

const NON_SHADOW_RECEIVER_MATS = new Set([
  'lanternGlow',
  'crystalGlow',
  'crystalShell',
  'crystalCore',
  'riftGlow',
]);

/**
 * Build a `THREE.Group` from a Cycles-GI/AO-baked model descriptor `{ parts: [...] }`
 * and a `materialMap` keyed by part `material` tag (with semantic alias & `alabaster` fallback).
 */
export function buildBakedGroup(THREE, modelData, materialMap = {}) {
  const group = new THREE.Group();
  if (!modelData || !Array.isArray(modelData.parts)) {
    return group;
  }

  const fallbackMat = materialMap.default
    || materialMap.alabaster
    || new THREE.MeshStandardMaterial({
      color: 0xFBF5E8,
      roughness: 0.72,
      metalness: 0.02,
      vertexColors: true,
    });

  const resolveMat = (tag) => {
    if (materialMap[tag]) return materialMap[tag];
    if (tag === 'crystalShell' || tag === 'crystalCore') {
      return materialMap.crystalGlow || fallbackMat;
    }
    if (tag === 'darkSlateRim') {
      return materialMap.shadedStone || materialMap.darkRecess || fallbackMat;
    }
    if (tag === 'shadedStone' && materialMap.darkRecess) return materialMap.darkRecess;
    if (tag === 'darkRecess' && materialMap.shadedStone) return materialMap.shadedStone;
    if (tag === 'obsidianPool' && (materialMap.darkRecess || materialMap.shadedStone)) {
      return materialMap.darkRecess || materialMap.shadedStone;
    }
    return fallbackMat;
  };

  for (let p = 0; p < modelData.parts.length; p += 1) {
    const part = modelData.parts[p];
    if (!part) continue;

    const posScale = Number.isFinite(part.posScale) ? part.posScale : 1;
    const uvScale = Number.isFinite(part.uvScale) ? part.uvScale : 1;
    const positions = decodeInt16Array(part.pos, posScale);
    if (positions.length === 0) continue;

    const vertexCount = Math.floor(positions.length / 3);
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    if (part.norm) {
      const normals = decodeInt8Normals(part.norm);
      if (normals.length === positions.length) {
        geom.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      } else {
        geom.computeVertexNormals();
      }
    } else {
      geom.computeVertexNormals();
    }

    if (part.uv) {
      const uvs = decodeInt16Array(part.uv, uvScale);
      if (uvs.length === vertexCount * 2) {
        geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      }
    }

    const colors = decodeRGBVertexColors(part.vc, part.ao, vertexCount);
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    if (part.idx) {
      const indices = decodeIndices(part.idx);
      if (indices && indices.length > 0) {
        geom.setIndex(new THREE.BufferAttribute(indices, 1));
      }
    }

    geom.computeBoundingSphere();

    const matTag = part.material || 'alabaster';
    const mat = resolveMat(matTag);
    const mesh = new THREE.Mesh(geom, mat);
    mesh.name = part.name || `${matTag}_${p}`;

    mesh.castShadow = !NON_SHADOW_CASTER_MATS.has(matTag);
    mesh.receiveShadow = !NON_SHADOW_RECEIVER_MATS.has(matTag);
    group.add(mesh);
  }

  return group;
}

/** Dispose geometries owned by a `buildBakedGroup` result cleanly on unmount. */
export function disposeBakedGroup(group) {
  if (!group) return;
  group.traverse((obj) => {
    if (obj.geometry && typeof obj.geometry.dispose === 'function') {
      try { obj.geometry.dispose(); } catch (_e) { /* ignore */ }
    }
  });
}
