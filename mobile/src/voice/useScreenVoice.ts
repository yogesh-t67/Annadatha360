import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';

import { speak, stopSpeaking, useIsOwnVoice, voiceOwner } from './speech';

let nextId = 1;

/**
 * Reading aloud from one screen (or one part of it). Only one voice plays in the whole app; this one:
 * - `speaking` follows the real audio, so the Listen/Stop button never disagrees with what you hear,
 * - stops when the farmer leaves the screen (back, another tab, Home),
 * - `say` does nothing once the screen is left, so an answer that arrives late is never read out on another screen.
 */
export function useScreenVoice() {
  const { i18n } = useTranslation();
  const id = useRef(0);
  if (!id.current) id.current = nextId++;
  const focused = useRef(false);
  const speaking = useIsOwnVoice(id.current);

  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        if (voiceOwner() === id.current) stopSpeaking();
      };
    }, []),
  );

  const say = useCallback(
    (text: string) => {
      if (focused.current) speak(text, i18n.language, undefined, undefined, id.current);
    },
    [i18n.language],
  );

  const stop = useCallback(() => {
    if (voiceOwner() === id.current) stopSpeaking();
  }, []);

  const toggle = useCallback((text: string) => (speaking ? stop() : say(text)), [speaking, stop, say]);

  return { speaking, say, stop, toggle };
}
