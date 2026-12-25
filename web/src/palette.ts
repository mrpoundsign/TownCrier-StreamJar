import type { DropToken, PaletteRamp } from './types';

export const PALETTE_STOPS = [0.0, 0.28, 0.56, 0.82, 1.0] as const;

export const TOKEN_PALETTES: Readonly<Record<string, PaletteRamp>> = {
  // Subs & Gift Subs
  sub_twitch: { key: 'sub_twitch', outline: '#14062b', dark: '#4c1d95', base: '#9146ff', light: '#d8b4fe', specular: '#ffffff' },
  sub_twitch_high: { key: 'sub_twitch_high', outline: '#14062b', dark: '#5b21b6', base: '#9146ff', light: '#fde047', specular: '#fefce8' },
  sub_youtube: { key: 'sub_youtube', outline: '#29040b', dark: '#881337', base: '#ff0033', light: '#fda4af', specular: '#ffffff' },
  sub_kick: { key: 'sub_kick', outline: '#041c09', dark: '#15803d', base: '#53fc18', light: '#d9f99d', specular: '#ffffff' },
  sub_tiktok: { key: 'sub_tiktok', outline: '#020617', dark: '#0f172a', base: '#1e293b', light: '#25f4ee', specular: '#ffffff' },
  sub_other: { key: 'sub_other', outline: '#061a2b', dark: '#0c4a6e', base: '#38bdf8', light: '#bae6fd', specular: '#ffffff' },

  // Twitch Bits (5 tiers)
  bits_1: { key: 'bits_1', outline: '#0f172a', dark: '#475569', base: '#94a3b8', light: '#e2e8f0', specular: '#ffffff' },
  bits_100: { key: 'bits_100', outline: '#190530', dark: '#581c87', base: '#a855f7', light: '#f0abfc', specular: '#ffffff' },
  bits_1000: { key: 'bits_1000', outline: '#04211f', dark: '#115e59', base: '#14b8a6', light: '#99f6e4', specular: '#ffffff' },
  bits_5000: { key: 'bits_5000', outline: '#0a1633', dark: '#1e3a8a', base: '#3b82f6', light: '#bfdbfe', specular: '#ffffff' },
  bits_10000: { key: 'bits_10000', outline: '#260508', dark: '#7f1d1d', base: '#ef4444', light: '#fecaca', specular: '#ffffff' },

  // YouTube Super Chats (7 tiers)
  sc_1: { key: 'sc_1', outline: '#0a1633', dark: '#1e3a8a', base: '#3b82f6', light: '#bfdbfe', specular: '#ffffff' },
  sc_2: { key: 'sc_2', outline: '#041f29', dark: '#155e75', base: '#06b6d4', light: '#a5f3fc', specular: '#ffffff' },
  sc_5: { key: 'sc_5', outline: '#042117', dark: '#065f46', base: '#10b981', light: '#a7f3d0', specular: '#ffffff' },
  sc_10: { key: 'sc_10', outline: '#261404', dark: '#854d0e', base: '#eab308', light: '#fef08a', specular: '#ffffff' },
  sc_20: { key: 'sc_20', outline: '#290d04', dark: '#9a3412', base: '#f97316', light: '#fed7aa', specular: '#ffffff' },
  sc_50: { key: 'sc_50', outline: '#2b0618', dark: '#9d174d', base: '#ec4899', light: '#fbcfe8', specular: '#ffffff' },
  sc_100: { key: 'sc_100', outline: '#260508', dark: '#7f1d1d', base: '#ef4444', light: '#fecaca', specular: '#ffffff' },

  // Kick Coin & Gifts
  kick_coin: { key: 'kick_coin', outline: '#241103', dark: '#78350f', base: '#d97706', light: '#fde68a', specular: '#ffffff' },
  yt_gift: { key: 'yt_gift', outline: '#261304', dark: '#92400e', base: '#f59e0b', light: '#fef08a', specular: '#ffffff' },
  gift_rose: { key: 'gift_rose', outline: '#290610', dark: '#9f1239', base: '#f43f5e', light: '#fda4af', specular: '#ffffff' },
  gift_other: { key: 'gift_other', outline: '#260412', dark: '#9d174d', base: '#ff2c55', light: '#25f4ee', specular: '#ffffff' },

  // Community & Likes
  follow: { key: 'follow', outline: '#051c2c', dark: '#0369a1', base: '#0ea5e9', light: '#bae6fd', specular: '#ffffff' },
  charity: { key: 'charity', outline: '#290610', dark: '#9f1239', base: '#f43f5e', light: '#fecdd3', specular: '#ffffff' },
  raid: { key: 'raid', outline: '#261204', dark: '#92400e', base: '#f59e0b', light: '#fef08a', specular: '#ffffff' },
  redemption: { key: 'redemption', outline: '#041f29', dark: '#0e7490', base: '#06b6d4', light: '#cffafe', specular: '#ffffff' },
  watch_streak: { key: 'watch_streak', outline: '#2b0f04', dark: '#9a3412', base: '#fb923c', light: '#fed7aa', specular: '#ffffff' },
  share: { key: 'share', outline: '#180a33', dark: '#5b21b6', base: '#a78bfa', light: '#ede9fe', specular: '#ffffff' },
  like: { key: 'like', outline: '#260412', dark: '#be123c', base: '#ff2c55', light: '#fda4af', specular: '#ffffff' },
  default: { key: 'default', outline: '#061a2b', dark: '#0369a1', base: '#38bdf8', light: '#e0f2fe', specular: '#ffffff' },
};

