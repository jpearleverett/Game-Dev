import { useEffect, useRef, useCallback, useMemo } from 'react';
import { AppState } from 'react-native';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

/**
 * Migrated from expo-av (removed in Expo SDK 57) to expo-audio.
 *
 * The shapes differ in ways a 1:1 port gets wrong, so for future reference:
 *   Audio.Sound.createAsync(src, {isLooping})  -> createAudioPlayer(src); p.loop = …
 *     (synchronous — the player exists immediately and loads in the background,
 *      which is why the old promise-dedup map for in-flight loads is gone)
 *   await sound.setVolumeAsync(v)              -> p.volume = v        (property)
 *   await sound.setIsLoopingAsync(b)           -> p.loop = b          (property)
 *   (await sound.getStatusAsync()).isPlaying   -> p.playing           (property)
 *   await sound.playAsync()                    -> p.play()            (void)
 *   await sound.stopAsync()                    -> p.pause() + seekTo(0)
 *                                                 — there is NO stop() in expo-audio
 *   await sound.setPositionAsync(0)            -> await p.seekTo(0)   (Promise)
 *   await sound.replayAsync()                  -> await p.seekTo(0); p.play()
 *   await sound.unloadAsync()                  -> p.remove() + p.release()
 *     (remove() is REGISTRY BOOKKEEPING ONLY — AudioModule.kt's
 *      Function("remove") is literally `players.remove(player.id)`. It does not
 *      stop playback and does not free the native ExoPlayer. release() is the
 *      real teardown, and it must come after remove(), because releasing first
 *      leaves a dead entry in the module's players map.)
 *
 * setAudioModeAsync is a top-level export now, and its fields were renamed:
 *   allowsRecordingIOS -> allowsRecording
 *   staysActiveInBackground -> shouldPlayInBackground
 *   playsInSilentModeIOS -> playsInSilentMode
 * Passing the old names is silently ignored, which would have left the game
 * muted behind the iOS silent switch.
 */

const DEFAULT_MUSIC_VOLUME = 0.52;
const DEFAULT_AMBIENCE_VOLUME = 0.28;
const DEFAULT_SFX_VOLUME = 0.58;

const DESK_SCREENS = ['splash', 'desk', 'prologue', 'menu', 'archive', 'stats', 'settings', 'story'];

const SOUND_FILES = {
  deskMusic: require('../../assets/audio/music/menu-ambient.mp3'),
  boardMusic: require('../../assets/audio/music/game-dark-layer1.mp3'),
  rainAmbience: require('../../assets/audio/music/game-dark-layer2.mp3'),
  lampHum: require('../../assets/audio/music/game-dark-layer3.mp3'),
  narrativeMusic: require('../../assets/audio/music/tutorial-bright.mp3'),
  victory: require('../../assets/audio/music/victory-theme.mp3'),
  select: require('../../assets/audio/sfx/ui/button-click.mp3'),
  submit: require('../../assets/audio/sfx/game/word-valid.mp3'),
  failure: require('../../assets/audio/sfx/ui/menu-close.mp3'),
  pageFlip: require('../../assets/audio/sfx/ui/page-flip.mp3'),
};

function resolveVolume(value, fallback) {
  const numeric = typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  return Math.max(0, Math.min(1, numeric));
}

function isAppStateActive(state) {
  return state !== 'background' && state !== 'inactive';
}

function safePlay(player) {
  const maybePromise = player.play();
  if (maybePromise && typeof maybePromise.catch === 'function') {
    maybePromise.catch(() => {});
  }
}

