import { useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';

import { LivePart, speak, startLiveAnswer, stopSpeaking, useIsOwnVoice, voiceOwner } from './speech';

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

  /**
   * Start a live answer (see startLiveAnswer): each part's text goes to `show` when its voice starts. Spoken only
   * while this screen is showing and `speakAloud` is on; otherwise the text is shown as it arrives.
   */
  const live = useCallback(
    (show: (text: string) => void, speakAloud: boolean) =>
      startLiveAnswer(i18n.language, show, { speak: speakAloud && focused.current, ownerId: id.current }),
    [i18n.language],
  );

  /** Say a finished live answer again, reusing its parts' voices (no new voice requests). */
  const replay = useCallback(
    (parts: LivePart[]) => {
      if (speaking) return stop();
      const player = live(() => undefined, true);
      parts.forEach(player.add);
      player.end();
    },
    [speaking, stop, live],
  );

  return { speaking, say, stop, toggle, live, replay };
}
