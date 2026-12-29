/**
 * ThreeStageView - Shared real-time Three.js 3D viewport for Native (expo-gl) and Web (<canvas>).
 *
 * - Native (iOS / Android): mounts expo-gl `GLView`, creates a Three.js `WebGLRenderer`
 *   bound to the native GL context with safe `pixelStorei` guard, and calls `gl.endFrameEXP()`.
 * - Web: mounts a crisp `<canvas>` with `THREE.WebGLRenderer` (`devicePixelRatio` capped at 2)
 *   and records read-only telemetry at `window.__DL_3D_STATUS__[sceneName]`.
 * - Integrates damped `DeviceMotion` gyroscope parallax (`[-1, 1]`) on native when enabled.
 * - Dispatches pointer events with a pre-configured `THREE.Raycaster` (`setFromCamera` already set).
 * - Gracefully renders `fallback || <View />` whenever WebGL is unavailable (e.g. Jest / headless).
 */
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

let CACHED_THREE = null;
try {
  // eslint-disable-next-line global-require
  CACHED_THREE = require('three');
} catch (_e) {
  CACHED_THREE = null;
}

let CACHED_GL_VIEW = null;
try {
  // eslint-disable-next-line global-require
  CACHED_GL_VIEW = require('expo-gl')?.GLView || null;
} catch (_e) {
  CACHED_GL_VIEW = null;
}

let CACHED_DEVICE_MOTION = null;
try {
  // eslint-disable-next-line global-require
  CACHED_DEVICE_MOTION = require('expo-sensors')?.DeviceMotion || null;
} catch (_e) {
  CACHED_DEVICE_MOTION = null;
}

function loadThree() {
  return CACHED_THREE;
}

function loadGLView() {
  if (Platform.OS === 'web') return null;
  return CACHED_GL_VIEW;
}

function loadDeviceMotion() {
  if (Platform.OS === 'web') return null;
  return CACHED_DEVICE_MOTION;
}

function record3DStatus(sceneName, patch) {
  if (!sceneName) return;
  try {
    if (typeof window !== 'undefined') {
      if (!window.__DL_3D_STATUS__ || typeof window.__DL_3D_STATUS__ !== 'object') {
        window.__DL_3D_STATUS__ = {};
      }
      window.__DL_3D_STATUS__[sceneName] = {
        ...(window.__DL_3D_STATUS__[sceneName] || {}),
        ...patch,
      };
    }
  } catch (_e) {
    // Ignore non-writable globals
  }
}

function createNativeCanvasShim(gl, width, height) {
  const pxW = gl.drawingBufferWidth || Math.max(1, Math.round(width));
  const pxH = gl.drawingBufferHeight || Math.max(1, Math.round(height));
  return {
    width: pxW,
    height: pxH,
    style: { width: `${width}px`, height: `${height}px` },
    addEventListener: () => {},
    removeEventListener: () => {},
    clientWidth: width,
    clientHeight: height,
    getContext: () => gl,
  };
}

function guardNativeGLContext(gl) {
  if (!gl || gl.__dlGuarded) return gl;
  try {
    const origPixelStorei = typeof gl.pixelStorei === 'function' ? gl.pixelStorei.bind(gl) : null;
    if (origPixelStorei) {
      gl.pixelStorei = (pname, param) => {
        // expo-gl only supports UNPACK_FLIP_Y_WEB safely; guard unsupported unpack parameters.
        try {
          if (
            pname === gl.UNPACK_ALIGNMENT
            || pname === gl.PACK_ALIGNMENT
            || pname === gl.UNPACK_FLIP_Y_WEB
          ) {
            origPixelStorei(pname, param);
          }
        } catch (_e) {
          // Swallow unsupported pixelStorei flags cleanly
        }
      };
    }
    gl.__dlGuarded = true;
  } catch (_e) {
    // Ignore read-only context objects
  }
  return gl;
}

