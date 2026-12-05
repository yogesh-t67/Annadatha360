import type { NavigatorScreenParams } from '@react-navigation/native';

import type { Farmer } from '../api/types';

export type RootStackParamList = {
  Welcome: undefined;
  /** Mobile number + password (servers with password login; otherwise Login opens VerifyPhone mode 'login'). */
  Login: undefined;
  Language: undefined;
  FarmerProfile: undefined;
  /** Registration with password login: mobile number + new password (in place of VerifyPhone). */
  CreateAccount: undefined;
  /** returnTo 'back': opened from inside the app (e.g. Voice) rather than during onboarding. */
  VerifyPhone: { returnTo?: 'back'; mode?: 'login' } | undefined;
  /** "Is this you?" after the OTP when an admin imported a profile for this phone (farmer.needs_confirmation). */
  ConfirmProfile: { farmer: Farmer; returnTo?: 'back' };
  FarmLocation: undefined;
  CropSelection: undefined;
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
  /** Home → See all: every news item / success story for the farmer's district. */
  News: undefined;
  Stories: undefined;
  /** The active farm's crop guide: every step from sowing to harvest. */
  CropGuide: undefined;
  /** One news item or success story in full. */
  Post: { id: string };
  /** The farmer's own page (header badge): details, address, farms, settings, logout. */
  Profile: undefined;
  ProfilePersonal: undefined;
  ProfileAddress: undefined;
  /** Fertilisers used and problems faced, season by season (profile menu → My crop history). */
  CropHistory: undefined;
  /** One crop-history entry: big photos, its label (fix it with a tap), a spoken note. */
  CropRecordEdit: { recordId: number };
  /** The farmer's seasons (a farm's entries for one crop), each with its Crop Passport. */
  Seasons: undefined;
  /** One season: timeline of entries, safety badges, share, sell, finish. */
  Season: { planId: number };
  /** "Sell this crop": quantity, ready date, price → offers from buyers. */
  SellCrop: { planId: number; cropCode?: string };
  /** The farmer's crop sales and buyers' offers (accept / decline, call after accepting). */
  MySales: undefined;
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

/** AgriMart: its own stack inside the AgriMart tab. */
export type MartStackParamList = {
  MartHome: undefined;
  /** A category, a problem the farmer sees in the field, or a crop. */
  MartList: {
    category?: 'seeds' | 'fertilizers' | 'pesticides' | 'organic' | 'tools' | 'irrigation' | 'feed' | 'all';
    problem?: 'pests' | 'weak' | 'sowing' | 'water';
    crop?: string;
    /** A search the farmer typed. */
    q?: string;
  };
  MartProduct: { id: string };
  MartCart: undefined;
  MartCheckout: undefined;
  MartOrders: undefined;
} & FeatureStackParamList;

export type MainTabParamList = {
  HomeTab: NavigatorScreenParams<HomeStackParamList> | undefined;
  MartTab: NavigatorScreenParams<MartStackParamList> | undefined;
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
  ServicesStackParamList &
  MartStackParamList;
