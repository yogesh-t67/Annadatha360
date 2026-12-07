import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import { BadgeCheck, MapPin, Package, Phone, PhoneCall, Sprout, Store, Tag, TriangleAlert } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme, Tint } from '../../theme';
import { Button, Card, Text } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Notice } from '../../components/Notice';
import { stockImage } from '../mart/martData';
import { TINT_ICON_COLOR } from '../../components/IconChip';
import { getAdPage } from '../../api/endpoints';
import { ApiError } from '../../api/client';
import { errorMessageKey } from '../../api/errorMessage';
import type { AdPageOut } from '../../api/types';
import { KIND_LOOK, mediaUri, rupees, shopName } from '../../data/ads';
import { districtList } from '../../data/districts';
import i18n from '../../i18n';
import type { FeatureStackParamList } from '../../navigation/types';

/** Full-width photo under the header; the details sheet overlaps its bottom edge by SHEET_OVERLAP. */
const PHOTO_HEIGHT = 220;
const SHEET_OVERLAP = 24;
const GUTTER = theme.spacing.md; // ScreenContainer's side padding
const GAP = theme.spacing.sm; // ScreenContainer's gap between children

/**
 * Opened by tapping a banner ad: the product's photo, price and saving, and who sells it, with a Call button
 * that stays on screen. Farmers buy by phoning the seller for now (no in-app checkout yet).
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

  const seller = ad && !errorKey ? ad.seller : null;

  return (
    <ScreenContainer
      showBack
      footer={
        seller?.phone ? (
          <Button
            label={t('adPage.call')}
            icon={PhoneCall}
            accessibilityLabel={`${t('adPage.call')}: ${shopName(seller.name)}`}
            onPress={() => Linking.openURL(`tel:${seller.phone}`)}
          />
        ) : undefined
      }
    >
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
 * What a farmer needs to decide and act: the photo with the discount on it, the name and pack, the price card
 * with the saving, which crops it's for, and who sells it (verified, where, the number). Nothing the vendor types
 * freely (description, technical details, other packs, email): it is often in English or not useful to a farmer.
 */
function AdPage({ ad }: { ad: AdPageOut }) {
  const { t, i18n: { language } } = useTranslation();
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

  return (
    <>
      <Photos ad={ad} />

      {/* Details sheet: its rounded top edge is drawn over the bottom of the photo */}
      <View
        style={{
          marginTop: -(SHEET_OVERLAP + GAP),
          marginHorizontal: -GUTTER,
          paddingHorizontal: GUTTER,
          paddingTop: theme.spacing.md,
          gap: theme.spacing.sm,
          borderTopLeftRadius: theme.radius.xl,
          borderTopRightRadius: theme.radius.xl,
          backgroundColor: theme.color.surface.canvas,
        }}
      >
        <View style={{ gap: theme.spacing.xs }}>
          <Text variant="title">{ad.title}</Text>
          <Pill icon={Package} text={ad.unit} />
        </View>

        {ad.enquiry_only ? (
          <Card>
            <Text variant="label" weight="bold" color={theme.color.surface.brandDeep}>
              {t('adPage.enquiry')}
            </Text>
          </Card>
        ) : (
          <PriceCard price={ad.price_paise} mrp={saving ? ad.mrp_paise : null} saving={saving} />
        )}

        {ad.crop_codes.length > 0 || ad.headline ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
            {ad.crop_codes.length > 0 ? (
              <Fact
                icon={Sprout}
                tint="leaf"
                text={t('adPage.forCrop', {
                  crops: ad.crop_codes.map((c) => t(`crops.${c}`, { defaultValue: c })).join(', '),
                })}
              />
            ) : null}
            {ad.headline ? <Fact icon={Tag} tint="sky" text={ad.headline} /> : null}
          </View>
        ) : null}

        <Card accessibilityLabel={t('adPage.seller')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: theme.radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.color.surface.brand,
              }}
            >
              <Store size={theme.iconSize.row} color={theme.color.text.inverse} strokeWidth={2} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="label" weight="bold">
                {shopName(seller.name)}
              </Text>
              {/* True for every ad: only Annadata-approved vendors with valid licences can show listings. */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xxs }}>
                <BadgeCheck size={16} color={theme.color.surface.brandDeep} strokeWidth={2.25} />
                <Text variant="caption" weight="semibold" color={theme.color.surface.brandDeep} style={{ flex: 1 }}>
                  {t('adPage.verified')}
                </Text>
              </View>
            </View>
          </View>
          {place ? <InfoLine icon={MapPin} text={place} /> : null}
          {/* Long-press to copy the number. */}
          {seller.phone ? <InfoLine icon={Phone} text={formatPhone(seller.phone)} selectable /> : null}
        </Card>
      </View>
    </>
  );
}

