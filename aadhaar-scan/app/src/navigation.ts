import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import type { Side } from './api';

export type AppStack = {
  Home: undefined;
  Scan: { side: Side; retake?: boolean };
  Review: undefined;
  Consent: { form: import('./screens/ReviewScreen').ReviewForm };
  Done: undefined;
  Record: { id: string };
};

export type AuthStack = {
  Login: undefined;
  ChangePassword: undefined;
};

export type AppScreen<K extends keyof AppStack> = NativeStackScreenProps<AppStack, K>;
