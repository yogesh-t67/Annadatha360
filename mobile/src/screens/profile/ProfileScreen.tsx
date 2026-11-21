import React from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, ChevronRight, CircleAlert, History, MapPin, Pencil, Phone, Plus, Sprout, UserRound } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { CropImage } from '../../components/CropImage';
import { ProfileInitials } from '../../components/ProfileInitials';
import { displayName } from '../../i18n/transliterate';
import { farmName, useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { formatPhone, usePhoneVerified, useProfileCompletion } from './profileHooks';

/**
 * The farmer's own page (from the header menu, or Services): who they are, where they farm and their farms.
 * Each section opens its own short edit page; farms are edited in the Farm tab, so a farm's details live in
 * one place only. Settings and logout are in the header menu.
 */
export function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const { navigation, open } = useAppNavigation();
  const name = useFarmStore((s) => s.name);
  const nameTe = useFarmStore((s) => s.nameTe);
  const phone = useFarmStore((s) => s.phone);
  const region = useFarmStore((s) => s.region);
  const district = useFarmStore((s) => s.district);
  const mandal = useFarmStore((s) => s.mandal);
  const village = useFarmStore((s) => s.village);
  const farms = useFarmStore((s) => s.farms);
  const activeFarmId = useFarmStore((s) => s.activeFarmId);
  const verified = usePhoneVerified();
  const { percent, next: nextStep } = useProfileCompletion(verified);

  const shownName = displayName(name, nameTe, i18n.language);
  // The name in the other script, under the main one (Telugu app: the English spelling, and the other way round).
  const otherName = i18n.language === 'te' ? (/[a-z]/i.test(name) ? name.trim() : '') : displayName(name, nameTe, 'te');
  const place = [village.trim(), mandal.trim(), t(`districts.${district}`)].filter(Boolean).join(', ');
  const verifyPhone = () => navigation.navigate('VerifyPhone', { returnTo: 'back' });
  const editFarm = (farmId?: string) =>
    navigation.navigate('FarmTab', { screen: 'FarmEdit', params: farmId ? { farmId } : {}, initial: false });

  return (
    <ScreenContainer showBack>
      {/* Who: initials, name in both scripts, phone with its verified state, and the place */}
      <Card tone="soft" padding="md" style={{ alignItems: 'center', gap: theme.spacing.xs }}>
        <ProfileInitials size={84} />
        <View style={{ alignItems: 'center' }}>
          <Text variant="h2" align="center">
            {shownName || t('profile.noName')}
          </Text>
          {otherName && otherName !== shownName ? (
            <Text variant="body" align="center" color={theme.color.text.muted}>
              {otherName}
            </Text>
          ) : null}
        </View>
        {phone || verified !== null ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center', gap: theme.spacing.xs }}>
            {phone ? (
              <Text variant="bodyStrong" color={theme.color.text.secondary}>
                {`+91 ${formatPhone(phone)}`}
              </Text>
            ) : null}
            {verified === null ? null : <VerifiedPill verified={verified} />}
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs, maxWidth: '100%' }}>
          <MapPin size={16} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
          <Text variant="body" color={theme.color.text.muted} numberOfLines={2} style={{ flexShrink: 1 }}>
            {place}
          </Text>
        </View>
      </Card>

      {nextStep ? (
        <Card onPress={nextStep.fix} accessibilityLabel={`${t('profile.complete', { percent })}. ${t(`profile.missing.${nextStep.key}`)}`}>
          <Text variant="label" weight="bold">
            {t('profile.complete', { percent })}
          </Text>
          <View
            style={{ height: 10, borderRadius: theme.radius.full, backgroundColor: theme.color.surface.brandSoft, overflow: 'hidden' }}
          >
            <View style={{ width: `${percent}%`, height: '100%', borderRadius: theme.radius.full, backgroundColor: theme.color.surface.brand }} />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
            <CircleAlert size={theme.iconSize.inline} color={theme.color.status.warningDot} strokeWidth={2.25} />
            <Text variant="bodyStrong" color={theme.color.surface.brandDeep} style={{ flex: 1 }}>
              {t(`profile.missing.${nextStep.key}`)}
            </Text>
            <ChevronRight size={theme.iconSize.inline} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
          </View>
        </Card>
      ) : null}

      <Section icon={UserRound} title={t('profile.personal')} onEdit={() => open('ProfilePersonal')}>
        <Row label={t('farmerProfile.name')} value={name.trim()} />
        {/[a-z]/i.test(name) ? (
          <Row label={t('profile.nameTe')} value={nameTe.trim() || displayName(name, '', 'te')} />
        ) : null}
        <Row label={t('profile.phone')} value={phone ? `+91 ${formatPhone(phone)}` : ''}>
          {verified === false ? (
            <Button
              label={phone ? t('profile.verifyPhone') : t('profile.addPhone')}
              variant="soft"
              compact
              icon={Phone}
              onPress={verifyPhone}
            />
          ) : null}
        </Row>
      </Section>

      <Section icon={MapPin} title={t('profile.address')} onEdit={() => open('ProfileAddress')}>
        <Row label={t('farmLocation.village')} value={village.trim()} />
        <Row label={t('farmLocation.mandal')} value={mandal.trim()} />
        <Row label={t('farmLocation.district')} value={t(`districts.${district}`)} />
        <Row label={t('farmLocation.state')} value={t(`states.${region}`)} />
      </Section>

      <Section
        icon={Sprout}
        title={t('profile.farms', { count: farms.length })}
        editLabel={t('profile.manage')}
        onEdit={() => navigation.navigate('FarmTab')}
      >
        {farms.map((farm) => (
          <Pressable
            key={farm.id}
            accessibilityRole="button"
            accessibilityLabel={`${t('farm.edit')}: ${farmName(farms, farm, t)}`}
            onPress={() => editFarm(farm.id)}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: theme.spacing.sm,
              paddingVertical: theme.spacing.xxs,
              borderRadius: theme.radius.md,
              backgroundColor: pressed ? theme.color.surface.sunken : 'transparent',
            })}
          >
            <CropImage code={farm.crop} size={44} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {farmName(farms, farm, t)}
              </Text>
              <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
                {`${t(`crops.${farm.crop}`)} · ${t('home.acresValue', { acres: farm.acres || '0' })} · ${t(`stages.${farm.stage}`)}`}
              </Text>
            </View>
            {farm.id === activeFarmId && farms.length > 1 ? (
              <BadgeCheck size={theme.iconSize.inline} color={theme.color.surface.brand} strokeWidth={2.25} />
            ) : null}
            <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} />
          </Pressable>
        ))}
        <Button label={t('farm.addFarm')} variant="soft" compact icon={Plus} onPress={() => editFarm()} />
      </Section>

      {/* Fertilisers used and problems faced, with photos */}
      <Card onPress={() => open('CropHistory')} accessibilityLabel={t('history.title')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
          <History size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong">{t('history.title')}</Text>
            <Text variant="caption" color={theme.color.text.muted}>
              {t('history.profileHint')}
            </Text>
          </View>
          <ChevronRight size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2.25} />
        </View>
      </Card>
    </ScreenContainer>
  );
}

