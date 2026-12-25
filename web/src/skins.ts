import type { GemShapeSlotKey } from './types';
import { drawHeartPath, drawPolygonPath } from './sprites';

/**
 * Calibrated 5-stop grayscale values matching PALETTE_STOPS [0.00, 0.28, 0.56, 0.82, 1.00]:
 *   outline  : #0a0a0a
 *   dark     : #484848
 *   base     : #909090
 *   light    : #d4d4d4
 *   specular : #ffffff
 */
const G_OUTLINE = '#0a0a0a';
const G_DARK = '#484848';
const G_BASE = '#909090';
const G_LIGHT = '#d4d4d4';
const G_SPEC = '#ffffff';

function traceShapePath(c: CanvasRenderingContext2D, shape: GemShapeSlotKey, r: number): void {
  switch (shape) {
    case 'box': {
      const s = r * 1.56;
      c.beginPath();
      c.roundRect(-s / 2, -s / 2, s, s, r * 0.24);
      break;
    }
    case 'twitch_bit':
      c.beginPath();
      c.moveTo(0, -r * 1.04);
      c.lineTo(r * 0.86, r * 0.14);
      c.lineTo(0, r * 1.02);
      c.lineTo(-r * 0.86, r * 0.14);
      c.closePath();
      break;
    case 'hex':
      drawPolygonPath(c, 0, 0, r * 0.96, 6, -Math.PI / 6);
      break;
    case 'gem':
      drawPolygonPath(c, 0, 0, r * 0.98, 8, Math.PI / 8);
      break;
    case 'heart':
      drawHeartPath(c, 0, r * 0.06, r * 0.88);
      break;
    case 'bubble':
      drawHeartPath(c, 0, r * 0.04, r * 0.86);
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
    case 'kick_coin':
    case 'circle':
    default:
      c.beginPath();
      c.arc(0, 0, r * 0.95, 0, Math.PI * 2);
      break;
  }
}

function drawSparkle(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.save();
  c.translate(x, y);
  c.fillStyle = G_SPEC;
  c.beginPath();
  c.moveTo(0, -r);
  c.quadraticCurveTo(0, 0, r, 0);
  c.quadraticCurveTo(0, 0, 0, r);
  c.quadraticCurveTo(0, 0, -r, 0);
  c.quadraticCurveTo(0, 0, 0, -r);
  c.closePath();
  c.fill();
  c.restore();
}

// ============================================================
// TEMPLATE: Smooth Glossy Grayscale (default 3x3 template)
// ============================================================
export function drawDefaultTemplateGrayscale(
  c: CanvasRenderingContext2D,
  shape: GemShapeSlotKey,
  r: number,
): void {
  c.save();

  if (shape === 'bubble') {
    traceShapePath(c, 'bubble', r);
    c.fillStyle = 'rgba(144, 144, 144, 0.42)';
    c.fill();
    c.lineWidth = Math.max(2, r * 0.14);
    c.strokeStyle = G_LIGHT;
    c.stroke();
    c.beginPath();
    c.arc(-r * 0.3, -r * 0.18, r * 0.15, 0, Math.PI * 2);
    c.fillStyle = G_SPEC;
    c.fill();
    c.restore();
    return;
  }

  traceShapePath(c, shape, r);
  const grad = c.createRadialGradient(-r * 0.3, -r * 0.32, r * 0.08, 0, r * 0.08, r * 1.15);
  grad.addColorStop(0, G_SPEC);
  grad.addColorStop(0.24, G_LIGHT);
  grad.addColorStop(0.58, G_BASE);
  grad.addColorStop(1, G_DARK);
  c.fillStyle = grad;
  c.fill();

  if (shape === 'kick_coin') {
    c.beginPath();
    c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    c.lineWidth = Math.max(1.5, r * 0.07);
    c.strokeStyle = G_LIGHT;
    c.stroke();
  }

  if (shape === 'twitch_bit') {
    c.save();
    traceShapePath(c, shape, r);
    c.clip();
    c.fillStyle = 'rgba(255, 255, 255, 0.28)';
    c.beginPath();
    c.moveTo(0, -r * 1.04);
    c.lineTo(-r * 0.86, r * 0.14);
    c.lineTo(0, r * 0.06);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(10, 10, 10, 0.32)';
    c.beginPath();
    c.moveTo(0, r * 0.06);
    c.lineTo(r * 0.86, r * 0.14);
    c.lineTo(0, r * 1.02);
    c.closePath();
    c.fill();
    c.restore();
  }

  // Crisp dark outer edge + light inner rim for strong palette separation
  traceShapePath(c, shape, r);
  c.lineWidth = Math.max(2.5, r * 0.1);
  c.strokeStyle = G_OUTLINE;
  c.stroke();

  traceShapePath(c, shape, r * 0.9);
  c.lineWidth = Math.max(1.5, r * 0.055);
  c.strokeStyle = G_LIGHT;
  c.stroke();

  const sx = shape === 'heart' ? -r * 0.3 : -r * 0.28;
  const sy = shape === 'heart' ? -r * 0.12 : -r * 0.3;
  const sr = shape === 'heart' ? r * 0.14 : r * 0.2;
  c.beginPath();
  c.arc(sx, sy, sr, 0, Math.PI * 2);
  c.fillStyle = G_SPEC;
  c.fill();

  c.restore();
}

