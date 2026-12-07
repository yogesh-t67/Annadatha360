import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowRight } from 'lucide-react-native';

import { getMartProducts } from '../../api/endpoints';
import type { MartProductOut } from '../../api/types';
import type { AppRouteParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { activeFarm, useFarmStore } from '../../store/farmStore';
import { theme } from '../../theme';
import { Button, Text } from '../../components/primitives';
import { ProductList } from './martUi';

/**
 * Home: AgriMart's best products for the selected farm's crop, sold near the farmer, with "See all" into the shop.
 * Hidden when there are none (or the farmer isn't signed in, or the phone is offline).
 */
export function HomeCropProducts() {
  const { t } = useTranslation();
  const { openProduct } = useAppNavigation();
  const navigation = useNavigation<NativeStackNavigationProp<AppRouteParamList>>();
  const crop = useFarmStore((s) => activeFarm(s).crop);
  const [got, setGot] = useState<{ crop: string; items: MartProductOut[] } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      getMartProducts({ crop, limit: 3 })
        .then((items) => live && setGot({ crop, items }))
        .catch(() => undefined);
      return () => {
        live = false;
      };
    }, [crop]),
  );

  const items = got?.crop === crop ? got.items : [];
  if (items.length === 0) return null;
  const cropLabel = t(`crops.${crop}`, { defaultValue: crop });
  return (
    <View style={{ gap: theme.spacing.sm }}>
      <Text variant="h2" accessibilityRole="header">
        {t('shop.bestFor', { crop: cropLabel })}
      </Text>
      <ProductList items={items} onOpen={openProduct} />
      <Button
        label={t('shop.seeAllFor', { crop: cropLabel })}
        variant="secondary"
        compact
        trailingIcon={ArrowRight}
        onPress={() =>
          navigation.navigate('MartTab', { screen: 'MartList', params: { category: 'all', crop }, initial: false })
        }
      />
    </View>
  );
}
