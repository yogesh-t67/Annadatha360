import * as Haptics from 'expo-haptics';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { useEffect, useState } from 'react';
import { BackHandler, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RecordView } from '../components/RecordView';
import { FadeIn, SuccessTick } from '../components/premium';
import { Button, Centered } from '../components/ui';
import type { AppScreen } from '../navigation';
import { scanSession } from '../scanSession';
import { colors, font, space } from '../theme';

export function DoneScreen({ navigation }: AppScreen<'Done'>) {
  usePreventScreenCapture('done');
  const [record] = useState(() => scanSession.get().saved);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    scanSession.clear(); // the saved card lives in this screen only now
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      navigation.popToTop();
      return true;
    });
    return () => sub.remove();
  }, [navigation]);

  const again = () => {
    scanSession.start();
    navigation.reset({ index: 1, routes: [{ name: 'Home' }, { name: 'Scan', params: { side: 'front' } }] });
  };

  if (!record) {
    return (
      <Centered>
        <Button title="Back to home" onPress={() => navigation.popToTop()} style={{ alignSelf: 'stretch' }} />
      </Centered>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      <ScrollView contentContainerStyle={[styles.wrap, { paddingTop: insets.top + space.lg }]}>
        <View style={styles.head}>
          <SuccessTick size={96} />
          <FadeIn delay={450} style={{ alignItems: 'center' }}>
            <Text style={styles.title}>Card saved</Text>
            <Text style={styles.sub}>Stored securely. Only you and the admin can see it.</Text>
          </FadeIn>
        </View>
        <RecordView record={record} delay={600} />
      </ScrollView>
      <View style={[styles.bar, { paddingBottom: insets.bottom + space.md }]}>
        <Button title="Scan next card" onPress={again} big />
        <Button title="Home" kind="plain" onPress={() => navigation.popToTop()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: space.xl },
  head: { alignItems: 'center', marginBottom: space.lg },
  title: { fontSize: font.big, fontWeight: '800', color: colors.text },
  sub: { fontSize: font.label, color: colors.muted, marginTop: 4, textAlign: 'center' },
  bar: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.xs, backgroundColor: colors.bg, borderTopWidth: 1, borderTopColor: colors.border },
});
