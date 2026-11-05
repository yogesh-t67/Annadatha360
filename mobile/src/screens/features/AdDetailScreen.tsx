import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { MapPin, Phone, Sprout, Store, TriangleAlert } from 'lucide-react-native';

import { theme } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { TINT_ICON_COLOR } from '../../components/IconChip';
import { getAdPage } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { errorMessageKey } from '../../api/errorMessage';
import type { AdPageOut } from '../../api/types';
import { KIND_LOOK, mediaUri, rupees, shopName } from '../../data/ads';
import { districtList } from '../../data/districts';
import i18n from '../../i18n';
import type { FeatureStackParamList } from '../../navigation/types';

/** Short enough that the Call button still fits on the first screen of a typical phone. */
const PHOTO_HEIGHT = 200;

/**
 * Opened by tapping a banner ad: the product's photo, price and saving, and who sells it with a one-tap call.
 * Farmers buy by phoning the seller for now (no in-app checkout yet).
 */
export function AdDetailScreen() {
  const { t, i18n: { language } } = useTranslation();
  const { id } = useRoute<RouteProp<FeatureStackParamList, 'AdDetail'>>().params;
  const [ad, setAd] = useState<AdPageOut | null>(null);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  /** Changes when the farmer taps Try again. */
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    getAdPage(id)
      .then((page) => active && setAd(page))
      .catch((e) => {
        if (active) setErrorKey(e instanceof ApiError && e.status === 404 ? 'adPage.gone' : errorMessageKey(e));
      })
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
    // `language`: the product and seller names come from the server in the screen's language, so load again
    // when the farmer switches language on this page (the old text stays until the new one arrives).
  }, [id, attempt, language]);

  const retry = useCallback(() => {
    setLoading(true);
    setErrorKey(null);
    setAttempt((a) => a + 1);
  }, []);

  return (
    <ScreenContainer showBack>
      {loading && !ad ? (
        <Card style={{ alignItems: 'center', paddingVertical: theme.spacing.lg }}>
          <ActivityIndicator color={theme.color.surface.brand} />
        </Card>
      ) : errorKey ? (
        <Notice
          icon={TriangleAlert}
          message={t(errorKey)}
          onRetry={errorKey === 'adPage.gone' ? undefined : retry}
          retrying={loading}
        />
      ) : ad ? (
        <AdPage ad={ad} />
      ) : null}
    </ScreenContainer>
  );
}

/** English district name from the server ("Guntur") → the app's district key, so it can be shown in Telugu. */
const enT = i18n.getFixedT('en');
function districtKey(name: string | null): string | undefined {
  if (!name) return undefined;
  const wanted = name.trim().toLowerCase();
  return districtList.find((d) => enT(`districts.${d.key}`).toLowerCase() === wanted)?.key;
}

/** "+916302981765" → "+91 63029 81765", easier to read out or write down. */
function formatPhone(phone: string): string {
  const m = phone.replace(/\s/g, '').match(/^(\+91)?(\d{5})(\d{5})$/);
  return m ? `${m[1] ? '+91 ' : ''}${m[2]} ${m[3]}` : phone;
}

/**
 * What a farmer needs to decide and act: what it is, the price and saving, which crops it's for, who sells it
 * and where, the phone number and one big Call button. Nothing the vendor types freely (description, technical
 * details, other packs, email): it is often in English or not useful to a farmer.
 */
