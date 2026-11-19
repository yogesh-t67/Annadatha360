import { usePreventScreenCapture } from 'expo-screen-capture';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet } from 'react-native';

import { api, errorMessage, isSwitchOff, type RecordOut } from '../api';
import { Button, Centered, ErrorText } from '../components/ui';
import { RecordView } from '../components/RecordView';
import type { AppScreen } from '../navigation';
import { colors, space } from '../theme';

export function RecordScreen({ route, navigation }: AppScreen<'Record'>) {
  usePreventScreenCapture('record');
  const [record, setRecord] = useState<RecordOut | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRecord(await api.record(route.params.id));
    } catch (e) {
      if (isSwitchOff(e)) navigation.goBack();
      else setError(errorMessage(e));
    }
  }, [route.params.id, navigation]);

  useEffect(() => {
    void load();
    return () => setRecord(null);
  }, [load]);

  if (error) {
    return (
      <Centered>
        <ErrorText>{error}</ErrorText>
        <Button title="Try again" onPress={() => void load()} style={{ alignSelf: 'stretch' }} />
        <Button title="Back" kind="plain" onPress={() => navigation.goBack()} style={{ alignSelf: 'stretch', marginTop: space.md }} />
      </Centered>
    );
  }

  if (!record) {
    return (
      <Centered>
        <ActivityIndicator size="large" color={colors.primary} />
      </Centered>
    );
  }

  return (
    <ScrollView style={{ backgroundColor: colors.page }} contentContainerStyle={styles.wrap}>
      <RecordView record={record} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: space.xxl, backgroundColor: colors.page },
});
