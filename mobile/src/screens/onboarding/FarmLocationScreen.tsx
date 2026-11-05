import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRight, MapPin } from 'lucide-react-native';

import { Button, FieldError, TextField } from '../../components/primitives';
import { ScreenContainer } from '../../components/ScreenContainer';
import { ScreenTitle, StepProgress } from '../../components/Blocks';
import { SelectField } from '../../components/SelectField';
import { StatePicker } from '../../components/StatePicker';
import { DistrictKey, districtsOf, getDistrict, RegionKey } from '../../data/farm';
import { useFarmStore } from '../../store/farmStore';
import { useAppNavigation } from '../../navigation/useAppNavigation';
import { getMandals, getVillages } from '../../api/endpoints';
import { serverDistrict } from '../../api/syncProfile';
import type { PlaceOut } from '../../api/types';

const DEFAULT_DISTRICT: Record<RegionKey, DistrictKey> = { ap: 'guntur', ts: 'warangal' };

/** Last option of the mandal and village lists: the farmer types the name instead. */
const NOT_LISTED = 'not-listed';

const NO_PLACE = { mandal: '', mandalCode: null, village: '', villageCode: null };

/** null while loading; [] when the list can't be had (offline, or a district too new to be in the directory). */
function usePlaces(load: (() => Promise<PlaceOut[]>) | null, key: string): PlaceOut[] | null {
  const [places, setPlaces] = useState<{ key: string; list: PlaceOut[] } | null>(null);
  useEffect(() => {
    if (!load) return;
    let active = true;
    load()
      .catch(() => [])
      .then((list) => active && setPlaces({ key, list }));
    return () => {
      active = false;
    };
    // `load` is rebuilt every render; `key` says when it asks for something different.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!load) return [];
  return places?.key === key ? places.list : null;
}

export function FarmLocationScreen() {
  const { t, i18n } = useTranslation();
  const { navigation } = useAppNavigation();
  const region = useFarmStore((s) => s.region);
  const district = useFarmStore((s) => s.district);
  const mandal = useFarmStore((s) => s.mandal);
  const mandalCode = useFarmStore((s) => s.mandalCode);
  const village = useFarmStore((s) => s.village);
  const villageCode = useFarmStore((s) => s.villageCode);
  const update = useFarmStore((s) => s.update);

  // Typing instead of picking: the farmer chose "not in the list", or came back to a name they typed before.
  const [typeMandal, setTypeMandal] = useState(mandalCode === null && mandal !== '');
  const [typeVillage, setTypeVillage] = useState(villageCode === null && village !== '');

  const { state, district: districtName } = serverDistrict(district);
  const mandals = usePlaces(() => getMandals(state, districtName), district);
  const villages = usePlaces(mandalCode === null ? null : () => getVillages(mandalCode), String(mandalCode));

  const en = i18n.getFixedT('en');
  const districtOptions = districtsOf(region)
    .map((d) => ({ value: d.key as DistrictKey, label: t(`districts.${d.key}`), keywords: en(`districts.${d.key}`) }))
    .sort((a, b) => a.label.localeCompare(b.label));

  const placeOptions = (list: PlaceOut[]) => [
    ...list.map((p) => ({
      value: String(p.code),
      label: (i18n.language === 'te' && p.name_te) || p.name,
      keywords: `${p.name} ${p.name_te ?? ''}`,
    })),
    { value: NOT_LISTED, label: t('farmLocation.notListed') },
  ];

  const chooseDistrict = (patch: { region?: RegionKey; district?: DistrictKey }) => {
    update({ ...patch, ...NO_PLACE });
    setTypeMandal(false);
    setTypeVillage(false);
  };

  const chooseState = (r: RegionKey) => {
    // Keep the district inside the chosen state.
    if (getDistrict(district)?.state !== r) chooseDistrict({ region: r, district: DEFAULT_DISTRICT[r] });
    else update({ region: r });
  };

  const chooseMandal = (code: string) => {
    setTypeVillage(false);
    if (code === NOT_LISTED) {
      setTypeMandal(true);
      update(NO_PLACE);
      return;
    }
    const m = mandals?.find((p) => String(p.code) === code);
    if (m) update({ mandal: m.name, mandalCode: m.code, village: '', villageCode: null });
  };

  const chooseVillage = (code: string) => {
    if (code === NOT_LISTED) {
      setTypeVillage(true);
      update({ village: '', villageCode: null });
      return;
    }
    const v = villages?.find((p) => String(p.code) === code);
    if (v) update({ village: v.name, villageCode: v.code });
  };

  const mandalTyped = typeMandal || (mandals !== null && mandals.length === 0);
  const villageTyped = mandalTyped || typeVillage || (mandalCode !== null && villages?.length === 0);
  const loading = t('farmLocation.loading');

  /** Errors show only after the farmer taps Next. */
  const [tried, setTried] = useState(false);
  const mandalError = tried && !mandal.trim() ? t('farmLocation.mandalNeeded') : null;
  const villageError = tried && !village.trim() ? t('farmLocation.villageNeeded') : null;

  function next() {
    setTried(true);
    if (!mandal.trim() || !village.trim()) return;
    navigation.navigate('CropSelection');
  }

  return (
    <ScreenContainer showBack>
      <StepProgress step={3} />
      <ScreenTitle icon={MapPin}>{t('farmLocation.title')}</ScreenTitle>

      <StatePicker label={t('farmLocation.state')} value={region} onChange={chooseState} />

      <SelectField
        key={region}
        label={t('farmLocation.district')}
        required
        value={district}
        options={districtOptions}
        onChange={(v) => chooseDistrict({ district: v })}
        searchable
        searchPlaceholder={t('farmLocation.searchDistrict')}
        noResultsText={t('farmLocation.noDistrict')}
      />

      {mandalTyped ? (
        <TextField
          label={t('farmLocation.mandal')}
          required
          error={mandalError}
          value={mandal}
          onChangeText={(v) => update({ mandal: v, mandalCode: null })}
        />
      ) : (
        <SelectField
          key={`mandal-${district}`}
          label={t('farmLocation.mandal')}
          required
          error={mandalError}
          value={mandals && mandalCode !== null ? String(mandalCode) : null}
          options={mandals ? placeOptions(mandals) : []}
          onChange={chooseMandal}
          placeholder={mandals ? t('farmLocation.chooseMandal') : loading}
          searchable
          searchPlaceholder={t('farmLocation.searchMandal')}
          noResultsText={mandals ? t('farmLocation.noPlace') : loading}
        />
      )}

      {villageTyped ? (
        <TextField
          label={t('farmLocation.village')}
          required
          error={villageError}
          value={village}
          onChangeText={(v) => update({ village: v, villageCode: null })}
        />
      ) : (
        <SelectField
          key={`village-${mandalCode}`}
          label={t('farmLocation.village')}
          required
          error={villageError}
          value={villages && villageCode !== null ? String(villageCode) : null}
          options={villages ? placeOptions(villages) : []}
          onChange={chooseVillage}
          placeholder={
            mandalCode === null ? t('farmLocation.mandalFirst') : villages ? t('farmLocation.chooseVillage') : loading
          }
          searchable
          searchPlaceholder={t('farmLocation.searchVillage')}
          noResultsText={
            mandalCode === null ? t('farmLocation.mandalFirst') : villages ? t('farmLocation.noPlace') : loading
          }
        />
      )}

      <Button label={t('common.next')} trailingIcon={ArrowRight} onPress={next} />
      <FieldError error={mandalError || villageError ? t('common.fixAbove') : null} />
    </ScreenContainer>
  );
}
