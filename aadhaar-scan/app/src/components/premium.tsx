// The app's premium building blocks: motion and cards. Animations use React Native's Animated with the native
// driver (smooth even when the JS thread is busy reading a card), and stop for people who turned motion off.

import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { colors, font, gradients, radius, shadow, space } from '../theme';

export type IconName = ComponentProps<typeof Ionicons>['name'];
export { Ionicons as Icon };

/** True when the phone asks for less motion: loops stop, entrances just appear. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

// --- Motion ---------------------------------------------------------------------------------------

/** Pressable that sinks a little under the finger. */
export function PressScale({
  children,
  onPress,
  disabled,
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (v: number) => Animated.spring(scale, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 6 }).start();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      onPress={onPress}
      disabled={disabled}
      onPressIn={() => to(0.97)}
      onPressOut={() => to(1)}
    >
      <Animated.View style={[style, { transform: [{ scale }] }, disabled && { opacity: 0.5 }]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Fades and slides its children in when first shown; `delay` staggers a list. */
export function FadeIn({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: reduced ? 0 : 420,
      delay: reduced ? 0 : delay,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [v, delay, reduced]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] });
  return <Animated.View style={[style, { opacity: v, transform: [{ translateY }] }]}>{children}</Animated.View>;
}

/** A glowing line sweeping up and down: the "scanning" beam. Fills the width of its parent. */
export function ScanBeam({ height, color = colors.mint, speed = 1600 }: { height: number; color?: string; speed?: number }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced || height <= 0) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(v, { toValue: 1, duration: speed, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: speed, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [v, height, speed, reduced]);
  if (height <= 0) return null;
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, height - 24)] });
  return (
    <Animated.View pointerEvents="none" style={[styles.beamWrap, { transform: [{ translateY }] }]}>
      <LinearGradient colors={['transparent', `${color}55`, 'transparent']} style={styles.beamGlow} />
      <View style={[styles.beamLine, { backgroundColor: color, shadowColor: color }]} />
    </Animated.View>
  );
}

/** A soft pulsing ring, for "working on it" moments. */
export function Pulse({ size, color = colors.primary }: { size: number; color?: string }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1800, easing: Easing.out(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [v, reduced]);
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.4] });
  const opacity = v.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color, opacity, transform: [{ scale }] }}
    />
  );
}

/** The big tick on the "Saved" screen: the circle springs in, a ring bursts out, the tick pops. */
export function SuccessTick({ size = 112 }: { size?: number }) {
  const reduced = useReducedMotion();
  const circle = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  const tick = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) return;
    Animated.sequence([
      Animated.spring(circle, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 10 }),
      Animated.parallel([
        Animated.timing(ring, { toValue: 1, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
        Animated.spring(tick, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 14 }),
      ]),
    ]).start();
  }, [circle, ring, tick, reduced]);
  return (
    <View style={{ width: size * 1.6, height: size * 1.6, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 3,
          borderColor: colors.mint,
          opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.9, 0] }),
          transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
        }}
      />
      <Animated.View style={[styles.successCircle, { width: size, height: size, borderRadius: size / 2, transform: [{ scale: circle }] }]}>
        <Animated.View style={{ transform: [{ scale: tick }] }}>
          <Ionicons name="checkmark" size={size * 0.55} color={colors.white} />
        </Animated.View>
      </Animated.View>
    </View>
  );
}

// --- Cards and bits -------------------------------------------------------------------------------

/** A card outline with a few "printed" lines and the scan beam over it: the illustration for scanning. */
export function CardArt({ width, dark = false }: { width: number; dark?: boolean }) {
  const height = width / 1.586;
  const line = dark ? 'rgba(255,255,255,0.35)' : colors.border;
  return (
    <View
      style={[
        styles.cardArt,
        { width, height, borderColor: dark ? 'rgba(255,255,255,0.55)' : colors.primary, backgroundColor: dark ? 'rgba(255,255,255,0.06)' : colors.white },
      ]}
    >
      <View style={{ flexDirection: 'row', gap: width * 0.06, padding: width * 0.07 }}>
        <View style={{ width: width * 0.22, height: height * 0.5, borderRadius: 6, backgroundColor: line }} />
        <View style={{ flex: 1, gap: height * 0.07, paddingTop: 2 }}>
          <View style={{ height: 6, width: '80%', borderRadius: 3, backgroundColor: line }} />
          <View style={{ height: 6, width: '55%', borderRadius: 3, backgroundColor: line }} />
          <View style={{ height: 6, width: '65%', borderRadius: 3, backgroundColor: line }} />
        </View>
      </View>
      <View style={{ height: 7, width: '50%', borderRadius: 4, alignSelf: 'center', backgroundColor: line }} />
      <View style={StyleSheet.absoluteFill}>
        <ScanBeam height={height} />
      </View>
    </View>
  );
}

