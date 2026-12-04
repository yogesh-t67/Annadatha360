import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

export type PackKind = 'bag' | 'bottle' | 'pouch' | 'sprayer' | 'roll';

export interface PackLook {
  kind: PackKind;
  /** Main colour of the pack. */
  color: string;
  /** Second colour: label band, cap, accents. */
  accent: string;
}

/** Slightly darker / lighter versions of a hex colour, for the shading on each pack. */
function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + (amount >= 0 ? (255 - v) * amount : v * amount))));
  const r = f((n >> 16) & 255);
  const g = f((n >> 8) & 255);
  const b = f(n & 255);
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1);
}

function Label({ x, y, w, h, brand, title, ink }: { x: number; y: number; w: number; h: number; brand: string; title: string; ink: string }) {
  return (
    <G>
      <Rect x={x} y={y} width={w} height={h} rx={5} fill="#ffffff" />
      <Rect x={x} y={y} width={w} height={h * 0.28} rx={5} fill={ink} opacity={0.92} />
      <SvgText x={x + w / 2} y={y + h * 0.2} fontSize={h * 0.17} fontWeight="bold" fill="#ffffff" textAnchor="middle">
        {brand.toUpperCase().slice(0, 14)}
      </SvgText>
      <SvgText x={x + w / 2} y={y + h * 0.56} fontSize={h * 0.2} fontWeight="bold" fill={ink} textAnchor="middle">
        {title.slice(0, 13)}
      </SvgText>
      <Rect x={x + w * 0.15} y={y + h * 0.7} width={w * 0.7} height={3} rx={1.5} fill={ink} opacity={0.25} />
      <Rect x={x + w * 0.25} y={y + h * 0.82} width={w * 0.5} height={3} rx={1.5} fill={ink} opacity={0.18} />
    </G>
  );
}

/**
 * A product's picture: a shaded pack (bag, bottle, pouch, sprayer or pipe roll) in the product's own colours,
 * with its brand and name on the label. Drawn in code, so it works offline and needs no photo licences.
 * It stands in for the vendor's photo until real product photos come from the backend.
 */
export function PackShot({ look, brand, title, size }: { look: PackLook; brand: string; title: string; size?: number }) {
  const dark = shade(look.color, -0.35);
  const light = shade(look.color, 0.35);
  const ink = shade(look.color, -0.5);
  const dim = size ? { width: size, height: size } : { width: '100%' as const, aspectRatio: 1 };

  return (
    <View style={dim}>
      <Svg viewBox="0 0 200 200" width="100%" height="100%">
        <Defs>
          <LinearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={shade(look.color, 0.9)} />
            <Stop offset="1" stopColor={shade(look.color, 0.72)} />
          </LinearGradient>
          <LinearGradient id="body" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={dark} />
            <Stop offset="0.35" stopColor={light} />
            <Stop offset="0.7" stopColor={look.color} />
            <Stop offset="1" stopColor={dark} />
          </LinearGradient>
          <LinearGradient id="cap" x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={shade(look.accent, -0.3)} />
            <Stop offset="0.4" stopColor={shade(look.accent, 0.3)} />
            <Stop offset="1" stopColor={shade(look.accent, -0.25)} />
          </LinearGradient>
        </Defs>
        <Rect width={200} height={200} fill="url(#bg)" />
        <Circle cx={100} cy={96} r={74} fill="#ffffff" opacity={0.35} />
        <Ellipse cx={100} cy={176} rx={58} ry={7} fill={ink} opacity={0.18} />

        {look.kind === 'bag' && (
          <G>
            <Path d="M52 48 Q100 36 148 48 L154 170 Q100 180 46 170 Z" fill="url(#body)" />
            <Path d="M52 48 Q100 36 148 48 L148 58 Q100 46 52 58 Z" fill={dark} opacity={0.55} />
            <Path d="M58 52 L60 168" stroke="#ffffff" strokeWidth={2} opacity={0.18} />
            <Label x={66} y={74} w={68} h={74} brand={brand} title={title} ink={ink} />
            <Path d="M100 60 c-6 0 -9 5 -9 9 c6 0 9 -4 9 -9 z M100 60 c6 0 9 5 9 9 c-6 0 -9 -4 -9 -9 z" fill={shade(look.accent, 0.1)} />
          </G>
        )}

        {look.kind === 'pouch' && (
          <G>
            <Path d="M58 44 L142 44 L150 168 Q100 176 50 168 Z" fill="url(#body)" />
            <Rect x={58} y={44} width={84} height={10} fill={dark} opacity={0.5} />
            <Path d="M60 56 L140 56" stroke="#ffffff" strokeWidth={1.5} opacity={0.35} strokeDasharray="3 3" />
            <Label x={68} y={72} w={64} h={78} brand={brand} title={title} ink={ink} />
          </G>
        )}

        {look.kind === 'bottle' && (
          <G>
            <Rect x={84} y={26} width={32} height={22} rx={4} fill="url(#cap)" />
            <Rect x={88} y={46} width={24} height={14} fill={dark} />
            <Path d="M88 58 Q64 70 64 92 L64 160 Q64 172 76 172 L124 172 Q136 172 136 160 L136 92 Q136 70 112 58 Z" fill="url(#body)" />
            <Path d="M72 96 L72 162" stroke="#ffffff" strokeWidth={3} opacity={0.3} strokeLinecap="round" />
            <Label x={70} y={94} w={60} h={66} brand={brand} title={title} ink={ink} />
          </G>
        )}

        {look.kind === 'sprayer' && (
          <G>
            <Rect x={62} y={48} width={76} height={110} rx={16} fill="url(#body)" />
            <Rect x={84} y={34} width={32} height={16} rx={5} fill="url(#cap)" />
            <Path d="M138 90 Q166 90 166 118 L166 150" stroke={ink} strokeWidth={5} fill="none" strokeLinecap="round" />
            <Rect x={158} y={148} width={16} height={24} rx={4} fill={ink} />
            <Rect x={72} y={74} width={56} height={52} rx={6} fill="#ffffff" />
            <SvgText x={100} y={96} fontSize={11} fontWeight="bold" fill={ink} textAnchor="middle">
              {brand.toUpperCase().slice(0, 9)}
            </SvgText>
            <SvgText x={100} y={116} fontSize={13} fontWeight="bold" fill={look.accent} textAnchor="middle">
              {title.slice(0, 8)}
            </SvgText>
          </G>
        )}

        {look.kind === 'roll' && (
          <G>
            <Ellipse cx={100} cy={112} rx={62} ry={50} fill={dark} />
            <Ellipse cx={100} cy={104} rx={62} ry={50} fill="url(#body)" />
            <Ellipse cx={100} cy={104} rx={46} ry={36} fill="none" stroke={dark} strokeWidth={5} opacity={0.6} />
            <Ellipse cx={100} cy={104} rx={30} ry={22} fill="none" stroke={dark} strokeWidth={5} opacity={0.5} />
            <Ellipse cx={100} cy={104} rx={14} ry={9} fill={shade(look.color, 0.8)} />
            <Rect x={62} y={134} width={76} height={28} rx={5} fill="#ffffff" />
            <SvgText x={100} y={146} fontSize={9} fontWeight="bold" fill={ink} textAnchor="middle">
              {brand.toUpperCase().slice(0, 12)}
            </SvgText>
            <SvgText x={100} y={158} fontSize={10} fontWeight="bold" fill={look.accent} textAnchor="middle">
              {title.slice(0, 12)}
            </SvgText>
          </G>
        )}
      </Svg>
    </View>
  );
}
