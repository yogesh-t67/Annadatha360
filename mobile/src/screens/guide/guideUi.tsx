import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { useFocusEffect } from '@react-navigation/native';
import {
  Bug,
  CalendarCheck,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Droplets,
  FlaskConical,
  Minus,
  Plus,
  Sprout,
  Wheat,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme, Tint } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { CropImage } from '../../components/CropImage';
import { createCropRecord, getCropGuide } from '../../api/endpoints';
import { sessionStatus } from '../../api/tokens';
import { errorMessageKey } from '../../api/errorMessage';
import type { CropGuideOut, GuideStep } from '../../api/types';
import { activeFarm, useFarmStore } from '../../store/farmStore';
import { AdviceProducts } from '../mart/DiagnosisProducts';

export const TOPIC_LOOK: Record<GuideStep['topic'], { icon: LucideIcon; tint: Tint; fg: string }> = {
  irrigation: { icon: Droplets, tint: 'water', fg: theme.color.status.infoText },
  fertilizer: { icon: FlaskConical, tint: 'sun', fg: theme.color.status.warningText },
  pest: { icon: Bug, tint: 'clay', fg: theme.color.status.dangerText },
  harvest: { icon: Wheat, tint: 'sun', fg: theme.color.status.warningText },
  general: { icon: Sprout, tint: 'leaf', fg: theme.color.surface.brandDeep },
};

/** "13 Nov" / "13 నవం". */
export function shortDate(iso: string, lang: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString(lang === 'te' ? 'te-IN' : 'en-IN', { day: 'numeric', month: 'short' });
}

export type GuideState =
  | { kind: 'loading' }
  | { kind: 'signedOut' } // or the farm isn't saved on the server yet
  | { kind: 'error'; messageKey: string }
  | { kind: 'needsSowing'; fieldId: number; crop: string }
  | { kind: 'ready'; guide: CropGuideOut };

/**
 * The crop guide of the farm on screen (the active farm), reloaded each time the screen shows. A farm with no
 * season or no sowing date comes back as needsSowing: the farmer says when they sowed and the guide starts.
 */
export function useCropGuide(): { state: GuideState; reload: () => void } {
  const { i18n } = useTranslation();
  const farm = useFarmStore(activeFarm);
  const [state, setState] = useState<GuideState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const fieldId = farm?.serverId;
      sessionStatus()
        .then(async (status) => {
          if (status !== 'signedIn' || !fieldId) return { kind: 'signedOut' } as const;
          const guides = await getCropGuide();
          const guide = guides.find((g) => g.field_id === fieldId && g.crop?.code === farm.crop);
          return guide?.sowing_date
            ? ({ kind: 'ready', guide } as const)
            : ({ kind: 'needsSowing', fieldId, crop: farm.crop } as const);
        })
        .then((s) => active && setState(s))
        .catch((e) => active && setState((old) => (old.kind === 'ready' ? old : { kind: 'error', messageKey: errorMessageKey(e) })));
      return () => {
        active = false;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [farm?.id, farm?.serverId, farm?.crop, i18n.language, attempt]),
  );

  return { state, reload: () => setAttempt((a) => a + 1) };
}

const QUICK_DAYS = [0, 7, 15, 30];

/** "When did you sow?": quick choices, or count the days back. Saves a sowing entry, which starts the guide. */
export function SowingPrompt({ fieldId, crop, onDone }: { fieldId: number; crop: string; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const [daysAgo, setDaysAgo] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

  async function save() {
    setBusy(true);
    setErrorKey(null);
    try {
      await createCropRecord('sowing', { happened_on: iso, field_id: fieldId, crop_code: crop });
      onDone();
    } catch (e) {
      setErrorKey(errorMessageKey(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ gap: theme.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <CropImage code={crop} size={56} />
        <View style={{ flex: 1 }}>
          <Text variant="label" weight="bold">
            {t('guide.whenSown', { crop: t(`crops.${crop}`) })}
          </Text>
          <Text variant="caption" color={theme.color.text.muted}>
            {t('guide.whenSownHint')}
          </Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
        {QUICK_DAYS.map((d) => (
          <Pressable
            key={d}
            accessibilityRole="button"
            accessibilityState={{ selected: daysAgo === d }}
            onPress={() => setDaysAgo(d)}
            style={{
              minHeight: 40,
              justifyContent: 'center',
              paddingHorizontal: theme.spacing.sm,
              borderRadius: theme.radius.full,
              borderWidth: 1.5,
              borderColor: daysAgo === d ? theme.color.surface.brand : theme.color.border.default,
              backgroundColor: daysAgo === d ? theme.color.surface.brandSoft : theme.color.surface.base,
            }}
          >
            <Text variant="bodyStrong" color={daysAgo === d ? theme.color.surface.brandDeep : theme.color.text.secondary}>
              {d === 0 ? t('guide.today') : t('guide.daysAgo', { count: d })}
            </Text>
          </Pressable>
        ))}
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: theme.spacing.xs,
          borderRadius: theme.radius.md,
          backgroundColor: theme.color.surface.canvas,
        }}
      >
        <StepButton icon={Minus} label={t('guide.dayLater')} disabled={daysAgo === 0} onPress={() => setDaysAgo((d) => Math.max(0, d - 1))} />
        <View style={{ alignItems: 'center' }}>
          <Text variant="h2">{shortDate(iso, i18n.language)}</Text>
          <Text variant="caption" color={theme.color.text.muted}>
            {daysAgo === 0 ? t('guide.today') : t('guide.daysAgo', { count: daysAgo })}
          </Text>
        </View>
        <StepButton icon={Plus} label={t('guide.dayEarlier')} disabled={daysAgo >= 240} onPress={() => setDaysAgo((d) => Math.min(240, d + 1))} />
      </View>
      {errorKey ? (
        <Text variant="caption" color={theme.color.status.dangerText}>
          {t(errorKey)}
        </Text>
      ) : null}
      <Button label={t('guide.start')} icon={CalendarCheck} loading={busy} onPress={save} />
    </Card>
  );
}

function StepButton({ icon: Icon, label, disabled, onPress }: { icon: LucideIcon; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 48,
        height: 48,
        borderRadius: theme.radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.color.surface.base,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        opacity: disabled ? 0.4 : 1,
      }}
    >
      <Icon size={22} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
    </Pressable>
  );
}