/** Big price, the MRP struck through under it, and the saving in a green box beside them. */
function PriceCard({ price, mrp, saving }: { price: number; mrp: number | null; saving: number }) {
  const { t } = useTranslation();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
      <View style={{ flex: 1 }}>
        <Text variant="display" color={theme.color.surface.brandDeep}>
          {rupees(price)}
        </Text>
        {mrp ? (
          <Text variant="caption" color={theme.color.text.muted}>
            {`${t('adPage.mrp')} `}
            <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
              {rupees(mrp)}
            </Text>
          </Text>
        ) : null}
      </View>
      {saving ? (
        <View
          style={{
            alignItems: 'center',
            paddingHorizontal: theme.spacing.sm,
            paddingVertical: theme.spacing.xs,
            borderRadius: theme.radius.md,
            backgroundColor: theme.color.surface.brandSoft,
          }}
        >
          <Text variant="caption" weight="bold" color={theme.color.surface.brandDeep}>
            {t('adPage.youSave')}
          </Text>
          <Text variant="h2" color={theme.color.surface.brandDeep}>
            {rupees(saving)}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

function Pill({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xxs,
        paddingHorizontal: theme.spacing.xs,
        borderRadius: theme.radius.full,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        backgroundColor: theme.color.surface.base,
      }}
    >
      <Icon size={16} color={theme.color.text.secondary} strokeWidth={2} />
      <Text variant="caption" weight="semibold" color={theme.color.text.secondary}>
        {text}
      </Text>
    </View>
  );
}

/** A tinted fact chip: the icon in a small white square, then the text. */
function Fact({ icon: Icon, tint, text }: { icon: LucideIcon; tint: Tint; text: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        paddingVertical: theme.spacing.xxs,
        paddingLeft: theme.spacing.xxs,
        paddingRight: theme.spacing.sm,
        borderRadius: theme.radius.md,
        backgroundColor: theme.color.tint[tint].bg,
      }}
    >
      <View
        style={{
          width: 28,
          height: 28,
          borderRadius: theme.radius.sm,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.color.surface.base,
        }}
      >
        <Icon size={16} color={TINT_ICON_COLOR[tint]} strokeWidth={2.25} />
      </View>
      <Text variant="caption" weight="bold" color={TINT_ICON_COLOR[tint]}>
        {text}
      </Text>
    </View>
  );
}

function InfoLine({ icon: Icon, text, selectable }: { icon: LucideIcon; text: string; selectable?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.spacing.xs }}>
      <View style={{ paddingTop: 4 }}>
        <Icon size={theme.iconSize.inline} color={theme.color.text.muted} strokeWidth={2} />
      </View>
      <Text variant="body" color={theme.color.text.secondary} style={{ flex: 1 }} selectable={selectable}>
        {text}
      </Text>
    </View>
  );
}

/** Edge-to-edge swipeable photos with the discount badge on top; the kind's icon when the vendor added none. */
function Photos({ ad }: { ad: AdPageOut }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const look = KIND_LOOK[ad.kind] ?? KIND_LOOK.product;
  const badge = ad.discount_percent
    ? t('ads.off', { percent: ad.discount_percent })
    : ad.tag === 'new'
      ? t('ads.new')
      : null;

  return (
    <View
      style={{
        height: PHOTO_HEIGHT + SHEET_OVERLAP,
        marginTop: -theme.spacing.sm, // ScreenContainer's top padding: the photo starts right under the header
        marginHorizontal: -GUTTER,
        backgroundColor: theme.color.tint[look.tint].bg,
      }}
    >
      {ad.images.length > 0 ? (
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {ad.images.map((path) => (
            <Image
              key={path}
              source={{ uri: mediaUri(path) }}
              accessibilityIgnoresInvertColors
              resizeMode="cover"
              style={{ width, height: PHOTO_HEIGHT + SHEET_OVERLAP }}
            />
          ))}
        </ScrollView>
      ) : stockImage(ad.title) ? (
        // No vendor photo: the studio picture of the product, never an empty box.
        <Image
          source={stockImage(ad.title) as number}
          accessibilityIgnoresInvertColors
          resizeMode="contain"
          style={{ width, height: PHOTO_HEIGHT, marginBottom: SHEET_OVERLAP }}
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: SHEET_OVERLAP }}>
          <look.icon size={72} color={TINT_ICON_COLOR[look.tint]} strokeWidth={1.5} />
        </View>
      )}

      {badge ? (
        <View
          style={{
            position: 'absolute',
            top: theme.spacing.sm,
            left: GUTTER,
            paddingHorizontal: theme.spacing.sm,
            borderRadius: theme.radius.sm,
            backgroundColor: theme.color.priceDown,
            ...theme.elevation.level2,
          }}
        >
          <Text variant="caption" weight="bold" color={theme.color.text.inverse}>
            {badge}
          </Text>
        </View>
      ) : null}

      {ad.images.length > 1 ? (
        <View
          accessibilityLabel={t('adPage.photo', { current: index + 1, total: ad.images.length })}
          style={{
            position: 'absolute',
            right: GUTTER,
            bottom: SHEET_OVERLAP + theme.spacing.xs,
            paddingHorizontal: theme.spacing.xs,
            borderRadius: theme.radius.full,
            backgroundColor: theme.color.surface.overlay,
          }}
        >
          <Text variant="micro" weight="bold" color={theme.color.text.inverse}>
            {`${index + 1} / ${ad.images.length}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
}
