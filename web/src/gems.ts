import type {
  AlphaBounds,
  AvatarMode,
  DropToken,
  GemCellKey,
  GemShapeSlotKey,
  GemSlotDef,
  GemStyle,
  SlicedGemCell,
} from './types';

export const GEM_3X3_V1_COLS = 3;
export const GEM_3X3_V1_ROWS = 3;
export const GEM_3X3_V1_FILENAME = 'streamjar-gems-v1-3x3.png';

export const BUILT_IN_GEM_STYLES = ['crystal', 'pixel', 'bezel'] as const;
export const SKIN_BASE_PATH = '/plugins/com.github.mrpoundsign.streamjar/overlay/skins/';

export const GEM_3X3_V1_SLOTS: readonly GemSlotDef<GemShapeSlotKey>[] = [
  // Row 0
  { key: 'circle', label: 'Circle Coin', col: 0, row: 0, overlayNote: 'Subs, SC, Follow, Pts' },
  { key: 'box', label: 'Gift Sub Square', col: 1, row: 0, overlayNote: 'All gift subs + bow' },
  { key: 'twitch_bit', label: 'Bit Crystal', col: 2, row: 0, overlayNote: 'All 5 Bit tiers' },
  // Row 1
  { key: 'kick_coin', label: 'Kick Coin', col: 0, row: 1, overlayNote: 'Kick K emblem' },
  { key: 'hex', label: 'Hex Gem', col: 1, row: 1, overlayNote: 'Gifts, Stickers, Share' },
  { key: 'heart', label: 'Heart', col: 2, row: 1, overlayNote: 'Charity & Like tokens' },
  // Row 2
  { key: 'shield', label: 'Shield', col: 0, row: 2, overlayNote: 'Raids' },
  { key: 'bubble', label: 'Fizzy Bubble', col: 1, row: 2, overlayNote: 'Rising drink bubbles' },
  { key: 'gem', label: 'Octagon Gem', col: 2, row: 2, overlayNote: 'Default fallback' },
] as const;

export function normalizeGemStyle(raw: unknown): GemStyle {
  switch (raw) {
    case 'crystal':
    case 'pixel':
    case 'bezel':
    case 'custom_3x3':
    case 'custom_single':
      return raw;
    default:
      return 'default';
  }
}

export function isBuiltInGemStyle(style: GemStyle): style is (typeof BUILT_IN_GEM_STYLES)[number] {
  return style === 'crystal' || style === 'pixel' || style === 'bezel';
}

export function isCustomGemStyle(style: GemStyle): boolean {
  return style === 'custom_3x3' || style === 'custom_single';
}

export function builtInSkinSheetURL(style: GemStyle): string {
  return isBuiltInGemStyle(style) ? `${SKIN_BASE_PATH}${style}.png` : '';
}

export function effectiveShouldColorize(style: GemStyle, customColorize: boolean): boolean {
  if (isBuiltInGemStyle(style)) return true;
  if (isCustomGemStyle(style)) return customColorize;
  return false;
}

export function resolveShapeSlot(token: Pick<DropToken, 'shape'>): GemShapeSlotKey {
  switch ((token.shape ?? '').toLowerCase().trim()) {
    case 'box':
      return 'box';
    case 'twitch_bit':
      return 'twitch_bit';
    case 'kick_coin':
      return 'kick_coin';
    case 'hex':
      return 'hex';
    case 'heart':
      return 'heart';
    case 'shield':
      return 'shield';
    case 'gem':
    case 'star':
      return 'gem';
    default:
      return 'circle';
  }
}

export function resolveActiveCellKey(token: Pick<DropToken, 'shape'>, style: GemStyle): GemCellKey | null {
  if (style === 'default') return null;
  if (style === 'custom_single') return 'single';
  return resolveShapeSlot(token);
}

export function shouldDrawOverlayGlyph(glyph: string | undefined, showIcons: boolean): boolean {
  if (!showIcons) return false;
  const g = (glyph ?? '').trim();
  return g !== '' && g !== 'twitch_bit';
}

export function shouldDrawGiftBowBadge(badge: string | undefined, showIcons: boolean): boolean {
  return badge === 'gift' && showIcons;
}

export function shouldDrawRemoteOnGem(hasCustomCell: boolean, showIcons: boolean): boolean {
  return hasCustomCell && showIcons;
}

