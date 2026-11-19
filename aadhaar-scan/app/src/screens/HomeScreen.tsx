import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useState } from 'react';
import { Image, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { api, ApiError, errorMessage, isSwitchOff, type MyStats, type RecordSummary } from '../api';
import { can, switchOn, useAuth } from '../auth';
import { Avatar, CardArt, FadeIn, Icon, PressScale, SectionCard, StatTile } from '../components/premium';
import { formatDateTime } from '../format';
import type { AppScreen } from '../navigation';
import { scanSession } from '../scanSession';
import { colors, font, gradients, radius, shadow, space } from '../theme';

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
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primary]} tintColor={colors.primary} />}
      >
        {/* Top bar */}
        <FadeIn style={styles.top}>
          <Image source={LOGO} style={styles.logo} />
          <View style={{ flex: 1 }}>
            <Text style={styles.hello}>{greeting()},</Text>
            <Text style={styles.name} numberOfLines={1}>
              {me?.name}
            </Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="My profile" onPress={() => navigation.navigate('Profile')} hitSlop={10}>
            <Avatar name={me?.name} size={46} />
          </Pressable>
        </FadeIn>

        {/* The one big action */}
        <FadeIn delay={80}>
          <PressScale onPress={startScan} disabled={!!scanBlocked} accessibilityLabel="Scan a new card">
            <LinearGradient colors={gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.hero}>
              <View style={styles.heroGlow} />
              <View style={{ flex: 1, gap: space.sm }}>
                <View style={styles.heroChip}>
                  <Icon name="scan" size={14} color={colors.mint} />
                  <Text style={styles.heroChipText}>AADHAAR SCAN</Text>
                </View>
                <Text style={styles.heroTitle}>Scan a new card</Text>
                <Text style={styles.heroSub}>Front, then back. The details fill in by themselves.</Text>
                <View style={styles.heroBtn}>
                  <Text style={styles.heroBtnText}>Start</Text>
                  <Icon name="arrow-forward" size={18} color={colors.primaryDark} />
                </View>
              </View>
              <View style={styles.heroArt}>
                <CardArt width={118} dark />
              </View>
            </LinearGradient>
          </PressScale>
          {scanBlocked ? <Text style={styles.blocked}>{scanBlocked}</Text> : null}
        </FadeIn>

        {/* Today at a glance */}
        <FadeIn delay={160} style={styles.stats}>
          <StatTile icon="today-outline" label="Today" value={stats?.today ?? '–'} />
          <StatTile icon="calendar-outline" label="This week" value={stats?.week ?? '–'} />
          <StatTile icon="albums-outline" label="All time" value={stats?.total ?? '–'} />
        </FadeIn>

        {/* Recent scans */}
        <FadeIn delay={240}>
          <SectionCard
            title="Recent scans"
            icon="time-outline"
            right={
              historyAllowed && !historyOff ? (
                <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Profile')} hitSlop={10}>
                  <Text style={styles.seeAll}>See all</Text>
                </Pressable>
              ) : null
            }
          >
            {!historyAllowed || historyOff ? (
              <Text style={styles.note}>{historyOff ?? 'Your past scans are not shown in the app. Ask your admin if you need them.'}</Text>
            ) : error ? (
              <Text style={styles.error}>{error}</Text>
            ) : recent === null ? (
              <Text style={styles.note}>Loading…</Text>
            ) : recent.length === 0 ? (
              <View style={styles.empty}>
                <Icon name="id-card-outline" size={36} color={colors.faint} />
                <Text style={styles.note}>No scans yet. Your first card will show up here.</Text>
              </View>
            ) : (
              recent.map((r, i) => (
                <ScanRow key={r.id} item={r} last={i === recent.length - 1} onPress={() => navigation.navigate('Record', { id: r.id })} />
              ))
            )}
          </SectionCard>
        </FadeIn>
      </ScrollView>
    </SafeAreaView>
  );
}

export function ScanRow({ item, onPress, last }: { item: RecordSummary; onPress: () => void; last?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, last && { borderBottomWidth: 0 }, pressed && { opacity: 0.6 }]}
    >
      <Avatar name={item.name} size={42} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName} numberOfLines={1}>
          {item.name}
        </Text>
        <Text style={styles.rowNumber}>{item.masked_number}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 4 }}>
        <Text style={styles.rowDate}>{formatDateTime(item.created_at).split(', ')[0]}</Text>
        <Icon name="chevron-forward" size={18} color={colors.faint} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.page },
  wrap: { padding: space.lg, paddingBottom: space.xxl },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.md, marginBottom: space.xl },
  logo: { width: 44, height: 44, borderRadius: 22 },
  hello: { fontSize: font.label, color: colors.muted },
  name: { fontSize: font.title, fontWeight: '800', color: colors.text },
  hero: {
    borderRadius: radius.xl,
    padding: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    overflow: 'hidden',
    ...shadow.lifted,
  },
  heroGlow: {
    position: 'absolute',
    right: -70,
    top: -70,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(127,224,168,0.12)',
  },
  heroChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  heroChipText: { color: colors.mint, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  heroTitle: { color: colors.white, fontSize: font.huge - 4, fontWeight: '800', lineHeight: 34 },
  heroSub: { color: 'rgba(255,255,255,0.82)', fontSize: font.label, lineHeight: 21 },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    backgroundColor: colors.mint,
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 10,
    marginTop: space.sm,
  },
  heroBtnText: { color: colors.primaryDark, fontWeight: '800', fontSize: font.body },
  heroArt: { transform: [{ rotate: '-8deg' }] },
  blocked: { color: colors.amber, fontWeight: '600', marginTop: space.sm, fontSize: font.label },
  stats: { flexDirection: 'row', gap: space.md, marginVertical: space.xl },
  seeAll: { color: colors.primary, fontWeight: '800', fontSize: font.label },
  note: { fontSize: font.label, color: colors.muted, lineHeight: 21, textAlign: 'center' },
  error: { fontSize: font.label, color: colors.red, fontWeight: '600' },
  empty: { alignItems: 'center', gap: space.sm, paddingVertical: space.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
    minHeight: 64,
  },
  rowName: { fontSize: font.body, fontWeight: '700', color: colors.text },
  rowNumber: { fontSize: font.small, color: colors.muted, marginTop: 2, letterSpacing: 1 },
  rowDate: { fontSize: 13, color: colors.faint, fontWeight: '600' },
});
