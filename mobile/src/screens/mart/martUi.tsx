import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BadgeCheck, ChevronRight, Leaf, Minus, Plus, Search, ShoppingCart } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme, Tint } from '../../theme';
import type { MartProductOut } from '../../api/types';
import type { MartStackParamList } from '../../navigation/types';
import { AppHeader } from '../../components/AppHeader';
import { Text } from '../../components/primitives';
import { TINT_ICON_COLOR } from '../../components/IconChip';
import { cheapest, imageUrl, langOf, packLabel, packLook, rupees, saving, stockImage } from './martData';
import { PackShot } from './PackShot';
import { cartCount, useMartStore } from './martStore';

/**
 * AgriMart's building blocks. One look with the rest of the app: white cards on the app's light green page, the
 * app's green for every action, big text and big tap targets. A product card always shows the same four things in
 * the same place: picture, name, pack size, price (with the saving in green).
 */

export const C = theme.color;
export const R = { card: theme.radius.lg, tile: theme.radius.md, pill: theme.radius.full } as const;
export const shadow = {
  shadowColor: '#17301F',
  shadowOpacity: 0.07,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 4 },
  elevation: 2,
} as const;

export function useMartNav() {
  return useNavigation<NativeStackNavigationProp<MartStackParamList>>();
}

export function useLang() {
  const { i18n } = useTranslation();
  return langOf(i18n.language);
}

/** The vendor's photo; else a studio picture matching the name; else a pack drawn in code. Never an empty box. */
export function ProductPicture({
  image,
  category,
  organic,
  brand,
  name,
  size,
  radius = R.tile,
}: {
  image: string | null;
  category: string;
  organic: boolean;
  brand: string | null;
  name?: string | null;
  size?: number;
  radius?: number;
}) {
  const [failed, setFailed] = useState(false);
  const dim = size ? { width: size, height: size } : { width: '100%' as const, aspectRatio: 1 };
  const studio = stockImage(name);
  return (
    <View style={[{ borderRadius: radius, overflow: 'hidden', backgroundColor: C.surface.sunken }, dim]}>
      {image && !failed ? (
        <Image
          source={{ uri: imageUrl(image) }}
          style={{ width: '100%', height: '100%' }}
          resizeMode="cover"
          onError={() => setFailed(true)}
          accessibilityIgnoresInvertColors
        />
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

/** Small label: "Organic", "Licence checked", "Save ₹120". */
export function Tag({ label, icon: Icon, tone = 'leaf' }: { label: string; icon?: LucideIcon; tone?: Tint }) {
  const fg = TINT_ICON_COLOR[tone];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 2,
        borderRadius: R.pill,
        backgroundColor: C.tint[tone].bg,
      }}
    >
      {Icon ? <Icon size={12} color={fg} strokeWidth={2.5} /> : null}
      <Text variant="micro" weight="bold" color={fg}>
        {label}
      </Text>
    </View>
  );
}

/** What a farmer checks first: organic, or a licensed product whose papers Annadata checked. */
export function TrustTag({ product }: { product: MartProductOut }) {
  const { t } = useTranslation();
  if (product.organic) return <Tag label={t('shop.organic')} icon={Leaf} />;
  if (product.licence_number) return <Tag label={t('shop.licenceChecked')} icon={BadgeCheck} tone="sky" />;
  return null;
}

/** ₹990  ₹1,200 (struck)  Save ₹210. */
export function Price({ price, mrp, big = false }: { price: number; mrp: number; big?: boolean }) {
  const { t } = useTranslation();
  const save = Math.max(0, mrp - price);
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
        <Text variant={big ? 'h1' : 'label'} weight="bold" color={C.text.primary}>
          {rupees(price)}
        </Text>
        {save > 0 ? (
          <Text variant={big ? 'body' : 'caption'} color={C.text.tertiary} style={{ textDecorationLine: 'line-through' }}>
            {rupees(mrp)}
          </Text>
        ) : null}
      </View>
      {save > 0 ? (
        <Text variant={big ? 'bodyStrong' : 'micro'} weight="bold" color={C.surface.brand}>
          {t('shop.save', { amount: rupees(save) })}
        </Text>
      ) : null}
    </View>
  );
}

/**
 * A product in a grid or a sideways row: picture, name, pack, price. The whole card opens the product; there is
 * no small "add" button to miss: choosing the pack and quantity happens on the product page.
 */
