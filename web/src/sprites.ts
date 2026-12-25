import type { DropToken, PaletteRamp } from './types';
import { shouldDrawGiftBowBadge, shouldDrawOverlayGlyph } from './gems';
import { applyPaletteRamp, buildPaletteLUT, resolveTokenPalette } from './palette';

export interface CachedSprite {
  canvas: HTMLCanvasElement;
  size: number;
}

const lutCache = new Map<string, Uint8Array>();

function getLUT(palette: PaletteRamp): Uint8Array {
  const cached = lutCache.get(palette.key);
  if (cached) return cached;
  const lut = buildPaletteLUT(palette);
  if (lutCache.size > 64) lutCache.clear();
  lutCache.set(palette.key, lut);
  return lut;
}

export function drawHeartPath(c: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const s = size;
  c.beginPath();
  c.moveTo(x, y + s * 0.65);
  c.bezierCurveTo(x - s * 1.15, y + s * 0.05, x - s * 1.0, y - s * 0.9, x, y - s * 0.28);
  c.bezierCurveTo(x + s * 1.0, y - s * 0.9, x + s * 1.15, y + s * 0.05, x, y + s * 0.65);
  c.closePath();
}

export function drawPolygonPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  sides: number,
  rot: number,
): void {
  c.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rot + (i * Math.PI * 2) / sides;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
}

export function drawStarPath(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number,
  points: number,
): void {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = -Math.PI / 2 + (i * Math.PI) / points;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r;
    if (i === 0) c.moveTo(px, py);
    else c.lineTo(px, py);
  }
  c.closePath();
}

function drawKickKPath(c: CanvasRenderingContext2D, r: number, ox = 0, oy = 0): void {
  c.beginPath();
  c.moveTo(ox - r * 0.33, oy - r * 0.43);
  c.lineTo(ox - r * 0.07, oy - r * 0.43);
  c.lineTo(ox - r * 0.07, oy - r * 0.14);
  c.lineTo(ox + r * 0.13, oy - r * 0.43);
  c.lineTo(ox + r * 0.37, oy - r * 0.43);
  c.lineTo(ox + r * 0.12, oy);
  c.lineTo(ox + r * 0.37, oy + r * 0.41);
  c.lineTo(ox + r * 0.13, oy + r * 0.41);
  c.lineTo(ox - r * 0.07, oy + r * 0.14);
  c.lineTo(ox - r * 0.07, oy + r * 0.41);
  c.lineTo(ox - r * 0.33, oy + r * 0.41);
  c.closePath();
}

