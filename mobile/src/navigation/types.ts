import type { NavigatorScreenParams } from '@react-navigation/native';

export type RootStackParamList = {
  Welcome: undefined;
  Language: undefined;
  FarmerProfile: undefined;
  /** returnTo 'back': opened from inside the app (e.g. Voice) rather than during onboarding. */
  VerifyPhone: { returnTo?: 'back' } | undefined;
  FarmLocation: undefined;
  CropSelection: undefined;
  /** Development builds only: admin Aadhaar/PAN scanning test (screens/admin). */
  IdScanTest: undefined;
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
};

/** Feature screens that open on top of whichever tab the farmer is in, keeping the bottom bar visible. */
export type FeatureStackParamList = {
  Diagnosis: undefined;
  Weather: undefined;
  Irrigation: undefined;
  Market: undefined;
  Schemes: undefined;
  Expert: undefined;
  Alerts: undefined;
  Settings: undefined;
  /** A tapped banner ad: the product and the seller's contact details. `id` is the promotion. */
  AdDetail: { id: string };
  /** The farmer's own page (header badge): details, address, farms, settings, logout. */
  Profile: undefined;
  ProfilePersonal: undefined;
  ProfileAddress: undefined;
  /** Fertilisers used and problems faced, season by season (profile menu → My crop history). */
  CropHistory: undefined;
  /** Add to the crop history: photo, crop, disease/fertiliser, notes. */
  CropAdd: undefined;
  /** One crop-history entry: big photos, its label (fix it with a tap), a spoken note. */
  CropRecordEdit: { recordId: number };
};
/** Feature screens that open without parameters (what `open()` and the Services list can go to). */
export type FeatureScreen = {
  [K in keyof FeatureStackParamList]: undefined extends FeatureStackParamList[K] ? K : never;
}[keyof FeatureStackParamList];

export type HomeStackParamList = { Home: undefined } & FeatureStackParamList;
/** `listen`: a fresh timestamp asks the Voice screen to start recording immediately (tap on Home's avatar). */
export type AskStackParamList = { Voice: { question?: string; listen?: number } | undefined } & FeatureStackParamList;
/** FarmEdit: `farmId` edits that farm; without it, adds a new farm. */
export type FarmStackParamList = { MyFarm: undefined; FarmEdit: { farmId?: string } | undefined } & FeatureStackParamList;
export type ServicesStackParamList = { Services: undefined } & FeatureStackParamList;

export type MainTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList> | undefined;
  AskTab: NavigatorScreenParams<AskStackParamList> | undefined;
  FarmTab: NavigatorScreenParams<FarmStackParamList> | undefined;
  ServicesTab: NavigatorScreenParams<ServicesStackParamList> | undefined;
};

/** Every route name in the app; navigate() bubbles up to whichever navigator owns the route. */
export type AppRouteParamList = RootStackParamList &
  MainTabParamList &
  HomeStackParamList &
  AskStackParamList &
  FarmStackParamList &
  ServicesStackParamList;