export function parseHexRGB(hex: string): [number, number, number] {
  const s = hex.trim().replace(/^#/, '');
  if (s.length === 3) {
    return [
      parseInt(s[0] + s[0], 16) || 0,
      parseInt(s[1] + s[1], 16) || 0,
      parseInt(s[2] + s[2], 16) || 0,
    ];
  }
  if (s.length !== 6) {
    return [128, 128, 128];
  }
  const n = parseInt(s, 16);
  if (Number.isNaN(n)) return [128, 128, 128];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function mixRGB(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [
    clampByte(a[0] + (b[0] - a[0]) * t),
    clampByte(a[1] + (b[1] - a[1]) * t),
    clampByte(a[2] + (b[2] - a[2]) * t),
  ];
}

export function buildPaletteLUT(palette: PaletteRamp): Uint8Array {
  const stops: [number, number, number][] = [
    parseHexRGB(palette.outline),
    parseHexRGB(palette.dark),
    parseHexRGB(palette.base),
    parseHexRGB(palette.light),
    parseHexRGB(palette.specular),
  ];
  const lut = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const lum = i / 255;
    let seg = 0;
    while (seg < PALETTE_STOPS.length - 2 && lum > PALETTE_STOPS[seg + 1]) {
      seg++;
    }
    const lo = PALETTE_STOPS[seg];
    const hi = PALETTE_STOPS[seg + 1];
    const localT = hi > lo ? (lum - lo) / (hi - lo) : 0;
    const rgb = mixRGB(stops[seg], stops[seg + 1], Math.max(0, Math.min(1, localT)));
    lut[i * 3] = rgb[0];
    lut[i * 3 + 1] = rgb[1];
    lut[i * 3 + 2] = rgb[2];
  }
  return lut;
}

export function applyPaletteRamp(rgba: Uint8ClampedArray, lut: Uint8Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray(rgba.length);
  for (let i = 0; i < rgba.length; i += 4) {
    const a = rgba[i + 3];
    if (a === 0) {
      out[i] = 0;
      out[i + 1] = 0;
      out[i + 2] = 0;
      out[i + 3] = 0;
      continue;
    }
    const lum = Math.max(
      0,
      Math.min(255, Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2])),
    );
    const off = lum * 3;
    out[i] = lut[off];
    out[i + 1] = lut[off + 1];
    out[i + 2] = lut[off + 2];
    out[i + 3] = a;
  }
  return out;
}

function normHex(raw: string | undefined): string {
  return (raw ?? '').toLowerCase().trim();
}

