/**
 * Pure 3D isometric board math utilities for Dead Letters ("Alabaster & Rain").
 * Zero platform or native-module dependencies so it runs identically in React Native,
 * Web, Three.js scenes, and headless Node/Jest tests.
 */

export const TILE_STEP = 1.08;
export const TILE_SIZE = 0.98;
export const TILE_TOP_Y = 0.22;

/**
 * Map a grid cell `(r, c)` on a `size x size` board to world XZ coordinates
 * centered symmetrically around `(0, 0)`.
 *  - `c` increases along +X (east)
 *  - `r` increases along +Z (south)
 */
export function gridCellToWorld(r, c, size, tileStep = TILE_STEP) {
  const half = (size - 1) / 2;
  return {
    x: (c - half) * tileStep,
    z: (r - half) * tileStep,
  };
}

/**
 * Map a world-space point `(wx, wz)` on the board plane back to integer `{ r, c }`,
 * returning `null` if the point lies outside the `size x size` tile footprint.
 */
export function worldPointToGridCell(wx, wz, size, tileStep = TILE_STEP) {
  if (
    !Number.isFinite(wx)
    || !Number.isFinite(wz)
    || !Number.isInteger(size)
    || size <= 0
    || !Number.isFinite(tileStep)
    || tileStep <= 0
  ) {
    return null;
  }

  const half = (size - 1) / 2;
  const rawC = wx / tileStep + half;
  const rawR = wz / tileStep + half;

  if (rawR < -0.5 || rawR > size - 0.5 || rawC < -0.5 || rawC > size - 0.5) {
    return null;
  }

  const r = Math.max(0, Math.min(size - 1, Math.round(rawR)));
  const c = Math.max(0, Math.min(size - 1, Math.round(rawC)));
  return { r, c };
}

/**
 * Convert a discrete 90-degree isometric orbit index (`0, 1, 2, 3`, arbitrary signed wrap)
 * to camera azimuth angle in radians (`pi/4 + (quarterTurn mod 4) * pi/2`).
 */
export function quarterTurnToAzimuth(quarterTurn = 0) {
  const n = Number(quarterTurn);
  const safe = Number.isFinite(n) ? n : 0;
  const normalized = ((safe % 4) + 4) % 4;
  return Math.PI / 4 + normalized * (Math.PI / 2);
}

/**
 * Frame-rate-independent exponential damping from `current` toward `target`.
 */
export function dampValue(current, target, lambda, dt) {
  if (!Number.isFinite(current) || !Number.isFinite(target)) {
    return Number.isFinite(current) ? current : 0;
  }
  if (!Number.isFinite(lambda) || lambda <= 0 || !Number.isFinite(dt) || dt <= 0) {
    return current;
  }
  const factor = 1 - Math.exp(-lambda * dt);
  return current + (target - current) * factor;
}

/**
 * Multiply a 4x4 column-major matrix (`elements[0..15]`) by `[x, y, z, w]`.
 */
function multiplyMat4Vec4(e, x, y, z, w) {
  return [
    e[0] * x + e[4] * y + e[8] * z + e[12] * w,
    e[1] * x + e[5] * y + e[9] * z + e[13] * w,
    e[2] * x + e[6] * y + e[10] * z + e[14] * w,
    e[3] * x + e[7] * y + e[11] * z + e[15] * w,
  ];
}

/**
 * Project a 3D world point `{ x, y, z }` (or `THREE.Vector3`) through a Three.js
 * camera (or compatible mock camera) into 2D viewport pixel coordinates `{ x, y, visible }`.
 */
