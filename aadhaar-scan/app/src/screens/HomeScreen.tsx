import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api, ApiError, errorMessage, isSwitchOff, type MyStats, type RecordSummary } from '../api';
import { can, switchOn, useAuth } from '../auth';
import { Avatar, FadeIn, Icon, ScanOrb } from '../components/premium';
import { formatDateTime } from '../format';
import type { AppScreen } from '../navigation';
import { scanSession } from '../scanSession';
import { colors, font, radius, shadow, space } from '../theme';

const LOGO = require('../../assets/logo.jpg');
const RECENT = 5;

function greeting(): string {
  const h = new Date(Date.now() + 5.5 * 3600 * 1000).getUTCHours(); // India time
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export function HomeScreen({ navigation }: AppScreen<'Home'>) {
  const { me, refreshMe } = useAuth();
  const [stats, setStats] = useState<MyStats | null>(null);
  const [recent, setRecent] = useState<RecordSummary[] | null>(null);
  const [historyOff, setHistoryOff] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const canScan = can(me, 'scan') && can(me, 'records.create');
  const scanningOn = switchOn(me, 'scanning');
  const historyAllowed = can(me, 'records.view_own') && (me?.role === 'admin' || switchOn(me, 'staff_history'));

  const load = useCallback(async () => {
    setError(null);
    const [s, r] = await Promise.allSettled([
      api.myStats(),
      historyAllowed ? api.myRecords('', 1) : Promise.resolve(null),
    ]);
    if (s.status === 'fulfilled') setStats(s.value);
    if (r.status === 'fulfilled') {
      setHistoryOff(null);
      setRecent(r.value ? r.value.items.slice(0, RECENT) : null);
    } else if (r.reason instanceof ApiError && r.reason.code === 'staff_history_off') {
      setHistoryOff(r.reason.message);
      setRecent(null);
    } else if (!isSwitchOff(r.reason)) {
      setError(errorMessage(r.reason));
    }
  }, [historyAllowed]);

  // Back on Home: any card being scanned is dropped (nothing personal stays around); numbers and switches refresh.
  useFocusEffect(
    useCallback(() => {
      scanSession.clear();
      refreshMe().catch(() => {});
      void load();
    }, [refreshMe, load]),
  );

  const refresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([refreshMe(), load()]);
    setRefreshing(false);
  };

  const startScan = () => {
    scanSession.start();
    navigation.navigate('Scan', { side: 'front' });
  };

  const scanBlocked = !canScan
    ? "Your account can't scan cards. Ask your admin."
    : !scanningOn
      ? 'Scanning is switched off by the admin for now.'
      : null;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.wrap}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primary]} tintColor={colors.primary} />}
      >
        {/* Top bar */}
        <FadeIn style={styles.top}>
          <Image source={LOGO} style={styles.logo} />
          <View style={{ flex: 1 }}>
            <Text style={styles.hello}>{greeting()}</Text>
            <Text style={styles.name} numberOfLines={1}>
              {me?.name}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="My profile" onPress={() => navigation.navigate('Profile')} hitSlop={10}>
            <Avatar name={me?.name} size={44} />
          </Pressable>
        </FadeIn>

        {/* The one action */}
        <FadeIn delay={80} style={styles.center}>
          <ScanOrb onPress={startScan} disabled={!!scanBlocked} />
          <Text style={styles.cta}>{scanBlocked ? 'Scanning unavailable' : 'Tap to scan a card'}</Text>
          <Text style={styles.ctaSub}>{scanBlocked ?? 'Front, then back. The details fill in by themselves.'}</Text>
        </FadeIn>

        {/* Numbers, in one quiet strip */}
        <FadeIn delay={160} style={styles.strip}>
          <Stat label="Today" value={stats?.today} />
          <View style={styles.divider} />
          <Stat label="This week" value={stats?.week} />
          <View style={styles.divider} />
          <Stat label="All time" value={stats?.total} />
        </FadeIn>

        {/* Recent scans */}
        <FadeIn delay={240}>
          <View style={styles.listHead}>
            <Text style={styles.listTitle}>Recent</Text>
            {historyAllowed && !historyOff && recent && recent.length > 0 ? (
              <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Profile')} hitSlop={10} style={styles.seeAll}>
                <Text style={styles.seeAllText}>See all</Text>
                <Icon name="chevron-forward" size={16} color={colors.primary} />
              </Pressable>
            ) : null}
          </View>

          {!historyAllowed || historyOff ? (
            <Text style={styles.note}>{historyOff ?? 'Your past scans are not shown in the app.'}</Text>
          ) : error ? (
            <Text style={styles.error}>{error}</Text>
          ) : recent === null ? null : recent.length === 0 ? (
            <Text style={styles.note}>No scans yet. Your cards will appear here.</Text>
          ) : (
            <View style={styles.list}>
              {recent.map((r, i) => (
                <ScanRow key={r.id} item={r} last={i === recent.length - 1} onPress={() => navigation.navigate('Record', { id: r.id })} />
              ))}
            </View>
          )}
        </FadeIn>
      </ScrollView>
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: number | undefined }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value ?? '–'}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function ScanRow({ item, onPress, last }: { item: RecordSummary; onPress: () => void; last?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, last && { borderBottomWidth: 0 }, pressed && { backgroundColor: colors.surface }]}
    >
      <Avatar name={item.name} size={40} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.rowNumber}>{item.masked_number}</Text>
      </View>
      <Text style={styles.rowDate}>{formatDateTime(item.created_at).split(', ')[0]}</Text>
      <Icon name="chevron-forward" size={16} color={colors.faint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  wrap: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.xxl },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  logo: { width: 40, height: 40, borderRadius: 20 },
  hello: { fontSize: font.small, color: colors.faint, fontWeight: '600' },
  name: { fontSize: font.body + 1, fontWeight: '800', color: colors.text },
  center: { alignItems: 'center', marginTop: space.xl, marginBottom: space.lg },
  cta: { fontSize: font.title, fontWeight: '800', color: colors.text, marginTop: -space.sm },
  ctaSub: { fontSize: font.label, color: colors.muted, marginTop: 6, textAlign: 'center', maxWidth: 280, lineHeight: 21 },
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: '#E6ECE8',
    paddingVertical: space.lg,
    marginBottom: space.xxl,
    ...shadow.card,
  },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: font.big, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 12, fontWeight: '700', color: colors.faint, textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 2 },
  divider: { width: 1, height: 34, backgroundColor: '#E6ECE8' },
  listHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.sm },
  listTitle: { fontSize: font.body, fontWeight: '800', color: colors.text },
  seeAll: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  seeAllText: { color: colors.primary, fontWeight: '700', fontSize: font.label },
  list: { borderTopWidth: 1, borderTopColor: '#EEF2EF' },
  note: { fontSize: font.label, color: colors.faint, paddingVertical: space.lg, textAlign: 'center' },
  error: { fontSize: font.label, color: colors.red, fontWeight: '600', paddingVertical: space.md },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2EF',
    minHeight: 64,
  },
  rowName: { fontSize: font.body, fontWeight: '700', color: colors.text },
  rowNumber: { fontSize: 13, color: colors.faint, marginTop: 2, letterSpacing: 1 },
  rowDate: { fontSize: 13, color: colors.faint, fontWeight: '600' },
});
