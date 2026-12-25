import type {
  BubbleBurst,
  ClearEventPayload,
  ConfigEventPayload,
  CupPayload,
  DropEventPayload,
  DropToken,
  GemCellKey,
  GemSheetPayload,
  JarConfig,
  MatterBody,
  RedropEventPayload,
  ShakeEventPayload,
  SlicedGemCell,
  StateEventPayload,
} from './types';
import {
  builtInSkinSheetURL,
  effectiveShouldColorize,
  isBuiltInGemStyle,
  isCustomGemStyle,
  normalizeAvatarMode,
  normalizeGemStyle,
  resolveActiveCellKey,
  resolveTokenAvatarURL,
  shouldDrawFollowPlusBadge,
  shouldDrawGiftBowBadge,
  shouldDrawRemoteOnGem,
  shouldUseAvatarForToken,
  sliceGemSheet,
} from './gems';
import { resolveBubblePalette, resolveTokenPalette } from './palette';
import {
  acceptSeqState,
  computeCupSig,
  computeFloorBounds,
  hasEnteredCupBelowRim,
  parseStylePatch,
  pointInCupInterior,
  shouldBodyReceiveShake,
  withToken,
  type FloorBounds,
  type SeqState,
} from './math';
import {
  buildCustomGemTokenSprite,
  buildProceduralTokenSprite,
  createPaletteMappedCanvas,
  drawAvatarMedallion,
  drawFollowPlusBadge,
  drawGiftBowBadge,
  drawHeartPath,
  type CachedSprite,
} from './sprites';

const STAGE_W = 480;
const STAGE_H = 600;
const FIXED_DT_MS = 1000 / 60;
const SUBSTEPS = 4;
const SUBSTEP_DT_MS = FIXED_DT_MS / SUBSTEPS;
const MAX_FRAME_SPEED = 38.0;
const MAX_BUBBLES = 120;
const MAX_POP_RINGS = 48;

interface SpawnQueueItem {
  token: DropToken;
  at: number;
}

interface HeartBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  freq: number;
  amp: number;
  color: string;
  rimColor: string;
  delay: number;
  age: number;
  maxAge: number;
}

interface PopRing {
  x: number;
  y: number;
  radius: number;
  color: string;
  age: number;
  duration: number;
}

interface RemoteImageEntry {
  img: HTMLImageElement;
  ready: boolean;
  failed: boolean;
}

