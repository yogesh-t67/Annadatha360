import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { RouteProp, useRoute } from '@react-navigation/native';
import {
  ArrowRight,
  Bug,
  CalendarClock,
  Droplet,
  Leaf,
  MessageCircle,
  Mic,
  Send,
  Smartphone,
  Square,
  TriangleAlert,
  UserRound,
  Volume2,
} from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
type MicState = 'idle' | 'listening' | 'thinking' | 'speaking';
import { Notice } from '../../components/Notice';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { AskStackParamList } from '../../navigation/types';
import { activeFarm, useFarmStore } from '../../store/farmStore';
import { askAssistantLive, LiveEvent } from '../../api/endpoints';
import { ApiError, StreamHandle } from '../../api/client';
import { errorMessageKey } from '../../api/errorMessage';
import { useSession } from '../../api/useSession';
import { LivePart, stopSpeaking, usesServerVoice, useVoicePhase } from '../../voice/speech';
import { useScreenVoice } from '../../voice/useScreenVoice';
import { AvatarMood, AvatarState, FarmerAvatar } from '../../components/FarmerAvatar';
import { SectionTitle } from '../../components/SectionTitle';
import { AdviceProducts } from '../mart/DiagnosisProducts';
import { SpeechInputError, useSpeechInput } from '../../voice/useSpeechInput';
import { RecorderError, useVoiceRecorder } from '../../voice/useVoiceRecorder';

const commonQuestions = [
  { key: 'yellowLeaves', icon: Leaf },
  { key: 'whenIrrigate', icon: Droplet },
  { key: 'insects', icon: Bug },
  { key: 'whenSell', icon: CalendarClock },
] as const;

const DEVICE_MIC_ERROR_KEYS: Record<SpeechInputError, string> = {
  unavailable: 'voice.micUnavailable',
  'not-allowed': 'voice.micDenied',
  'no-speech': 'voice.noSpeech',
  'language-not-supported': 'voice.languageNotSupported',
  other: 'errors.generic',
};

const RECORDER_ERROR_KEYS: Record<RecorderError, string> = {
  'not-allowed': 'voice.micDenied',
  'too-short': 'voice.tooShort',
  'no-speech': 'voice.noSpeech',
  failed: 'errors.generic',
};