export function ProductCard({ product, width, onOpen }: { product: MartProductOut; width?: number; onOpen?: (id: string) => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const v = cheapest(product);
  const out = !product.variants.some((x) => x.in_stock);
  const packs = product.variants.length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}. ${packLabel(v.label, lang)}. ${rupees(v.price)}`}
      onPress={() => (onOpen ? onOpen(product.id) : nav.navigate('MartProduct', { id: product.id }))}
      style={({ pressed }) => [
        {
          width,
          flex: width ? undefined : 1,
          backgroundColor: C.surface.base,
          borderRadius: R.card,
          padding: theme.spacing.xs,
          gap: theme.spacing.xs,
          borderWidth: 1,
          borderColor: C.border.default,
          opacity: pressed ? 0.9 : 1,
        },
        shadow,
      ]}
    >
      <View>
        <ProductImage product={product} radius={R.tile} />
        {saving(v) > 0 && v.discount_percent > 0 ? (
          <View style={{ position: 'absolute', top: 6, left: 6, backgroundColor: C.surface.brand, borderRadius: R.pill, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text variant="micro" weight="bold" color={C.text.inverse}>
              {t('shop.percentOff', { n: v.discount_percent })}
            </Text>
          </View>
        ) : null}
      </View>
      <View style={{ gap: 2, paddingHorizontal: 4, flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={2} style={{ minHeight: 2 * theme.typography.body.lineHeight }}>
          {product.name}
        </Text>
        <Text variant="caption" color={C.text.muted} numberOfLines={1}>
          {packLabel(v.label, lang)}
          {packs > 1 ? ` · ${t('shop.morePacks', { count: packs - 1 })}` : ''}
        </Text>
      </View>
      <View style={{ paddingHorizontal: 4, paddingBottom: 4 }}>
        {out ? (
          <Text variant="bodyStrong" color={C.status.dangerText}>
            {t('shop.soldOut')}
          </Text>
        ) : product.enquiry_only ? (
          <Text variant="bodyStrong" color={C.text.secondary}>
            {t('shop.askPrice')}
          </Text>
        ) : (
          <Price price={v.price} mrp={v.mrp} />
        )}
      </View>
    </Pressable>
  );
}

/** Two cards a row. */
export function ProductGrid({ items }: { items: MartProductOut[] }) {
  const rows: MartProductOut[][] = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));
  return (
    <View style={{ gap: theme.spacing.sm }}>
      {rows.map((row) => (
        <View key={row[0].id} style={{ flexDirection: 'row', gap: theme.spacing.sm }}>
          {row.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

/** Cards in a row the farmer swipes sideways. Reaches the screen's edges (child of MartScreen's padded page). */
export function ProductRail({ items, onOpen }: { items: MartProductOut[]; onOpen?: (id: string) => void }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -theme.spacing.md }}
      contentContainerStyle={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.sm, paddingBottom: 6 }}
    >
      {items.map((p) => (
        <ProductCard key={p.id} product={p} width={164} onOpen={onOpen} />
      ))}
    </ScrollView>
  );
}

/** Section title with an optional "See all" on the right. */
export function Section({ title, onSeeAll }: { title: string; onSeeAll?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: theme.spacing.xs }}>
      <Text variant="h2" accessibilityRole="header" style={{ flex: 1 }}>
        {title}
      </Text>
      {onSeeAll ? (
        <Pressable accessibilityRole="button" onPress={onSeeAll} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', minHeight: 44 }}>
          <Text variant="bodyStrong" color={C.surface.brandDeep}>
            {t('shop.seeAll')}
          </Text>
          <ChevronRight size={18} color={C.surface.brandDeep} strokeWidth={2.5} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** − 2 + with big buttons. */
export function QtyStepper({ qty, onChange, busy, max }: { qty: number; onChange: (n: number) => void; busy?: boolean; max?: number }) {
  const { t } = useTranslation();
  const btn = (Icon: LucideIcon, label: string, next: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={() => onChange(next)}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: R.tile,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? C.surface.brandMid : C.surface.brandSoft,
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Icon size={20} color={C.surface.brandDeep} strokeWidth={2.75} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      {btn(Minus, t('shop.less'), qty - 1, qty <= 1)}
      <View style={{ minWidth: 32, alignItems: 'center' }}>
        {busy ? <ActivityIndicator color={C.surface.brand} /> : <Text variant="h2">{qty}</Text>}
      </View>
      {btn(Plus, t('shop.more'), qty + 1, max !== undefined && qty >= max)}
    </View>
  );
}

/** Search box and the cart button with its count. */
export function SearchBar({ initial = '', onSearch }: { initial?: string; onSearch?: (q: string) => void }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const [text, setText] = useState(initial);
  const count = cartCount(useMartStore((s) => s.cart));
  const submit = () => {
    const q = text.trim();
    if (!q) return;
    if (onSearch) onSearch(q);
    else nav.navigate('MartList', { category: 'all', q });
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      <View
        style={[
          {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.xs,
            minHeight: 52,
            paddingHorizontal: theme.spacing.sm,
            borderRadius: R.card,
            backgroundColor: C.surface.base,
            borderWidth: 1,
            borderColor: C.border.default,
          },
          shadow,
        ]}
      >
        <Search size={20} color={C.text.muted} />
        <TextInput
          value={text}
          onChangeText={setText}
          returnKeyType="search"
          onSubmitEditing={submit}
          placeholder={t('shop.searchPlaceholder')}
          placeholderTextColor={C.text.tertiary}
          accessibilityLabel={t('shop.searchPlaceholder')}
          style={{ flex: 1, minHeight: 48, fontSize: theme.typography.body.fontSize, color: C.text.primary }}
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('shop.cartWithCount', { count })}
        onPress={() => nav.navigate('MartCart')}
        style={({ pressed }) => [
          {
            width: 52,
            height: 52,
            borderRadius: R.card,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: pressed ? C.surface.brandDeep : C.surface.brand,
          },
          shadow,
        ]}
      >
        <ShoppingCart size={23} color={C.text.inverse} />
        {count > 0 ? (
          <View
            style={{
              position: 'absolute',
              top: -6,
              right: -6,
              minWidth: 22,
              height: 22,
              paddingHorizontal: 5,
              borderRadius: 11,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: C.status.warningDot,
              borderWidth: 2,
              borderColor: C.surface.base,
            }}
          >
            <Text variant="micro" weight="bold" color={C.text.inverse}>
              {count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

/** "2 items · ₹1,990 · Go to cart", floating above the page while the cart has something in it. */
function CartBar() {
  const { t } = useTranslation();
  const nav = useMartNav();
  const cart = useMartStore((s) => s.cart);
  if (!cart || cart.item_count === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => nav.navigate('MartCart')}
      style={({ pressed }) => [
        {
          position: 'absolute',
          left: theme.spacing.md,
          right: theme.spacing.md,
          bottom: theme.spacing.sm,
          minHeight: 58,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.sm,
          paddingHorizontal: theme.spacing.md,
          borderRadius: R.card,
          backgroundColor: pressed ? C.surface.brandDeep : C.surface.brand,
          shadowColor: '#000',
          shadowOpacity: 0.2,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
          elevation: 6,
        },
      ]}
    >
      <ShoppingCart size={22} color={C.text.inverse} />
      <View style={{ flex: 1 }}>
        <Text variant="caption" color={C.text.inverseMuted}>
          {t('shop.itemsCount', { count: cart.item_count })}
        </Text>
        <Text variant="label" weight="bold" color={C.text.inverse}>
          {rupees(cart.payable ?? cart.total)}
        </Text>
      </View>
      <Text variant="label" weight="bold" color={C.text.inverse}>
        {t('shop.goToCart')}
      </Text>
      <ChevronRight size={20} color={C.text.inverse} strokeWidth={2.5} />
    </Pressable>
  );
}

/**
 * Every AgriMart screen: the app header, a light page, an optional footer above the tab bar, and the cart bar.
 * `bare`: no page padding (the product's photo runs edge to edge). The cart is refreshed whenever a screen shows.
 */
export function MartScreen({
  showBack = false,
  footer,
  cartBar = true,
  bare = false,
  children,
}: {
  showBack?: boolean;
  footer?: React.ReactNode;
  cartBar?: boolean;
  bare?: boolean;
  children: React.ReactNode;
}) {
  const cart = useMartStore((s) => s.cart);
  const reload = useMartStore((s) => s.reload);
  useFocusEffect(
    useCallback(() => {
      reload().catch(() => undefined); // a failure shows on the cart screen
    }, [reload]),
  );
  const showBar = cartBar && !footer && cartCount(cart) > 0;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.surface.canvas }} edges={['top', 'left', 'right']}>
      <AppHeader showBack={showBack} />
      <View style={{ flex: 1 }}>
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={
            bare
              ? { paddingBottom: showBar ? 84 : theme.spacing.lg, gap: theme.spacing.sm }
              : { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm, paddingBottom: showBar ? 92 : theme.spacing.lg, gap: theme.spacing.sm }
          }
        >
          {children}
        </ScrollView>
        {showBar ? <CartBar /> : null}
      </View>
      {footer ? (
        <View
          style={{
            paddingHorizontal: theme.spacing.md,
            paddingVertical: theme.spacing.sm,
            gap: theme.spacing.xs,
            backgroundColor: C.surface.base,
            borderTopWidth: 1,
            borderTopColor: C.border.default,
          }}
        >
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

/** A white card with an optional title. */
export function Panel({ title, children, style }: { title?: string; children: React.ReactNode; style?: object }) {
  return (
    <View style={[{ backgroundColor: C.surface.base, borderRadius: R.card, padding: theme.spacing.md, gap: theme.spacing.xs, borderWidth: 1, borderColor: C.border.default }, style]}>
      {title ? (
        <Text variant="label" weight="bold">
          {title}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/** "Label ........ value" inside a panel. */
export function Row({ label, value, strong, color }: { label: string; value: string; strong?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.spacing.sm }}>
      <Text variant={strong ? 'bodyStrong' : 'body'} color={strong ? C.text.primary : C.text.secondary} style={{ flexShrink: 1 }}>
        {label}
      </Text>
      <Text variant={strong ? 'label' : 'bodyStrong'} weight={strong ? 'bold' : undefined} color={color ?? C.text.primary}>
        {value}
      </Text>
    </View>
  );
}

/** Items, saving, delivery and the total, as on a bill. */
export function Bill({ mrp, save, delivery, total, count }: { mrp: number; save: number; delivery: number; total: number; count: number }) {
  const { t } = useTranslation();
  return (
    <Panel title={t('shop.billTitle')}>
      <Row label={t('shop.itemsPrice', { count })} value={rupees(mrp)} />
      {save > 0 ? <Row label={t('shop.discount')} value={`− ${rupees(save)}`} color={C.surface.brand} /> : null}
      <Row label={t('shop.delivery')} value={delivery > 0 ? rupees(delivery) : t('shop.free')} />
      <View style={{ height: 1, backgroundColor: C.border.default, marginVertical: 4 }} />
      <Row label={t('shop.total')} value={rupees(total)} strong />
      {save > 0 ? (
        <View style={{ backgroundColor: C.surface.brandSoft, borderRadius: R.tile, padding: theme.spacing.xs, marginTop: 4 }}>
          <Text variant="bodyStrong" color={C.surface.brandDeep} align="center">
            {t('shop.youSave', { amount: rupees(save) })}
          </Text>
        </View>
      ) : null}
    </Panel>
  );
}

/** Round icon and a short name, for the category grid. */
export function CategoryTile({ icon: Icon, tint, label, onPress }: { icon: LucideIcon; tint: Tint; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flex: 1,
          alignItems: 'center',
          gap: theme.spacing.xs,
          paddingVertical: theme.spacing.sm,
          paddingHorizontal: 4,
          borderRadius: R.card,
          backgroundColor: C.surface.base,
          borderWidth: 1,
          borderColor: C.border.default,
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: C.tint[tint].bg }}>
        <Icon size={28} color={TINT_ICON_COLOR[tint]} strokeWidth={2} />
      </View>
      <Text variant="caption" weight="semibold" align="center" numberOfLines={2}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A full-width row: icon, title, hint, chevron. */
export function LinkRow({ icon: Icon, tint, title, hint, onPress }: { icon: LucideIcon; tint: Tint; title: string; hint?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        minHeight: 64,
        padding: theme.spacing.sm,
        borderRadius: R.card,
        backgroundColor: pressed ? C.surface.sunken : C.surface.base,
        borderWidth: 1,
        borderColor: C.border.default,
      })}
    >
      <View style={{ width: 44, height: 44, borderRadius: R.tile, alignItems: 'center', justifyContent: 'center', backgroundColor: C.tint[tint].bg }}>
        <Icon size={22} color={TINT_ICON_COLOR[tint]} strokeWidth={2.25} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{title}</Text>
        {hint ? (
          <Text variant="caption" color={C.text.muted}>
            {hint}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={20} color={C.text.muted} />
    </Pressable>
  );
}

/** A chip the farmer taps to filter or choose (crop, sort, pack size). */
export function Chip({ label, on, onPress, sub }: { label: string; on: boolean; onPress: () => void; sub?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        minHeight: 44,
        justifyContent: 'center',
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 6,
        borderRadius: R.tile,
        borderWidth: 2,
        borderColor: on ? C.surface.brand : C.border.default,
        backgroundColor: on ? C.surface.brandSoft : C.surface.base,
      }}
    >
      <Text variant="bodyStrong" color={on ? C.surface.brandDeep : C.text.secondary}>
        {label}
      </Text>
      {sub ? (
        <Text variant="micro" color={on ? C.surface.brandDeep : C.text.muted}>
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}
