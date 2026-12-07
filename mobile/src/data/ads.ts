import { HardHat, Package, Tractor, Wrench } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import type { Tint } from '../theme';
import type { BannerAd } from '../components/AdCarousel';
import type { AdOut } from '../api/types';
import { API_BASE_URL } from '../api/config';
import { stockImage } from '../screens/mart/martData';

type T = (key: string, options?: Record<string, unknown>) => string;

export const KIND_LOOK: Record<AdOut['kind'], { icon: LucideIcon; tint: Tint }> = {
  product: { icon: Package, tint: 'leaf' },
  rental: { icon: Tractor, tint: 'sun' },
  service: { icon: Wrench, tint: 'sky' },
  labour: { icon: HardHat, tint: 'clay' },
};

/** Listing photos are served by the API host, outside /api/v1. */
const API_ORIGIN = API_BASE_URL.replace(/\/api\/v\d+$/, '');

/** Full address of a listing photo (paths come relative to the API host). */
export const mediaUri = (path: string) => `${API_ORIGIN}${path}`;

/** Vendors sometimes type their shop name all in small letters ("amrutha fertilizers"); show it capitalised. */
export const shopName = (name: string) =>
  name === name.toLowerCase() ? name.replace(/\b[a-z]/g, (c) => c.toUpperCase()) : name;

export const rupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;

/** A vendor's paid promotion (GET /ads) as a banner: their message or offer, who sells it, the price and pack. */
export function listingBanner(ad: AdOut, t: T, onPress?: () => void): BannerAd {
  const look = KIND_LOOK[ad.kind] ?? KIND_LOOK.product;
  const lead =
    ad.headline ||
    (ad.tag === 'new' ? t('ads.new') : ad.discount_percent ? t('ads.off', { percent: ad.discount_percent }) : null);
  return {
    id: ad.id,
    title: ad.brand ? `${ad.title} · ${ad.brand}` : ad.title,
    body: lead ? `${lead} · ${shopName(ad.vendor_name)}` : shopName(ad.vendor_name),
    cta: `${rupees(ad.price_paise)} / ${ad.unit}`,
    strike: ad.mrp_paise && ad.mrp_paise > ad.price_paise ? rupees(ad.mrp_paise) : undefined,
    icon: look.icon,
    tint: look.tint,
    onPress,
    imageUri: ad.image_url ? mediaUri(ad.image_url) : undefined,
    image: stockImage(ad.title) ?? undefined,
  };
}
