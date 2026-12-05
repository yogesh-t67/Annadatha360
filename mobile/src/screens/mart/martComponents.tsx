import React, { useEffect, useState } from 'react';
import { Image, Pressable, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Award, Flame, Heart, Leaf, Mic, Minus, Plus, Search, ShieldCheck, ShoppingCart, Sparkles, Tag as TagIcon } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { theme } from '../../theme';
import type { MartBadge, MartProductOut } from '../../api/types';
import type { MartStackParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Text } from '../../components/primitives';
import { cheapest, imageUrl, langOf, packLabel, packLook, rupees, saving, stockImage } from './martData';
import { PackShot } from './PackShot';
import { cartCount, useMartStore } from './martStore';

export function useMartNav() {
  return useNavigation<NativeStackNavigationProp<MartStackParamList>>();
}

export function useLang() {
  const { i18n } = useTranslation();
  return langOf(i18n.language);
}

/**
 * A product's picture: the vendor's photo when there is one, otherwise a pack drawn in code (shape from the
 * category, colours from the brand) so lists never show empty boxes.
 */
export function ProductPicture({
  image,
  category,
  organic,
  brand,
  name,
  size,
  radius = theme.radius.md,
}: {
  image: string | null;
  category: string;
  organic: boolean;
  brand: string | null;
  /** English or Telugu product name: picks a matching studio picture when there is no photo. */
  name?: string | null;
  size?: number;
  radius?: number;
}) {
  const [failed, setFailed] = useState(false);
  const dim = size ? { width: size, height: size } : { width: '100%' as const, aspectRatio: 1 };
  const studio = stockImage(name);
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden', backgroundColor: theme.color.surface.brandSoft }, dim]}>
      {image && !failed ? (
        <Image source={{ uri: imageUrl(image) }} style={{ width: '100%', height: '100%' }} resizeMode="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
      ) : studio ? (
        <Image source={studio} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityIgnoresInvertColors />
      ) : (
        <PackShot look={packLook(category, organic, brand)} brand={brand ?? ''} title={category[0].toUpperCase() + category.slice(1)} size={size} />
      )}
    </View>
  );
}

export function ProductImage({ product, size, radius, index = 0 }: { product: MartProductOut; size?: number; radius?: number; index?: number }) {
  return (
    <ProductPicture
      image={product.images[index] ?? null}
      category={product.category}
      organic={product.organic}
      brand={product.brand}
      name={product.name}
      size={size}
      radius={radius}
    />
  );
}

function Tag({ tone, label, icon: Icon }: { tone: 'brand' | 'sun'; label: string; icon?: typeof ShieldCheck }) {
  const palette = {
    brand: { bg: theme.color.surface.brandSoft, fg: theme.color.surface.brandDeep },
    sun: { bg: theme.color.status.warningBg, fg: theme.color.status.warningText },
  }[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: palette.bg, borderRadius: theme.radius.sm, paddingHorizontal: 6, paddingVertical: 2 }}>
      {Icon ? <Icon size={12} color={palette.fg} strokeWidth={2.5} /> : null}
      <Text variant="micro" weight="semibold" color={palette.fg}>
        {label}
      </Text>
    </View>
  );
}

export function OrganicTag() {
  const { t } = useTranslation();
  return <Tag tone="sun" label={t('mart.organicTag', { defaultValue: 'Organic · no licence' })} />;
}

/** Licensed products show that their licence and approvals were checked; farmers look for this first. */
export function ApprovedTag({ product }: { product: MartProductOut }) {
  const { t } = useTranslation();
  if (!product.licence_number) return null;
  return <Tag tone="brand" icon={ShieldCheck} label={t('mart.approvedTag', { defaultValue: 'Licence checked' })} />;
}

/** Most important first: what Annadata chose beats what the numbers say. */
const BADGE_ORDER: MartBadge[] = ['annadata_choice', 'festival_offer', 'best_seller', 'offer', 'new', 'organic'];

const BADGE_TEXT: Record<MartBadge, string> = {
  annadata_choice: "Annadata's choice",
  festival_offer: 'Festival offer',
  best_seller: 'Best seller',
  offer: 'Offer',
  new: 'New',
  organic: 'Organic',
};

