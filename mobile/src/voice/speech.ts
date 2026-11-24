/* eslint-disable @typescript-eslint/no-require-imports -- inline requires break import cycles; see tryGuestLogin in api/tokens.ts */
import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import * as Speech from 'expo-speech';
import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';

import { useFarmStore } from '../store/farmStore';

export function speechLocale(language: string): 'te-IN' | 'en-IN' {
  return language === 'te' ? 'te-IN' : 'en-IN';
}

/**
 * Android doesn't say which voices are male, but Google's on-device voice ids follow a pattern
 * ("te-in-x-tem-local" = Telugu male). These are the male ids we know; anything named "male" counts too.
 */
const MALE_ID = new RegExp(
  [
    '-x-(tem|ene|end|iom|iol|cxm|mal)\\b', // Google on-device / network ids (te-in-x-tem-local, en-in-x-end-network…)
    '(Standard|Wavenet|Neural2|Chirp)-[BCD]\\b', // Google cloud-style names: B/C/D are the male Indian voices
    '(^|[^e])male', // engines that put "male" in the name (but not "female")
  ].join('|'),
  'i',
);
/** No male voice on the phone: the default voice at this pitch sounds clearly deeper. */
const FALLBACK_MALE_PITCH = 0.78;

export interface AppVoice {
  identifier: string;
  label: string;
  male: boolean;
}

let cache: Speech.Voice[] | null = null;
async function allVoices(): Promise<Speech.Voice[]> {
  if (!cache) {
    try {
      cache = await Speech.getAvailableVoicesAsync();
    } catch {
      cache = [];
    }
  }
  return cache;
}
allVoices(); // warm up so the first answer already uses the chosen voice

/** Voices for the language, likely-male first, on-device before network. */
export async function voicesFor(language: string): Promise<AppVoice[]> {
  const locale = speechLocale(language).toLowerCase();
  const list = (await allVoices()).filter((v) => v.language.replace('_', '-').toLowerCase() === locale);
  const isMale = (v: Speech.Voice) => MALE_ID.test(v.identifier) || MALE_ID.test(v.name);
  const local = (v: Speech.Voice) => !/network/i.test(v.identifier);
  return list
    .sort((a, b) => Number(isMale(b)) - Number(isMale(a)) || Number(local(b)) - Number(local(a)))
    .map((v) => ({ identifier: v.identifier, label: v.name, male: isMale(v) }));
}

function chosenVoice(language: string): { voice?: string; pitch: number } {
  const lang = language === 'te' ? 'te' : 'en';
  const saved = useFarmStore.getState().voiceIds?.[lang];
  const locale = speechLocale(language).toLowerCase();
  const available = (cache ?? []).filter((v) => v.language.replace('_', '-').toLowerCase() === locale);
  if (saved && available.some((v) => v.identifier === saved)) {
    return { voice: saved, pitch: 1 };
  }
  // Default: a male voice if the phone has one (installed ones first: a network voice needs a download and can stay
  // silent); otherwise the default voice a little deeper.
  const isMale = (v: Speech.Voice) => MALE_ID.test(v.identifier) || MALE_ID.test(v.name);
  const male =
    available.find((v) => isMale(v) && !/network/i.test(v.identifier)) ?? available.find(isMale);
  return male ? { voice: male.identifier, pitch: 1 } : { pitch: FALLBACK_MALE_PITCH };
}

// ---- Voice phase, app-wide: 'preparing' (server voice being generated) → 'playing' → 'idle'.
// The farmer avatar uses it to think while a voice is prepared and move its mouth only while sound plays.
// Only one voice ever plays: `owner` is who started it (a screen, see useScreenVoice), so each screen's
// Listen/Stop button follows the real audio.
export type VoicePhase = 'idle' | 'preparing' | 'playing';
let phase: VoicePhase = 'idle';
let owner: number | null = null;
const phaseListeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  phaseListeners.add(listener);
  return () => {
    phaseListeners.delete(listener);
  };
};

function setPhase(value: VoicePhase) {
  if (phase === value) return;
  phase = value;
  if (value === 'idle') owner = null;
  phaseListeners.forEach((l) => l());
}

export function useVoicePhase(): VoicePhase {
  return useSyncExternalStore(subscribe, () => phase);
}

/** Who started the voice playing now (null: nobody, or someone without an owner id). */
export function voiceOwner(): number | null {
  return owner;
}