export function resolveTokenPalette(
  token: Pick<DropToken, 'kind' | 'platform' | 'shape' | 'color' | 'accent' | 'glyph' | 'label'>,
): PaletteRamp {
  const kind = (token.kind ?? '').toLowerCase().trim();
  const plat = (token.platform ?? '').toLowerCase().trim();
  const shape = (token.shape ?? '').toLowerCase().trim();
  const color = normHex(token.color);
  const accent = normHex(token.accent);
  const glyph = (token.glyph ?? '').toLowerCase().trim();
  const label = token.label ?? '';

  if (shape === 'kick_coin' || (kind === 'gift' && plat === 'kick')) {
    return TOKEN_PALETTES.kick_coin;
  }

  if (shape === 'twitch_bit' || kind === 'cheer' || kind === 'bits_badge_tier') {
    switch (color) {
      case '#ef4444':
        return TOKEN_PALETTES.bits_10000;
      case '#3b82f6':
        return TOKEN_PALETTES.bits_5000;
      case '#14b8a6':
        return TOKEN_PALETTES.bits_1000;
      case '#94a3b8':
        return TOKEN_PALETTES.bits_1;
      default:
        return TOKEN_PALETTES.bits_100;
    }
  }

  switch (kind) {
    case 'sub':
    case 'resub':
    case 'sub_upgrade':
    case 'gift_sub':
    case 'gift_redemption':
      switch (plat) {
        case 'twitch':
          if (
            (kind === 'sub' || kind === 'resub' || kind === 'sub_upgrade') &&
            (accent === '#facc15' || accent === '#e2e8f0' || /\bT[23]\b/i.test(label))
          ) {
            return TOKEN_PALETTES.sub_twitch_high;
          }
          return TOKEN_PALETTES.sub_twitch;
        case 'youtube':
          return TOKEN_PALETTES.sub_youtube;
        case 'kick':
          return TOKEN_PALETTES.sub_kick;
        case 'tiktok':
          return TOKEN_PALETTES.sub_tiktok;
        default:
          return TOKEN_PALETTES.sub_other;
      }

    case 'super_chat':
      switch (color) {
        case '#ef4444':
          return TOKEN_PALETTES.sc_100;
        case '#ec4899':
          return TOKEN_PALETTES.sc_50;
        case '#f97316':
          return TOKEN_PALETTES.sc_20;
        case '#eab308':
          return TOKEN_PALETTES.sc_10;
        case '#06b6d4':
          return TOKEN_PALETTES.sc_2;
        case '#3b82f6':
          return TOKEN_PALETTES.sc_1;
        default:
          return TOKEN_PALETTES.sc_5;
      }

    case 'super_sticker':
      return TOKEN_PALETTES.yt_gift;

    case 'gift':
      if (plat === 'youtube') return TOKEN_PALETTES.yt_gift;
      if (glyph === 'rose' || color === '#f43f5e') return TOKEN_PALETTES.gift_rose;
      return TOKEN_PALETTES.gift_other;

    case 'follow':
      return TOKEN_PALETTES.follow;
    case 'charity_donation':
      return TOKEN_PALETTES.charity;
    case 'raid':
      return TOKEN_PALETTES.raid;
    case 'redemption':
      return TOKEN_PALETTES.redemption;
    case 'watch_streak':
      return TOKEN_PALETTES.watch_streak;
    case 'share':
      return TOKEN_PALETTES.share;
    case 'like':
      return TOKEN_PALETTES.like;
    default:
      return TOKEN_PALETTES.default;
  }
}

function rgbToHex(rgb: [number, number, number]): string {
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, '0');
  return '#' + toHex(rgb[0]) + toHex(rgb[1]) + toHex(rgb[2]);
}

export function resolveBubblePalette(color: string, rimColor?: string): PaletteRamp {
  const baseRGB = parseHexRGB(color || '#ff2c55');
  const rimRGB = parseHexRGB(rimColor || '#fda4af');
  const darkRGB = mixRGB([12, 8, 18], baseRGB, 0.45);
  const outlineRGB = mixRGB([12, 8, 18], baseRGB, 0.18);
  return {
    key: 'bubble_' + normHex(color) + '_' + normHex(rimColor),
    outline: rgbToHex(outlineRGB),
    dark: rgbToHex(darkRGB),
    base: rgbToHex(baseRGB),
    light: rgbToHex(rimRGB),
    specular: '#ffffff',
  };
}