// ============================================================
// SKIN 1: Faceted Jewels (crystal)
// ============================================================
export function drawCrystalSkinGrayscale(
  c: CanvasRenderingContext2D,
  shape: GemShapeSlotKey,
  r: number,
): void {
  c.save();

  if (shape === 'bubble') {
    traceShapePath(c, 'bubble', r);
    const bg = c.createRadialGradient(-r * 0.28, -r * 0.24, r * 0.08, 0, 0, r);
    bg.addColorStop(0, 'rgba(255,255,255,0.85)');
    bg.addColorStop(0.55, 'rgba(144,144,144,0.48)');
    bg.addColorStop(1, 'rgba(72,72,72,0.72)');
    c.fillStyle = bg;
    c.fill();
    c.lineWidth = Math.max(2, r * 0.1);
    c.strokeStyle = G_LIGHT;
    c.stroke();
    drawSparkle(c, -r * 0.34, -r * 0.2, r * 0.2);
    drawSparkle(c, r * 0.28, r * 0.14, r * 0.12);
    c.restore();
    return;
  }

  traceShapePath(c, shape, r);
  c.fillStyle = G_BASE;
  c.fill();

  c.save();
  traceShapePath(c, shape, r);
  c.clip();

  const facetCount = shape === 'box' || shape === 'twitch_bit' ? 4 : shape === 'hex' ? 6 : 8;
  const startAngle = shape === 'box' ? Math.PI / 4 : -Math.PI / 2;
  for (let i = 0; i < facetCount; i++) {
    const a0 = startAngle + (i * Math.PI * 2) / facetCount;
    const a1 = startAngle + ((i + 1) * Math.PI * 2) / facetCount;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a0) * r * 1.45, Math.sin(a0) * r * 1.45);
    c.lineTo(Math.cos(a1) * r * 1.45, Math.sin(a1) * r * 1.45);
    c.closePath();
    const mod = i % 4;
    c.fillStyle = mod === 0 ? G_LIGHT : mod === 1 ? G_BASE : mod === 2 ? G_DARK : '#6a6a6a';
    c.fill();
  }

  // Faceted inner crown table
  const tableR = r * (shape === 'heart' ? 0.5 : 0.62);
  if (shape === 'twitch_bit') {
    c.beginPath();
    c.moveTo(0, -r * 0.58);
    c.lineTo(r * 0.44, r * 0.08);
    c.lineTo(0, r * 0.58);
    c.lineTo(-r * 0.44, r * 0.08);
    c.closePath();
  } else if (shape === 'box') {
    const ts = r * 0.96;
    c.beginPath();
    c.roundRect(-ts / 2, -ts / 2, ts, ts, r * 0.14);
  } else if (shape === 'hex') {
    drawPolygonPath(c, 0, 0, tableR, 6, -Math.PI / 6);
  } else {
    drawPolygonPath(c, 0, 0, tableR, 8, Math.PI / 8);
  }
  const tableGrad = c.createLinearGradient(-tableR, -tableR, tableR, tableR);
  tableGrad.addColorStop(0, G_LIGHT);
  tableGrad.addColorStop(0.55, G_BASE);
  tableGrad.addColorStop(1, G_DARK);
  c.fillStyle = tableGrad;
  c.fill();
  c.lineWidth = Math.max(1.2, r * 0.045);
  c.strokeStyle = G_SPEC;
  c.stroke();

  c.restore();

  traceShapePath(c, shape, r);
  c.lineWidth = Math.max(2.5, r * 0.09);
  c.strokeStyle = G_OUTLINE;
  c.stroke();

  traceShapePath(c, shape, r * 0.92);
  c.lineWidth = Math.max(1.4, r * 0.05);
  c.strokeStyle = G_LIGHT;
  c.stroke();

  const spX = shape === 'heart' ? -r * 0.34 : -r * 0.36;
  const spY = shape === 'heart' ? -r * 0.14 : -r * 0.34;
  drawSparkle(c, spX, spY, r * 0.22);
  drawSparkle(c, r * 0.34, r * 0.26, r * 0.13);

  c.restore();
}

