import type { NativeStackScreenProps } from '@react-navigation/native-stack';

import type { Side } from './api';

export type AppStack = {
  Home: undefined;
  Scan: { side: Side; retake?: boolean };
  Review: undefined;
  Done: undefined;
  Record: { id: string };
  Profile: undefined;
  Password: undefined;
};

export type AuthStack = {
  Login: undefined;
  ChangePassword: undefined;
};

export type AppScreen<K extends keyof AppStack> = NativeStackScreenProps<AppStack, K>;