export function VoiceAssistantScreen() {
  const { t, i18n } = useTranslation();
  const { navigation, open } = useAppNavigation();
  const route = useRoute<RouteProp<AskStackParamList, 'Voice'>>();
  const voiceEnabled = useFarmStore((s) => s.voiceEnabled);

  const [question, setQuestion] = useState('');
  /** What the AI heard / was asked, shown above the answer ("You asked: …"). */
  const [asked, setAsked] = useState<string | null>(null);
  const [answer, setAnswer] = useState<string | null>(null);
  const [threadId, setThreadId] = useState<number | undefined>();
  // Questions are about the selected farm; a new chat starts when the farmer switches farm.
  const fieldId = useFarmStore((s) => activeFarm(s).serverId);
  const activeFarmId = useFarmStore((s) => s.activeFarmId);
  const crop = useFarmStore((s) => activeFarm(s).crop);
  useEffect(() => setThreadId(undefined), [activeFarmId]);
  const [asking, setAsking] = useState(false);
  const voice = useScreenVoice();
  const speaking = voice.speaking;
  const [errorKey, setErrorKey] = useState<string | null>(null);
  /** The server can't hear audio (AI provider without voice): fall back to the phone's speech-to-text. */
  const [deviceSpeech, setDeviceSpeech] = useState(false);

  // Re-checked on focus: the farmer may have just come back from verifying their phone.
  const { needsVerify, refresh } = useSession();
  /** The last question sent (typed or recorded), so "Try again" can send it again after an error. */
  type Question = { text: string; newThread?: boolean } | { recordingUri: string };
  const [lastSend, setLastSend] = useState<Question | null>(null);
  /** The answer's parts with their voices, so Listen replays them without making the voice again. */
  const liveParts = useRef<LivePart[]>([]);
  const liveStream = useRef<StreamHandle | null>(null);
  useEffect(() => () => liveStream.current?.cancel(), []);

  /** Last question that got an answer; re-asked when the farmer switches language. */
  const lastAsked = useRef<string | null>(null);
  /** Set when the question came from a "common question" chip, so it can be re-translated. */
  const [chipKey, setChipKey] = useState<string | null>(null);

  /**
   * Shared by typed and spoken questions. The answer arrives live, part by part: each part's words appear on screen
   * when its voice starts (voice on), so the farmer hears and reads the same thing at the same time.
   */
  const run = useCallback(
    async (question: Question) => {
      // Signed out: the "Verify phone" card shows. Offline: send anyway and show "No internet" + Try again.
      if ((await refresh()) === 'signedOut') return;
      setLastSend(question);
      stopSpeaking();
      liveStream.current?.cancel();
      setAsking(true);
      setErrorKey(null);
      setAnswer(null);
      liveParts.current = [];
      const parts = liveParts.current;
      const player = voice.live((text) => setAnswer((shown) => (shown ? `${shown} ${text}` : text)), voiceEnabled);
      let failed: Extract<LiveEvent, { type: 'error' }> | null = null;
      const stream = askAssistantLive(
        'text' in question ? { text: question.text } : question,
        {
          threadId: 'text' in question && question.newThread ? undefined : threadId,
          fieldId,
          voice: voiceEnabled && usesServerVoice(i18n.language),
        },
        (event) => {
          if (event.type === 'heard') setAsked(event.text);
          else if (event.type === 'part') {
            const part = { text: event.text, audioUrl: event.audio_url };
            parts.push(part);
            player.add(part);
          } else if (event.type === 'done') {
            setThreadId(event.thread.id);
            lastAsked.current = event.message.content;
            setAsked(event.message.content);
          } else if (event.type === 'error') failed = event;
        },
      );
      liveStream.current = stream;
      try {
        await stream.done;
        const error = failed as Extract<LiveEvent, { type: 'error' }> | null;
        if (error) throw new ApiError(503, error.code, error.message);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'voice_not_supported') {
          setDeviceSpeech(true);
          setErrorKey('voice.tryAgainMic');
        } else {
          setErrorKey(errorMessageKey(e));
        }
      } finally {
        player.end();
        if (liveStream.current === stream) liveStream.current = null;
        setAsking(false);
      }
    },
    [voiceEnabled, voice, refresh, threadId, fieldId, i18n.language],
  );

  const ask = useCallback(
    (text: string, opts: { newThread?: boolean } = {}) => {
      const q = text.trim();
      if (!q || asking) return;
      setAsked(q);
      return run({ text: q, newThread: opts.newThread });
    },
    [asking, run],
  );

  // Main path: record → the AI hears the audio directly (one step, good with Telugu).
  const recorder = useVoiceRecorder((uri) => {
    setAsked(null);
    setQuestion('');
    setChipKey(null);
    run({ recordingUri: uri });
  });

  // Fallback path: on-device speech-to-text, then a typed question.
  const speech = useSpeechInput(i18n.language, (transcript) => {
    setQuestion(transcript);
    setChipKey(null);
    ask(transcript);
  });

  const incoming = route.params?.question;
  useEffect(() => {
    if (incoming) {
      setQuestion(incoming);
      setChipKey(null);
      setAnswer(null);
      setAsked(null);
    }
  }, [incoming]);

  // Opened by tapping the farmer on Home: start listening straight away (one tap from Home to talking).
  const listenRequest = route.params?.listen;
  useEffect(() => {
    if (!listenRequest || recorder.recording || asking) return;
    stopSpeaking();
    setErrorKey(null);
    if (deviceSpeech) speech.start();
    else recorder.start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listenRequest]);

  // Language switched: the AI answer on screen is in the old language. Re-translate a chip question and
  // ask again (fresh thread, so the reply is in the new language only).
  const prevLanguage = useRef(i18n.language);
  useEffect(() => {
    if (prevLanguage.current === i18n.language) return;
    prevLanguage.current = i18n.language;
    stopSpeaking();
    setErrorKey(null);
    const q = chipKey ? t(`voice.questions.${chipKey}`) : question;
    if (chipKey) setQuestion(q);
    if (answer && lastAsked.current) {
      setThreadId(undefined);
      ask(chipKey ? q : lastAsked.current, { newThread: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [i18n.language]);

  const listening = deviceSpeech ? speech.listening : recorder.recording;
  // Avatar follows the same lifecycle; "speaking" comes from the actual audio (starts when the voice does).
  const voicePhase = useVoicePhase(); // 'preparing' while the Telugu server voice is generated
  // "Speaking" only while sound plays (it wins over thinking: the answer is spoken while later parts still arrive).
  const micState: MicState = listening
    ? 'listening'
    : speaking && voicePhase === 'playing'
      ? 'speaking'
      : asking || speaking
        ? 'thinking'
        : 'idle';
  const avatarState: AvatarState = listening
    ? 'listening'
    : voicePhase === 'playing'
      ? 'speaking'
      : asking || voicePhase === 'preparing'
        ? 'thinking'
        : 'idle';
  // Reaction after a turn: nothing heard → confused; error/busy → concerned; a normal answer → agree.
  const micErrorShown = deviceSpeech ? speech.error : recorder.error;
  const avatarMood: AvatarMood =
    errorKey === 'voice.noSpeech' || micErrorShown === 'no-speech' || micErrorShown === 'too-short'
      ? 'confused'
      : errorKey
        ? 'concerned'
        : 'agree';

  function onMicPress() {
    setErrorKey(null);
    if (micState === 'listening') {
      if (deviceSpeech) speech.stop();
      else recorder.stop(); // sends the recording
      return;
    }
    if (speaking) {
      voice.stop(); // also between parts of a live answer: the rest of its words still appear
      return;
    }
    if (micState === 'thinking') return;
    if (deviceSpeech) speech.start();
    else recorder.start();
  }

  const status =
    micState === 'listening'
      ? t('voice.listening')
      : micState === 'thinking'
        ? t('voice.thinking')
        : micState === 'speaking'
          ? t('voice.speakingTapToStop')
          : t('voice.tapToSpeak');
  const hint =
    micState === 'listening'
      ? `${t('voice.tapAgainToSend')} · 0:${String(recorder.seconds).padStart(2, '0')}`
      : micState === 'idle'
        ? t('voice.speakHint')
        : null;

  const micErrorKey = deviceSpeech
    ? speech.error && DEVICE_MIC_ERROR_KEYS[speech.error]
    : recorder.error && RECORDER_ERROR_KEYS[recorder.error];

  return (
    <ScreenContainer ads>
      <Text variant="h1">{t('voice.title')}</Text>

      {/* The farmer is the voice button: green ring = tap to talk, red = listening (tap again to send). */}
      <View style={{ alignItems: 'center', gap: theme.spacing.xs }} accessibilityLiveRegion="polite">
        <FarmerAvatar
          state={avatarState}
          mood={avatarMood}
          size={120}
          onPress={onMicPress}
          disabled={asking && !speaking}
          accessibilityLabel={status}
        />
        <Text
          variant="h2"
          align="center"
          color={micState === 'listening' ? theme.color.status.dangerText : theme.color.text.primary}
        >
          {status}
        </Text>
        {hint ? (
          <Text variant="body" align="center" color={theme.color.text.muted}>
            {hint}
          </Text>
        ) : null}
      </View>
      {deviceSpeech && speech.listening && speech.partial ? (
        <Text variant="bodyStrong" align="center">
          {speech.partial}
        </Text>
      ) : null}
      {micErrorKey ? <Notice icon={Mic} message={t(micErrorKey)} /> : null}
      {errorKey ? (
        <Notice
          icon={TriangleAlert}
          message={t(errorKey)}
          // Nothing heard or the mic fell back: the farmer needs to speak again, not resend.
          onRetry={
            lastSend && errorKey !== 'voice.noSpeech' && errorKey !== 'voice.tryAgainMic' ? () => run(lastSend) : undefined
          }
          retrying={asking}
        />
      ) : null}

      {needsVerify ? (
        <Card tone="soft" style={{ gap: theme.spacing.sm }}>
          <Text variant="body">{t('voice.signInNeeded')}</Text>
          <Button
            label={t('voice.verifyNow')}
            icon={Smartphone}
            compact
            onPress={() => navigation.navigate('VerifyPhone', { returnTo: 'back' })}
          />
        </Card>
      ) : null}

      {/* What was asked + the answer, right under the mic so the farmer sees it without scrolling. */}
      {asked && (asking || answer) ? (
        <View style={{ flexDirection: 'row', gap: theme.spacing.sm, alignItems: 'center' }}>
          <UserRound size={theme.iconSize.row} color={theme.color.text.muted} strokeWidth={2.25} />
          <View style={{ flex: 1 }}>
            <Text variant="body" color={theme.color.text.muted}>
              {t('voice.youAsked')}
            </Text>
            <Text variant="bodyStrong">{asked}</Text>
          </View>
        </View>
      ) : null}

      {answer ? (
        <Card tone="soft">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <MessageCircle size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
            <Text variant="label" weight="bold">
              {t('voice.answerTitle')}
            </Text>
          </View>
          <Text variant="body" color={theme.color.text.secondary}>
            {answer}
          </Text>
          <Button
            label={speaking ? t('voice.stopSpeaking') : t('voice.listen')}
            icon={speaking ? Square : Volume2}
            variant="soft"
            compact
            onPress={() => (liveParts.current.length ? voice.replay(liveParts.current) : voice.toggle(answer))}
          />
          <Button label={t('voice.viewDiagnosis')} variant="secondary" compact trailingIcon={ArrowRight} onPress={() => open('Diagnosis')} />
        </Card>
      ) : null}

      {/* The products the answer names (urea, a spray…), once the whole answer is in. */}
      {answer ? <AdviceProducts text={asking ? null : answer} crop={crop} /> : null}

      {/* Typing is the secondary way in. */}
      <SectionTitle>{t('voice.orType')}</SectionTitle>
      <TextField
        value={question}
        onChangeText={(v) => {
          setQuestion(v);
          setChipKey(null);
        }}
        placeholder={t('voice.placeholder')}
        multiline
        editable={!asking}
      />
      <Button
        label={t('voice.getAnswer')}
        trailingIcon={Send}
        disabled={!question.trim() || asking || listening}
        onPress={() => ask(question)}
      />

      <SectionTitle>{t('voice.commonQuestions')}</SectionTitle>
      <View style={{ gap: theme.spacing.xs }}>
        {commonQuestions.map((q) => (
          <Pressable
            key={q.key}
            accessibilityRole="button"
            disabled={asking || listening}
            onPress={() => {
              const text = t(`voice.questions.${q.key}`);
              setQuestion(text);
              setChipKey(q.key);
              ask(text); // one tap asks — no extra "Get answer" step
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              minHeight: theme.touchTarget.row,
              paddingHorizontal: theme.spacing.md,
              paddingVertical: theme.spacing.xs,
              borderRadius: theme.radius.lg,
              borderWidth: 1,
              borderColor: theme.color.border.default,
              backgroundColor: pressed ? theme.color.surface.brandSoft : theme.color.surface.base,
            })}
          >
            <q.icon size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2} />
            <Text variant="bodyStrong" color={theme.color.text.secondary} style={{ flex: 1 }}>
              {t(`voice.questions.${q.key}`)}
            </Text>
          </Pressable>
        ))}
      </View>
    </ScreenContainer>
  );
}
