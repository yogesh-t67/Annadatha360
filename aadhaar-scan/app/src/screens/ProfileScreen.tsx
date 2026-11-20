import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Easing, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { api, ApiError, errorMessage, isSwitchOff, type MyStats, type RecordSummary } from '../api';
import { can, switchOn, useAuth } from '../auth';
import { Avatar, FadeIn, Icon, SectionCard, StatTile, useReducedMotion, type IconName } from '../components/premium';
import { formatDate } from '../format';
import type { AppScreen } from '../navigation';
import { colors, font, gradients, radius, shadow, space, TOUCH } from '../theme';
import { ScanRow } from './HomeScreen';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function ProfileScreen({ navigation }: AppScreen<'Profile'>) {
  const { me, logout } = useAuth();
  const [stats, setStats] = useState<MyStats | null>(null);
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

  const historyAllowed = can(me, 'records.view_own') && (me?.role === 'admin' || switchOn(me, 'staff_history'));

  const loadScans = useCallback(
    async (query: string, p: number, append: boolean) => {
      if (!historyAllowed) return;
      const id = ++request.current;
      setLoading(true);
      setError(null);
      try {
        const res = await api.myRecords(query, p);
        if (id !== request.current) return; // an older search answered late
        setHistoryOff(null);
        setItems((prev) => (append ? [...prev, ...res.items] : res.items));
        setPage(res.page);
        setPages(res.pages);
        setTotal(res.total);
      } catch (e) {
        if (id !== request.current) return;
        if (e instanceof ApiError && e.code === 'staff_history_off') setHistoryOff(e.message);
        else if (!isSwitchOff(e)) setError(errorMessage(e));
      } finally {
        if (id === request.current) setLoading(false);
      }
    },
    [historyAllowed],
  );

  const loadStats = useCallback(async () => {
    try {
      setStats(await api.myStats());
    } catch {
      // the numbers are a nice-to-have; the list below shows its own errors
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadStats();
      void loadScans(qRef.current, 1, false);
    }, [loadStats, loadScans]),
  );

  // Search as you type (after a short pause).
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    const t = setTimeout(() => void loadScans(q, 1, false), 400);
    return () => clearTimeout(t);
  }, [q, loadScans]);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([loadStats(), loadScans(q, 1, false)]);
    setRefreshing(false);
  };

  const confirmLogout = () =>
    Alert.alert('Log out?', 'You will need your username and password to log in again.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Log out', style: 'destructive', onPress: () => void logout() },
    ]);

  return (
    <ScrollView
      style={{ backgroundColor: colors.page }}
      contentContainerStyle={styles.wrap}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={[colors.primary]} tintColor={colors.primary} />}
    >
      {/* Who I am */}
      <FadeIn>
        <LinearGradient colors={gradients.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.head}>
          <View style={styles.headGlow} />
          <Avatar name={me?.name} size={72} light />
          <Text style={styles.headName}>{me?.name}</Text>
          <Text style={styles.headEmail}>@{me?.username}</Text>
          <View style={styles.headPills}>
            <View style={styles.pill}>
              <Icon name="person-outline" size={13} color={colors.mint} />
              <Text style={styles.pillText}>{me?.role === 'admin' ? 'Admin' : 'Staff'}</Text>
            </View>
            {stats?.member_since ? (
              <View style={styles.pill}>
                <Icon name="calendar-outline" size={13} color={colors.mint} />
                <Text style={styles.pillText}>Since {formatDate(stats.member_since)}</Text>
              </View>
            ) : null}
          </View>
        </LinearGradient>
      </FadeIn>

      {/* My numbers */}
      <FadeIn delay={80} style={styles.statsGrid}>
        <View style={styles.statsRow}>
          <StatTile icon="today-outline" label="Today" value={stats?.today ?? '–'} />
          <StatTile icon="calendar-outline" label="This week" value={stats?.week ?? '–'} />
        </View>
        <View style={styles.statsRow}>
          <StatTile icon="calendar-clear-outline" label="This month" value={stats?.month ?? '–'} />
          <StatTile icon="albums-outline" label="All time" value={stats?.total ?? '–'} />
        </View>
      </FadeIn>

      <FadeIn delay={160}>
        <SectionCard title="Last 7 days" icon="bar-chart-outline">
          {stats ? <WeekChart days={stats.days} /> : <ActivityIndicator color={colors.primary} />}
          {stats?.last_scan_at ? <Text style={styles.last}>Last scan: {formatDate(stats.last_scan_at)}</Text> : null}
        </SectionCard>
      </FadeIn>

      {/* Everything I scanned */}
      <FadeIn delay={240}>
        <SectionCard title="My scans" icon="albums-outline" right={historyAllowed && !historyOff ? <Text style={styles.count}>{total}</Text> : null}>
          {!historyAllowed || historyOff ? (
            <Text style={styles.note}>{historyOff ?? 'Your past scans are not shown in the app. Ask your admin if you need them.'}</Text>
          ) : (
            <>
              <View style={styles.search}>
                <Icon name="search" size={18} color={colors.faint} />
                <TextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder="Name, last 4 digits or full number"
                  placeholderTextColor={colors.faint}
                  style={styles.searchInput}
                  autoCorrect={false}
                  returnKeyType="search"
                />
                {q ? (
                  <Pressable accessibilityRole="button" accessibilityLabel="Clear search" onPress={() => setQ('')} hitSlop={10}>
                    <Icon name="close-circle" size={18} color={colors.faint} />
                  </Pressable>
                ) : null}
              </View>
              {error ? <Text style={styles.error}>{error}</Text> : null}
              {items.map((r, i) => (
                <ScanRow key={r.id} item={r} last={i === items.length - 1 && page >= pages} onPress={() => navigation.navigate('Record', { id: r.id })} />
              ))}
              {!loading && !error && items.length === 0 ? (
                <Text style={[styles.note, { paddingVertical: space.lg }]}>{q.trim() ? 'No scans match this search.' : 'No scans yet.'}</Text>
              ) : null}
              {loading ? <ActivityIndicator color={colors.primary} style={{ marginTop: space.md }} /> : null}
              {!loading && page < pages ? (
                <Pressable accessibilityRole="button" onPress={() => void loadScans(q, page + 1, true)} style={styles.more}>
                  <Text style={styles.moreText}>Show more</Text>
                </Pressable>
              ) : null}
            </>
          )}
        </SectionCard>
      </FadeIn>

      {/* Account */}
      <FadeIn delay={300}>
        <SectionCard title="Account" icon="settings-outline">
          {me?.role === 'admin' ? (
            <ActionRow icon="key-outline" label="Change password" onPress={() => navigation.navigate('Password')} />
          ) : (
            <Text style={styles.passwordNote}>To change your password, ask your admin.</Text>
          )}
          <ActionRow icon="log-out-outline" label="Log out" onPress={confirmLogout} danger last />
        </SectionCard>
      </FadeIn>
    </ScrollView>
  );
}

