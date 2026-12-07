import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import {
  Banknote,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Droplet,
  ExternalLink,
  FileText,
  Gift,
  ListChecks,
  Shield,
  Smartphone,
  Sprout,
  Square,
  Tag,
  TriangleAlert,
  UserCheck,
  Volume2,
  WifiOff,
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme, Tint } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { IconChip } from '../../components/IconChip';
import { Notice } from '../../components/Notice';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { getScheme, getSchemes } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import { useSession } from '../../api/useSession';
import type { SchemeDetail, SchemeSummary } from '../../api/types';
import { useScreenVoice } from '../../voice/useScreenVoice';

const CATEGORY_STYLE: Record<SchemeSummary['category'], { icon: LucideIcon; tint: Tint }> = {
  income_support: { icon: Banknote, tint: 'leaf' },
  insurance: { icon: Shield, tint: 'sky' },
  credit: { icon: CreditCard, tint: 'sun' },
  subsidy: { icon: Tag, tint: 'leaf' },
  soil: { icon: Sprout, tint: 'leaf' },
  irrigation: { icon: Droplet, tint: 'sky' },
  other: { icon: FileText, tint: 'stone' },
};

function Section({ icon: Icon, title, items }: { icon: LucideIcon; title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <View style={{ gap: theme.spacing.xxs }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <Icon size={theme.iconSize.inline} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
        <Text variant="bodyStrong">{title}</Text>
      </View>
      {items.map((line, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: theme.spacing.xs, paddingLeft: theme.spacing.xxs }}>
          <Text variant="body" color={theme.color.surface.brand}>
            {items.length > 1 ? `${i + 1}.` : '•'}
          </Text>
          <Text variant="body" style={{ flex: 1 }}>
            {line}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Expandable: benefits, who can apply, documents, how to apply, official links, read aloud. */
function SchemeDetails({ slug }: { slug: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<SchemeDetail | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const voice = useScreenVoice();
  const speaking = voice.speaking;

  function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) voice.stop();
    if (next && !detail) {
      setErrorKey(null);
      getScheme(slug)
        .then(setDetail)
        .catch((e) => setErrorKey(errorMessageKey(e)));
    }
  }

  function listen(d: SchemeDetail) {
    if (speaking) {
      voice.stop();
      return;
    }
    const text = [d.name, d.benefits ?? d.summary, t('schemes.eligibility'), ...d.eligibility, t('schemes.howToApply'), ...d.steps]
      .filter(Boolean)
      .join('. ');
    voice.say(text);
  }

  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={toggle}
        style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, minHeight: theme.touchTarget.minimum }}
      >
        <Text variant="bodyStrong" color={theme.color.surface.brandDeep}>
          {open ? t('schemes.hideDetails') : t('schemes.details')}
        </Text>
        <Chevron size={theme.iconSize.inline} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
      </Pressable>

      {open ? (
        errorKey ? (
          <Notice icon={TriangleAlert} message={t(errorKey)} />
        ) : !detail ? (
          <ActivityIndicator color={theme.color.surface.brand} />
        ) : (
          <View style={{ gap: theme.spacing.sm }}>
            {detail.benefits ? <Section icon={Gift} title={t('schemes.benefits')} items={[detail.benefits]} /> : null}
            <Section icon={UserCheck} title={t('schemes.eligibility')} items={detail.eligibility} />
            <Section icon={FileText} title={t('schemes.documents')} items={detail.documents} />
            <Section icon={ListChecks} title={t('schemes.howToApply')} items={detail.steps} />
            <Button
              label={speaking ? t('voice.stopSpeaking') : t('voice.listen')}
              icon={speaking ? Square : Volume2}
              variant="soft"
              compact
              onPress={() => listen(detail)}
            />
            {detail.application_url ? (
              <Button
                label={t('schemes.applyOnline')}
                icon={ExternalLink}
                compact
                onPress={() => Linking.openURL(detail.application_url!)}
              />
            ) : null}
            <Pressable accessibilityRole="link" onPress={() => Linking.openURL(detail.source_url)}>
              <Text variant="caption" color={theme.color.text.muted}>
                {`${t('schemes.officialSource')}: ${detail.source_url.replace(/^https?:\/\//, '')}`}
              </Text>
            </Pressable>
          </View>
        )
      ) : null}
    </View>
  );
}

