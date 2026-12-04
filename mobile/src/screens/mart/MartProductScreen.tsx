import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, FlaskConical, MapPin, MessageCircleQuestion, ShieldCheck } from 'lucide-react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Card, Text } from '../../components/primitives';
import { SectionTitle } from '../../components/SectionTitle';
import { cropName, firstInStockIndex, packLabel, productById, rupees, saving, text } from './martData';
import { useMartStore } from './martStore';
import { ApprovedTag, OrganicTag, ProductImage, QtyStepper, SaveChip, useLang, useMartNav } from './martComponents';

function Proof({ label, action }: { label: string; action?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, backgroundColor: theme.color.surface.brandSoft, borderRadius: theme.radius.md, padding: theme.spacing.sm, minHeight: 48 }}>
      <ShieldCheck size={22} color={theme.color.surface.brandDeep} />
      <Text variant="body" style={{ flex: 1 }}>
        {label}
      </Text>
      {action ? (
        <Text variant="label" weight="bold" color={theme.color.text.link}>
          {action}
        </Text>
      ) : null}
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

/** One product in full, in the order a farmer decides: picture, price, how much to use, size, proof, details. */
export function MartProductScreen() {
  const { t } = useTranslation();
  const lang = useLang();
  const nav = useMartNav();
  const { open: openFeature } = useAppNavigation();
  const { id } = useRoute<RouteProp<MartStackParamList, 'MartProduct'>>().params;
  const product = productById(id);
  const copy = text(product, lang);
  const add = useMartStore((s) => s.add);
  const [size, setSize] = useState(firstInStockIndex(product));
  const [qty, setQty] = useState(1);
  const [openSection, setOpenSection] = useState<string>('details');
  const [added, setAdded] = useState(false);
  const pack = product.sizes[size];
  const state = product.approvalState === 'TG' ? t('mart.telangana', { defaultValue: 'Telangana' }) : t('mart.andhra', { defaultValue: 'Andhra Pradesh' });
  const toggle = (k: string) => setOpenSection(openSection === k ? '' : k);

  const footer = (
    <View style={{ gap: theme.spacing.xs }}>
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
          <Button
            variant="secondary"
            label={t('mart.addToCart', { defaultValue: 'Add to cart' })}
            disabled={pack.stock === 0}
            onPress={() => {
              add(product.id, size, qty);
              setAdded(true);
            }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={t('mart.buyNow', { defaultValue: 'Buy now' })}
            disabled={pack.stock === 0}
            onPress={() => {
              add(product.id, size, qty);
              nav.navigate('MartCheckout');
            }}
          />
        </View>
      </View>
    </View>
  );

  return (
    <ScreenContainer showBack footer={footer}>
      <ProductImage product={product} radius={theme.radius.xl} />

      <View style={{ gap: 6 }}>
        <Text variant="caption" color={theme.color.text.muted}>
          {product.brand} · {cropName(product.crop, lang)}
        </Text>
        <Text variant="h1">{copy.name}</Text>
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
      </View>

      {copy.dose ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, backgroundColor: theme.color.status.warningBg, borderRadius: theme.radius.lg, padding: theme.spacing.sm }}>
          <FlaskConical size={28} color={theme.color.status.warningText} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" color={theme.color.status.warningText}>
              {t('mart.howMuch', { defaultValue: 'How much to use' })}
            </Text>
            <Text variant="title" color={theme.color.status.warningText}>
              {copy.dose}
            </Text>
          </View>
        </View>
      ) : null}

      <Text variant="title">{t('mart.packSize', { defaultValue: 'Pack size' })}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs }}>
        {product.sizes.map((s, i) => {
          const out = s.stock === 0;
          const on = i === size;
          return (
            <Pressable
              key={s.label}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: out }}
              disabled={out}
              onPress={() => setSize(i)}
              style={{ minWidth: 108, minHeight: 56, borderRadius: theme.radius.md, borderWidth: 2, borderColor: on ? theme.color.surface.brand : theme.color.border.default, backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base, padding: theme.spacing.xs, justifyContent: 'center', opacity: out ? 0.5 : 1 }}
            >
              <Text variant="label" weight="bold">
                {packLabel(s.label, lang)}
              </Text>
              <Text variant="caption" color={theme.color.text.muted}>
                {rupees(s.price)}
                {out ? ' · ' + t('mart.outOfStock', { defaultValue: 'Out of stock' }) : s.stock <= 5 ? ' · ' + t('mart.onlyLeft', { defaultValue: 'Only {{n}} left', n: s.stock }) : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <MapPin size={22} color={theme.color.surface.brandDeep} />
          <View style={{ flex: 1 }}>
            <Text variant="label">{t('mart.deliverTo', { defaultValue: 'Delivery to Guntur 522001' })}</Text>
            <Text variant="caption" color={theme.color.text.muted}>
              {t('mart.deliveryDays', { defaultValue: 'Arrives in 2 to 3 days' })}
            </Text>
          </View>
        </View>
      </Card>

      {product.licenceNumber ? (
        <>
          <SectionTitle>{t('mart.checkedApproved', { defaultValue: 'Checked and approved' })}</SectionTitle>
          <View style={{ gap: theme.spacing.xs }}>
            <Proof label={t('mart.licenceNo', { defaultValue: 'Licence no. {{n}}', n: product.licenceNumber })} />
            <Proof label={t('mart.marketingApproval', { defaultValue: '{{state}} marketing approval', state })} action={t('mart.view', { defaultValue: 'View' })} />
            <Proof label={t('mart.qualityReport', { defaultValue: 'Quality report' })} action={t('mart.view', { defaultValue: 'View' })} />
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
        <Section title={t('mart.details', { defaultValue: 'Details' })} open={openSection === 'details'} onToggle={() => toggle('details')}>
          {copy.details.map(([k, v]) => (
            <View key={k} style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
              <Text variant="body" color={theme.color.text.muted} style={{ width: 120 }}>
                {k}
              </Text>
              <Text variant="body" style={{ flex: 1 }}>
                {v}
              </Text>
            </View>
          ))}
        </Section>
        <Section title={t('mart.howToUse', { defaultValue: 'How to use' })} open={openSection === 'use'} onToggle={() => toggle('use')}>
          <Text variant="body" color={theme.color.text.secondary}>
            {copy.howToUse ?? t('mart.howToUseDefault', { defaultValue: 'Dose, method and safety notes from the label appear here.' })}
          </Text>
        </Section>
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
