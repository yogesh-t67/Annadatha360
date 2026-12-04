import React from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Check, Heart, Minus, Plus, Search, ShoppingCart, Truck } from 'lucide-react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';

import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { Text } from '../../components/primitives';
import { cheapestInStock, discountPercent, type MartProduct, rupees } from './martData';
import { cartCount, useMartStore } from './martStore';

export function useMartNav() {
  return useNavigation<NativeStackNavigationProp<MartStackParamList>>();
}

/** A product's picture: a tinted tile with its icon, until real photos are connected. */
export function ProductPicture({ product, size, children }: { product: MartProduct; size?: number; children?: React.ReactNode }) {
  const tint = theme.color.tint[product.tint];
  const Icon = product.icon;
  return (
    <View
      style={{
        width: size,
        aspectRatio: size ? undefined : 1,
        height: size,
        backgroundColor: tint.bg,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: theme.radius.md,
      }}
    >
      <Icon size={size ? size * 0.46 : 44} color={theme.color.surface.brandDeep} strokeWidth={1.75} />
      {children}
    </View>
  );
}

function Tag({ tone, label, icon: Icon }: { tone: 'brand' | 'sky' | 'sun'; label: string; icon?: typeof Check }) {
  const palette = {
    brand: { bg: theme.color.surface.brandSoft, fg: theme.color.surface.brandDeep },
    sky: { bg: theme.color.status.infoBg, fg: theme.color.status.infoText },
    sun: { bg: theme.color.status.warningBg, fg: theme.color.status.warningText },
  }[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: palette.bg, borderRadius: theme.radius.sm, paddingHorizontal: 6, paddingVertical: 2 }}>
      {Icon ? <Icon size={11} color={palette.fg} strokeWidth={2.5} /> : null}
      <Text variant="micro" weight="semibold" color={palette.fg}>
        {label}
      </Text>
    </View>
  );
}

/** Who delivers, shown on the card so a farmer knows before opening the product. */
export function DeliveryTag({ product }: { product: MartProduct }) {
  const { t } = useTranslation();
  return product.deliveredBy === 'annadata' ? (
    <Tag tone="brand" icon={Truck} label={t('mart.deliveredByAnnadata', { defaultValue: 'Annadata delivers' })} />
  ) : (
    <Tag tone="sky" icon={Truck} label={t('mart.deliveredBySeller', { defaultValue: 'Delivered by {{name}}', name: product.seller })} />
  );
}

export function OrganicTag() {
  const { t } = useTranslation();
  return <Tag tone="sun" label={t('mart.organicTag', { defaultValue: 'Organic · no licence' })} />;
}

