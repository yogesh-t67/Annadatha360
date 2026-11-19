import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AuthProvider, useAuth } from './src/auth';
import { Centered } from './src/components/ui';
import type { AppStack, AuthStack } from './src/navigation';
import { ChangePasswordScreen } from './src/screens/ChangePasswordScreen';
import { DoneScreen } from './src/screens/DoneScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { RecordScreen } from './src/screens/RecordScreen';
import { ReviewScreen } from './src/screens/ReviewScreen';
import { ScanScreen } from './src/screens/ScanScreen';
import { SwitchedOffScreen } from './src/screens/SwitchedOffScreen';
import { colors } from './src/theme';

const Auth = createNativeStackNavigator<AuthStack>();
const Main = createNativeStackNavigator<AppStack>();

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.bg, card: colors.bg, text: colors.text, primary: colors.primary },
};

const headerOptions = {
  headerTintColor: colors.primary,
  headerTitleStyle: { color: colors.text, fontWeight: '700' as const },
  headerShadowVisible: true,
};

function Root() {
  const { ready, switchOff } = useAuth();

  if (!ready) {
    return (
      <Centered>
        <ActivityIndicator size="large" color={colors.primary} />
      </Centered>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Screens />
      {/* A feature switched off by the admin: a calm full-screen message over whatever was open (kept underneath). */}
      {switchOff ? (
        <View style={StyleSheet.absoluteFill}>
          <SwitchedOffScreen error={switchOff} />
        </View>
      ) : null}
    </View>
  );
}

function Screens() {
  const { me } = useAuth();

  if (!me || me.must_change_password) {
    return (
      <Auth.Navigator screenOptions={headerOptions}>
        {!me ? (
          <Auth.Screen name="Login" component={LoginScreen} options={{ headerShown: false }} />
        ) : (
          <Auth.Screen name="ChangePassword" component={ChangePasswordScreen} options={{ title: 'Set a new password' }} />
        )}
      </Auth.Navigator>
    );
  }

  return (
    <Main.Navigator screenOptions={headerOptions}>
      <Main.Screen name="Home" component={HomeScreen} options={{ headerShown: false }} />
      <Main.Screen name="Scan" component={ScanScreen} options={{ headerShown: false, animation: 'fade' }} />
      <Main.Screen name="Review" component={ReviewScreen} options={{ title: 'Check the details' }} />
      <Main.Screen name="Done" component={DoneScreen} options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }} />
      <Main.Screen name="Record" component={RecordScreen} options={{ title: 'Saved card' }} />
      <Main.Screen name="Profile" component={ProfileScreen} options={{ title: 'My profile' }} />
      <Main.Screen name="Password" component={ChangePasswordScreen} options={{ title: 'Change password' }} />
    </Main.Navigator>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NavigationContainer theme={theme}>
          <StatusBar style="dark" />
          <Root />
        </NavigationContainer>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
