/**
 * AlabasterHubScene - Hybrid Live Three.js 3D Atmospheric Stage + Studio-Sculpted
 * True-Alpha Italian Travertine Monument Valley Diorama ("Alabaster & Rain", Wave 27).
 *
 * - Splash (`variant="splash"`): ZERO detached grey oval shadow; layers 3 painterly
 *   true-alpha `cloud_mist_cool.png` wisps (behind flanks, gently kissing the lower stone
 *   rim, and drifting softly across the lower third behind the CTA pill) over live Three.js!
 * - Desk Hub (`variant="hub"`): Whisper-soft airy pale sky-slate floating shadow (`opacity: 0.13`),
 *   pixel-accurate landmarks strictly off the crimson wax seal & rampart parapet!
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, View } from 'react-native';
import ThreeStageView from './ThreeStageView';
import { getAlabasterTextures } from './alabasterTextures';
import { ALABASTER_ASSETS } from '../../assets/alabasterAssets';

const DIORAMA_SPEC = {
  splash: {
    source: ALABASTER_ASSETS.diorama_splash,
    aspect: 778 / 791,
    widthRatio: 0.72,
    topRatio: 0.285,
    lantern: { u: 0.388, v: 0.235 },
    anchors: {
      dailyAnchor: { u: 0.24, v: 0.56 },
      caseAnchor: { u: 0.46, v: 0.50 },
      archiveAnchor: { u: 0.76, v: 0.52 },
    },
  },
  hub: {
    source: ALABASTER_ASSETS.diorama_hub,
    aspect: 800 / 785,
    widthRatio: 0.74,
    topRatio: 0.355,
    lantern: { u: 0.402, v: 0.212 },
    anchors: {
      // Strictly on open terrace stonework - zero white dot covering red wax seal or parapet!
      dailyAnchor: { u: 0.245, v: 0.505 },
      caseAnchor: { u: 0.505, v: 0.465 },
      archiveAnchor: { u: 0.675, v: 0.485 },
    },
  },
};

function computeDioramaFrame(stageW, stageH, spec) {
  const safeW = Math.max(280, stageW || 412);
  const safeH = Math.max(360, stageH || 915);
  const maxImgW = safeW * spec.widthRatio;
  const maxImgH = safeH * 0.44;
  const imgW = Math.min(maxImgW, maxImgH * spec.aspect);
  const imgH = imgW / spec.aspect;
  const left = (safeW - imgW) / 2;
  const top = Math.min(safeH - imgH - 64, Math.max(96, safeH * spec.topRatio));
  return { left, top, imgW, imgH };
}

function projectSpecAnchors(stageW, stageH, spec, dx = 0, dy = 0) {
  const { left, top, imgW, imgH } = computeDioramaFrame(stageW, stageH, spec);
  const mapPt = ({ u, v }) => ({
    x: left + imgW * u + dx,
    y: top + imgH * v + dy,
    visible: true,
  });
  return {
    caseAnchor: mapPt(spec.anchors.caseAnchor),
    dailyAnchor: mapPt(spec.anchors.dailyAnchor),
    archiveAnchor: mapPt(spec.anchors.archiveAnchor),
  };
}

export default function AlabasterHubScene({
  style,
  variant = 'hub',
  sceneName = 'alabaster_hub',
  reducedMotion = false,
  interactive = true,
  showClouds = false,
  enableGyro = true,
  onAnchorsProjected,
  testID = 'alabaster-hub-3d',
}) {
  const spec = variant === 'splash' ? DIORAMA_SPEC.splash : DIORAMA_SPEC.hub;
  const isSplash = variant === 'splash' || showClouds;
  const [stageSize, setStageSize] = useState({ width: 412, height: 915 });

  const bobAnim = useRef(new Animated.Value(0)).current;
  const glowAnim = useRef(new Animated.Value(0.65)).current;
  const mistDrift = useRef(new Animated.Value(0)).current;
  const parallaxX = useRef(new Animated.Value(0)).current;
  const parallaxY = useRef(new Animated.Value(0)).current;

  const dragRef = useRef({ active: false, lastX: 0, offsetX: 0 });
  const anchorsCallbackRef = useRef(onAnchorsProjected);
  anchorsCallbackRef.current = onAnchorsProjected;
  const sceneObjectsRef = useRef(null);
  const lastProjSigRef = useRef('');

  useEffect(() => {
    if (reducedMotion) {
      bobAnim.setValue(0);
      glowAnim.setValue(0.75);
      mistDrift.setValue(0);
      return undefined;
    }
    const bobLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(bobAnim, { toValue: -3.5, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(bobAnim, { toValue: 3.5, duration: 2500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const glowLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(glowAnim, { toValue: 0.58, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const driftLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(mistDrift, { toValue: 10, duration: 5200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(mistDrift, { toValue: -10, duration: 5200, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    bobLoop.start();
    glowLoop.start();
    driftLoop.start();
    return () => {
      bobLoop.stop();
      glowLoop.stop();
      driftLoop.stop();
    };
  }, [bobAnim, glowAnim, mistDrift, reducedMotion]);

  useEffect(() => {
    if (typeof anchorsCallbackRef.current === 'function') {
      const anchors = projectSpecAnchors(stageSize.width, stageSize.height, spec);
      anchorsCallbackRef.current(anchors);
    }
  }, [stageSize.width, stageSize.height, spec]);

  // Live Three.js 3D Stage: whisper-soft airy Hub shadow (ZERO dark shadow oval on Splash!)
  const handleSetup = useCallback(({ THREE, scene, camera, width, height }) => {
    const tex = getAlabasterTextures(THREE);
    const aspect = Math.max(0.35, width / Math.max(1, height));
    camera.fov = 34;
    camera.aspect = aspect;
    camera.near = 0.5;
    camera.far = 100;
    camera.position.set(0, 0, 12);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();

    const disposables = [];
    let shadowMesh = null;
    const ambientWisps = [];

    if (!isSplash) {
      // Whisper-soft airy cool-slate floating drop shadow tucked gently beneath Desk Hub plinth
      const shadowMat = new THREE.MeshBasicMaterial({
        color: 0x5A7288,
        map: tex.mistShadowAlpha,
        transparent: true,
        opacity: 0.14,
        alphaTest: 0.002,
        depthWrite: false,
      });
      disposables.push(shadowMat);
      const shadowGeo = new THREE.PlaneGeometry(3.0, 1.35);
      disposables.push(shadowGeo);
      shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
      shadowMesh.position.set(0, -1.36, -0.4);
      scene.add(shadowMesh);
    } else {
      // Subtle translucent volumetric mist depth layer behind Splash painterly clouds (zero dark oval shadow!)
      const wispDefs = [
        { x: -1.4, y: -0.95, sx: 4.4, sy: 1.9, op: 0.22, phase: 0.4 },
        { x: 1.45, y: -0.9, sx: 4.2, sy: 1.85, op: 0.20, phase: 2.2 },
      ];
      wispDefs.forEach((wd) => {
        const wMat = new THREE.SpriteMaterial({
          map: tex.mistCloudAlpha,
          color: 0xFAF8F5,
          transparent: true,
          opacity: wd.op,
          alphaTest: 0.002,
          depthWrite: false,
        });
        disposables.push(wMat);
        const sp = new THREE.Sprite(wMat);
        sp.position.set(wd.x, wd.y, -0.3);
        sp.scale.set(wd.sx, wd.sy, 1);
        scene.add(sp);
        ambientWisps.push({ sprite: sp, baseX: wd.x, phase: wd.phase });
      });
    }

    sceneObjectsRef.current = { shadowMesh, ambientWisps };

    return () => {
      sceneObjectsRef.current = null;
      disposables.forEach((d) => d.dispose?.());
    };
  }, [isSplash]);

  const handleFrame = useCallback(({ camera, width, height, elapsed, gyro }) => {
    const objs = sceneObjectsRef.current;
    if (!objs) return;

    const aspect = Math.max(0.35, width / Math.max(1, height));
    if (Math.abs(camera.aspect - aspect) > 0.002) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }

    const gx = Number(gyro?.x) || 0;
    const gy = Number(gyro?.y) || 0;
    const swayX = dragRef.current.offsetX * 0.35 + gx * 8;
    const swayY = gy * 5;

    if (!reducedMotion) {
      parallaxX.setValue(swayX);
      parallaxY.setValue(swayY);
      const bob = Math.sin(elapsed * 1.1) * 0.04;
      if (objs.shadowMesh) {
        objs.shadowMesh.scale.set(1 - bob * 0.3, 1 - bob * 0.3, 1);
      }
      objs.ambientWisps.forEach((w) => {
        w.sprite.position.x = w.baseX + Math.sin(elapsed * 0.2 + w.phase) * 0.2 + gx * 0.2;
      });
    }

    if (typeof anchorsCallbackRef.current === 'function') {
      const anchors = projectSpecAnchors(width, height, spec, swayX, swayY);
      const sig = `${Math.round(anchors.caseAnchor.x)},${Math.round(anchors.caseAnchor.y)}`;
      if (sig !== lastProjSigRef.current) {
        lastProjSigRef.current = sig;
        anchorsCallbackRef.current(anchors);
      }
    }
  }, [reducedMotion, spec, parallaxX, parallaxY]);

  const handlePointerDown = useCallback(({ x }) => {
    if (!interactive) return;
    dragRef.current.active = true;
    dragRef.current.lastX = x;
  }, [interactive]);

  const handlePointerMove = useCallback(({ x }) => {
    if (!interactive || !dragRef.current.active) return;
    const dx = x - dragRef.current.lastX;
    dragRef.current.lastX = x;
    dragRef.current.offsetX = Math.max(-28, Math.min(28, dragRef.current.offsetX + dx * 0.22));
  }, [interactive]);

  const handlePointerUp = useCallback(() => {
    dragRef.current.active = false;
  }, []);

  const frame = computeDioramaFrame(stageSize.width, stageSize.height, spec);
  const lanternLeft = frame.imgW * spec.lantern.u - 16;
  const lanternTop = frame.imgH * spec.lantern.v - 16;
  const cloudBackW = Math.round(stageSize.width * 1.32);
  const cloudBackH = Math.round(cloudBackW * (506 / 900));
  const cloudFrontW = Math.round(stageSize.width * 1.24);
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
      {/* Live Real-Time Three.js 3D Atmospheric Layer */}
      <ThreeStageView
        style={StyleSheet.absoluteFill}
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

      {/* Splash Cloud Layer 1 (BEHIND lower monument flanks) */}
      {isSplash ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.cloudLayer,
            {
              width: cloudBackW,
              height: cloudBackH,
              left: (stageSize.width - cloudBackW) / 2,
              top: Math.round(frame.top + frame.imgH * 0.44),
              opacity: 0.72,
              transform: [{ translateX: mistDrift }],
            },
          ]}
        >
          <Image
            source={ALABASTER_ASSETS.cloud_mist_cool}
            style={styles.dioramaImg}
            resizeMode="contain"
            fadeDuration={0}
          />
        </Animated.View>
      ) : null}

      {/* Studio-Sculpted True-Alpha Marble Hero Diorama with Gentle Levitation & Gyro Parallax */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.dioramaLayer,
          {
            left: frame.left,
            top: frame.top,
            width: frame.imgW,
            height: frame.imgH,
            transform: [
              { translateX: parallaxX },
              { translateY: Animated.add(bobAnim, parallaxY) },
            ],
          },
        ]}
      >
        <Image
          source={spec.source}
          style={styles.dioramaImg}
          resizeMode="contain"
          fadeDuration={0}
        />

        {/* Subtle warm golden pulsing glow nestled inside the hanging belfry brass lantern */}
        <Animated.View
          pointerEvents="none"
          style={[
            styles.lanternGlow,
            {
              left: lanternLeft,
              top: lanternTop,
              opacity: glowAnim,
            },
          ]}
        >
          <View style={styles.lanternGlowCore} />
        </Animated.View>
      </Animated.View>

      {/* Splash Cloud Layer 2 (GENTLY OVERLAPPING lower front marble rim) */}
      {isSplash ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.cloudLayer,
            {
              width: cloudFrontW,
              height: cloudFrontH,
              left: (stageSize.width - cloudFrontW) / 2,
              top: Math.round(frame.top + frame.imgH * 0.56),
              opacity: 0.62,
              transform: [{ translateX: Animated.multiply(mistDrift, -0.7) }],
            },
          ]}
        >
          <Image
            source={ALABASTER_ASSETS.cloud_mist_cool}
            style={styles.dioramaImg}
            resizeMode="contain"
            fadeDuration={0}
          />
        </Animated.View>
      ) : null}

      {/* Splash Cloud Layer 3 (SOFT ATMOSPHERIC CLOUD VEIL across lower third behind CTA) */}
      {isSplash ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.cloudLayer,
            {
              width: Math.round(stageSize.width * 1.44),
              height: Math.round(stageSize.width * 1.44 * (506 / 900)),
              left: -Math.round(stageSize.width * 0.22),
              bottom: -Math.round(stageSize.height * 0.04),
              opacity: 0.45,
              transform: [{ translateX: Animated.multiply(mistDrift, 0.5) }],
            },
          ]}
        >
          <Image
            source={ALABASTER_ASSETS.cloud_mist_cool}
            style={styles.dioramaImg}
            resizeMode="contain"
            fadeDuration={0}
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  fallback: {
    flex: 1,
  },
  cloudLayer: {
    position: 'absolute',
  },
  dioramaLayer: {
    position: 'absolute',
  },
  dioramaImg: {
    width: '100%',
    height: '100%',
  },
  lanternGlow: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 224, 138, 0.24)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lanternGlowCore: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: 'rgba(255, 242, 194, 0.52)',
  },
});