export function drawGlyph(c: CanvasRenderingContext2D, glyph: string | undefined, r: number, accent: string): void {
  c.save();
  c.fillStyle = accent || '#f8fafc';
  c.strokeStyle = accent || '#f8fafc';
  c.lineWidth = Math.max(1.8, r * 0.11);
  c.lineCap = 'round';
  c.lineJoin = 'round';

  switch (glyph) {
    case 'heart':
      drawHeartPath(c, 0, r * 0.05, r * 0.42);
      c.fill();
      break;
    case 'rose':
      c.beginPath();
      c.arc(0, -r * 0.08, r * 0.28, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(0, r * 0.2);
      c.lineTo(0, r * 0.5);
      c.moveTo(0, r * 0.36);
      c.lineTo(r * 0.18, r * 0.26);
      c.stroke();
      break;
    case 'gem':
      c.beginPath();
      c.moveTo(0, -r * 0.44);
      c.lineTo(r * 0.36, -r * 0.04);
      c.lineTo(0, r * 0.44);
      c.lineTo(-r * 0.36, -r * 0.04);
      c.closePath();
      c.fill();
      break;
    case 'gift':
      c.strokeRect(-r * 0.34, -r * 0.26, r * 0.68, r * 0.58);
      c.beginPath();
      c.moveTo(0, -r * 0.26);
      c.lineTo(0, r * 0.32);
      c.moveTo(-r * 0.34, -r * 0.04);
      c.lineTo(r * 0.34, -r * 0.04);
      c.stroke();
      break;
    case 'crown':
      c.beginPath();
      c.moveTo(-r * 0.36, r * 0.24);
      c.lineTo(-r * 0.40, -r * 0.20);
      c.lineTo(-r * 0.16, r * 0.02);
      c.lineTo(0, -r * 0.30);
      c.lineTo(r * 0.16, r * 0.02);
      c.lineTo(r * 0.40, -r * 0.20);
      c.lineTo(r * 0.36, r * 0.24);
      c.closePath();
      c.fill();
      break;
    case 'shield':
      c.beginPath();
      c.moveTo(0, -r * 0.38);
      c.lineTo(r * 0.32, -r * 0.22);
      c.lineTo(r * 0.24, r * 0.18);
      c.lineTo(0, r * 0.40);
      c.lineTo(-r * 0.24, r * 0.18);
      c.lineTo(-r * 0.32, -r * 0.22);
      c.closePath();
      c.stroke();
      break;
    case 'bolt':
      c.beginPath();
      c.moveTo(r * 0.08, -r * 0.40);
      c.lineTo(-r * 0.24, r * 0.04);
      c.lineTo(r * 0.02, r * 0.04);
      c.lineTo(-r * 0.10, r * 0.40);
      c.lineTo(r * 0.26, -r * 0.06);
      c.lineTo(0, -r * 0.06);
      c.closePath();
      c.fill();
      break;
    case 'flame':
      c.beginPath();
      c.moveTo(0, -r * 0.40);
      c.quadraticCurveTo(r * 0.34, -r * 0.02, r * 0.22, r * 0.24);
      c.quadraticCurveTo(0, r * 0.42, -r * 0.22, r * 0.24);
      c.quadraticCurveTo(-r * 0.34, -r * 0.02, 0, -r * 0.40);
      c.fill();
      break;
    case 'platform_twitch': {
      c.fillStyle = accent || '#ffffff';
      c.beginPath();
      c.moveTo(-r * 0.36, -r * 0.44);
      c.lineTo(r * 0.42, -r * 0.44);
      c.lineTo(r * 0.42, r * 0.14);
      c.lineTo(r * 0.14, r * 0.42);
      c.lineTo(-r * 0.06, r * 0.42);
      c.lineTo(-r * 0.24, r * 0.56);
      c.lineTo(-r * 0.24, r * 0.42);
      c.lineTo(-r * 0.42, r * 0.42);
      c.lineTo(-r * 0.42, -r * 0.26);
      c.closePath();
      c.fill();
      c.fillStyle = '#9146ff';
      c.fillRect(-r * 0.10, -r * 0.22, r * 0.12, r * 0.30);
      c.fillRect(r * 0.14, -r * 0.22, r * 0.12, r * 0.30);
      break;
    }
    case 'platform_youtube': {
      c.fillStyle = accent || '#ffffff';
      c.beginPath();
      c.roundRect(-r * 0.46, -r * 0.32, r * 0.92, r * 0.64, r * 0.18);
      c.fill();
      c.fillStyle = '#ff0033';
      c.beginPath();
      c.moveTo(-r * 0.12, -r * 0.17);
      c.lineTo(r * 0.22, 0);
      c.lineTo(-r * 0.12, r * 0.17);
      c.closePath();
      c.fill();
      break;
    }
    case 'platform_kick': {
      c.fillStyle = accent || '#052e16';
      c.beginPath();
      c.moveTo(-r * 0.36, -r * 0.42);
      c.lineTo(-r * 0.08, -r * 0.42);
      c.lineTo(-r * 0.08, -r * 0.14);
      c.lineTo(r * 0.12, -r * 0.42);
      c.lineTo(r * 0.38, -r * 0.42);
      c.lineTo(r * 0.12, 0);
      c.lineTo(r * 0.38, r * 0.42);
      c.lineTo(r * 0.12, r * 0.42);
      c.lineTo(-r * 0.08, r * 0.14);
      c.lineTo(-r * 0.08, r * 0.42);
      c.lineTo(-r * 0.36, r * 0.42);
      c.closePath();
      c.fill();
      break;
    }
    case 'platform_tiktok': {
      const drawNote = (ox: number, oy: number, col: string): void => {
        c.save();
        c.translate(ox, oy);
        c.fillStyle = col;
        c.beginPath();
        c.arc(-r * 0.10, r * 0.24, r * 0.20, 0, Math.PI * 2);
        c.fill();
        c.fillRect(r * 0.02, -r * 0.40, r * 0.13, r * 0.64);
        c.beginPath();
        c.moveTo(r * 0.02, -r * 0.40);
        c.quadraticCurveTo(r * 0.32, -r * 0.36, r * 0.36, -r * 0.10);
        c.lineTo(r * 0.22, -r * 0.06);
        c.quadraticCurveTo(r * 0.18, -r * 0.22, r * 0.02, -r * 0.24);
        c.closePath();
        c.fill();
        c.restore();
      };
      drawNote(-r * 0.07, -r * 0.04, '#25f4ee');
      drawNote(r * 0.07, r * 0.04, '#ff2c55');
      drawNote(0, 0, '#ffffff');
      break;
    }
    case 'follow': {
      c.fillStyle = accent || '#e0f2fe';
      c.beginPath();
      c.arc(-r * 0.10, -r * 0.18, r * 0.19, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.moveTo(-r * 0.42, r * 0.38);
      c.quadraticCurveTo(-r * 0.42, r * 0.08, -r * 0.10, r * 0.08);
      c.quadraticCurveTo(r * 0.22, r * 0.08, r * 0.22, r * 0.38);
      c.closePath();
      c.fill();
      c.strokeStyle = '#ffffff';
      c.lineWidth = Math.max(2, r * 0.12);
      c.beginPath();
      c.moveTo(r * 0.32, -r * 0.24);
      c.lineTo(r * 0.32, r * 0.10);
      c.moveTo(r * 0.15, -r * 0.07);
      c.lineTo(r * 0.49, -r * 0.07);
      c.stroke();
      break;
    }
    case 'yt_gift': {
      c.fillStyle = '#fde047';
      c.beginPath();
      c.moveTo(0, -r * 0.42);
      c.lineTo(r * 0.34, -r * 0.12);
      c.lineTo(r * 0.22, r * 0.36);
      c.lineTo(-r * 0.22, r * 0.36);
      c.lineTo(-r * 0.34, -r * 0.12);
      c.closePath();
      c.fill();
      c.fillStyle = 'rgba(255,255,255,0.65)';
      c.beginPath();
      c.moveTo(0, -r * 0.42);
      c.lineTo(r * 0.18, -r * 0.12);
      c.lineTo(-r * 0.18, -r * 0.12);
      c.closePath();
      c.fill();
      break;
    }
    case 'kick_coin': {
      c.fillStyle = '#052e16';
      drawKickKPath(c, r, r * 0.02, r * 0.02);
      c.fill();
      c.fillStyle = '#53fc18';
      drawKickKPath(c, r, 0, 0);
      c.fill();
      break;
    }
    case 'twitch_bit':
      break;
    case 'coin':
      c.font = 'bold ' + Math.round(r * 0.72) + 'px "Segoe UI", system-ui, sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('$', 0, r * 0.04);
      break;
    default:
      drawStarPath(c, 0, 0, r * 0.40, r * 0.19, 5);
      c.fill();
      break;
  }
  c.restore();
}

export function drawGiftBowBadge(c: CanvasRenderingContext2D, r: number): void {
  c.save();
  c.translate(r * 0.56, -r * 0.56);
  c.fillStyle = '#facc15';
  c.strokeStyle = '#713f12';
  c.lineWidth = Math.max(1.2, r * 0.06);
  c.beginPath();
  c.ellipse(-r * 0.14, 0, r * 0.16, r * 0.11, -0.45, 0, Math.PI * 2);
  c.ellipse(r * 0.14, 0, r * 0.16, r * 0.11, 0.45, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.beginPath();
  c.arc(0, 0, r * 0.08, 0, Math.PI * 2);
  c.fill();
  c.stroke();
  c.restore();
}

export function drawFollowPlusBadge(c: CanvasRenderingContext2D, r: number): void {
  const br = Math.max(5.5, r * 0.25);
  c.save();
  c.translate(r * 0.56, -r * 0.56);
  c.fillStyle = '#0284c7';
  c.strokeStyle = '#0f172a';
  c.lineWidth = Math.max(1.2, r * 0.07);
  c.beginPath();
  c.arc(0, 0, br, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  c.strokeStyle = '#ffffff';
  c.lineWidth = Math.max(1.6, br * 0.34);
  c.lineCap = 'round';
  const arm = br * 0.48;
  c.beginPath();
  c.moveTo(-arm, 0);
  c.lineTo(arm, 0);
  c.moveTo(0, -arm);
  c.lineTo(0, arm);
  c.stroke();
  c.restore();
}

export function drawAvatarMedallion(
  c: CanvasRenderingContext2D,
  img: HTMLImageElement,
  r: number,
  ringColor?: string,
): void {
  const avR = r * 0.64;
  const diam = avR * 2;
  const nw = img.naturalWidth || img.width || 1;
  const nh = img.naturalHeight || img.height || 1;
  const scale = Math.max(diam / nw, diam / nh);
  const dw = nw * scale;
  const dh = nh * scale;

  c.save();
  c.beginPath();
  c.arc(0, 0, avR, 0, Math.PI * 2);
  c.closePath();
  c.clip();
  c.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  c.restore();

  c.save();
  c.shadowColor = 'rgba(2, 6, 23, 0.5)';
  c.shadowBlur = 3;
  c.shadowOffsetY = 1;
  c.beginPath();
  c.arc(0, 0, avR, 0, Math.PI * 2);
  c.lineWidth = Math.max(1.6, r * 0.085);
  c.strokeStyle = ringColor || 'rgba(255, 255, 255, 0.92)';
  c.stroke();
  c.restore();
}

function drawTwitchBitShape(c: CanvasRenderingContext2D, r: number, color: string, accent: string): void {
  c.shadowColor = 'rgba(2, 6, 23, 0.5)';
  c.shadowBlur = r * 0.25;
  c.shadowOffsetY = r * 0.1;
  c.beginPath();
  c.moveTo(0, -r * 1.05);
  c.lineTo(r * 0.86, r * 0.16);
  c.lineTo(0, r * 1.02);
  c.lineTo(-r * 0.86, r * 0.16);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  c.shadowColor = 'transparent';

  c.fillStyle = 'rgba(255, 255, 255, 0.34)';
  c.beginPath();
  c.moveTo(0, -r * 1.05);
  c.lineTo(-r * 0.86, r * 0.16);
  c.lineTo(0, r * 0.06);
  c.closePath();
  c.fill();

  c.fillStyle = 'rgba(255, 255, 255, 0.14)';
  c.beginPath();
  c.moveTo(0, -r * 1.05);
  c.lineTo(r * 0.86, r * 0.16);
  c.lineTo(0, r * 0.06);
  c.closePath();
  c.fill();

  c.fillStyle = 'rgba(15, 23, 42, 0.28)';
  c.beginPath();
  c.moveTo(0, r * 0.06);
  c.lineTo(r * 0.86, r * 0.16);
  c.lineTo(0, r * 1.02);
  c.closePath();
  c.fill();

  c.lineWidth = Math.max(1.8, r * 0.09);
  c.strokeStyle = accent || '#ffffff';
  c.beginPath();
  c.moveTo(0, -r * 1.05);
  c.lineTo(r * 0.86, r * 0.16);
  c.lineTo(0, r * 1.02);
  c.lineTo(-r * 0.86, r * 0.16);
  c.closePath();
  c.stroke();

  c.strokeStyle = 'rgba(255,255,255,0.65)';
  c.lineWidth = Math.max(1.1, r * 0.055);
  c.beginPath();
  c.moveTo(-r * 0.86, r * 0.16);
  c.lineTo(0, r * 0.06);
  c.lineTo(r * 0.86, r * 0.16);
  c.moveTo(0, -r * 1.05);
  c.lineTo(0, r * 1.02);
  c.stroke();
}

function drawKickCoinBase(c: CanvasRenderingContext2D, r: number): void {
  c.shadowColor = 'rgba(2, 6, 23, 0.5)';
  c.shadowBlur = r * 0.2;
  c.shadowOffsetY = r * 0.1;
  const coinGrad = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.08, 0, 0, r * 0.98);
  coinGrad.addColorStop(0, '#fcd34d');
  coinGrad.addColorStop(0.55, '#d97706');
  coinGrad.addColorStop(1, '#92400e');
  c.beginPath();
  c.arc(0, 0, r * 0.95, 0, Math.PI * 2);
  c.fillStyle = coinGrad;
  c.fill();
  c.shadowColor = 'transparent';

  c.lineWidth = Math.max(2, r * 0.09);
  c.strokeStyle = '#fde68a';
  c.stroke();

  c.beginPath();
  c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
  c.lineWidth = Math.max(1.3, r * 0.06);
  c.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  c.stroke();
}

function drawStandardGemBody(
  c: CanvasRenderingContext2D,
  shape: string,
  r: number,
  color: string,
  accent: string,
): void {
  c.shadowColor = 'rgba(2, 6, 23, 0.45)';
  c.shadowBlur = Math.max(4, r * 0.2);
  c.shadowOffsetY = Math.max(2, r * 0.09);

  switch (shape) {
    case 'box': {
      const s = r * 1.56;
      c.beginPath();
      c.roundRect(-s / 2, -s / 2, s, s, r * 0.28);
      break;
    }
    case 'hex':
      drawPolygonPath(c, 0, 0, r * 0.96, 6, -Math.PI / 6);
      break;
    case 'gem':
      drawPolygonPath(c, 0, 0, r * 0.98, 8, Math.PI / 8);
      break;
    case 'star':
      drawStarPath(c, 0, 0, r * 1.02, r * 0.72, 6);
      break;
    case 'heart':
      drawHeartPath(c, 0, r * 0.06, r * 0.88);
      break;
    case 'shield':
      c.beginPath();
      c.moveTo(0, -r * 0.96);
      c.lineTo(r * 0.86, -r * 0.56);
      c.lineTo(r * 0.70, r * 0.34);
      c.lineTo(0, r * 0.96);
      c.lineTo(-r * 0.70, r * 0.34);
      c.lineTo(-r * 0.86, -r * 0.56);
      c.closePath();
      break;
    default:
      c.beginPath();
      c.arc(0, 0, r * 0.95, 0, Math.PI * 2);
      break;
  }

  const grad = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r * 1.1);
  grad.addColorStop(0, accent);
  grad.addColorStop(0.28, color);
  grad.addColorStop(1, color);
  c.fillStyle = grad;
  c.fill();

  c.shadowColor = 'transparent';
  c.lineWidth = Math.max(2, r * 0.09);
  c.strokeStyle = 'rgba(248, 250, 252, 0.72)';
  c.stroke();

  const shineX = shape === 'heart' ? -r * 0.30 : -r * 0.28;
  const shineY = shape === 'heart' ? -r * 0.10 : -r * 0.32;
  const shineR = shape === 'heart' ? r * 0.16 : r * 0.22;
  c.beginPath();
  c.arc(shineX, shineY, shineR, 0, Math.PI * 2);
  c.fillStyle = 'rgba(255, 255, 255, 0.28)';
  c.fill();
}

export function buildProceduralTokenSprite(
  token: DropToken,
  radius: number,
  suppressOverlay = false,
): CachedSprite {
  const pad = 6;
  const size = Math.ceil((radius + pad) * 2);
  const dpr = 2;
  const off = document.createElement('canvas');
  off.width = size * dpr;
  off.height = size * dpr;
  const c = off.getContext('2d')!;
  c.scale(dpr, dpr);
  c.translate(size / 2, size / 2);

  const r = radius;
  const color = token.color || '#38bdf8';
  const accent = token.accent || '#e0f2fe';

  if (token.shape === 'twitch_bit') {
    drawTwitchBitShape(c, r, color, accent);
    return { canvas: off, size };
  }

  if (token.shape === 'kick_coin') {
    drawKickCoinBase(c, r);
    drawGlyph(c, 'kick_coin', r, '#53fc18');
    return { canvas: off, size };
  }

  drawStandardGemBody(c, token.shape, r, color, accent);
  if (!suppressOverlay) {
    drawGlyph(c, token.glyph, r, accent === color ? '#ffffff' : accent);
    if (token.badge === 'gift') {
      drawGiftBowBadge(c, r);
    }
  }

  return { canvas: off, size };
}

export function createPaletteMappedCanvas(
  cellCanvas: HTMLCanvasElement,
  palette: PaletteRamp,
): HTMLCanvasElement {
  const w = cellCanvas.width;
  const h = cellCanvas.height;
  if (w <= 0 || h <= 0) return cellCanvas;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const oc = out.getContext('2d');
  if (!oc) return cellCanvas;
  oc.drawImage(cellCanvas, 0, 0);

  try {
    const imgData = oc.getImageData(0, 0, w, h);
    const mapped = applyPaletteRamp(imgData.data, getLUT(palette));
    imgData.data.set(mapped);
    oc.putImageData(imgData, 0, 0);
  } catch {
    // Cross-origin tainted canvas: return unmodified image.
    return cellCanvas;
  }
  return out;
}

export function buildCustomGemTokenSprite(
  token: DropToken,
  radius: number,
  cellCanvas: HTMLCanvasElement,
  colorize: boolean,
  showIcons: boolean,
  hasRemoteImage: boolean,
  pixelated = false,
  suppressBadge = false,
): CachedSprite {
  const pad = 6;
  const size = Math.ceil((radius + pad) * 2);
  const dpr = 2;
  const off = document.createElement('canvas');
  off.width = size * dpr;
  off.height = size * dpr;
  const c = off.getContext('2d')!;
  c.scale(dpr, dpr);
  c.translate(size / 2, size / 2);

  const r = radius;
  const color = token.color || '#38bdf8';
  const accent = token.accent || '#e0f2fe';

  const source = colorize
    ? createPaletteMappedCanvas(cellCanvas, resolveTokenPalette(token))
    : cellCanvas;
  const box = r * 2.08;
  const iw = source.width || 1;
  const ih = source.height || 1;
  const aspect = iw / ih;
  let dw = box;
  let dh = box;
  if (aspect > 1) dh = box / aspect;
  else dw = box * aspect;

  c.save();
  c.imageSmoothingEnabled = !pixelated;
  c.shadowColor = 'rgba(2, 6, 23, 0.48)';
  c.shadowBlur = 4;
  c.shadowOffsetY = 2;
  c.drawImage(source, -dw / 2, -dh / 2, dw, dh);
  c.restore();

  if (!hasRemoteImage && shouldDrawOverlayGlyph(token.glyph, showIcons)) {
    c.save();
    c.shadowColor = 'rgba(2, 6, 23, 0.72)';
    c.shadowBlur = 3;
    c.shadowOffsetY = 1;
    drawGlyph(c, token.glyph, r, accent === color ? '#ffffff' : accent);
    c.restore();
  }

  if (!suppressBadge && shouldDrawGiftBowBadge(token.badge, showIcons)) {
    drawGiftBowBadge(c, r);
  }

  return { canvas: off, size };
}
