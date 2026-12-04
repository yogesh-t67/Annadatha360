import React, { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, FlaskConical, MapPin, MessageCircleQuestion, ShieldCheck } from 'lucide-react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { getMartProduct } from '../../api/endpoints';
import { errorMessageKey } from '../../api/errorMessage';
import type { MartProductOut } from '../../api/types';
import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Card, Text } from '../../components/primitives';
import { SectionTitle } from '../../components/SectionTitle';
import { cropName, firstInStockIndex, packLabel, rupees, saving } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { useMartStore } from './martStore';
import { ApprovedTag, OrganicTag, ProductImage, QtyStepper, SaveChip, useLang, useMartNav } from './martComponents';

function Proof({ label }: { label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, backgroundColor: theme.color.surface.brandSoft, borderRadius: theme.radius.md, padding: theme.spacing.sm, minHeight: 48 }}>
      <ShieldCheck size={22} color={theme.color.surface.brandDeep} />
      <Text variant="body" style={{ flex: 1 }}>
        {label}
      </Text>
    </View>
  );
}

function Section({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: React.ReactNode }) {
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: theme.color.border.default }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 52 }}>
        <Text variant="title">{title}</Text>
        <Chevron size={22} color={theme.color.text.muted} />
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
  const { open: openFeature } = useAppNavigation();
  const add = useMartStore((s) => s.add);
  const [size, setSize] = useState(firstInStockIndex(product));
  const [qty, setQty] = useState(1);
  const [photo, setPhoto] = useState(0);
  const [openSection, setOpenSection] = useState<string>('details');
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const pack = product.variants[size];
  const state = product.marketing_approval_state === 'TG' ? t('mart.telangana', { defaultValue: 'Telangana' }) : t('mart.andhra', { defaultValue: 'Andhra Pradesh' });
  const dose = product.details.find((d) => DOSE.test(d.label));
  const toggle = (k: string) => setOpenSection(openSection === k ? '' : k);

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
        <Text variant="body" color={theme.color.status.dangerText}>
          {problem}
        </Text>
      ) : null}
      {added ? (
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('MartCart')} style={{ backgroundColor: theme.color.status.successBg, borderRadius: theme.radius.md, padding: theme.spacing.sm, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="label" weight="bold" color={theme.color.status.successText}>
            {t('mart.addedToCart', { defaultValue: 'Added to cart' })}
          </Text>
          <Text variant="label" weight="bold" color={theme.color.text.link}>
            {t('mart.viewCart', { defaultValue: 'View cart' })}
          </Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <QtyStepper qty={qty} onChange={setQty} />
        <View style={{ flex: 1 }}>
          <Button variant="secondary" label={t('mart.addToCart', { defaultValue: 'Add to cart' })} disabled={!pack.in_stock || product.enquiry_only} loading={busy} onPress={() => addToCart(false)} />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={t('mart.buyNow', { defaultValue: 'Buy now' })} disabled={!pack.in_stock || product.enquiry_only} loading={busy} onPress={() => addToCart(true)} />
        </View>
      </View>
    </View>
  );

  return (
    <ScreenContainer showBack footer={footer}>
      <ProductImage product={product} index={photo} radius={theme.radius.xl} />
      {product.images.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: theme.spacing.xs }}>
          {product.images.map((img, i) => (
            <Pressable
              key={img}
              accessibilityRole="button"
              accessibilityLabel={img === product.label_image ? t('mart.packLabel', { defaultValue: 'Pack label' }) : t('mart.photo', { defaultValue: 'Photo' })}
              accessibilityState={{ selected: photo === i }}
              onPress={() => setPhoto(i)}
              style={{ borderRadius: theme.radius.sm, borderWidth: 2, borderColor: photo === i ? theme.color.surface.brand : theme.color.border.default, overflow: 'hidden' }}
            >
              <ProductImage product={product} index={i} size={62} radius={0} />
              {img === product.label_image ? (
                <View style={{ position: 'absolute', bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 1 }}>
                  <Text variant="micro" color={theme.color.text.inverse} align="center">
                    {t('mart.packLabel', { defaultValue: 'Pack label' })}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <View style={{ gap: 6 }}>
        <Text variant="caption" color={theme.color.text.muted}>
          {product.brand ? `${product.brand} · ` : ''}
          {product.category_name}
        </Text>
        <Text variant="h1">{product.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.spacing.xs }}>
          <Text variant="h1" color={theme.color.surface.brandDeep}>
            {rupees(pack.price)}
          </Text>
          {pack.mrp > pack.price ? (
            <Text variant="body" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
              {rupees(pack.mrp)}
            </Text>
          ) : null}
        </View>
        <SaveChip amount={saving(pack)} />
        <Text variant="caption" color={theme.color.text.muted}>
          {t('mart.inclusiveTax', { defaultValue: 'Inclusive of all taxes' })} · {packLabel(pack.label, lang)}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <ApprovedTag product={product} />
          {product.organic ? <OrganicTag /> : null}
        </View>
        {product.crop_codes.length > 0 ? (
          <Text variant="caption" color={theme.color.text.muted}>
            {t('mart.suitsCrops', { defaultValue: 'For {{crops}}', crops: product.crop_codes.map((c) => cropName(c, lang)).join(', ') })}
          </Text>
        ) : null}
      </View>

      {dose ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, backgroundColor: theme.color.status.warningBg, borderRadius: theme.radius.lg, padding: theme.spacing.sm }}>
          <FlaskConical size={28} color={theme.color.status.warningText} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" color={theme.color.status.warningText}>
              {t('mart.howMuch', { defaultValue: 'How much to use' })}
            </Text>
            <Text variant="title" color={theme.color.status.warningText}>
              {dose.value}
            </Text>
          </View>
        </View>
      ) : null}

      <Text variant="title">{t('mart.packSize', { defaultValue: 'Pack size' })}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
        {product.variants.map((v, i) => {
          const on = i === size;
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
              style={{ minWidth: 108, minHeight: 56, borderRadius: theme.radius.md, borderWidth: 2, borderColor: on ? theme.color.surface.brand : theme.color.border.default, backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base, padding: theme.spacing.xs, justifyContent: 'center', opacity: v.in_stock ? 1 : 0.5 }}
            >
              <Text variant="label" weight="bold">
                {packLabel(v.label, lang)}
              </Text>
              <Text variant="caption" color={theme.color.text.muted}>
                {rupees(v.price)}
                {!v.in_stock ? ' · ' + t('mart.outOfStock', { defaultValue: 'Out of stock' }) : v.stock <= 5 ? ' · ' + t('mart.onlyLeft', { defaultValue: 'Only {{n}} left', n: v.stock }) : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <MapPin size={22} color={theme.color.surface.brandDeep} />
          <View style={{ flex: 1 }}>
            <Text variant="label">{t('mart.deliveryToYou', { defaultValue: 'Delivery to your address' })}</Text>
            <Text variant="caption" color={theme.color.text.muted}>
              {t('mart.deliveryDays', { defaultValue: 'Arrives in 2 to 3 days' })}
            </Text>
          </View>
        </View>
      </Card>

      {product.licence_number ? (
        <>
          <SectionTitle>{t('mart.checkedApproved', { defaultValue: 'Checked and approved' })}</SectionTitle>
          <View style={{ gap: theme.spacing.xs }}>
            <Proof label={t('mart.licenceNo', { defaultValue: 'Licence no. {{n}}', n: product.licence_number })} />
            {product.marketing_approval_state ? <Proof label={t('mart.marketingApproval', { defaultValue: '{{state}} marketing approval', state })} /> : null}
            {product.has_quality_report ? <Proof label={t('mart.qualityReport', { defaultValue: 'Quality report' })} /> : null}
          </View>
        </>
      ) : product.organic ? (
        <View style={{ backgroundColor: theme.color.status.warningBg, borderRadius: theme.radius.md, padding: theme.spacing.sm }}>
          <Text variant="body" color={theme.color.status.warningText}>
            {t('mart.organicNote', { defaultValue: 'Organic product: no licence needed. Annadata checks it before it is listed.' })}
          </Text>
        </View>
      ) : null}

      <View>
        {product.details.length > 0 ? (
          <Section title={t('mart.details', { defaultValue: 'Details' })} open={openSection === 'details'} onToggle={() => toggle('details')}>
            {product.details.map((d) => (
              <View key={d.label} style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
                <Text variant="body" color={theme.color.text.muted} style={{ width: 120 }}>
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
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, backgroundColor: theme.color.status.infoBg, borderRadius: theme.radius.lg, padding: theme.spacing.sm, minHeight: 64, opacity: pressed ? 0.85 : 1 })}
      >
        <MessageCircleQuestion size={28} color={theme.color.status.infoText} />
        <Text variant="label" weight="bold" color={theme.color.status.infoText} style={{ flex: 1 }}>
          {t('mart.askExpert', { defaultValue: 'Not sure? Ask an expert' })}
        </Text>
      </Pressable>
    </ScreenContainer>
  );
}

/** One product in full, in the order a farmer decides: picture, price, how much to use, size, proof, details. */
export function MartProductScreen() {
  const { id } = useRoute<RouteProp<MartStackParamList, 'MartProduct'>>().params;
  const q = useMartQuery(() => getMartProduct(id), [id]);
  return q.data && !q.error ? (
    <ProductBody product={q.data} />
  ) : (
    <ScreenContainer showBack>
      <QueryState q={q}>{() => null}</QueryState>
    </ScreenContainer>
  );
}
