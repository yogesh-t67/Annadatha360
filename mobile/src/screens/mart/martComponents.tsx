import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, TextInput, View, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Award, Flame, Heart, Leaf, Mic, Minus, Plus, Search, ShieldCheck, ShoppingBag, ShoppingCart, Sparkles, Tag as TagIcon } from 'lucide-react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';

import { theme } from '../../theme';
import type { MartBadge, MartProductOut } from '../../api/types';
import type { MartStackParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { AppHeader } from '../../components/AppHeader';
import { Text } from '../../components/primitives';
import { cheapest, imageUrl, langOf, packLabel, packLook, perUnitPrice, rupees, saving, stockImage } from './martData';
import { PackShot } from './PackShot';
import { mart } from './martTheme';
import { cartCount, useMartStore } from './martStore';

export function useMartNav() {
  return useNavigation<NativeStackNavigationProp<MartStackParamList>>();
}

export function useLang() {
  const { i18n } = useTranslation();
  return langOf(i18n.language);
}

/**
 * A product's picture: the vendor's photo when there is one, otherwise a studio picture that matches the product by
 * name, otherwise a pack drawn in code (shape from the category, colours from the brand), so lists never show
 * empty boxes.
 */
export function ProductPicture({
  image,
  category,
  organic,
  brand,
  name,
  size,
  radius = mart.radius.tile,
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
    <View style={[{ borderRadius: radius, overflow: 'hidden', backgroundColor: mart.color.ivoryDeep }, dim]}>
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
  const palette = tone === 'brand' ? { bg: mart.color.mint, fg: mart.color.forest2 } : { bg: mart.color.goldSoft, fg: mart.color.goldDeep };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: palette.bg, borderRadius: mart.radius.pill, paddingHorizontal: 9, paddingVertical: 3 }}>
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
  const label = t(`mart.badge.${badge}`, { defaultValue: BADGE_TEXT[badge] });
  const look = {
    annadata_choice: { bg: mart.color.gold, fg: '#1d1405', border: mart.color.gold, icon: Award },
    festival_offer: { bg: mart.color.goldSoft, fg: mart.color.goldDeep, border: mart.color.gold, icon: Sparkles },
    best_seller: { bg: mart.color.mint, fg: mart.color.forest2, border: mart.color.mint, icon: Flame },
    offer: { bg: mart.color.forest, fg: mart.color.onDark, border: mart.color.forest, icon: TagIcon },
    new: { bg: mart.color.ivoryDeep, fg: mart.color.forest2, border: mart.color.line, icon: Sparkles },
    organic: { bg: mart.color.goldSoft, fg: mart.color.goldDeep, border: mart.color.goldSoft, icon: Leaf },
  }[badge];
  const Icon = look.icon;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, backgroundColor: look.bg, borderWidth: 1, borderColor: look.border, borderRadius: mart.radius.pill, paddingHorizontal: 9, paddingVertical: 3 }}>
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
    <View style={{ alignSelf: 'flex-start', backgroundColor: mart.color.forest, borderRadius: mart.radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
      <Text variant="micro" weight="bold" color={mart.color.onDark}>
        {t('mart.saveAmount', { defaultValue: 'Save {{amount}}', amount: rupees(amount) })}
      </Text>
    </View>
  );
}

/** "₹92/kg" under a pack's price, when the pack has a weight or volume. */
export function PerUnit({ product, variantIndex }: { product: MartProductOut; variantIndex?: number }) {
  const { t } = useTranslation();
  const v = variantIndex === undefined ? cheapest(product) : product.variants[variantIndex];
  const per = v ? perUnitPrice(v) : null;
  if (!per) return null;
  return (
    <Text variant="micro" color={mart.color.muted}>
      {t(per.unit === 'kg' ? 'mart.perKg' : 'mart.perLitre', { defaultValue: per.unit === 'kg' ? '{{price}}/kg' : '{{price}}/L', price: rupees(per.amount) })}
    </Text>
  );
}

/**
 * Add to cart from the card itself. One pack size: the gold "+" adds it and turns into a − qty + stepper right there.
 * Several pack sizes: the farmer has to choose, so "+" opens the product page.
 */