export function GovernmentSchemesScreen() {
  const { t, i18n } = useTranslation();
  const { navigation, ask } = useAppNavigation();

  const [schemes, setSchemes] = useState<SchemeSummary[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const { signedIn, needsVerify, offline, checking, retry, attempt } = useSession();

  useEffect(() => {
    if (signedIn !== true) {
      if (signedIn === false) setLoading(false);
      return;
    }
    setLoading(true);
    setErrorKey(null);
    getSchemes()
      .then(setSchemes)
      .catch((e) => setErrorKey(errorMessageKey(e)))
      .finally(() => setLoading(false));
  }, [signedIn, i18n.language, attempt]); // reload in the new language when the farmer switches

  return (
    <ScreenContainer showBack ads>
      <Text variant="h1">{t('schemes.title')}</Text>

      {offline ? (
        <Notice icon={WifiOff} message={t('errors.network')} onRetry={retry} retrying={checking} />
      ) : needsVerify ? (
        <Card tone="soft">
          <Text variant="body">{t('voice.signInNeeded')}</Text>
          <Button
            label={t('voice.verifyNow')}
            icon={Smartphone}
            compact
            onPress={() => navigation.navigate('VerifyPhone', { returnTo: 'back' })}
          />
        </Card>
      ) : loading ? (
        <Card style={{ alignItems: 'center', paddingVertical: theme.spacing.lg }}>
          <ActivityIndicator color={theme.color.surface.brand} />
        </Card>
      ) : errorKey ? (
        <Notice icon={TriangleAlert} message={t(errorKey)} onRetry={retry} retrying={loading} />
      ) : !schemes || schemes.length === 0 ? (
        <Notice icon={FileText} message={t('schemes.none')} />
      ) : (
        schemes.map((s) => {
          const style = CATEGORY_STYLE[s.category];
          return (
            <Card key={s.slug}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
                <IconChip icon={style.icon} tint={style.tint} />
                <View style={{ flex: 1, gap: theme.spacing.xxs }}>
                  <Text variant="label" weight="bold">{s.name}</Text>
                  <Text variant="body" color={theme.color.text.muted}>
                    {s.summary}
                  </Text>
                  <Text variant="body" color={theme.color.text.muted}>
                    {`${s.authority === 'central' ? t('schemes.central') : t(`schemes.stateGovt.${s.state === 'TG' ? 'ts' : 'ap'}`)} · ${t('schemes.verifiedOn', { date: s.last_verified_on })}`}
                  </Text>
                </View>
              </View>
              {s.possibly_eligible != null ? (
                <View
                  style={{
                    alignSelf: 'flex-start',
                    paddingHorizontal: theme.spacing.sm,
                    paddingVertical: theme.spacing.xxs,
                    borderRadius: theme.radius.full,
                    backgroundColor: s.possibly_eligible ? theme.color.status.successBg : theme.color.status.dangerBg,
                  }}
                >
                  <Text
                    variant="bodyStrong"
                    color={s.possibly_eligible ? theme.color.status.successText : theme.color.status.dangerText}
                  >
                    {s.possibly_eligible ? t('schemes.mayQualify') : t('schemes.mayNotQualify')}
                  </Text>
                </View>
              ) : null}
              <SchemeDetails key={`${s.slug}-${i18n.language}`} slug={s.slug} />
              <Button label={t('schemes.askEligibility')} variant="secondary" compact onPress={() => ask(s.name)} />
            </Card>
          );
        })
      )}
      <Notice message={t('schemes.contentNotice')} />
    </ScreenContainer>
  );
}
