(function () {
  'use strict';

  const STAGE_W = 480;
  const STAGE_H = 600;
  const FIXED_DT_MS = 1000 / 60;
  const SUBSTEPS = 4;
  const SUBSTEP_DT_MS = FIXED_DT_MS / SUBSTEPS;
  const MAX_FRAME_SPEED = 38.0;
  const MAX_BUBBLES = 120;
  const MAX_POP_RINGS = 48;

  const { Engine, World, Bodies, Body, Composite, Sleeping } = window.Matter;

  const stageWrap = document.getElementById('stage-wrap');
  const canvas = document.getElementById('jar-canvas');
  const ctx = canvas.getContext('2d');
  const toastEl = document.getElementById('drop-toast');
  const counterEl = document.getElementById('jar-counter');

  const queryParams = new URLSearchParams(window.location.search);
  const authToken = queryParams.get('token') || '';
  const pluginBase = '/plugins/com.github.mrpoundsign.streamjar/overlay/';

  function withToken(url, bust) {
    if (!url) return '';
    if (/^https?:\/\//i.test(url) || /^data:/i.test(url)) {
      return url;
    }
    const q = [];
    if (authToken) q.push('token=' + encodeURIComponent(authToken));
    if (bust) q.push('v=' + encodeURIComponent(String(bust)));
    return url + (q.length ? (url.includes('?') ? '&' : '?') + q.join('&') : '');
  }

  let cfg = {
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
    drop_shake: 0.50,
    max_bodies: 180,
    allow_spill: true,
    redrop_pace_ms: 110,
    restore_on_load: true,
    like_mode: 'off'
  };

  let cup = null;
  let cupSignature = '';
  let currentInstanceId = '';
  let lastSeq = 0;
  let hydrated = false;
  let assetVersion = '';

  let totalEvents = 0;
  let spilledCount = 0;
  let dynamicBodies = [];
  let staticBodies = [];
  let spawnQueue = [];
  let bubbles = [];
  let popRings = [];
  let toastTimer = null;
  let lastDropShakeAt = 0;
  let lastBubbleJiggleAt = 0;

  let backImg = null;
  let frontImg = null;
  let backURL = '';
  let frontURL = '';

  const spriteCache = new Map();
  const tokenImgCache = new Map();

  function getRemoteTokenImage(url) {
    if (!url || !/^https?:\/\//i.test(url)) return null;
    const cached = tokenImgCache.get(url);
    if (cached) return cached;
    if (tokenImgCache.size > 160) {
      tokenImgCache.clear();
    }
    const entry = { img: new Image(), ready: false, failed: false };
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

  // Physics engine with sleeping enabled so settled items consume near-zero CPU.
  const engine = Engine.create({
    enableSleeping: true,
    positionIterations: 10,
    velocityIterations: 8
  });
  engine.gravity.y = cfg.gravity;

  function resizeCanvas() {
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

  function computeCupSig(c, allowSpill) {
    if (!c) return '';
    const w = Array.isArray(c.walls)
      ? c.walls.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(';')
      : '';
    return c.id + '|' + w + '|' + (allowSpill ? 'spill' : 'contain');
  }

  function loadImageLayer(url, isBack) {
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

  function updateCupAssets(nextCup, nextAssetVer) {
    if (!nextCup) return;
    const ver = nextAssetVer || assetVersion || 1;
    const bSrc = nextCup.back_url ? withToken(nextCup.back_url, ver) : '';
    const fSrc = nextCup.front_url ? withToken(nextCup.front_url, ver) : '';
    loadImageLayer(bSrc, true);
    loadImageLayer(fSrc, false);
  }

  function wakeAllBodies() {
    for (const b of dynamicBodies) {
      Sleeping.set(b, false);
    }
  }

  function rebuildStaticWalls() {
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
      label: 'cup_wall'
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
      // Outward normal in screen coords (+x right, +y down) for left-lip -> floor -> right-lip contours.
      const nx = -dy / len;
      const ny = dx / len;
      const wallThickness = Math.abs(dx) >= Math.abs(dy) ? 48 : 30;
      const seg = Bodies.rectangle(
        mx + nx * (wallThickness * 0.5),
        my + ny * (wallThickness * 0.5),
        len + 10,
        wallThickness,
        Object.assign({ angle: ang }, wallOpts)
      );
      staticBodies.push(seg);
    }

    // Small rounded lip caps at both rim endpoints so overflowing items roll smoothly and spill.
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

  function applyConfig(nextCfg, nextCup, nextAssetVer) {
    if (nextCfg && typeof nextCfg === 'object') {
      cfg = Object.assign({}, cfg, nextCfg);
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

    if (cfg.glass_tint) {
      document.documentElement.style.setProperty('--jar-tint', cfg.glass_tint);
    }
    updateCounter();
    wakeAllBodies();
  }

  function updateCounter() {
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

  function showToast(text) {
    if (!cfg.show_labels || !text) return;
    toastEl.textContent = text;
    toastEl.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('visible');
    }, 2800);
  }

  function drawHeartPath(c, x, y, size) {
    const s = size;
    c.beginPath();
    c.moveTo(x, y + s * 0.65);
    c.bezierCurveTo(x - s * 1.15, y + s * 0.05, x - s * 1.0, y - s * 0.9, x, y - s * 0.28);
    c.bezierCurveTo(x + s * 1.0, y - s * 0.9, x + s * 1.15, y + s * 0.05, x, y + s * 0.65);
    c.closePath();
  }

  function drawPolygonPath(c, x, y, r, sides, rot) {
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

  function drawStarPath(c, x, y, outerR, innerR, points) {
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

  function drawGlyph(c, glyph, r, accent) {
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
        // Twitch Glitch speech bubble + eye bars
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
        // YouTube rounded play button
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
        // Blocky geometric Kick K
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
        // TikTok note with cyan/magenta chromatic offset
        const drawNote = function (ox, oy, col) {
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
        // Generic person + plus follow icon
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
        // Faceted YouTube gift/jewel emblem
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
      case 'twitch_bit':
      case 'kick_coin':
        // Rendered directly by custom shape handlers in getTokenSprite.
        break;
      case 'coin':
        c.font = 'bold ' + Math.round(r * 0.72) + 'px "Segoe UI", system-ui, sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('$', 0, r * 0.04);
        break;
      default: // star
        drawStarPath(c, 0, 0, r * 0.40, r * 0.19, 5);
        c.fill();
        break;
    }
    c.restore();
  }

  function getTokenSprite(token, radius) {
    const key = [token.shape, token.color, token.accent, token.glyph, token.badge || '', Math.round(radius)].join('|');
    if (spriteCache.has(key)) return spriteCache.get(key);

    const pad = 6;
    const size = Math.ceil((radius + pad) * 2);
    const dpr = 2;
    const off = document.createElement('canvas');
    off.width = size * dpr;
    off.height = size * dpr;
    const c = off.getContext('2d');
    c.scale(dpr, dpr);
    c.translate(size / 2, size / 2);

    const r = radius;
    const color = token.color || '#38bdf8';
    const accent = token.accent || '#e0f2fe';

    if (token.shape === 'twitch_bit') {
      // Custom faceted Twitch Bit crystal/diamond cheermote
      c.shadowColor = 'rgba(2, 6, 23, 0.5)';
      c.shadowBlur = 5;
      c.shadowOffsetY = 2;
      c.beginPath();
      c.moveTo(0, -r * 1.05);
      c.lineTo(r * 0.86, r * 0.16);
      c.lineTo(0, r * 1.02);
      c.lineTo(-r * 0.86, r * 0.16);
      c.closePath();
      c.fillStyle = color;
      c.fill();
      c.shadowColor = 'transparent';

      // Facets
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

      c.lineWidth = 1.8;
      c.strokeStyle = accent || '#ffffff';
      c.beginPath();
      c.moveTo(0, -r * 1.05);
      c.lineTo(r * 0.86, r * 0.16);
      c.lineTo(0, r * 1.02);
      c.lineTo(-r * 0.86, r * 0.16);
      c.closePath();
      c.stroke();

      c.strokeStyle = 'rgba(255,255,255,0.65)';
      c.lineWidth = 1.1;
      c.beginPath();
      c.moveTo(-r * 0.86, r * 0.16);
      c.lineTo(0, r * 0.06);
      c.lineTo(r * 0.86, r * 0.16);
      c.moveTo(0, -r * 1.05);
      c.lineTo(0, r * 1.02);
      c.stroke();

      const entry = { canvas: off, size: size };
      if (spriteCache.size > 200) spriteCache.clear();
      spriteCache.set(key, entry);
      return entry;
    }

    if (token.shape === 'kick_coin') {
      // Metallic Kick penny/coin with bright neon green embossed K
      c.shadowColor = 'rgba(2, 6, 23, 0.5)';
      c.shadowBlur = 4;
      c.shadowOffsetY = 2;
      const coinGrad = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.08, 0, 0, r * 0.98);
      coinGrad.addColorStop(0, '#fcd34d');
      coinGrad.addColorStop(0.55, '#d97706');
      coinGrad.addColorStop(1, '#92400e');
      c.beginPath();
      c.arc(0, 0, r * 0.95, 0, Math.PI * 2);
      c.fillStyle = coinGrad;
      c.fill();
      c.shadowColor = 'transparent';

      c.lineWidth = 2;
      c.strokeStyle = '#fde68a';
      c.stroke();

      c.beginPath();
      c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      c.lineWidth = 1.3;
      c.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      c.stroke();

      c.fillStyle = '#052e16';
      c.beginPath();
      c.moveTo(-r * 0.31, -r * 0.41);
      c.lineTo(-r * 0.04, -r * 0.41);
      c.lineTo(-r * 0.04, -r * 0.12);
      c.lineTo(r * 0.16, -r * 0.41);
      c.lineTo(r * 0.40, -r * 0.41);
      c.lineTo(r * 0.15, 0.02 * r);
      c.lineTo(r * 0.40, r * 0.43);
      c.lineTo(r * 0.16, r * 0.43);
      c.lineTo(-r * 0.04, r * 0.16);
      c.lineTo(-r * 0.04, r * 0.43);
      c.lineTo(-r * 0.31, r * 0.43);
      c.closePath();
      c.fill();

      c.fillStyle = '#53fc18';
      c.beginPath();
      c.moveTo(-r * 0.33, -r * 0.43);
      c.lineTo(-r * 0.07, -r * 0.43);
      c.lineTo(-r * 0.07, -r * 0.14);
      c.lineTo(r * 0.13, -r * 0.43);
      c.lineTo(r * 0.37, -r * 0.43);
      c.lineTo(r * 0.12, 0);
      c.lineTo(r * 0.37, r * 0.41);
      c.lineTo(r * 0.13, r * 0.41);
      c.lineTo(-r * 0.07, r * 0.14);
      c.lineTo(-r * 0.07, r * 0.41);
      c.lineTo(-r * 0.33, r * 0.41);
      c.closePath();
      c.fill();

      const entry = { canvas: off, size: size };
      if (spriteCache.size > 200) spriteCache.clear();
      spriteCache.set(key, entry);
      return entry;
    }

    c.shadowColor = 'rgba(2, 6, 23, 0.45)';
    c.shadowBlur = 4;
    c.shadowOffsetY = 2;

    switch (token.shape) {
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
    c.lineWidth = 2;
    c.strokeStyle = 'rgba(248, 250, 252, 0.72)';
    c.stroke();

    // Inner bevel shine
    c.beginPath();
    c.arc(-r * 0.28, -r * 0.32, r * 0.22, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255, 255, 255, 0.28)';
    c.fill();

    drawGlyph(c, token.glyph, r, accent === color ? '#ffffff' : accent);

    if (token.badge === 'gift') {
      // Gold bow/ribbon accent at top-right for gift subs
      c.save();
      c.translate(r * 0.56, -r * 0.56);
      c.fillStyle = '#facc15';
      c.strokeStyle = '#713f12';
      c.lineWidth = 1.2;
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

    const entry = { canvas: off, size: size };
    if (spriteCache.size > 200) {
      spriteCache.clear();
    }
    spriteCache.set(key, entry);
    return entry;
  }

  function spawnToken(token) {
    if (!cup || !token) return;
    const baseR = typeof token.radius === 'number' ? token.radius : 18;
    const radius = Math.max(10, Math.min(38, baseR * (cfg.token_scale || 1.0)));

    const midX = (cup.drop_x_min + cup.drop_x_max) / 2;
    const halfSpan = ((cup.drop_x_max - cup.drop_x_min) / 2) * (cfg.drop_spread || 0.65);
    const x = midX + (Math.random() * 2 - 1) * halfSpan;
    const rimY = (typeof cup.rim_y === 'number') ? cup.rim_y : 164;
    const dropHeight = Math.max(60, Math.min(360, Number(cfg.drop_height) || 180));
    const y = (rimY - dropHeight) + (Math.random() * 14 - 7);

    const baseDensity = 0.0012 * (token.mass || 1.0);
    const boost = Math.max(1.0, Math.min(40.0, Number(cfg.drop_impact_mass) || 1.0));
    const heavyDrop = boost > 1.5;

    const bodyOpts = {
      restitution: heavyDrop ? cfg.restitution * 0.25 : cfg.restitution,
      friction: heavyDrop ? Math.min(cfg.friction, 0.02) : cfg.friction,
      frictionAir: cfg.air_drag,
      density: baseDensity * boost,
      angle: (Math.random() - 0.5) * 0.7,
      sleepThreshold: 45
    };

    let body;
    if (token.shape === 'box') {
      const s = radius * 1.56;
      body = Bodies.rectangle(x, y, s, s, Object.assign({ chamfer: { radius: 4 } }, bodyOpts));
    } else if (token.shape === 'hex' || token.shape === 'gem') {
      body = Bodies.polygon(x, y, token.shape === 'hex' ? 6 : 8, radius * 0.94, bodyOpts);
    } else {
      body = Bodies.circle(x, y, radius * 0.92, bodyOpts);
    }

    body.plugin = {
      token: token,
      radius: radius,
      bornAt: performance.now(),
      baseDensity: baseDensity,
      impactBoost: boost,
      settledMass: boost <= 1.01
    };

    if (heavyDrop) {
      wakeAllBodies();
    }

    const dropSpeed = cfg.drop_velocity || 2.5;
    Body.setVelocity(body, {
      x: (Math.random() - 0.5) * Math.max(1.2, dropSpeed * 0.6),
      y: dropSpeed * (0.7 + Math.random() * 0.5)
    });
    Body.setAngularVelocity(body, (Math.random() - 0.5) * 0.14);

    Composite.add(engine.world, body);
    dynamicBodies.push(body);

    const cap = Math.max(40, Math.min(350, cfg.max_bodies || 180));
    while (dynamicBodies.length > cap) {
      const oldest = dynamicBodies.shift();
      World.remove(engine.world, oldest);
    }
    updateCounter();
  }

  function enqueueTokens(tokens, paceMs) {
    if (!Array.isArray(tokens) || tokens.length === 0) return;
    const now = performance.now();
    let startAt = now;
    if (spawnQueue.length > 0) {
      startAt = Math.max(now, spawnQueue[spawnQueue.length - 1].at + paceMs);
    }
    for (let i = 0; i < tokens.length; i++) {
      spawnQueue.push({
        token: tokens[i],
        at: startAt + i * paceMs
      });
    }
    ensureLoopRunning();
  }

  function clearJar() {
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

  function jiggleJar(intensity) {
    const k = Math.max(0, Math.min(2.5, Number(intensity) || 0));
    if (k <= 0) return;
    for (const b of dynamicBodies) {
      Sleeping.set(b, false);
      Body.setVelocity(b, {
        x: b.velocity.x + (Math.random() - 0.5) * 14 * k,
        y: b.velocity.y - (8 + Math.random() * 10) * k
      });
      Body.setAngularVelocity(b, b.angularVelocity + (Math.random() - 0.5) * 0.25 * k);
    }
    for (const bb of bubbles) {
      bb.vx += (Math.random() - 0.5) * 50 * k;
      bb.vy -= 30 * k;
    }
    ensureLoopRunning();
  }

  function shakeJar(intensity) {
    jiggleJar(Math.max(0.2, Math.min(2.5, Number(intensity) || 1.0)));
  }

  function computeFloorBounds() {
    if (!cup || !Array.isArray(cup.walls) || cup.walls.length < 3) {
      return { minX: 150, maxX: 330, floorY: 500, rimY: 164 };
    }
    let maxY = -Infinity;
    for (const p of cup.walls) {
      if (p.y > maxY) maxY = p.y;
    }
    let minX = Infinity;
    let maxX = -Infinity;
    for (const p of cup.walls) {
      if (p.y >= maxY - 38) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
      }
    }
    if (!Number.isFinite(minX) || maxX <= minX) {
      minX = cup.drop_x_min || 160;
      maxX = cup.drop_x_max || 320;
    }
    return {
      minX: minX + 10,
      maxX: maxX - 10,
      floorY: maxY - 8,
      rimY: (typeof cup.rim_y === 'number' ? cup.rim_y : 164) + 14
    };
  }

  function pointInCupInterior(x, y) {
    if (!cup || !Array.isArray(cup.walls) || cup.walls.length < 3) return false;
    const pts = cup.walls;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x;
      const yi = pts[i].y;
      const xj = pts[j].x;
      const yj = pts[j].y;
      const intersect = ((yi > y) !== (yj > y)) && (x < ((xj - xi) * (y - yi)) / ((yj - yi) || 1e-6) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function sampleCupInteriorPoint(bounds) {
    const pts = (cup && Array.isArray(cup.walls)) ? cup.walls : [];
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
      // Mild bottom-weighted curve so bubbles spread organically through the whole drink.
      const ry = topY + Math.pow(Math.random(), 0.72) * spanY;
      if (pointInCupInterior(rx, ry)) {
        return { x: rx, y: ry };
      }
    }
    const fSpanX = Math.max(12, bounds.maxX - bounds.minX);
    return {
      x: bounds.minX + Math.random() * fSpanX,
      y: bounds.floorY - Math.random() * Math.min(64, Math.max(10, bounds.floorY - bounds.rimY - 12))
    };
  }

  function spawnBubbleBurst(burst) {
    if (!cup || !burst) return;
    const count = Math.max(1, Math.min(20, Number(burst.count) || 3));
    const bounds = computeFloorBounds();
    for (let i = 0; i < count; i++) {
      if (bubbles.length >= MAX_BUBBLES) {
        bubbles.shift();
      }
      const pt = sampleCupInteriorPoint(bounds);
      const isAccent = i % 3 === 1 && burst.accent;
      bubbles.push({
        x: pt.x,
        y: pt.y,
        vx: (Math.random() - 0.5) * 18,
        vy: -(32 + Math.random() * 64),
        radius: 4.0 + Math.random() * 8.5,
        phase: Math.random() * Math.PI * 2,
        freq: 2.0 + Math.random() * 3.0,
        amp: 8 + Math.random() * 16,
        color: isAccent ? burst.accent : (burst.color || '#ff2c55'),
        rimColor: isAccent ? '#f8fafc' : (burst.accent || '#fda4af'),
        delay: Math.random() * 0.35,
        age: 0,
        maxAge: 4.5 + Math.random() * 2.5
      });
    }
    if (dynamicBodies.length > 0) {
      const now = performance.now();
      if (now - lastBubbleJiggleAt > 120) {
        lastBubbleJiggleAt = now;
        // k = sqrt(0.005) ≈ 0.07 delivers ~0.5% shake energy for a subtle fizzy shimmer.
        jiggleJar(0.07);
      }
    }
    ensureLoopRunning();
  }

  function stepBubbles(dtSec) {
    if (bubbles.length === 0 && popRings.length === 0) return;
    const bounds = computeFloorBounds();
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
            duration: 0.24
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

  function clipCupInterior(c) {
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

  function drawHeartBubbles(c) {
    if (bubbles.length === 0) return;
    c.save();
    clipCupInterior(c);
    for (const bb of bubbles) {
      if (bb.delay > 0) continue;
      const fadeIn = Math.min(1, bb.age / 0.25);
      const r = bb.radius;
      c.save();
      c.translate(bb.x, bb.y);
      c.rotate(Math.sin(bb.phase * 0.7) * 0.2);
      c.globalAlpha = 0.78 * fadeIn;

      drawHeartPath(c, 0, 0, r);
      c.fillStyle = bb.color;
      c.globalAlpha = 0.42 * fadeIn;
      c.fill();

      c.lineWidth = Math.max(1.2, r * 0.16);
      c.strokeStyle = bb.rimColor;
      c.globalAlpha = 0.85 * fadeIn;
      c.stroke();

      // Tiny glossy specular dot on top-left lobe
      c.beginPath();
      c.arc(-r * 0.34, -r * 0.24, Math.max(1, r * 0.18), 0, Math.PI * 2);
      c.fillStyle = '#ffffff';
      c.globalAlpha = 0.75 * fadeIn;
      c.fill();
      c.restore();
    }
    c.restore();
  }

  function drawPopRings(c) {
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

  function drawColliderDebug(c) {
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

    // Rim lip markers
    c.setLineDash([]);
    c.fillStyle = '#facc15';
    for (const idx of [0, cup.walls.length - 1]) {
      const p = cup.walls[idx];
      if (!p) continue;
      c.beginPath();
      c.arc(p.x, p.y, 5, 0, Math.PI * 2);
      c.fill();
    }

    // Drop zone bar
    const dropDebugY = Math.max(8, (typeof cup.rim_y === 'number' ? cup.rim_y : 164) - (cfg.drop_height || 180));
    c.strokeStyle = '#a855f7';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(cup.drop_x_min, dropDebugY);
    c.lineTo(cup.drop_x_max, dropDebugY);
    c.stroke();
    c.restore();
  }

  function render() {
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

    // 2. Dynamic rigid-body tokens (remote gift/sticker images when available, procedural sprites otherwise)
    for (const b of dynamicBodies) {
      const meta = b.plugin;
      if (!meta || !meta.token) continue;
      const tok = meta.token;
      const r = meta.radius;
      ctx.save();
      ctx.translate(b.position.x, b.position.y);
      ctx.rotate(b.angle);
      const remote = tok.image_url ? getRemoteTokenImage(tok.image_url) : null;
      if (remote && remote.ready && !remote.failed) {
        const box = r * 2.18;
        const iw = remote.img.naturalWidth || 1;
        const ih = remote.img.naturalHeight || 1;
        const aspect = iw / ih;
        let dw = box;
        let dh = box;
        if (aspect > 1) dh = box / aspect;
        else dw = box * aspect;
        ctx.shadowColor = 'rgba(2, 6, 23, 0.55)';
        ctx.shadowBlur = 5;
        ctx.shadowOffsetY = 2;
        ctx.drawImage(remote.img, -dw / 2, -dh / 2, dw, dh);
      } else {
        const sprite = getTokenSprite(tok, r);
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

  function updateImpactMass(now) {
    for (const b of dynamicBodies) {
      const meta = b.plugin;
      if (!meta || meta.settledMass) continue;
      const age = now - meta.bornAt;
      const spd = Math.hypot(b.velocity.x, b.velocity.y);
      const decayStart = (age > 420 && spd < 1.5) ? 420 : 650;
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

  function cullSpilledBodies() {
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

  let rafId = null;
  let lastFrameTs = 0;
  let accumulator = 0;
  let isVisible = true;

  function tick(ts) {
    rafId = null;
    if (!isVisible) return;

    if (lastFrameTs === 0) lastFrameTs = ts;
    const rawDt = ts - lastFrameTs;
    lastFrameTs = ts;
    const dt = Math.min(50, Math.max(0, rawDt));

    // Drain staggered spawn queue
    while (spawnQueue.length > 0 && spawnQueue[0].at <= ts) {
      const item = spawnQueue.shift();
      spawnToken(item.token);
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

    cullSpilledBodies();
    updateImpactMass(ts);
    stepBubbles(dt / 1000);
    render();

    rafId = requestAnimationFrame(tick);
  }

  function ensureLoopRunning() {
    if (!isVisible || rafId !== null) return;
    lastFrameTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function setVisible(next) {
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
      setVisible(!ev.skipped && !document.hidden);
    });
  } else if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(function (entries) {
      for (const entry of entries) {
        setVisible(entry.isIntersecting && !document.hidden);
      }
    }, { rootMargin: '120px' });
    io.observe(stageWrap);
  }

  function acceptSeq(payload) {
    if (!payload || typeof payload !== 'object') return true;
    if (payload.instance_id && currentInstanceId && payload.instance_id !== currentInstanceId) {
      // Fresh plugin instance after reload/re-enable: reset sequence watermark and accept new stream.
      currentInstanceId = payload.instance_id;
      lastSeq = 0;
    } else if (payload.instance_id && !currentInstanceId) {
      currentInstanceId = payload.instance_id;
    }
    if (typeof payload.seq !== 'number') return true;
    if (payload.seq <= lastSeq) return false;
    lastSeq = payload.seq;
    return true;
  }

  function spawnPreviewDemo() {
    const demo = [
      { shape: 'circle', color: '#9146ff', accent: '#ffffff', glyph: 'platform_twitch', radius: 21, mass: 1.2 },
      { shape: 'twitch_bit', color: '#a855f7', accent: '#f3e8ff', glyph: 'twitch_bit', radius: 19, mass: 1.0 },
      { shape: 'circle', color: '#ff0033', accent: '#ffffff', glyph: 'platform_youtube', radius: 21, mass: 1.2 },
      { shape: 'kick_coin', color: '#d97706', accent: '#53fc18', glyph: 'kick_coin', radius: 20, mass: 1.25 },
      { shape: 'circle', color: '#0f172a', accent: '#25f4ee', glyph: 'platform_tiktok', radius: 20, mass: 1.1 },
      { shape: 'box', color: '#9146ff', accent: '#ffffff', glyph: 'platform_twitch', badge: 'gift', radius: 19, mass: 1.15 },
      { shape: 'circle', color: '#0284c7', accent: '#e0f2fe', glyph: 'follow', radius: 17, mass: 0.9 }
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
      connectInPreview: true
    });

    if (typeof sdk.onReload === 'function') {
      sdk.onReload(function () {
        lastSeq = 0;
        backURL = '';
        frontURL = '';
      });
    }

    sdk.onEvent('state', function (payload) {
      if (!payload || typeof payload !== 'object') return;
      if (payload.instance_id && payload.instance_id !== currentInstanceId) {
        currentInstanceId = payload.instance_id;
        lastSeq = (typeof payload.seq === 'number') ? payload.seq : 0;
        backURL = '';
        frontURL = '';
      } else if (typeof payload.seq === 'number' && payload.seq > lastSeq) {
        lastSeq = payload.seq;
      }
      if (typeof payload.total_events === 'number') totalEvents = payload.total_events;
      applyConfig(payload.config, payload.cup, payload.asset_version);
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

    sdk.onEvent('config', function (payload) {
      if (!payload || typeof payload !== 'object') return;
      applyConfig(payload.config, payload.cup, payload.asset_version);
    });

    sdk.onEvent('drop', function (payload) {
      if (!acceptSeq(payload)) return;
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

    sdk.onEvent('bubbles', function (payload) {
      if (!acceptSeq(payload)) return;
      spawnBubbleBurst(payload);
    });

    sdk.onEvent('redrop', function (payload) {
      if (!acceptSeq(payload)) return;
      clearJar();
      if (typeof payload.total_events === 'number') totalEvents = payload.total_events;
      const pace = Math.max(35, Math.min(400, Number(payload.pace_ms) || cfg.redrop_pace_ms || 110));
      enqueueTokens(payload.tokens, pace);
      const count = payload.tokens ? payload.tokens.length : 0;
      showToast(payload.label || ('Redropping session (' + count + ' items)'));
    });

    sdk.onEvent('clear', function (payload) {
      if (!acceptSeq(payload)) return;
      if (typeof payload.total_events === 'number') totalEvents = payload.total_events;
      clearJar();
    });

    sdk.onEvent('shake', function (payload) {
      if (!acceptSeq(payload)) return;
      shakeJar(payload.intensity);
    });

    sdk.onStyle(function (style) {
      if (!style || !style.values) return;
      const v = style.values;
      const patch = {};
      if (typeof v.cup_id === 'string' && v.cup_id) patch.cup_id = v.cup_id;
      if (typeof v.glass_tint === 'string' && v.glass_tint) patch.glass_tint = v.glass_tint;
      if (typeof v.glass_opacity_pct === 'number') patch.glass_opacity = v.glass_opacity_pct / 100;
      else if (typeof v.glass_opacity === 'number') patch.glass_opacity = v.glass_opacity;
      if (typeof v.show_labels === 'boolean') patch.show_labels = v.show_labels;
      if (typeof v.show_counter === 'boolean') patch.show_counter = v.show_counter;
      if (typeof v.show_collider === 'boolean') patch.show_collider = v.show_collider;
      if (typeof v.gravity_pct === 'number') patch.gravity = v.gravity_pct / 100;
      else if (typeof v.gravity === 'number') patch.gravity = v.gravity;
      if (typeof v.bounciness_pct === 'number') patch.restitution = v.bounciness_pct / 100;
      else if (typeof v.restitution === 'number') patch.restitution = v.restitution;
      if (typeof v.friction_pct === 'number') patch.friction = v.friction_pct / 100;
      else if (typeof v.friction === 'number') patch.friction = v.friction;
      if (typeof v.air_drag_pct === 'number') patch.air_drag = v.air_drag_pct / 100;
      else if (typeof v.air_drag === 'number') patch.air_drag = v.air_drag;
      if (typeof v.token_scale_pct === 'number') patch.token_scale = v.token_scale_pct / 100;
      else if (typeof v.token_scale === 'number') patch.token_scale = v.token_scale;
      if (typeof v.drop_height === 'number') patch.drop_height = v.drop_height;
      if (typeof v.drop_velocity === 'number') patch.drop_velocity = v.drop_velocity;
      if (typeof v.drop_spread_pct === 'number') patch.drop_spread = v.drop_spread_pct / 100;
      else if (typeof v.drop_spread === 'number') patch.drop_spread = v.drop_spread;
      if (typeof v.drop_impact_mass === 'number') patch.drop_impact_mass = v.drop_impact_mass;
      if (typeof v.drop_shake_pct === 'number') patch.drop_shake = v.drop_shake_pct / 100;
      else if (typeof v.drop_shake === 'number') patch.drop_shake = v.drop_shake;
      if (typeof v.max_bodies === 'number') patch.max_bodies = v.max_bodies;
      if (typeof v.redrop_pace_ms === 'number') patch.redrop_pace_ms = v.redrop_pace_ms;
      if (typeof v.allow_spill === 'boolean') patch.allow_spill = v.allow_spill;
      if (typeof v.like_mode === 'string' && v.like_mode) patch.like_mode = v.like_mode;
      if (Object.keys(patch).length > 0) {
        applyConfig(patch);
      }
    });
  }

  ensureLoopRunning();
})();
