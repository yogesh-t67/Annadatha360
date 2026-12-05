import React, { useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Calculator, ChevronDown, ChevronUp, FlaskConical, MapPin, MessageCircleQuestion, ShieldCheck } from 'lucide-react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { getMartProduct } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartProductOut } from '../../api/types';
import { useFarmStore } from '../../store/farmStore';
import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Text } from '../../components/primitives';
import { cropName, firstInStockIndex, formatMeasure, packLabel, packsForAcres, parseDosePerAcre, parsePack, perUnitPrice, rupees, saving } from './martData';
import { mart } from './martTheme';
import { QueryState, useMartQuery } from './martHooks';
import { useMartStore } from './martStore';
import { Badges, MartButton, MartScreen, ProductImage, QtyStepper, SaveChip, SectionHeader, useLang, useMartNav } from './martComponents';

function Proof({ label }: { label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, backgroundColor: mart.color.mint, borderRadius: mart.radius.pill, paddingHorizontal: 12, paddingVertical: 8 }}>
      <ShieldCheck size={18} color={mart.color.forest2} />
      <Text variant="caption" weight="semibold" color={mart.color.forest}>
        {label}
      </Text>
    </View>
  );
}

function Section({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: mart.color.line }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 56 }}>
        <Text variant="title">{title}</Text>
        <Chevron size={22} color={mart.color.muted} />
      </Pressable>
      {open ? <View style={{ paddingBottom: theme.spacing.sm, gap: 8 }}>{children}</View> : null}
    </View>
  );
}