export function Avatar({ name, size = 44, light = false }: { name: string | null | undefined; size?: number; light?: boolean }) {
  const initials =
    (name ?? '')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join('') || '?';
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: light ? 'rgba(255,255,255,0.18)' : colors.primarySoft,
        borderWidth: light ? 1 : 0,
        borderColor: 'rgba(255,255,255,0.4)',
      }}
    >
      <Text style={{ color: light ? colors.white : colors.primary, fontWeight: '800', fontSize: size * 0.38 }}>{initials}</Text>
    </View>
  );
}

export function StatTile({ label, value, icon }: { label: string; value: number | string; icon: IconName }) {
  return (
    <View style={styles.stat}>
      <View style={styles.statIcon}>
        <Ionicons name={icon} size={18} color={colors.primary} />
      </View>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

export function SectionCard({ title, icon, children, right }: { title?: string; icon?: IconName; children: ReactNode; right?: ReactNode }) {
  return (
    <View style={styles.section}>
      {title ? (
        <View style={styles.sectionHead}>
          {icon ? <Ionicons name={icon} size={18} color={colors.primary} /> : null}
          <Text style={styles.sectionTitle}>{title}</Text>
          <View style={{ flex: 1 }} />
          {right}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** One detail in a card: small label above, the value below. */
export function DetailRow({ label, value, last }: { label: string; value: string | null | undefined; last?: boolean }) {
  return (
    <View style={[styles.detail, last && { borderBottomWidth: 0 }]}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value || '—'}</Text>
    </View>
  );
}

/** The saved card as a digital ID card: deep green, name, full number, date of birth, gender. */
export function DigitalCard({
  name,
  number,
  dob,
  gender,
}: {
  name: string;
  number: string;
  dob: string | null;
  gender: string | null;
}) {
  return (
    <LinearGradient colors={gradients.card} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.digital}>
      <View style={styles.digitalTop}>
        <Text style={styles.digitalBrand}>AADHAAR</Text>
        <Ionicons name="shield-checkmark" size={20} color={colors.mint} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Avatar name={name} size={52} light />
        <View style={{ flex: 1 }}>
          <Text style={styles.digitalName} numberOfLines={2}>
            {name}
          </Text>
          <Text style={styles.digitalMeta}>{[dob, gender].filter(Boolean).join('  •  ') || ' '}</Text>
        </View>
      </View>
      <Text style={styles.digitalNumber}>{number}</Text>
      <View style={styles.digitalShine} pointerEvents="none" />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  beamWrap: { position: 'absolute', left: 0, right: 0, top: 0, height: 24, justifyContent: 'center' },
  beamGlow: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 },
  beamLine: { height: 2.5, marginHorizontal: 6, borderRadius: 2, shadowOpacity: 0.9, shadowRadius: 8, shadowOffset: { width: 0, height: 0 }, elevation: 4 },
  successCircle: { backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', ...shadow.lifted },
  cardArt: { borderWidth: 2, borderRadius: 14, overflow: 'hidden', justifyContent: 'space-between', paddingBottom: 12 },
  stat: { flex: 1, backgroundColor: colors.bg, borderRadius: radius.md, padding: space.md, ...shadow.card },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.sm,
  },
  statValue: { fontSize: font.big, fontWeight: '800', color: colors.text },
  statLabel: { fontSize: 13, color: colors.muted, fontWeight: '600', marginTop: 2 },
  section: { backgroundColor: colors.bg, borderRadius: radius.lg, padding: space.lg, marginBottom: space.lg, ...shadow.card },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.md },
  sectionTitle: { fontSize: font.body, fontWeight: '800', color: colors.text },
  detail: { paddingVertical: space.sm + 2, borderBottomWidth: 1, borderBottomColor: colors.surface },
  detailLabel: { fontSize: 13, color: colors.faint, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6 },
  detailValue: { fontSize: font.body, color: colors.text, fontWeight: '600', marginTop: 3 },
  digital: { borderRadius: radius.lg, padding: space.xl, gap: space.lg, overflow: 'hidden', ...shadow.lifted },
  digitalTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  digitalBrand: { color: colors.mint, fontWeight: '800', letterSpacing: 3, fontSize: 13 },
  digitalName: { color: colors.white, fontSize: font.title, fontWeight: '800' },
  digitalMeta: { color: 'rgba(255,255,255,0.8)', fontSize: font.label, marginTop: 2 },
  digitalNumber: { color: colors.white, fontSize: 26, fontWeight: '800', letterSpacing: 3 },
  digitalShine: {
    position: 'absolute',
    right: -60,
    top: -60,
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.07)',
  },
});

/** "This is not an Aadhaar card": one plain message and one way on. Used on the camera and after it. */
export function NotAadhaar({ onScanAgain, onCancel }: { onScanAgain: () => void; onCancel: () => void }) {
  const reduced = useReducedMotion();
  const v = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  useEffect(() => {
    if (!reduced) Animated.spring(v, { toValue: 1, useNativeDriver: true, speed: 14, bounciness: 7 }).start();
  }, [v, reduced]);
  return (
    <Animated.View style={[na.naCard, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }] }]}>
      <View style={na.naIcon}>
        <Ionicons name="close" size={40} color={colors.red} />
      </View>
      <Text style={na.naTitle}>This is not an Aadhaar card</Text>
      <Text style={na.naText}>Please scan a proper Aadhaar card.</Text>
      <Pressable accessibilityRole="button" onPress={onScanAgain} style={({ pressed }) => [na.naBtn, pressed && { opacity: 0.85 }]}>
        <Ionicons name="scan" size={20} color={colors.white} />
        <Text style={na.naBtnText}>Scan again</Text>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={onCancel} hitSlop={8} style={na.naCancel}>
        <Text style={na.naCancelText}>Cancel</Text>
      </Pressable>
    </Animated.View>
  );
}

