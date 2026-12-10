import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Image, type ImageSourcePropType, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BadgeCheck, Check, ChevronRight, Leaf, Minus, PackageCheck, Plus, Search, ShoppingCart, Users, X } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { theme, Tint } from '../../theme';
import type { MartProductOut } from '../../api/types';
import type { MartStackParamList } from '../../navigation/types';
import { AppHeader } from '../../components/AppHeader';
import { Text } from '../../components/primitives';
import { TINT_ICON_COLOR } from '../../components/IconChip';
import { errorMessageKey } from '../../api/errorMessage';
import { cheapest, imageUrl, langOf, packLabel, packLook, perUnitPrice, rupees, stockImage } from './martData';
import { cropCatalog } from '../../data/cropCatalog';
import { PackShot } from './PackShot';
import { cartCount, useMartStore } from './martStore';

/**
 * AgriMart's design kit. Strict rules, so every screen reads the same way:
 *  - ONE product shape everywhere: a full-width row (picture left, details right, Add on the right). Same height
 *    for every product, so nothing is big next to something small, and long Telugu names still fit.
 *  - ONE tile shape for "what do you need": two per row, all the same size, with a real picture.
 *  - ONE main action per screen, in the white bar at the bottom.
 *  - Three text sizes only: page title (h1/h2), item title (bodyStrong), small print (caption/micro).
 */

export const C = theme.color;
export const R = { card: theme.radius.md, tile: theme.radius.sm, pill: theme.radius.full } as const;
export const GAP = theme.spacing.sm;
export const shadow = {
  shadowColor: '#17301F',
  shadowOpacity: 0.06,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
  elevation: 1,
} as const;

export function useMartNav() {
  return useNavigation<NativeStackNavigationProp<MartStackParamList>>();
}

export function useLang() {
  const { i18n } = useTranslation();
  return langOf(i18n.language);
}

// ---------------------------------------------------------------- pictures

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

// ---------------------------------------------------------------- small pieces

/** Small label: "Organic", "Licence checked". */
export function Tag({ label, icon: Icon, tone = 'leaf' }: { label: string; icon?: LucideIcon; tone?: Tint }) {
  const fg = TINT_ICON_COLOR[tone];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: R.pill, backgroundColor: C.tint[tone].bg }}>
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

/** ₹990 with the struck MRP, and "Save ₹210" under it. The saving is said once, here. */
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
          <Text variant="caption" color={C.text.tertiary} style={{ textDecorationLine: 'line-through' }}>
            {rupees(mrp)}
          </Text>
        ) : null}
      </View>
      {save > 0 ? (
        <Text variant="micro" weight="bold" color={C.surface.brand}>
          {t('shop.save', { amount: rupees(save) })}
        </Text>
      ) : null}
    </View>
  );
}

/** − 2 + with big buttons. `small` fits inside a product row (and lets − go to 0, which removes the item). */
export function QtyStepper({ qty, onChange, busy, max, small }: { qty: number; onChange: (n: number) => void; busy?: boolean; max?: number; small?: boolean }) {
  const { t } = useTranslation();
  const s = small ? 40 : 48;
  const btn = (Icon: LucideIcon, label: string, next: number, disabled: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled || busy}
      onPress={() => onChange(next)}
      hitSlop={4}
      style={({ pressed }) => ({ width: s, height: s, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? C.surface.brandDeep : C.surface.brand, opacity: disabled ? 0.4 : 1 })}
    >
      <Icon size={18} color={C.text.inverse} strokeWidth={3} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderRadius: R.tile, overflow: 'hidden', backgroundColor: C.surface.brandSoft }}>
      {btn(Minus, t('shop.less'), qty - 1, small ? false : qty <= 1)}
      <View style={{ minWidth: small ? 34 : 44, alignItems: 'center' }}>
        {busy ? (
          <ActivityIndicator color={C.surface.brand} />
        ) : (
          <Text variant="label" weight="bold" color={C.surface.brandDeep}>
            {qty}
          </Text>
        )}
      </View>
      {btn(Plus, t('shop.more'), qty + 1, max !== undefined && qty >= max)}
    </View>
  );
}

