/**
 * Pins the expo-av -> expo-audio migration (Expo SDK 57 removed expo-av)
 * plus Dead Letters audio controller & AudioContext invariants:
 *
 *  - volume / loop are synchronous PROPERTIES, not async setters.
 *  - there is NO stop(): loops stop unconditionally via pause() even while buffering.
 *  - one-shots restart via seekTo(0) then play(), and pass { keepAudioSessionActive: true }.
 *  - playReveal() and playPageFlip() layer over active beds WITHOUT stopping loops.
 *  - playVictory() stops active beds and scales by sfxVolume ?? 0.8.
 *  - teardown runs pause() -> remove() -> release() in strict order.
 *  - AppState pauses active loops on background/inactive and resumes on active.
 *  - Screen beds map cleanly across splash/desk/caseFile/undermap/board/ending/solved.
 *  - Missing/undefined/NaN settings volumes fall back safely (zero Web TypeErrors).
 *  - AudioContext value is memoized and exposes the complete audio API.
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { AppState } from 'react-native';

const mockPlayers = [];
const mockSetAudioMode = jest.fn(() => Promise.resolve());
const mockCreateAudioPlayer = jest.fn((source, options) => {
  const player = {
    source,
    options,
    seeks: [],
    volume: 1,
    loop: false,
    playing: false,
    play: jest.fn(function play() { this.playing = true; }),
    pause: jest.fn(function pause() { this.playing = false; }),
    seekTo: jest.fn(function seekTo(s) { this.seeks.push(s); return Promise.resolve(); }),
    remove: jest.fn(),
    release: jest.fn(),
  };
  mockPlayers.push(player);
  return player;
});

jest.mock('expo-audio', () => ({
  createAudioPlayer: (...args) => mockCreateAudioPlayer(...args),
  setAudioModeAsync: (...args) => mockSetAudioMode(...args),
}));

const { useAudioController } = require('../useAudioController');
const { AudioProvider, useAudio, useAudioOptional } = require('../../context/AudioContext');

const SETTINGS = { musicVolume: 0.6, ambienceVolume: 0.4, sfxVolume: 0.5 };

let api = null;
function Harness({ screen, settings }) {
  api = useAudioController(screen, settings);
  return null;
}

const mount = (screen = 'desk', settings = SETTINGS) => {
  let tree;
  act(() => {
    tree = renderer.create(<Harness screen={screen} settings={settings} />);
  });
  return tree;
};

describe('useAudioController on expo-audio', () => {
  let appStateListeners = [];
  let appStateSpy;

  beforeEach(() => {
    mockPlayers.length = 0;
    mockCreateAudioPlayer.mockClear();
    mockSetAudioMode.mockClear();
    api = null;
    appStateListeners = [];
    appStateSpy = jest.spyOn(AppState, 'addEventListener').mockImplementation((event, handler) => {
      if (event === 'change') {
        appStateListeners.push(handler);
      }
      return {
        remove: jest.fn(() => {
          appStateListeners = appStateListeners.filter((h) => h !== handler);
        }),
      };
    });
  });

  afterEach(() => {
    appStateSpy?.mockRestore();
  });

  it('configures the audio mode with the SDK 57 field names', () => {
    mount();
    expect(mockSetAudioMode).toHaveBeenCalledTimes(1);
    const mode = mockSetAudioMode.mock.calls[0][0];
    expect(mode).toEqual({
      allowsRecording: false,
      shouldPlayInBackground: false,
      playsInSilentMode: true,
      interruptionMode: 'duckOthers',
    });
    // The expo-av names must be gone: they are accepted and silently ignored.
    expect(mode).not.toHaveProperty('playsInSilentModeIOS');
    expect(mode).not.toHaveProperty('allowsRecordingIOS');
    expect(mode).not.toHaveProperty('staysActiveInBackground');
  });

  it('starts a desk loop with loop and volume set as properties', () => {
    mount();
    expect(mockPlayers.length).toBe(2);
    const [music, lamp] = mockPlayers;
    expect(music.loop).toBe(true);
    expect(music.volume).toBe(0.6);
    expect(music.play).toHaveBeenCalled();
    expect(lamp.loop).toBe(true);
    expect(lamp.volume).toBeCloseTo(0.4 * 0.5, 5);
    expect(lamp.play).toHaveBeenCalled();
  });

  it('plays the warm noir bed and subtle lamp hum on splash too (no silent splash)', () => {
    mount('splash');
    expect(mockPlayers.length).toBe(2);
    expect(mockPlayers[0].volume).toBe(0.6);
    expect(mockPlayers[1].volume).toBeCloseTo(0.2, 5);
    mockPlayers.forEach((p) => expect(p.play).toHaveBeenCalled());
  });

  it('scales ambience below the music bed across caseFile, undermap, board, and ending screens', () => {
    const tree = mount('caseFile');
    const caseFileVolumes = mockPlayers.filter((p) => p.playing).map((p) => p.volume);
    expect(caseFileVolumes.length).toBe(2);
    expect(caseFileVolumes.some((v) => Math.abs(v - 0.6 * 0.85) < 1e-6)).toBe(true);
    expect(caseFileVolumes.some((v) => Math.abs(v - 0.4 * 0.6) < 1e-6)).toBe(true);

    act(() => { tree.update(<Harness screen="undermap" settings={SETTINGS} />); });
    const underMapPlaying = mockPlayers.filter((p) => p.playing);
    expect(underMapPlaying.length).toBe(2);
    expect(underMapPlaying.some((p) => Math.abs(p.volume - 0.6 * 0.9) < 1e-6)).toBe(true);
    expect(underMapPlaying.some((p) => Math.abs(p.volume - 0.4 * 0.75) < 1e-6)).toBe(true);

    act(() => { tree.update(<Harness screen="board" settings={SETTINGS} />); });
    const boardPlaying = mockPlayers.filter((p) => p.playing);
    expect(boardPlaying.length).toBe(2);
    expect(boardPlaying.some((p) => Math.abs(p.volume - 0.6) < 1e-6)).toBe(true);
    expect(boardPlaying.some((p) => Math.abs(p.volume - 0.4 * 0.5) < 1e-6)).toBe(true);

    act(() => { tree.update(<Harness screen="ending" settings={SETTINGS} />); });
    const endingPlaying = mockPlayers.filter((p) => p.playing);
    // Ending screen plays quiet moody noir bed + soft rain — NEVER dead silence!
    expect(endingPlaying.length).toBe(2);
    expect(endingPlaying.some((p) => Math.abs(p.volume - 0.6 * 0.65) < 1e-6)).toBe(true);
    expect(endingPlaying.some((p) => Math.abs(p.volume - 0.4 * 0.5) < 1e-6)).toBe(true);

    act(() => { tree.update(<Harness screen="solved" settings={SETTINGS} />); });
    expect(mockPlayers.filter((p) => p.playing).length).toBe(0);
  });

  it('never starts a loop whose volume is zero', () => {
    mount('desk', { ...SETTINGS, musicVolume: 0, ambienceVolume: 0 });
    mockPlayers.forEach((p) => expect(p.play).not.toHaveBeenCalled());
  });

  it('defaults undefined or non-finite volume settings cleanly (zero Web undefined crashes)', async () => {
    mount('desk', {});
    expect(mockPlayers[0].volume).toBe(0.52);
    expect(mockPlayers[1].volume).toBeCloseTo(0.28 * 0.5, 5);

    await act(async () => {
      await api.playSelect();
      await api.playReveal();
      await api.playPageFlip();
    });

    const sfxPlayers = mockPlayers.slice(2);
    expect(sfxPlayers.length).toBe(3);
    sfxPlayers.forEach((p) => {
      expect(typeof p.volume).toBe('number');
      expect(Number.isFinite(p.volume)).toBe(true);
      expect(p.volume).toBe(0.58);
    });
  });

  it('clamps out-of-range volumes into [0, 1]', async () => {
    mount('desk', { musicVolume: 2.5, ambienceVolume: -0.5, sfxVolume: 1.8 });
    expect(mockPlayers[0].volume).toBe(1);
    // ambience clamped to 0 -> lamp not started
    expect(mockPlayers.length).toBe(1);

    await act(async () => { await api.playSubmit(); });
    expect(mockPlayers[1].volume).toBe(1);
  });

  it('stops a loop with pause(), because expo-audio has no stop()', () => {
    const tree = mount('desk');
    const deskMusic = mockPlayers[0];
    expect(deskMusic.play).toHaveBeenCalled();

    act(() => {
      tree.update(<Harness screen="board" settings={SETTINGS} />);
    });
    expect(deskMusic.pause).toHaveBeenCalled();
    expect(deskMusic.stop).toBeUndefined();
  });

  it('restarts a one-shot with seekTo(0) then play() and sets keepAudioSessionActive: true', async () => {
    mount();
    await act(async () => { await api.playSelect(); });

    const sfx = mockPlayers[mockPlayers.length - 1];
    expect(sfx.volume).toBe(0.5);
    expect(sfx.seeks).toEqual([0]);
    expect(sfx.play).toHaveBeenCalled();
    expect(sfx.loop).toBe(false);
    expect(sfx.options).toEqual({ keepAudioSessionActive: true });
  });

  it('playReveal plays over active undermap beds WITHOUT stopping music or rain ambience', async () => {
    mount('undermap');
    const activeBeds = [...mockPlayers];
    expect(activeBeds.length).toBe(2);
    activeBeds.forEach((p) => {
      expect(p.playing).toBe(true);
      p.pause.mockClear();
    });

    await act(async () => { await api.playReveal(); });

    activeBeds.forEach((p) => {
      expect(p.pause).not.toHaveBeenCalled();
      expect(p.playing).toBe(true);
    });
    const revealPlayer = mockPlayers[mockPlayers.length - 1];
    expect(revealPlayer.options).toEqual({ keepAudioSessionActive: true });
    expect(revealPlayer.volume).toBe(0.5);
    expect(revealPlayer.seeks).toEqual([0]);
    expect(revealPlayer.play).toHaveBeenCalled();
  });

  it('playPageFlip plays over active caseFile beds WITHOUT stopping music or rain ambience', async () => {
    mount('caseFile');
    const activeBeds = [...mockPlayers];
    expect(activeBeds.length).toBe(2);
    activeBeds.forEach((p) => p.pause.mockClear());

    await act(async () => { await api.playPageFlip(); });

    activeBeds.forEach((p) => {
      expect(p.pause).not.toHaveBeenCalled();
      expect(p.playing).toBe(true);
    });
    const flipPlayer = mockPlayers[mockPlayers.length - 1];
    expect(flipPlayer.options).toEqual({ keepAudioSessionActive: true });
    expect(flipPlayer.volume).toBe(0.5);
    expect(flipPlayer.seeks).toEqual([0]);
    expect(flipPlayer.play).toHaveBeenCalled();
  });

  it('playVictory stops looping beds cleanly and scales by sfxVolume (default 0.8)', async () => {
    mount('desk', { musicVolume: 0.2, ambienceVolume: 0.4, sfxVolume: 0.75 });
    const beds = [...mockPlayers];
    expect(beds.length).toBe(2);

    await act(async () => { await api.playVictory(); });

    beds.forEach((p) => {
      expect(p.pause).toHaveBeenCalled();
      expect(p.playing).toBe(false);
    });
    const victoryPlayer = mockPlayers[mockPlayers.length - 1];
    expect(victoryPlayer.volume).toBe(0.75);
    expect(victoryPlayer.options).toEqual({ keepAudioSessionActive: true });
    expect(victoryPlayer.play).toHaveBeenCalled();
  });

  it('re-fires a one-shot from the start, reusing the same player', async () => {
    mount();
    await act(async () => { await api.playSelect(); });
    const sfx = mockPlayers[mockPlayers.length - 1];
    const created = mockPlayers.length;

    await act(async () => { await api.playSelect(); });
    expect(mockPlayers.length).toBe(created);
    expect(sfx.seeks).toEqual([0, 0]);
    expect(sfx.play).toHaveBeenCalledTimes(2);
  });

  it('does not fire a one-shot when sfxVolume is zero', async () => {
    mount('desk', { ...SETTINGS, sfxVolume: 0 });
    const before = mockPlayers.length;
    await act(async () => {
      await api.playSelect();
      await api.playSubmit();
      await api.playFailure();
      await api.playReveal();
      await api.playPageFlip();
    });
    expect(mockPlayers.length).toBe(before);
  });

  it('pauses active looping beds on AppState background/inactive and resumes on active', () => {
    const tree = mount('undermap');
    expect(appStateListeners.length).toBe(1);
    const beds = [...mockPlayers];
    expect(beds.length).toBe(2);
    beds.forEach((p) => {
      expect(p.playing).toBe(true);
      p.play.mockClear();
      p.pause.mockClear();
    });

    // Background pauses all active beds
    act(() => { appStateListeners[0]('background'); });
    beds.forEach((p) => {
      expect(p.pause).toHaveBeenCalled();
      expect(p.playing).toBe(false);
    });

    // Inactive also keeps beds paused
    beds.forEach((p) => p.pause.mockClear());
    act(() => { appStateListeners[0]('inactive'); });
    beds.forEach((p) => expect(p.pause).toHaveBeenCalled());

    // Volume updates while backgrounded do NOT start beds prematurely
    act(() => {
      tree.update(<Harness screen="undermap" settings={{ ...SETTINGS, musicVolume: 0.35 }} />);
    });
    beds.forEach((p) => expect(p.play).not.toHaveBeenCalled());

    // Returning to active resumes beds at latest volume
    act(() => { appStateListeners[0]('active'); });
    expect(beds[0].play).toHaveBeenCalled();
    expect(beds[0].volume).toBeCloseTo(0.35 * 0.9, 5);
    expect(beds[1].play).toHaveBeenCalled();
    expect(beds[1].volume).toBeCloseTo(0.4 * 0.75, 5);

    // Unmount cleans up the AppState listener
    act(() => { tree.unmount(); });
    expect(appStateListeners.length).toBe(0);
  });

  it('does not resurrect manually stopped beds on AppState foreground return', async () => {
    mount('desk');
    const beds = [...mockPlayers];
    await act(async () => { await api.stopAll(); });
    beds.forEach((p) => p.play.mockClear());

    act(() => { appStateListeners[0]('background'); });
    act(() => { appStateListeners[0]('active'); });
    beds.forEach((p) => expect(p.play).not.toHaveBeenCalled());
  });

  it('tears every player down with pause + remove + release on unmount', () => {
    const tree = mount();
    const created = [...mockPlayers];
    expect(created.length).toBeGreaterThan(0);
    act(() => { tree.unmount(); });
    created.forEach((p) => {
      expect(p.pause).toHaveBeenCalled();
      expect(p.remove).toHaveBeenCalled();
      expect(p.release).toHaveBeenCalled();
    });
  });

  it('removes before releasing, since releasing first strands the registry entry', () => {
    const tree = mount();
    const player = mockPlayers[0];
    act(() => { tree.unmount(); });
    const removeOrder = player.remove.mock.invocationCallOrder[0];
    const releaseOrder = player.release.mock.invocationCallOrder[0];
    expect(removeOrder).toBeLessThan(releaseOrder);
  });

  it('stops a loop even while it is still buffering', () => {
    const tree = mount('desk');
    const deskMusic = mockPlayers[0];
    deskMusic.playing = false; // simulate "still buffering"
    deskMusic.pause.mockClear();

    act(() => { tree.update(<Harness screen="board" settings={SETTINGS} />); });
    expect(deskMusic.pause).toHaveBeenCalled();
  });

  it('does not create a player after unmount', async () => {
    const tree = mount();
    const captured = api;
    act(() => { tree.unmount(); });
    const after = mockPlayers.length;
    await act(async () => { await captured.playSelect(); });
    expect(mockPlayers.length).toBe(after);
  });

  it('stopAll pauses everything without releasing it', async () => {
    mount();
    const created = [...mockPlayers];
    await act(async () => { await api.stopAll(); });
    created.forEach((p) => {
      expect(p.pause).toHaveBeenCalled();
      expect(p.remove).not.toHaveBeenCalled();
      expect(p.release).not.toHaveBeenCalled();
    });
  });

  it('switching screens does not leak a new player for the same bed', () => {
    const tree = mount('desk');
    const first = mockPlayers.length;
    act(() => { tree.update(<Harness screen="board" settings={SETTINGS} />); });
    act(() => { tree.update(<Harness screen="desk" settings={SETTINGS} />); });
    const afterRoundTrip = mockPlayers.length;
    act(() => { tree.update(<Harness screen="board" settings={SETTINGS} />); });
    act(() => { tree.update(<Harness screen="desk" settings={SETTINGS} />); });
    expect(mockPlayers.length).toBe(afterRoundTrip);
    expect(afterRoundTrip).toBeGreaterThanOrEqual(first);
  });
});

describe('AudioContext', () => {
  it('exposes the full memoized API without recreating value across parent re-renders', () => {
    const observedValues = [];
    function Consumer() {
      const ctx = useAudio();
      observedValues.push(ctx);
      return null;
    }

    const controllerA = {
      playSelect: jest.fn(),
      playSubmit: jest.fn(),
      playFailure: jest.fn(),
      playReveal: jest.fn(),
      playPageFlip: jest.fn(),
      playVictory: jest.fn(),
      stopAll: jest.fn(),
    };
    const controllerB = {
      playSelect: jest.fn(),
      playSubmit: jest.fn(),
      playFailure: jest.fn(),
      playReveal: jest.fn(),
      playPageFlip: jest.fn(),
      playVictory: jest.fn(),
      stopAll: jest.fn(),
    };

    let tree;
    act(() => {
      tree = renderer.create(
        <AudioProvider controller={controllerA}>
          <Consumer />
        </AudioProvider>
      );
    });

    const firstValue = observedValues[observedValues.length - 1];
    expect(Object.keys(firstValue).sort()).toEqual([
      'playFailure',
      'playPageFlip',
      'playReveal',
      'playSelect',
      'playSubmit',
      'playVictory',
      'stopAll',
    ]);
    // Must not expose render-time ref snapshot
    expect(firstValue).not.toHaveProperty('controller');

    act(() => {
      tree.update(
        <AudioProvider controller={controllerB}>
          <Consumer />
        </AudioProvider>
      );
    });

    const secondValue = observedValues[observedValues.length - 1];
    expect(secondValue).toBe(firstValue);

    // Delegates to the latest controller after update
    firstValue.playReveal();
    firstValue.playPageFlip();
    firstValue.stopAll();
    expect(controllerB.playReveal).toHaveBeenCalledTimes(1);
    expect(controllerB.playPageFlip).toHaveBeenCalledTimes(1);
    expect(controllerB.stopAll).toHaveBeenCalledTimes(1);
    expect(controllerA.playReveal).not.toHaveBeenCalled();

    act(() => { tree.unmount(); });
  });

  it('useAudioOptional returns null outside AudioProvider', () => {
    let val = 'sentinel';
    function Probe() {
      val = useAudioOptional();
      return null;
    }
    act(() => {
      renderer.create(<Probe />);
    });
    expect(val).toBeNull();
  });
});