export function useAudioController(activeScreen, settings = {}) {
  const deskMusicRef = useRef(null);
  const boardMusicRef = useRef(null);
  const narrativeMusicRef = useRef(null);
  const rainRef = useRef(null);
  const lampRef = useRef(null);
  const victoryRef = useRef(null);
  const revealRef = useRef(null);
  const selectRef = useRef(null);
  const submitRef = useRef(null);
  const failureRef = useRef(null);
  const pageFlipRef = useRef(null);

  // Set once the hook unmounts, so an async play() that was already in flight
  // cannot resurrect a player we have just released.
  const releasedRef = useRef(false);
  const appActiveRef = useRef(isAppStateActive(AppState?.currentState));
  const manuallyStoppedRef = useRef(false);

  const musicVolume = resolveVolume(settings?.musicVolume, DEFAULT_MUSIC_VOLUME);
  const ambienceVolume = resolveVolume(settings?.ambienceVolume, DEFAULT_AMBIENCE_VOLUME);
  const sfxVolume = resolveVolume(settings?.sfxVolume, DEFAULT_SFX_VOLUME);

  const latestStateRef = useRef({ activeScreen, musicVolume, ambienceVolume });
  latestStateRef.current = { activeScreen, musicVolume, ambienceVolume };

  const loopRefs = useMemo(() => [
    deskMusicRef,
    boardMusicRef,
    narrativeMusicRef,
    rainRef,
    lampRef,
  ], []);

  const allRefs = useMemo(() => [
    deskMusicRef,
    boardMusicRef,
    narrativeMusicRef,
    rainRef,
    lampRef,
    victoryRef,
    revealRef,
    selectRef,
    submitRef,
    failureRef,
    pageFlipRef,
  ], []);

  useEffect(() => {
    releasedRef.current = false;
    setAudioModeAsync({
      allowsRecording: false,
      shouldPlayInBackground: false,
      playsInSilentMode: true,
      // Must be explicit. Left unset, Android takes exclusive audio focus:
      // a notification chime PAUSES the music and ambience outright instead of
      // dipping them (dead air in a game built on an ambience bed), and
      // launching the game hard-stops whatever the player was listening to.
      interruptionMode: 'duckOthers',
    }).catch(() => {});

    return () => {
      releasedRef.current = true;
      allRefs.forEach((ref) => {
        const player = ref.current;
        // Null the ref FIRST: after release() any use of the object throws.
        ref.current = null;
        if (!player) return;
        // pause() stops the audio now; remove() drops the module's registry
        // entry; release() frees the native player. All three, in this order.
        try { player.pause(); } catch (e) { /* already gone */ }
        try { player.remove(); } catch (e) { /* already gone */ }
        try { player.release(); } catch (e) { /* already released */ }
      });
    };
  }, [allRefs]);

  /**
   * Synchronous now: createAudioPlayer returns immediately and buffers in the
   * background, so there is no window in which two callers race to create the
   * same player.
   */
  const ensureSound = useCallback((ref, key, source, { isLooping = false, keepAudioSessionActive = false } = {}) => {
    if (releasedRef.current) return null;
    if (ref.current) return ref.current;
    try {
      const player = keepAudioSessionActive
        ? createAudioPlayer(source, { keepAudioSessionActive: true })
        : createAudioPlayer(source);
      player.loop = isLooping;
      ref.current = player;
      return player;
    } catch (error) {
      // A missing or undecodable asset must never take the screen down; audio
      // is non-critical feedback.
      return null;
    }
  }, []);

  const stopLoop = useCallback((ref) => {
    const player = ref.current;
    if (!player) return;
    try {
      // Unconditional. `playing` is ExoPlayer's isPlaying, which is FALSE while
      // a just-started bed is still buffering — so guarding on it let a fast
      // screen change skip the stop, and the bed then faded up underneath the
      // next screen's music and looped there forever. pause() on an idle player
      // is harmless and clears playWhenReady.
      player.pause();
    } catch (e) {
      // ignore
    }
  }, []);

  const stopAllLoops = useCallback(() => {
    loopRefs.forEach((ref) => stopLoop(ref));
  }, [loopRefs, stopLoop]);

  const startLoop = useCallback((ref, key, file, volume) => {
    const safeVolume = resolveVolume(volume, 0);
    if (safeVolume <= 0) {
      stopLoop(ref);
      return;
    }
    const player = ensureSound(ref, key, file, { isLooping: true });
    if (!player) return;
    try {
      player.loop = true;
      player.volume = safeVolume;
      // Also unconditional, for the same reason: play() on an already-playing
      // player is a no-op (it sets playWhenReady, it does not seek).
      safePlay(player);
    } catch (e) {
      // ignore
    }
  }, [ensureSound, stopLoop]);

  const applyScreenBeds = useCallback((screen, musicVol, ambienceVol) => {
    if (releasedRef.current) return;

    if (!appActiveRef.current || screen === 'solved') {
      stopAllLoops();
      return;
    }

    const isDeskScreen = DESK_SCREENS.includes(screen);
    const isNarrativeScreen = screen === 'caseFile';
    const isUnderMapScreen = screen === 'undermap';
    const isBoardScreen = screen === 'board';
    const isEndingScreen = screen === 'ending';

    if (isDeskScreen) {
      // Warm noir ambient bed + subtle vintage desk-lamp hum
      startLoop(deskMusicRef, 'deskMusic', SOUND_FILES.deskMusic, musicVol);
      stopLoop(boardMusicRef);
      stopLoop(narrativeMusicRef);
      stopLoop(rainRef);
      startLoop(lampRef, 'lampHum', SOUND_FILES.lampHum, ambienceVol * 0.5);
    } else if (isNarrativeScreen) {
      // Dark noir narrative pad + steady soft window rain
      stopLoop(deskMusicRef);
      stopLoop(boardMusicRef);
      startLoop(narrativeMusicRef, 'narrativeMusic', SOUND_FILES.narrativeMusic, musicVol * 0.85);
      startLoop(rainRef, 'rainAmbience', SOUND_FILES.rainAmbience, ambienceVol * 0.6);
      stopLoop(lampRef);
    } else if (isUnderMapScreen) {
      // Deep Under-Map cello/sub-bass investigation drone + rain ambience
      stopLoop(deskMusicRef);
      startLoop(boardMusicRef, 'boardMusic', SOUND_FILES.boardMusic, musicVol * 0.9);
      stopLoop(narrativeMusicRef);
      startLoop(rainRef, 'rainAmbience', SOUND_FILES.rainAmbience, ambienceVol * 0.75);
      stopLoop(lampRef);
    } else if (isBoardScreen) {
      // Investigation drone + subtle desk-lamp hum
      stopLoop(deskMusicRef);
      startLoop(boardMusicRef, 'boardMusic', SOUND_FILES.boardMusic, musicVol);
      stopLoop(narrativeMusicRef);
      stopLoop(rainRef);
      startLoop(lampRef, 'lampHum', SOUND_FILES.lampHum, ambienceVol * 0.5);
    } else if (isEndingScreen) {
      // Quiet reflective noir bed + soft rain (no dead silence on the finale)
      startLoop(deskMusicRef, 'deskMusic', SOUND_FILES.deskMusic, musicVol * 0.65);
      stopLoop(boardMusicRef);
      stopLoop(narrativeMusicRef);
      startLoop(rainRef, 'rainAmbience', SOUND_FILES.rainAmbience, ambienceVol * 0.5);
      stopLoop(lampRef);
    } else {
      stopAllLoops();
    }
  }, [startLoop, stopLoop, stopAllLoops]);

  useEffect(() => {
    manuallyStoppedRef.current = false;
    applyScreenBeds(activeScreen, musicVolume, ambienceVolume);
  }, [activeScreen, musicVolume, ambienceVolume, applyScreenBeds]);

  // Pause active looping beds when app goes to background/inactive and resume
  // cleanly on foreground return at the latest screen and volume settings.
  useEffect(() => {
    if (!AppState?.addEventListener) return undefined;
    const subscription = AppState.addEventListener('change', (nextState) => {
      const active = isAppStateActive(nextState);
      appActiveRef.current = active;
      if (!active) {
        stopAllLoops();
      } else if (!manuallyStoppedRef.current) {
        const { activeScreen: screen, musicVolume: mVol, ambienceVolume: aVol } = latestStateRef.current;
        applyScreenBeds(screen, mVol, aVol);
      }
    });
    return () => {
      try {
        subscription?.remove?.();
      } catch (e) {
        // ignore
      }
    };
  }, [applyScreenBeds, stopAllLoops]);

  /** One-shots restart from 0 even if the previous play is still ringing out. */
  const fireOneShot = useCallback(async (ref, key, file, volume) => {
    const safeVolume = resolveVolume(volume, DEFAULT_SFX_VOLUME);
    if (safeVolume <= 0) return;
    const player = ensureSound(ref, key, file, {
      isLooping: false,
      keepAudioSessionActive: true,
    });
    if (!player) return;
    try {
      player.volume = safeVolume;
      await player.seekTo(0);
      if (releasedRef.current || ref.current !== player) return;
      safePlay(player);
    } catch (e) {
      // ignore
    }
  }, [ensureSound]);

  /** Victory sting ONLY for solved/end-state screens: clears looping beds first. */
  const playVictory = useCallback(async () => {
    manuallyStoppedRef.current = true;
    stopAllLoops();
    await fireOneShot(victoryRef, 'victory', SOUND_FILES.victory, sfxVolume);
  }, [sfxVolume, fireOneShot, stopAllLoops]);

  /** Revelation sting layered over active beds without stopping music or ambience. */
  const playReveal = useCallback(
    () => fireOneShot(revealRef, 'reveal', SOUND_FILES.victory, sfxVolume),
    [sfxVolume, fireOneShot]
  );

  /** Page-turn paper rustle layered over active narrative beds. */
  const playPageFlip = useCallback(
    () => fireOneShot(pageFlipRef, 'pageFlip', SOUND_FILES.pageFlip, sfxVolume),
    [sfxVolume, fireOneShot]
  );

  const playSelect = useCallback(
    () => fireOneShot(selectRef, 'select', SOUND_FILES.select, sfxVolume),
    [sfxVolume, fireOneShot]
  );

  const playSubmit = useCallback(
    () => fireOneShot(submitRef, 'submit', SOUND_FILES.submit, sfxVolume),
    [sfxVolume, fireOneShot]
  );

  const playFailure = useCallback(
    () => fireOneShot(failureRef, 'failure', SOUND_FILES.failure, sfxVolume),
    [sfxVolume, fireOneShot]
  );

  const stopAll = useCallback(async () => {
    manuallyStoppedRef.current = true;
    allRefs.forEach((ref) => {
      const player = ref.current;
      if (!player) return;
      try {
        player.pause();
      } catch (e) {
        // ignore
      }
    });
  }, [allRefs]);

  return useMemo(() => ({
    playVictory,
    playReveal,
    playPageFlip,
    playSelect,
    playSubmit,
    playFailure,
    stopAll,
  }), [playVictory, playReveal, playPageFlip, playSelect, playSubmit, playFailure, stopAll]);
}

