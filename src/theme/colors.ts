export const colors = {
  background: '#F7F5FF',
  ink: '#1A1A1A',
  lime: '#D9F76B',
  lavender: '#D6CEF5',
  pink: '#FBD5DA',
  sky: '#DCE6F2',
  white: '#FFFFFF',
  muted: '#8A8A99',
  danger: '#F0646E',
  success: '#7BE0A0',
} as const;

export type ColorName = keyof typeof colors;

/**
 * Translucent derivations built strictly from the palette hexes above
 * (ink #1A1A1A, white #FFFFFF, muted #8A8A99, danger #F0646E, lime #D9F76B).
 */
export const alpha = {
  ink06: 'rgba(26, 26, 26, 0.06)',
  ink10: 'rgba(26, 26, 26, 0.10)',
  ink16: 'rgba(26, 26, 26, 0.16)',
  ink24: 'rgba(26, 26, 26, 0.24)',
  ink55: 'rgba(26, 26, 26, 0.55)',
  white08: 'rgba(255, 255, 255, 0.08)',
  white12: 'rgba(255, 255, 255, 0.12)',
  white18: 'rgba(255, 255, 255, 0.18)',
  white45: 'rgba(255, 255, 255, 0.45)',
  white65: 'rgba(255, 255, 255, 0.65)',
  danger18: 'rgba(240, 100, 110, 0.18)',
  lime22: 'rgba(217, 247, 107, 0.22)',
} as const;
