'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {Volume2,VolumeX} from 'lucide-react';

const AMBIENCE_VOLUME = 0.18;

export default function TunnelAmbience({toolbar=false}:{toolbar?:boolean}) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const enabledRef = useRef(true);
  const playInFlightRef = useRef<Promise<void> | null>(null);
  const removeGestureListenersRef = useRef<(() => void) | null>(null);
  const [enabled, setEnabled] = useState(true);

  const attemptPlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio || !enabledRef.current || !audio.paused || playInFlightRef.current) return;

    audio.volume = AMBIENCE_VOLUME;
    const playRequest = audio.play();
    playInFlightRef.current = playRequest;
    playRequest
      .then(() => removeGestureListenersRef.current?.())
      .catch(() => {
        // Autoplay is commonly blocked; the next valid user gesture will try again.
      })
      .finally(() => {
        playInFlightRef.current = null;
      });
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    audio.volume = AMBIENCE_VOLUME;
    audio.loop = true;

    const handleGesture = () => attemptPlay();
    const removeGestureListeners = () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
      window.removeEventListener('wheel', handleGesture);
      window.removeEventListener('touchstart', handleGesture);
    };

    removeGestureListenersRef.current = removeGestureListeners;
    window.addEventListener('pointerdown', handleGesture, { passive: true });
    window.addEventListener('keydown', handleGesture);
    window.addEventListener('wheel', handleGesture, { passive: true });
    window.addEventListener('touchstart', handleGesture, { passive: true });
    attemptPlay();

    return () => {
      removeGestureListeners();
      removeGestureListenersRef.current = null;
      audio.pause();
    };
  }, [attemptPlay]);

  const toggleSound = () => {
    const nextEnabled = !enabledRef.current;
    enabledRef.current = nextEnabled;
    setEnabled(nextEnabled);

    const audio = audioRef.current;
    if (!audio) return;
    if (!nextEnabled) {
      audio.pause();
      return;
    }
    attemptPlay();
  };

  return (
    <>
      <audio
        ref={audioRef}
        className="tunnel-ambience-audio"
        src="/A8-Tunnel/audio/tunnel-ambience.mp3"
        preload="auto"
        loop
        aria-hidden="true"
      />
      <button
        type="button"
        className={toolbar?"tunnel-tool tunnel-labelled-tool tunnel-sound-tool":"tunnel-sound-toggle"}
        data-tool-label={toolbar?'声音':undefined}
        aria-pressed={enabled}
        aria-label={enabled ? '关闭隧道环境音' : '开启隧道环境音'}
        title={enabled ? '关闭隧道环境音' : '开启隧道环境音'}
        onClick={toggleSound}
      >
        {toolbar?(enabled?<Volume2 aria-hidden="true"/>:<VolumeX aria-hidden="true"/>):`SOUND ${enabled?'ON':'OFF'}`}
      </button>
    </>
  );
}
