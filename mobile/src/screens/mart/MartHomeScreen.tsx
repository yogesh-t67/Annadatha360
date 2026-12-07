import React, { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Camera, CalendarCheck, ChevronRight, MessageCircleQuestion, ShieldCheck } from 'lucide-react-native';

import { getCropGuide, getMartProducts } from '../../api/endpoints';
import type { CropGuideOut, GuideStep } from '../../api/types';
import type { MartStackParamList } from '../../navigation/types';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { useFarmStore } from '../../store/farmStore';
import { Button, Text } from '../../components/primitives';
import { NEEDS } from './martData';
import { QueryState, useMartQuery } from './martHooks';
import { C, Chip, ChipRow, GAP, LinkRow, MartScreen, MartTopBar, NeedTile, ProductList, R, SearchBox, Section, useMartNav } from './martUi';

type Category = MartStackParamList['MartList']['category'];

/** How many products the front page lists before "See all". */
const SHOWN = 6;

/**
 * AgriMart's front page. It works like the agri shop in town: say your crop, say what you need, get the few right
 * products. No banners, no sideways rows, no two sizes of anything. Top to bottom, one step at a time:
 *   1. AgriMart, with My orders and Cart always at the top right
 *   2. search
 *   3. "Shopping for": the farmer's own crops, one selected
 *   4. what that crop needs this week (from the crop guide, when known)
 *   5. "What do you need?": six same-size picture tiles, then "crop has a problem? check a photo"
 *   6. the best products for the selected crop as same-size rows with Add, then "See all"
 *   7. ask an expert
 */
export function MartHomeScreen() {
  const { t } = useTranslation();
  const nav = useMartNav();
  const { open } = useAppNavigation();
  const farms = useFarmStore((s) => s.farms);
  const activeCrop = useFarmStore((s) => s.crop);
  const myCrops = Array.from(new Set<string>([activeCrop, ...farms.map((f) => f.crop)].filter(Boolean)));
  const [crop, setCrop] = useState<string | null>(myCrops[0] ?? null);

  // Products for the chosen crop; when nothing is listed for it yet, the shop's best sellers instead.
  const list = useMartQuery(async () => {
    const forCrop = crop ? await getMartProducts({ crop, sort: 'relevance', limit: SHOWN }) : [];
    if (forCrop.length > 0) return { forCrop: true, items: forCrop };
    return { forCrop: false, items: await getMartProducts({ sort: 'best_selling', limit: SHOWN }) };
  }, [crop]);

  const cropLabel = crop ? t(`crops.${crop}`, { defaultValue: crop }) : '';
  const pairs: (typeof NEEDS)[number][][] = [];
  for (let i = 0; i < NEEDS.length; i += 2) pairs.push(NEEDS.slice(i, i + 2));
  const goNeed = (category: Category) => nav.navigate('MartList', crop ? { category, crop } : { category });

  return (
    <MartScreen>
      <MartTopBar title={t('shop.title')} hint={t('shop.subtitle')} />
      <SearchBox />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 2 }}>
        <ShieldCheck size={16} color={C.surface.brandDeep} />
        <Text variant="caption" color={C.surface.brandDeep} style={{ flex: 1 }}>
          {t('shop.trustLine')}
        </Text>
      </View>

      {myCrops.length > 0 ? (
        <>
          <Section title={t('shop.shoppingFor')} />
          <ChipRow>
            {myCrops.map((c) => (
              <Chip key={c} label={t(`crops.${c}`, { defaultValue: c })} on={c === crop} onPress={() => setCrop(c)} />
            ))}
          </ChipRow>
        </>
      ) : null}
      <ThisWeek crop={crop} />

      <Section title={t('shop.whatNeed')} />
      {pairs.map(([a, b]) => (
        <View key={a.id} style={{ flexDirection: 'row', gap: GAP }}>
          <NeedTile image={a.image} label={t(`shop.need.${a.id}`)} onPress={() => goNeed(a.id)} />
          {b ? <NeedTile image={b.image} label={t(`shop.need.${b.id}`)} onPress={() => goNeed(b.id)} /> : <View style={{ flex: 1 }} />}
        </View>
      ))}
      <LinkRow icon={Camera} tint="sky" title={t('shop.checkPhoto')} hint={t('shop.checkPhotoHint')} onPress={() => open('Diagnosis')} />

      <QueryState q={list}>
        {(r) => (
          <>
            <Section title={r.forCrop ? t('shop.bestFor', { crop: cropLabel }) : t('shop.popular')} hint={r.forCrop ? t('shop.bestForHint') : undefined} />
            {r.items.length === 0 ? (
              <Text variant="body" color={C.text.muted}>
                {t('shop.nothingYet')}
              </Text>
            ) : (
              <>
                <ProductList items={r.items} />
                <Button
                  label={r.forCrop ? t('shop.seeAllFor', { crop: cropLabel }) : t('shop.seeAllProducts')}
                  variant="secondary"
                  onPress={() => nav.navigate('MartList', r.forCrop && crop ? { category: 'all', crop } : { category: 'all' })}
                />
              </>
            )}
          </>
        )}
      </QueryState>

      <LinkRow icon={MessageCircleQuestion} tint="sun" title={t('shop.askExpert')} hint={t('shop.askExpertHint')} onPress={() => open('Expert')} />
    </MartScreen>
  );
}

const TOPIC_CATEGORY: Partial<Record<GuideStep['topic'], Category>> = {
  fertilizer: 'fertilizers',
  pest: 'pesticides',
  irrigation: 'irrigation',
};

/**
 * "Day 45 · this week: top-dress urea  [Shop for this]", from the farmer's crop guide for the selected crop.
 * Shown only when the guide has a step for now; a guest or a farm without a sowing date sees nothing.
 */
function ThisWeek({ crop }: { crop: string | null }) {
  const { t } = useTranslation();
  const nav = useMartNav();
  const { open } = useAppNavigation();
  const [guides, setGuides] = useState<CropGuideOut[] | null>(null);
  useEffect(() => {
    let live = true;
    getCropGuide()
      .then((g) => live && setGuides(g))
      .catch(() => undefined); // no guide → no strip
    return () => {
      live = false;
    };
  }, []);
  const guide = guides?.find((g) => (!crop || g.crop?.code === crop) && g.steps.some((s) => s.state === 'now'));
  const step = guide?.steps.find((s) => s.state === 'now');
  if (!guide || !step) return null;
  const category = TOPIC_CATEGORY[step.topic];
  return (
    <View style={{ borderRadius: R.card, backgroundColor: C.surface.brandSoft, borderWidth: 1, borderColor: C.surface.brandMid, padding: GAP, gap: GAP }}>
      <Pressable accessibilityRole="button" onPress={() => open('CropGuide')} style={{ flexDirection: 'row', alignItems: 'center', gap: GAP }}>
        <CalendarCheck size={24} color={C.surface.brandDeep} />
        <View style={{ flex: 1 }}>
          <Text variant="caption" color={C.surface.brandDeep}>
            {guide.day !== null ? t('shop.thisWeekDay', { day: guide.day }) : t('shop.thisWeek')}
          </Text>
          <Text variant="bodyStrong" numberOfLines={2}>
            {step.title}
          </Text>
        </View>
        <ChevronRight size={20} color={C.surface.brandDeep} />
      </Pressable>
      {category ? (
        <Button label={t('shop.shopForThis')} compact onPress={() => nav.navigate('MartList', guide.crop ? { category, crop: guide.crop.code } : { category })} />
      ) : null}
    </View>
  );
}