function ActionRow({ icon, label, onPress, danger, last }: { icon: IconName; label: string; onPress: () => void; danger?: boolean; last?: boolean }) {
  const color = danger ? colors.red : colors.text;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.action, last && { borderBottomWidth: 0 }, pressed && { opacity: 0.6 }]}>
      <View style={[styles.actionIcon, danger && { backgroundColor: colors.redBg }]}>
        <Icon name={icon} size={18} color={danger ? colors.red : colors.primary} />
      </View>
      <Text style={[styles.actionText, { color }]}>{label}</Text>
      <Icon name="chevron-forward" size={18} color={colors.faint} />
    </Pressable>
  );
}

/** Seven bars that grow in, today's in deep green. */
function WeekChart({ days }: { days: { day: string; count: number }[] }) {
  const reduced = useReducedMotion();
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: reduced ? 0 : 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [grow, days, reduced]);
  const max = Math.max(1, ...days.map((d) => d.count));
  const BAR = 96;
  return (
    <View style={styles.chart}>
      {days.map((d, i) => {
        const today = i === days.length - 1;
        const h = Math.max(4, (d.count / max) * BAR);
        const weekday = WEEKDAYS[new Date(`${d.day}T00:00:00Z`).getUTCDay()];
        return (
          <View key={d.day} style={styles.barCol}>
            <Text style={[styles.barCount, today && { color: colors.primary }]}>{d.count}</Text>
            <View style={{ height: BAR, justifyContent: 'flex-end' }}>
              <Animated.View
                style={[
                  styles.bar,
                  { height: h, backgroundColor: today ? colors.primary : d.count ? '#9FD3B5' : colors.surface },
                  { transform: [{ translateY: grow.interpolate({ inputRange: [0, 1], outputRange: [h, 0] }) }, { scaleY: grow }] },
                ]}
              />
            </View>
            <Text style={[styles.barDay, today && { color: colors.primary, fontWeight: '800' }]}>{today ? 'Today' : weekday}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: space.lg, paddingBottom: space.xxl },
  head: { borderRadius: radius.xl, padding: space.xl, alignItems: 'center', gap: 6, overflow: 'hidden', ...shadow.lifted },
  headGlow: { position: 'absolute', right: -60, top: -60, width: 200, height: 200, borderRadius: 100, backgroundColor: 'rgba(127,224,168,0.12)' },
  headName: { color: colors.white, fontSize: font.title, fontWeight: '800', marginTop: space.sm },
  passwordNote: { fontSize: font.small, color: colors.faint, paddingVertical: space.md },
  headEmail: { color: 'rgba(255,255,255,0.8)', fontSize: font.label },
  headPills: { flexDirection: 'row', gap: space.sm, marginTop: space.sm, flexWrap: 'wrap', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  pillText: { color: colors.white, fontSize: 13, fontWeight: '700' },
  statsGrid: { gap: space.md, marginVertical: space.xl },
  statsRow: { flexDirection: 'row', gap: space.md },
  chart: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  barCol: { flex: 1, alignItems: 'center', gap: 4 },
  bar: { width: 22, borderRadius: 7 },
  barCount: { fontSize: 13, fontWeight: '700', color: colors.muted },
  barDay: { fontSize: 12, color: colors.faint, fontWeight: '600' },
  last: { marginTop: space.md, color: colors.muted, fontSize: font.small, textAlign: 'center' },
  count: { color: colors.primary, fontWeight: '800', fontSize: font.body },
  note: { fontSize: font.label, color: colors.muted, lineHeight: 21, textAlign: 'center' },
  error: { fontSize: font.label, color: colors.red, fontWeight: '600', marginBottom: space.sm },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    marginBottom: space.sm,
  },
  searchInput: { flex: 1, fontSize: font.body, color: colors.text, paddingVertical: space.sm },
  more: { minHeight: TOUCH - 8, alignItems: 'center', justifyContent: 'center', marginTop: space.sm, borderRadius: radius.md, backgroundColor: colors.primarySoft },
  moreText: { color: colors.primary, fontWeight: '800', fontSize: font.label },
  action: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH, borderBottomWidth: 1, borderBottomColor: colors.surface },
  actionIcon: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' },
  actionText: { flex: 1, fontSize: font.body, fontWeight: '700' },
});
