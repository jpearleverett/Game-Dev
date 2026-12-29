import * as THREE from 'three';
import {
  TILE_STEP,
  TILE_SIZE,
  TILE_TOP_Y,
  gridCellToWorld,
  worldPointToGridCell,
  quarterTurnToAzimuth,
  dampValue,
  projectWorldToScreen,
  intersectBoardPlane,
  raycastGridCell,
} from '../iso3DMath';

describe('iso3DMath — Wave 21 Alabaster & Rain 3D board math', () => {
  test('exports exact shared board geometry constants', () => {
    expect(TILE_STEP).toBe(1.08);
    expect(TILE_SIZE).toBe(0.98);
    expect(TILE_TOP_Y).toBe(0.22);
    expect(TILE_SIZE).toBeLessThan(TILE_STEP);
  });

  test('gridCellToWorld & worldPointToGridCell round-trip identically across 5x5, 6x6, and 7x7 grids', () => {
    for (const size of [5, 6, 7]) {
      for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
          const { x, z } = gridCellToWorld(r, c, size);
          // Center cell of odd grids lies exactly at origin
          if (size % 2 === 1 && r === (size - 1) / 2 && c === (size - 1) / 2) {
            expect(x).toBeCloseTo(0, 6);
            expect(z).toBeCloseTo(0, 6);
          }
          // Exact center maps back to (r, c)
          expect(worldPointToGridCell(x, z, size)).toEqual({ r, c });
          // Slight within-tile offset (+-0.4 * TILE_STEP) still resolves cleanly to (r, c)
          expect(worldPointToGridCell(x + TILE_STEP * 0.35, z - TILE_STEP * 0.35, size)).toEqual({ r, c });
        }
      }

      // Symmetric opposite corners equidistant from origin
      const nw = gridCellToWorld(0, 0, size);
      const se = gridCellToWorld(size - 1, size - 1, size);
      expect(nw.x).toBeCloseTo(-se.x, 6);
      expect(nw.z).toBeCloseTo(-se.z, 6);
    }
  });

  test('worldPointToGridCell rejects out-of-bounds, non-finite, and invalid inputs cleanly', () => {
    // Just past outer edge of 5x5 (rawC = -0.55 and rawC = 4.55)
    expect(worldPointToGridCell(-2.55 * TILE_STEP, 0, 5)).toBeNull();
    expect(worldPointToGridCell(2.55 * TILE_STEP, 0, 5)).toBeNull();
    expect(worldPointToGridCell(0, -2.55 * TILE_STEP, 5)).toBeNull();
    expect(worldPointToGridCell(0, 2.55 * TILE_STEP, 5)).toBeNull();

    // Just past outer edge of 7x7 (rawC = -0.6 and rawC = 6.6)
    expect(worldPointToGridCell(-3.6 * TILE_STEP, 0, 7)).toBeNull();
    expect(worldPointToGridCell(0, 3.6 * TILE_STEP, 7)).toBeNull();

    // Non-finite / bad sizes
    expect(worldPointToGridCell(NaN, 0, 5)).toBeNull();
    expect(worldPointToGridCell(0, Infinity, 5)).toBeNull();
    expect(worldPointToGridCell(0, 0, 0)).toBeNull();
    expect(worldPointToGridCell(0, 0, -5)).toBeNull();
    expect(worldPointToGridCell(0, 0, 5, 0)).toBeNull();
  });

  test('quarterTurnToAzimuth maps all 4 isometric quarter turns plus negative and wrapped turns', () => {
    expect(quarterTurnToAzimuth(0)).toBeCloseTo(Math.PI / 4, 6);
    expect(quarterTurnToAzimuth(1)).toBeCloseTo((3 * Math.PI) / 4, 6);
    expect(quarterTurnToAzimuth(2)).toBeCloseTo((5 * Math.PI) / 4, 6);
    expect(quarterTurnToAzimuth(3)).toBeCloseTo((7 * Math.PI) / 4, 6);

    // Wraps cleanly at +-4 and negative turns
    expect(quarterTurnToAzimuth(4)).toBeCloseTo(Math.PI / 4, 6);
    expect(quarterTurnToAzimuth(5)).toBeCloseTo((3 * Math.PI) / 4, 6);
    expect(quarterTurnToAzimuth(-1)).toBeCloseTo((7 * Math.PI) / 4, 6);
    expect(quarterTurnToAzimuth(-2)).toBeCloseTo((5 * Math.PI) / 4, 6);
    expect(quarterTurnToAzimuth()).toBeCloseTo(Math.PI / 4, 6);
  });

  test('dampValue is monotonic and frame-rate independent', () => {
    expect(dampValue(0, 10, 8, 0)).toBe(0);
    expect(dampValue(5, 5, 8, 0.016)).toBe(5);
    expect(dampValue(0, 10, 0, 0.016)).toBe(0);

    // 1 step of 0.1s === 2 steps of 0.05s (exponential damping invariance!)
    const oneStep = dampValue(0, 10, 6, 0.1);
    const half1 = dampValue(0, 10, 6, 0.05);
    const twoSteps = dampValue(half1, 10, 6, 0.05);
    expect(twoSteps).toBeCloseTo(oneStep, 6);
    expect(oneStep).toBeGreaterThan(0);
    expect(oneStep).toBeLessThan(10);

    // Large dt converges tightly to target
    expect(dampValue(0, 10, 8, 5)).toBeCloseTo(10, 6);
  });

  test('projectWorldToScreen matches real Three.js PerspectiveCamera & OrthographicCamera and plain mock cameras', () => {
    const width = 412;
    const height = 915;

    // 1. Real THREE.PerspectiveCamera positioned looking at world origin (0, 0, 0)
    const persp = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    persp.position.set(6, 7, 6);
    persp.lookAt(0, 0, 0);
    persp.updateMatrixWorld(true);
    persp.updateProjectionMatrix();

    // Origin projects exactly to viewport center for BOTH plain { x, y, z } AND THREE.Vector3!
    const centerPlain = projectWorldToScreen({ x: 0, y: 0, z: 0 }, persp, width, height);
    const centerVec3 = projectWorldToScreen(new THREE.Vector3(0, 0, 0), persp, width, height);
    expect(centerPlain.visible).toBe(true);
    expect(centerPlain.x).toBeCloseTo(width / 2, 2);
    expect(centerPlain.y).toBeCloseTo(height / 2, 2);
    expect(centerVec3.x).toBeCloseTo(centerPlain.x, 4);
    expect(centerVec3.y).toBeCloseTo(centerPlain.y, 4);

    // Point higher in Y projects higher on screen (smaller y pixel)
    const high = projectWorldToScreen({ x: 0, y: 2, z: 0 }, persp, width, height);
    expect(high.visible).toBe(true);
    expect(high.y).toBeLessThan(centerPlain.y);

    // Point behind the camera is marked visible: false
    const behind = projectWorldToScreen({ x: 12, y: 14, z: 12 }, persp, width, height);
    expect(behind.visible).toBe(false);

    // 2. Real THREE.OrthographicCamera in isometric view
    const ortho = new THREE.OrthographicCamera(-5, 5, 5, -5, 0.1, 50);
    ortho.position.set(6, 7, 6);
    ortho.lookAt(0, 0, 0);
    ortho.updateMatrixWorld(true);
    ortho.updateProjectionMatrix();
    const orthoCenter = projectWorldToScreen({ x: 0, y: 0, z: 0 }, ortho, 400, 400);
    expect(orthoCenter.visible).toBe(true);
    expect(orthoCenter.x).toBeCloseTo(200, 3);
    expect(orthoCenter.y).toBeCloseTo(200, 3);

    // 3. Fallback mock camera & invalid args
    const mockCam = { projectPoint: () => ({ x: 0.5, y: -0.5, z: 0 }) };
    expect(projectWorldToScreen({ x: 1, y: 0, z: 0 }, mockCam, 400, 200)).toEqual({
      x: 300,
      y: 150,
      visible: true,
    });
    expect(projectWorldToScreen(null, persp, width, height)).toEqual({ x: 0, y: 0, visible: false });
    expect(projectWorldToScreen({ x: 0, y: 0, z: 0 }, persp, 0, height)).toEqual({ x: 0, y: 0, visible: false });
  });

  test('intersectBoardPlane & raycastGridCell work with both Three.js Raycaster and plain mock raycasters', () => {
    // 1. Plain mock raycaster hitting tile (1, 3) on a 5x5 board
    const target = gridCellToWorld(1, 3, 5);
    const origin = { x: target.x + 2, y: 5 + TILE_TOP_Y, z: target.z + 2 };
    const rawDir = { x: -2, y: -5, z: -2 };
    const mockRaycaster = { ray: { origin, direction: rawDir } };

    const hit = intersectBoardPlane(mockRaycaster, TILE_TOP_Y);
    expect(hit).not.toBeNull();
    expect(hit.x).toBeCloseTo(target.x, 5);
    expect(hit.y).toBeCloseTo(TILE_TOP_Y, 5);
    expect(hit.z).toBeCloseTo(target.z, 5);
    expect(raycastGridCell(mockRaycaster, 5)).toEqual({ r: 1, c: 3 });

    // 2. Real THREE.Raycaster from rotated isometric camera across all 4 quarter turns!
    for (let qt = 0; qt < 4; qt += 1) {
      const az = quarterTurnToAzimuth(qt);
      const radius = 9;
      const cam = new THREE.PerspectiveCamera(38, 412 / 915, 0.1, 100);
      cam.position.set(Math.cos(az) * radius, 8.5, Math.sin(az) * radius);
      cam.lookAt(0, TILE_TOP_Y, 0);
      cam.updateMatrixWorld(true);
      cam.updateProjectionMatrix();

      // Raycast through center (NDC 0, 0) -> hits center cell (2, 2) of 5x5 and (3, 3) of 7x7!
      const raycaster = new THREE.Raycaster();
      raycaster.setFromCamera(new THREE.Vector2(0, 0), cam);
      expect(raycastGridCell(raycaster, 5)).toEqual({ r: 2, c: 2 });
      expect(raycastGridCell(raycaster, 7)).toEqual({ r: 3, c: 3 });
    }

    // 3. Parallel ray (dy === 0) and upward ray pointing away from plane return null!
    expect(intersectBoardPlane({ ray: { origin: { x: 0, y: 4, z: 0 }, direction: { x: 1, y: 0, z: 0 } } })).toBeNull();
    expect(intersectBoardPlane({ ray: { origin: { x: 0, y: 4, z: 0 }, direction: { x: 0, y: 1, z: 0 } } })).toBeNull();
    expect(intersectBoardPlane(null)).toBeNull();
  });

  test('WAVE 25 PBR DataTextures (alabasterTextures.js): luminous sunlit cream travertine (zero muddy dark brown!), silky wave water, broad visible mist/shadow & strict border alpha === 0', () => {
    const { getAlabasterTextures } = require('../../components/three/alabasterTextures');
    const t1 = getAlabasterTextures(THREE);
    const t2 = getAlabasterTextures(THREE);
    expect(t2).toBe(t1); // Strictly cached!

    const requiredKeys = [
      'travertineAlbedo',
      'travertineNormal',
      'travertineRoughness',
      'tileTopAlbedo',
      'tileTopNormal',
      'seaGlassWaterAlbedo',
      'seaGlassWaterNormal',
      'mistShadowAlpha',
      'mistCloudAlpha',
      'glowHaloAlpha',
      'goldenBeamAlpha',
    ];
    requiredKeys.forEach((k) => {
      expect(t1[k]).toBeInstanceOf(THREE.DataTexture);
      expect(t1[k].image.data.length).toBeGreaterThan(0);
    });

    expect(t1.travertineAlbedo.image.width).toBe(256);
    expect(t1.travertineNormal.image.width).toBe(256);
    expect(t1.tileTopAlbedo.image.width).toBe(256);
    expect(t1.seaGlassWaterAlbedo.image.width).toBe(256);

    // Monolithic seamless floor pavement: tileTopAlbedo matches travertineAlbedo identically (ZERO checkerboard gutter!)
    expect(t1.tileTopAlbedo.image.data[0]).toBe(t1.travertineAlbedo.image.data[0]);
    expect(t1.tileTopAlbedo.image.data[1]).toBe(t1.travertineAlbedo.image.data[1]);
    expect(t1.tileTopAlbedo.image.data[2]).toBe(t1.travertineAlbedo.image.data[2]);

    // Strict Zero-Edge RGBA Guarantee: EVERY border pixel (x=0, w-1, y=0, h-1) MUST have alpha === 0!
    for (const alphaKey of ['mistShadowAlpha', 'mistCloudAlpha', 'glowHaloAlpha', 'goldenBeamAlpha']) {
      const tex = t1[alphaKey];
      expect(tex.format).toBe(THREE.RGBAFormat);
      expect(tex.premultipliedAlpha).toBe(false);
      const { data, width, height } = tex.image;
      let maxBorderAlpha = 0;
      for (let x = 0; x < width; x += 1) {
        const aTop = data[(0 * width + x) * 4 + 3];
        const aBot = data[((height - 1) * width + x) * 4 + 3];
        if (aTop > maxBorderAlpha) maxBorderAlpha = aTop;
        if (aBot > maxBorderAlpha) maxBorderAlpha = aBot;
      }
      for (let y = 0; y < height; y += 1) {
        const aLeft = data[(y * width + 0) * 4 + 3];
        const aRight = data[(y * width + (width - 1)) * 4 + 3];
        if (aLeft > maxBorderAlpha) maxBorderAlpha = aLeft;
        if (aRight > maxBorderAlpha) maxBorderAlpha = aRight;
      }
      expect(maxBorderAlpha).toBe(0);

      const centerAlpha = data[((height >> 1) * width + (width >> 1)) * 4 + 3];
      expect(centerAlpha).toBeGreaterThan(140);
    }

    // Broad visible floating shadow & lush clouds at mid-radius (r = 0.25 from center!)
    const sImg = t1.mistShadowAlpha.image;
    const midShadowAlpha = sImg.data[((sImg.height >> 1) * sImg.width + Math.floor(sImg.width * 0.72)) * 4 + 3];
    expect(midShadowAlpha).toBeGreaterThan(40);

    // Photorealistic veined Italian cream travertine: sunlit warm cream (R > B) with real natural marble contrast!
    const travData = t1.travertineAlbedo.image.data;
    let minTravR = 255;
    let maxTravR = 0;
    let rSum = 0;
    let bSum = 0;
    for (let i = 0; i < travData.length; i += 4) {
      if (travData[i] < minTravR) minTravR = travData[i];
      if (travData[i] > maxTravR) maxTravR = travData[i];
      rSum += travData[i];
      bSum += travData[i + 2];
    }
    expect(maxTravR).toBeGreaterThanOrEqual(235);
    expect(maxTravR - minTravR).toBeGreaterThanOrEqual(40);
    expect(rSum / (travData.length / 4) - bSum / (travData.length / 4)).toBeGreaterThanOrEqual(12);

    t1.disposeAll();
  });

  test('WAVE 27 Blender Cycles Multi-Bounce RGB GI Citadel Kit decodes cleanly with cool-lavender crevice AO, baroque wax stele, 3-shard crystal cluster, temple tower/cantilever & unoccluded obsidianPool chasm', () => {
    const { buildBakedGroup, disposeBakedGroup } = require('../../components/three/meshLoader');
    const { SPLASH_DIORAMA_MESH } = require('../../assets/models/splashDioramaMesh');
    const { HUB_DIORAMA_MESH } = require('../../assets/models/hubDioramaMesh');
    const { LIGHTHOUSE_DIORAMA_MESH } = require('../../assets/models/lighthouseDioramaMesh');
    const { UNDERMAP_KIT_MESHES } = require('../../assets/models/underMapKitMeshes');

    const matMap = {
      alabaster: new THREE.MeshStandardMaterial({ color: 0xFFFBF0, vertexColors: true }),
      tileTop: new THREE.MeshStandardMaterial({ color: 0xFFFBF0, vertexColors: true }),
      shadedStone: new THREE.MeshStandardMaterial({ color: 0xA89884, vertexColors: true }),
      darkSlateRim: new THREE.MeshStandardMaterial({ color: 0x4E555E, vertexColors: true }),
      obsidianPool: new THREE.MeshStandardMaterial({ color: 0x05080D, roughness: 0.05 }),
      brass: new THREE.MeshStandardMaterial({ color: 0xD4A84B, vertexColors: true }),
      lanternGlow: new THREE.MeshStandardMaterial({ color: 0xFFE9A8, emissive: 0xF2C249 }),
      crimsonWax: new THREE.MeshStandardMaterial({ color: 0xCE2B2B, vertexColors: false }),
      crystalShell: new THREE.MeshStandardMaterial({ color: 0x5CF6F0, transparent: true, opacity: 0.78 }),
      crystalCore: new THREE.MeshStandardMaterial({ color: 0xE4FFFE, emissive: 0x80FFF9 }),
      riftGlow: new THREE.MeshStandardMaterial({ color: 0xE6301C, emissive: 0xE6301C }),
      waterSurface: new THREE.MeshStandardMaterial({ color: 0x6BB6BA, transparent: true, opacity: 0.62 }),
    };

    const verifyModel = (modelData, requireGIContrast = true) => {
      expect(modelData.parts.length).toBeGreaterThan(0);
      modelData.parts.forEach((p) => {
        expect(typeof p.vc).toBe('string');
        expect(p.vc.length).toBeGreaterThan(0);
      });

      const grp = buildBakedGroup(THREE, modelData, matMap);
      expect(grp.children.length).toBeGreaterThan(0);
      let minC = Infinity;
      let maxC = -Infinity;
      let minChannel = Infinity;
      let nonFinite = 0;
      let totalVerts = 0;

      grp.children.forEach((mesh) => {
        const pos = mesh.geometry.getAttribute('position');
        const norm = mesh.geometry.getAttribute('normal');
        const uv = mesh.geometry.getAttribute('uv');
        const col = mesh.geometry.getAttribute('color');
        const idx = mesh.geometry.getIndex();
        expect(pos.count).toBeGreaterThan(0);
        expect(norm.count).toBe(pos.count);
        expect(uv.count).toBe(pos.count);
        expect(col.count).toBe(pos.count);
        expect(idx.count).toBeGreaterThan(0);
        expect(idx.count % 3).toBe(0);
        totalVerts += pos.count;

        for (let i = 0; i < pos.array.length; i += 1) {
          if (!Number.isFinite(pos.array[i])) nonFinite += 1;
        }
        for (let i = 0; i < col.count; i += 1) {
          const r = col.getX(i);
          const g = col.getY(i);
          const b = col.getZ(i);
          const lo = Math.min(r, g, b);
          if (lo < minChannel) minChannel = lo;
          if (r < minC) minC = r;
          if (r > maxC) maxC = r;
        }
      });

      expect(nonFinite).toBe(0);
      expect(minChannel).toBeGreaterThanOrEqual(0.30);
      expect(totalVerts).toBeGreaterThan(12);
      if (requireGIContrast) {
        expect(minC).toBeLessThan(0.92);
        expect(maxC).toBeGreaterThan(0.92);
      }
      disposeBakedGroup(grp);
    };

    verifyModel(SPLASH_DIORAMA_MESH, true);
    verifyModel(HUB_DIORAMA_MESH, true);
    verifyModel(LIGHTHOUSE_DIORAMA_MESH, true);

    const expectedKitKeys = [
      'tilePlinth',
      'tilePlinthTall',
      'tierStairs',
      'wallFortress',
      'perimeterTempleWall',
      'perimeterTempleTower',
      'perimeterCantileverBridge',
      'frontChannelLedge',
      'perimeterTowerCorner',
      'perimeterGrandStair',
      'perimeterStairWall',
      'perimeterStairCorner',
      'perimeterArchWall',
      'perimeterParapetWall',
      'totemLantern',
      'totemCrystal',
      'totemWaxObelisk',
      'totemMoonSpire',
      'totemSundial',
      'aqueductBridge',
      'breachBasin',
      'relayMedallion',
    ];
    expectedKitKeys.forEach((k) => {
      expect(UNDERMAP_KIT_MESHES[k]).toBeTruthy();
      verifyModel(UNDERMAP_KIT_MESHES[k], k !== 'tilePlinth' && k !== 'tilePlinthTall');
    });

    // Dual-layer refractive gem-cut quartz crystal cluster exports BOTH crystalShell & crystalCore!
    const crystalMats = UNDERMAP_KIT_MESHES.totemCrystal.parts.map((p) => p.material);
    expect(crystalMats).toContain('crystalShell');
    expect(crystalMats).toContain('crystalCore');

    // Unoccluded obsidianPool inside breachBasin sits cleanly ABOVE y = 0.02 (zero islandBase bleed!)
    const breachGrp = buildBakedGroup(THREE, UNDERMAP_KIT_MESHES.breachBasin, matMap);
    const poolMesh = breachGrp.children.find((m) => m.name.includes('obsidianPool'));
    expect(poolMesh).toBeTruthy();
    let maxPoolY = -Infinity;
    const poolPos = poolMesh.geometry.getAttribute('position');
    for (let i = 0; i < poolPos.count; i += 1) {
      if (poolPos.getY(i) > maxPoolY) maxPoolY = poolPos.getY(i);
    }
    expect(maxPoolY).toBeGreaterThan(0.03);
    expect(maxPoolY).toBeLessThan(0.12);
    disposeBakedGroup(breachGrp);

    const breachMats = UNDERMAP_KIT_MESHES.breachBasin.parts.map((p) => p.material);
    expect(breachMats).toContain('darkSlateRim');
    expect(breachMats).toContain('obsidianPool');
    expect(breachMats).toContain('riftGlow');
    expect(breachMats).not.toContain('crimsonWax');

    Object.values(matMap).forEach((m) => m.dispose());
  });
});