/** The vendor's detail that says how much to use, shown as its own card when there is one. */
const DOSE = /dose|usage|how to use|మోతాదు|వాడ/i;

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
  const [openSection, setOpenSection] = useState<string>('details');
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pack = product.variants[size];
  const state = product.marketing_approval_state === 'TG' ? t('mart.telangana', { defaultValue: 'Telangana' }) : t('mart.andhra', { defaultValue: 'Andhra Pradesh' });
  const dose = product.details.find((d) => DOSE.test(d.label));
  const toggle = (k: string) => setOpenSection(openSection === k ? '' : k);
  const pages = Math.max(1, product.images.length);
  const perUnit = perUnitPrice(pack);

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
      setProblem(
        (e as { code?: string }).code === 'insufficient_stock'
          ? t('mart.notEnoughStock', { defaultValue: 'Only {{n}} left in stock.', n: pack.stock })
          : t(errorMessageKey(e)),
      );
    } finally {
      setBusy(false);
    }
  }

  const footer = (
    <View style={{ gap: theme.spacing.xs }}>
      {problem ? (
        <Text variant="caption" color={theme.color.status.dangerText}>
          {problem}
        </Text>
      ) : null}
      {added ? (
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('MartCart')} style={{ backgroundColor: mart.color.mint, borderRadius: 14, padding: theme.spacing.xs, paddingHorizontal: theme.spacing.sm, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="caption" weight="bold" color={mart.color.forest}>
            {t('mart.addedToCart', { defaultValue: 'Added to cart' })}
          </Text>
          <Text variant="caption" weight="bold" color={mart.color.forest2}>
            {t('mart.viewCart', { defaultValue: 'View cart' })}
          </Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <View style={{ flex: 1.1 }}>
          <Text variant="h2" color={mart.color.forest} numberOfLines={1}>
            {rupees(pack.price * qty)}
          </Text>
          <Text variant="micro" color={mart.color.muted} numberOfLines={1}>
            {qty > 1 ? `${qty} × ${packLabel(pack.label, lang)}` : packLabel(pack.label, lang)}
          </Text>
        </View>
        <MartButton tone="gold" label={t('mart.addToCart', { defaultValue: 'Add to cart' })} disabled={!pack.in_stock || product.enquiry_only} loading={busy} onPress={() => addToCart(false)} style={{ flex: 1.2 }} />
        <MartButton tone="forest" label={t('mart.buyNow', { defaultValue: 'Buy now' })} disabled={!pack.in_stock || product.enquiry_only} loading={busy} onPress={() => addToCart(true)} style={{ flex: 1 }} />
      </View>
    </View>
  );

  return (
    <MartScreen showBack bare footer={footer}>
      <View>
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
        {product.images[page] && product.images[page] === product.label_image ? (
          <View style={{ position: 'absolute', top: 12, left: 12, backgroundColor: 'rgba(15,61,42,0.85)', borderRadius: mart.radius.pill, paddingHorizontal: 12, paddingVertical: 4 }}>
            <Text variant="micro" weight="bold" color={mart.color.onDark}>
              {t('mart.packLabel', { defaultValue: 'Pack label' })}
            </Text>
          </View>
        ) : null}
        {pages > 1 ? (
          <View style={{ position: 'absolute', bottom: 34, left: 0, right: 0, flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
            {Array.from({ length: pages }, (_, i) => (
              <View key={i} style={{ height: 7, width: i === page ? 20 : 7, borderRadius: 4, backgroundColor: i === page ? mart.color.forest : 'rgba(15,61,42,0.28)' }} />
            ))}
          </View>
        ) : null}
      </View>

      <View style={{ marginTop: -26, backgroundColor: mart.color.ivory, borderTopLeftRadius: mart.radius.sheet, borderTopRightRadius: mart.radius.sheet, paddingHorizontal: theme.spacing.md, paddingTop: theme.spacing.md, paddingBottom: theme.spacing.lg, gap: theme.spacing.sm }}>
        <View style={{ gap: 6 }}>
          <Text variant="caption" color={mart.color.muted}>
            {product.brand ? `${product.brand} · ` : ''}
            {product.category_name}
          </Text>
          <Text variant="h1" color={mart.color.ink}>
            {product.name}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.spacing.xs, flexWrap: 'wrap' }}>
            <Text variant="display" color={mart.color.forest}>
              {rupees(pack.price)}
            </Text>
            {pack.mrp > pack.price ? (
              <Text variant="body" color={mart.color.muted} style={{ textDecorationLine: 'line-through' }}>
                {rupees(pack.mrp)}
              </Text>
            ) : null}
            <SaveChip amount={saving(pack)} />
          </View>
          <Text variant="caption" color={mart.color.muted}>
            {perUnit ? `${t(perUnit.unit === 'kg' ? 'mart.perKg' : 'mart.perLitre', { defaultValue: perUnit.unit === 'kg' ? '{{price}}/kg' : '{{price}}/L', price: rupees(perUnit.amount) })} · ` : ''}
            {t('mart.inclusiveTax', { defaultValue: 'Inclusive of all taxes' })} · {packLabel(pack.label, lang)}
          </Text>
          <Badges badges={product.badges ?? []} />
          {product.crop_codes.length > 0 ? (
            <Text variant="caption" color={mart.color.muted}>
              {t('mart.suitsCrops', { defaultValue: 'For {{crops}}', crops: product.crop_codes.map((c) => cropName(c, lang)).join(', ') })}
            </Text>
          ) : null}
        </View>

        <Text variant="title">{t('mart.packSize', { defaultValue: 'Pack size' })}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
          {product.variants.map((v, i) => {
            const on = i === size;
            const per = perUnitPrice(v);
            return (
              <Pressable
                key={v.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on, disabled: !v.in_stock }}
                disabled={!v.in_stock}
                onPress={() => {
                  setSize(i);
                  setAdded(false);
                  setProblem(null);
                }}
                style={{ minWidth: 112, minHeight: 64, borderRadius: 18, borderWidth: 2, borderColor: on ? mart.color.forest : mart.color.line, backgroundColor: on ? mart.color.mint : mart.color.card, paddingHorizontal: 12, paddingVertical: 8, justifyContent: 'center', opacity: v.in_stock ? 1 : 0.5 }}
              >
                <Text variant="label" weight="bold">
                  {packLabel(v.label, lang)}
                </Text>
                <Text variant="caption" color={mart.color.muted}>
                  {rupees(v.price)}
                  {per ? ` · ${t(per.unit === 'kg' ? 'mart.perKg' : 'mart.perLitre', { defaultValue: per.unit === 'kg' ? '{{price}}/kg' : '{{price}}/L', price: rupees(per.amount) })}` : ''}
                </Text>
                {!v.in_stock || v.stock <= 5 ? (
                  <Text variant="micro" weight="semibold" color={mart.color.goldDeep}>
                    {!v.in_stock ? t('mart.outOfStock', { defaultValue: 'Out of stock' }) : t('mart.onlyLeft', { defaultValue: 'Only {{n}} left', n: v.stock })}
                  </Text>
                ) : null}
              </Pressable>
            );
          })}
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="title">{t('mart.quantity', { defaultValue: 'Quantity' })}</Text>
          <QtyStepper qty={qty} onChange={setQty} />
        </View>

        {calc ? (
          <View style={{ backgroundColor: mart.color.goldSoft, borderRadius: mart.radius.card, padding: theme.spacing.sm, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Calculator size={20} color={mart.color.goldDeep} />
              <Text variant="caption" weight="bold" color={mart.color.goldDeep}>
                {t('mart.forYourAcres', { defaultValue: 'For your {{acres}} acres of {{crop}}', acres: acresNum, crop: t(`crops.${crop}`) })}
              </Text>
            </View>
            <Text variant="title" color={mart.color.ink}>
              {t('mart.doseNeed', { defaultValue: 'About {{amount}}: {{n}} × {{pack}}', amount: formatMeasure(calc.need, lang), n: calc.packs, pack: packLabel(pack.label, lang) })}
            </Text>
            <Text variant="micro" color={mart.color.muted}>
              {t('mart.doseBasis', { defaultValue: 'Based on the dose given on this product. Follow the label.' })}
            </Text>
            {calc.packs <= pack.stock && qty !== calc.packs ? (
              <Pressable accessibilityRole="button" onPress={() => setQty(calc.packs)} style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
                <Text variant="label" weight="bold" color={mart.color.forest2}>
                  {t('mart.useQty', { defaultValue: 'Use {{n}}', n: calc.packs })}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {dose ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, backgroundColor: mart.color.card, borderRadius: mart.radius.card, padding: theme.spacing.sm }}>
            <FlaskConical size={28} color={mart.color.goldDeep} />
            <View style={{ flex: 1 }}>
              <Text variant="caption" color={mart.color.muted}>
                {t('mart.howMuch', { defaultValue: 'How much to use' })}
              </Text>
              <Text variant="title" color={mart.color.ink}>
                {dose.value}
              </Text>
            </View>
          </View>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, backgroundColor: mart.color.card, borderRadius: mart.radius.card, padding: theme.spacing.sm }}>
          <MapPin size={22} color={mart.color.forest2} />
          <View style={{ flex: 1 }}>
            <Text variant="label">{t('mart.deliveryToYou', { defaultValue: 'Delivery to your address' })}</Text>
            <Text variant="caption" color={mart.color.muted}>
              {t('mart.deliveryDays', { defaultValue: 'Arrives in 2 to 3 days' })}
            </Text>
          </View>
        </View>

        {product.licence_number ? (
          <>
            <SectionHeader title={t('mart.checkedApproved', { defaultValue: 'Checked and approved' })} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Proof label={t('mart.licenceNo', { defaultValue: 'Licence no. {{n}}', n: product.licence_number })} />
              {product.marketing_approval_state ? <Proof label={t('mart.marketingApproval', { defaultValue: '{{state}} marketing approval', state })} /> : null}
              {product.has_quality_report ? <Proof label={t('mart.qualityReport', { defaultValue: 'Quality report' })} /> : null}
            </View>
          </>
        ) : product.organic ? (
          <View style={{ backgroundColor: mart.color.goldSoft, borderRadius: mart.radius.tile, padding: theme.spacing.sm }}>
            <Text variant="body" color={mart.color.goldDeep}>
              {t('mart.organicNote', { defaultValue: 'Organic product: no licence needed. Annadata checks it before it is listed.' })}
            </Text>
          </View>
        ) : null}

        <View>
          {product.details.length > 0 ? (
            <Section title={t('mart.details', { defaultValue: 'Details' })} open={openSection === 'details'} onToggle={() => toggle('details')}>
              {product.details.map((d) => (
                <View key={d.label} style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
                  <Text variant="body" color={mart.color.muted} style={{ width: 120 }}>
                    {d.label}
                  </Text>
                  <Text variant="body" style={{ flex: 1 }}>
                    {d.value}
                  </Text>
                </View>
              ))}
            </Section>
          ) : null}
          {product.description ? (
            <Section title={t('mart.about', { defaultValue: 'About this product' })} open={openSection === 'about'} onToggle={() => toggle('about')}>
              <Text variant="body" color={theme.color.text.secondary}>
                {product.description}
              </Text>
            </Section>
          ) : null}
          <Section title={t('mart.returnsHelp', { defaultValue: 'Returns and help' })} open={openSection === 'returns'} onToggle={() => toggle('returns')}>
            <Text variant="body" color={theme.color.text.secondary}>
              {t('mart.returnsText', { defaultValue: 'Return window, help for a damaged pack, and the Annadata helpline.' })}
            </Text>
          </Section>
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => openFeature('Expert')}
          style={({ pressed }) => [
            { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, backgroundColor: mart.color.card, borderRadius: mart.radius.card, padding: theme.spacing.sm, minHeight: 68, opacity: pressed ? 0.9 : 1 },
            mart.shadow.card,
          ]}
        >
          <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: mart.color.goldSoft, alignItems: 'center', justifyContent: 'center' }}>
            <MessageCircleQuestion size={24} color={mart.color.goldDeep} />
          </View>
          <Text variant="label" weight="bold" style={{ flex: 1 }}>
            {t('mart.askExpert', { defaultValue: 'Not sure? Ask an expert' })}
          </Text>
        </Pressable>
      </View>
    </MartScreen>
  );
}

/** One product in full, in the order a farmer decides: picture, price, size, how much, proof, details. */
export function MartProductScreen() {
  const { id } = useRoute<RouteProp<MartStackParamList, 'MartProduct'>>().params;
  const q = useMartQuery(() => getMartProduct(id), [id]);
  return q.data && !q.error ? (
    <ProductBody product={q.data} />
  ) : (
    <MartScreen showBack floatingCart={false}>
      <QueryState q={q}>{() => null}</QueryState>
    </MartScreen>
  );
}