export function normalizeAvatarMode(raw: unknown): AvatarMode {
  switch (typeof raw === 'string' ? raw.toLowerCase().trim() : '') {
    case 'off':
      return 'off';
    case 'subs':
      return 'subs';
    case 'follows':
      return 'follows';
    case 'subs_and_follows':
      return 'subs_and_follows';
    default:
      return 'subs';
  }
}

export function shouldUseAvatarForToken(
  token: Pick<DropToken, 'kind'>,
  mode: AvatarMode,
  showIcons: boolean,
): boolean {
  if (!showIcons || mode === 'off') return false;
  switch ((token.kind ?? '').toLowerCase().trim()) {
    case 'sub':
    case 'resub':
    case 'sub_upgrade':
    case 'gift_sub':
    case 'gift_redemption':
      return mode === 'subs' || mode === 'subs_and_follows';
    case 'follow':
      return mode === 'follows' || mode === 'subs_and_follows';
    default:
      return false;
  }
}

export function resolveTokenAvatarURL(
  token: Pick<DropToken, 'avatar_url' | 'platform' | 'user_name' | 'channel'>,
  authToken: string,
): string {
  const direct = (token.avatar_url ?? '').trim();
  if (direct && !/\s/.test(direct) && /^https?:\/\//i.test(direct)) {
    return direct;
  }
  const plat = (token.platform ?? '').toLowerCase().trim();
  const userName = (token.user_name ?? '').trim();
  if ((plat === 'twitch' || plat === 'kick') && userName !== '') {
    const q = new URLSearchParams();
    q.set('platform', plat);
    q.set('user', userName);
    const channel = (token.channel ?? '').trim();
    if (channel) q.set('channel', channel);
    if (authToken) q.set('token', authToken);
    return '/api/overlay/avatar?' + q.toString();
  }
  return '';
}

export function shouldDrawFollowPlusBadge(
  kind: string | undefined,
  hasAvatar: boolean,
  showIcons: boolean,
): boolean {
  return showIcons && hasAvatar && (kind ?? '').toLowerCase().trim() === 'follow';
}

export function computeAlphaBounds(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  threshold = 8,
): AlphaBounds | null {
  if (width <= 0 || height <= 0 || data.length < width * height * 4) {
    return null;
  }
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    const rowOff = y * width * 4;
    for (let x = 0; x < width; x++) {
      const a = data[rowOff + x * 4 + 3];
      if (a > threshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return null;
  }
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

function extractTrimmedCellCanvas(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
): SlicedGemCell {
  const rw = Math.max(1, Math.round(sw));
  const rh = Math.max(1, Math.round(sh));

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = rw;
  rawCanvas.height = rh;
  const rawCtx = rawCanvas.getContext('2d');
  if (!rawCtx) {
    return { canvas: null, empty: true, bounds: null };
  }
  rawCtx.drawImage(img, sx, sy, sw, sh, 0, 0, rw, rh);

  let bounds: AlphaBounds | null;
  try {
    const imgData = rawCtx.getImageData(0, 0, rw, rh);
    bounds = computeAlphaBounds(imgData.data, rw, rh);
  } catch {
    return {
      canvas: rawCanvas,
      empty: false,
      bounds: { x: 0, y: 0, width: rw, height: rh },
    };
  }

  if (!bounds) {
    return { canvas: null, empty: true, bounds: null };
  }

  const trimCanvas = document.createElement('canvas');
  trimCanvas.width = bounds.width;
  trimCanvas.height = bounds.height;
  const trimCtx = trimCanvas.getContext('2d');
  if (!trimCtx) {
    return { canvas: rawCanvas, empty: false, bounds };
  }
  trimCtx.drawImage(
    rawCanvas,
    bounds.x,
    bounds.y,
    bounds.width,
    bounds.height,
    0,
    0,
    bounds.width,
    bounds.height,
  );
  return { canvas: trimCanvas, empty: false, bounds };
}

export function sliceGemSheet(img: HTMLImageElement, singleMode: boolean): Map<GemCellKey, SlicedGemCell> {
  const out = new Map<GemCellKey, SlicedGemCell>();
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (iw <= 0 || ih <= 0) {
    return out;
  }

  if (singleMode) {
    out.set('single', extractTrimmedCellCanvas(img, 0, 0, iw, ih));
    return out;
  }

  const cw = iw / GEM_3X3_V1_COLS;
  const ch = ih / GEM_3X3_V1_ROWS;
  for (const def of GEM_3X3_V1_SLOTS) {
    out.set(def.key, extractTrimmedCellCanvas(img, def.col * cw, def.row * ch, cw, ch));
  }
  return out;
}
