/**
 * AlabasterHubScene - Real-time Three.js carved warm-alabaster Watchtower &
 * Sea-Glass Reflecting Courtyard Island ("Alabaster & Rain", Monument Valley aesthetic).
 *
 * Powers both SplashScreen (gently auto-orbiting diorama) and DeskScreen
 * (interactive horizontal drag-to-orbit + gyro parallax + live 3D->2D projected callout pins).
 */
import React, { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import ThreeStageView from './ThreeStageView';
import { dampValue, projectWorldToScreen } from '../../utils/iso3DMath';

export default function AlabasterHubScene({
  style,
  sceneName = 'alabaster_hub',
  reducedMotion = false,
  interactive = true,
  autoRotateSpeed = 0.12,
  enableGyro = true,
  cameraDistance = 11.8,
  cameraY = 6.55,
  lookAtY = 1.0,
  onAnchorsProjected,
  testID = 'alabaster-hub-3d',
}) {
  const dragRef = useRef({ active: false, lastX: 0, targetAzimuth: Math.PI / 4, currentAzimuth: Math.PI / 4 });
  const anchorsCallbackRef = useRef(onAnchorsProjected);
  anchorsCallbackRef.current = onAnchorsProjected;

  const sceneObjectsRef = useRef(null);
  const lastProjRef = useRef({ ts: 0, sig: '' });

  const handleSetup = useCallback(({ THREE, scene, camera, width, height }) => {
    // ── Monument Valley Warm Alabaster Lighting ──
    const hemi = new THREE.HemisphereLight(0xDCE8F2, 0x627382, 1.25);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xFFF3DE, 1.38);
    sun.position.set(7, 13, 8);
    scene.add(sun);

    const rim = new THREE.DirectionalLight(0xA6C6DC, 0.55);
    rim.position.set(-8, 5, -7);
    scene.add(rim);

    // ── Shared Sculpted Alabaster & Accent Materials ──
    const alabasterLit = new THREE.MeshStandardMaterial({
      color: 0xEFE8DC,
      roughness: 0.78,
      metalness: 0.04,
    });
    const alabasterMid = new THREE.MeshStandardMaterial({
      color: 0xD7CDBE,
      roughness: 0.84,
      metalness: 0.04,
    });
    const alabasterShadow = new THREE.MeshStandardMaterial({
      color: 0xAFA392,
      roughness: 0.88,
      metalness: 0.05,
    });
    const slateRoof = new THREE.MeshStandardMaterial({
      color: 0x5B6E7F,
      roughness: 0.72,
      metalness: 0.08,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xD9A438,
      roughness: 0.32,
      metalness: 0.68,
    });
    const amberGlowMat = new THREE.MeshStandardMaterial({
      color: 0xFFE699,
      emissive: 0xF2C249,
      emissiveIntensity: 1.5,
      roughness: 0.18,
    });
    const seaGlassMat = new THREE.MeshStandardMaterial({
      color: 0x56C7C2,
      emissive: 0x2F9C97,
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.15,
      transparent: true,
      opacity: 0.88,
    });
    const canalCyanMat = new THREE.MeshStandardMaterial({
      color: 0x7DF4EC,
      emissive: 0x44E2D9,
      emissiveIntensity: 1.15,
      roughness: 0.18,
    });
    const crimsonWaxMat = new THREE.MeshStandardMaterial({
      color: 0xB22A2A,
      emissive: 0x6E1414,
      emissiveIntensity: 0.35,
      roughness: 0.36,
      metalness: 0.08,
    });
    const recessMat = new THREE.MeshStandardMaterial({
      color: 0x3D4955,
      roughness: 0.9,
    });

    const island = new THREE.Group();
    scene.add(island);

    // ── 1. Multi-Level Floating Carved Alabaster Plinth Island ──
    const baseMain = new THREE.Mesh(new THREE.BoxGeometry(4.4, 0.52, 4.4), alabasterMid);
    baseMain.position.set(0, -0.26, 0);
    island.add(baseMain);

    const baseLip = new THREE.Mesh(new THREE.BoxGeometry(4.56, 0.14, 4.56), alabasterLit);
    baseLip.position.set(0, 0.02, 0);
    island.add(baseLip);

    // Tapered sculptural underside prism (floating island silhouette)
    const underPrism = new THREE.Mesh(new THREE.CylinderGeometry(2.65, 1.35, 0.95, 4), alabasterShadow);
    underPrism.rotation.y = Math.PI / 4;
    underPrism.position.set(0, -0.96, 0);
    island.add(underPrism);

    const underTip = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 0.18, 0.55, 4), alabasterShadow);
    underTip.rotation.y = Math.PI / 4;
    underTip.position.set(0, -1.68, 0);
    island.add(underTip);

    // Soft feathered 4-ring concentric radial mist shadow (zero hard oval edge)
    const shadowGroup = new THREE.Group();
    shadowGroup.position.set(0, -2.4, 0);
    const shadowMaterials = [];
    const shadowLayers = [
      { r: 1.55, op: 0.095 },
      { r: 2.1, op: 0.068 },
      { r: 2.68, op: 0.042 },
      { r: 3.3, op: 0.02 },
    ];
    shadowLayers.forEach(({ r, op }, idx) => {
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x2F4050,
        transparent: true,
        opacity: op,
        depthWrite: false,
      });
      shadowMaterials.push(sMat);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 32), sMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = idx * 0.002;
      shadowGroup.add(disc);
    });
    scene.add(shadowGroup);

    // ── 2. Upper Watchtower Terrace & Carved Belfry (Anchor: Case 001) ──
    const upperDeck = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.44, 2.05), alabasterLit);
    upperDeck.position.set(-0.98, 0.3, -0.98);
    island.add(upperDeck);

    const towerShaft = new THREE.Mesh(new THREE.BoxGeometry(1.18, 2.25, 1.18), alabasterLit);
    towerShaft.position.set(-1.02, 1.64, -1.02);
    island.add(towerShaft);

    // Carved cornice bands
    const corniceLow = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.14, 1.32), alabasterMid);
    corniceLow.position.set(-1.02, 1.12, -1.02);
    island.add(corniceLow);
    const corniceTop = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.16, 1.36), alabasterMid);
    corniceTop.position.set(-1.02, 2.74, -1.02);
    island.add(corniceTop);

    // Tall recessed lancet windows on two visible facades
    const winA = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.72, 0.08), recessMat);
    winA.position.set(-1.02, 1.88, -0.42);
    island.add(winA);
    const winB = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.24), recessMat);
    winB.position.set(-0.42, 1.88, -1.02);
    island.add(winB);

    // Open Belfry Pavilion (4 slender alabaster corner pillars)
    const pillarGeo = new THREE.BoxGeometry(0.14, 0.78, 0.14);
    const pillarOffsets = [[-0.44, -0.44], [0.44, -0.44], [-0.44, 0.44], [0.44, 0.44]];
    pillarOffsets.forEach(([ox, oz]) => {
      const p = new THREE.Mesh(pillarGeo, alabasterLit);
      p.position.set(-1.02 + ox, 3.21, -1.02 + oz);
      island.add(p);
    });

    // Belfry lantern core & flickering golden PointLight
    const lanternCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), amberGlowMat);
    lanternCore.position.set(-1.02, 3.2, -1.02);
    island.add(lanternCore);

    const lanternRing = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 20), brassMat);
    lanternRing.rotation.x = Math.PI / 2;
    lanternRing.position.set(-1.02, 3.2, -1.02);
    island.add(lanternRing);

    const lanternLight = new THREE.PointLight(0xF5C95D, 2.2, 7.5, 1.6);
    lanternLight.position.set(-1.02, 3.25, -1.02);
    island.add(lanternLight);

    // Stepped pyramid roof + brass spire finial
    const roofCap = new THREE.Mesh(new THREE.ConeGeometry(0.96, 0.72, 4), slateRoof);
    roofCap.rotation.y = Math.PI / 4;
    roofCap.position.set(-1.02, 3.96, -1.02);
    island.add(roofCap);

    const finial = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.055, 0.42, 8), brassMat);
    finial.position.set(-1.02, 4.46, -1.02);
    island.add(finial);

    // ── 3. Carved Ceremonial Steps & Coastal Archway ──
    for (let s = 0; s < 5; s += 1) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.1, 0.24), alabasterLit);
      step.position.set(-0.98, 0.48 - s * 0.088, 0.12 + s * 0.2);
      island.add(step);
    }

    // Minimalist sculptural coastal arch flanking the pool
    const archLeft = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.12, 0.22), alabasterLit);
    archLeft.position.set(0.34, 0.64, -1.45);
    island.add(archLeft);
    const archRight = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.12, 0.22), alabasterLit);
    archRight.position.set(1.42, 0.64, -1.45);
    island.add(archRight);
    const archBeam = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.22, 0.28), alabasterLit);
    archBeam.position.set(0.88, 1.24, -1.45);
    island.add(archBeam);

    // ── 4. Sea-Glass Reflecting Courtyard Pool & Luminous Amber Canal (Anchor: Daily Map) ──
    const poolFrame = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.16, 1.84), alabasterMid);
    poolFrame.position.set(0.86, 0.11, 0.68);
    island.add(poolFrame);

    const poolWater = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.12, 1.6), seaGlassMat);
    poolWater.position.set(0.86, 0.16, 0.68);
    island.add(poolWater);

    // Glowing sea-glass conduit inlay running into the courtyard
    const canalA = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 1.45), canalCyanMat);
    canalA.position.set(0.86, 0.13, -0.78);
    island.add(canalA);

    const canalB = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.06, 0.14), amberGlowMat);
    canalB.position.set(-0.18, 0.13, 0.68);
    island.add(canalB);

    // Floating brass lantern beacon beside the reflecting pool
    const poolPost = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.07, 0.72, 8), alabasterLit);
    poolPost.position.set(1.76, 0.48, 1.46);
    island.add(poolPost);
    const poolGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), canalCyanMat);
    poolGem.position.set(1.76, 0.94, 1.46);
    island.add(poolGem);

    // ── 5. Sculpted Crimson Wax-Seal Obelisk Monument (Anchor: Archive) ──
    const obeliskBase = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.26, 0.86), alabasterLit);
    obeliskBase.position.set(-1.34, 0.22, 1.38);
    island.add(obeliskBase);

    const obeliskTrim = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.62), brassMat);
    obeliskTrim.position.set(-1.34, 0.39, 1.38);
    island.add(obeliskTrim);

    const crimsonObelisk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.24, 1.05, 4), crimsonWaxMat);
    crimsonObelisk.rotation.y = Math.PI / 4;
    crimsonObelisk.position.set(-1.34, 0.96, 1.38);
    island.add(crimsonObelisk);

    // 3D anchor nodes attached to island so they rotate/bob cleanly with the monument
    const caseNode = new THREE.Object3D();
    caseNode.position.set(-1.02, 3.65, -1.02);
    island.add(caseNode);

    const dailyNode = new THREE.Object3D();
    dailyNode.position.set(1.15, 0.75, 0.75);
    island.add(dailyNode);

    const archiveNode = new THREE.Object3D();
    archiveNode.position.set(-1.34, 1.55, 1.38);
    island.add(archiveNode);

    // Camera framing
    const aspect = width / Math.max(1, height);
    camera.fov = aspect < 0.72 ? 33 : 29;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    sceneObjectsRef.current = {
      island,
      lanternCore,
      lanternLight,
      poolWater,
      poolGem,
      crimsonObelisk,
      shadowGroup,
      caseNode,
      dailyNode,
      archiveNode,
      scratchVec: new THREE.Vector3(),
    };

    return () => {
      sceneObjectsRef.current = null;
      [
        alabasterLit, alabasterMid, alabasterShadow, slateRoof, brassMat,
        amberGlowMat, seaGlassMat, canalCyanMat, crimsonWaxMat, recessMat,
        ...shadowMaterials,
      ].forEach((m) => m.dispose?.());
    };
  }, []);

  const handleFrame = useCallback(({ camera, width, height, elapsed, delta, gyro }) => {
    const objs = sceneObjectsRef.current;
    if (!objs) return;

    const drag = dragRef.current;
    if (!drag.active && !reducedMotion && autoRotateSpeed) {
      drag.targetAzimuth += autoRotateSpeed * delta;
    }
    drag.currentAzimuth = dampValue(drag.currentAzimuth, drag.targetAzimuth, 7.5, delta);

    const gx = Number(gyro?.x) || 0;
    const gy = Number(gyro?.y) || 0;
    const azimuth = drag.currentAzimuth + gx * 0.14;
    const radius = cameraDistance;
    const camY = cameraY + gy * 0.65;

    camera.position.set(
      Math.cos(azimuth) * radius,
      camY,
      Math.sin(azimuth) * radius,
    );
    camera.lookAt(0, lookAtY, 0);
    camera.updateMatrixWorld();

    // Gentle sculptural float & shimmering water / lantern breath
    if (!reducedMotion) {
      const bob = Math.sin(elapsed * 0.95) * 0.085;
      objs.island.position.y = bob;
      objs.shadowGroup.scale.setScalar(1 - bob * 0.16);
      objs.lanternCore.rotation.y = elapsed * 0.75;
      objs.lanternLight.intensity = 2.1 + Math.sin(elapsed * 4.2) * 0.24;
      objs.poolGem.rotation.y = -elapsed * 1.1;
      objs.poolGem.position.y = 0.94 + Math.sin(elapsed * 1.8) * 0.04;
      objs.poolWater.material.emissiveIntensity = 0.42 + Math.sin(elapsed * 1.6) * 0.12;
      objs.crimsonObelisk.rotation.y = Math.PI / 4 + Math.sin(elapsed * 0.6) * 0.08;
    }

    // Project 3D monument anchors to 2D screen coordinates (throttled cleanly to ~15fps or >= 2px delta)
    if (typeof anchorsCallbackRef.current === 'function') {
      const now = Date.now();
      if (now - lastProjRef.current.ts >= 65) {
        objs.island.updateMatrixWorld(true);
        const projNode = (node) => {
          node.getWorldPosition(objs.scratchVec);
          return projectWorldToScreen(objs.scratchVec, camera, width, height);
        };
        const caseAnchor = projNode(objs.caseNode);
        const dailyAnchor = projNode(objs.dailyNode);
        const archiveAnchor = projNode(objs.archiveNode);
        const sig = [
          Math.round(caseAnchor.x / 2), Math.round(caseAnchor.y / 2),
          Math.round(dailyAnchor.x / 2), Math.round(dailyAnchor.y / 2),
          Math.round(archiveAnchor.x / 2), Math.round(archiveAnchor.y / 2),
        ].join(',');
        if (sig !== lastProjRef.current.sig) {
          lastProjRef.current = { ts: now, sig };
          anchorsCallbackRef.current({ caseAnchor, dailyAnchor, archiveAnchor });
        }
      }
    }
  }, [reducedMotion, autoRotateSpeed, cameraDistance, cameraY, lookAtY]);

  const handlePointerDown = useCallback(({ x }) => {
    if (!interactive) return;
    dragRef.current.active = true;
    dragRef.current.lastX = x;
  }, [interactive]);

  const handlePointerMove = useCallback(({ x }) => {
    if (!interactive || !dragRef.current.active) return;
    const dx = x - dragRef.current.lastX;
    dragRef.current.lastX = x;
    dragRef.current.targetAzimuth -= dx * 0.0085;
  }, [interactive]);

  const handlePointerUp = useCallback(() => {
    dragRef.current.active = false;
  }, []);

  return (
    <ThreeStageView
      style={[styles.stage, style]}
      sceneName={sceneName}
      reducedMotion={reducedMotion}
      enableGyro={enableGyro}
      onSetup={handleSetup}
      onFrame={handleFrame}
      onPointerDown={interactive ? handlePointerDown : undefined}
      onPointerMove={interactive ? handlePointerMove : undefined}
      onPointerUp={interactive ? handlePointerUp : undefined}
      testID={testID}
      fallback={<View style={styles.fallback} />}
    />
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
  },
  fallback: {
    flex: 1,
  },
});
