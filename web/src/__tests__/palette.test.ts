import { describe, expect, it } from 'vitest';
import {
  TOKEN_PALETTES,
  applyPaletteRamp,
  buildPaletteLUT,
  parseHexRGB,
  resolveBubblePalette,
  resolveTokenPalette,
} from '../palette';

describe('parseHexRGB', () => {
  it('parses 6-digit and 3-digit hex values and handles invalid inputs', () => {
    expect(parseHexRGB('#9146ff')).toEqual([145, 70, 255]);
    expect(parseHexRGB('f0a')).toEqual([255, 0, 170]);
    expect(parseHexRGB('invalid')).toEqual([128, 128, 128]);
  });
});

describe('buildPaletteLUT & applyPaletteRamp', () => {
  it('maps black to outline, white to specular, and preserves alpha', () => {
    const lut = buildPaletteLUT({
      key: 'test',
      outline: '#102030',
      dark: '#304050',
      base: '#9146ff',
      light: '#d8b4fe',
      specular: '#ffffff',
    });
    expect(lut).toHaveLength(256 * 3);

    // Black (opaque), White (opaque), Transparent pixel
    const input = new Uint8ClampedArray([
      0, 0, 0, 255,
      255, 255, 255, 200,
      128, 128, 128, 0,
    ]);
    const out = applyPaletteRamp(input, lut);
    expect(Array.from(out.slice(0, 4))).toEqual([0x10, 0x20, 0x30, 255]);
    expect(Array.from(out.slice(4, 8))).toEqual([255, 255, 255, 200]);
    expect(Array.from(out.slice(8, 12))).toEqual([0, 0, 0, 0]);
  });
});

describe('resolveTokenPalette', () => {
  it('resolves distinct palettes for platforms, high-tier subs, bits, super chats, and gifts', () => {
    expect(resolveTokenPalette({ kind: 'sub', platform: 'twitch', shape: 'circle', accent: '#ffffff' })).toBe(TOKEN_PALETTES.sub_twitch);
    expect(resolveTokenPalette({ kind: 'resub', platform: 'twitch', shape: 'circle', accent: '#facc15', label: 'T3 Resub' })).toBe(TOKEN_PALETTES.sub_twitch_high);
    expect(resolveTokenPalette({ kind: 'sub', platform: 'youtube', shape: 'circle' })).toBe(TOKEN_PALETTES.sub_youtube);
    expect(resolveTokenPalette({ kind: 'sub', platform: 'kick', shape: 'circle' })).toBe(TOKEN_PALETTES.sub_kick);
    expect(resolveTokenPalette({ kind: 'sub', platform: 'tiktok', shape: 'circle' })).toBe(TOKEN_PALETTES.sub_tiktok);
    expect(resolveTokenPalette({ kind: 'gift_sub', platform: 'youtube', shape: 'box' })).toBe(TOKEN_PALETTES.sub_youtube);

    expect(resolveTokenPalette({ kind: 'cheer', platform: 'twitch', shape: 'twitch_bit', color: '#94a3b8' })).toBe(TOKEN_PALETTES.bits_1);
    expect(resolveTokenPalette({ kind: 'cheer', platform: 'twitch', shape: 'twitch_bit', color: '#a855f7' })).toBe(TOKEN_PALETTES.bits_100);
    expect(resolveTokenPalette({ kind: 'cheer', platform: 'twitch', shape: 'twitch_bit', color: '#14b8a6' })).toBe(TOKEN_PALETTES.bits_1000);
    expect(resolveTokenPalette({ kind: 'cheer', platform: 'twitch', shape: 'twitch_bit', color: '#3b82f6' })).toBe(TOKEN_PALETTES.bits_5000);
    expect(resolveTokenPalette({ kind: 'cheer', platform: 'twitch', shape: 'twitch_bit', color: '#ef4444' })).toBe(TOKEN_PALETTES.bits_10000);

    expect(resolveTokenPalette({ kind: 'super_chat', platform: 'youtube', shape: 'circle', color: '#3b82f6' })).toBe(TOKEN_PALETTES.sc_1);
    expect(resolveTokenPalette({ kind: 'super_chat', platform: 'youtube', shape: 'circle', color: '#06b6d4' })).toBe(TOKEN_PALETTES.sc_2);
    expect(resolveTokenPalette({ kind: 'super_chat', platform: 'youtube', shape: 'circle', color: '#10b981' })).toBe(TOKEN_PALETTES.sc_5);
    expect(resolveTokenPalette({ kind: 'super_chat', platform: 'youtube', shape: 'circle', color: '#eab308' })).toBe(TOKEN_PALETTES.sc_10);
    expect(resolveTokenPalette({ kind: 'super_chat', platform: 'youtube', shape: 'circle', color: '#f97316' })).toBe(TOKEN_PALETTES.sc_20);
    expect(resolveTokenPalette({ kind: 'super_chat', platform: 'youtube', shape: 'circle', color: '#ec4899' })).toBe(TOKEN_PALETTES.sc_50);
    expect(resolveTokenPalette({ kind: 'super_chat', platform: 'youtube', shape: 'circle', color: '#ef4444' })).toBe(TOKEN_PALETTES.sc_100);

    expect(resolveTokenPalette({ kind: 'gift', platform: 'kick', shape: 'kick_coin' })).toBe(TOKEN_PALETTES.kick_coin);
    expect(resolveTokenPalette({ kind: 'super_sticker', platform: 'youtube', shape: 'hex' })).toBe(TOKEN_PALETTES.yt_gift);
    expect(resolveTokenPalette({ kind: 'gift', platform: 'tiktok', shape: 'circle', glyph: 'rose', color: '#f43f5e' })).toBe(TOKEN_PALETTES.gift_rose);
    expect(resolveTokenPalette({ kind: 'gift', platform: 'tiktok', shape: 'hex', glyph: 'gift' })).toBe(TOKEN_PALETTES.gift_other);
    expect(resolveTokenPalette({ kind: 'follow', platform: 'twitch', shape: 'circle' })).toBe(TOKEN_PALETTES.follow);
    expect(resolveTokenPalette({ kind: 'charity_donation', platform: 'twitch', shape: 'heart' })).toBe(TOKEN_PALETTES.charity);
    expect(resolveTokenPalette({ kind: 'raid', platform: 'twitch', shape: 'shield' })).toBe(TOKEN_PALETTES.raid);
    expect(resolveTokenPalette({ kind: 'redemption', platform: 'twitch', shape: 'circle' })).toBe(TOKEN_PALETTES.redemption);
    expect(resolveTokenPalette({ kind: 'watch_streak', platform: 'twitch', shape: 'circle' })).toBe(TOKEN_PALETTES.watch_streak);
    expect(resolveTokenPalette({ kind: 'share', platform: 'tiktok', shape: 'hex' })).toBe(TOKEN_PALETTES.share);
    expect(resolveTokenPalette({ kind: 'like', platform: 'tiktok', shape: 'heart' })).toBe(TOKEN_PALETTES.like);
    expect(resolveTokenPalette({ kind: 'unknown', platform: 'custom', shape: 'gem' })).toBe(TOKEN_PALETTES.default);
  });

  it('builds a dynamic palette ramp for bubbles', () => {
    const pal = resolveBubblePalette('#53fc18', '#bbf7d0');
    expect(pal.base).toBe('#53fc18');
    expect(pal.light).toBe('#bbf7d0');
    expect(pal.specular).toBe('#ffffff');
  });
});