export function ProductCard({ product, width }: { product: MartProduct; width?: number }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const wished = useMartStore((s) => s.wishlist.includes(product.id));
  const toggleWish = useMartStore((s) => s.toggleWish);
  const size = cheapestInStock(product);
  const off = discountPercent(size);
  const low = product.sizes.find((s) => s.stock > 0 && s.stock <= 5);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${rupees(size.price)}`}
      onPress={() => nav.navigate('MartProduct', { id: product.id })}
      style={({ pressed }) => ({
        width,
        flex: width ? undefined : 1,
        backgroundColor: theme.color.surface.raised,
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: theme.color.border.default,
        overflow: 'hidden',
        opacity: pressed ? 0.85 : 1,
      })}
    >
      <ProductPicture product={product}>
        {off > 0 ? (
          <View style={{ position: 'absolute', top: 8, left: 8, backgroundColor: theme.color.surface.brand, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
            <Text variant="micro" weight="bold" color={theme.color.text.inverse}>
              {t('mart.percentOff', { defaultValue: '{{n}}% off', n: off })}
            </Text>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('mart.wishlist', { defaultValue: 'Save' })}
          hitSlop={8}
          onPress={() => toggleWish(product.id)}
          style={{ position: 'absolute', top: 6, right: 6, width: 28, height: 28, borderRadius: 14, backgroundColor: theme.color.surface.base, alignItems: 'center', justifyContent: 'center' }}
        >
          <Heart size={15} color={wished ? theme.color.priceDown : theme.color.text.muted} fill={wished ? theme.color.priceDown : 'none'} strokeWidth={2} />
        </Pressable>
      </ProductPicture>
      <View style={{ padding: theme.spacing.xs, gap: 3 }}>
        <Text variant="micro" color={theme.color.text.muted} numberOfLines={1}>
          {product.brand.toUpperCase()}
        </Text>
        <Text variant="label" numberOfLines={2}>
          {product.name}
        </Text>
        <Text variant="caption" color={theme.color.text.muted}>
          {product.sizes.length > 1 ? t('mart.packSizes', { defaultValue: '{{n}} pack sizes', n: product.sizes.length }) : product.sizes[0].label}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text variant="bodyStrong">{rupees(size.price)}</Text>
          {off > 0 ? (
            <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
              {rupees(size.mrp)}
            </Text>
          ) : null}
        </View>
        <DeliveryTag product={product} />
        {product.organic ? <OrganicTag /> : null}
        {low ? <Tag tone="sun" label={t('mart.onlyLeft', { defaultValue: 'Only {{n}} left', n: low.stock })} /> : null}
      </View>
    </Pressable>
  );
}

export function QtyStepper({ qty, onChange }: { qty: number; onChange: (n: number) => void }) {
  const { t } = useTranslation();
  const btn = { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: theme.color.border.default, borderRadius: theme.radius.sm, backgroundColor: theme.color.surface.base }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('mart.fewer', { defaultValue: 'Fewer' })} onPress={() => onChange(Math.max(1, qty - 1))} style={btn}>
        <Minus size={16} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
      </Pressable>
      <Text variant="bodyStrong" style={{ minWidth: 26, textAlign: 'center' }}>
        {qty}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('mart.more', { defaultValue: 'More' })} onPress={() => onChange(qty + 1)} style={btn}>
        <Plus size={16} color={theme.color.surface.brandDeep} strokeWidth={2.5} />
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
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 8,
        borderRadius: theme.radius.full,
        borderWidth: 1,
        borderColor: on ? theme.color.surface.brand : theme.color.border.default,
        backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base,
      }}
    >
      <Text variant="caption" weight={on ? 'bold' : 'medium'} color={on ? theme.color.surface.brandDeep : theme.color.text.primary}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Search box and cart button at the top of AgriMart screens (the search is a placeholder in this preview). */
export function MartBar({ showSearch = true }: { showSearch?: boolean }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const count = cartCount(useMartStore((s) => s.cart));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      {showSearch ? (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: theme.color.surface.base, borderWidth: 1, borderColor: theme.color.border.default, borderRadius: theme.radius.md, paddingHorizontal: theme.spacing.sm, minHeight: theme.touchTarget.minimum }}>
          <Search size={18} color={theme.color.text.muted} />
          <Text variant="caption" color={theme.color.text.muted} numberOfLines={1}>
            {t('mart.search', { defaultValue: 'Search seeds, fertilizers, pesticides…' })}
          </Text>
        </View>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('mart.cart', { defaultValue: 'Cart' })}
        onPress={() => nav.navigate('MartCart')}
        style={{ width: theme.touchTarget.minimum, height: theme.touchTarget.minimum, borderRadius: theme.radius.md, borderWidth: 1, borderColor: theme.color.border.default, backgroundColor: theme.color.surface.base, alignItems: 'center', justifyContent: 'center' }}
      >
        <ShoppingCart size={22} color={theme.color.surface.brandDeep} />
        {count > 0 ? (
          <View style={{ position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: theme.color.priceDown, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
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
      <Text variant={strong ? 'bodyStrong' : 'caption'} color={color}>
        {label}
      </Text>
      <Text variant={strong ? 'bodyStrong' : 'caption'} weight={strong ? 'bold' : 'semibold'} color={color}>
        {value}
      </Text>
    </View>
  );
  return (
    <View style={{ backgroundColor: theme.color.surface.raised, borderWidth: 1, borderColor: theme.color.border.default, borderRadius: theme.radius.md, padding: theme.spacing.sm, gap: 6 }}>
      {row(t('mart.items', { defaultValue: 'Items ({{n}})', n: count }), rupees(mrp))}
      {row(t('mart.youSave', { defaultValue: 'You save' }), '− ' + rupees(save), theme.color.surface.brandDeep)}
      {row(t('mart.delivery', { defaultValue: 'Delivery' }), delivery ? rupees(delivery) : t('mart.free', { defaultValue: 'Free' }))}
      <View style={{ height: 1, backgroundColor: theme.color.border.default, marginVertical: 2 }} />
      {row(t('mart.total', { defaultValue: 'Total' }), rupees(total), undefined, true)}
    </View>
  );
}