function BadgeChip({ badge }: { badge: MartBadge }) {
  const { t } = useTranslation();
  const gold = theme.color.status.warningDot;
  const label = t(`mart.badge.${badge}`, { defaultValue: BADGE_TEXT[badge] });
  const look = {
    annadata_choice: { bg: gold, fg: theme.color.text.inverse, border: gold, icon: Award },
    festival_offer: { bg: theme.color.status.warningBg, fg: theme.color.status.warningText, border: gold, icon: Sparkles },
    best_seller: { bg: theme.color.surface.brandSoft, fg: theme.color.surface.brandDeep, border: theme.color.border.brand, icon: Flame },
    offer: { bg: theme.color.surface.brand, fg: theme.color.text.inverse, border: theme.color.surface.brand, icon: TagIcon },
    new: { bg: theme.color.status.infoBg, fg: theme.color.status.infoText, border: theme.color.status.infoBg, icon: Sparkles },
    organic: { bg: theme.color.status.warningBg, fg: theme.color.status.warningText, border: theme.color.status.warningBg, icon: Leaf },
  }[badge];
  const Icon = look.icon;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 4,
        backgroundColor: look.bg,
        borderWidth: 1,
        borderColor: look.border,
        borderRadius: theme.radius.full,
        paddingHorizontal: 8,
        paddingVertical: 3,
      }}
    >
      <Icon size={12} color={look.fg} strokeWidth={2.5} />
      <Text variant="micro" weight="bold" color={look.fg}>
        {label}
      </Text>
    </View>
  );
}

/** The product's badges as chips: `max` of them on a card, all of them on the product page. */
export function Badges({ badges, max }: { badges: MartBadge[]; max?: number }) {
  const sorted = BADGE_ORDER.filter((b) => badges.includes(b)).slice(0, max);
  if (sorted.length === 0) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
      {sorted.map((b) => (
        <BadgeChip key={b} badge={b} />
      ))}
    </View>
  );
}

export function SaveChip({ amount }: { amount: number }) {
  const { t } = useTranslation();
  if (amount <= 0) return null;
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: theme.color.surface.brand, borderRadius: theme.radius.sm, paddingHorizontal: 8, paddingVertical: 3 }}>
      <Text variant="caption" weight="bold" color={theme.color.text.inverse}>
        {t('mart.saveAmount', { defaultValue: 'Save {{amount}}', amount: rupees(amount) })}
      </Text>
    </View>
  );
}

