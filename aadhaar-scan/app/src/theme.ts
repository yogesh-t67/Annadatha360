// Calm and high contrast, readable outdoors in sun: white cards on a soft green-grey page, deep green for actions.
export const colors = {
  bg: '#FFFFFF',
  page: '#F3F6F4', // behind cards
  surface: '#F4F6F5',
  border: '#D5DDD8',
  text: '#111814',
  muted: '#55615A',
  faint: '#8A958F',
  primary: '#1D6B45',
  primaryDark: '#0F4A2E',
  primarySoft: '#E3F1E9',
  mint: '#7FE0A8', // the scan beam and highlights on dark green
  gold: '#F2C14E',
  amber: '#8A5A00',
  amberBg: '#FFF4D6',
  amberBorder: '#E0B44C',
  red: '#B42318',
  redBg: '#FDECEA',
  redBorder: '#E8A29C',
  white: '#FFFFFF',
  black: '#000000',
};

// Deep green gradients for the hero card, the digital card and the success screen.
export const gradients = {
  hero: ['#0B3D26', '#155234', '#1F7A4D'] as const,
  card: ['#123F2A', '#1D6B45', '#2C8A5A'] as const,
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const font = { small: 14, body: 17, label: 15, title: 22, big: 28, huge: 34 };

export const radius = { sm: 10, md: 14, lg: 20, xl: 28 };

export const shadow = {
  card: {
    shadowColor: '#0B3D26',
    shadowOpacity: 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  lifted: {
    shadowColor: '#0B3D26',
    shadowOpacity: 0.22,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8,
  },
};

export const TOUCH = 56; // minimum height of anything tappable