function QuickAdd({ product }: { product: MartProductOut }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const cart = useMartStore((s) => s.cart);
  const add = useMartStore((s) => s.add);
  const setQty = useMartStore((s) => s.setQty);
  const remove = useMartStore((s) => s.remove);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const single = product.variants.length === 1;
  const pack = cheapest(product);
  const qty = single ? (cart?.items.find((l) => l.variant_id === pack.id)?.quantity ?? 0) : 0;
  if (product.enquiry_only || !pack.in_stock) return null;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      const msg = (e as { code?: string }).code === 'insufficient_stock' ? t('mart.noMoreStock', { defaultValue: 'No more in stock' }) : t('mart.tryAgain', { defaultValue: 'Try again' });
      setNote(msg);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setNote(null), 2500);
    } finally {
      setBusy(false);
    }
  }

  const round = { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ position: 'absolute', right: 8, bottom: 8, alignItems: 'flex-end', gap: 4 }}>
      {note ? (
        <View style={{ backgroundColor: mart.color.forest, borderRadius: mart.radius.pill, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text variant="micro" weight="semibold" color={mart.color.onDark}>
            {note}
          </Text>
        </View>
      ) : null}
      {qty > 0 ? (
        <View style={[{ flexDirection: 'row', alignItems: 'center', backgroundColor: mart.color.forest, borderRadius: 22, opacity: busy ? 0.7 : 1 }, mart.shadow.float]}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('mart.fewer', { defaultValue: 'Fewer' })} disabled={busy} onPress={() => run(() => (qty <= 1 ? remove(pack.id) : setQty(pack.id, qty - 1)))} style={round}>
            <Minus size={18} color={mart.color.onDark} strokeWidth={2.5} />
          </Pressable>
          <Text variant="label" weight="bold" color={mart.color.onDark} style={{ minWidth: 22, textAlign: 'center' }}>
            {qty}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t('mart.more', { defaultValue: 'More' })} disabled={busy} onPress={() => run(() => add(pack.id, 1))} style={round}>
            <Plus size={18} color={mart.color.onDark} strokeWidth={2.5} />
          </Pressable>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={single ? t('mart.addToCart', { defaultValue: 'Add to cart' }) : t('mart.chooseSize', { defaultValue: 'Choose a pack size' })}
          disabled={busy}
          onPress={() => (single ? run(() => add(pack.id, 1)) : nav.navigate('MartProduct', { id: product.id }))}
          style={[round, { backgroundColor: mart.color.gold }, mart.shadow.float]}
        >
          {busy ? <ActivityIndicator color="#1d1405" /> : <Plus size={22} color="#1d1405" strokeWidth={3} />}
        </Pressable>
      )}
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
  const save = saving(pack);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${rupees(pack.price)}`}
      onPress={() => nav.navigate('MartProduct', { id: product.id })}
      style={({ pressed }) => [
        {
          width,
          flex: width ? undefined : 1,
          backgroundColor: mart.color.card,
          borderRadius: mart.radius.card,
          overflow: 'hidden',
          opacity: pressed ? 0.92 : 1,
        },
        mart.shadow.card,
      ]}
    >
      <View>
        <ProductImage product={product} radius={0} />
        {save > 0 ? (
          <View style={{ position: 'absolute', top: 10, left: 10 }}>
            <SaveChip amount={save} />
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('mart.wishlist', { defaultValue: 'Save' })}
          hitSlop={8}
          onPress={() => toggleWish(product.id)}
          style={{ position: 'absolute', top: 8, right: 8, width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' }}
        >
          <Heart size={18} color={wished ? mart.color.danger : mart.color.muted} fill={wished ? mart.color.danger : 'none'} strokeWidth={2} />
        </Pressable>
        <QuickAdd product={product} />
      </View>
      <View style={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 12, gap: 3 }}>
        <Text variant="label" numberOfLines={2}>
          {product.name}
        </Text>
        <Text variant="micro" color={mart.color.muted} numberOfLines={1}>
          {product.brand ? `${product.brand} · ` : ''}
          {product.variants.length > 1 ? t('mart.packSizes', { defaultValue: '{{n}} pack sizes', n: product.variants.length }) : packLabel(product.variants[0].label, lang)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
          <Text variant="h2" color={mart.color.forest}>
            {rupees(pack.price)}
          </Text>
          {pack.mrp > pack.price ? (
            <Text variant="micro" color={mart.color.muted} style={{ textDecorationLine: 'line-through' }}>
              {rupees(pack.mrp)}
            </Text>
          ) : null}
        </View>
        <PerUnit product={product} />
        <Badges badges={product.badges ?? []} max={2} />
        {!pack.in_stock ? <Tag tone="sun" label={t('mart.outOfStock', { defaultValue: 'Out of stock' })} /> : low ? <Tag tone="sun" label={t('mart.onlyLeft', { defaultValue: 'Only {{n}} left', n: low.stock })} /> : null}
      </View>
    </Pressable>
  );
}

export function QtyStepper({ qty, onChange, busy }: { qty: number; onChange: (n: number) => void; busy?: boolean }) {
  const { t } = useTranslation();
  const btn = { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 1.5, borderColor: mart.color.line, borderRadius: 16, backgroundColor: mart.color.card, opacity: busy ? 0.6 : 1 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('mart.fewer', { defaultValue: 'Fewer' })} disabled={busy} onPress={() => onChange(Math.max(1, qty - 1))} style={btn}>
        <Minus size={18} color={mart.color.forest2} strokeWidth={2.5} />
      </Pressable>
      <Text variant="title" style={{ minWidth: 28, textAlign: 'center' }}>
        {qty}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('mart.more', { defaultValue: 'More' })} disabled={busy} onPress={() => onChange(qty + 1)} style={btn}>
        <Plus size={18} color={mart.color.forest2} strokeWidth={2.5} />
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
        minHeight: 44,
        justifyContent: 'center',
        borderRadius: mart.radius.pill,
        borderWidth: 1.5,
        borderColor: on ? mart.color.forest : mart.color.line,
        backgroundColor: on ? mart.color.forest : mart.color.card,
      }}
    >
      <Text variant="label" weight={on ? 'bold' : 'medium'} color={on ? mart.color.onDark : mart.color.ink}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Gold is for actions that spend money; forest is the main action elsewhere; outline for the quieter choice. */
export function MartButton({
  label,
  onPress,
  tone = 'forest',
  disabled,
  loading,
  style,
}: {
  label: string;
  onPress: () => void;
  tone?: 'gold' | 'forest' | 'outline';
  disabled?: boolean;
  loading?: boolean;
  style?: ViewStyle;
}) {
  const look = {
    gold: { bg: mart.color.gold, fg: '#1d1405', border: mart.color.gold },
    forest: { bg: mart.color.forest, fg: mart.color.onDark, border: mart.color.forest },
    outline: { bg: mart.color.card, fg: mart.color.forest, border: mart.color.forest },
  }[tone];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [
        { minHeight: 52, borderRadius: 16, borderWidth: 1.5, borderColor: off ? mart.color.line : look.border, backgroundColor: off ? mart.color.ivoryDeep : look.bg, alignItems: 'center', justifyContent: 'center', paddingHorizontal: theme.spacing.md, opacity: pressed ? 0.88 : 1 },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={look.fg} />
      ) : (
        <Text variant="label" weight="bold" color={off ? mart.color.muted : look.fg} numberOfLines={1}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** Search (type or speak) and the cart at the top of AgriMart. Typing a word and pressing search opens the results. */
export function MartBar({ showSearch = true }: { showSearch?: boolean }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const { talk } = useAppNavigation();
  const [text, setText] = useState('');
  const count = cartCount(useMartStore((s) => s.cart));
  const box = { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      {showSearch ? (
        <View style={[{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: mart.color.card, borderRadius: 18, paddingHorizontal: theme.spacing.sm, minHeight: 52 }, mart.shadow.card]}>
          <Search size={20} color={mart.color.muted} />
          <TextInput
            value={text}
            onChangeText={setText}
            returnKeyType="search"
            onSubmitEditing={() => text.trim() && nav.navigate('MartList', { category: 'all', q: text.trim() })}
            placeholder={t('mart.search', { defaultValue: 'Search seeds, fertilizers…' })}
            placeholderTextColor={theme.color.text.tertiary}
            accessibilityLabel={t('mart.search', { defaultValue: 'Search seeds, fertilizers…' })}
            style={{ flex: 1, minHeight: 48, fontSize: theme.typography.body.fontSize, color: mart.color.ink }}
          />
        </View>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {showSearch ? (
        <Pressable accessibilityRole="button" accessibilityLabel={t('mart.speak', { defaultValue: 'Speak' })} onPress={talk} style={[box, { backgroundColor: mart.color.forest }]}>
          <Mic size={22} color={mart.color.onDark} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('mart.cart', { defaultValue: 'Cart' })}
        onPress={() => nav.navigate('MartCart')}
        style={[box, { backgroundColor: mart.color.card }, mart.shadow.card]}
      >
        <ShoppingCart size={23} color={mart.color.forest2} />
        {count > 0 ? (
          <View style={{ position: 'absolute', top: -5, right: -5, minWidth: 22, height: 22, borderRadius: 11, backgroundColor: mart.color.gold, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text variant="micro" weight="bold" color="#1d1405">
              {count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );
}

/** "3 items · Checkout ₹1,990": always one tap from checkout while the cart has something in it. */
function FloatingCartBar() {
  const { t } = useTranslation();
  const nav = useMartNav();
  const cart = useMartStore((s) => s.cart);
  if (!cart || cart.item_count === 0) return null;
  const ready = cart.items.every((l) => l.available);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('mart.floatCheckout', { defaultValue: 'Checkout · {{amount}}', amount: rupees(cart.payable ?? cart.total) })}
      onPress={() => nav.navigate(ready ? 'MartCheckout' : 'MartCart')}
      style={({ pressed }) => [
        { position: 'absolute', left: 14, right: 14, bottom: 12, minHeight: 60, borderRadius: 20, backgroundColor: mart.color.forest, flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, paddingLeft: theme.spacing.sm, paddingRight: 8, opacity: pressed ? 0.92 : 1 },
        mart.shadow.float,
      ]}
    >
      <ShoppingBag size={22} color={mart.color.gold} />
      <Text variant="label" weight="bold" color={mart.color.onDark} style={{ flex: 1 }}>
        {t('mart.floatItems', { defaultValue: '{{n}} items', n: cart.item_count })}
      </Text>
      <View style={{ backgroundColor: mart.color.gold, borderRadius: 14, minHeight: 44, paddingHorizontal: theme.spacing.sm, justifyContent: 'center' }}>
        <Text variant="label" weight="bold" color="#1d1405">
          {t('mart.floatCheckout', { defaultValue: 'Checkout · {{amount}}', amount: rupees(cart.payable ?? cart.total) })}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * The frame of every AgriMart screen: Annadata's header, an ivory page, a footer that stays put above the tab bar,
 * and the floating cart bar. `bare` removes the page padding for screens that run edge to edge (the product gallery).
 * The cart refreshes whenever a screen comes into view, so counts and the floating bar are never stale.
 */
export function MartScreen({
  showBack = false,
  footer,
  floatingCart = true,
  bare = false,
  children,
}: {
  showBack?: boolean;
  footer?: React.ReactNode;
  floatingCart?: boolean;
  bare?: boolean;
  children: React.ReactNode;
}) {
  const cart = useMartStore((s) => s.cart);
  const reload = useMartStore((s) => s.reload);
  useFocusEffect(
    useCallback(() => {
      reload().catch(() => undefined); // a failure shows on the cart screen, not here
    }, [reload]),
  );
  const showBar = floatingCart && !footer && cartCount(cart) > 0;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: mart.color.ivory }} edges={['top', 'left', 'right']}>
      <AppHeader showBack={showBack} />
      <View style={{ flex: 1 }}>
        <ScrollView
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={bare ? { paddingBottom: showBar ? 84 : 0 } : { paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.sm, paddingBottom: showBar ? 92 : theme.spacing.lg, gap: theme.spacing.sm }}
        >
          {children}
        </ScrollView>
        {showBar ? <FloatingCartBar /> : null}
      </View>
      {footer ? (
        <View style={[{ paddingHorizontal: theme.spacing.md, paddingVertical: theme.spacing.sm, backgroundColor: mart.color.card, borderTopWidth: 1, borderTopColor: mart.color.line }, mart.shadow.float]}>{footer}</View>
      ) : null}
    </SafeAreaView>
  );
}

/** A section heading in the display font, with an optional line under it. */
export function SectionHeader({ title, hint }: { title: string; hint?: string }) {
  return (
    <View style={{ marginTop: theme.spacing.xs, gap: 2 }}>
      <Text variant="h2" accessibilityRole="header" color={mart.color.forest}>
        {title}
      </Text>
      {hint ? (
        <Text variant="caption" color={mart.color.muted}>
          {hint}
        </Text>
      ) : null}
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
    <View style={[{ backgroundColor: mart.color.card, borderRadius: mart.radius.card, padding: theme.spacing.sm, gap: 8 }, mart.shadow.card]}>
      {row(t('mart.items', { defaultValue: 'Items ({{n}})', n: count }), rupees(mrp))}
      {save > 0 ? row(t('mart.youSave', { defaultValue: 'You save' }), '− ' + rupees(save), mart.color.leaf) : null}
      {row(t('mart.delivery', { defaultValue: 'Delivery' }), delivery > 0 ? rupees(delivery) : t('mart.free', { defaultValue: 'Free' }))}
      <View style={{ height: 1, backgroundColor: mart.color.line }} />
      {row(t('mart.total', { defaultValue: 'Total' }), rupees(total), mart.color.forest, true)}
    </View>
  );
}
