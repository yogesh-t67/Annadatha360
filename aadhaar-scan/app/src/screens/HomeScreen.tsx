import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, ApiError, errorMessage, isSwitchOff, type RecordSummary } from '../api';
import { can, switchOn, useAuth } from '../auth';
import { Button, ErrorText, QrBadge } from '../components/ui';
import { formatDate } from '../format';
import type { AppScreen } from '../navigation';
import { scanSession } from '../scanSession';
import { colors, font, space, TOUCH } from '../theme';

export function HomeScreen({ navigation }: AppScreen<'Home'>) {
  const { me, logout, refreshMe } = useAuth();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<RecordSummary[]>([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [historyOff, setHistoryOff] = useState<string | null>(null);
  const request = useRef(0);
  const qRef = useRef(q);
  qRef.current = q;

  const canScan = can(me, 'scan') && can(me, 'records.create');
  const scanningOn = switchOn(me, 'scanning');
  const historyAllowed = can(me, 'records.view_own') && (me?.role === 'admin' || switchOn(me, 'staff_history'));

  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <Text style={styles.headerName} numberOfLines={1}>
          {me?.name}
        </Text>
      ),
      headerTitle: '',
      headerRight: () => (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            Alert.alert('Log out?', undefined, [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Log out', style: 'destructive', onPress: () => void logout() },
            ])
          }
          hitSlop={12}
          style={styles.headerBtn}
        >
          <Text style={styles.headerBtnText}>Log out</Text>
        </Pressable>
      ),
    });
  }, [navigation, me?.name, logout]);

  const load = useCallback(
    async (query: string, p: number, mode: 'replace' | 'append' | 'refresh') => {
      if (!historyAllowed) return;
      const id = ++request.current;
      if (mode === 'refresh') setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await api.myRecords(query, p);
        if (id !== request.current) return; // an older search answered late
        setHistoryOff(null);
        setItems((prev) => (mode === 'append' ? [...prev, ...res.items] : res.items));
        setPage(res.page);
        setPages(res.pages);
        setTotal(res.total);
      } catch (e) {
        if (id !== request.current) return;
        if (e instanceof ApiError && e.code === 'staff_history_off') {
          setHistoryOff(e.message);
          setItems([]);
        } else if (!isSwitchOff(e)) {
          setError(errorMessage(e));
        }
      } finally {
        if (id === request.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [historyAllowed],
  );

  // Back on Home: any card that was being scanned is dropped (nothing personal stays around), and the list and
  // the admin's switches are fetched again.
  useFocusEffect(
    useCallback(() => {
      scanSession.clear();
      refreshMe().catch(() => {});
    }, [refreshMe]),
  );

  useFocusEffect(
    useCallback(() => {
      void load(qRef.current, 1, 'replace');
    }, [load]),
  );

  // Search as you type (after a short pause).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => void load(q, 1, 'replace'), 400);
    return () => clearTimeout(t);
  }, [q, load]);

  const startScan = () => {
    scanSession.clear();
    navigation.navigate('Scan', { side: 'front' });
  };

  const header = (
    <View>
      <View style={styles.scanBox}>
        {canScan ? (
          <>
            <Button title="Scan a new card" onPress={startScan} big disabled={!scanningOn} />
            {!scanningOn ? <Text style={styles.note}>Scanning is switched off by the admin for now.</Text> : null}
          </>
        ) : (
          <Text style={styles.note}>Your account can't scan cards. Ask your admin.</Text>
        )}
      </View>

      <Text style={styles.h2}>My scans</Text>
      {historyAllowed && !historyOff ? (
        <>
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Search: name, last 4 digits or full number"
            placeholderTextColor={colors.muted}
            style={styles.search}
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          <ErrorText>{error}</ErrorText>
          {!loading && !error ? (
            <Text style={styles.count}>{total === 1 ? '1 card' : `${total} cards`}</Text>
          ) : null}
        </>
      ) : (
        <Text style={styles.note}>
          {historyOff ?? 'Your past scans are not shown in the app. Ask your admin if you need them.'}
        </Text>
      )}
    </View>
  );

  return (
    <FlatList
      style={{ backgroundColor: colors.bg }}
      contentContainerStyle={styles.list}
      data={historyAllowed && !historyOff ? items : []}
      keyExtractor={(r) => r.id}
      ListHeaderComponent={header}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => navigation.navigate('Record', { id: item.id })}
          style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.surface }]}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {item.name}
            </Text>
            <Text style={styles.number}>{item.masked_number}</Text>
            <Text style={styles.date}>{formatDate(item.created_at)}</Text>
          </View>
          <QrBadge check={item.qr_check} />
        </Pressable>
      )}
      ListEmptyComponent={
        historyAllowed && !historyOff && !loading && !error ? (
          <Text style={styles.empty}>{q.trim() ? 'No scans match this search.' : 'No scans yet.'}</Text>
        ) : null
      }
      ListFooterComponent={loading && !refreshing ? <ActivityIndicator color={colors.primary} style={{ margin: space.lg }} /> : null}
      onEndReachedThreshold={0.3}
      onEndReached={() => {
        if (!loading && page < pages) void load(q, page + 1, 'append');
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          colors={[colors.primary]}
          onRefresh={() => {
            refreshMe().catch(() => {});
            void load(q, 1, 'refresh');
          }}
        />
      }
    />
  );
}

const styles = StyleSheet.create({
  list: { padding: space.lg, paddingBottom: space.xxl },
  headerName: { fontSize: font.body, fontWeight: '700', color: colors.text, maxWidth: 220 },
  headerBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: space.sm },
  headerBtnText: { color: colors.primary, fontWeight: '700', fontSize: font.body },
  scanBox: { marginBottom: space.xl, marginTop: space.sm },
  note: { fontSize: font.label, color: colors.muted, marginTop: space.sm, lineHeight: 21 },
  h2: { fontSize: font.title, fontWeight: '800', color: colors.text, marginBottom: space.md },
  search: {
    minHeight: TOUCH,
    borderWidth: 1.5,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: space.md,
    fontSize: font.body,
    color: colors.text,
    marginBottom: space.md,
  },
  count: { fontSize: font.small, color: colors.muted, marginBottom: space.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    minHeight: 72,
  },
  name: { fontSize: font.body, fontWeight: '700', color: colors.text },
  number: { fontSize: font.label, color: colors.text, marginTop: 2, letterSpacing: 1 },
  date: { fontSize: font.small, color: colors.muted, marginTop: 2 },
  empty: { textAlign: 'center', color: colors.muted, fontSize: font.body, marginTop: space.xl },
});