function AdPage({ ad }: { ad: AdPageOut }) {
  const { t, i18n: { language } } = useTranslation();
  const look = KIND_LOOK[ad.kind] ?? KIND_LOOK.product;
  const accent = TINT_ICON_COLOR[look.tint];
  const saving = ad.mrp_paise != null && ad.mrp_paise > ad.price_paise ? ad.mrp_paise - ad.price_paise : 0;
  const { seller } = ad;
  const district = districtKey(seller.district);
  const place = [
    language === 'en' ? seller.address : null, // street addresses are written in English
    district ? t(`districts.${district}`) : language === 'en' ? seller.district : null,
    seller.state ? t(`states.${seller.state === 'TG' ? 'ts' : 'ap'}`) : null,
  ]
    .filter(Boolean)
    .join(', ');
  // Offer labels: the discount and the vendor's own short line ("Free delivery") both show.
  const labels = [
    ad.discount_percent ? t('ads.off', { percent: ad.discount_percent }) : ad.tag === 'new' ? t('ads.new') : null,
    ad.headline,
  ].filter((l): l is string => !!l);

  return (
    <>
      <Photos ad={ad} />

      {/* What it is and what it costs */}
      <View style={{ gap: theme.spacing.xxs }}>
        {labels.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
            {labels.map((label) => (
              <View
                key={label}
                style={{
                  paddingHorizontal: theme.spacing.xs,
                  borderRadius: theme.radius.full,
                  backgroundColor: theme.color.tint[look.tint].bg,
                }}
              >
                <Text variant="caption" weight="bold" color={accent}>
                  {label}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text variant="h1">{ad.title}</Text>
        {ad.enquiry_only ? (
          <Text variant="label" weight="bold" color={accent}>
            {t('adPage.enquiry')}
          </Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: theme.spacing.xs }}>
              <Text variant="display" color={theme.color.surface.brandDeep}>
                {rupees(ad.price_paise)}
              </Text>
              <Text variant="body" color={theme.color.text.muted}>{`/ ${ad.unit}`}</Text>
            </View>
            {saving ? (
              <Text variant="bodyStrong" color={theme.color.surface.brandDeep}>
                {t('adPage.saving', { mrp: rupees(ad.mrp_paise!), saving: rupees(saving) })}
              </Text>
            ) : null}
          </>
        )}
        {ad.crop_codes.length > 0 ? (
          <ContactLine
            icon={Sprout}
            text={`${t('adPage.forCrops')}: ${ad.crop_codes.map((c) => t(`crops.${c}`, { defaultValue: c })).join(', ')}`}
          />
        ) : null}
      </View>

      {/* Who sells it, where, and the number, with one big Call button */}
      <Card tone="soft" accessibilityLabel={t('adPage.seller')}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <Store size={theme.iconSize.row} color={theme.color.surface.brandDeep} strokeWidth={2} />
          <Text variant="label" weight="bold" style={{ flex: 1 }}>
            {shopName(seller.name)}
          </Text>
        </View>
        {place ? <ContactLine icon={MapPin} text={place} /> : null}
        {seller.phone ? (
          <>
            <ContactLine icon={Phone} text={formatPhone(seller.phone)} />
            <Button label={t('adPage.call')} icon={Phone} onPress={() => Linking.openURL(`tel:${seller.phone}`)} />
          </>
        ) : null}
      </Card>
    </>
  );
}

function ContactLine({ icon: Icon, text }: { icon: typeof Phone; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.xs }}>
      <View style={{ paddingTop: 4 }}>
        <Icon size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2} />
      </View>
      <Text variant="body" style={{ flex: 1 }} selectable>
        {text}
      </Text>
    </View>
  );
}

/** Swipeable photos, full width; the kind's icon when the vendor added none. */
function Photos({ ad }: { ad: AdPageOut }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const photoWidth = width - theme.spacing.md * 2; // ScreenContainer's side padding
  const [index, setIndex] = useState(0);
  const look = KIND_LOOK[ad.kind] ?? KIND_LOOK.product;

  if (ad.images.length === 0) {
    return (
      <View
        style={{
          height: PHOTO_HEIGHT * 0.6,
          borderRadius: theme.radius.lg,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.tint[look.tint].bg,
        }}
      >
        <look.icon size={64} color={TINT_ICON_COLOR[look.tint]} strokeWidth={1.5} />
      </View>
    );
  }
  return (
    <View style={{ gap: theme.spacing.xs }}>
      <ScrollView
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        style={{ width: photoWidth, borderRadius: theme.radius.lg }}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / photoWidth))}
      >
        {ad.images.map((path) => (
          <Image
            key={path}
            source={{ uri: mediaUri(path) }}
            accessibilityIgnoresInvertColors
            resizeMode="cover"
            style={{ width: photoWidth, height: PHOTO_HEIGHT, backgroundColor: theme.color.surface.sunken }}
          />
        ))}
      </ScrollView>
      {ad.images.length > 1 ? (
        <View
          style={{ flexDirection: 'row', justifyContent: 'center', gap: theme.spacing.xs }}
          accessibilityLabel={t('adPage.photo', { current: index + 1, total: ad.images.length })}
        >
          {ad.images.map((path, i) => (
            <View
              key={path}
              style={{
                width: i === index ? theme.spacing.lg : theme.spacing.xs,
                height: theme.spacing.xs,
                borderRadius: theme.radius.full,
                backgroundColor: i === index ? theme.color.surface.brand : theme.color.border.strong,
              }}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}
