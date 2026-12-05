import React from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Home, Mic, ShoppingBag, Sprout, Wrench } from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';

import { resolveFontFamily, theme } from '../theme';
import { HomeScreen } from '../screens/main/HomeScreen';
import { VoiceAssistantScreen } from '../screens/main/VoiceAssistantScreen';
import { MyFarmScreen } from '../screens/main/MyFarmScreen';
import { FarmEditScreen } from '../screens/main/FarmEditScreen';
import { ServicesScreen } from '../screens/main/ServicesScreen';
import { MartHomeScreen } from '../screens/mart/MartHomeScreen';
import { MartListScreen } from '../screens/mart/MartListScreen';
import { MartProductScreen } from '../screens/mart/MartProductScreen';
import { MartCartScreen } from '../screens/mart/MartCartScreen';
import { MartCheckoutScreen } from '../screens/mart/MartCheckoutScreen';
import { MartOrdersScreen } from '../screens/mart/MartOrdersScreen';
import { CropDiagnosisScreen } from '../screens/features/CropDiagnosisScreen';
import { WeatherScreen } from '../screens/features/WeatherScreen';
import { IrrigationScreen } from '../screens/features/IrrigationScreen';
import { MarketPricesScreen } from '../screens/features/MarketPricesScreen';
import { GovernmentSchemesScreen } from '../screens/features/GovernmentSchemesScreen';
import { ExpertHelpScreen } from '../screens/features/ExpertHelpScreen';
import { AlertsScreen } from '../screens/features/AlertsScreen';
import { SettingsScreen } from '../screens/features/SettingsScreen';
import { AdDetailScreen } from '../screens/features/AdDetailScreen';
import { NewsScreen, StoriesScreen } from '../screens/features/PostsScreen';
import { PostDetailScreen } from '../screens/features/PostDetailScreen';
import { CropGuideScreen } from '../screens/guide/CropGuideScreen';
import { ProfileScreen } from '../screens/profile/ProfileScreen';
import { ProfilePersonalScreen } from '../screens/profile/ProfilePersonalScreen';
import { ProfileAddressScreen } from '../screens/profile/ProfileAddressScreen';
import { CropHistoryScreen } from '../screens/history/CropHistoryScreen';
import { CropRecordEditScreen } from '../screens/history/CropRecordEditScreen';
import { useSnapUploader } from '../screens/history/useCropSnap';
import { SeasonsScreen } from '../screens/passport/SeasonsScreen';
import { SeasonDetailScreen } from '../screens/passport/SeasonDetailScreen';
import { SellCropScreen } from '../screens/passport/SellCropScreen';
import { MySalesScreen } from '../screens/passport/MySalesScreen';
import {
  AskStackParamList,
  FarmStackParamList,
  FeatureStackParamList,
  HomeStackParamList,
  MainTabParamList,
  MartStackParamList,
  ServicesStackParamList,
} from './types';

const Tab = createBottomTabNavigator<MainTabParamList>();
const HomeStack = createNativeStackNavigator<HomeStackParamList>();
const AskStack = createNativeStackNavigator<AskStackParamList>();
const FarmStack = createNativeStackNavigator<FarmStackParamList>();
const ServicesStack = createNativeStackNavigator<ServicesStackParamList>();
const MartStack = createNativeStackNavigator<MartStackParamList>();

const featureScreens: { name: keyof FeatureStackParamList; component: React.ComponentType }[] = [
  { name: 'Diagnosis', component: CropDiagnosisScreen },
  { name: 'Weather', component: WeatherScreen },
  { name: 'Irrigation', component: IrrigationScreen },
  { name: 'Market', component: MarketPricesScreen },
  { name: 'Schemes', component: GovernmentSchemesScreen },
  { name: 'Expert', component: ExpertHelpScreen },
  { name: 'Alerts', component: AlertsScreen },
  { name: 'Settings', component: SettingsScreen },
  { name: 'AdDetail', component: AdDetailScreen as React.ComponentType },
  { name: 'CropGuide', component: CropGuideScreen },
  { name: 'News', component: NewsScreen },
  { name: 'Stories', component: StoriesScreen },
  { name: 'Post', component: PostDetailScreen as React.ComponentType },
  { name: 'Profile', component: ProfileScreen },
  { name: 'ProfilePersonal', component: ProfilePersonalScreen },
  { name: 'ProfileAddress', component: ProfileAddressScreen },
  { name: 'CropHistory', component: CropHistoryScreen },
  { name: 'CropRecordEdit', component: CropRecordEditScreen as React.ComponentType },
  { name: 'Seasons', component: SeasonsScreen },
  { name: 'Season', component: SeasonDetailScreen as React.ComponentType },
  { name: 'SellCrop', component: SellCropScreen as React.ComponentType },
  { name: 'MySales', component: MySalesScreen },
];

type AnyStack = ReturnType<typeof createNativeStackNavigator<FeatureStackParamList>>;

function featureRoutes(StackNav: AnyStack) {
  return featureScreens.map((s) => <StackNav.Screen key={s.name} name={s.name} component={s.component} />);
}

