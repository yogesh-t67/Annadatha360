import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useFocusEffect } from '@react-navigation/native';

import { getAds } from '../api/endpoints';
import { serverDistrict } from '../api/syncProfile';
import type { AdOut } from '../api/types';
import { listingBanner } from '../data/ads';
import { useFarmStore } from '../store/farmStore';
import { useAppNavigation } from '../navigation/useAppNavigation';
import type { BannerAd } from './AdCarousel';

/**
 * Vendors' paid promotions in the farmer's district (matched on district only), split by where they paid to show:
 * `top` is the carousel at the top, `feed` the cards at the bottom of Home. Only paid ads: when nobody paid (or the
 * phone is offline) both are empty and no ad cards show. Refreshed each time the screen shows.
 */
export function useBannerAds(): { top: BannerAd[]; feed: BannerAd[] } {
  const { t, i18n } = useTranslation();
  const district = useFarmStore((s) => s.district);
  const [ads, setAds] = useState<AdOut[]>([]);
  const { openAd } = useAppNavigation();
  // Tapping an ad opens its page: the product in full and the seller's phone and address.
  const banner = (ad: AdOut) => listingBanner(ad, t, () => openAd(ad.id));

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const { state, district: name } = serverDistrict(district);
      // No login needed: ads match the district only, so a farmer who hasn't signed in sees them too.
      getAds(state, name)
        .then((list) => active && setAds(list))
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [district, i18n.language]), // titles come back in the new language
  );

  return {
    top: ads.filter((ad) => ad.placements.includes('top_banner')).map(banner),
    feed: ads.filter((ad) => ad.placements.includes('home_feed')).map(banner),
  };
}
