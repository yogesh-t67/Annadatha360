import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronUp, MapPin, ShieldCheck } from 'lucide-react-native';
import { useRoute, type RouteProp } from '@react-navigation/native';

import { theme } from '../../theme';
import type { MartStackParamList } from '../../navigation/types';
import { ScreenContainer } from '../../components/ScreenContainer';
import { Button, Card, Text } from '../../components/primitives';
import { SectionTitle } from '../../components/SectionTitle';
import { discountPercent, firstInStockIndex, productById, rupees } from './martData';
import { useMartStore } from './martStore';
import { DeliveryTag, OrganicTag, ProductPicture, QtyStepper, useMartNav } from './martComponents';

function Proof({ label, action }: { label: string; action?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, backgroundColor: theme.color.surface.brandSoft, borderRadius: theme.radius.sm, padding: theme.spacing.xs }}>
      <ShieldCheck size={18} color={theme.color.surface.brandDeep} />
      <Text variant="caption" style={{ flex: 1 }}>
        {label}
      </Text>
      {action ? (
        <Text variant="caption" weight="bold" color={theme.color.text.link}>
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
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={onToggle} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: theme.spacing.sm }}>
        <Text variant="bodyStrong">{title}</Text>
        <Chevron size={20} color={theme.color.text.muted} />
      </Pressable>
      {open ? <View style={{ paddingBottom: theme.spacing.sm, gap: 6 }}>{children}</View> : null}
    </View>
  );
}

