/**
 * AlabasterLighthouseScene - Real-time Three.js carved alabaster coastal lighthouse
 * with spiral stairs, calm sea-glass water basin, and a slowly sweeping warm golden
 * dawn lantern beam for SealedScreen.
 */
import React, { useCallback, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import ThreeStageView from './ThreeStageView';

export default function AlabasterLighthouseScene({
  style,
  sceneName = 'alabaster_lighthouse',
  reducedMotion = false,
  enableGyro = true,
  testID = 'alabaster-lighthouse-3d',
}) {
  const objsRef = useRef(null);

  const handleSetup = useCallback(({ THREE, scene, camera, width, height }) => {
    // Soft sunlit morning dawn lighting
    const hemi = new THREE.HemisphereLight(0xF6F2EA, 0x8BA0B0, 1.38);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xFFF4DC, 1.4);
    sun.position.set(6, 12, 7);
    scene.add(sun);

    const alabasterLit = new THREE.MeshStandardMaterial({ color: 0xF3EDE2, roughness: 0.76, metalness: 0.04 });
    const alabasterMid = new THREE.MeshStandardMaterial({ color: 0xDDD3C4, roughness: 0.82, metalness: 0.04 });
    const slateMat = new THREE.MeshStandardMaterial({ color: 0x627789, roughness: 0.7, metalness: 0.08 });
    const brassMat = new THREE.MeshStandardMaterial({ color: 0xD8A437, roughness: 0.28, metalness: 0.72 });
    const waterMat = new THREE.MeshStandardMaterial({
      color: 0x6FD3CE,
      emissive: 0x39A8A3,
      emissiveIntensity: 0.32,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.86,
    });
    const lanternMat = new THREE.MeshStandardMaterial({
      color: 0xFFF3C4,
      emissive: 0xF2C249,
      emissiveIntensity: 1.85,
      roughness: 0.12,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xF8D57E,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const monument = new THREE.Group();
    scene.add(monument);

    // Circular carved stone sea-glass basin base
    const basinRing = new THREE.Mesh(new THREE.CylinderGeometry(2.35, 2.05, 0.36, 28), alabasterMid);
    basinRing.position.set(0, -0.18, 0);
    monument.add(basinRing);

    const waterDisc = new THREE.Mesh(new THREE.CylinderGeometry(2.12, 2.12, 0.08, 28), waterMat);
    waterDisc.position.set(0, 0.02, 0);
    monument.add(waterDisc);

    // Soft feathered 4-ring concentric radial mist shadow melting into dawn mist
    const shadowGroup = new THREE.Group();
    shadowGroup.position.set(0, -0.82, 0);
    const shadowMaterials = [];
    [
      { r: 1.75, op: 0.075 },
      { r: 2.35, op: 0.052 },
      { r: 2.95, op: 0.032 },
      { r: 3.65, op: 0.015 },
    ].forEach(({ r, op }, idx) => {
      const sMat = new THREE.MeshBasicMaterial({
        color: 0x526575,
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

    // Stepped alabaster lighthouse pedestal
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.24, 0.42, 16), alabasterLit);
    plinth.position.set(0, 0.24, 0);
    monument.add(plinth);

    // Tapered carved alabaster lighthouse column
    const column = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.86, 2.65, 16), alabasterLit);
    column.position.set(0, 1.76, 0);
    monument.add(column);

    // Sculpted spiral staircase wrapping halfway around the lighthouse
    const stepGeo = new THREE.BoxGeometry(0.42, 0.08, 0.22);
    for (let i = 0; i < 14; i += 1) {
      const ang = i * 0.36;
      const r = 0.88 - i * 0.015;
      const step = new THREE.Mesh(stepGeo, alabasterMid);
      step.position.set(Math.cos(ang) * r, 0.34 + i * 0.16, Math.sin(ang) * r);
      step.rotation.y = -ang;
      monument.add(step);
    }

    // Upper gallery deck & brass railing ring
    const galleryDeck = new THREE.Mesh(new THREE.CylinderGeometry(0.78, 0.64, 0.18, 16), alabasterMid);
    galleryDeck.position.set(0, 3.12, 0);
    monument.add(galleryDeck);

    const railRing = new THREE.Mesh(new THREE.TorusGeometry(0.72, 0.028, 8, 24), brassMat);
    railRing.rotation.x = Math.PI / 2;
    railRing.position.set(0, 3.36, 0);
    monument.add(railRing);

    // Lantern glass chamber & glowing golden beacon
    const lanternGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.56, 12), lanternMat);
    lanternGlass.position.set(0, 3.48, 0);
    monument.add(lanternGlass);

    const dome = new THREE.Mesh(new THREE.ConeGeometry(0.54, 0.52, 12), slateMat);
    dome.position.set(0, 4.02, 0);
    monument.add(dome);

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.05, 0.34, 8), brassMat);
    spire.position.set(0, 4.42, 0);
    monument.add(spire);

    // Rotating warm golden light-beam pivot (twin opposed sweeping cones)
    const beamPivot = new THREE.Group();
    beamPivot.position.set(0, 3.48, 0);
    monument.add(beamPivot);

    const beamGeo = new THREE.ConeGeometry(0.92, 4.6, 18, 1, true);
    const beam1 = new THREE.Mesh(beamGeo, beamMat);
    beam1.rotation.z = Math.PI / 2;
    beam1.position.set(2.3, 0, 0);
    beamPivot.add(beam1);

    const beam2 = new THREE.Mesh(beamGeo, beamMat);
    beam2.rotation.z = -Math.PI / 2;
    beam2.position.set(-2.3, 0, 0);
    beamPivot.add(beam2);

    const beaconLight = new THREE.PointLight(0xF8D57E, 2.0, 9.0, 1.5);
    beaconLight.position.set(0, 3.55, 0);
    monument.add(beaconLight);

    const aspect = width / Math.max(1, height);
    camera.fov = aspect < 0.85 ? 32 : 28;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();

    objsRef.current = { monument, beamPivot, waterDisc, beaconLight, shadowGroup };

    return () => {
      objsRef.current = null;
      [alabasterLit, alabasterMid, slateMat, brassMat, waterMat, lanternMat, beamMat, ...shadowMaterials].forEach((m) => m.dispose?.());
    };
  }, []);

  const handleFrame = useCallback(({ camera, elapsed, gyro }) => {
    const objs = objsRef.current;
    if (!objs) return;
    const gx = Number(gyro?.x) || 0;
    const gy = Number(gyro?.y) || 0;
    const az = Math.PI / 4 + gx * 0.14;
    const radius = 10.6;
    camera.position.set(Math.cos(az) * radius, 4.9 + gy * 0.5, Math.sin(az) * radius);
    camera.lookAt(0, 1.9, 0);

    if (!reducedMotion) {
      objs.monument.position.y = Math.sin(elapsed * 0.85) * 0.06;
      objs.beamPivot.rotation.y = elapsed * 0.55;
      objs.waterDisc.material.emissiveIntensity = 0.28 + Math.sin(elapsed * 1.4) * 0.08;
      objs.beaconLight.intensity = 1.9 + Math.sin(elapsed * 2.5) * 0.2;
    }
  }, [reducedMotion]);

  return (
    <ThreeStageView
      style={[styles.stage, style]}
      sceneName={sceneName}
      reducedMotion={reducedMotion}
      enableGyro={enableGyro}
      onSetup={handleSetup}
      onFrame={handleFrame}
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
