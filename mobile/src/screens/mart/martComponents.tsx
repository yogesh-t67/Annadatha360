import React from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Heart, Mic, Minus, Plus, Search, ShieldCheck, ShoppingCart } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Text } from '../../components/primitives';
import { cheapestInStock, langOf, type MartProduct, packLabel, rupees, saving, text } from './martData';
import { PackShot } from './PackShot';
import { cartCount, useMartStore } from './martStore';

export function useMartNav() {
  return useNavigation<NativeStackNavigationProp<MartStackParamList>>();
}

export function useLang() {
  const { i18n } = useTranslation();
  return langOf(i18n.language);
}

/** A product's picture: the pack in its own colours, with brand and name on the label. */
export function ProductImage({ product, size, radius = theme.radius.md }: { product: MartProduct; size?: number; radius?: number }) {
  const lang = useLang();
  return (
    <View style={{ borderRadius: radius, overflow: 'hidden', width: size }}>
      <PackShot look={product.look} brand={product.brand} title={text(product, lang === 'te' ? 'en' : lang).name.split(' ')[0]} size={size} />
    </View>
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
export function ApprovedTag({ product }: { product: MartProduct }) {
  const { t } = useTranslation();
  if (!product.licenceNumber) return null;
  return <Tag tone="brand" icon={ShieldCheck} label={t('mart.approvedTag', { defaultValue: 'Licence checked' })} />;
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

export function ProductCard({ product, width }: { product: MartProduct; width?: number }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const wished = useMartStore((s) => s.wishlist.includes(product.id));
  const toggleWish = useMartStore((s) => s.toggleWish);
  const size = cheapestInStock(product);
  const low = product.sizes.find((s) => s.stock > 0 && s.stock <= 5);
  const name = text(product, lang).name;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${rupees(size.price)}`}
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
          {name}
        </Text>
        <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
          {product.brand} · {product.sizes.length > 1 ? t('mart.packSizes', { defaultValue: '{{n}} pack sizes', n: product.sizes.length }) : packLabel(product.sizes[0].label, lang)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text variant="title">{rupees(size.price)}</Text>
          {size.mrp > size.price ? (
            <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
              {rupees(size.mrp)}
            </Text>
          ) : null}
        </View>
        <SaveChip amount={saving(size)} />
        <ApprovedTag product={product} />
        {product.organic ? <OrganicTag /> : null}
        {low ? <Tag tone="sun" label={t('mart.onlyLeft', { defaultValue: 'Only {{n}} left', n: low.stock })} /> : null}
      </View>
    </Pressable>
  );
}

export function QtyStepper({ qty, onChange }: { qty: number; onChange: (n: number) => void }) {
  const { t } = useTranslation();
  const btn = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: theme.color.border.default, borderRadius: theme.radius.md, backgroundColor: theme.color.surface.base }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('mart.fewer', { defaultValue: 'Fewer' })} onPress={() => onChange(Math.max(1, qty - 1))} style={btn}>
        <Minus size={18} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
      </Pressable>
      <Text variant="title" style={{ minWidth: 28, textAlign: 'center' }}>
        {qty}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('mart.more', { defaultValue: 'More' })} onPress={() => onChange(qty + 1)} style={btn}>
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

/** Search (type or speak) and the cart at the top of AgriMart. The search box is a placeholder in this preview. */
export function MartBar({ showSearch = true }: { showSearch?: boolean }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const { talk } = useAppNavigation();
  const count = cartCount(useMartStore((s) => s.cart));
  const box = { width: 48, height: 48, borderRadius: theme.radius.md, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      {showSearch ? (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.color.surface.base, borderWidth: 1.5, borderColor: theme.color.border.default, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.sm, minHeight: 48 }}>
          <Search size={20} color={theme.color.text.muted} />
          <Text variant="body" color={theme.color.text.muted} numberOfLines={1} style={{ flex: 1 }}>
            {t('mart.search', { defaultValue: 'Search seeds, fertilizers…' })}
          </Text>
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
