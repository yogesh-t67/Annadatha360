import { Bug, Droplets, Image as ImageIcon, Package, SprayCan, Sprout, Wheat } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import type { CropRecordKind, RecordKind } from '../../api/types';

/** What the farmer can log, in the order of a season. */
export const RECORD_KINDS: RecordKind[] = ['sowing', 'fertilizer', 'pesticide', 'disease', 'irrigation', 'harvest'];

export const KIND_ICON: Record<CropRecordKind, LucideIcon> = {
  sowing: Sprout,
  fertilizer: Package,
  pesticide: SprayCan,
  disease: Bug,
  irrigation: Droplets,
  harvest: Wheat,
  photo: ImageIcon,
};