/** True while the voice started by `id` is being prepared or played. */
export function useIsOwnVoice(id: number): boolean {
  return useSyncExternalStore(subscribe, () => owner === id && phase !== 'idle');
}

export function useIsSpeaking(): boolean {
  return useVoicePhase() === 'playing';
}

// ---- Live loudness of the playing voice, for lip-sync. Server audio reports PCM samples while it plays (Android
// Visualizer; needs the mic permission). Phone TTS doesn't, so the avatar falls back to a speech-like rhythm.
let level = 0;
let peak = 0.05;
let levelAt = 0;

function onSamples(frames: number[] | undefined) {
  if (!frames || frames.length === 0) return;
  let sum = 0;
  for (let i = 0; i < frames.length; i += 4) sum += frames[i] * frames[i];
  const rms = Math.sqrt(sum / Math.ceil(frames.length / 4));
  peak = Math.max(rms, peak * 0.995, 0.02); // adapts to the voice's loudness
  level = Math.min(1, rms / peak);
  levelAt = Date.now();
}

/** 0 (silent) … 1 (loudest) for the voice playing right now, or null when no live samples are available. */
export function getMouthLevel(): number | null {
  return Date.now() - levelAt < 250 ? level : null;
}

// ---- Telugu: natural male voice from the server (phones rarely have a male Telugu voice), phone voice as backup.
let seq = 0; // each speak() call gets a number; anything older is stale and must not play
let player: AudioPlayer | null = null;
let pendingDone: (() => void) | undefined;

let playerSubs: { remove: () => void }[] = [];

/** Silence and free the current player. Pause first: on some phones remove() alone lets the sound play on. */
function releasePlayer() {
  playerSubs.forEach((s) => s.remove());
  playerSubs = [];
  if (player) {
    const p = player;
    player = null;
    try {
      p.pause();
    } catch {
      // not playing
    }
    try {
      p.remove();
    } catch {
      // already released
    }
  }
}

function serverVoiceFor(language: string, voiceOverride?: string): boolean {
  if (language !== 'te' || voiceOverride) return false;
  // A phone voice picked in Settings wins; otherwise Telugu uses the server's male voice.
  return !useFarmStore.getState().voiceIds?.te;
}

/** How long the phone gets to start talking before we try again with its plain default voice. */
const PHONE_START_WAIT_MS = 2_500;

/**
 * Some phones stay silent with the chosen voice (not installed, needs a download, engine busy) and don't always say
 * so. If it fails or hasn't started in 2.5 s, say it again with the phone's default voice.
 */
function speakOnPhone(
  text: string,
  language: string,
  finished: () => void,
  voiceOverride?: string,
  plainVoice = false,
  onStarted?: () => void,
) {
  const mine = seq;
  const { voice, pitch } = plainVoice
    ? { voice: undefined, pitch: 1 }
    : voiceOverride
      ? { voice: voiceOverride, pitch: 1 }
      : chosenVoice(language);
  let started = false;
  let abandoned = false; // replaced by the retry: ignore this attempt's callbacks
  const retry = (): boolean => {
    if (abandoned || plainVoice || mine !== seq || (voice === undefined && pitch === 1)) return false;
    abandoned = true;
    Speech.stop();
    speakOnPhone(text, language, finished, undefined, true, onStarted);
    return true;
  };
  const timer = setTimeout(() => {
    if (!started) retry();
  }, PHONE_START_WAIT_MS);
  Speech.speak(text, {
    language: speechLocale(language),
    voice,
    pitch,
    rate: 0.95,
    onStart: () => {
      if (abandoned) return;
      started = true;
      clearTimeout(timer);
      setPhase('playing');
      onStarted?.();
    },
    onDone: () => {
      clearTimeout(timer);
      if (!abandoned) finished();
    },
    onStopped: () => {
      clearTimeout(timer);
      if (!abandoned) finished();
    },
    onError: () => {
      clearTimeout(timer);
      if (!retry() && !abandoned) finished();
    },
  });
}

/**
 * The server makes the voice for the whole text before it can be played (~1 s per 45 characters of Telugu).
 * Split it: a short first part that is ready in ~3 s, then parts of up to ~300 characters, all requested at once.
 * The first part plays while the rest are still being made, so the voice starts soon after the text appears.
 */
