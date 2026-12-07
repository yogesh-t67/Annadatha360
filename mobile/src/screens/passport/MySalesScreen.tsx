import React, { useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, HandCoins, Phone, TriangleAlert, X } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { CropImage } from '../../components/CropImage';
import { acceptOffer, closeListing, declineOffer, getListings } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { ListingOut, OfferOut } from '../../api/types';
import { formatDay } from '../history/historyFormat';
import { cropLabel } from './passportUi';
import { useFocusData } from './useFocusData';

const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** My crop sales: each listing with buyers' offers. Accept one to get the buyer's phone number; or stop selling. */
export function MySalesScreen() {
  const { t } = useTranslation();
  const { data: listings, setData, errorKey: loadError, loading, reload } = useFocusData(getListings);
  /** The offer or listing being answered. */
  const [busy, setBusy] = useState<string | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);

  function run(id: string, action: () => Promise<ListingOut>) {
    setBusy(id);
    setErrorKey(null);
    action()
      .then((updated) => setData((ls) => (ls ?? []).map((l) => (l.public_id === updated.public_id ? updated : l))))
      .catch((e) => {
        setErrorKey(errorMessageKey(e));
        reload();
      })
      .finally(() => setBusy(null));
  }

  function accept(o: OfferOut) {
    Alert.alert(t('sales.acceptTitle', { buyer: o.buyer }), t('sales.acceptBody'), [
      { text: t('history.cancel'), style: 'cancel' },
      { text: t('sales.accept'), onPress: () => run(o.public_id, () => acceptOffer(o.public_id)) },
    ]);
  }

  function close(l: ListingOut) {
    Alert.alert(t('sales.closeTitle'), t('sales.closeBody'), [
      { text: t('history.cancel'), style: 'cancel' },
      { text: t('sales.close'), style: 'destructive', onPress: () => run(l.public_id, () => closeListing(l.public_id)) },
    ]);
  }

  return (
    <ScreenContainer showBack ads>
      <Text variant="h1">{t('sales.title')}</Text>
      {loadError && !listings ? <Notice icon={TriangleAlert} message={t(loadError)} onRetry={reload} retrying={loading} /> : null}
      {!listings && !loadError ? <ActivityIndicator color={theme.color.surface.brand} /> : null}
      {errorKey ? <Notice icon={TriangleAlert} message={t(errorKey)} /> : null}
      {listings && listings.length === 0 ? (
        <Card tone="soft">
          <Text variant="body">{t('sales.none')}</Text>
        </Card>
      ) : null}

      {(listings ?? []).map((l) => (
        <Card key={l.public_id} style={{ gap: theme.spacing.sm, opacity: l.status === 'closed' ? 0.7 : 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
            {l.crop ? <CropImage code={l.crop.code} size={48} /> : <HandCoins size={40} color={theme.color.surface.brandDeep} />}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="label" weight="bold" numberOfLines={1}>
                {`${cropLabel(l.crop, t)} · ${l.quantity} ${t(`history.unit.${l.unit}`)}`}
              </Text>
              <Text variant="caption" color={theme.color.text.muted}>
                {[
                  t('sales.ready', { date: formatDay(l.ready_on, t) }),
                  l.asking_price ? `${rupees(l.asking_price)} / ${t(`history.unit.${l.unit}`)}` : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
            <StatusTag status={l.status} />
          </View>

          {l.offers.length === 0 && l.status === 'open' ? (
            <Text variant="body" color={theme.color.text.muted}>
              {t('sales.noOffers')}
            </Text>
          ) : null}
          {l.offers.map((o) => (
            <OfferCard
              key={o.public_id}
              offer={o}
              unit={t(`history.unit.${l.unit}`)}
              canAnswer={l.status === 'open'}
              busy={busy === o.public_id}
              disabled={busy !== null}
              onAccept={() => accept(o)}
              onDecline={() => run(o.public_id, () => declineOffer(o.public_id))}
            />
          ))}

          {l.status === 'open' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => close(l)}
              disabled={busy !== null}
              hitSlop={8}
              style={{ alignSelf: 'center', padding: theme.spacing.xs }}
            >
              <Text variant="bodyStrong" color={theme.color.status.dangerText}>
                {busy === l.public_id ? '…' : t('sales.close')}
              </Text>
            </Pressable>
          ) : null}
        </Card>
      ))}
    </ScreenContainer>
  );
}

function StatusTag({ status }: { status: ListingOut['status'] }) {
  const { t } = useTranslation();
  const style =
    status === 'agreed'
      ? { bg: theme.color.status.successBg, text: theme.color.status.successText }
      : status === 'open'
        ? { bg: theme.color.status.infoBg, text: theme.color.status.infoText }
        : { bg: theme.color.tint.stone.bg, text: theme.color.text.secondary };
  return (
    <View style={{ paddingHorizontal: theme.spacing.xs, paddingVertical: 2, borderRadius: theme.radius.full, backgroundColor: style.bg }}>
      <Text variant="caption" weight="bold" color={style.text}>
        {t(`sales.status.${status}`)}
      </Text>
    </View>
  );
}

function OfferCard({
  offer: o,
  unit,
  canAnswer,
  busy,
  disabled,
  onAccept,
  onDecline,
}: {
  offer: OfferOut;
  unit: string;
  canAnswer: boolean;
  busy: boolean;
  disabled: boolean;
  onAccept: () => void;
  onDecline: () => void;
}) {
  const { t } = useTranslation();
  const accepted = o.status === 'accepted';
  const pending = o.status === 'pending' && canAnswer;
  const ended = !accepted && !pending;

  return (
    <View
      style={{
        gap: theme.spacing.xxs,
        padding: theme.spacing.sm,
        borderRadius: theme.radius.lg,
        borderWidth: accepted ? 2 : 1,
        borderColor: accepted ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: accepted ? theme.color.surface.brandSoft : theme.color.surface.base,
        opacity: ended ? 0.6 : 1,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
          {o.buyer}
        </Text>
        {ended ? (
          <Text variant="caption" weight="bold" color={theme.color.text.muted}>
            {t(`sales.offerStatus.${o.status}`)}
          </Text>
        ) : null}
      </View>
      <Text variant="h2" color={theme.color.surface.brandDeep}>
        {`${rupees(o.price_per_unit)} / ${unit}`}
      </Text>
      <Text variant="body" color={theme.color.text.secondary}>
        {[`${o.quantity} ${unit}`, `${t('sales.total')} ${rupees(o.price_per_unit * o.quantity)}`].join(' · ')}
      </Text>
      {o.pickup_on ? (
        <Text variant="caption" color={theme.color.text.muted}>
          {t('sales.pickup', { date: formatDay(o.pickup_on, t) })}
        </Text>
      ) : null}
      {o.message ? <Text variant="body">{`“${o.message}”`}</Text> : null}

      {pending ? (
        <View style={{ flexDirection: 'row', gap: theme.spacing.xs, paddingTop: theme.spacing.xxs }}>
          <View style={{ flex: 1 }}>
            <Button label={t('sales.decline')} icon={X} variant="secondary" compact disabled={disabled} onPress={onDecline} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label={t('sales.accept')} icon={Check} compact loading={busy} disabled={disabled} onPress={onAccept} />
          </View>
        </View>
      ) : null}

      {accepted && o.contact_phone ? (
        <Button
          label={`${t('sales.call')} ${o.contact_phone}`}
          icon={Phone}
          compact
          onPress={() => Linking.openURL(`tel:${o.contact_phone}`)}
        />
      ) : null}
    </View>
  );
}