(function () {
  'use strict';

  const { Engine, World, Bodies, Body, Composite, Sleeping } = window.Matter;

  const stageWrap = document.getElementById('stage-wrap')!;
  const canvas = document.getElementById('jar-canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const toastEl = document.getElementById('drop-toast')!;
  const counterEl = document.getElementById('jar-counter')!;

  const queryParams = new URLSearchParams(window.location.search);
  const authToken = queryParams.get('token') || '';

  let cfg: JarConfig = {
    cup_id: 'mason_jar',
    glass_tint: '#38bdf8',
    glass_opacity: 0.85,
    show_labels: true,
    show_counter: false,
    show_collider: false,
    gravity: 1.0,
    restitution: 0.35,
    friction: 0.25,
    air_drag: 0.02,
    token_scale: 1.0,
    drop_height: 180,
    drop_velocity: 3.0,
    drop_spread: 0.65,
    drop_impact_mass: 12.0,
    drop_shake: 0.5,
    max_bodies: 180,
    allow_spill: true,
    redrop_pace_ms: 110,
    restore_on_load: true,
    like_mode: 'off',
    gem_style: 'default',
    custom_gem_colorize: true,
    custom_gem_icons: true,
    avatar_mode: 'subs',
  };

  let cup: CupPayload | null = null;
  let cupSignature = '';
  let seqState: SeqState = { currentInstanceId: '', lastSeq: 0 };
  let hydrated = false;
  let assetVersion: string | number = '';

  let totalEvents = 0;
  let spilledCount = 0;
  let dynamicBodies: MatterBody[] = [];
  let staticBodies: MatterBody[] = [];
  let spawnQueue: SpawnQueueItem[] = [];
  let bubbles: HeartBubble[] = [];
  let popRings: PopRing[] = [];
  let toastTimer: ReturnType<typeof setTimeout> | null = null;
  let lastDropShakeAt = 0;
  let lastBubbleJiggleAt = 0;

  let backImg: HTMLImageElement | null = null;
  let frontImg: HTMLImageElement | null = null;
  let backURL = '';
  let frontURL = '';

  let customSheetRawURL = '';
  let gemSheetURL = '';
  let gemSheetImg: HTMLImageElement | null = null;
  let gemSheetSingle = false;
  let gemSheetCells = new Map<GemCellKey, SlicedGemCell>();

  const spriteCache = new Map<string, CachedSprite>();
  const customSpriteCache = new Map<string, CachedSprite>();
  const bubblePaletteCache = new Map<string, HTMLCanvasElement>();
  const tokenImgCache = new Map<string, RemoteImageEntry>();

  function getRemoteTokenImage(url: string): RemoteImageEntry | null {
    if (!url || (!/^https?:\/\//i.test(url) && !/^\/api\/overlay\/avatar\?/i.test(url))) return null;
    const cached = tokenImgCache.get(url);
    if (cached) return cached;
    if (tokenImgCache.size > 160) {
      tokenImgCache.clear();
    }
    const entry: RemoteImageEntry = { img: new Image(), ready: false, failed: false };
    entry.img.referrerPolicy = 'no-referrer';
    entry.img.decoding = 'async';
    entry.img.onload = function () {
      entry.ready = entry.img.naturalWidth > 0;
      if (entry.ready) render();
    };
    entry.img.onerror = function () {
      entry.failed = true;
    };
    tokenImgCache.set(url, entry);
    entry.img.src = url;
    return entry;
  }

  function clearCustomGemSheet(): void {
    gemSheetURL = '';
    gemSheetImg = null;
    gemSheetCells.clear();
    customSpriteCache.clear();
    bubblePaletteCache.clear();
  }

  function resliceGemSheet(): void {
    gemSheetCells.clear();
    customSpriteCache.clear();
    bubblePaletteCache.clear();
    const isSingle = cfg.gem_style === 'custom_single';
    if (gemSheetImg && gemSheetImg.naturalWidth > 0) {
      gemSheetCells = sliceGemSheet(gemSheetImg, isSingle);
    }
    gemSheetSingle = isSingle;
  }

  function loadGemSheetURL(rawURL: string, nextAssetVer: string | number | undefined): void {
    const trimmed = rawURL.trim();
    if (!trimmed) {
      clearCustomGemSheet();
      return;
    }

    const ver = nextAssetVer || assetVersion || 1;
    const resolvedURL = withToken(trimmed, authToken, ver);
    const wantSingle = cfg.gem_style === 'custom_single';
    if (resolvedURL === gemSheetURL && gemSheetImg) {
      if (gemSheetSingle !== wantSingle) {
        resliceGemSheet();
      } else {
        customSpriteCache.clear();
        bubblePaletteCache.clear();
      }
      return;
    }

    gemSheetURL = resolvedURL;
    gemSheetImg = null;
    gemSheetCells.clear();
    customSpriteCache.clear();
    bubblePaletteCache.clear();

    const img = new Image();
    img.decoding = 'async';
    if (/^https?:\/\//i.test(resolvedURL)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = function () {
      if (gemSheetURL !== resolvedURL) return;
      gemSheetImg = img;
      resliceGemSheet();
      render();
    };
    img.onerror = function () {
      if (gemSheetURL !== resolvedURL) return;
      gemSheetImg = null;
      gemSheetCells.clear();
      customSpriteCache.clear();
      bubblePaletteCache.clear();
    };
    img.src = resolvedURL;
  }

  function updateGemAssets(nextGems: GemSheetPayload | undefined, nextAssetVer: string | number | undefined): void {
    if (!nextGems || typeof nextGems !== 'object') {
      return;
    }
    if (typeof nextGems.style === 'string') {
      cfg.gem_style = normalizeGemStyle(nextGems.style);
    }
    if (typeof nextGems.colorize === 'boolean') {
      cfg.custom_gem_colorize = nextGems.colorize;
    }
    if (typeof nextGems.icons === 'boolean') {
      cfg.custom_gem_icons = nextGems.icons;
    }

    if (isCustomGemStyle(cfg.gem_style)) {
      customSheetRawURL = (nextGems.sheet_url ?? '').trim();
      loadGemSheetURL(customSheetRawURL, nextAssetVer);
      return;
    }
    if (isBuiltInGemStyle(cfg.gem_style)) {
      loadGemSheetURL(builtInSkinSheetURL(cfg.gem_style), nextAssetVer);
      return;
    }
    clearCustomGemSheet();
  }

  function getActiveGemCell(key: GemCellKey | null): HTMLCanvasElement | null {
    if (!key) return null;
    const cell = gemSheetCells.get(key);
    if (!cell || cell.empty || !cell.canvas) return null;
    return cell.canvas;
  }

  const engine = Engine.create({
    enableSleeping: true,
    positionIterations: 10,
    velocityIterations: 8,
  });
  engine.gravity.y = cfg.gravity;

  function resizeCanvas(): void {
    const rect = stageWrap.getBoundingClientRect();
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const w = Math.max(1, Math.round(rect.width * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);

  function loadImageLayer(url: string, isBack: boolean): void {
    if (!url) {
      if (isBack) {
        backImg = null;
        backURL = '';
      } else {
        frontImg = null;
        frontURL = '';
      }
      return;
    }
    if (isBack && url === backURL && backImg) return;
    if (!isBack && url === frontURL && frontImg) return;

    const img = new Image();
    img.decoding = 'async';
    if (/^https?:\/\//i.test(url)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = function () {
      if (isBack && backURL === url) backImg = img;
      if (!isBack && frontURL === url) frontImg = img;
    };
    img.onerror = function () {
      if (isBack && backURL === url) backImg = null;
      if (!isBack && frontURL === url) frontImg = null;
    };
    if (isBack) backURL = url;
    else frontURL = url;
    img.src = url;
  }

  function updateCupAssets(nextCup: CupPayload, nextAssetVer: string | number | undefined): void {
    const ver = nextAssetVer || assetVersion || 1;
    const bSrc = nextCup.back_url ? withToken(nextCup.back_url, authToken, ver) : '';
    const fSrc = nextCup.front_url ? withToken(nextCup.front_url, authToken, ver) : '';
    loadImageLayer(bSrc, true);
    loadImageLayer(fSrc, false);
  }

  function wakeAllBodies(): void {
    for (const b of dynamicBodies) {
      Sleeping.set(b, false);
    }
  }

  function rebuildStaticWalls(): void {
    for (const sb of staticBodies) {
      World.remove(engine.world, sb);
    }
    staticBodies = [];
    if (!cup || !Array.isArray(cup.walls) || cup.walls.length < 2) return;

    const pts = cup.walls;
    const wallOpts = {
      isStatic: true,
      friction: Math.max(0.05, cfg.friction),
      restitution: Math.max(0.05, cfg.restitution * 0.55),
      label: 'cup_wall',
    };

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1) continue;

      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const ang = Math.atan2(dy, dx);
      const nx = -dy / len;
      const ny = dx / len;
      const wallThickness = Math.abs(dx) >= Math.abs(dy) ? 48 : 30;
      const seg = Bodies.rectangle(
        mx + nx * (wallThickness * 0.5),
        my + ny * (wallThickness * 0.5),
        len + 10,
        wallThickness,
        Object.assign({ angle: ang }, wallOpts),
      );
      staticBodies.push(seg);
    }

    const leftLip = pts[0];
    const rightLip = pts[pts.length - 1];
    staticBodies.push(Bodies.circle(leftLip.x - 2, leftLip.y, 6, wallOpts));
    staticBodies.push(Bodies.circle(rightLip.x + 2, rightLip.y, 6, wallOpts));

    if (!cfg.allow_spill) {
      const guideH = 380;
      staticBodies.push(Bodies.rectangle(leftLip.x - 15, leftLip.y - guideH * 0.5, 30, guideH, wallOpts));
      staticBodies.push(Bodies.rectangle(rightLip.x + 15, rightLip.y - guideH * 0.5, 30, guideH, wallOpts));
    }

    Composite.add(engine.world, staticBodies);
    wakeAllBodies();
  }

  function applyConfig(
    nextCfg?: Partial<JarConfig>,
    nextCup?: CupPayload,
    nextAssetVer?: string | number,
    nextGems?: GemSheetPayload,
  ): void {
    const prevStyle = cfg.gem_style;
    const prevColorize = cfg.custom_gem_colorize;
    const prevIcons = cfg.custom_gem_icons;
    const prevAvatarMode = cfg.avatar_mode;

    if (nextCfg && typeof nextCfg === 'object') {
      cfg = Object.assign({}, cfg, nextCfg);
      cfg.gem_style = normalizeGemStyle(cfg.gem_style);
      cfg.avatar_mode = normalizeAvatarMode(cfg.avatar_mode);
    }
    engine.gravity.y = typeof cfg.gravity === 'number' ? cfg.gravity : 1.0;

    for (const b of dynamicBodies) {
      b.restitution = cfg.restitution;
      b.friction = cfg.friction;
      b.frictionAir = cfg.air_drag;
    }
    for (const sb of staticBodies) {
      sb.restitution = Math.max(0.05, cfg.restitution * 0.55);
      sb.friction = Math.max(0.05, cfg.friction);
    }

    if (nextAssetVer !== undefined) {
      assetVersion = nextAssetVer;
    }

    if (nextCup && typeof nextCup === 'object') {
      const sig = computeCupSig(nextCup, cfg.allow_spill);
      cup = nextCup;
      if (sig !== cupSignature) {
        cupSignature = sig;
        rebuildStaticWalls();
      }
      updateCupAssets(cup, assetVersion);
    } else if (cup) {
      const sig = computeCupSig(cup, cfg.allow_spill);
      if (sig !== cupSignature) {
        cupSignature = sig;
        rebuildStaticWalls();
      }
    }

    if (nextGems) {
      updateGemAssets(nextGems, assetVersion);
    } else if (prevStyle !== cfg.gem_style) {
      if (isBuiltInGemStyle(cfg.gem_style)) {
        loadGemSheetURL(builtInSkinSheetURL(cfg.gem_style), assetVersion);
      } else if (isCustomGemStyle(cfg.gem_style)) {
        loadGemSheetURL(customSheetRawURL, assetVersion);
      } else {
        clearCustomGemSheet();
      }
    } else if (gemSheetImg && (prevColorize !== cfg.custom_gem_colorize || prevIcons !== cfg.custom_gem_icons)) {
      customSpriteCache.clear();
      bubblePaletteCache.clear();
    }

    if (cfg.glass_tint) {
      document.documentElement.style.setProperty('--jar-tint', cfg.glass_tint);
    }
    updateCounter();
    wakeAllBodies();
    if (prevAvatarMode !== cfg.avatar_mode) {
      render();
    }
  }

  function updateCounter(): void {
    if (!cfg.show_counter) {
      counterEl.classList.remove('visible');
      return;
    }
    const parts = [dynamicBodies.length + ' in jar'];
    if (spilledCount > 0) parts.push(spilledCount + ' spilled');
    if (totalEvents > 0) parts.push(totalEvents + ' events');
    counterEl.textContent = parts.join(' · ');
    counterEl.classList.add('visible');
  }

  function showToast(text: string): void {
    if (!cfg.show_labels || !text) return;
    toastEl.textContent = text;
    toastEl.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('visible');
    }, 2800);
  }

  function getProceduralSprite(token: DropToken, radius: number, suppressOverlay = false): CachedSprite {
    const key = [
      token.shape,
      token.color,
      token.accent,
      token.glyph,
      token.badge || '',
      suppressOverlay ? 'a' : 'g',
      Math.round(radius),
    ].join('|');
    const cached = spriteCache.get(key);
    if (cached) return cached;
    const entry = buildProceduralTokenSprite(token, radius, suppressOverlay);
    if (spriteCache.size > 200) spriteCache.clear();
    spriteCache.set(key, entry);
    return entry;
  }

  function getCustomGemSprite(
    token: DropToken,
    cellKey: GemCellKey,
    cellCanvas: HTMLCanvasElement,
    radius: number,
    hasRemoteImage: boolean,
    suppressBadge = false,
  ): CachedSprite {
    const colorize = effectiveShouldColorize(cfg.gem_style, cfg.custom_gem_colorize);
    const pixelated = cfg.gem_style === 'pixel';
    const palKey = colorize ? resolveTokenPalette(token).key : 'orig';
    const key = [
      gemSheetURL,
      cfg.gem_style,
      cellKey,
      palKey,
      token.glyph || '',
      token.badge || '',
      colorize ? 'c' : 'o',
      cfg.custom_gem_icons ? 'i' : 'n',
      hasRemoteImage ? 'r' : 'g',
      suppressBadge ? 'nb' : 'b',
      pixelated ? 'p' : 's',
      Math.round(radius),
    ].join('|');
    const cached = customSpriteCache.get(key);
    if (cached) return cached;
    const entry = buildCustomGemTokenSprite(
      token,
      radius,
      cellCanvas,
      colorize,
      cfg.custom_gem_icons,
      hasRemoteImage,
      pixelated,
      suppressBadge,
    );
    if (customSpriteCache.size > 220) customSpriteCache.clear();
    customSpriteCache.set(key, entry);
    return entry;
  }

  function spawnToken(token: DropToken): void {
    if (!cup || !token) return;
    const baseR = typeof token.radius === 'number' ? token.radius : 18;
    const radius = Math.max(10, Math.min(38, baseR * (cfg.token_scale || 1.0)));

    const midX = (cup.drop_x_min + cup.drop_x_max) / 2;
    const halfSpan = ((cup.drop_x_max - cup.drop_x_min) / 2) * (cfg.drop_spread || 0.65);
    const x = midX + (Math.random() * 2 - 1) * halfSpan;
    const rimY = typeof cup.rim_y === 'number' ? cup.rim_y : 164;
    const dropHeight = Math.max(60, Math.min(360, Number(cfg.drop_height) || 180));
    const y = rimY - dropHeight + (Math.random() * 14 - 7);

    const baseDensity = 0.0012 * (token.mass || 1.0);
    const boost = Math.max(1.0, Math.min(40.0, Number(cfg.drop_impact_mass) || 1.0));
    const heavyDrop = boost > 1.5;

    const bodyOpts = {
      restitution: heavyDrop ? cfg.restitution * 0.25 : cfg.restitution,
      friction: heavyDrop ? Math.min(cfg.friction, 0.02) : cfg.friction,
      frictionAir: cfg.air_drag,
      density: baseDensity * boost,
      angle: (Math.random() - 0.5) * 0.7,
      sleepThreshold: 45,
    };

    let body: MatterBody;
    if (token.shape === 'box') {
      const s = radius * 1.56;
      body = Bodies.rectangle(x, y, s, s, Object.assign({ chamfer: { radius: 4 } }, bodyOpts));
    } else if (token.shape === 'hex' || token.shape === 'gem') {
      body = Bodies.polygon(x, y, token.shape === 'hex' ? 6 : 8, radius * 0.94, bodyOpts);
    } else {
      body = Bodies.circle(x, y, radius * 0.92, bodyOpts);
    }

    body.plugin = {
      token,
      radius,
      bornAt: performance.now(),
      baseDensity,
      impactBoost: boost,
      settledMass: boost <= 1.01,
      enteredJar: false,
    };

    if (heavyDrop) {
      wakeAllBodies();
    }

    const dropSpeed = cfg.drop_velocity || 2.5;
    Body.setVelocity(body, {
      x: (Math.random() - 0.5) * Math.max(1.2, dropSpeed * 0.6),
      y: dropSpeed * (0.7 + Math.random() * 0.5),
    });
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.14);

    Composite.add(engine.world, body);
    dynamicBodies.push(body);

    const cap = Math.max(40, Math.min(350, cfg.max_bodies || 180));
    while (dynamicBodies.length > cap) {
      const oldest = dynamicBodies.shift();
      if (oldest) World.remove(engine.world, oldest);
    }
    updateCounter();
  }

  function enqueueTokens(tokens: DropToken[] | undefined, paceMs: number): void {
    if (!Array.isArray(tokens) || tokens.length === 0) return;
    const now = performance.now();
    let startAt = now;
    if (spawnQueue.length > 0) {
      startAt = Math.max(now, spawnQueue[spawnQueue.length - 1].at + paceMs);
    }
    for (let i = 0; i < tokens.length; i++) {
      spawnQueue.push({
        token: tokens[i],
        at: startAt + i * paceMs,
      });
    }
    ensureLoopRunning();
  }

  function clearJar(): void {
    spawnQueue = [];
    bubbles = [];
    popRings = [];
    for (const b of dynamicBodies) {
      World.remove(engine.world, b);
    }
    dynamicBodies = [];
    spilledCount = 0;
    updateCounter();
  }

  function activeRimY(): number {
    return cup && typeof cup.rim_y === 'number' ? cup.rim_y : 164;
  }

  function updateEnteredRimState(): void {
    const rimY = activeRimY();
    for (const b of dynamicBodies) {
      const meta = b.plugin;
      if (!meta || meta.enteredJar) continue;
      if (hasEnteredCupBelowRim(b.position.y, rimY)) {
        meta.enteredJar = true;
      }
    }
  }

  function jiggleJar(intensity: number): void {
    const k = Math.max(0, Math.min(2.5, Number(intensity) || 0));
    if (k <= 0) return;
    const rimY = activeRimY();
    for (const b of dynamicBodies) {
      const meta = b.plugin;
      if (!shouldBodyReceiveShake(b.position.y, rimY, meta ? meta.enteredJar : true)) {
        continue;
      }
      if (meta && !meta.enteredJar) {
        meta.enteredJar = true;
      }
      Sleeping.set(b, false);
      Body.setVelocity(b, {
        x: b.velocity.x + (Math.random() - 0.5) * 14 * k,
        y: b.velocity.y - (8 + Math.random() * 10) * k,
      });
      Body.setAngularVelocity(b, b.angularVelocity + (Math.random() - 0.5) * 0.25 * k);
    }
    for (const bb of bubbles) {
      bb.vx += (Math.random() - 0.5) * 50 * k;
      bb.vy -= 30 * k;
    }
    ensureLoopRunning();
  }

  function shakeJar(intensity: number | undefined): void {
    jiggleJar(Math.max(0.2, Math.min(2.5, Number(intensity) || 1.0)));
  }

  function sampleCupInteriorPoint(bounds: FloorBounds): { x: number; y: number } {
    const pts = cup && Array.isArray(cup.walls) ? cup.walls : [];
    let minX = bounds.minX;
    let maxX = bounds.maxX;
    if (pts.length >= 3) {
      let pMinX = Infinity;
      let pMaxX = -Infinity;
      for (const p of pts) {
        if (p.x < pMinX) pMinX = p.x;
        if (p.x > pMaxX) pMaxX = p.x;
      }
      if (pMaxX - pMinX > 24) {
        minX = pMinX + 10;
        maxX = pMaxX - 10;
      }
    }
    const topY = Math.min(bounds.floorY - 12, bounds.rimY + 24);
    const botY = Math.max(topY + 8, bounds.floorY - 6);
    const spanX = Math.max(12, maxX - minX);
    const spanY = Math.max(8, botY - topY);

    for (let attempt = 0; attempt < 24; attempt++) {
      const rx = minX + Math.random() * spanX;
      const ry = topY + Math.pow(Math.random(), 0.72) * spanY;
      if (pointInCupInterior(pts, rx, ry)) {
        return { x: rx, y: ry };
      }
    }
    const fSpanX = Math.max(12, bounds.maxX - bounds.minX);
    return {
      x: bounds.minX + Math.random() * fSpanX,
      y: bounds.floorY - Math.random() * Math.min(64, Math.max(10, bounds.floorY - bounds.rimY - 12)),
    };
  }

  function spawnBubbleBurst(burst: BubbleBurst): void {
    if (!cup || !burst) return;
    const count = Math.max(1, Math.min(20, Number(burst.count) || 3));
    const bounds = computeFloorBounds(cup);
    for (let i = 0; i < count; i++) {
      if (bubbles.length >= MAX_BUBBLES) {
        bubbles.shift();
      }
      const pt = sampleCupInteriorPoint(bounds);
      const isAccent = i % 3 === 1 && !!burst.accent;
      bubbles.push({
        x: pt.x,
        y: pt.y,
        vx: (Math.random() - 0.5) * 18,
        vy: -(32 + Math.random() * 64),
        radius: 4.0 + Math.random() * 8.5,
        phase: Math.random() * Math.PI * 2,
        freq: 2.0 + Math.random() * 3.0,
        amp: 8 + Math.random() * 16,
        color: isAccent ? burst.accent! : burst.color || '#ff2c55',
        rimColor: isAccent ? '#f8fafc' : burst.accent || '#fda4af',
        delay: Math.random() * 0.35,
        age: 0,
        maxAge: 4.5 + Math.random() * 2.5,
      });
    }
    if (dynamicBodies.length > 0) {
      const now = performance.now();
      if (now - lastBubbleJiggleAt > 120) {
        lastBubbleJiggleAt = now;
        jiggleJar(0.07);
      }
    }
    ensureLoopRunning();
  }

  function stepBubbles(dtSec: number): void {
    if (bubbles.length === 0 && popRings.length === 0) return;
    const bounds = computeFloorBounds(cup);
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const bb = bubbles[i];
      if (bb.delay > 0) {
        bb.delay -= dtSec;
        continue;
      }
      bb.age += dtSec;
      bb.phase += bb.freq * dtSec;
      bb.y += bb.vy * dtSec;
      bb.x += (bb.vx + Math.sin(bb.phase) * bb.amp) * dtSec;
      bb.vx *= 0.96;

      if (bb.y <= bounds.rimY + bb.radius * 0.4 || bb.age >= bb.maxAge) {
        if (popRings.length < MAX_POP_RINGS) {
          popRings.push({
            x: bb.x,
            y: Math.max(bounds.rimY, bb.y),
            radius: bb.radius * 0.7,
            color: bb.color,
            age: 0,
            duration: 0.24,
          });
        }
        bubbles.splice(i, 1);
      }
    }
    for (let i = popRings.length - 1; i >= 0; i--) {
      const pr = popRings[i];
      pr.age += dtSec;
      if (pr.age >= pr.duration) {
        popRings.splice(i, 1);
      }
    }
  }

  function clipCupInterior(c: CanvasRenderingContext2D): boolean {
    if (!cup || !Array.isArray(cup.walls) || cup.walls.length < 3) return false;
    c.beginPath();
    c.moveTo(cup.walls[0].x, cup.walls[0].y + 4);
    for (let i = 1; i < cup.walls.length; i++) {
      c.lineTo(cup.walls[i].x, cup.walls[i].y);
    }
    c.closePath();
    c.clip();
    return true;
  }

  function getCustomBubbleCanvas(base: HTMLCanvasElement, color: string, rimColor: string): HTMLCanvasElement {
    if (!effectiveShouldColorize(cfg.gem_style, cfg.custom_gem_colorize)) return base;
    const pal = resolveBubblePalette(color, rimColor);
    const key = gemSheetURL + '|' + pal.key;
    const cached = bubblePaletteCache.get(key);
    if (cached) return cached;
    const mapped = createPaletteMappedCanvas(base, pal);
    if (bubblePaletteCache.size > 32) bubblePaletteCache.clear();
    bubblePaletteCache.set(key, mapped);
    return mapped;
  }

  function drawHeartBubbles(c: CanvasRenderingContext2D): void {
    if (bubbles.length === 0) return;
    const customBubble = cfg.gem_style !== 'custom_single' ? getActiveGemCell('bubble') : null;
    c.save();
    clipCupInterior(c);
    for (const bb of bubbles) {
      if (bb.delay > 0) continue;
      const fadeIn = Math.min(1, bb.age / 0.25);
      const r = bb.radius;
      c.save();
      c.translate(bb.x, bb.y);
      c.rotate(Math.sin(bb.phase * 0.7) * 0.2);

      if (customBubble) {
        const src = getCustomBubbleCanvas(customBubble, bb.color, bb.rimColor);
        const box = r * 2.4;
        const iw = src.width || 1;
        const ih = src.height || 1;
        const aspect = iw / ih;
        let dw = box;
        let dh = box;
        if (aspect > 1) dh = box / aspect;
        else dw = box * aspect;
        c.imageSmoothingEnabled = cfg.gem_style !== 'pixel';
        c.globalAlpha = 0.9 * fadeIn;
        c.drawImage(src, -dw / 2, -dh / 2, dw, dh);
      } else {
        drawHeartPath(c, 0, 0, r);
        c.fillStyle = bb.color;
        c.globalAlpha = 0.42 * fadeIn;
        c.fill();

        c.lineWidth = Math.max(1.2, r * 0.16);
        c.strokeStyle = bb.rimColor;
        c.globalAlpha = 0.85 * fadeIn;
        c.stroke();

        c.beginPath();
        c.arc(-r * 0.34, -r * 0.24, Math.max(1, r * 0.18), 0, Math.PI * 2);
        c.fillStyle = '#ffffff';
        c.globalAlpha = 0.75 * fadeIn;
        c.fill();
      }
      c.restore();
    }
    c.restore();
  }

  function drawPopRings(c: CanvasRenderingContext2D): void {
    if (popRings.length === 0) return;
    for (const pr of popRings) {
      const t = pr.age / pr.duration;
      const r = pr.radius * (1 + t * 1.4);
      c.save();
      c.globalAlpha = (1 - t) * 0.75;
      c.strokeStyle = pr.color;
      c.lineWidth = Math.max(1, 2.2 * (1 - t));
      c.beginPath();
      c.arc(pr.x, pr.y, r, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
  }

  function drawColliderDebug(c: CanvasRenderingContext2D): void {
    if (!cfg.show_collider || !cup || !Array.isArray(cup.walls)) return;
    c.save();
    c.strokeStyle = '#22d3ee';
    c.lineWidth = 2.5;
    c.setLineDash([8, 6]);
    c.beginPath();
    cup.walls.forEach((p, idx) => {
      if (idx === 0) c.moveTo(p.x, p.y);
      else c.lineTo(p.x, p.y);
    });
    c.stroke();

    c.setLineDash([]);
    c.fillStyle = '#facc15';
    for (const idx of [0, cup.walls.length - 1]) {
      const p = cup.walls[idx];
      if (!p) continue;
      c.beginPath();
      c.arc(p.x, p.y, 5, 0, Math.PI * 2);
      c.fill();
    }

    const dropDebugY = Math.max(8, activeRimY() - (cfg.drop_height || 180));
    c.strokeStyle = '#a855f7';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(cup.drop_x_min, dropDebugY);
    c.lineTo(cup.drop_x_max, dropDebugY);
    c.stroke();
    c.restore();
  }

  function drawAspectImage(c: CanvasRenderingContext2D, img: HTMLImageElement, box: number): void {
    const iw = img.naturalWidth || 1;
    const ih = img.naturalHeight || 1;
    const aspect = iw / ih;
    let dw = box;
    let dh = box;
    if (aspect > 1) dh = box / aspect;
    else dw = box * aspect;
    c.drawImage(img, -dw / 2, -dh / 2, dw, dh);
  }

  function render(): void {
    const w = canvas.width;
    const h = canvas.height;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const scale = Math.min(w / STAGE_W, h / STAGE_H);
    const ox = (w - STAGE_W * scale) / 2;
    const oy = (h - STAGE_H * scale) / 2;

    ctx.setTransform(scale, 0, 0, scale, ox, oy);

    // 1. Back glass layer
    if (backImg) {
      ctx.save();
      ctx.globalAlpha = cfg.glass_opacity;
      ctx.drawImage(backImg, 0, 0, STAGE_W, STAGE_H);
      ctx.restore();
    }

    // 2. Dynamic rigid-body tokens
    for (const b of dynamicBodies) {
      const meta = b.plugin;
      if (!meta || !meta.token) continue;
      const tok = meta.token;
      const r = meta.radius;
      const cellKey = resolveActiveCellKey(tok, cfg.gem_style);
      const customCell = getActiveGemCell(cellKey);
      const wantAvatar = shouldUseAvatarForToken(tok, cfg.avatar_mode, cfg.custom_gem_icons);
      const avatarURL = wantAvatar ? resolveTokenAvatarURL(tok, authToken) : '';
      const avatarEntry = avatarURL ? getRemoteTokenImage(avatarURL) : null;
      const hasAvatar = !!(avatarEntry && avatarEntry.ready && !avatarEntry.failed);
      const remote = !hasAvatar && tok.image_url ? getRemoteTokenImage(tok.image_url) : null;
      const hasRemote = !!(remote && remote.ready && !remote.failed);

      ctx.save();
      ctx.translate(b.position.x, b.position.y);
      ctx.rotate(b.angle);

      if (hasAvatar && avatarEntry) {
        const sprite = customCell && cellKey
          ? getCustomGemSprite(tok, cellKey, customCell, r, true, true)
          : getProceduralSprite(tok, r, true);
        ctx.drawImage(sprite.canvas, -sprite.size / 2, -sprite.size / 2, sprite.size, sprite.size);
        drawAvatarMedallion(ctx, avatarEntry.img, r);
        if (shouldDrawGiftBowBadge(tok.badge, cfg.custom_gem_icons)) {
          drawGiftBowBadge(ctx, r);
        } else if (shouldDrawFollowPlusBadge(tok.kind, true, cfg.custom_gem_icons)) {
          drawFollowPlusBadge(ctx, r);
        }
      } else if (customCell && cellKey) {
        const showRemoteOnGem = hasRemote && shouldDrawRemoteOnGem(true, cfg.custom_gem_icons);
        const sprite = getCustomGemSprite(tok, cellKey, customCell, r, showRemoteOnGem, false);
        ctx.drawImage(sprite.canvas, -sprite.size / 2, -sprite.size / 2, sprite.size, sprite.size);
        if (showRemoteOnGem && remote) {
          ctx.shadowColor = 'rgba(2, 6, 23, 0.6)';
          ctx.shadowBlur = 4;
          ctx.shadowOffsetY = 1.5;
          drawAspectImage(ctx, remote.img, r * 1.44);
        }
      } else if (hasRemote && remote) {
        ctx.shadowColor = 'rgba(2, 6, 23, 0.55)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2;
        drawAspectImage(ctx, remote.img, r * 2.18);
      } else {
        const sprite = getProceduralSprite(tok, r, false);
        ctx.drawImage(sprite.canvas, -sprite.size / 2, -sprite.size / 2, sprite.size, sprite.size);
      }
      ctx.restore();
    }

    // 3. Fizzy heart bubbles floating above tokens inside the glass
    drawHeartBubbles(ctx);

    // 4. Popping bubble rings on the rim surface
    drawPopRings(ctx);

    // 5. Front glass highlight / specular / lip layer
    if (frontImg) {
      ctx.save();
      ctx.globalAlpha = cfg.glass_opacity;
      ctx.drawImage(frontImg, 0, 0, STAGE_W, STAGE_H);
      ctx.restore();
    }

    // 6. Optional physics collider debug wireframe
    drawColliderDebug(ctx);
  }

  function updateImpactMass(now: number): void {
    for (const b of dynamicBodies) {
      const meta = b.plugin;
      if (!meta || meta.settledMass) continue;
      const age = now - meta.bornAt;
      const spd = Math.hypot(b.velocity.x, b.velocity.y);
      const decayStart = age > 420 && spd < 1.5 ? 420 : 650;
      if (age < decayStart) continue;
      const t = Math.min(1, (age - decayStart) / 450);
      const nextDensity = meta.baseDensity * (meta.impactBoost + (1 - meta.impactBoost) * t);
      Body.setDensity(b, nextDensity);
      if (t >= 1) {
        b.restitution = cfg.restitution;
        b.friction = cfg.friction;
        meta.settledMass = true;
      }
    }
  }

  function cullSpilledBodies(): void {
    let changed = false;
    for (let i = dynamicBodies.length - 1; i >= 0; i--) {
      const b = dynamicBodies[i];
      if (b.position.y > STAGE_H + 110 || b.position.x < -140 || b.position.x > STAGE_W + 140) {
        World.remove(engine.world, b);
        dynamicBodies.splice(i, 1);
        spilledCount++;
        changed = true;
      }
    }
    if (changed) updateCounter();
  }

  let rafId: number | null = null;
  let lastFrameTs = 0;
  let accumulator = 0;
  let isVisible = true;

  function tick(ts: number): void {
    rafId = null;
    if (!isVisible) return;

    if (lastFrameTs === 0) lastFrameTs = ts;
    const rawDt = ts - lastFrameTs;
    lastFrameTs = ts;
    const dt = Math.min(50, Math.max(0, rawDt));

    while (spawnQueue.length > 0 && spawnQueue[0].at <= ts) {
      const item = spawnQueue.shift();
      if (item) spawnToken(item.token);
    }

    accumulator += dt;
    while (accumulator >= FIXED_DT_MS) {
      for (let s = 0; s < SUBSTEPS; s++) {
        Engine.update(engine, SUBSTEP_DT_MS);
        for (const b of dynamicBodies) {
          const spd = Math.hypot(b.velocity.x, b.velocity.y);
          if (spd > MAX_FRAME_SPEED) {
            const k = MAX_FRAME_SPEED / spd;
            Body.setVelocity(b, { x: b.velocity.x * k, y: b.velocity.y * k });
          }
        }
      }
      accumulator -= FIXED_DT_MS;
    }

    updateEnteredRimState();
    cullSpilledBodies();
    updateImpactMass(ts);
    stepBubbles(dt / 1000);
    render();

    rafId = requestAnimationFrame(tick);
  }

  function ensureLoopRunning(): void {
    if (!isVisible || rafId !== null) return;
    lastFrameTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function setVisible(next: boolean): void {
    isVisible = !!next;
    if (!isVisible && rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    } else if (isVisible) {
      ensureLoopRunning();
    }
  }

  document.addEventListener('visibilitychange', function () {
    setVisible(!document.hidden);
  });

  if ('contentVisibility' in document.documentElement.style) {
    stageWrap.addEventListener('contentvisibilityautostatechange', function (ev) {
      const skipped = (ev as Event & { skipped?: boolean }).skipped;
      setVisible(!skipped && !document.hidden);
    });
  } else if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      function (entries) {
        for (const entry of entries) {
          setVisible(entry.isIntersecting && !document.hidden);
        }
      },
      { rootMargin: '120px' },
    );
    io.observe(stageWrap);
  }

  function acceptSeq(payload: { instance_id?: string; seq?: number } | null | undefined): boolean {
    const res = acceptSeqState(seqState, payload);
    seqState = res.state;
    return res.accepted;
  }

  function spawnPreviewDemo(): void {
    const demo: DropToken[] = [
      { kind: 'sub', platform: 'twitch', shape: 'circle', color: '#9146ff', accent: '#ffffff', glyph: 'platform_twitch', radius: 21, mass: 1.2 },
      { kind: 'cheer', platform: 'twitch', shape: 'twitch_bit', color: '#a855f7', accent: '#f3e8ff', glyph: 'twitch_bit', radius: 19, mass: 1.0 },
      { kind: 'sub', platform: 'youtube', shape: 'circle', color: '#ff0033', accent: '#ffffff', glyph: 'platform_youtube', radius: 21, mass: 1.2 },
      { kind: 'gift', platform: 'kick', shape: 'kick_coin', color: '#d97706', accent: '#53fc18', glyph: 'kick_coin', radius: 20, mass: 1.25 },
      { kind: 'sub', platform: 'tiktok', shape: 'circle', color: '#0f172a', accent: '#25f4ee', glyph: 'platform_tiktok', radius: 20, mass: 1.1 },
      { kind: 'gift_sub', platform: 'twitch', shape: 'box', color: '#9146ff', accent: '#ffffff', glyph: 'platform_twitch', badge: 'gift', radius: 19, mass: 1.15 },
      { kind: 'follow', platform: 'twitch', shape: 'circle', color: '#0284c7', accent: '#e0f2fe', glyph: 'follow', radius: 17, mass: 0.9 },
    ];
    enqueueTokens(demo, 95);
    if (cfg.like_mode === 'bubbles') {
      setTimeout(function () {
        spawnBubbleBurst({ count: 7, color: '#ff2c55', accent: '#25f4ee' });
      }, 300);
    }
  }

  if (window.TownCrierOverlay && typeof window.TownCrierOverlay.connect === 'function') {
    const sdk = window.TownCrierOverlay.connect({
      widgetId: queryParams.get('widget') || 'streamjar',
      events: ['state', 'drop', 'bubbles', 'redrop', 'clear', 'shake', 'config'],
      connectInPreview: true,
    });

    if (typeof sdk.onReload === 'function') {
      sdk.onReload(function () {
        seqState = { currentInstanceId: seqState.currentInstanceId, lastSeq: 0 };
        backURL = '';
        frontURL = '';
        gemSheetURL = '';
      });
    }

    sdk.onEvent('state', function (raw) {
      const payload = raw as StateEventPayload | null;
      if (!payload || typeof payload !== 'object') return;
      if (payload.instance_id && payload.instance_id !== seqState.currentInstanceId) {
        seqState = {
          currentInstanceId: payload.instance_id,
          lastSeq: typeof payload.seq === 'number' ? payload.seq : 0,
        };
        backURL = '';
        frontURL = '';
        gemSheetURL = '';
      } else if (typeof payload.seq === 'number' && payload.seq > seqState.lastSeq) {
        seqState = { currentInstanceId: seqState.currentInstanceId, lastSeq: payload.seq };
      }
      if (typeof payload.total_events === 'number') totalEvents = payload.total_events;
      applyConfig(payload.config, payload.cup, payload.asset_version, payload.gems);
      if (!hydrated) {
        hydrated = true;
        const toks = Array.isArray(payload.session_tokens) ? payload.session_tokens : [];
        if (cfg.restore_on_load && toks.length > 0) {
          const pace = Math.min(80, Math.max(30, cfg.redrop_pace_ms || 60));
          enqueueTokens(toks, pace);
        } else if (sdk.preview && toks.length === 0) {
          spawnPreviewDemo();
        }
      }
    });

    sdk.onEvent('config', function (raw) {
      const payload = raw as ConfigEventPayload | null;
      if (!payload || typeof payload !== 'object') return;
      applyConfig(payload.config, payload.cup, payload.asset_version, payload.gems);
    });

    sdk.onEvent('drop', function (raw) {
      const payload = raw as DropEventPayload | null;
      if (!payload || !acceptSeq(payload)) return;
      if (typeof payload.total_events === 'number') totalEvents = payload.total_events;
      enqueueTokens(payload.tokens, 55);
      if (cfg.drop_shake > 0 && dynamicBodies.length > 0) {
        const now = performance.now();
        if (now - lastDropShakeAt > 250) {
          lastDropShakeAt = now;
          const shakeStrength = cfg.drop_shake;
          setTimeout(function () {
            jiggleJar(shakeStrength);
          }, 180);
        }
      }
      if (payload.summary) showToast(payload.summary);
    });

    sdk.onEvent('bubbles', function (raw) {
      const payload = raw as BubbleBurst | null;
      if (!payload || !acceptSeq(payload)) return;
      spawnBubbleBurst(payload);
    });

    sdk.onEvent('redrop', function (raw) {
      const payload = raw as RedropEventPayload | null;
      if (!payload || !acceptSeq(payload)) return;
      clearJar();
      if (typeof payload.total_events === 'number') totalEvents = payload.total_events;
      const pace = Math.max(35, Math.min(400, Number(payload.pace_ms) || cfg.redrop_pace_ms || 110));
      enqueueTokens(payload.tokens, pace);
      const count = payload.tokens ? payload.tokens.length : 0;
      showToast(payload.label || 'Redropping session (' + count + ' items)');
    });

    sdk.onEvent('clear', function (raw) {
      const payload = raw as ClearEventPayload | null;
      if (!payload || !acceptSeq(payload)) return;
      if (typeof payload.total_events === 'number') totalEvents = payload.total_events;
      clearJar();
    });

    sdk.onEvent('shake', function (raw) {
      const payload = raw as ShakeEventPayload | null;
      if (!payload || !acceptSeq(payload)) return;
      shakeJar(payload.intensity);
    });

    sdk.onStyle(function (style) {
      if (!style || !style.values) return;
      const patch = parseStylePatch(style.values);
      if (Object.keys(patch).length > 0) {
        applyConfig(patch);
      }
    });
  }

  ensureLoopRunning();
})();
