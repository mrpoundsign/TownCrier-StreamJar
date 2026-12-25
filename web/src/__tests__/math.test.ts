import { describe, expect, it } from 'vitest';
import {
  acceptSeqState,
  computeCupSig,
  computeFloorBounds,
  hasEnteredCupBelowRim,
  parseStylePatch,
  pointInCupInterior,
  shouldBodyReceiveShake,
  withToken,
} from '../math';
import type { CupPayload } from '../types';

const sampleCup: CupPayload = {
  id: 'mason_jar',
  drop_x_min: 165,
  drop_x_max: 315,
  rim_y: 164,
  walls: [
    { x: 146, y: 164 },
    { x: 112, y: 244 },
    { x: 112, y: 500 },
    { x: 132, y: 526 },
    { x: 348, y: 526 },
    { x: 368, y: 500 },
    { x: 368, y: 244 },
    { x: 334, y: 164 },
  ],
};

describe('withToken', () => {
  it('leaves external http/https and data URIs untouched', () => {
    expect(withToken('https://cdn.example.com/a.png', 'tok', 4)).toBe('https://cdn.example.com/a.png');
    expect(withToken('data:image/png;base64,AAA=', 'tok', 4)).toBe('data:image/png;base64,AAA=');
    expect(withToken('', 'tok', 4)).toBe('');
  });

  it('appends token and cache-bust query params to local paths', () => {
    expect(withToken('/plugins/x/overlay/cups/a.svg', 'abc 1', 'v2')).toBe(
      '/plugins/x/overlay/cups/a.svg?token=abc%201&v=v2',
    );
    expect(withToken('/plugins/x/media/streamjar/custom_gem_sheet?v=123', 'tok')).toBe(
      '/plugins/x/media/streamjar/custom_gem_sheet?v=123&token=tok',
    );
  });
});

describe('computeCupSig', () => {
  it('changes when cup id, walls, or spill flag changes', () => {
    const a = computeCupSig(sampleCup, true);
    const b = computeCupSig(sampleCup, false);
    const c = computeCupSig({ ...sampleCup, id: 'wine_glass' }, true);
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
    expect(computeCupSig(null, true)).toBe('');
  });
});

describe('acceptSeqState', () => {
  it('drops duplicate or older seq within same instance', () => {
    const s0 = { currentInstanceId: 'inst-1', lastSeq: 10 };
    expect(acceptSeqState(s0, { instance_id: 'inst-1', seq: 10 }).accepted).toBe(false);
    expect(acceptSeqState(s0, { instance_id: 'inst-1', seq: 9 }).accepted).toBe(false);
    const ok = acceptSeqState(s0, { instance_id: 'inst-1', seq: 11 });
    expect(ok.accepted).toBe(true);
    expect(ok.state).toEqual({ currentInstanceId: 'inst-1', lastSeq: 11 });
  });

  it('resets sequence watermark on plugin reload instance change', () => {
    const s0 = { currentInstanceId: 'inst-1', lastSeq: 999 };
    const next = acceptSeqState(s0, { instance_id: 'inst-2', seq: 1 });
    expect(next.accepted).toBe(true);
    expect(next.state).toEqual({ currentInstanceId: 'inst-2', lastSeq: 1 });
  });
});

describe('cup geometry helpers', () => {
  it('computes floor bounds from cup walls', () => {
    expect(computeFloorBounds(sampleCup)).toEqual({
      minX: 122,
      maxX: 358,
      floorY: 518,
      rimY: 178,
    });
    expect(computeFloorBounds(null)).toEqual({
      minX: 150,
      maxX: 330,
      floorY: 500,
      rimY: 164,
    });
  });

  it('tests interior points correctly', () => {
    expect(pointInCupInterior(sampleCup.walls, 240, 350)).toBe(true);
    expect(pointInCupInterior(sampleCup.walls, 40, 350)).toBe(false);
    expect(pointInCupInterior(sampleCup.walls, 240, 560)).toBe(false);
    expect(pointInCupInterior([], 240, 350)).toBe(false);
  });
});

describe('parseStylePatch', () => {
  it('converts percentage sliders and parses simplified gem settings', () => {
    const patch = parseStylePatch({
      cup_id: 'wine_glass',
      glass_opacity_pct: 70,
      gravity: 1.45,
      bounciness_pct: 50,
      drop_shake_pct: 25,
      allow_spill: false,
      gem_style: 'custom_3x3',
      custom_gem_colorize: false,
      custom_gem_icons: true,
      avatar_mode: 'subs_and_follows',
    });
    expect(patch).toEqual({
      cup_id: 'wine_glass',
      glass_opacity: 0.7,
      gravity: 1.45,
      restitution: 0.5,
      drop_shake: 0.25,
      allow_spill: false,
      gem_style: 'custom_3x3',
      custom_gem_colorize: false,
      custom_gem_icons: true,
      avatar_mode: 'subs_and_follows',
    });
  });

  it('falls back safely on invalid gem_style and avatar_mode values', () => {
    expect(parseStylePatch({ gem_style: 'bogus', avatar_mode: 'invalid' })).toEqual({
      gem_style: 'default',
      avatar_mode: 'subs',
    });
    expect(parseStylePatch({ avatar_mode: 'follows' })).toEqual({ avatar_mode: 'follows' });
    expect(parseStylePatch({ avatar_mode: 'off' })).toEqual({ avatar_mode: 'off' });
    expect(parseStylePatch({ gem_style: 'pixel' })).toEqual({ gem_style: 'pixel' });
    expect(parseStylePatch({ gem_style: 'crystal' })).toEqual({ gem_style: 'crystal' });
    expect(parseStylePatch({ gem_style: 'bezel' })).toEqual({ gem_style: 'bezel' });
    expect(parseStylePatch({ gem_style: 'custom_single' })).toEqual({ gem_style: 'custom_single' });
  });
});

describe('shake rim gating helpers', () => {
  it('ignores shake while a new drop is at or above the rim', () => {
    expect(hasEnteredCupBelowRim(100, 164)).toBe(false);
    expect(hasEnteredCupBelowRim(164, 164)).toBe(false);
    expect(hasEnteredCupBelowRim(164.1, 164)).toBe(true);

    expect(shouldBodyReceiveShake(80, 164, false)).toBe(false);
    expect(shouldBodyReceiveShake(164, 164, false)).toBe(false);
    expect(shouldBodyReceiveShake(180, 164, false)).toBe(true);
    expect(shouldBodyReceiveShake(120, 164, true)).toBe(true);
  });
});