// ============================================================
// SKIN 2: Pixel Arcade 8-Bit (pixel)
// ============================================================
const PIXEL_MASKS: Readonly<Record<GemShapeSlotKey, readonly string[]>> = {
  circle: [
    '.....OOOOOO.....',
    '...OOHHHHHHOO...',
    '..OHHLLLLLLBBO..',
    '.OHLLBBBBBBLBBO.',
    '.OHLBBBBBBBBDBO.',
    'OHLLBBBBBBBBBBDO',
    'OHLBBBBBBBBBBBDO',
    'OOBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBDD.',
    '.OBBBBBBBBBBDD..',
    '.OBBBBBBBBBDD...',
    '..ODDDDDDDDD...',
    '...OODDDDDDO...',
    '.....OOOOOO.....',
  ],
  box: [
    '..OOOOOOOOOOOO..',
    '.OHHHHHHHHHHHHO.',
    'OHHLLLLLLLLLLBBO',
    'OHLBBBBBBBBBBBDO',
    'OHLBBBBBBBBBBBDO',
    'OHBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBDD.',
    'OBBBBBBBBBBBBDD.',
    'ODDDDDDDDDDDDD..',
    '.ODDDDDDDDDDD...',
    '..OOOOOOOOOOO...',
  ],
  twitch_bit: [
    '.......OO.......',
    '......OHHO......',
    '.....OHLLBO.....',
    '....OHLLBBBO....',
    '...OHLLBBBBBO...',
    '..OHLLBBBBBBDO..',
    '.OHLLBBBBBBBBDO.',
    'OHLLBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    '.OBBBBBBBBBBBDO.',
    '..OBBBBBBBBBDO..',
    '...OBBBBBBBDO...',
    '....OBBBBBDO....',
    '.....OBBBDO.....',
    '......ODDO......',
    '.......OO.......',
  ],
  kick_coin: [
    '.....OOOOOO.....',
    '...OORRRRRROO...',
    '..ORRHLLLLLRRO..',
    '.ORHLLBBBBBLRRO.',
    '.ORHLBBBBBBBDRR.',
    'ORHLBBBBBBBBBDR.',
    'ORHLBBBBBBBBBDR.',
    'ORLBBBBBBBBBBDR.',
    'ORLBBBBBBBBBBDR.',
    'ORBBBBBBBBBBBDR.',
    'ORBBBBBBBBBBBDR.',
    '.ORBBBBBBBBBDR..',
    '.ORDDDDDDDDDDR..',
    '..ORRRRRRRRRR...',
    '...OODDDDDDOO...',
    '.....OOOOOO.....',
  ],
  hex: [
    '......OOOO......',
    '....OOHHHHOO....',
    '..OOHLLLLLLHOO..',
    '.OHHBBBBBBBBHHO.',
    '.OHLBBBBBBBBBDO.',
    '.OHBBBBBBBBBBDO.',
    '.OHBBBBBBBBBBDO.',
    '.OBBBBBBBBBBBDO.',
    '.OBBBBBBBBBBBDO.',
    '.OBBBBBBBBBBBDO.',
    '.OBBBBBBBBBBBDO.',
    '.OBBBBBBBBBBDDO.',
    '..ODDDDDDDDDDO..',
    '....ODDDDDDO....',
    '......OOOO......',
    '................',
  ],
  heart: [
    '................',
    '..OOOO....OOOO..',
    '.OHHHHO..OHHHHO.',
    'OHHLLBHOOHBBLBBO',
    'OHLBBBBHHBBBBDBO',
    'OHLBBBBBBBBBBDBO',
    'OHBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    '.OBBBBBBBBBBBDO.',
    '..OBBBBBBBBBDO..',
    '...OBBBBBBBDO...',
    '....OBBBBBDO....',
    '.....OBBBDO.....',
    '......ODDO......',
    '.......OO.......',
    '................',
  ],
  shield: [
    '..OOOOOOOOOOOO..',
    '.OHHHHHHHHHHHHO.',
    'OHHLLLLLLLLLLBBO',
    'OHLBBBBBBBBBBBDO',
    'OHLBBBBBBBBBBBDO',
    'OHBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    '.OBBBBBBBBBBBDO.',
    '.OBBBBBBBBBBBDO.',
    '..OBBBBBBBBBDO..',
    '..OBBBBBBBBBDO..',
    '...OBBBBBBBDO...',
    '....OBBBBBDO....',
    '.....OBBBDO.....',
    '......ODDO......',
    '.......OO.......',
  ],
  bubble: [
    '................',
    '..RRRR....RRRR..',
    '.R.HH.R..R.BB.R.',
    'R.HLBB.RR.BBBB.R',
    'R.LBBBB..BBBB..R',
    'R.BBBBBBBBBBBB.R',
    'R.BBBBBBBBBBBB.R',
    'R.BBBBBBBBBBBB.R',
    '.R.BBBBBBBBBB.R.',
    '..R.BBBBBBBB.R..',
    '...R.BBBBBB.R...',
    '....R.BBBB.R....',
    '.....R.BB.R.....',
    '......R..R......',
    '.......RR.......',
    '................',
  ],
  gem: [
    '....OOOOOOOO....',
    '...OHHHHHHHHO...',
    '..OHLLLLLLLLBO..',
    '.OHLBBBBBBBBDBO.',
    'OHLBBBBBBBBBBDBO',
    'OHLBBBBBBBBBBDBO',
    'OHBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    'OBBBBBBBBBBBBBDO',
    '.OBBBBBBBBBBBDO.',
    '..OBBBBBBBBBDO..',
    '...ODDDDDDDDO...',
    '....OOOOOOOO....',
    '................',
    '................',
  ],
};

