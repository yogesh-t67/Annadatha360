import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { ShieldAlert, ShoppingBag } from 'lucide-react-native';

import { getDiagnosisProducts } from '../../api/endpoints';
import type { DiagnosisProductsOut } from '../../api/types';
import { theme } from '../../theme';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { Text } from '../../components/primitives';
import { C, ProductList, R } from './martUi';

/**
 * After a photo check: AgriMart products that can help with what was found, for the farmer's crop and district.
 * Shows nothing when the crop is healthy, the problem isn't one a product fixes, or nothing is on sale.
 */
export function DiagnosisProducts({ diagnosisId, problemName }: { diagnosisId: number; problemName: string }) {
  const { t } = useTranslation();
  const { openProduct } = useAppNavigation();
  const [got, setGot] = useState<{ id: number; data: DiagnosisProductsOut } | null>(null);

  useEffect(() => {
    let live = true;
    getDiagnosisProducts(diagnosisId)
      .then((data) => live && setGot({ id: diagnosisId, data }))
      .catch(() => undefined); // a suggestion, not the answer: quietly left out when it fails
    return () => {
      live = false;
    };
  }, [diagnosisId]);

  const data = got?.id === diagnosisId ? got.data : null; // never the last photo's products
  if (!data || data.products.length === 0) return null;
  return (
    <View style={{ gap: theme.spacing.sm, padding: theme.spacing.md, borderRadius: R.card, backgroundColor: C.surface.base, borderWidth: 1, borderColor: C.border.default }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.surface.brandSoft }}>
          <ShoppingBag size={22} color={C.surface.brandDeep} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="label" weight="bold">
            {t('shop.helpTitle')}
          </Text>
          <Text variant="caption" color={C.text.muted}>
            {data.matched ? t('shop.helpMatched', { problem: problemName }) : t(`shop.helpFor.${data.category ?? 'pest'}`)}
          </Text>
        </View>
      </View>
      <ProductList items={data.products.slice(0, 3)} onOpen={openProduct} />
      <View style={{ flexDirection: 'row', gap: theme.spacing.xs, alignItems: 'flex-start' }}>
        <ShieldAlert size={18} color={C.status.warningText} />
        <Text variant="caption" color={C.text.secondary} style={{ flex: 1 }}>
          {t('shop.helpSafety')}
        </Text>
      </View>
    </View>
  );
}