export function ProductCard({ product, width }: { product: MartProductOut; width?: number }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const wished = useMartStore((s) => s.wishlist.includes(product.id));
  const toggleWish = useMartStore((s) => s.toggleWish);
  const pack = cheapest(product);
  const low = product.variants.find((v) => v.stock > 0 && v.stock <= 5);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${rupees(pack.price)}`}
      onPress={() => nav.navigate('MartProduct', { id: product.id })}
      style={({ pressed }) => ({
        width,
        flex: width ? undefined : 1,
        backgroundColor: theme.color.surface.raised,
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        overflow: 'hidden',
        opacity: pressed ? 0.88 : 1,
        ...theme.elevation.level1,
      })}
    >
      <View>
        <ProductImage product={product} radius={0} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('mart.wishlist', { defaultValue: 'Save' })}
          hitSlop={8}
          onPress={() => toggleWish(product.id)}
          style={{ position: 'absolute', top: 8, right: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: theme.color.surface.base, alignItems: 'center', justifyContent: 'center' }}
        >
          <Heart size={17} color={wished ? theme.color.priceDown : theme.color.text.muted} fill={wished ? theme.color.priceDown : 'none'} strokeWidth={2} />
        </Pressable>
      </View>
      <View style={{ padding: theme.spacing.xs, gap: 4 }}>
        <Text variant="label" numberOfLines={2}>
          {product.name}
        </Text>
        <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
          {product.brand ? `${product.brand} · ` : ''}
          {product.variants.length > 1 ? t('mart.packSizes', { defaultValue: '{{n}} pack sizes', n: product.variants.length }) : packLabel(product.variants[0].label, lang)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text variant="title">{rupees(pack.price)}</Text>
          {pack.mrp > pack.price ? (
            <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
              {rupees(pack.mrp)}
            </Text>
          ) : null}
        </View>
        <Badges badges={product.badges ?? []} max={2} />
        <SaveChip amount={saving(pack)} />
        <ApprovedTag product={product} />
        {!pack.in_stock ? <Tag tone="sun" label={t('mart.outOfStock', { defaultValue: 'Out of stock' })} /> : low ? <Tag tone="sun" label={t('mart.onlyLeft', { defaultValue: 'Only {{n}} left', n: low.stock })} /> : null}
      </View>
    </Pressable>
  );
}

export function QtyStepper({ qty, onChange, busy }: { qty: number; onChange: (n: number) => void; busy?: boolean }) {
  const { t } = useTranslation();
  const btn = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: theme.color.border.default, borderRadius: theme.radius.md, backgroundColor: theme.color.surface.base, opacity: busy ? 0.6 : 1 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('mart.fewer', { defaultValue: 'Fewer' })} disabled={busy} onPress={() => onChange(Math.max(1, qty - 1))} style={btn}>
        <Minus size={18} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
      </Pressable>
      <Text variant="title" style={{ minWidth: 28, textAlign: 'center' }}>
        {qty}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('mart.more', { defaultValue: 'More' })} disabled={busy} onPress={() => onChange(qty + 1)} style={btn}>
        <Plus size={18} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
      </Pressable>
    </View>
  );
}

export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        paddingHorizontal: theme.spacing.md,
        minHeight: 40,
        justifyContent: 'center',
        borderRadius: theme.radius.full,
        borderWidth: 1.5,
        borderColor: on ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
      }}
    >
      <Text variant="label" weight={on ? 'bold' : 'medium'} color={on ? theme.color.surface.brandDeep : theme.color.text.primary}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Search (type or speak) and the cart at the top of AgriMart. Typing a word and pressing search opens the results. */
export function MartBar({ showSearch = true }: { showSearch?: boolean }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const { talk } = useAppNavigation();
  const [text, setText] = useState('');
  const cart = useMartStore((s) => s.cart);
  const reload = useMartStore((s) => s.reload);
  useEffect(() => {
    reload().catch(() => undefined); // the badge fills in when the cart loads; a failure shows on the cart screen
  }, [reload]);
  const count = cartCount(cart);
  const box = { width: 48, height: 48, borderRadius: theme.radius.md, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      {showSearch ? (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.color.surface.base, borderWidth: 1.5, borderColor: theme.color.border.default, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.sm, minHeight: 48 }}>
          <Search size={20} color={theme.color.text.muted} />
          <TextInput
            value={text}
            onChangeText={setText}
            returnKeyType="search"
            onSubmitEditing={() => text.trim() && nav.navigate('MartList', { category: 'all', q: text.trim() })}
            placeholder={t('mart.search', { defaultValue: 'Search seeds, fertilizers…' })}
            placeholderTextColor={theme.color.text.tertiary}
            accessibilityLabel={t('mart.search', { defaultValue: 'Search seeds, fertilizers…' })}
            style={{ flex: 1, minHeight: 44, fontSize: theme.typography.body.fontSize, color: theme.color.text.primary }}
          />
        </View>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {showSearch ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('mart.speak', { defaultValue: 'Speak' })} onPress={talk} style={[box, { backgroundColor: theme.color.surface.brand }]}>
          <Mic size={22} color={theme.color.text.inverse} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('mart.cart', { defaultValue: 'Cart' })}
        onPress={() => nav.navigate('MartCart')}
        style={[box, { borderWidth: 1.5, borderColor: theme.color.border.default, backgroundColor: theme.color.surface.base }]}
      >
        <ShoppingCart size={23} color={theme.color.surface.brandDeep} />
        {count > 0 ? (
          <View style={{ position: 'absolute', top: -6, right: -6, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: theme.color.priceDown, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text variant="micro" weight="bold" color={theme.color.text.inverse}>
              {count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

export function SummaryCard({ mrp, save, delivery, total, count }: { mrp: number; save: number; delivery: number; total: number; count: number }) {
  const { t } = useTranslation();
  const row = (label: string, value: string, color?: string, strong?: boolean) => (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text variant={strong ? 'title' : 'body'} color={color}>
        {label}
      </Text>
      <Text variant={strong ? 'title' : 'body'} weight={strong ? 'bold' : 'semibold'} color={color}>
        {value}
      </Text>
    </View>
  );
  return (
    <View style={{ backgroundColor: theme.color.surface.raised, borderWidth: 1, borderColor: theme.color.border.default, borderRadius: theme.radius.lg, padding: theme.spacing.sm, gap: 8 }}>
      {row(t('mart.items', { defaultValue: 'Items ({{n}})', n: count }), rupees(mrp))}
      {save > 0 ? row(t('mart.youSave', { defaultValue: 'You save' }), '− ' + rupees(save), theme.color.surface.brandDeep) : null}
      {row(t('mart.delivery', { defaultValue: 'Delivery' }), delivery ? rupees(delivery) : t('mart.free', { defaultValue: 'Free' }))}
      <View style={{ height: 1, backgroundColor: theme.color.border.default }} />
      {row(t('mart.total', { defaultValue: 'Total' }), rupees(total), undefined, true)}
    </View>
  );
}
