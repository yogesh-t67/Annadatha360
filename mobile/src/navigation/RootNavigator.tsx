import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

import { WelcomeScreen } from '../screens/onboarding/WelcomeScreen';
import { LanguageScreen } from '../screens/onboarding/LanguageScreen';
import { FarmerProfileScreen } from '../screens/onboarding/FarmerProfileScreen';
import { LoginScreen } from '../screens/onboarding/LoginScreen';
import { CreateAccountScreen } from '../screens/onboarding/CreateAccountScreen';
import { VerifyPhoneScreen } from '../screens/onboarding/VerifyPhoneScreen';
import { ConfirmProfileScreen } from '../screens/onboarding/ConfirmProfileScreen';
import { FarmLocationScreen } from '../screens/onboarding/FarmLocationScreen';
import { CropSelectionScreen } from '../screens/onboarding/CropSelectionScreen';
import { IdScanTestScreen } from '../screens/admin/IdScanTestScreen';
import { MainTabs } from './MainTabs';
import { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator({ onboarded }: { onboarded: boolean }) {
  return (
    <Stack.Navigator initialRouteName={onboarded ? 'Main' : 'Welcome'} screenOptions={{ headerShown: false }}>
      <Stack.Screen name="Welcome" component={WelcomeScreen} />
      <Stack.Screen name="Login" component={LoginScreen} />
      <Stack.Screen name="Language" component={LanguageScreen} />
      <Stack.Screen name="FarmerProfile" component={FarmerProfileScreen} />
      <Stack.Screen name="CreateAccount" component={CreateAccountScreen} />
      <Stack.Screen name="VerifyPhone" component={VerifyPhoneScreen} />
      <Stack.Screen name="ConfirmProfile" component={ConfirmProfileScreen} options={{ gestureEnabled: false }} />
      <Stack.Screen name="FarmLocation" component={FarmLocationScreen} />
      <Stack.Screen name="CropSelection" component={CropSelectionScreen} />
      <Stack.Screen name="Main" component={MainTabs} />
      {__DEV__ ? <Stack.Screen name="IdScanTest" component={IdScanTestScreen} /> : null}
    </Stack.Navigator>
  );
}