/** One product in full: pictures (with the pack label), price, pack sizes, delivery, proofs, details. */
export function MartProductScreen() {
  const { t } = useTranslation();
  const nav = useMartNav();
  const { id } = useRoute<RouteProp<MartStackParamList, 'MartProduct'>>().params;
  const product = productById(id);
  const add = useMartStore((s) => s.add);
  const [size, setSize] = useState(firstInStockIndex(product));
  const [qty, setQty] = useState(1);
  const [photo, setPhoto] = useState(0);
  const [open, setOpen] = useState<string>('details');
  const [added, setAdded] = useState(false);
  const pack = product.sizes[size];
  const off = discountPercent(pack);
  const state = product.approvalState === 'TG' ? 'Telangana' : 'Andhra Pradesh';
  const toggle = (k: string) => setOpen(open === k ? '' : k);

  const footer = (
    <View style={{ gap: theme.spacing.xs }}>
      {added ? (
        <Pressable accessibilityRole="button" onPress={() => nav.navigate('MartCart')} style={{ backgroundColor: theme.color.status.successBg, borderRadius: theme.radius.sm, padding: theme.spacing.xs, flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="caption" weight="semibold" color={theme.color.status.successText}>
            {t('mart.addedToCart', { defaultValue: 'Added to cart' })}
          </Text>
          <Text variant="caption" weight="bold" color={theme.color.text.link}>
            {t('mart.viewCart', { defaultValue: 'View cart' })}
          </Text>
        </Pressable>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
        <QtyStepper qty={qty} onChange={setQty} />
        <View style={{ flex: 1 }}>
          <Button
            compact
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
            compact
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
      <ProductPicture product={product} />
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
        {['Photo', 'Photo', 'Pack label'].map((label, i) => (
          <Pressable
            key={i}
            accessibilityRole="button"
            accessibilityState={{ selected: photo === i }}
            onPress={() => setPhoto(i)}
            style={{ width: 62, height: 62, borderRadius: theme.radius.sm, borderWidth: 2, borderColor: photo === i ? theme.color.surface.brand : theme.color.border.default, alignItems: 'center', justifyContent: 'center', backgroundColor: i < 2 ? theme.color.tint[product.tint].bg : theme.color.surface.base }}
          >
            <Text variant="micro" weight="semibold" align="center">
              {t(i < 2 ? 'mart.photo' : 'mart.packLabel', { defaultValue: label })}
            </Text>
          </Pressable>
        ))}
      </View>

      <View style={{ gap: 4 }}>
        <Text variant="micro" color={theme.color.text.muted}>
          {product.brand.toUpperCase()}
        </Text>
        <Text variant="h1">{product.name}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: theme.spacing.xs }}>
          <Text variant="h1" color={theme.color.surface.brandDeep}>
            {rupees(pack.price)}
          </Text>
          {off > 0 ? (
            <>
              <Text variant="caption" color={theme.color.text.muted} style={{ textDecorationLine: 'line-through' }}>
                {rupees(pack.mrp)}
              </Text>
              <Text variant="caption" weight="bold" color={theme.color.surface.brandDeep}>
                {t('mart.percentOff', { defaultValue: '{{n}}% off', n: off })}
              </Text>
            </>
          ) : null}
        </View>
        <Text variant="caption" color={theme.color.text.muted}>
          {t('mart.inclusiveTax', { defaultValue: 'Inclusive of all taxes' })} · {pack.label}
        </Text>
        <View style={{ gap: 4, marginTop: 4 }}>
          <DeliveryTag product={product} />
          {product.organic ? <OrganicTag /> : null}
        </View>
      </View>

      <Text variant="bodyStrong">{t('mart.packSize', { defaultValue: 'Pack size' })}</Text>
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
              style={{ minWidth: 100, borderRadius: theme.radius.sm, borderWidth: 1.5, borderColor: on ? theme.color.surface.brand : theme.color.border.default, backgroundColor: on ? theme.color.surface.brandSoft : theme.color.surface.base, padding: theme.spacing.xs, opacity: out ? 0.5 : 1 }}
            >
              <Text variant="label" weight="bold">
                {s.label}
              </Text>
              <Text variant="micro" color={theme.color.text.muted}>
                {rupees(s.price)}
                {out ? ' · ' + t('mart.outOfStock', { defaultValue: 'Out of stock' }) : s.stock <= 5 ? ' · ' + t('mart.onlyLeft', { defaultValue: 'Only {{n}} left', n: s.stock }) : ''}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <MapPin size={20} color={theme.color.surface.brandDeep} />
          <View style={{ flex: 1 }}>
            <Text variant="label">{t('mart.deliverTo', { defaultValue: 'Deliver to Guntur 522001' })}</Text>
            <Text variant="caption" color={theme.color.text.muted}>
              {product.deliveredBy === 'annadata'
                ? t('mart.byAnnadata', { defaultValue: 'Annadata delivers by Sat, 7 Dec' })
                : t('mart.bySeller', { defaultValue: '{{name}} delivers by Mon, 9 Dec', name: product.seller })}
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
        <View style={{ backgroundColor: theme.color.status.warningBg, borderRadius: theme.radius.sm, padding: theme.spacing.xs }}>
          <Text variant="caption" color={theme.color.status.warningText}>
            {t('mart.organicNote', { defaultValue: 'Organic product: no licence needed. Annadata checks it before it is listed.' })}
          </Text>
        </View>
      ) : null}

      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs }}>
          <View style={{ width: 40, height: 40, borderRadius: theme.radius.sm, backgroundColor: theme.color.status.infoBg, alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="label" color={theme.color.status.infoText}>
              {product.deliveredBy === 'annadata' ? 'A' : (product.seller ?? 'V')[0]}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="label">{product.deliveredBy === 'annadata' ? 'Annadata 360' : product.seller}</Text>
            <Text variant="caption" color={theme.color.text.muted}>
              {product.deliveredBy === 'annadata'
                ? t('mart.soldByAnnadata', { defaultValue: 'Sold and delivered by Annadata' })
                : t('mart.approvedVendor', { defaultValue: 'Approved vendor on Annadata' })}
            </Text>
          </View>
        </View>
      </Card>

      <View>
        <Section title={t('mart.details', { defaultValue: 'Details' })} open={open === 'details'} onToggle={() => toggle('details')}>
          {product.details.map(([k, v]) => (
            <View key={k} style={{ flexDirection: 'row', gap: theme.spacing.xs }}>
              <Text variant="caption" color={theme.color.text.muted} style={{ width: 108 }}>
                {k}
              </Text>
              <Text variant="caption" style={{ flex: 1 }}>
                {v}
              </Text>
            </View>
          ))}
        </Section>
        <Section title={t('mart.howToUse', { defaultValue: 'How to use' })} open={open === 'use'} onToggle={() => toggle('use')}>
          <Text variant="caption" color={theme.color.text.secondary}>
            {product.howToUse ?? t('mart.howToUseDefault', { defaultValue: 'Dose, method and safety notes from the label appear here.' })}
          </Text>
        </Section>
        <Section title={t('mart.returnsHelp', { defaultValue: 'Returns and help' })} open={open === 'returns'} onToggle={() => toggle('returns')}>
          <Text variant="caption" color={theme.color.text.secondary}>
            {t('mart.returnsText', { defaultValue: 'Return window, help for a damaged pack, and the Annadata helpline.' })}
          </Text>
        </Section>
      </View>
    </ScreenContainer>
  );
}