export default function ThreeStageView({
  style,
  sceneName = 'stage',
  reducedMotion = false,
  enableGyro = true,
  paused = false,
  onSetup,
  onFrame,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  testID,
  fallback = null,
}) {
  const navigation = useContext(NavigationContext);
  const [navFocused, setNavFocused] = useState(() => (
    typeof navigation?.isFocused === 'function' ? navigation.isFocused() : true
  ));
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [webglFailed, setWebglFailed] = useState(false);

  const webContainerRef = useRef(null);
  const engineRef = useRef({
    THREE: null,
    scene: null,
    camera: null,
    renderer: null,
    raycaster: null,
    gl: null,
    width: 0,
    height: 0,
    rafId: null,
    cleanup: null,
    frames: 0,
    active: false,
    tickFn: null,
  });

  const isPausedRef = useRef(Boolean(paused) || !navFocused);
  isPausedRef.current = Boolean(paused) || !navFocused;

  useEffect(() => {
    if (!navigation || typeof navigation.addListener !== 'function') return undefined;
    const unsubFocus = navigation.addListener('focus', () => setNavFocused(true));
    const unsubBlur = navigation.addListener('blur', () => setNavFocused(false));
    return () => {
      try { unsubFocus?.(); } catch (_e) { /* ignore */ }
      try { unsubBlur?.(); } catch (_e) { /* ignore */ }
    };
  }, [navigation]);

  // Resume RAF immediately when screen regains focus or unpauses
  useEffect(() => {
    const eng = engineRef.current;
    if (!isPausedRef.current && eng.active && eng.rafId == null && typeof eng.tickFn === 'function') {
      eng.rafId = requestAnimationFrame(eng.tickFn);
    }
  }, [paused, navFocused]);

  // Keep latest callbacks in refs so RAF loop & pointer handlers never tear down the WebGL context.
  const callbacksRef = useRef({ onSetup, onFrame, onPointerDown, onPointerMove, onPointerUp });
  callbacksRef.current = { onSetup, onFrame, onPointerDown, onPointerMove, onPointerUp };

  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;

  // Damped gyroscope parallax state { x, y } in [-1, 1]
  const gyroTargetRef = useRef({ x: 0, y: 0 });
  const gyroCurrentRef = useRef({ x: 0, y: 0 });
  const pointerActiveRef = useRef(false);

  // Subscribe to expo-sensors DeviceMotion on native when gyro is enabled and screen is focused
  useEffect(() => {
    if (Platform.OS === 'web' || !enableGyro || reducedMotion || paused || !navFocused) {
      gyroTargetRef.current = { x: 0, y: 0 };
      return undefined;
    }
    const DeviceMotion = loadDeviceMotion();
    if (!DeviceMotion || typeof DeviceMotion.addListener !== 'function') return undefined;

    let sub = null;
    let cancelled = false;
    (async () => {
      try {
        const available = typeof DeviceMotion.isAvailableAsync === 'function'
          ? await DeviceMotion.isAvailableAsync()
          : true;
        if (!available || cancelled) return;
        DeviceMotion.setUpdateInterval?.(50);
        sub = DeviceMotion.addListener((motion) => {
          const rot = motion?.rotation;
          if (!rot) return;
          const clamp = (v) => Math.max(-1, Math.min(1, v));
          // gamma (left/right roll) -> x, beta (forward/back pitch relative to comfortable 45deg hold) -> y
          const gx = clamp((Number(rot.gamma) || 0) / 0.55);
          const gy = clamp(((Number(rot.beta) || 0) - 0.72) / 0.55);
          gyroTargetRef.current = { x: gx, y: gy };
        });
      } catch (_e) {
        // Silently ignore unavailable sensor on simulators/devices
      }
    })();

    return () => {
      cancelled = true;
      try {
        sub?.remove?.();
      } catch (_e) { /* ignore */ }
    };
  }, [enableGyro, reducedMotion, paused, navFocused]);

  const stopEngine = useCallback(() => {
    const eng = engineRef.current;
    if (eng.rafId != null) {
      cancelAnimationFrame(eng.rafId);
      eng.rafId = null;
    }
    if (typeof eng.cleanup === 'function') {
      try {
        eng.cleanup();
      } catch (_e) { /* ignore */ }
      eng.cleanup = null;
    }
    if (eng.renderer) {
      try {
        eng.renderer.dispose?.();
      } catch (_e) { /* ignore */ }
    }
    eng.active = false;
    eng.tickFn = null;
    eng.renderer = null;
    eng.scene = null;
    eng.camera = null;
    eng.raycaster = null;
    eng.gl = null;
  }, []);

  const dispatchPointer = useCallback((kind, localX, localY) => {
    const eng = engineRef.current;
    const handler = callbacksRef.current[kind];
    if (!handler || !eng.active || !eng.camera || !eng.scene || !eng.THREE) return;
    const w = eng.width || size.width || 1;
    const h = eng.height || size.height || 1;
    const ndcX = (localX / w) * 2 - 1;
    const ndcY = -(localY / h) * 2 + 1;
    if (!eng.raycaster) {
      eng.raycaster = new eng.THREE.Raycaster();
    }
    try {
      eng.raycaster.setFromCamera(new eng.THREE.Vector2(ndcX, ndcY), eng.camera);
    } catch (_e) { /* ignore */ }
    handler({
      x: localX,
      y: localY,
      width: w,
      height: h,
      ndcX,
      ndcY,
      camera: eng.camera,
      scene: eng.scene,
      THREE: eng.THREE,
      raycaster: eng.raycaster,
    });
  }, [size.width, size.height]);

  const startLoop = useCallback((THREE, scene, camera, renderer, gl, w, h) => {
    const eng = engineRef.current;
    eng.THREE = THREE;
    eng.scene = scene;
    eng.camera = camera;
    eng.renderer = renderer;
    eng.raycaster = new THREE.Raycaster();
    eng.gl = gl || null;
    eng.width = w;
    eng.height = h;
    eng.frames = 0;
    eng.active = true;

    let setupReturn = null;
    if (typeof callbacksRef.current.onSetup === 'function') {
      try {
        setupReturn = callbacksRef.current.onSetup({ THREE, scene, camera, renderer, width: w, height: h });
      } catch (_e) {
        setupReturn = null;
      }
    }
    eng.cleanup = typeof setupReturn === 'function' ? setupReturn : null;

    const startTime = Date.now();
    let prevTime = startTime;

    record3DStatus(sceneName, { active: true, engine: 'three', frames: 0, width: w, height: h });

    const tick = () => {
      eng.rafId = null;
      if (!eng.active || !eng.renderer || !eng.scene || !eng.camera) return;
      if (isPausedRef.current) return;
      const now = Date.now();
      const delta = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      const elapsed = (now - startTime) / 1000;
      prevTime = now;

      // Damped gyroscope smoothing
      const dampAlpha = 1 - Math.exp(-7 * delta);
      gyroCurrentRef.current = {
        x: gyroCurrentRef.current.x + (gyroTargetRef.current.x - gyroCurrentRef.current.x) * dampAlpha,
        y: gyroCurrentRef.current.y + (gyroTargetRef.current.y - gyroCurrentRef.current.y) * dampAlpha,
      };

      if (typeof callbacksRef.current.onFrame === 'function') {
        try {
          callbacksRef.current.onFrame({
            THREE,
            scene: eng.scene,
            camera: eng.camera,
            renderer: eng.renderer,
            width: eng.width,
            height: eng.height,
            elapsed,
            delta,
            gyro: reducedMotionRef.current ? { x: 0, y: 0 } : gyroCurrentRef.current,
          });
        } catch (_e) {
          // Keep render loop resilient
        }
      }

      try {
        eng.renderer.render(eng.scene, eng.camera);
        if (eng.gl && typeof eng.gl.endFrameEXP === 'function') {
          eng.gl.endFrameEXP();
        }
      } catch (_e) {
        // Ignore single-frame GL hiccup
      }

      eng.frames += 1;
      if (eng.frames <= 3 || eng.frames % 30 === 0) {
        record3DStatus(sceneName, { active: true, engine: 'three', frames: eng.frames, width: eng.width, height: eng.height });
      }

      if (!isPausedRef.current) {
        eng.rafId = requestAnimationFrame(tick);
      }
    };

    eng.tickFn = tick;
    if (!isPausedRef.current) {
      eng.rafId = requestAnimationFrame(tick);
    }
  }, [sceneName]);

  // Web <canvas> initialization & resize management
  useEffect(() => {
    if (Platform.OS !== 'web') return undefined;
    if (!size.width || !size.height) return undefined;
    const container = webContainerRef.current;
    if (!container || typeof document === 'undefined') return undefined;

    const THREE = loadThree();
    if (!THREE) {
      setWebglFailed(true);
      record3DStatus(sceneName, { active: false, engine: 'fallback', frames: 0, width: size.width, height: size.height });
      return undefined;
    }

    stopEngine();
    setWebglFailed(false);

    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.style.touchAction = 'none';
    canvas.dataset.scene = sceneName;

    // Clear any stale canvases
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
    container.appendChild(canvas);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch (_e) {
      setWebglFailed(true);
      record3DStatus(sceneName, { active: false, engine: 'fallback', frames: 0, width: size.width, height: size.height });
      return undefined;
    }

    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    renderer.setPixelRatio(dpr);
    renderer.setSize(size.width, size.height, false);
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    if ('toneMapping' in renderer && THREE.ACESFilmicToneMapping !== undefined) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
    }
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = true;
      if (THREE.PCFSoftShadowMap !== undefined) {
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
    }
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, size.width / size.height, 0.1, 100);
    camera.position.set(7.5, 7.2, 7.5);
    camera.lookAt(0, 0, 0);

    const toLocal = (ev) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ev.clientX - rect.left,
        y: ev.clientY - rect.top,
      };
    };

    const handleDown = (ev) => {
      pointerActiveRef.current = true;
      try { canvas.setPointerCapture?.(ev.pointerId); } catch (_e) { /* ignore */ }
      const pt = toLocal(ev);
      dispatchPointer('onPointerDown', pt.x, pt.y);
    };
    const handleMove = (ev) => {
      if (!pointerActiveRef.current && ev.buttons === 0) return;
      const pt = toLocal(ev);
      dispatchPointer('onPointerMove', pt.x, pt.y);
    };
    const handleUp = (ev) => {
      if (!pointerActiveRef.current) return;
      pointerActiveRef.current = false;
      try { canvas.releasePointerCapture?.(ev.pointerId); } catch (_e) { /* ignore */ }
      const pt = toLocal(ev);
      dispatchPointer('onPointerUp', pt.x, pt.y);
    };

    canvas.addEventListener('pointerdown', handleDown);
    canvas.addEventListener('pointermove', handleMove);
    canvas.addEventListener('pointerup', handleUp);
    canvas.addEventListener('pointercancel', handleUp);

    startLoop(THREE, scene, camera, renderer, null, size.width, size.height);

    return () => {
      canvas.removeEventListener('pointerdown', handleDown);
      canvas.removeEventListener('pointermove', handleMove);
      canvas.removeEventListener('pointerup', handleUp);
      canvas.removeEventListener('pointercancel', handleUp);
      stopEngine();
      try {
        if (canvas.parentNode === container) {
          container.removeChild(canvas);
        }
      } catch (_e) { /* ignore */ }
    };
  }, [size.width, size.height, sceneName, startLoop, stopEngine, dispatchPointer]);

  // Cleanup on unmount (native + web)
  useEffect(() => () => stopEngine(), [stopEngine]);

  const handleNativeContextCreate = useCallback((rawGl) => {
    const THREE = loadThree();
    if (!THREE || !rawGl) {
      setWebglFailed(true);
      return;
    }
    stopEngine();
    const gl = guardNativeGLContext(rawGl);
    const w = size.width || (gl.drawingBufferWidth ? gl.drawingBufferWidth / 2 : 360);
    const h = size.height || (gl.drawingBufferHeight ? gl.drawingBufferHeight / 2 : 360);
    const canvasShim = createNativeCanvasShim(gl, w, h);

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        context: gl,
        canvas: canvasShim,
        alpha: true,
        antialias: true,
      });
    } catch (_e) {
      setWebglFailed(true);
      return;
    }

    renderer.setSize(gl.drawingBufferWidth || w, gl.drawingBufferHeight || h, false);
    if ('outputColorSpace' in renderer && THREE.SRGBColorSpace) {
      renderer.outputColorSpace = THREE.SRGBColorSpace;
    }
    if ('toneMapping' in renderer && THREE.ACESFilmicToneMapping !== undefined) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.06;
    }
    if (renderer.shadowMap) {
      renderer.shadowMap.enabled = true;
      if (THREE.PCFSoftShadowMap !== undefined) {
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      }
    }
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, w / Math.max(1, h), 0.1, 100);
    camera.position.set(7.5, 7.2, 7.5);
    camera.lookAt(0, 0, 0);

    startLoop(THREE, scene, camera, renderer, gl, w, h);
  }, [size.width, size.height, startLoop, stopEngine]);

  const handleLayout = useCallback((ev) => {
    const { width, height } = ev?.nativeEvent?.layout || {};
    const nw = Math.round(width || 0);
    const nh = Math.round(height || 0);
    if (nw > 0 && nh > 0) {
      setSize((prev) => (prev.width === nw && prev.height === nh ? prev : { width: nw, height: nh }));
    }
  }, []);

  if (webglFailed) {
    return (
      <View style={[styles.container, style]} onLayout={handleLayout} testID={testID}>
        {fallback}
      </View>
    );
  }

  if (Platform.OS === 'web') {
    return (
      <View
        ref={webContainerRef}
        style={[styles.container, style]}
        onLayout={handleLayout}
        testID={testID}
      />
    );
  }

  const GLView = loadGLView();
  if (!GLView) {
    return (
      <View style={[styles.container, style]} onLayout={handleLayout} testID={testID}>
        {fallback}
      </View>
    );
  }

  const hasPointer = Boolean(onPointerDown || onPointerMove || onPointerUp);

  return (
    <View
      style={[styles.container, style]}
      onLayout={handleLayout}
      testID={testID}
      onStartShouldSetResponder={hasPointer ? () => true : undefined}
      onMoveShouldSetResponder={hasPointer ? () => true : undefined}
      onResponderGrant={hasPointer ? (e) => {
        const pt = e?.nativeEvent;
        if (pt) dispatchPointer('onPointerDown', pt.locationX || 0, pt.locationY || 0);
      } : undefined}
      onResponderMove={hasPointer ? (e) => {
        const pt = e?.nativeEvent;
        if (pt) dispatchPointer('onPointerMove', pt.locationX || 0, pt.locationY || 0);
      } : undefined}
      onResponderRelease={hasPointer ? (e) => {
        const pt = e?.nativeEvent;
        if (pt) dispatchPointer('onPointerUp', pt.locationX || 0, pt.locationY || 0);
      } : undefined}
      onResponderTerminate={hasPointer ? (e) => {
        const pt = e?.nativeEvent;
        if (pt) dispatchPointer('onPointerUp', pt.locationX || 0, pt.locationY || 0);
      } : undefined}
    >
      <GLView
        style={StyleSheet.absoluteFill}
        onContextCreate={handleNativeContextCreate}
        msaaSamples={4}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
  },
});
