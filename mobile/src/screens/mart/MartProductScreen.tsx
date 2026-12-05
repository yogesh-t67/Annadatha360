import React, { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Calculator, ChevronDown, ChevronUp, FlaskConical, MessageCircleQuestion, ShoppingCart, Truck } from 'lucide-react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { getMartProduct } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartProductOut } from '../../api/types';
import { useFarmStore } from '../../store/farmStore';
import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Button, Text } from '../../components/primitives';
import { cropName, firstInStockIndex, formatMeasure, packLabel, packsForAcres, parseDosePerAcre, parsePack, perUnitPrice, rupees } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { useMartStore } from './martStore';
import { C, Chip, LinkRow, MartScreen, Panel, Price, ProductImage, QtyStepper, R, Row, TrustTag, useLang, useMartNav } from './martUi';

/** The vendor's detail that says how much to use, shown as its own card when there is one. */
const DOSE = /dose|usage|how to use|మోతాదు|వాడ/i;

function Fold({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: C.border.default }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={onToggle}
        style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 52 }}
      >
        <Text variant="bodyStrong">{title}</Text>
        <Chevron size={22} color={C.text.muted} />
      </Pressable>
      {open ? <View style={{ paddingBottom: theme.spacing.sm, gap: 8 }}>{children}</View> : null}
    </View>
  );
}