/** "Day 20–30 · 3 Dec – 13 Dec". */
export function stepWhen(step: GuideStep, t: TFunction, lang: string): string {
  const days = step.from_day === step.to_day ? t('guide.day', { day: step.from_day }) : t('guide.days', { from: step.from_day, to: step.to_day });
  if (!step.start_on || !step.end_on) return days;
  const dates = step.start_on === step.end_on ? shortDate(step.start_on, lang) : `${shortDate(step.start_on, lang)} – ${shortDate(step.end_on, lang)}`;
  return `${days} · ${dates}`;
}

/** Guide topics something can be bought for: the step's products show under it when it is open. */
const SHOP_TOPICS = new Set(['fertilizer', 'pest', 'irrigation']);

/**
 * One step on the timeline: a dot on the line (done ✓, now, coming), the topic icon, title; tap to read more.
 * Open and not done, a fertiliser, pest or watering step shows the products for it under the card.
 */
export function TimelineStep({ step, last, crop }: { step: GuideStep; last: boolean; crop?: string | null }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(step.state === 'now');
  const look = TOPIC_LOOK[step.topic] ?? TOPIC_LOOK.general;
  const Icon = look.icon;
  const done = step.state === 'done';
  const now = step.state === 'now';
  const Chevron = open ? ChevronUp : ChevronDown;
  const dotSize = now ? 22 : 16;

  return (
    <View style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
      {/* The line and its dot */}
      <View style={{ width: 22, alignItems: 'center' }}>
        <View
          style={{
            marginTop: 14,
            width: dotSize,
            height: dotSize,
            borderRadius: dotSize / 2,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: done ? theme.color.surface.brand : now ? theme.color.surface.brandBright : theme.color.surface.base,
            borderWidth: done || now ? 0 : 2,
            borderColor: step.state === 'next' ? theme.color.surface.brand : theme.color.border.strong,
          }}
        >
          {done ? <Check size={10} color={theme.color.text.inverse} strokeWidth={4} /> : null}
          {now ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.color.text.inverse }} /> : null}
        </View>
        {!last ? (
          <View style={{ flex: 1, width: 2, marginTop: 4, backgroundColor: done ? theme.color.surface.brandMid : theme.color.border.default }} />
        ) : null}
      </View>

      <View style={{ flex: 1, marginBottom: theme.spacing.sm, gap: theme.spacing.xs }}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`${stepWhen(step, t, i18n.language)}. ${step.title}`}
          onPress={() => setOpen(!open)}
          style={{
            padding: theme.spacing.sm,
            gap: theme.spacing.xxs,
            borderRadius: theme.radius.lg,
            borderWidth: now ? 2 : 1,
            borderColor: now ? theme.color.surface.brand : theme.color.border.default,
            backgroundColor: now ? theme.color.surface.brandSoft : theme.color.surface.base,
            opacity: done ? 0.7 : 1,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <View
              style={{
                width: 34,
                height: 34,
                borderRadius: theme.radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.tint[look.tint].bg,
              }}
            >
              <Icon size={18} color={look.fg} strokeWidth={2.25} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="micro" weight="semibold" color={now ? theme.color.surface.brandDeep : theme.color.text.muted}>
                {now ? `${t('guide.doNow')} · ` : step.state === 'next' ? `${t('guide.soon')} · ` : ''}
                {stepWhen(step, t, i18n.language)}
              </Text>
              <Text variant="bodyStrong" numberOfLines={open ? undefined : 2} style={done ? { textDecorationLine: 'line-through' } : undefined}>
                {step.title}
              </Text>
            </View>
            <Chevron size={18} color={theme.color.text.muted} strokeWidth={2.25} />
          </View>
          {open ? (
            <Text variant="body" color={theme.color.text.secondary}>
              {step.body}
            </Text>
          ) : null}
        </Pressable>
        {open && !done && SHOP_TOPICS.has(step.topic) ? (
          <AdviceProducts text={`${step.title}. ${step.body}`} crop={crop} topic={step.topic} />
        ) : null}
      </View>
    </View>
  );
}

