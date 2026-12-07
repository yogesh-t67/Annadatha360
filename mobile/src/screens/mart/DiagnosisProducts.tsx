import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ShieldAlert, ShoppingBag } from 'lucide-react-native';

import { getAdviceProducts, getDiagnosisProducts } from '../../api/endpoints';
import type { DiagnosisProductsOut, MartProductOut } from '../../api/types';
import { theme } from '../../theme';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Text } from '../../components/primitives';
import { C, ProductList, R } from './martUi';

/** The box of suggested products: a bag icon, what they are for, up to three product rows, a safety line. */
function SuggestedProducts({
  title,
  subtitle,
  safety,
  products,
}: {
  title: string;
  subtitle: string;
  safety: string;
  products: MartProductOut[];
}) {
  const { openProduct } = useAppNavigation();
  return (
    <View style={{ gap: theme.spacing.sm, padding: theme.spacing.md, borderRadius: R.card, backgroundColor: C.surface.base, borderWidth: 1, borderColor: C.border.default }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface.brandSoft }}>
          <ShoppingBag size={22} color={C.surface.brandDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="label" weight="bold">
            {title}
          </Text>
          <Text variant="caption" color={C.text.muted}>
            {subtitle}
          </Text>
        </View>
      </View>
      <ProductList items={products.slice(0, 3)} onOpen={openProduct} />
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs, alignItems: 'flex-start' }}>
        <ShieldAlert size={18} color={C.status.warningText} />
        <Text variant="caption" color={C.text.secondary} style={{ flex: 1 }}>
          {safety}
        </Text>
      </View>
    </View>
  );
}

/** Loads suggestions for `key`; a suggestion, not the answer, so a failure quietly shows nothing. */
function useSuggestions(key: string | null, load: () => Promise<DiagnosisProductsOut>) {
  const [got, setGot] = useState<{ key: string; data: DiagnosisProductsOut } | null>(null);
  useEffect(() => {
    if (key === null) return;
    let live = true;
    load()
      .then((data) => live && setGot({ key, data }))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // `load` is rebuilt every render; `key` says when to load again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return got && got.key === key ? got.data : null; // never the last question's products
}

/**
 * After a photo check: AgriMart products that can help with what was found, for the farmer's crop and district.
 * Shows nothing when the crop is healthy, the problem isn't one a product fixes, or nothing is on sale.
 */
export function DiagnosisProducts({ diagnosisId, problemName }: { diagnosisId: number; problemName: string }) {
  const { t } = useTranslation();
  const data = useSuggestions(String(diagnosisId), () => getDiagnosisProducts(diagnosisId));
  if (!data || data.products.length === 0) return null;
  return (
    <SuggestedProducts
      title={t('shop.helpTitle')}
      subtitle={data.matched ? t('shop.helpMatched', { problem: problemName }) : t(`shop.helpFor.${data.category ?? 'pest'}`)}
      safety={t('shop.helpSafety')}
      products={data.products}
    />
  );
}

/**
 * Under an Ask answer or a crop guide step: the products the advice names ("top-dress with urea" → urea), for the
 * crop, sold near the farmer. A guide step (`topic`) with no product named shows that kind's best for the crop;
 * an answer that names none shows nothing. `text` null: not ready yet (the answer is still coming).
 */
export function AdviceProducts({ text, crop, topic }: { text: string | null; crop?: string | null; topic?: string | null }) {
  const { t } = useTranslation();
  const key = text ? `${topic ?? ''}|${crop ?? ''}|${text}` : null;
  const data = useSuggestions(key, () => getAdviceProducts({ text: (text ?? '').slice(0, 4000), crop, topic }));
  if (!data || data.products.length === 0) return null;
  const subtitle = topic
    ? data.matched
      ? t('shop.guideMatched')
      : t(`shop.guideFor.${topic}`)
    : t('shop.adviceMatched');
  return (
    <SuggestedProducts
      title={t('shop.adviceTitle')}
      subtitle={subtitle}
      safety={t('shop.adviceSafety')}
      products={data.products}
    />
  );
}
