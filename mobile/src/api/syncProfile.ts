import AsyncStorage from '@react-native-async-storage/async-storage';

import i18n from '../i18n';
import { farmName, useFarmStore } from '../store/farmStore';
import type { Farm, FarmProfile } from '../store/farmStore';
import { districtList, getDistrict, STATE_CODE } from '../data/farm';
import type { CropKey, DistrictKey, StageKey } from '../data/farm';
import { ApiError } from './client';
import { createField, deleteField, getFields, updateField, updateMe } from './endpoints';
import { hasSession } from './tokens';
import type { Farmer, GrowthStage, Language } from './types';

/** Server field id saved by app versions with a single farm; adopted by the first farm, then cleared. */
export const FIELD_ID_KEY = 'annadata.api.fieldId';

const STAGE: Record<StageKey, GrowthStage> = {
  sowing: 'sowing',
  growing: 'vegetative',
  flowering: 'flowering',
  harvest: 'maturity',
};

/** A district as the backend knows it: state code + English name (what /farmers/me, /ads and /places take). */
export function serverDistrict(key: DistrictKey): { state: 'AP' | 'TG'; district: string } {
  return { state: STATE_CODE[getDistrict(key)?.state ?? 'ap'], district: i18n.getFixedT('en')(`districts.${key}`) };
}

const simplify = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');

/** Our district key for the backend's English district name ("Kakinada" → 'kakinada'), if we know it. */
export function districtKeyFromServer(name: string | null): DistrictKey | undefined {
  if (!name) return undefined;
  const en = i18n.getFixedT('en');
  const wanted = simplify(name);
  return districtList.find((d) => simplify(en(`districts.${d.key}`)) === wanted || simplify(d.key) === wanted)?.key;
}

/**
 * The server's farmer profile as a local store patch (name, place with LGD codes, crop). Fields the server
 * doesn't have are left out, so the phone keeps what it had. Crop codes the app's crop list doesn't show
 * (e.g. "coconut" from an imported list) are kept as they are: labels come from i18n, images fall back to icons.
 */
export function localProfileFromServer(farmer: Farmer): Partial<Omit<FarmProfile, 'farms' | 'activeFarmId'>> {
  const district = districtKeyFromServer(farmer.location.district);
  const d = district ? getDistrict(district) : undefined;
  return {
    ...(farmer.name?.trim() ? { name: farmer.name.trim(), nameTe: '' } : {}),
    ...(d && district ? { region: d.state, district } : {}),
    mandal: farmer.location.mandal ?? '',
    mandalCode: farmer.mandal_code ?? null,
    village: farmer.location.village ?? '',
    villageCode: farmer.village_code ?? null,
    ...(farmer.primary_crop ? { crop: farmer.primary_crop.code as CropKey } : {}),
  };
}

const STAGE_FROM_SERVER: Partial<Record<GrowthStage, StageKey>> = {
  sowing: 'sowing',
  vegetative: 'growing',
  flowering: 'flowering',
  maturity: 'harvest',
};

/**
 * Logging in to an existing account (new phone, reinstalled app): the server's profile and farms replace whatever
 * this phone had. Farms keep their server ids, so later syncs update them instead of making copies.
 */
export async function restoreFromServer(farmer: Farmer): Promise<void> {
  const fields = await getFields();
  const store = useFarmStore.getState();
  store.update(localProfileFromServer(farmer));
  if (fields.length === 0) return;
  const farms: Farm[] = fields.map((f) => ({
    id: `farm-s${f.id}`,
    name: f.name,
    crop: (f.crop?.code ?? farmer.primary_crop?.code ?? store.crop) as CropKey,
    acres: String(f.acreage),
    stage: (f.growth_stage && STAGE_FROM_SERVER[f.growth_stage]) || 'growing',
    serverId: f.id,
  }));
  useFarmStore.setState({
    farms,
    activeFarmId: farms[0].id,
    crop: farms[0].crop,
    acres: farms[0].acres,
    stage: farms[0].stage,
  });
}

/**
 * Push the profile to the backend: farmer profile + one field per farm.
 * Safe to call again; each field is created once and updated afterwards.
 * District HQ coordinates stand in for the farm location until the app asks for GPS (weather uses them).
 */
export async function syncProfile(profile: FarmProfile, language: string): Promise<void> {
  const d = getDistrict(profile.district);
  const [latitude, longitude] = d?.coords ?? [null, null];

  await updateMe({
    ...(profile.name.trim() ? { name: profile.name.trim() } : {}),
    preferred_language: (language === 'te' ? 'te' : 'en') as Language,
    primary_crop_code: profile.crop,
    location: {
      ...serverDistrict(profile.district),
      mandal: profile.mandal.trim() || null,
      village: profile.village.trim() || null,
      latitude,
      longitude,
    },
  });

  await syncFarms(profile);
}

/**
 * Push only the farms (one field each), leaving the farmer profile on the server as it is. Used after the
 * farmer confirms a profile an admin imported: the server's name/village/crop win over this phone's.
 */
export async function syncFarms(profile: FarmProfile): Promise<void> {
  const d = getDistrict(profile.district);
  const [latitude, longitude] = d?.coords ?? [null, null];
  const en = i18n.getFixedT('en');
  const legacyId = await AsyncStorage.getItem(FIELD_ID_KEY);
  for (const [i, farm] of profile.farms.entries()) {
    const serverId = farm.serverId ?? (i === 0 && legacyId ? Number(legacyId) : undefined);
    await syncFarm({ ...farm, serverId }, farmName(profile.farms, farm, en), latitude, longitude);
  }
  if (legacyId) await AsyncStorage.removeItem(FIELD_ID_KEY);
}

async function syncFarm(farm: Farm, name: string, latitude: number | null, longitude: number | null) {
  const acreage = Number.parseFloat(farm.acres);
  if (!(acreage > 0)) return; // field needs a positive area; skip until the farmer enters one
  const field = {
    name,
    crop_code: farm.crop,
    acreage: Math.round(acreage * 100) / 100,
    growth_stage: STAGE[farm.stage],
    latitude,
    longitude,
  };
  const { setFarmServerId } = useFarmStore.getState();
  if (farm.serverId !== undefined) {
    try {
      await updateField(farm.serverId, field);
      setFarmServerId(farm.id, farm.serverId);
      return;
    } catch (e) {
      // 404: saved id belongs to another account on this phone, or was deleted; create a fresh one.
      if (!(e instanceof ApiError && e.status === 404)) throw e;
    }
  }
  const created = await createField(field);
  setFarmServerId(farm.id, created.id);
}

/** Best effort: keep the backend (AI context, prices, weather) in step after a change. Never blocks. */
export function syncProfileInBackground(language: string): void {
  hasSession()
    .then((signedIn) => (signedIn ? syncProfile(useFarmStore.getState(), language) : undefined))
    .catch((e) => console.warn('Profile sync failed', e));
}

/** Best effort: remove a deleted farm's field on the backend too. */
export async function deleteFarmOnServer(serverId: number | undefined): Promise<void> {
  if (serverId === undefined) return;
  try {
    await deleteField(serverId);
  } catch (e) {
    if (!(e instanceof ApiError && e.status === 404)) throw e;
  }
}