function VerifiedPill({ verified }: { verified: boolean }) {
  const { t } = useTranslation();
  const Icon = verified ? BadgeCheck : CircleAlert;
  const color = verified ? theme.color.status.successText : theme.color.status.warningText;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xxs,
        paddingHorizontal: theme.spacing.xs,
        paddingVertical: 2,
        borderRadius: theme.radius.full,
        backgroundColor: verified ? theme.color.surface.base : theme.color.status.warningBg,
        borderWidth: 1,
        borderColor: verified ? theme.color.border.brand : theme.color.status.warningBorder,
      }}
    >
      <Icon size={16} color={color} strokeWidth={2.5} />
      <Text variant="caption" weight="bold" color={color}>
        {verified ? t('profile.verified') : t('profile.notVerified')}
      </Text>
    </View>
  );
}

/** A titled card with an Edit (or Manage) button on the right. */
function Section({
  icon: Icon,
  title,
  editLabel,
  onEdit,
  children,
}: {
  icon: LucideIcon;
  title: string;
  editLabel?: string;
  onEdit: () => void;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const label = editLabel ?? t('farm.edit');
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <Icon size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2} />
        <Text variant="label" weight="bold" style={{ flex: 1 }}>
          {title}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${label}: ${title}`}
          onPress={onEdit}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.xxs,
            minHeight: theme.touchTarget.minimum,
            paddingHorizontal: theme.spacing.sm,
            borderRadius: theme.radius.md,
            borderWidth: 1,
            borderColor: theme.color.border.brand,
            backgroundColor: pressed ? theme.color.surface.brandMid : theme.color.surface.base,
          })}
        >
          <Pencil size={theme.iconSize.inline} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
          <Text variant="bodyStrong" color={theme.color.surface.brandDeep}>
            {label}
          </Text>
        </Pressable>
      </View>
      <View style={{ height: 1, backgroundColor: theme.color.border.default }} />
      {children}
    </Card>
  );
}

/** One "label: value" line; an empty value reads "Not added". `children` sits on the right (e.g. a button). */
function Row({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, minHeight: 36 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="caption" color={theme.color.text.muted}>
          {label}
        </Text>
        <Text variant="bodyStrong" color={value ? theme.color.text.primary : theme.color.text.tertiary}>
          {value || t('profile.notAdded')}
        </Text>
      </View>
      {children}
    </View>
  );
}