function ProductBody({ product }: { product: MartProductOut }) {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const { width } = useWindowDimensions();
  const { open: openFeature } = useAppNavigation();
  const add = useMartStore((s) => s.add);
  const { onboarded, acres, crop } = useFarmStore();
  const [size, setSize] = useState(firstInStockIndex(product));
  const [qty, setQty] = useState(1);
  const [page, setPage] = useState(0);
  const [openFold, setOpenFold] = useState<string>('details');
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pack = product.variants[size];
  const dose = product.details.find((d) => DOSE.test(d.label));
  const toggle = (k: string) => setOpenFold(openFold === k ? '' : k);
  const pages = Math.max(1, product.images.length);
  const perUnit = (v: typeof pack) => {
    const per = perUnitPrice(v);
    return per ? t(per.unit === 'kg' ? 'shop.perKg' : 'shop.perLitre', { price: rupees(per.amount) }) : null;
  };
  const canBuy = pack.in_stock && !product.enquiry_only;

  // "For your acres": only when the farmer's land is known and the product says how much to use on one acre.
  const acresNum = onboarded ? Number(acres) : 0;
  const perAcre = product.details.map((d) => parseDosePerAcre(d.value)).find((d) => d !== null) ?? null;
  const packMeasure = parsePack(pack.label);
  const calc = acresNum > 0 && perAcre && packMeasure && pack.in_stock ? packsForAcres(perAcre, packMeasure, acresNum) : null;

  async function addToCart(thenCheckout: boolean) {
    setBusy(true);
    setProblem(null);
    try {
      await add(pack.id, qty);
      if (thenCheckout) nav.navigate('MartCheckout');
      else setAdded(true);
    } catch (e) {
      setAdded(false);
      setProblem((e as { code?: string }).code === 'insufficient_stock' ? t('shop.onlyLeft', { count: pack.stock }) : t(errorMessageKey(e)));
    } finally {
      setBusy(false);
    }
  }

  const footer = (
    <>
      {problem ? (
        <Text variant="caption" color={C.status.dangerText}>
          {problem}
        </Text>
      ) : null}
      {added ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => nav.navigate('MartCart')}
          style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: C.surface.brandSoft, borderRadius: R.tile, padding: theme.spacing.xs, paddingHorizontal: theme.spacing.sm }}
        >
          <Text variant="bodyStrong" color={C.surface.brandDeep}>
            {t('shop.addedToCart')}
          </Text>
          <Text variant="bodyStrong" color={C.surface.brandDeep}>
            {t('shop.viewCart')}
          </Text>
        </Pressable>
      ) : null}
      {product.enquiry_only ? (
        <Button label={t('shop.askExpert')} icon={MessageCircleQuestion} onPress={() => openFeature('Expert')} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <View style={{ flex: 1 }}>
            <Button label={t('shop.addToCart')} variant="secondary" icon={ShoppingCart} disabled={!canBuy} loading={busy} onPress={() => addToCart(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button label={t('shop.buyNow')} disabled={!canBuy} loading={busy} onPress={() => addToCart(true)} />
          </View>
        </View>
      )}
    </>
  );

  return (
    <MartScreen showBack bare footer={footer}>
      <View style={{ backgroundColor: C.surface.base }}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / width))}
        >
          {Array.from({ length: pages }, (_, i) => (
            <View key={i} style={{ width }}>
              <ProductImage product={product} index={i} radius={0} />
            </View>
          ))}
        </ScrollView>
        {pages > 1 ? (
          <View style={{ position: 'absolute', bottom: 12, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
            {Array.from({ length: pages }, (_, i) => (
              <View key={i} style={{ height: 7, width: i === page ? 20 : 7, borderRadius: 4, backgroundColor: i === page ? C.surface.brand : 'rgba(0,0,0,0.2)' }} />
            ))}
          </View>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: theme.spacing.md, gap: theme.spacing.sm }}>
        <View style={{ gap: 6 }}>
          <Text variant="caption" color={C.text.muted}>
            {[product.brand, product.category_name].filter(Boolean).join(' · ')}
          </Text>
          <Text variant="h1">{product.name}</Text>
          <TrustTag product={product} />
          {product.enquiry_only ? (
            <Text variant="h2" color={C.text.secondary}>
              {t('shop.askPrice')}
            </Text>
          ) : (
            <Price price={pack.price} mrp={pack.mrp} big />
          )}
          <Text variant="caption" color={C.text.muted}>
            {[perUnit(pack), t('shop.inclusiveTax')].filter(Boolean).join(' · ')}
          </Text>
          {product.crop_codes.length > 0 ? (
            <Text variant="body" color={C.text.secondary}>
              {t('shop.goodFor', { crops: product.crop_codes.map((c) => cropName(c, lang)).join(', ') })}
            </Text>
          ) : null}
        </View>

        {product.variants.length > 1 || !product.enquiry_only ? (
          <Panel title={t('shop.choosePack')}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
              {product.variants.map((v, i) => (
                <Chip
                  key={v.id}
                  label={packLabel(v.label, lang)}
                  sub={!v.in_stock ? t('shop.soldOut') : v.stock <= 5 ? t('shop.onlyLeft', { count: v.stock }) : rupees(v.price)}
                  on={i === size}
                  onPress={() => {
                    if (!v.in_stock) return;
                    setSize(i);
                    setAdded(false);
                    setProblem(null);
                  }}
                />
              ))}
            </View>
            {!product.enquiry_only ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: theme.spacing.xs }}>
                <View>
                  <Text variant="bodyStrong">{t('shop.howMany')}</Text>
                  <Text variant="caption" color={C.text.muted}>
                    {t('shop.totalIs', { amount: rupees(pack.price * qty) })}
                  </Text>
                </View>
                <QtyStepper qty={qty} onChange={setQty} max={pack.stock} />
              </View>
            ) : null}
          </Panel>
        ) : null}

        {calc ? (
          <Panel style={{ backgroundColor: C.tint.sun.bg, borderColor: C.tint.sun.bg }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Calculator size={20} color={C.text.primary} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {t('shop.forYourAcres', { acres: acresNum, crop: t(`crops.${crop}`) })}
              </Text>
            </View>
            <Text variant="h2">
              {t('shop.doseNeed', { amount: formatMeasure(calc.need, lang), n: calc.packs, pack: packLabel(pack.label, lang) })}
            </Text>
            <Text variant="caption" color={C.text.secondary}>
              {t('shop.doseBasis')}
            </Text>
            {calc.packs <= pack.stock && qty !== calc.packs ? (
              <View style={{ alignSelf: 'flex-start' }}>
                <Button label={t('shop.useQty', { n: calc.packs })} variant="soft" compact onPress={() => setQty(calc.packs)} />
              </View>
            ) : null}
          </Panel>
        ) : null}

        {dose ? (
          <Panel>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
              <FlaskConical size={26} color={C.surface.brandDeep} />
              <View style={{ flex: 1 }}>
                <Text variant="caption" color={C.text.muted}>
                  {t('shop.howMuchToUse')}
                </Text>
                <Text variant="bodyStrong">{dose.value}</Text>
              </View>
            </View>
          </Panel>
        ) : null}

        <Panel>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
            <Truck size={24} color={C.surface.brandDeep} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{t('shop.deliveryToYou')}</Text>
              <Text variant="caption" color={C.text.muted}>
                {t('shop.deliveryDays')}
              </Text>
            </View>
          </View>
          {product.licence_number ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, marginTop: theme.spacing.xs }}>
              <BadgeCheck size={24} color={C.surface.brandDeep} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{t('shop.licenceChecked')}</Text>
                <Text variant="caption" color={C.text.muted}>
                  {t('shop.licenceNo', { n: product.licence_number })}
                  {product.has_quality_report ? ` · ${t('shop.qualityReport')}` : ''}
                </Text>
              </View>
            </View>
          ) : null}
        </Panel>

        <View>
          {product.details.length > 0 ? (
            <Fold title={t('shop.details')} open={openFold === 'details'} onToggle={() => toggle('details')}>
              {product.details.map((d) => (
                <Row key={d.label} label={d.label} value={d.value} />
              ))}
            </Fold>
          ) : null}
          {product.description ? (
            <Fold title={t('shop.about')} open={openFold === 'about'} onToggle={() => toggle('about')}>
              <Text variant="body" color={C.text.secondary}>
                {product.description}
              </Text>
            </Fold>
          ) : null}
          <Fold title={t('shop.returnsHelp')} open={openFold === 'returns'} onToggle={() => toggle('returns')}>
            <Text variant="body" color={C.text.secondary}>
              {t('shop.returnsText')}
            </Text>
          </Fold>
        </View>

        {!product.enquiry_only ? (
          <LinkRow icon={MessageCircleQuestion} tint="sun" title={t('shop.askExpert')} hint={t('shop.askExpertHint')} onPress={() => openFeature('Expert')} />
        ) : null}
        <Text variant="caption" color={C.text.tertiary}>
          {t('shop.readLabel')}
        </Text>
      </View>
    </MartScreen>
  );
}

/** One product in full, in the order a farmer decides: picture, price, pack, how much, proof, details. */
export function MartProductScreen() {
  const { id } = useRoute<RouteProp<MartStackParamList, 'MartProduct'>>().params;
  const q = useMartQuery(() => getMartProduct(id), [id]);
  return q.data && !q.error ? (
    <ProductBody product={q.data} />
  ) : (
    <MartScreen showBack cartBar={false}>
      <QueryState q={q}>{() => null}</QueryState>
    </MartScreen>
  );
}