export function splitForSpeech(text: string): string[] {
  const sentences = (text.match(/[^.!?।\n]+[.!?।]*[\s]*/g) ?? [text]).map((s) => s.trim()).filter(Boolean);
  // A long first sentence: break it at a comma so the first part is still quick to make.
  const first = sentences[0] ?? '';
  const comma = first.length > 120 ? first.indexOf(', ', 30) : -1;
  if (comma > 0 && comma < 110) sentences.splice(0, 1, first.slice(0, comma + 1), first.slice(comma + 2));
  const parts: string[] = [];
  let current = '';
  for (const s of sentences) {
    const limit = parts.length === 0 ? 60 : 300; // first part: just over one short sentence
    if (current && (current.length >= limit || current.length + s.length > 300)) {
      parts.push(current);
      current = s;
    } else {
      current = current ? `${current} ${s}` : s;
    }
  }
  if (current) {
    // A tiny tail isn't worth its own request: join it to the part before.
    if (parts.length > 1 && current.length < 40) parts[parts.length - 1] += ` ${current}`;
    else parts.push(current);
  }
  return parts.length ? parts : [text];
}

async function fetchServerAudio(text: string): Promise<string> {
  // Inline require, not `await import()` (see api/tokens.ts).
  const { api } = require('../api/client') as typeof import('../api/client');
  const { API_BASE_URL } = require('../api/config') as typeof import('../api/config');
  const { audio_url } = await api<{ audio_url: string }>('/tts', {
    method: 'POST',
    body: { text, language: 'te' },
    timeoutMs: 45_000,
  });
  return API_BASE_URL.replace(/\/api\/v1$/, '') + audio_url;
}

let abortPlayback: (() => void) | null = null;

/** How long to wait for the server's first part before switching to the phone voice. */
const FIRST_PART_WAIT_MS = 8_000;

/**
 * Play one audio file; resolves true when it finished, false if it was stopped or replaced. With `onStart` (called
 * once, when the sound starts): if it hasn't started within `startWaitMs`, it gives up and resolves 'failed'.
 */
function playUrl(
  uri: string,
  mine: number,
  onStart?: () => void,
  startWaitMs = 6_000,
): Promise<boolean | 'failed'> {
  return new Promise((resolve) => {
    releasePlayer();
    if (mine !== seq) return resolve(false); // stopped or replaced meanwhile: never start a second voice
    abortPlayback = () => resolve(false);
    let started = false;
    const startTimer = onStart
      ? setTimeout(() => {
          if (started || mine !== seq) return;
          releasePlayer();
          abortPlayback = null;
          resolve('failed');
        }, startWaitMs)
      : undefined;
    const p = createAudioPlayer({ uri, headers: { 'ngrok-skip-browser-warning': '1' } });
    player = p;
    peak = 0.05;
    try {
      if (p.isAudioSamplingSupported) {
        p.setAudioSamplingEnabled(true);
        playerSubs.push(
          p.addListener('audioSampleUpdate', (sample) => {
            if (mine === seq) onSamples(sample.channels[0]?.frames);
          }),
        );
      }
    } catch {
      // no sampling (e.g. mic permission not granted yet): the avatar uses its speech rhythm instead
    }
    playerSubs.push(p.addListener('playbackStatusUpdate', (status) => {
      if (mine !== seq) {
        if (player === p) releasePlayer();
        return resolve(false);
      }
      if (status.playing) {
        setPhase('playing');
        if (!started) {
          started = true;
          clearTimeout(startTimer);
          onStart?.();
        }
      }
      if (status.didJustFinish) {
        releasePlayer();
        abortPlayback = null;
        resolve(true);
      }
    }));
    p.play();
  });
}

async function speakFromServer(text: string, language: string, mine: number, finished: () => void): Promise<boolean> {
  const parts = splitForSpeech(text);
  const ready = parts.map(() => false);
  const audio = parts.map((part, i) => {
    const request = fetchServerAudio(part);
    request.then(
      () => (ready[i] = true),
      () => undefined, // handled where it's awaited
    );
    return request;
  });
  try {
    // The server voice is usually ready in ~3 s. When the AI service is busy it can take much longer:
    // don't leave the farmer in silence, use the phone voice instead.
    await Promise.race([
      audio[0],
      new Promise((_, reject) => setTimeout(() => reject(new Error('server voice too slow')), FIRST_PART_WAIT_MS)),
    ]);
  } catch (e) {
    console.warn('Server voice unavailable, using the phone voice', e);
    return false;
  }
  if (mine !== seq) return true; // stopped or replaced meanwhile: stay quiet
  await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
  if (mine !== seq) return true;
  for (let i = 0; i < parts.length; i++) {
    if (!ready[i]) setPhase('preparing'); // the avatar thinks (mouth still) while the next part is made
    let uri: string;
    try {
      uri = await audio[i];
    } catch {
      // A later part failed: say the rest with the phone voice rather than stopping mid-answer.
      if (mine === seq) speakOnPhone(parts.slice(i).join(' '), language, finished);
      return true;
    }
    if (mine !== seq || !(await playUrl(uri, mine))) return true;
  }
  finished();
  return true;
}