const na = StyleSheet.create({
  naCard: { backgroundColor: colors.bg, borderRadius: 28, padding: space.xl, alignItems: 'center', gap: space.md, ...shadow.lifted },
  naIcon: { width: 84, height: 84, borderRadius: 42, backgroundColor: colors.redBg, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
  naTitle: { fontSize: font.title, fontWeight: '800', color: colors.text, textAlign: 'center' },
  naText: { fontSize: font.body, color: colors.muted, textAlign: 'center', marginBottom: space.sm },
  naBtn: {
    alignSelf: 'stretch',
    minHeight: 60,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    ...shadow.card,
  },
  naBtnText: { color: colors.white, fontSize: 19, fontWeight: '800' },
  naCancel: { paddingVertical: space.sm },
  naCancelText: { color: colors.muted, fontSize: font.body, fontWeight: '700' },
});

/** The home screen's one action: a deep green orb with a slow breathing halo. */
export function ScanOrb({ onPress, disabled, size = 168 }: { onPress: () => void; disabled?: boolean; size?: number }) {
  const reduced = useReducedMotion();
  const halo = useRef(new Animated.Value(0)).current;
  const press = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduced || disabled) return;
    const loop = Animated.loop(
      Animated.timing(halo, { toValue: 1, duration: 2600, easing: Easing.out(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [halo, reduced, disabled]);
  const ring = (offset: number) => {
    const t = Animated.modulo(Animated.add(halo, offset), 1);
    return {
      opacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] }),
      transform: [{ scale: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.55] }) }],
    };
  };
  const to = (v: number) => Animated.spring(press, { toValue: v, useNativeDriver: true, speed: 40, bounciness: 8 }).start();
  return (
    <View style={{ width: size * 1.6, height: size * 1.6, alignItems: 'center', justifyContent: 'center' }}>
      {!disabled
        ? [0, 0.5].map((o) => (
            <Animated.View
              key={o}
              pointerEvents="none"
              style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: colors.primary }, ring(o)]}
            />
          ))
        : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Scan a card"
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={onPress}
        onPressIn={() => to(0.94)}
        onPressOut={() => to(1)}
      >
        <Animated.View style={{ transform: [{ scale: press }], opacity: disabled ? 0.45 : 1 }}>
          <LinearGradient
            colors={['#2A9A62', colors.primary, colors.primaryDark]}
            start={{ x: 0.2, y: 0 }}
            end={{ x: 0.8, y: 1 }}
            style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', ...shadow.lifted }}
          >
            <View style={{ position: 'absolute', top: 10, left: 22, right: 22, height: size * 0.38, borderRadius: size, backgroundColor: 'rgba(255,255,255,0.10)' }} />
            <Ionicons name="scan-outline" size={size * 0.36} color={colors.white} />
          </LinearGradient>
        </Animated.View>
      </Pressable>
    </View>
  );
}
