import { theme } from '../../theme';

/**
 * AgriMart's premium look, in one place: deep forest green, warm ivory and harvest gold. Built on the app's own
 * tokens where one fits (text, status colours); the few extra colours are only used inside AgriMart.
 * Gold is kept for actions that spend money (add, buy, checkout); green carries everything else.
 * Light only: farmers use the phone outdoors in sunlight, where dark screens are hard to read.
 */
export const mart = {
  color: {
    forest: '#0f3d2a',
    forest2: '#17543a',
    leaf: '#2f8a4a',
    ivory: '#f8f4eb',
    ivoryDeep: '#efe8d8',
    card: '#ffffff',
    line: '#e4dccb',
    mint: '#e3f1e6',
    gold: '#d9a53a',
    goldDeep: '#8a5f0c',
    goldSoft: '#f6e7c4',
    ink: theme.color.text.primary,
    muted: theme.color.text.muted,
    onDark: '#ffffff',
    onDarkMuted: 'rgba(255,255,255,0.78)',
    glass: 'rgba(255,255,255,0.14)',
    glassLine: 'rgba(255,255,255,0.28)',
    danger: theme.color.priceDown,
  },
  radius: {
    card: 22,
    sheet: 26,
    tile: 18,
    pill: 999,
  },
  /** One soft shadow level for cards, and a stronger one for things that float above the page. */
  shadow: {
    card: {
      shadowColor: '#0f3d2a',
      shadowOpacity: 0.1,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 3,
    },
    float: {
      shadowColor: '#0f3d2a',
      shadowOpacity: 0.28,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 10 },
      elevation: 8,
    },
  },
} as const;
