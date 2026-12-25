import { describe, expect, it } from 'vitest';
import {
  GEM_3X3_V1_COLS,
  GEM_3X3_V1_FILENAME,
  GEM_3X3_V1_ROWS,
  GEM_3X3_V1_SLOTS,
  builtInSkinSheetURL,
  computeAlphaBounds,
  effectiveShouldColorize,
  normalizeGemStyle,
  resolveActiveCellKey,
  resolveShapeSlot,
  shouldDrawGiftBowBadge,
  shouldDrawOverlayGlyph,
  shouldDrawRemoteOnGem,
} from '../gems';

describe('GEM_3X3_V1 metadata', () => {
  it('defines a complete 3x3 grid with 9 unique keys and coordinates', () => {
    expect(GEM_3X3_V1_COLS).toBe(3);
    expect(GEM_3X3_V1_ROWS).toBe(3);
    expect(GEM_3X3_V1_FILENAME).toBe('streamjar-gems-v1-3x3.png');
    expect(GEM_3X3_V1_SLOTS).toHaveLength(9);

    const keys = new Set<string>();
    const coords = new Set<string>();
    for (const s of GEM_3X3_V1_SLOTS) {
      expect(s.col).toBeGreaterThanOrEqual(0);
      expect(s.col).toBeLessThan(3);
      expect(s.row).toBeGreaterThanOrEqual(0);
      expect(s.row).toBeLessThan(3);
      keys.add(s.key);
      coords.add(`${s.col},${s.row}`);
    }
    expect(keys.size).toBe(9);
    expect(coords.size).toBe(9);
  });
});

describe('gem style normalization & routing', () => {
  it('normalizes style values and maps built-in skin URLs', () => {
    expect(normalizeGemStyle('default')).toBe('default');
    expect(normalizeGemStyle('crystal')).toBe('crystal');
    expect(normalizeGemStyle('pixel')).toBe('pixel');
    expect(normalizeGemStyle('bezel')).toBe('bezel');
    expect(normalizeGemStyle('custom_3x3')).toBe('custom_3x3');
    expect(normalizeGemStyle('custom_single')).toBe('custom_single');
    expect(normalizeGemStyle('bogus')).toBe('default');

    expect(builtInSkinSheetURL('crystal')).toBe('/plugins/com.github.mrpoundsign.streamjar/overlay/skins/crystal.png');
    expect(builtInSkinSheetURL('pixel')).toBe('/plugins/com.github.mrpoundsign.streamjar/overlay/skins/pixel.png');
    expect(builtInSkinSheetURL('bezel')).toBe('/plugins/com.github.mrpoundsign.streamjar/overlay/skins/bezel.png');
    expect(builtInSkinSheetURL('default')).toBe('');
    expect(builtInSkinSheetURL('custom_3x3')).toBe('');
  });

  it('determines colorize mode cleanly across all styles', () => {
    expect(effectiveShouldColorize('default', true)).toBe(false);
    expect(effectiveShouldColorize('crystal', false)).toBe(true);
    expect(effectiveShouldColorize('pixel', false)).toBe(true);
    expect(effectiveShouldColorize('bezel', false)).toBe(true);
    expect(effectiveShouldColorize('custom_3x3', true)).toBe(true);
    expect(effectiveShouldColorize('custom_3x3', false)).toBe(false);
    expect(effectiveShouldColorize('custom_single', true)).toBe(true);
    expect(effectiveShouldColorize('custom_single', false)).toBe(false);
  });

  it('resolves shape slots and active cell keys', () => {
    expect(resolveShapeSlot({ shape: 'circle' })).toBe('circle');
    expect(resolveShapeSlot({ shape: 'box' })).toBe('box');
    expect(resolveShapeSlot({ shape: 'twitch_bit' })).toBe('twitch_bit');
    expect(resolveShapeSlot({ shape: 'kick_coin' })).toBe('kick_coin');
    expect(resolveShapeSlot({ shape: 'hex' })).toBe('hex');
    expect(resolveShapeSlot({ shape: 'heart' })).toBe('heart');
    expect(resolveShapeSlot({ shape: 'shield' })).toBe('shield');
    expect(resolveShapeSlot({ shape: 'gem' })).toBe('gem');
    expect(resolveShapeSlot({ shape: 'star' })).toBe('gem');

    expect(resolveActiveCellKey({ shape: 'hex' }, 'default')).toBeNull();
    expect(resolveActiveCellKey({ shape: 'hex' }, 'crystal')).toBe('hex');
    expect(resolveActiveCellKey({ shape: 'hex' }, 'custom_3x3')).toBe('hex');
    expect(resolveActiveCellKey({ shape: 'hex' }, 'custom_single')).toBe('single');
  });
});

describe('computeAlphaBounds & icon overlay helpers', () => {
  it('trims transparent padding and returns null for empty cells', () => {
    const blank = new Uint8ClampedArray(4 * 4 * 4);
    expect(computeAlphaBounds(blank, 4, 4)).toBeNull();

    const w = 6;
    const h = 5;
    const data = new Uint8ClampedArray(w * h * 4);
    const setAlpha = (x: number, y: number, a: number) => {
      data[(y * w + x) * 4 + 3] = a;
    };
    setAlpha(0, 0, 8);
    setAlpha(2, 1, 200);
    setAlpha(4, 3, 255);
    expect(computeAlphaBounds(data, w, h, 8)).toEqual({ x: 2, y: 1, width: 3, height: 3 });
  });

  it('toggles glyphs, gift bow badge, and remote framing cleanly', () => {
    expect(shouldDrawOverlayGlyph('platform_twitch', true)).toBe(true);
    expect(shouldDrawOverlayGlyph('coin', true)).toBe(true);
    expect(shouldDrawOverlayGlyph('twitch_bit', true)).toBe(false);
    expect(shouldDrawOverlayGlyph('platform_twitch', false)).toBe(false);

    expect(shouldDrawGiftBowBadge('gift', true)).toBe(true);
    expect(shouldDrawGiftBowBadge('gift', false)).toBe(false);

    expect(shouldDrawRemoteOnGem(true, true)).toBe(true);
    expect(shouldDrawRemoteOnGem(true, false)).toBe(false);
    expect(shouldDrawRemoteOnGem(false, true)).toBe(false);
  });
});