/**
 * Read text aloud in the farmer's language. English: the phone's voice. Telugu: the server's natural male voice
 * (cached, so repeats are instant), falling back to the phone voice if the server can't make it.
 */
export function speak(
  text: string,
  language: string,
  onDone?: () => void,
  voiceOverride?: string,
  ownerId?: number,
): void {
  stopSpeaking();
  const mine = ++seq;
  pendingDone = onDone;
  const finished = () => {
    if (mine !== seq) return;
    setPhase('idle');
    const done = pendingDone;
    pendingDone = undefined;
    done?.();
  };
  owner = ownerId ?? null; // after stopSpeaking(), which cleared the old owner
  setPhase('preparing'); // right away, so Stop shows from the tap (the phone voice takes a moment to start)
  if (!serverVoiceFor(language, voiceOverride)) {
    speakOnPhone(text, language, finished, voiceOverride);
    return;
  }
  speakFromServer(text, language, mine, finished).then((ok) => {
    if (!ok && mine === seq) speakOnPhone(text, language, finished);
  });
}

/** True when answers in this language are spoken with the server's natural voice (else the phone's voice). */
export function usesServerVoice(language: string): boolean {
  return serverVoiceFor(language);
}

export interface LivePart {
  text: string;
  /** The server's voice for this part, or null: the phone says it. */
  audioUrl: string | null;
}

export interface LiveAnswer {
  add: (part: LivePart) => void;
  /** No more parts will come. */
  end: () => void;
}

/**
 * A live answer: parts arrive one by one and are spoken in order. Each part's text is handed to `show` exactly when
 * its voice starts, so the farmer reads what they hear. With `speak` off, or once the voice is stopped (Stop
 * button, leaving the screen, another voice), every part's text is shown straight away and nothing more is said.
 */
export function startLiveAnswer(
  language: string,
  show: (text: string) => void,
  opts: { speak: boolean; ownerId?: number },
): LiveAnswer {
  const queue: LivePart[] = [];
  let ended = false;
  let busy = false;
  let mine = -1;
  if (opts.speak) {
    stopSpeaking();
    mine = ++seq;
    owner = opts.ownerId ?? null;
    setPhase('preparing'); // the avatar thinks until the first part's voice starts
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false }).catch(() => undefined);
  }
  const silent = () => !opts.speak || mine !== seq;
  const next = () => {
    if (silent()) {
      while (queue.length) show(queue.shift()!.text);
      return;
    }
    if (busy) return;
    const part = queue.shift();
    if (!part) {
      setPhase(ended ? 'idle' : 'preparing'); // between parts: think (mouth still) until the next one arrives
      return;
    }
    busy = true;
    let shown = false;
    const reveal = () => {
      if (!shown) {
        shown = true;
        show(part.text);
      }
    };
    const after = () => {
      reveal(); // also when it never started (stopped, failed): the words must not go missing
      busy = false;
      next();
    };
    const onPhone = () => speakOnPhone(part.text, language, after, undefined, false, reveal);
    if (!part.audioUrl) {
      onPhone();
      return;
    }
    const { API_BASE_URL } = require('../api/config') as typeof import('../api/config');
    playUrl(API_BASE_URL.replace(/\/api\/v1$/, '') + part.audioUrl, mine, reveal).then((result) => {
      if (result === 'failed' && mine === seq) onPhone();
      else after();
    });
  };
  return {
    add: (part) => {
      queue.push(part);
      next();
    },
    end: () => {
      ended = true;
      next();
    },
  };
}

export function stopSpeaking(): void {
  seq++;
  Speech.stop();
  releasePlayer();
  abortPlayback?.();
  abortPlayback = null;
  setPhase('idle');
  const done = pendingDone;
  pendingDone = undefined;
  done?.();
}

// The app went to the background (home button, another app, screen off): stop talking.
AppState.addEventListener('change', (state) => {
  if (state === 'background') stopSpeaking();
});
