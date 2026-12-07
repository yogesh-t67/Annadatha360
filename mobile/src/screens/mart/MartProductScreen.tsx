import React, { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Calculator, Check, ChevronDown, ChevronUp, FlaskConical, MessageCircleQuestion, ShieldAlert, ShoppingCart, Truck } from 'lucide-react-native';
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
import { C, GAP, LinkRow, MartScreen, Panel, Price, ProductImage, QtyStepper, R, Row, TotalAndAction, TrustTag, useLang, useMartNav } from './martUi';

/** The vendor's detail that says how much to use, shown as its own card when there is one. */
const DOSE = /dose|usage|how to use|మోతాదు|వాడ/i;

/** A numbered step title: "1  Choose pack size". The numbers show the farmer the order to decide in. */
function Step({ n, title }: { n: number; title: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: GAP, marginTop: theme.spacing.xs }}>
      <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface.brand }}>
        <Text variant="caption" weight="bold" color={C.text.inverse}>
          {n}
        </Text>
      </View>
      <Text variant="h2">{title}</Text>
    </View>
  );
}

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
  const [openFold, setOpenFold] = useState<string>('');
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pack = product.variants[size];
  const dose = product.details.find((d) => DOSE.test(d.label));
  const toggle = (k: string) => setOpenFold(openFold === k ? '' : k);
  const pages = Math.max(1, product.images.length);
  const perUnit = (v: typeof pack) => {
    const per = perUnitPrice(v);
    return per ? t(per.unit === 'kg' ? 'shop.perKgShort' : 'shop.perLitreShort', { price: rupees(per.amount) }) : null;
  };
  const canBuy = pack.in_stock && !product.enquiry_only;
  const isSpray = product.category === 'pesticides';
  const picture = Math.min(width, 360);

  // "For your acres": only when the farmer's land is known and the product says how much to use on one acre.
  const acresNum = onboarded ? Number(acres) : 0;
  const perAcre = product.details.map((d) => parseDosePerAcre(d.value)).find((d) => d !== null) ?? null;
  const packMeasure = parsePack(pack.label);
  const calc = acresNum > 0 && perAcre && packMeasure && pack.in_stock ? packsForAcres(perAcre, packMeasure, acresNum) : null;

  async function addToCart() {
    setBusy(true);
    setProblem(null);
    try {
      await add(pack.id, qty);
      setAdded(true);
    } catch (e) {
      setAdded(false);
      setProblem((e as { code?: string }).code === 'insufficient_stock' ? t('shop.onlyLeft', { count: pack.stock }) : t(errorMessageKey(e)));
    } finally {
      setBusy(false);
    }
  }

  const footer = product.enquiry_only ? (
    <Button label={t('shop.askExpert')} icon={MessageCircleQuestion} onPress={() => openFeature('Expert')} />
  ) : (
    <>
      {problem ? (
        <Text variant="caption" color={C.status.dangerText}>
          {problem}
        </Text>
      ) : added ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Check size={18} color={C.surface.brand} strokeWidth={3} />
          <Text variant="bodyStrong" color={C.surface.brandDeep}>
            {t('shop.addedLine', { n: qty, pack: packLabel(pack.label, lang) })}
          </Text>
        </View>
      ) : null}
      <TotalAndAction label={t('shop.total')} amount={pack.price * qty}>
        {added ? (
          <Button label={t('shop.goToCart')} icon={ShoppingCart} onPress={() => nav.navigate('MartCart')} />
        ) : (
          <Button label={t('shop.addToCart')} icon={ShoppingCart} disabled={!canBuy} loading={busy} onPress={addToCart} />
        )}
      </TotalAndAction>
    </>
  );

  return (
    <MartScreen showBack bare footer={footer}>
      {/* Picture: on white, not taller than the phone's width, so the price shows without scrolling far. */}
      <View style={{ backgroundColor: C.surface.base, alignItems: 'center', paddingVertical: GAP }}>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={{ width: picture }}
          onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / picture))}
        >
          {Array.from({ length: pages }, (_, i) => (
            <View key={i} style={{ width: picture, paddingHorizontal: theme.spacing.lg }}>
              <ProductImage product={product} index={i} radius={R.card} />
            </View>
          ))}
        </ScrollView>
        {pages > 1 ? (
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: GAP }}>
            {Array.from({ length: pages }, (_, i) => (
              <View key={i} style={{ height: 7, width: i === page ? 20 : 7, borderRadius: 4, backgroundColor: i === page ? C.surface.brand : C.border.default }} />
            ))}
          </View>
        ) : null}
      </View>

      <View style={{ paddingHorizontal: theme.spacing.md, gap: GAP }}>
        {/* What it is and what it costs */}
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
            {[packLabel(pack.label, lang), perUnit(pack), t('shop.inclusiveTax')].filter(Boolean).join(' · ')}
          </Text>
          {product.crop_codes.length > 0 ? (
            <Text variant="body" color={C.text.secondary}>
              {t('shop.goodFor', { crops: product.crop_codes.map((c) => cropName(c, lang)).join(', ') })}
            </Text>
          ) : null}
        </View>

        {!product.enquiry_only ? (
          <>
            {/* 1. Pack size: one line each, price on the right. Clearer than chips. */}
            <Step n={1} title={t('shop.choosePack')} />
            <View style={{ borderRadius: R.card, borderWidth: 1, borderColor: C.border.default, backgroundColor: C.surface.base, overflow: 'hidden' }}>
              {product.variants.map((v, i) => {
                const on = i === size;
                return (
                  <Pressable
                    key={v.id}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on, disabled: !v.in_stock }}
                    disabled={!v.in_stock}
                    onPress={() => {
                      setSize(i);
                      setAdded(false);
                      setProblem(null);
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: GAP,
                      minHeight: 60,
                      paddingHorizontal: GAP,
                      borderTopWidth: i === 0 ? 0 : 1,
                      borderTopColor: C.border.default,
                      backgroundColor: on ? C.surface.brandSoft : C.surface.base,
                      opacity: v.in_stock ? 1 : 0.5,
                    }}
                  >
                    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? C.surface.brand : C.border.strong ?? C.border.default, alignItems: 'center', justifyContent: 'center' }}>
                      {on ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: C.surface.brand }} /> : null}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="bodyStrong">{packLabel(v.label, lang)}</Text>
                      <Text variant="micro" color={!v.in_stock || v.stock <= 5 ? C.status.dangerText : C.text.muted}>
                        {!v.in_stock ? t('shop.soldOut') : v.stock <= 5 ? t('shop.onlyLeft', { count: v.stock }) : (perUnit(v) ?? ' ')}
                      </Text>
                    </View>
                    <Text variant="label" weight="bold">
                      {rupees(v.price)}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* 2. How many, with "for your acres" right next to it. */}
            <Step n={2} title={t('shop.howMany')} />
            <Panel>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <Text variant="body" color={C.text.secondary}>
                  {t('shop.totalIs', { amount: rupees(pack.price * qty) })}
                </Text>
                <QtyStepper
                  qty={qty}
                  max={pack.stock}
                  onChange={(n) => {
                    setQty(n);
                    setAdded(false);
                  }}
                />
              </View>
              {calc ? (
                <View style={{ backgroundColor: C.tint.sun.bg, borderRadius: R.tile, padding: GAP, gap: 6, marginTop: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Calculator size={20} color={C.text.primary} />
                    <Text variant="bodyStrong" style={{ flex: 1 }}>
                      {t('shop.forYourAcres', { acres: acresNum, crop: t(`crops.${crop}`) })}
                    </Text>
                  </View>
                  <Text variant="body">{t('shop.doseNeed', { amount: formatMeasure(calc.need, lang), n: calc.packs, pack: packLabel(pack.label, lang) })}</Text>
                  {calc.packs <= pack.stock && qty !== calc.packs ? (
                    <View style={{ alignSelf: 'flex-start' }}>
                      <Button
                        label={t('shop.useQty', { n: calc.packs })}
                        variant="soft"
                        compact
                        onPress={() => {
                          setQty(calc.packs);
                          setAdded(false);
                        }}
                      />
                    </View>
                  ) : null}
                </View>
              ) : null}
            </Panel>
          </>
        ) : null}

        {/* 3. How to use it, and safety for sprays. */}
        {dose || isSpray ? (
          <>
            <Step n={product.enquiry_only ? 1 : 3} title={t('shop.howToUse')} />
            <Panel>
              {dose ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}>
                  <FlaskConical size={24} color={C.surface.brandDeep} />
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" color={C.text.muted}>
                      {t('shop.howMuchToUse')}
                    </Text>
                    <Text variant="bodyStrong">{dose.value}</Text>
                  </View>
                </View>
              ) : null}
              {isSpray ? (
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: GAP, marginTop: dose ? 6 : 0 }}>
                  <ShieldAlert size={22} color={C.status.warningText} />
                  <Text variant="body" color={C.status.warningText} style={{ flex: 1 }}>
                    {t('shop.readLabel')}
                  </Text>
                </View>
              ) : null}
            </Panel>
          </>
        ) : null}

        {/* Why trust it, and when it comes. */}
        <Panel>
          {product.licence_number ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}>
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
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: GAP, marginTop: product.licence_number ? GAP : 0 }}>
            <Truck size={24} color={C.surface.brandDeep} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{t('shop.deliveryToYou')}</Text>
              <Text variant="caption" color={C.text.muted}>
                {t('shop.deliveryDays')}
              </Text>
            </View>
          </View>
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
      </View>
    </MartScreen>
  );
}

/** One product in full, in the order a farmer decides: what it is, which pack, how many, how to use, proof. */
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