export function drawPixelSkinGrayscale(
  c: CanvasRenderingContext2D,
  shape: GemShapeSlotKey,
  r: number,
): void {
  const mask = PIXEL_MASKS[shape];
  const grid = 16;
  const px = (r * 2.02) / grid;
  const ox = -(grid * px) / 2;
  const oy = -(grid * px) / 2;
  const isBubble = shape === 'bubble';

  c.save();
  c.imageSmoothingEnabled = false;

  for (let row = 0; row < grid; row++) {
    const line = mask[row] ?? '';
    for (let col = 0; col < grid; col++) {
      const ch = line[col] ?? '.';
      if (ch === '.' || ch === ' ') continue;
      let fill = G_BASE;
      let alpha = 1;
      switch (ch) {
        case 'O':
          fill = G_OUTLINE;
          break;
        case 'D':
          fill = G_DARK;
          alpha = isBubble ? 0.65 : 1;
          break;
        case 'B':
          fill = G_BASE;
          alpha = isBubble ? 0.45 : 1;
          break;
        case 'L':
        case 'R':
          fill = G_LIGHT;
          alpha = isBubble ? 0.92 : 1;
          break;
        case 'H':
          fill = G_SPEC;
          alpha = isBubble ? 0.95 : 1;
          break;
        default:
          continue;
      }
      c.globalAlpha = alpha;
      c.fillStyle = fill;
      c.fillRect(ox + col * px, oy + row * px, px + 0.35, px + 0.35);
    }
  }
  c.restore();
}

// ============================================================
// SKIN 3: Bezel Pins (bezel) — thick metallic rim + glossy enamel
// ============================================================
export function drawBezelSkinGrayscale(
  c: CanvasRenderingContext2D,
  shape: GemShapeSlotKey,
  r: number,
): void {
  c.save();

  const rimGrad = c.createLinearGradient(-r, -r, r, r);
  rimGrad.addColorStop(0, G_SPEC);
  rimGrad.addColorStop(0.28, G_LIGHT);
  rimGrad.addColorStop(0.56, G_BASE);
  rimGrad.addColorStop(0.84, G_DARK);
  rimGrad.addColorStop(1, G_LIGHT);

  if (shape === 'bubble') {
    traceShapePath(c, 'bubble', r);
    c.fillStyle = 'rgba(144, 144, 144, 0.36)';
    c.fill();
    c.lineWidth = Math.max(2.6, r * 0.14);
    c.strokeStyle = rimGrad;
    c.stroke();
    c.beginPath();
    c.arc(-r * 0.3, -r * 0.16, r * 0.15, 0, Math.PI * 2);
    c.fillStyle = G_SPEC;
    c.fill();
    c.restore();
    return;
  }

  // Thick raised metallic bezel outer body
  traceShapePath(c, shape, r);
  c.fillStyle = rimGrad;
  c.fill();
  c.lineWidth = Math.max(2, r * 0.065);
  c.strokeStyle = G_OUTLINE;
  c.stroke();

  // Recessed inner enamel well
  c.save();
  traceShapePath(c, shape, r * 0.8);
  const enamelGrad = c.createRadialGradient(-r * 0.18, -r * 0.28, r * 0.06, 0, r * 0.1, r * 0.92);
  enamelGrad.addColorStop(0, G_LIGHT);
  enamelGrad.addColorStop(0.35, G_BASE);
  enamelGrad.addColorStop(1, G_DARK);
  c.fillStyle = enamelGrad;
  c.fill();
  c.lineWidth = Math.max(1.8, r * 0.06);
  c.strokeStyle = G_OUTLINE;
  c.stroke();

  // Smooth lacquer gloss arc across upper half
  c.clip();
  c.beginPath();
  c.ellipse(-r * 0.06, -r * 0.56, r * 0.84, r * 0.46, -0.18, 0, Math.PI * 2);
  c.fillStyle = 'rgba(255, 255, 255, 0.34)';
  c.fill();
  c.restore();

  c.restore();
}