export function projectWorldToScreen(point3, camera, width, height) {
  if (
    !point3
    || !camera
    || !Number.isFinite(width)
    || !Number.isFinite(height)
    || width <= 0
    || height <= 0
  ) {
    return { x: 0, y: 0, visible: false };
  }

  const px = Number(point3.x) || 0;
  const py = Number(point3.y) || 0;
  const pz = Number(point3.z) || 0;

  // Prefer exact Three.js Vector3.project when point3 is a Vector3 instance
  if (typeof point3.clone === 'function' && typeof point3.project === 'function') {
    const projected = point3.clone().project(camera);
    const ndcX = projected.x;
    const ndcY = projected.y;
    const ndcZ = projected.z;
    const sx = (ndcX * 0.5 + 0.5) * width;
    const sy = (-ndcY * 0.5 + 0.5) * height;
    const visible = (
      Number.isFinite(sx)
      && Number.isFinite(sy)
      && Number.isFinite(ndcZ)
      && ndcZ >= -1
      && ndcZ <= 1
    );
    return { x: sx, y: sy, visible };
  }

  // Matrix path: works identically with real Three.js cameras and plain mock matrices
  const viewElems = camera.matrixWorldInverse?.elements;
  const projElems = camera.projectionMatrix?.elements;
  if (viewElems && projElems && viewElems.length === 16 && projElems.length === 16) {
    const [vx, vy, vz, vw] = multiplyMat4Vec4(viewElems, px, py, pz, 1);
    const [cx, cy, cz, cw] = multiplyMat4Vec4(projElems, vx, vy, vz, vw);
    if (!Number.isFinite(cw) || Math.abs(cw) < 1e-7) {
      return { x: 0, y: 0, visible: false };
    }
    const ndcX = cx / cw;
    const ndcY = cy / cw;
    const ndcZ = cz / cw;
    const sx = (ndcX * 0.5 + 0.5) * width;
    const sy = (-ndcY * 0.5 + 0.5) * height;
    const visible = (
      cw > 0
      && Number.isFinite(sx)
      && Number.isFinite(sy)
      && Number.isFinite(ndcZ)
      && ndcZ >= -1
      && ndcZ <= 1
    );
    return { x: sx, y: sy, visible };
  }

  // Fallback mock camera supporting `projectPoint(point3)` -> `{ x, y, z }` in NDC
  if (typeof camera.projectPoint === 'function') {
    const ndc = camera.projectPoint({ x: px, y: py, z: pz });
    if (!ndc) return { x: 0, y: 0, visible: false };
    const sx = (ndc.x * 0.5 + 0.5) * width;
    const sy = (-ndc.y * 0.5 + 0.5) * height;
    const ndcZ = Number.isFinite(ndc.z) ? ndc.z : 0;
    const visible = Number.isFinite(sx) && Number.isFinite(sy) && ndcZ >= -1 && ndcZ <= 1;
    return { x: sx, y: sy, visible };
  }

  return { x: 0, y: 0, visible: false };
}

/**
 * Pure ray-plane intersection against the horizontal board surface `y = planeY`.
 * Works cleanly with both Three.js `Raycaster` (`raycaster.ray.{origin, direction}`)
 * and plain `{ origin, direction }` mock raycasters.
 * Returns `{ x, y, z }` in world space, or `null` if parallel or behind the ray origin.
 */
export function intersectBoardPlane(raycaster, planeY = TILE_TOP_Y) {
  const ray = raycaster?.ray || raycaster;
  const origin = ray?.origin;
  const dir = ray?.direction;
  if (!origin || !dir) return null;

  const ox = Number(origin.x);
  const oy = Number(origin.y);
  const oz = Number(origin.z);
  const dx = Number(dir.x);
  const dy = Number(dir.y);
  const dz = Number(dir.z);

  if (
    !Number.isFinite(ox) || !Number.isFinite(oy) || !Number.isFinite(oz)
    || !Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)
    || !Number.isFinite(planeY)
  ) {
    return null;
  }

  if (Math.abs(dy) < 1e-6) return null;

  const t = (planeY - oy) / dy;
  if (!Number.isFinite(t) || t < 0) return null;

  return {
    x: ox + dx * t,
    y: planeY,
    z: oz + dz * t,
  };
}

/**
 * Convenience helper: intersect a raycaster with the board plane and convert
 * directly to a valid `{ r, c }` cell (or `null` if outside the board).
 */
export function raycastGridCell(raycaster, size, { planeY = TILE_TOP_Y, tileStep = TILE_STEP } = {}) {
  const hit = intersectBoardPlane(raycaster, planeY);
  if (!hit) return null;
  return worldPointToGridCell(hit.x, hit.z, size, tileStep);
}
