import React, { createContext, useContext, useEffect, useRef, useCallback, useMemo } from 'react';

const AudioContext = createContext(null);

export function AudioProvider({ children, controller }) {
  const audioRef = useRef(controller);

  // Keep latest controller reference synced without reading audioRef.current during render.
  useEffect(() => {
    audioRef.current = controller;
  }, [controller]);

  const playVictory = useCallback(() => audioRef.current?.playVictory?.(), []);
  const playReveal = useCallback(() => audioRef.current?.playReveal?.(), []);
  const playPageFlip = useCallback(() => audioRef.current?.playPageFlip?.(), []);
  const playFailure = useCallback(() => audioRef.current?.playFailure?.(), []);
  const playSubmit = useCallback(() => audioRef.current?.playSubmit?.(), []);
  const playSelect = useCallback(() => audioRef.current?.playSelect?.(), []);
  const stopAll = useCallback(() => audioRef.current?.stopAll?.(), []);

  const value = useMemo(() => ({
    playVictory,
    playReveal,
    playPageFlip,
    playFailure,
    playSubmit,
    playSelect,
    stopAll,
  }), [playVictory, playReveal, playPageFlip, playFailure, playSubmit, playSelect, stopAll]);

  return (
    <AudioContext.Provider value={value}>
      {children}
    </AudioContext.Provider>
  );
}

export function useAudio() {
  const context = useContext(AudioContext);
  if (!context) {
    throw new Error('useAudio must be used within an AudioProvider');
  }
  return context;
}

/** Like useAudio, but returns null instead of throwing when no provider is present. */
export function useAudioOptional() {
  return useContext(AudioContext);
}