/** Day N of about M, as a bar. */
export function GuideProgress({ guide }: { guide: CropGuideOut }) {
  const { t, i18n } = useTranslation();
  const day = guide.day ?? 0;
  const total = Math.max(guide.harvest_day ?? day, day, 1);
  const pct = Math.min(1, day / total);
  const harvestOn = guide.sowing_date && guide.harvest_day != null ? addDays(guide.sowing_date, guide.harvest_day) : null;
  return (
    <Card tone="brand" style={{ gap: theme.spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        {guide.crop ? <CropImage code={guide.crop.code} size={60} /> : null}
        <View style={{ flex: 1 }}>
          <Text variant="caption" weight="semibold" color={theme.color.text.inverseMuted}>
            {[guide.crop?.name, guide.field_name].filter(Boolean).join(' · ')}
          </Text>
          <Text variant="h1" color={theme.color.text.inverse}>
            {t('guide.dayOf', { day, total })}
          </Text>
        </View>
      </View>
      <View style={{ height: 10, borderRadius: 5, backgroundColor: theme.color.surface.onBrandGlass, overflow: 'hidden' }}>
        <View style={{ width: `${Math.round(pct * 100)}%`, height: '100%', borderRadius: 5, backgroundColor: theme.color.text.inverse }} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption" color={theme.color.text.inverseMuted}>
          {t('guide.sownOn', { date: shortDate(guide.sowing_date!, i18n.language) })}
        </Text>
        {harvestOn ? (
          <Text variant="caption" weight="semibold" color={theme.color.text.inverse}>
            {t('guide.harvestAround', { date: shortDate(harvestOn, i18n.language) })}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Home: what to do on the farm now, and what's next, from the crop guide; or "When did you sow?" to start it.
 * Hidden when the farmer isn't signed in or there is nothing to show.
 */
export function HomeGuideCard({ onOpen }: { onOpen: () => void }) {
  const { t, i18n } = useTranslation();
  const { state } = useCropGuide();

  if (state.kind === 'loading' || state.kind === 'signedOut' || state.kind === 'error') return null;
  if (state.kind === 'needsSowing') {
    return (
      <Card onPress={onOpen} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <CropImage code={state.crop} size={48} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong">{t('guide.homeStartTitle')}</Text>
          <Text variant="caption" color={theme.color.text.muted}>
            {t('guide.homeStartBody')}
          </Text>
        </View>
        <ChevronRight size={20} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
      </Card>
    );
  }

  const { guide } = state;
  const now = guide.steps.filter((s) => s.state === 'now').slice(0, 2);
  const next = guide.steps.find((s) => s.state === 'next');
  return (
    <Card style={{ gap: theme.spacing.xs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="label" weight="bold">
          {t('home.todayOnFarm')}
        </Text>
        <Text variant="caption" weight="semibold" color={theme.color.surface.brandDeep}>
          {t('guide.dayOf', { day: guide.day ?? 0, total: guide.harvest_day ?? guide.day ?? 0 })}
        </Text>
      </View>
      {now.length === 0 && !next ? (
        <Text variant="body" color={theme.color.text.muted}>
          {t('guide.nothingNow')}
        </Text>
      ) : null}
      {now.map((s) => (
        <MiniStep key={s.id} step={s} label={t('guide.doNow')} />
      ))}
      {next ? <MiniStep step={next} label={next.start_on ? t('guide.from', { date: shortDate(next.start_on, i18n.language) }) : t('guide.soon')} muted /> : null}
      <Button label={t('guide.openGuide')} variant="soft" compact icon={CalendarCheck} onPress={onOpen} />
    </Card>
  );
}

function MiniStep({ step, label, muted }: { step: GuideStep; label: string; muted?: boolean }) {
  const look = TOPIC_LOOK[step.topic] ?? TOPIC_LOOK.general;
  const Icon = look.icon;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        padding: theme.spacing.xs,
        borderRadius: theme.radius.md,
        backgroundColor: muted ? theme.color.surface.canvas : theme.color.surface.brandSoft,
      }}
    >
      <View style={{ width: 32, height: 32, borderRadius: theme.radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.color.tint[look.tint].bg }}>
        <Icon size={17} color={look.fg} strokeWidth={2.25} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="micro" weight="semibold" color={muted ? theme.color.text.muted : theme.color.surface.brandDeep}>
          {label}
        </Text>
        <Text variant="bodyStrong" numberOfLines={2}>
          {step.title}
        </Text>
      </View>
    </View>
  );
}

export function GuideLoading() {
  return (
    <Card style={{ alignItems: 'center', paddingVertical: theme.spacing.lg }}>
      <ActivityIndicator color={theme.color.surface.brand} />
    </Card>
  );
}