const stackOptions = { headerShown: false, contentStyle: { backgroundColor: theme.color.surface.canvas } };

function HomeStackNavigator() {
  return (
    <HomeStack.Navigator screenOptions={stackOptions}>
      <HomeStack.Screen name="Home" component={HomeScreen} />
      {featureRoutes(HomeStack as unknown as AnyStack)}
    </HomeStack.Navigator>
  );
}

function AskStackNavigator() {
  return (
    <AskStack.Navigator screenOptions={stackOptions}>
      <AskStack.Screen name="Voice" component={VoiceAssistantScreen} />
      {featureRoutes(AskStack as unknown as AnyStack)}
    </AskStack.Navigator>
  );
}

function FarmStackNavigator() {
  return (
    <FarmStack.Navigator screenOptions={stackOptions}>
      <FarmStack.Screen name="MyFarm" component={MyFarmScreen} />
      <FarmStack.Screen name="FarmEdit" component={FarmEditScreen} />
      {featureRoutes(FarmStack as unknown as AnyStack)}
    </FarmStack.Navigator>
  );
}

function ServicesStackNavigator() {
  return (
    <ServicesStack.Navigator screenOptions={stackOptions}>
      <ServicesStack.Screen name="Services" component={ServicesScreen} />
      {featureRoutes(ServicesStack as unknown as AnyStack)}
    </ServicesStack.Navigator>
  );
}

function MartStackNavigator() {
  return (
    <MartStack.Navigator screenOptions={stackOptions}>
      <MartStack.Screen name="MartHome" component={MartHomeScreen} />
      <MartStack.Screen name="MartList" component={MartListScreen as React.ComponentType} />
      <MartStack.Screen name="MartProduct" component={MartProductScreen as React.ComponentType} />
      <MartStack.Screen name="MartCart" component={MartCartScreen} />
      <MartStack.Screen name="MartCheckout" component={MartCheckoutScreen} />
      <MartStack.Screen name="MartOrders" component={MartOrdersScreen} />
      {featureRoutes(MartStack as unknown as AnyStack)}
    </MartStack.Navigator>
  );
}

function TabIcon({ icon: Icon, focused }: { icon: LucideIcon; focused: boolean }) {
  return (
    <View
      style={{
        width: 60,
        height: 34,
        borderRadius: theme.radius.full,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: focused ? theme.color.surface.brandMid : 'transparent',
      }}
    >
      <Icon size={theme.iconSize.row} color={focused ? theme.color.surface.brandDeep : theme.color.text.muted} strokeWidth={2.25} />
    </View>
  );
}

const tabs: { name: keyof MainTabParamList; component: React.ComponentType; icon: LucideIcon; label: string }[] = [
  { name: 'HomeTab', component: HomeStackNavigator, icon: Home, label: 'nav.home' },
  { name: 'MartTab', component: MartStackNavigator, icon: ShoppingBag, label: 'nav.mart' },
  { name: 'AskTab', component: AskStackNavigator, icon: Mic, label: 'nav.ask' },
  { name: 'FarmTab', component: FarmStackNavigator, icon: Sprout, label: 'nav.farm' },
  { name: 'ServicesTab', component: ServicesStackNavigator, icon: Wrench, label: 'nav.services' },
];

export function MainTabs() {
  const { t, i18n } = useTranslation();
  useSnapUploader(); // crop photos taken without signal upload by themselves
  const insets = useSafeAreaInsets();
  const { fontScale } = useWindowDimensions();
  // The bar needs a set height, so it grows by however much the label line grows with the farmer's text size.
  const labelGrowth = Math.max(0, Math.ceil(theme.typography.caption.lineHeight * (fontScale - 1)));

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        // Leaving a tab returns it to its main page, so "Explore Services" or tapping a tab always opens
        // that tab's start screen instead of whatever feature page was open there before.
        popToTopOnBlur: true,
        tabBarActiveTintColor: theme.color.surface.brandDeep,
        tabBarInactiveTintColor: theme.color.text.muted,
        tabBarStyle: {
          // Taller bar with bigger labels: the tabs are the farmer's main way around the app.
          height: 72 + labelGrowth + insets.bottom,
          paddingTop: theme.spacing.xs,
          paddingBottom: insets.bottom + theme.spacing.xs,
          borderTopColor: theme.color.border.default,
          backgroundColor: theme.color.surface.base,
        },
        tabBarLabelStyle: {
          fontFamily: resolveFontFamily(i18n.language, 'semibold'),
          fontSize: theme.typography.caption.fontSize,
          marginTop: theme.spacing.xxs,
        },
      }}
    >
      {tabs.map((tab) => (
        <Tab.Screen
          key={tab.name}
          name={tab.name}
          component={tab.component}
          options={{
            title: t(tab.label),
            tabBarIcon: ({ focused }) => <TabIcon icon={tab.icon} focused={focused} />,
          }}
        />
      ))}
    </Tab.Navigator>
  );
}
