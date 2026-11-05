/**
 * The crop step, like a document scanner: the photo is shown, the selection animates from the whole photo onto the
 * card the server found, the rest darkens, and the admin can drag each of the 4 corners — with a magnifier under
 * the finger — before confirming. The server then cuts the card out along these corners and straightens it.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, LayoutChangeEvent, PanResponder, Pressable, View } from 'react-native';
import Svg, { Circle, Line, Path, Polygon } from 'react-native-svg';
import { Crop, RotateCcw, Wand2 } from 'lucide-react-native';

import { Button, Text } from '../../components/primitives';
import { theme } from '../../theme';
import type { Corners } from './idApi';

const GREEN = theme.color.surface.brandBright;
const WHOLE: Corners = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];
const HANDLE = 46; // touch area of a corner handle
const LOUPE = 116; // magnifier size
const ZOOM = 2.6;

type Props = {
  uri: string;
  width: number;
  height: number;
  corners: Corners;
  /** False: no card outline was found; the corners are a guess for the admin to drag. */
  found: boolean;
  onConfirm(corners: Corners): void;
  onRetake(): void;
};

export function CropEditor({ uri, width, height, corners, found, onConfirm, onRetake }: Props) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [pts, setPts] = useState<Corners>(corners);
  const [intro, setIntro] = useState(0);
  const [dragging, setDragging] = useState<number | null>(null);
  const ptsRef = useRef(pts);
  ptsRef.current = pts;
  const pulse = useRef(new Animated.Value(1)).current;

  // Where the photo sits on screen (fitted, never cropped).
  const scale = box.w && box.h ? Math.min(box.w / width, box.h / height) : 0;
  const dw = width * scale;
  const dh = height * scale;
  const dx = (box.w - dw) / 2;
  const dy = (box.h - dh) / 2;
  const toView = ([x, y]: [number, number]) => [dx + x * dw, dy + y * dh] as const;

  // The selection sweeps in from the whole photo to the card, then the handles pulse to invite a drag.
  useEffect(() => {
    const v = new Animated.Value(0);
    const id = v.addListener(({ value }) => setIntro(value));
    Animated.timing(v, { toValue: 1, duration: 750, delay: 250, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(() =>
      Animated.sequence(
        [1.35, 1, 1.35, 1].map((s) => Animated.timing(pulse, { toValue: s, duration: 220, useNativeDriver: true })),
      ).start(),
    );
    return () => v.removeListener(id);
  }, [pulse]);

  const shown = pts.map((p, i) => [WHOLE[i][0] + (p[0] - WHOLE[i][0]) * intro, WHOLE[i][1] + (p[1] - WHOLE[i][1]) * intro]) as Corners;
  const view = shown.map(toView);

  const responders = useMemo(
    () =>
      [0, 1, 2, 3].map((i) => {
        let start: [number, number] = [0, 0];
        return PanResponder.create({
          onStartShouldSetPanResponder: () => true,
          onMoveShouldSetPanResponder: () => true,
          onPanResponderGrant: () => {
            start = ptsRef.current[i];
            setDragging(i);
          },
          onPanResponderMove: (_, g) => {
            if (!dw || !dh) return;
            const x = Math.min(1, Math.max(0, start[0] + g.dx / dw));
            const y = Math.min(1, Math.max(0, start[1] + g.dy / dh));
            setPts((cur) => cur.map((p, j) => (j === i ? [x, y] : p)) as Corners);
          },
          onPanResponderRelease: () => setDragging(null),
          onPanResponderTerminate: () => setDragging(null),
        });
      }),
    [dw, dh],
  );

  const mask = box.w
    ? `M0 0 H${box.w} V${box.h} H0 Z M${view[0][0]} ${view[0][1]} L${view[1][0]} ${view[1][1]} L${view[2][0]} ${view[2][1]} L${view[3][0]} ${view[3][1]} Z`
    : '';

  // Magnifier: the photo around the dragged corner, enlarged, shown above the finger.
  let loupe: React.ReactNode = null;
  if (dragging !== null && dw) {
    const [cx, cy] = toView(pts[dragging]);
    const left = Math.min(Math.max(cx - LOUPE / 2, 0), box.w - LOUPE);
    const top = cy - LOUPE - 50 < 0 ? cy + 50 : cy - LOUPE - 50;
    loupe = (
      <View
        pointerEvents="none"
        style={{ position: 'absolute', left, top, width: LOUPE, height: LOUPE, borderRadius: LOUPE / 2, overflow: 'hidden', borderWidth: 3, borderColor: '#fff', backgroundColor: '#000' }}
      >
        <Image
          source={{ uri }}
          style={{
            position: 'absolute',
            width: dw * ZOOM,
            height: dh * ZOOM,
            left: LOUPE / 2 - (cx - dx) * ZOOM,
            top: LOUPE / 2 - (cy - dy) * ZOOM,
          }}
        />
        <View style={{ position: 'absolute', left: LOUPE / 2 - 1, top: 18, width: 2, height: LOUPE - 36, backgroundColor: GREEN }} />
        <View style={{ position: 'absolute', top: LOUPE / 2 - 1, left: 18, height: 2, width: LOUPE - 36, backgroundColor: GREEN }} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: '#0E1510' }}>
      <View style={{ paddingHorizontal: theme.spacing.lg, paddingTop: theme.spacing.xl, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Crop size={20} color={GREEN} />
          <Text variant="h2" color="#fff">
            Adjust the crop
          </Text>
        </View>
        <Text variant="caption" color="rgba(255,255,255,0.75)">
          {found
            ? 'The card was found. Drag a corner if the green outline is off.'
            : "The card's edges weren't clear: drag the 4 corners onto the card's corners."}
        </Text>
      </View>

      <View style={{ flex: 1, margin: theme.spacing.md }} onLayout={(e: LayoutChangeEvent) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {dw ? <Image source={{ uri }} style={{ position: 'absolute', left: dx, top: dy, width: dw, height: dh }} /> : null}
        {box.w ? (
          <Svg width={box.w} height={box.h} style={{ position: 'absolute' }} pointerEvents="none">
            <Path d={mask} fill="rgba(0,0,0,0.6)" fillRule="evenodd" />
            <Polygon points={view.map((p) => p.join(',')).join(' ')} fill="none" stroke={GREEN} strokeWidth={3} strokeLinejoin="round" />
            {view.map((p, i) => {
              const next = view[(i + 1) % 4];
              return <Line key={i} x1={(p[0] + next[0]) / 2 - 1} y1={(p[1] + next[1]) / 2 - 1} x2={(p[0] + next[0]) / 2 + 1} y2={(p[1] + next[1]) / 2 + 1} stroke="#fff" strokeWidth={6} strokeLinecap="round" />;
            })}
            {view.map((p, i) => (
              <Circle key={`c${i}`} cx={p[0]} cy={p[1]} r={dragging === i ? 4 : 11} fill={dragging === i ? GREEN : '#fff'} stroke={GREEN} strokeWidth={3} />
            ))}
          </Svg>
        ) : null}
        {intro >= 1
          ? view.map((p, i) => (
              <Animated.View
                key={`h${i}`}
                {...responders[i].panHandlers}
                accessibilityRole="adjustable"
                accessibilityLabel={['Top-left corner', 'Top-right corner', 'Bottom-right corner', 'Bottom-left corner'][i]}
                style={{
                  position: 'absolute',
                  left: p[0] - HANDLE / 2,
                  top: p[1] - HANDLE / 2,
                  width: HANDLE,
                  height: HANDLE,
                  borderRadius: HANDLE / 2,
                  borderWidth: 2,
                  borderColor: 'rgba(54,163,94,0.55)',
                  transform: [{ scale: dragging === null ? pulse : 1 }],
                }}
              />
            ))
          : null}
        {loupe}
      </View>

      <View style={{ flexDirection: 'row', gap: theme.spacing.sm, padding: theme.spacing.lg, paddingBottom: theme.spacing.xl }}>
        <View style={{ flex: 1 }}>
          <Button label="Retake" variant="secondary" icon={RotateCcw} onPress={onRetake} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Reset to the corners that were found"
          onPress={() => setPts(corners)}
          style={{ width: 52, alignItems: 'center', justifyContent: 'center', borderRadius: theme.radius.md, backgroundColor: 'rgba(255,255,255,0.12)' }}
        >
          <Wand2 size={22} color="#fff" />
          <Text variant="micro" color="#fff">
            Auto
          </Text>
        </Pressable>
        <View style={{ flex: 1.4 }}>
          <Button label="Use this crop" icon={Crop} onPress={() => onConfirm(pts)} />
        </View>
      </View>
    </View>
  );
}