function SmallButton({ label, icon: Icon, onPress, busy }: { label: string; icon?: LucideIcon; onPress: () => void; busy?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => ({
        minWidth: 96,
        height: 40,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
        paddingHorizontal: 12,
        borderRadius: R.tile,
        borderWidth: 1.5,
        borderColor: C.surface.brand,
        backgroundColor: pressed ? C.surface.brandMid : C.surface.brandSoft,
      })}
    >
      {busy ? (
        <ActivityIndicator color={C.surface.brand} />
      ) : (
        <>
          {Icon ? <Icon size={16} color={C.surface.brandDeep} strokeWidth={3} /> : null}
          <Text variant="label" weight="bold" color={C.surface.brandDeep}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * "Add" for the pack shown on a row. Once in the cart it turns into − n +, so the farmer sees right there what
 * is already bought. Going to 0 takes it out of the cart.
 */
export function AddButton({ product, onOpen }: { product: MartProductOut; onOpen?: (id: string) => void }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const v = cheapest(product);
  const line = useMartStore((s) => s.cart?.items.find((l) => l.variant_id === v.id));
  const add = useMartStore((s) => s.add);
  const setQty = useMartStore((s) => s.setQty);
  const remove = useMartStore((s) => s.remove);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr((e as { code?: string }).code === 'insufficient_stock' ? t('shop.onlyLeft', { count: v.stock }) : t(errorMessageKey(e)));
    } finally {
      setBusy(false);
    }
  };

  if (!product.variants.some((x) => x.in_stock))
    return (
      <Text variant="caption" weight="bold" color={C.status.dangerText}>
        {t('shop.soldOut')}
      </Text>
    );
  if (product.enquiry_only) return <SmallButton label={t('shop.ask')} onPress={() => (onOpen ? onOpen(product.id) : nav.navigate('MartProduct', { id: product.id }))} />;

  return (
    <View style={{ alignItems: 'flex-end', gap: 2 }}>
      {line ? (
        <QtyStepper small qty={line.quantity} busy={busy} max={v.stock} onChange={(n) => run(() => (n <= 0 ? remove(v.id) : setQty(v.id, n)))} />
      ) : (
        <SmallButton label={t('shop.add')} icon={Plus} busy={busy} onPress={() => run(() => add(v.id, 1))} />
      )}
      {err ? (
        <Text variant="micro" color={C.status.dangerText} numberOfLines={1}>
          {err}
        </Text>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------- the product row

const ROW_PIC = 92;

/**
 * Every product, everywhere, looks like this: the same height, things in the same places.
 *
 *   [picture]  Name of the product (up to 2 lines)
 *              5 kg bag · ₹99/kg
 *              Brand · ✓ Licence checked
 *              ₹990 ₹1,200            [ + Add ]
 *              Save ₹210
 */
export function ProductRow({ product, onOpen }: { product: MartProductOut; onOpen?: (id: string) => void }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const v = cheapest(product);
  const per = perUnitPrice(v);
  const packs = product.variants.length;
  const packLine = [
    packLabel(v.label, lang),
    per ? t(per.unit === 'kg' ? 'shop.perKgShort' : 'shop.perLitreShort', { price: rupees(per.amount) }) : null,
    packs > 1 ? t('shop.morePacks', { count: packs - 1 }) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const trust = product.organic ? t('shop.organic') : product.licence_number ? t('shop.licenceChecked') : null;
  const TrustIcon = product.organic ? Leaf : BadgeCheck;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}. ${packLabel(v.label, lang)}. ${rupees(v.price)}`}
      onPress={() => (onOpen ? onOpen(product.id) : nav.navigate('MartProduct', { id: product.id }))}
      style={({ pressed }) => [
        { flexDirection: 'row', gap: GAP, padding: GAP, borderRadius: R.card, backgroundColor: pressed ? C.surface.sunken : C.surface.base, borderWidth: 1, borderColor: C.border.default },
        shadow,
      ]}
    >
      <ProductImage product={product} size={ROW_PIC} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {product.name}
        </Text>
        <Text variant="caption" color={C.text.secondary} numberOfLines={1}>
          {packLine}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text variant="micro" color={C.text.muted} numberOfLines={1} style={{ flexShrink: 1 }}>
            {product.brand ?? product.seller}
          </Text>
          {trust ? (
            <>
              <Text variant="micro" color={C.text.muted}>
                ·
              </Text>
              <TrustIcon size={12} color={C.surface.brand} />
              <Text variant="micro" weight="bold" color={C.surface.brand} numberOfLines={1}>
                {trust}
              </Text>
            </>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: GAP, marginTop: 4 }}>
          <View style={{ flexShrink: 1 }}>
            {product.enquiry_only ? (
              <Text variant="bodyStrong" color={C.text.secondary}>
                {t('shop.askPrice')}
              </Text>
            ) : (
              <Price price={v.price} mrp={v.mrp} />
            )}
          </View>
          <AddButton product={product} onOpen={onOpen} />
        </View>
      </View>
    </Pressable>
  );
}

/** Products one under another. Nothing sideways, nothing in two sizes. */
export function ProductList({ items, onOpen }: { items: MartProductOut[]; onOpen?: (id: string) => void }) {
  return (
    <View style={{ gap: GAP }}>
      {items.map((p) => (
        <ProductRow key={p.id} product={p} onOpen={onOpen} />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- tiles, titles, rows

/** "What do you need" tile: a real picture and one name. Two per row, all exactly the same size. */
export function NeedTile({ image, label, onPress }: { image: ImageSourcePropType; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flex: 1,
          height: 76,
          flexDirection: 'row',
          alignItems: 'center',
          gap: GAP,
          paddingHorizontal: 10,
          borderRadius: R.card,
          backgroundColor: pressed ? C.surface.sunken : C.surface.base,
          borderWidth: 1,
          borderColor: C.border.default,
        },
        shadow,
      ]}
    >
      <Image source={image} style={{ width: 52, height: 52, borderRadius: R.tile }} resizeMode="cover" accessibilityIgnoresInvertColors />
      <Text variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Section title, with an optional one-line hint and "See all" on the right. */
export function Section({ title, hint, onSeeAll }: { title: string; hint?: string; onSeeAll?: () => void }) {
  const { t } = useTranslation();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: theme.spacing.sm }}>
      <View style={{ flex: 1 }}>
        <Text variant="h2" accessibilityRole="header">
          {title}
        </Text>
        {hint ? (
          <Text variant="caption" color={C.text.muted}>
            {hint}
          </Text>
        ) : null}
      </View>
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

/** A full-width row: icon, title, hint, chevron. */
export function LinkRow({ icon: Icon, tint, title, hint, onPress }: { icon: LucideIcon; tint: Tint; title: string; hint?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: GAP,
        minHeight: 68,
        padding: GAP,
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

/** A chip the farmer taps to choose. Selected = filled green with a tick, so which one is on is never unclear. */
export function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        minHeight: 40,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 14,
        borderRadius: R.pill,
        borderWidth: 1.5,
        borderColor: on ? C.surface.brand : C.border.default,
        backgroundColor: on ? C.surface.brand : C.surface.base,
      }}
    >
      {on ? <Check size={14} color={C.text.inverse} strokeWidth={3} /> : null}
      <Text variant="bodyStrong" color={on ? C.text.inverse : C.text.secondary}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Chips in one sideways row that reaches the screen edges. */
export function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -theme.spacing.md, flexGrow: 0 }}
      contentContainerStyle={{ gap: theme.spacing.xs, paddingHorizontal: theme.spacing.md }}
    >
      {children}
    </ScrollView>
  );
}

/**
 * Which crop the farmer is shopping for. Their own crops come first, then "All", then "Other crop", which opens
 * the full crop list: a farmer often buys for a friend's or a relative's farm, or tries a new crop. Picking another
 * crop here only changes what the shop shows; it never touches the farmer's own farms.
 * A crop that is not the farmer's shows as an extra chip after theirs, with a line saying so and a way back.
 */
export function CropChips({
  myCrops,
  value,
  onChange,
  allLabel,
}: {
  myCrops: string[];
  value: string | null;
  onChange: (crop: string | null) => void;
  allLabel: string;
}) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState(false);
  const name = (c: string) => t(`crops.${c}`, { defaultValue: c });
  const other = value !== null && !myCrops.includes(value) ? value : null;
  const options = cropCatalog.map((c) => c.code as string).sort((a, b) => name(a).localeCompare(name(b)));
  return (
    <>
      <ChipRow>
        {myCrops.map((c) => (
          <Chip key={c} label={name(c)} on={c === value} onPress={() => onChange(c)} />
        ))}
        {other ? <Chip label={name(other)} on onPress={() => setPicking(true)} /> : null}
        <Chip label={allLabel} on={value === null} onPress={() => onChange(null)} />
        <Chip label={t('shop.otherCrop')} on={false} onPress={() => setPicking(true)} />
      </ChipRow>
      {other && myCrops.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 }}>
          <Users size={16} color={C.text.secondary} />
          <Text variant="caption" color={C.text.secondary} style={{ flex: 1 }}>
            {t('shop.showingOther', { crop: name(other) })}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => onChange(myCrops[0])} hitSlop={10} style={{ minHeight: 32, justifyContent: 'center' }}>
            <Text variant="caption" color={C.surface.brandDeep} style={{ fontWeight: '700' }}>
              {t('shop.backToMine')}
            </Text>
          </Pressable>
        </View>
      ) : null}
      <ChoiceSheet
        open={picking}
        title={t('shop.pickCrop')}
        value={value ?? ''}
        options={options.map((c) => ({ id: c, label: myCrops.includes(c) ? `${name(c)} · ${t('shop.yourCrop')}` : name(c) }))}
        onPick={(c) => onChange(c || null)}
        onClose={() => setPicking(false)}
      />
    </>
  );
}

/** A list of choices that slides up from the bottom (sort order). */
export function ChoiceSheet<T extends string>({
  open,
  title,
  options,
  value,
  onPick,
  onClose,
}: {
  open: boolean;
  title: string;
  options: { id: T; label: string }[];
  value: T;
  onPick: (id: T) => void;
  onClose: () => void;
}) {
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }} onPress={onClose} accessibilityLabel={title} />
      <View style={{ backgroundColor: C.surface.base, borderTopLeftRadius: R.card, borderTopRightRadius: R.card, padding: theme.spacing.md, paddingBottom: theme.spacing.xl, gap: 4 }}>
        <Text variant="h2" style={{ marginBottom: theme.spacing.xs }}>
          {title}
        </Text>
        <ScrollView style={{ maxHeight: 440 }}>
          {options.map((o) => (
            <Pressable
              key={o.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: o.id === value }}
              onPress={() => {
                onPick(o.id);
                onClose();
              }}
              style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 52, borderBottomWidth: 1, borderBottomColor: C.border.default }}
            >
              <Text variant="bodyStrong" color={o.id === value ? C.surface.brandDeep : C.text.primary}>
                {o.label}
              </Text>
              {o.id === value ? <Check size={22} color={C.surface.brand} strokeWidth={3} /> : null}
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------- search and the top bar

/** Search box. Pressing search opens the results (or calls `onSearch` on the results page). */
export function SearchBox({ initial = '', onSearch }: { initial?: string; onSearch?: (q: string) => void }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const [text, setText] = useState(initial);
  const submit = () => {
    const q = text.trim();
    if (onSearch) onSearch(q);
    else if (q) nav.navigate('MartList', { category: 'all', q });
  };
  return (
    <View
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.spacing.xs,
          height: 52,
          paddingHorizontal: theme.spacing.sm,
          borderRadius: R.card,
          backgroundColor: C.surface.base,
          borderWidth: 1.5,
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
        style={{ flex: 1, height: 48, fontSize: theme.typography.body.fontSize, color: C.text.primary }}
      />
      {text ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('shop.clear')}
          hitSlop={8}
          onPress={() => {
            setText('');
            if (onSearch) onSearch('');
          }}
        >
          <X size={20} color={C.text.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

function IconButton({ icon: Icon, label, onPress, count }: { icon: LucideIcon; label: string; onPress: () => void; count?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ alignItems: 'center', justifyContent: 'center', minWidth: 60, height: 54, paddingHorizontal: 6, borderRadius: R.card, backgroundColor: pressed ? C.surface.brandMid : C.surface.brandSoft })}
    >
      <Icon size={22} color={C.surface.brandDeep} />
      <Text variant="micro" weight="bold" color={C.surface.brandDeep} numberOfLines={1}>
        {label}
      </Text>
      {count ? (
        <View
          style={{
            position: 'absolute',
            top: -4,
            right: -4,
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
  );
}

/** The page title and, on the right, the two places a farmer comes back to: My orders and the cart. */
export function MartTopBar({ title, hint }: { title: string; hint?: string }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const count = cartCount(useMartStore((s) => s.cart));
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
      <View style={{ flex: 1 }}>
        <Text variant="h1" accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        {hint ? (
          <Text variant="caption" color={C.text.muted} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
      <IconButton icon={PackageCheck} label={t('shop.ordersShort')} onPress={() => nav.navigate('MartOrders')} />
      <IconButton icon={ShoppingCart} label={t('shop.cartShort')} count={count} onPress={() => nav.navigate('MartCart')} />
    </View>
  );
}

// ---------------------------------------------------------------- the page

/** "2 items · ₹1,990   Go to cart ›", in the bottom bar while the cart has something in it. */
function CartBar() {
  const { t } = useTranslation();
  const nav = useMartNav();
  const cart = useMartStore((s) => s.cart);
  if (!cart || cart.item_count === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => nav.navigate('MartCart')}
      style={({ pressed }) => ({
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: GAP,
        paddingHorizontal: theme.spacing.md,
        borderRadius: R.card,
        backgroundColor: pressed ? C.surface.brandDeep : C.surface.brand,
      })}
    >
      <ShoppingCart size={22} color={C.text.inverse} />
      <Text variant="bodyStrong" color={C.text.inverse} style={{ flex: 1 }}>
        {`${t('shop.itemsCount', { count: cart.item_count })} · ${rupees(cart.payable ?? cart.total)}`}
      </Text>
      <Text variant="label" weight="bold" color={C.text.inverse}>
        {t('shop.goToCart')}
      </Text>
      <ChevronRight size={20} color={C.text.inverse} strokeWidth={2.5} />
    </Pressable>
  );
}

/**
 * Every AgriMart screen: the app header, the page, and a white bar at the bottom holding the screen's one main
 * action (`footer`). Screens without their own action show the cart bar there while the cart has something in it.
 * `bare`: no side padding (the product picture runs edge to edge). The cart is refreshed whenever a screen shows.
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
  const bottom = footer ?? (cartBar && cartCount(cart) > 0 ? <CartBar /> : null);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.surface.canvas }} edges={['top', 'left', 'right']}>
      <AppHeader showBack={showBack} />
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={
          bare ? { paddingBottom: theme.spacing.lg, gap: GAP } : { paddingHorizontal: theme.spacing.md, paddingTop: GAP, paddingBottom: theme.spacing.lg, gap: GAP }
        }
      >
        {children}
      </ScrollView>
      {bottom ? (
        <View style={{ paddingHorizontal: theme.spacing.md, paddingVertical: GAP, gap: theme.spacing.xs, backgroundColor: C.surface.base, borderTopWidth: 1, borderTopColor: C.border.default }}>
          {bottom}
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
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: GAP }}>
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
        <Text variant="bodyStrong" color={C.surface.brand}>
          {t('shop.youSave', { amount: rupees(save) })}
        </Text>
      ) : null}
    </Panel>
  );
}

/** The bottom bar's content when it holds a total and one button: "Total ₹1,990   [ Place order ]". */
export function TotalAndAction({ label, amount, children }: { label: string; amount: number; children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}>
      <View>
        <Text variant="caption" color={C.text.muted}>
          {label}
        </Text>
        <Text variant="h2">{rupees(amount)}</Text>
      </View>
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}
