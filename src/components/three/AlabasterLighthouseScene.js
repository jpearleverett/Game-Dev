/**
 * AlabasterLighthouseScene - Hybrid Live Three.js 3D Dawn Atmosphere + Ultra-Soft
 * Circular SVG RadialGradient Dawn Halo + Painterly True-Alpha `cloud_mist_dawn.png`
 * Wisps + +10% Scaled Unclipped Coastal Travertine Lighthouse (`diorama_sealed.png`)
 * for SealedScreen (Wave 27 - zero hard UFO oval glow, zero bottom vertex clipping!).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import ThreeStageView from './ThreeStageView';
import { getAlabasterTextures } from './alabasterTextures';
import { ALABASTER_ASSETS } from '../../assets/alabasterAssets';

const LIGHTHOUSE_ASPECT = 694 / 807;
const CAN_RENDER_RADIAL_SVG = Boolean(Svg && Defs && RadialGradient && Stop && Circle);

export default function AlabasterLighthouseScene({
  style,
  sceneName = 'alabaster_lighthouse',
  reducedMotion = false,
  enableGyro = true,
  testID = 'alabaster-lighthouse-3d',
}) {
  const [stageSize, setStageSize] = useState({ width: 380, height: 368 });
  const bobAnim = useRef(new Animated.Value(0)).current;
  const driftAnim = useRef(new Animated.Value(0)).current;
  const parallaxX = useRef(new Animated.Value(0)).current;
  const objsRef = useRef(null);

  useEffect(() => {
    if (reducedMotion) {
      bobAnim.setValue(0);
      driftAnim.setValue(0);
      return undefined;
    }
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bobAnim, { toValue: -3, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bobAnim, { toValue: 3, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const driftLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(driftAnim, { toValue: 8, duration: 5400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(driftAnim, { toValue: -8, duration: 5400, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    bobLoop.start();
    driftLoop.start();
    return () => {
      bobLoop.stop();
      driftLoop.stop();
    };
  }, [bobAnim, driftAnim, reducedMotion]);

  // Live Three.js 3D Stage: subtle ambient dawn depth wisps (ZERO hard-edged horizontal oval glow!)
  const handleSetup = useCallback(({ THREE, scene, camera, width, height }) => {
    const tex = getAlabasterTextures(THREE);
    const aspect = Math.max(0.5, width / Math.max(1, height));
    camera.fov = 34;
    camera.aspect = aspect;
    camera.near = 0.5;
    camera.far = 100;
    camera.position.set(0, 0, 10.5);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    const disposables = [];
    const cloudSprites = [];
    [
      { x: -2.2, y: -1.1, z: -0.4, sx: 4.0, sy: 1.7, op: 0.24, phase: 0.2, speed: 0.16 },
      { x: 2.25, y: -1.0, z: -0.4, sx: 3.9, sy: 1.65, op: 0.22, phase: 2.0, speed: 0.14 },
    ].forEach((cd) => {
      const cMat = new THREE.SpriteMaterial({
        map: tex.mistCloudAlpha,
        color: 0xFFFBF2,
        transparent: true,
        opacity: cd.op,
        alphaTest: 0.002,
        depthWrite: false,
      });
      disposables.push(cMat);
      const sp = new THREE.Sprite(cMat);
      sp.position.set(cd.x, cd.y, cd.z);
      sp.scale.set(cd.sx, cd.sy, 1);
      scene.add(sp);
      cloudSprites.push({ sprite: sp, baseX: cd.x, phase: cd.phase, speed: cd.speed });
    });

    objsRef.current = { cloudSprites };

    return () => {
      objsRef.current = null;
      disposables.forEach((d) => d.dispose?.());
    };
  }, []);

  const handleFrame = useCallback(({ camera, width, height, elapsed, gyro }) => {
    const objs = objsRef.current;
    if (!objs) return;

    const aspect = Math.max(0.5, width / Math.max(1, height));
    if (Math.abs(camera.aspect - aspect) > 0.002) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }

    const gx = Number(gyro?.x) || 0;
    if (!reducedMotion) {
      parallaxX.setValue(gx * 6);
      objs.cloudSprites.forEach((c) => {
        c.sprite.position.x = c.baseX + Math.sin(elapsed * c.speed + c.phase) * 0.18 + gx * 0.2;
      });
    }
  }, [reducedMotion, parallaxX]);

  // Scale diorama_sealed.png up +10% while preserving 100% unclipped bottom diamond vertex!
  const safeW = Math.max(260, stageSize.width || 380);
  const safeH = Math.max(280, stageSize.height || 368);
  const imgH = Math.min(safeH - 18, (safeW * 0.80) / LIGHTHOUSE_ASPECT);
  const imgW = imgH * LIGHTHOUSE_ASPECT;
  const imgLeft = (safeW - imgW) / 2;
  const imgTop = (safeH - imgH) / 2;

  const haloSize = 340;
  const haloLeft = Math.round(imgLeft + imgW * 0.5 - haloSize / 2);
  const haloTop = Math.round(imgTop + imgH * 0.155 - haloSize / 2);

  const cloudBackW = Math.round(safeW * 1.32);
  const cloudBackH = Math.round(cloudBackW * (506 / 900));
  const cloudFrontW = Math.round(safeW * 1.24);
  const cloudFrontH = Math.round(cloudFrontW * (506 / 900));

  return (
    <View
      style={[styles.stage, style]}
      onLayout={(ev) => {
        const { width, height } = ev?.nativeEvent?.layout || {};
        const nw = Math.round(width || 0);
        const nh = Math.round(height || 0);
        if (nw > 0 && nh > 0) {
          setStageSize((prev) => (prev.width === nw && prev.height === nh ? prev : { width: nw, height: nh }));
        }
      }}
    >
      {/* Live Real-Time Three.js 3D Stage */}
      <ThreeStageView
        style={StyleSheet.absoluteFill}
        sceneName={sceneName}
        reducedMotion={reducedMotion}
        enableGyro={enableGyro}
        onSetup={handleSetup}
        onFrame={handleFrame}
        testID={testID}
        fallback={<View style={styles.fallback} />}
      />

      {/* Ultra-soft seamless circular SVG RadialGradient dawn glow behind cupola (ZERO oval edge!) */}
      {CAN_RENDER_RADIAL_SVG ? (
        <View
          pointerEvents="none"
          style={[styles.radialGlowWrap, { left: haloLeft, top: haloTop, width: haloSize, height: haloSize }]}
        >
          <Svg width={haloSize} height={haloSize} viewBox="0 0 340 340">
            <Defs>
              <RadialGradient id="sealedDawnHalo" cx="50%" cy="50%" r="50%">
                <Stop offset="0%" stopColor="#FFF3D2" stopOpacity="0.26" />
                <Stop offset="34%" stopColor="#FFF3D2" stopOpacity="0.11" />
                <Stop offset="68%" stopColor="#FFF3D2" stopOpacity="0.03" />
                <Stop offset="100%" stopColor="#FFF3D2" stopOpacity="0" />
              </RadialGradient>
            </Defs>
            <Circle cx="170" cy="170" r="170" fill="url(#sealedDawnHalo)" />
          </Svg>
        </View>
      ) : null}

      {/* Painterly Sunlit Cream Dawn Cloud Layer 1 (BEHIND mid/lower lighthouse flanks) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cloudLayer,
          {
            width: cloudBackW,
            height: cloudBackH,
            left: (safeW - cloudBackW) / 2,
            top: Math.round(imgTop + imgH * 0.34),
            opacity: 0.72,
            transform: [{ translateX: driftAnim }],
          },
        ]}
      >
        <Image
          source={ALABASTER_ASSETS.cloud_mist_dawn}
          style={styles.lighthouseImg}
          resizeMode="contain"
          fadeDuration={0}
        />
      </Animated.View>

      {/* Unclipped +10% Scaled Studio-Sculpted Coastal Travertine Lighthouse Diorama */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.lighthouseLayer,
          {
            left: imgLeft,
            top: imgTop,
            width: imgW,
            height: imgH,
            transform: [{ translateX: parallaxX }, { translateY: bobAnim }],
          },
        ]}
      >
        <Image
          source={ALABASTER_ASSETS.diorama_sealed}
          style={styles.lighthouseImg}
          resizeMode="contain"
          fadeDuration={0}
        />
      </Animated.View>

      {/* Painterly Sunlit Cream Dawn Cloud Layer 2 (SOFTLY KISSING lower flanks without slicing diamond tip!) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.cloudLayer,
          {
            width: cloudFrontW,
            height: cloudFrontH,
            left: (safeW - cloudFrontW) / 2,
            top: Math.round(imgTop + imgH * 0.56),
            opacity: 0.48,
            transform: [{ translateX: Animated.multiply(driftAnim, -0.7) }],
          },
        ]}
      >
        <Image
          source={ALABASTER_ASSETS.cloud_mist_dawn}
          style={styles.lighthouseImg}
          resizeMode="contain"
          fadeDuration={0}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    position: 'relative',
    overflow: 'visible',
  },
  fallback: {
    flex: 1,
  },
  radialGlowWrap: {
    position: 'absolute',
  },
  cloudLayer: {
    position: 'absolute',
  },
  lighthouseLayer: {
    position: 'absolute',
  },
  lighthouseImg: {
    width: '100%',
    height: '100%',
  },
});
