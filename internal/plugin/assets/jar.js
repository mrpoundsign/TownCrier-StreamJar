"use strict";
(() => {
  // src/gems.ts
  var GEM_3X3_V1_COLS = 3;
  var GEM_3X3_V1_ROWS = 3;
  var SKIN_BASE_PATH = "/plugins/com.github.mrpoundsign.streamjar/overlay/skins/";
  var GEM_3X3_V1_SLOTS = [
    // Row 0
    { key: "circle", label: "Circle Coin", col: 0, row: 0, overlayNote: "Subs, SC, Follow, Pts" },
    { key: "box", label: "Gift Sub Square", col: 1, row: 0, overlayNote: "All gift subs + bow" },
    { key: "twitch_bit", label: "Bit Crystal", col: 2, row: 0, overlayNote: "All 5 Bit tiers" },
    // Row 1
    { key: "kick_coin", label: "Kick Coin", col: 0, row: 1, overlayNote: "Kick K emblem" },
    { key: "hex", label: "Hex Gem", col: 1, row: 1, overlayNote: "Gifts, Stickers, Share" },
    { key: "heart", label: "Heart", col: 2, row: 1, overlayNote: "Charity & Like tokens" },
    // Row 2
    { key: "shield", label: "Shield", col: 0, row: 2, overlayNote: "Raids" },
    { key: "bubble", label: "Fizzy Bubble", col: 1, row: 2, overlayNote: "Rising drink bubbles" },
    { key: "gem", label: "Octagon Gem", col: 2, row: 2, overlayNote: "Default fallback" }
  ];
  function normalizeGemStyle(raw) {
    switch (raw) {
      case "crystal":
      case "pixel":
      case "bezel":
      case "custom_3x3":
      case "custom_single":
        return raw;
      default:
        return "default";
    }
  }
  function isBuiltInGemStyle(style) {
    return style === "crystal" || style === "pixel" || style === "bezel";
  }
  function isCustomGemStyle(style) {
    return style === "custom_3x3" || style === "custom_single";
  }
  function builtInSkinSheetURL(style) {
    return isBuiltInGemStyle(style) ? `${SKIN_BASE_PATH}${style}.png` : "";
  }
  function effectiveShouldColorize(style, customColorize) {
    if (isBuiltInGemStyle(style)) return true;
    if (isCustomGemStyle(style)) return customColorize;
    return false;
  }
  function resolveShapeSlot(token) {
    switch ((token.shape ?? "").toLowerCase().trim()) {
      case "box":
        return "box";
      case "twitch_bit":
        return "twitch_bit";
      case "kick_coin":
        return "kick_coin";
      case "hex":
        return "hex";
      case "heart":
        return "heart";
      case "shield":
        return "shield";
      case "gem":
      case "star":
        return "gem";
      default:
        return "circle";
    }
  }
  function resolveActiveCellKey(token, style) {
    if (style === "default") return null;
    if (style === "custom_single") return "single";
    return resolveShapeSlot(token);
  }
  function shouldDrawOverlayGlyph(glyph, showIcons) {
    if (!showIcons) return false;
    const g = (glyph ?? "").trim();
    return g !== "" && g !== "twitch_bit";
  }
  function shouldDrawGiftBowBadge(badge, showIcons) {
    return badge === "gift" && showIcons;
  }
  function shouldDrawRemoteOnGem(hasCustomCell, showIcons) {
    return hasCustomCell && showIcons;
  }
  function normalizeAvatarMode(raw) {
    switch (typeof raw === "string" ? raw.toLowerCase().trim() : "") {
      case "off":
        return "off";
      case "subs":
        return "subs";
      case "follows":
        return "follows";
      case "subs_and_follows":
        return "subs_and_follows";
      default:
        return "subs";
    }
  }
  function shouldUseAvatarForToken(token, mode, showIcons) {
    if (!showIcons || mode === "off") return false;
    switch ((token.kind ?? "").toLowerCase().trim()) {
      case "sub":
      case "resub":
      case "sub_upgrade":
      case "gift_sub":
      case "gift_redemption":
        return mode === "subs" || mode === "subs_and_follows";
      case "follow":
        return mode === "follows" || mode === "subs_and_follows";
      default:
        return false;
    }
  }
  function resolveTokenAvatarURL(token, authToken) {
    const direct = (token.avatar_url ?? "").trim();
    if (direct && !/\s/.test(direct) && /^https?:\/\//i.test(direct)) {
      return direct;
    }
    const plat = (token.platform ?? "").toLowerCase().trim();
    const userName = (token.user_name ?? "").trim();
    if ((plat === "twitch" || plat === "kick") && userName !== "") {
      const q = new URLSearchParams();
      q.set("platform", plat);
      q.set("user", userName);
      const channel = (token.channel ?? "").trim();
      if (channel) q.set("channel", channel);
      if (authToken) q.set("token", authToken);
      return "/api/overlay/avatar?" + q.toString();
    }
    return "";
  }
  function shouldDrawFollowPlusBadge(kind, hasAvatar, showIcons) {
    return showIcons && hasAvatar && (kind ?? "").toLowerCase().trim() === "follow";
  }
  function computeAlphaBounds(data, width, height, threshold = 8) {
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
      height: maxY - minY + 1
    };
  }
  function extractTrimmedCellCanvas(img, sx, sy, sw, sh) {
    const rw = Math.max(1, Math.round(sw));
    const rh = Math.max(1, Math.round(sh));
    const rawCanvas = document.createElement("canvas");
    rawCanvas.width = rw;
    rawCanvas.height = rh;
    const rawCtx = rawCanvas.getContext("2d");
    if (!rawCtx) {
      return { canvas: null, empty: true, bounds: null };
    }
    rawCtx.drawImage(img, sx, sy, sw, sh, 0, 0, rw, rh);
    let bounds;
    try {
      const imgData = rawCtx.getImageData(0, 0, rw, rh);
      bounds = computeAlphaBounds(imgData.data, rw, rh);
    } catch {
      return {
        canvas: rawCanvas,
        empty: false,
        bounds: { x: 0, y: 0, width: rw, height: rh }
      };
    }
    if (!bounds) {
      return { canvas: null, empty: true, bounds: null };
    }
    const trimCanvas = document.createElement("canvas");
    trimCanvas.width = bounds.width;
    trimCanvas.height = bounds.height;
    const trimCtx = trimCanvas.getContext("2d");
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
      bounds.height
    );
    return { canvas: trimCanvas, empty: false, bounds };
  }
  function sliceGemSheet(img, singleMode) {
    const out = /* @__PURE__ */ new Map();
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    if (iw <= 0 || ih <= 0) {
      return out;
    }
    if (singleMode) {
      out.set("single", extractTrimmedCellCanvas(img, 0, 0, iw, ih));
      return out;
    }
    const cw = iw / GEM_3X3_V1_COLS;
    const ch = ih / GEM_3X3_V1_ROWS;
    for (const def of GEM_3X3_V1_SLOTS) {
      out.set(def.key, extractTrimmedCellCanvas(img, def.col * cw, def.row * ch, cw, ch));
    }
    return out;
  }

  // src/palette.ts
  var PALETTE_STOPS = [0, 0.28, 0.56, 0.82, 1];
  var TOKEN_PALETTES = {
    // Subs & Gift Subs
    sub_twitch: { key: "sub_twitch", outline: "#14062b", dark: "#4c1d95", base: "#9146ff", light: "#d8b4fe", specular: "#ffffff" },
    sub_twitch_high: { key: "sub_twitch_high", outline: "#14062b", dark: "#5b21b6", base: "#9146ff", light: "#fde047", specular: "#fefce8" },
    sub_youtube: { key: "sub_youtube", outline: "#29040b", dark: "#881337", base: "#ff0033", light: "#fda4af", specular: "#ffffff" },
    sub_kick: { key: "sub_kick", outline: "#041c09", dark: "#15803d", base: "#53fc18", light: "#d9f99d", specular: "#ffffff" },
    sub_tiktok: { key: "sub_tiktok", outline: "#020617", dark: "#0f172a", base: "#1e293b", light: "#25f4ee", specular: "#ffffff" },
    sub_other: { key: "sub_other", outline: "#061a2b", dark: "#0c4a6e", base: "#38bdf8", light: "#bae6fd", specular: "#ffffff" },
    // Twitch Bits (5 tiers)
    bits_1: { key: "bits_1", outline: "#0f172a", dark: "#475569", base: "#94a3b8", light: "#e2e8f0", specular: "#ffffff" },
    bits_100: { key: "bits_100", outline: "#190530", dark: "#581c87", base: "#a855f7", light: "#f0abfc", specular: "#ffffff" },
    bits_1000: { key: "bits_1000", outline: "#04211f", dark: "#115e59", base: "#14b8a6", light: "#99f6e4", specular: "#ffffff" },
    bits_5000: { key: "bits_5000", outline: "#0a1633", dark: "#1e3a8a", base: "#3b82f6", light: "#bfdbfe", specular: "#ffffff" },
    bits_10000: { key: "bits_10000", outline: "#260508", dark: "#7f1d1d", base: "#ef4444", light: "#fecaca", specular: "#ffffff" },
    // YouTube Super Chats (7 tiers)
    sc_1: { key: "sc_1", outline: "#0a1633", dark: "#1e3a8a", base: "#3b82f6", light: "#bfdbfe", specular: "#ffffff" },
    sc_2: { key: "sc_2", outline: "#041f29", dark: "#155e75", base: "#06b6d4", light: "#a5f3fc", specular: "#ffffff" },
    sc_5: { key: "sc_5", outline: "#042117", dark: "#065f46", base: "#10b981", light: "#a7f3d0", specular: "#ffffff" },
    sc_10: { key: "sc_10", outline: "#261404", dark: "#854d0e", base: "#eab308", light: "#fef08a", specular: "#ffffff" },
    sc_20: { key: "sc_20", outline: "#290d04", dark: "#9a3412", base: "#f97316", light: "#fed7aa", specular: "#ffffff" },
    sc_50: { key: "sc_50", outline: "#2b0618", dark: "#9d174d", base: "#ec4899", light: "#fbcfe8", specular: "#ffffff" },
    sc_100: { key: "sc_100", outline: "#260508", dark: "#7f1d1d", base: "#ef4444", light: "#fecaca", specular: "#ffffff" },
    // Kick Coin & Gifts
    kick_coin: { key: "kick_coin", outline: "#241103", dark: "#78350f", base: "#d97706", light: "#fde68a", specular: "#ffffff" },
    yt_gift: { key: "yt_gift", outline: "#261304", dark: "#92400e", base: "#f59e0b", light: "#fef08a", specular: "#ffffff" },
    gift_rose: { key: "gift_rose", outline: "#290610", dark: "#9f1239", base: "#f43f5e", light: "#fda4af", specular: "#ffffff" },
    gift_other: { key: "gift_other", outline: "#260412", dark: "#9d174d", base: "#ff2c55", light: "#25f4ee", specular: "#ffffff" },
    // Community & Likes
    follow: { key: "follow", outline: "#051c2c", dark: "#0369a1", base: "#0ea5e9", light: "#bae6fd", specular: "#ffffff" },
    charity: { key: "charity", outline: "#290610", dark: "#9f1239", base: "#f43f5e", light: "#fecdd3", specular: "#ffffff" },
    raid: { key: "raid", outline: "#261204", dark: "#92400e", base: "#f59e0b", light: "#fef08a", specular: "#ffffff" },
    redemption: { key: "redemption", outline: "#041f29", dark: "#0e7490", base: "#06b6d4", light: "#cffafe", specular: "#ffffff" },
    watch_streak: { key: "watch_streak", outline: "#2b0f04", dark: "#9a3412", base: "#fb923c", light: "#fed7aa", specular: "#ffffff" },
    share: { key: "share", outline: "#180a33", dark: "#5b21b6", base: "#a78bfa", light: "#ede9fe", specular: "#ffffff" },
    like: { key: "like", outline: "#260412", dark: "#be123c", base: "#ff2c55", light: "#fda4af", specular: "#ffffff" },
    default: { key: "default", outline: "#061a2b", dark: "#0369a1", base: "#38bdf8", light: "#e0f2fe", specular: "#ffffff" }
  };
  function parseHexRGB(hex) {
    const s = hex.trim().replace(/^#/, "");
    if (s.length === 3) {
      return [
        parseInt(s[0] + s[0], 16) || 0,
        parseInt(s[1] + s[1], 16) || 0,
        parseInt(s[2] + s[2], 16) || 0
      ];
    }
    if (s.length !== 6) {
      return [128, 128, 128];
    }
    const n = parseInt(s, 16);
    if (Number.isNaN(n)) return [128, 128, 128];
    return [n >> 16 & 255, n >> 8 & 255, n & 255];
  }
  function clampByte(n) {
    return Math.max(0, Math.min(255, Math.round(n)));
  }
  function mixRGB(a, b, t) {
    return [
      clampByte(a[0] + (b[0] - a[0]) * t),
      clampByte(a[1] + (b[1] - a[1]) * t),
      clampByte(a[2] + (b[2] - a[2]) * t)
    ];
  }
  function buildPaletteLUT(palette) {
    const stops = [
      parseHexRGB(palette.outline),
      parseHexRGB(palette.dark),
      parseHexRGB(palette.base),
      parseHexRGB(palette.light),
      parseHexRGB(palette.specular)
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
  function applyPaletteRamp(rgba, lut) {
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
        Math.min(255, Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]))
      );
      const off = lum * 3;
      out[i] = lut[off];
      out[i + 1] = lut[off + 1];
      out[i + 2] = lut[off + 2];
      out[i + 3] = a;
    }
    return out;
  }
  function normHex(raw) {
    return (raw ?? "").toLowerCase().trim();
  }
  function resolveTokenPalette(token) {
    const kind = (token.kind ?? "").toLowerCase().trim();
    const plat = (token.platform ?? "").toLowerCase().trim();
    const shape = (token.shape ?? "").toLowerCase().trim();
    const color = normHex(token.color);
    const accent = normHex(token.accent);
    const glyph = (token.glyph ?? "").toLowerCase().trim();
    const label = token.label ?? "";
    if (shape === "kick_coin" || kind === "gift" && plat === "kick") {
      return TOKEN_PALETTES.kick_coin;
    }
    if (shape === "twitch_bit" || kind === "cheer" || kind === "bits_badge_tier") {
      switch (color) {
        case "#ef4444":
          return TOKEN_PALETTES.bits_10000;
        case "#3b82f6":
          return TOKEN_PALETTES.bits_5000;
        case "#14b8a6":
          return TOKEN_PALETTES.bits_1000;
        case "#94a3b8":
          return TOKEN_PALETTES.bits_1;
        default:
          return TOKEN_PALETTES.bits_100;
      }
    }
    switch (kind) {
      case "sub":
      case "resub":
      case "sub_upgrade":
      case "gift_sub":
      case "gift_redemption":
        switch (plat) {
          case "twitch":
            if ((kind === "sub" || kind === "resub" || kind === "sub_upgrade") && (accent === "#facc15" || accent === "#e2e8f0" || /\bT[23]\b/i.test(label))) {
              return TOKEN_PALETTES.sub_twitch_high;
            }
            return TOKEN_PALETTES.sub_twitch;
          case "youtube":
            return TOKEN_PALETTES.sub_youtube;
          case "kick":
            return TOKEN_PALETTES.sub_kick;
          case "tiktok":
            return TOKEN_PALETTES.sub_tiktok;
          default:
            return TOKEN_PALETTES.sub_other;
        }
      case "super_chat":
        switch (color) {
          case "#ef4444":
            return TOKEN_PALETTES.sc_100;
          case "#ec4899":
            return TOKEN_PALETTES.sc_50;
          case "#f97316":
            return TOKEN_PALETTES.sc_20;
          case "#eab308":
            return TOKEN_PALETTES.sc_10;
          case "#06b6d4":
            return TOKEN_PALETTES.sc_2;
          case "#3b82f6":
            return TOKEN_PALETTES.sc_1;
          default:
            return TOKEN_PALETTES.sc_5;
        }
      case "super_sticker":
        return TOKEN_PALETTES.yt_gift;
      case "gift":
        if (plat === "youtube") return TOKEN_PALETTES.yt_gift;
        if (glyph === "rose" || color === "#f43f5e") return TOKEN_PALETTES.gift_rose;
        return TOKEN_PALETTES.gift_other;
      case "follow":
        return TOKEN_PALETTES.follow;
      case "charity_donation":
        return TOKEN_PALETTES.charity;
      case "raid":
        return TOKEN_PALETTES.raid;
      case "redemption":
        return TOKEN_PALETTES.redemption;
      case "watch_streak":
        return TOKEN_PALETTES.watch_streak;
      case "share":
        return TOKEN_PALETTES.share;
      case "like":
        return TOKEN_PALETTES.like;
      default:
        return TOKEN_PALETTES.default;
    }
  }
  function rgbToHex(rgb) {
    const toHex = (n) => clampByte(n).toString(16).padStart(2, "0");
    return "#" + toHex(rgb[0]) + toHex(rgb[1]) + toHex(rgb[2]);
  }
  function resolveBubblePalette(color, rimColor) {
    const baseRGB = parseHexRGB(color || "#ff2c55");
    const rimRGB = parseHexRGB(rimColor || "#fda4af");
    const darkRGB = mixRGB([12, 8, 18], baseRGB, 0.45);
    const outlineRGB = mixRGB([12, 8, 18], baseRGB, 0.18);
    return {
      key: "bubble_" + normHex(color) + "_" + normHex(rimColor),
      outline: rgbToHex(outlineRGB),
      dark: rgbToHex(darkRGB),
      base: rgbToHex(baseRGB),
      light: rgbToHex(rimRGB),
      specular: "#ffffff"
    };
  }

  // src/math.ts
  function withToken(url, authToken, bust) {
    if (!url) return "";
    if (/^https?:\/\//i.test(url) || /^data:/i.test(url)) {
      return url;
    }
    const q = [];
    if (authToken) q.push("token=" + encodeURIComponent(authToken));
    if (bust !== void 0 && bust !== "" && bust !== 0) {
      q.push("v=" + encodeURIComponent(String(bust)));
    }
    return url + (q.length ? (url.includes("?") ? "&" : "?") + q.join("&") : "");
  }
  function computeCupSig(c, allowSpill) {
    if (!c) return "";
    const w = Array.isArray(c.walls) ? c.walls.map((p) => p.x.toFixed(1) + "," + p.y.toFixed(1)).join(";") : "";
    return c.id + "|" + w + "|" + (allowSpill ? "spill" : "contain");
  }
  function acceptSeqState(prev, payload) {
    if (!payload || typeof payload !== "object") {
      return { accepted: true, state: prev };
    }
    let currentInstanceId = prev.currentInstanceId;
    let lastSeq = prev.lastSeq;
    if (payload.instance_id && currentInstanceId && payload.instance_id !== currentInstanceId) {
      currentInstanceId = payload.instance_id;
      lastSeq = 0;
    } else if (payload.instance_id && !currentInstanceId) {
      currentInstanceId = payload.instance_id;
    }
    if (typeof payload.seq !== "number") {
      return { accepted: true, state: { currentInstanceId, lastSeq } };
    }
    if (payload.seq <= lastSeq) {
      return { accepted: false, state: { currentInstanceId, lastSeq } };
    }
    lastSeq = payload.seq;
    return { accepted: true, state: { currentInstanceId, lastSeq } };
  }
  function computeFloorBounds(cup) {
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
      rimY: (typeof cup.rim_y === "number" ? cup.rim_y : 164) + 14
    };
  }
  function pointInCupInterior(pts, x, y) {
    if (!pts || pts.length < 3) return false;
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i].x;
      const yi = pts[i].y;
      const xj = pts[j].x;
      const yj = pts[j].y;
      const intersect = yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi || 1e-6) + xi;
      if (intersect) inside = !inside;
    }
    return inside;
  }
  function hasEnteredCupBelowRim(bodyY, rimY) {
    return bodyY > rimY;
  }
  function shouldBodyReceiveShake(bodyY, rimY, alreadyEntered) {
    return alreadyEntered || hasEnteredCupBelowRim(bodyY, rimY);
  }
  function parseStylePatch(values) {
    const patch = {};
    if (!values || typeof values !== "object") return patch;
    const v = values;
    if (typeof v.cup_id === "string" && v.cup_id) patch.cup_id = v.cup_id;
    if (typeof v.glass_tint === "string" && v.glass_tint) patch.glass_tint = v.glass_tint;
    if (typeof v.glass_opacity_pct === "number") patch.glass_opacity = v.glass_opacity_pct / 100;
    else if (typeof v.glass_opacity === "number") patch.glass_opacity = v.glass_opacity;
    if (typeof v.show_labels === "boolean") patch.show_labels = v.show_labels;
    if (typeof v.show_counter === "boolean") patch.show_counter = v.show_counter;
    if (typeof v.show_collider === "boolean") patch.show_collider = v.show_collider;
    if (typeof v.gravity_pct === "number") patch.gravity = v.gravity_pct / 100;
    else if (typeof v.gravity === "number") patch.gravity = v.gravity;
    if (typeof v.bounciness_pct === "number") patch.restitution = v.bounciness_pct / 100;
    else if (typeof v.restitution === "number") patch.restitution = v.restitution;
    if (typeof v.friction_pct === "number") patch.friction = v.friction_pct / 100;
    else if (typeof v.friction === "number") patch.friction = v.friction;
    if (typeof v.air_drag_pct === "number") patch.air_drag = v.air_drag_pct / 100;
    else if (typeof v.air_drag === "number") patch.air_drag = v.air_drag;
    if (typeof v.token_scale_pct === "number") patch.token_scale = v.token_scale_pct / 100;
    else if (typeof v.token_scale === "number") patch.token_scale = v.token_scale;
    if (typeof v.drop_height === "number") patch.drop_height = v.drop_height;
    if (typeof v.drop_velocity === "number") patch.drop_velocity = v.drop_velocity;
    if (typeof v.drop_spread_pct === "number") patch.drop_spread = v.drop_spread_pct / 100;
    else if (typeof v.drop_spread === "number") patch.drop_spread = v.drop_spread;
    if (typeof v.drop_impact_mass === "number") patch.drop_impact_mass = v.drop_impact_mass;
    if (typeof v.drop_shake_pct === "number") patch.drop_shake = v.drop_shake_pct / 100;
    else if (typeof v.drop_shake === "number") patch.drop_shake = v.drop_shake;
    if (typeof v.max_bodies === "number") patch.max_bodies = v.max_bodies;
    if (typeof v.redrop_pace_ms === "number") patch.redrop_pace_ms = v.redrop_pace_ms;
    if (typeof v.allow_spill === "boolean") patch.allow_spill = v.allow_spill;
    if (typeof v.like_mode === "string" && v.like_mode) patch.like_mode = v.like_mode;
    if (typeof v.gem_style === "string" && v.gem_style) {
      patch.gem_style = normalizeGemStyle(v.gem_style);
    }
    if (typeof v.custom_gem_colorize === "boolean") {
      patch.custom_gem_colorize = v.custom_gem_colorize;
    }
    if (typeof v.custom_gem_icons === "boolean") {
      patch.custom_gem_icons = v.custom_gem_icons;
    }
    if (typeof v.avatar_mode === "string" && v.avatar_mode) {
      patch.avatar_mode = normalizeAvatarMode(v.avatar_mode);
    }
    return patch;
  }

  // src/sprites.ts
  var lutCache = /* @__PURE__ */ new Map();
  function getLUT(palette) {
    const cached = lutCache.get(palette.key);
    if (cached) return cached;
    const lut = buildPaletteLUT(palette);
    if (lutCache.size > 64) lutCache.clear();
    lutCache.set(palette.key, lut);
    return lut;
  }
  function drawHeartPath(c, x, y, size) {
    const s = size;
    c.beginPath();
    c.moveTo(x, y + s * 0.65);
    c.bezierCurveTo(x - s * 1.15, y + s * 0.05, x - s * 1, y - s * 0.9, x, y - s * 0.28);
    c.bezierCurveTo(x + s * 1, y - s * 0.9, x + s * 1.15, y + s * 0.05, x, y + s * 0.65);
    c.closePath();
  }
  function drawPolygonPath(c, x, y, r, sides, rot) {
    c.beginPath();
    for (let i = 0; i < sides; i++) {
      const a = rot + i * Math.PI * 2 / sides;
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
      const a = -Math.PI / 2 + i * Math.PI / points;
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      if (i === 0) c.moveTo(px, py);
      else c.lineTo(px, py);
    }
    c.closePath();
  }
  function drawKickKPath(c, r, ox = 0, oy = 0) {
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
  function drawGlyph(c, glyph, r, accent) {
    c.save();
    c.fillStyle = accent || "#f8fafc";
    c.strokeStyle = accent || "#f8fafc";
    c.lineWidth = Math.max(1.8, r * 0.11);
    c.lineCap = "round";
    c.lineJoin = "round";
    switch (glyph) {
      case "heart":
        drawHeartPath(c, 0, r * 0.05, r * 0.42);
        c.fill();
        break;
      case "rose":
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
      case "gem":
        c.beginPath();
        c.moveTo(0, -r * 0.44);
        c.lineTo(r * 0.36, -r * 0.04);
        c.lineTo(0, r * 0.44);
        c.lineTo(-r * 0.36, -r * 0.04);
        c.closePath();
        c.fill();
        break;
      case "gift":
        c.strokeRect(-r * 0.34, -r * 0.26, r * 0.68, r * 0.58);
        c.beginPath();
        c.moveTo(0, -r * 0.26);
        c.lineTo(0, r * 0.32);
        c.moveTo(-r * 0.34, -r * 0.04);
        c.lineTo(r * 0.34, -r * 0.04);
        c.stroke();
        break;
      case "crown":
        c.beginPath();
        c.moveTo(-r * 0.36, r * 0.24);
        c.lineTo(-r * 0.4, -r * 0.2);
        c.lineTo(-r * 0.16, r * 0.02);
        c.lineTo(0, -r * 0.3);
        c.lineTo(r * 0.16, r * 0.02);
        c.lineTo(r * 0.4, -r * 0.2);
        c.lineTo(r * 0.36, r * 0.24);
        c.closePath();
        c.fill();
        break;
      case "shield":
        c.beginPath();
        c.moveTo(0, -r * 0.38);
        c.lineTo(r * 0.32, -r * 0.22);
        c.lineTo(r * 0.24, r * 0.18);
        c.lineTo(0, r * 0.4);
        c.lineTo(-r * 0.24, r * 0.18);
        c.lineTo(-r * 0.32, -r * 0.22);
        c.closePath();
        c.stroke();
        break;
      case "bolt":
        c.beginPath();
        c.moveTo(r * 0.08, -r * 0.4);
        c.lineTo(-r * 0.24, r * 0.04);
        c.lineTo(r * 0.02, r * 0.04);
        c.lineTo(-r * 0.1, r * 0.4);
        c.lineTo(r * 0.26, -r * 0.06);
        c.lineTo(0, -r * 0.06);
        c.closePath();
        c.fill();
        break;
      case "flame":
        c.beginPath();
        c.moveTo(0, -r * 0.4);
        c.quadraticCurveTo(r * 0.34, -r * 0.02, r * 0.22, r * 0.24);
        c.quadraticCurveTo(0, r * 0.42, -r * 0.22, r * 0.24);
        c.quadraticCurveTo(-r * 0.34, -r * 0.02, 0, -r * 0.4);
        c.fill();
        break;
      case "platform_twitch": {
        c.fillStyle = accent || "#ffffff";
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
        c.fillStyle = "#9146ff";
        c.fillRect(-r * 0.1, -r * 0.22, r * 0.12, r * 0.3);
        c.fillRect(r * 0.14, -r * 0.22, r * 0.12, r * 0.3);
        break;
      }
      case "platform_youtube": {
        c.fillStyle = accent || "#ffffff";
        c.beginPath();
        c.roundRect(-r * 0.46, -r * 0.32, r * 0.92, r * 0.64, r * 0.18);
        c.fill();
        c.fillStyle = "#ff0033";
        c.beginPath();
        c.moveTo(-r * 0.12, -r * 0.17);
        c.lineTo(r * 0.22, 0);
        c.lineTo(-r * 0.12, r * 0.17);
        c.closePath();
        c.fill();
        break;
      }
      case "platform_kick": {
        c.fillStyle = accent || "#052e16";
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
      case "platform_tiktok": {
        const drawNote = (ox, oy, col) => {
          c.save();
          c.translate(ox, oy);
          c.fillStyle = col;
          c.beginPath();
          c.arc(-r * 0.1, r * 0.24, r * 0.2, 0, Math.PI * 2);
          c.fill();
          c.fillRect(r * 0.02, -r * 0.4, r * 0.13, r * 0.64);
          c.beginPath();
          c.moveTo(r * 0.02, -r * 0.4);
          c.quadraticCurveTo(r * 0.32, -r * 0.36, r * 0.36, -r * 0.1);
          c.lineTo(r * 0.22, -r * 0.06);
          c.quadraticCurveTo(r * 0.18, -r * 0.22, r * 0.02, -r * 0.24);
          c.closePath();
          c.fill();
          c.restore();
        };
        drawNote(-r * 0.07, -r * 0.04, "#25f4ee");
        drawNote(r * 0.07, r * 0.04, "#ff2c55");
        drawNote(0, 0, "#ffffff");
        break;
      }
      case "follow": {
        c.fillStyle = accent || "#e0f2fe";
        c.beginPath();
        c.arc(-r * 0.1, -r * 0.18, r * 0.19, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.moveTo(-r * 0.42, r * 0.38);
        c.quadraticCurveTo(-r * 0.42, r * 0.08, -r * 0.1, r * 0.08);
        c.quadraticCurveTo(r * 0.22, r * 0.08, r * 0.22, r * 0.38);
        c.closePath();
        c.fill();
        c.strokeStyle = "#ffffff";
        c.lineWidth = Math.max(2, r * 0.12);
        c.beginPath();
        c.moveTo(r * 0.32, -r * 0.24);
        c.lineTo(r * 0.32, r * 0.1);
        c.moveTo(r * 0.15, -r * 0.07);
        c.lineTo(r * 0.49, -r * 0.07);
        c.stroke();
        break;
      }
      case "yt_gift": {
        c.fillStyle = "#fde047";
        c.beginPath();
        c.moveTo(0, -r * 0.42);
        c.lineTo(r * 0.34, -r * 0.12);
        c.lineTo(r * 0.22, r * 0.36);
        c.lineTo(-r * 0.22, r * 0.36);
        c.lineTo(-r * 0.34, -r * 0.12);
        c.closePath();
        c.fill();
        c.fillStyle = "rgba(255,255,255,0.65)";
        c.beginPath();
        c.moveTo(0, -r * 0.42);
        c.lineTo(r * 0.18, -r * 0.12);
        c.lineTo(-r * 0.18, -r * 0.12);
        c.closePath();
        c.fill();
        break;
      }
      case "kick_coin": {
        c.fillStyle = "#052e16";
        drawKickKPath(c, r, r * 0.02, r * 0.02);
        c.fill();
        c.fillStyle = "#53fc18";
        drawKickKPath(c, r, 0, 0);
        c.fill();
        break;
      }
      case "twitch_bit":
        break;
      case "coin":
        c.font = "bold " + Math.round(r * 0.72) + 'px "Segoe UI", system-ui, sans-serif';
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.fillText("$", 0, r * 0.04);
        break;
      default:
        drawStarPath(c, 0, 0, r * 0.4, r * 0.19, 5);
        c.fill();
        break;
    }
    c.restore();
  }
  function drawGiftBowBadge(c, r) {
    c.save();
    c.translate(r * 0.56, -r * 0.56);
    c.fillStyle = "#facc15";
    c.strokeStyle = "#713f12";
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
  function drawFollowPlusBadge(c, r) {
    const br = Math.max(5.5, r * 0.25);
    c.save();
    c.translate(r * 0.56, -r * 0.56);
    c.fillStyle = "#0284c7";
    c.strokeStyle = "#0f172a";
    c.lineWidth = Math.max(1.2, r * 0.07);
    c.beginPath();
    c.arc(0, 0, br, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = "#ffffff";
    c.lineWidth = Math.max(1.6, br * 0.34);
    c.lineCap = "round";
    const arm = br * 0.48;
    c.beginPath();
    c.moveTo(-arm, 0);
    c.lineTo(arm, 0);
    c.moveTo(0, -arm);
    c.lineTo(0, arm);
    c.stroke();
    c.restore();
  }
  function drawAvatarMedallion(c, img, r, ringColor) {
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
    c.shadowColor = "rgba(2, 6, 23, 0.5)";
    c.shadowBlur = 3;
    c.shadowOffsetY = 1;
    c.beginPath();
    c.arc(0, 0, avR, 0, Math.PI * 2);
    c.lineWidth = Math.max(1.6, r * 0.085);
    c.strokeStyle = ringColor || "rgba(255, 255, 255, 0.92)";
    c.stroke();
    c.restore();
  }
  function drawTwitchBitShape(c, r, color, accent) {
    c.shadowColor = "rgba(2, 6, 23, 0.5)";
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
    c.shadowColor = "transparent";
    c.fillStyle = "rgba(255, 255, 255, 0.34)";
    c.beginPath();
    c.moveTo(0, -r * 1.05);
    c.lineTo(-r * 0.86, r * 0.16);
    c.lineTo(0, r * 0.06);
    c.closePath();
    c.fill();
    c.fillStyle = "rgba(255, 255, 255, 0.14)";
    c.beginPath();
    c.moveTo(0, -r * 1.05);
    c.lineTo(r * 0.86, r * 0.16);
    c.lineTo(0, r * 0.06);
    c.closePath();
    c.fill();
    c.fillStyle = "rgba(15, 23, 42, 0.28)";
    c.beginPath();
    c.moveTo(0, r * 0.06);
    c.lineTo(r * 0.86, r * 0.16);
    c.lineTo(0, r * 1.02);
    c.closePath();
    c.fill();
    c.lineWidth = Math.max(1.8, r * 0.09);
    c.strokeStyle = accent || "#ffffff";
    c.beginPath();
    c.moveTo(0, -r * 1.05);
    c.lineTo(r * 0.86, r * 0.16);
    c.lineTo(0, r * 1.02);
    c.lineTo(-r * 0.86, r * 0.16);
    c.closePath();
    c.stroke();
    c.strokeStyle = "rgba(255,255,255,0.65)";
    c.lineWidth = Math.max(1.1, r * 0.055);
    c.beginPath();
    c.moveTo(-r * 0.86, r * 0.16);
    c.lineTo(0, r * 0.06);
    c.lineTo(r * 0.86, r * 0.16);
    c.moveTo(0, -r * 1.05);
    c.lineTo(0, r * 1.02);
    c.stroke();
  }
  function drawKickCoinBase(c, r) {
    c.shadowColor = "rgba(2, 6, 23, 0.5)";
    c.shadowBlur = r * 0.2;
    c.shadowOffsetY = r * 0.1;
    const coinGrad = c.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.08, 0, 0, r * 0.98);
    coinGrad.addColorStop(0, "#fcd34d");
    coinGrad.addColorStop(0.55, "#d97706");
    coinGrad.addColorStop(1, "#92400e");
    c.beginPath();
    c.arc(0, 0, r * 0.95, 0, Math.PI * 2);
    c.fillStyle = coinGrad;
    c.fill();
    c.shadowColor = "transparent";
    c.lineWidth = Math.max(2, r * 0.09);
    c.strokeStyle = "#fde68a";
    c.stroke();
    c.beginPath();
    c.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    c.lineWidth = Math.max(1.3, r * 0.06);
    c.strokeStyle = "rgba(255, 255, 255, 0.55)";
    c.stroke();
  }
  function drawStandardGemBody(c, shape, r, color, accent) {
    c.shadowColor = "rgba(2, 6, 23, 0.45)";
    c.shadowBlur = Math.max(4, r * 0.2);
    c.shadowOffsetY = Math.max(2, r * 0.09);
    switch (shape) {
      case "box": {
        const s = r * 1.56;
        c.beginPath();
        c.roundRect(-s / 2, -s / 2, s, s, r * 0.28);
        break;
      }
      case "hex":
        drawPolygonPath(c, 0, 0, r * 0.96, 6, -Math.PI / 6);
        break;
      case "gem":
        drawPolygonPath(c, 0, 0, r * 0.98, 8, Math.PI / 8);
        break;
      case "star":
        drawStarPath(c, 0, 0, r * 1.02, r * 0.72, 6);
        break;
      case "heart":
        drawHeartPath(c, 0, r * 0.06, r * 0.88);
        break;
      case "shield":
        c.beginPath();
        c.moveTo(0, -r * 0.96);
        c.lineTo(r * 0.86, -r * 0.56);
        c.lineTo(r * 0.7, r * 0.34);
        c.lineTo(0, r * 0.96);
        c.lineTo(-r * 0.7, r * 0.34);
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
    c.shadowColor = "transparent";
    c.lineWidth = Math.max(2, r * 0.09);
    c.strokeStyle = "rgba(248, 250, 252, 0.72)";
    c.stroke();
    const shineX = shape === "heart" ? -r * 0.3 : -r * 0.28;
    const shineY = shape === "heart" ? -r * 0.1 : -r * 0.32;
    const shineR = shape === "heart" ? r * 0.16 : r * 0.22;
    c.beginPath();
    c.arc(shineX, shineY, shineR, 0, Math.PI * 2);
    c.fillStyle = "rgba(255, 255, 255, 0.28)";
    c.fill();
  }
  function buildProceduralTokenSprite(token, radius, suppressOverlay = false) {
    const pad = 6;
    const size = Math.ceil((radius + pad) * 2);
    const dpr = 2;
    const off = document.createElement("canvas");
    off.width = size * dpr;
    off.height = size * dpr;
    const c = off.getContext("2d");
    c.scale(dpr, dpr);
    c.translate(size / 2, size / 2);
    const r = radius;
    const color = token.color || "#38bdf8";
    const accent = token.accent || "#e0f2fe";
    if (token.shape === "twitch_bit") {
      drawTwitchBitShape(c, r, color, accent);
      return { canvas: off, size };
    }
    if (token.shape === "kick_coin") {
      drawKickCoinBase(c, r);
      drawGlyph(c, "kick_coin", r, "#53fc18");
      return { canvas: off, size };
    }
    drawStandardGemBody(c, token.shape, r, color, accent);
    if (!suppressOverlay) {
      drawGlyph(c, token.glyph, r, accent === color ? "#ffffff" : accent);
      if (token.badge === "gift") {
        drawGiftBowBadge(c, r);
      }
    }
    return { canvas: off, size };
  }
  function createPaletteMappedCanvas(cellCanvas, palette) {
    const w = cellCanvas.width;
    const h = cellCanvas.height;
    if (w <= 0 || h <= 0) return cellCanvas;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const oc = out.getContext("2d");
    if (!oc) return cellCanvas;
    oc.drawImage(cellCanvas, 0, 0);
    try {
      const imgData = oc.getImageData(0, 0, w, h);
      const mapped = applyPaletteRamp(imgData.data, getLUT(palette));
      imgData.data.set(mapped);
      oc.putImageData(imgData, 0, 0);
    } catch {
      return cellCanvas;
    }
    return out;
  }
  function buildCustomGemTokenSprite(token, radius, cellCanvas, colorize, showIcons, hasRemoteImage, pixelated = false, suppressBadge = false) {
    const pad = 6;
    const size = Math.ceil((radius + pad) * 2);
    const dpr = 2;
    const off = document.createElement("canvas");
    off.width = size * dpr;
    off.height = size * dpr;
    const c = off.getContext("2d");
    c.scale(dpr, dpr);
    c.translate(size / 2, size / 2);
    const r = radius;
    const color = token.color || "#38bdf8";
    const accent = token.accent || "#e0f2fe";
    const source = colorize ? createPaletteMappedCanvas(cellCanvas, resolveTokenPalette(token)) : cellCanvas;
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
    c.shadowColor = "rgba(2, 6, 23, 0.48)";
    c.shadowBlur = 4;
    c.shadowOffsetY = 2;
    c.drawImage(source, -dw / 2, -dh / 2, dw, dh);
    c.restore();
    if (!hasRemoteImage && shouldDrawOverlayGlyph(token.glyph, showIcons)) {
      c.save();
      c.shadowColor = "rgba(2, 6, 23, 0.72)";
      c.shadowBlur = 3;
      c.shadowOffsetY = 1;
      drawGlyph(c, token.glyph, r, accent === color ? "#ffffff" : accent);
      c.restore();
    }
    if (!suppressBadge && shouldDrawGiftBowBadge(token.badge, showIcons)) {
      drawGiftBowBadge(c, r);
    }
    return { canvas: off, size };
  }

  // src/jar.ts
  var STAGE_W = 480;
  var STAGE_H = 600;
  var FIXED_DT_MS = 1e3 / 60;
  var SUBSTEPS = 4;
  var SUBSTEP_DT_MS = FIXED_DT_MS / SUBSTEPS;
  var MAX_FRAME_SPEED = 38;
  var MAX_BUBBLES = 120;
  var MAX_POP_RINGS = 48;
  (function() {
    "use strict";
    const { Engine, World, Bodies, Body, Composite, Sleeping } = window.Matter;
    const stageWrap = document.getElementById("stage-wrap");
    const canvas = document.getElementById("jar-canvas");
    const ctx = canvas.getContext("2d");
    const toastEl = document.getElementById("drop-toast");
    const counterEl = document.getElementById("jar-counter");
    const queryParams = new URLSearchParams(window.location.search);
    const authToken = queryParams.get("token") || "";
    let cfg = {
      cup_id: "mason_jar",
      glass_tint: "#38bdf8",
      glass_opacity: 0.85,
      show_labels: true,
      show_counter: false,
      show_collider: false,
      gravity: 1,
      restitution: 0.35,
      friction: 0.25,
      air_drag: 0.02,
      token_scale: 1,
      drop_height: 180,
      drop_velocity: 3,
      drop_spread: 0.65,
      drop_impact_mass: 12,
      drop_shake: 0.5,
      max_bodies: 180,
      allow_spill: true,
      redrop_pace_ms: 110,
      restore_on_load: true,
      like_mode: "off",
      gem_style: "default",
      custom_gem_colorize: true,
      custom_gem_icons: true,
      avatar_mode: "subs"
    };
    let cup = null;
    let cupSignature = "";
    let seqState = { currentInstanceId: "", lastSeq: 0 };
    let hydrated = false;
    let assetVersion = "";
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
    let backURL = "";
    let frontURL = "";
    let customSheetRawURL = "";
    let gemSheetURL = "";
    let gemSheetImg = null;
    let gemSheetSingle = false;
    let gemSheetCells = /* @__PURE__ */ new Map();
    const spriteCache = /* @__PURE__ */ new Map();
    const customSpriteCache = /* @__PURE__ */ new Map();
    const bubblePaletteCache = /* @__PURE__ */ new Map();
    const tokenImgCache = /* @__PURE__ */ new Map();
    function getRemoteTokenImage(url) {
      if (!url || !/^https?:\/\//i.test(url) && !/^\/api\/overlay\/avatar\?/i.test(url)) return null;
      const cached = tokenImgCache.get(url);
      if (cached) return cached;
      if (tokenImgCache.size > 160) {
        tokenImgCache.clear();
      }
      const entry = { img: new Image(), ready: false, failed: false };
      entry.img.referrerPolicy = "no-referrer";
      entry.img.decoding = "async";
      entry.img.onload = function() {
        entry.ready = entry.img.naturalWidth > 0;
        if (entry.ready) render();
      };
      entry.img.onerror = function() {
        entry.failed = true;
      };
      tokenImgCache.set(url, entry);
      entry.img.src = url;
      return entry;
    }
    function clearCustomGemSheet() {
      gemSheetURL = "";
      gemSheetImg = null;
      gemSheetCells.clear();
      customSpriteCache.clear();
      bubblePaletteCache.clear();
    }
    function resliceGemSheet() {
      gemSheetCells.clear();
      customSpriteCache.clear();
      bubblePaletteCache.clear();
      const isSingle = cfg.gem_style === "custom_single";
      if (gemSheetImg && gemSheetImg.naturalWidth > 0) {
        gemSheetCells = sliceGemSheet(gemSheetImg, isSingle);
      }
      gemSheetSingle = isSingle;
    }
    function loadGemSheetURL(rawURL, nextAssetVer) {
      const trimmed = rawURL.trim();
      if (!trimmed) {
        clearCustomGemSheet();
        return;
      }
      const ver = nextAssetVer || assetVersion || 1;
      const resolvedURL = withToken(trimmed, authToken, ver);
      const wantSingle = cfg.gem_style === "custom_single";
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
      img.decoding = "async";
      if (/^https?:\/\//i.test(resolvedURL)) {
        img.crossOrigin = "anonymous";
      }
      img.onload = function() {
        if (gemSheetURL !== resolvedURL) return;
        gemSheetImg = img;
        resliceGemSheet();
        render();
      };
      img.onerror = function() {
        if (gemSheetURL !== resolvedURL) return;
        gemSheetImg = null;
        gemSheetCells.clear();
        customSpriteCache.clear();
        bubblePaletteCache.clear();
      };
      img.src = resolvedURL;
    }
    function updateGemAssets(nextGems, nextAssetVer) {
      if (!nextGems || typeof nextGems !== "object") {
        return;
      }
      if (typeof nextGems.style === "string") {
        cfg.gem_style = normalizeGemStyle(nextGems.style);
      }
      if (typeof nextGems.colorize === "boolean") {
        cfg.custom_gem_colorize = nextGems.colorize;
      }
      if (typeof nextGems.icons === "boolean") {
        cfg.custom_gem_icons = nextGems.icons;
      }
      if (isCustomGemStyle(cfg.gem_style)) {
        customSheetRawURL = (nextGems.sheet_url ?? "").trim();
        loadGemSheetURL(customSheetRawURL, nextAssetVer);
        return;
      }
      if (isBuiltInGemStyle(cfg.gem_style)) {
        loadGemSheetURL(builtInSkinSheetURL(cfg.gem_style), nextAssetVer);
        return;
      }
      clearCustomGemSheet();
    }
    function getActiveGemCell(key) {
      if (!key) return null;
      const cell = gemSheetCells.get(key);
      if (!cell || cell.empty || !cell.canvas) return null;
      return cell.canvas;
    }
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
    window.addEventListener("resize", resizeCanvas);
    function loadImageLayer(url, isBack) {
      if (!url) {
        if (isBack) {
          backImg = null;
          backURL = "";
        } else {
          frontImg = null;
          frontURL = "";
        }
        return;
      }
      if (isBack && url === backURL && backImg) return;
      if (!isBack && url === frontURL && frontImg) return;
      const img = new Image();
      img.decoding = "async";
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = "anonymous";
      }
      img.onload = function() {
        if (isBack && backURL === url) backImg = img;
        if (!isBack && frontURL === url) frontImg = img;
      };
      img.onerror = function() {
        if (isBack && backURL === url) backImg = null;
        if (!isBack && frontURL === url) frontImg = null;
      };
      if (isBack) backURL = url;
      else frontURL = url;
      img.src = url;
    }
    function updateCupAssets(nextCup, nextAssetVer) {
      const ver = nextAssetVer || assetVersion || 1;
      const bSrc = nextCup.back_url ? withToken(nextCup.back_url, authToken, ver) : "";
      const fSrc = nextCup.front_url ? withToken(nextCup.front_url, authToken, ver) : "";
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
        label: "cup_wall"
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
          Object.assign({ angle: ang }, wallOpts)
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
    function applyConfig(nextCfg, nextCup, nextAssetVer, nextGems) {
      const prevStyle = cfg.gem_style;
      const prevColorize = cfg.custom_gem_colorize;
      const prevIcons = cfg.custom_gem_icons;
      const prevAvatarMode = cfg.avatar_mode;
      if (nextCfg && typeof nextCfg === "object") {
        cfg = Object.assign({}, cfg, nextCfg);
        cfg.gem_style = normalizeGemStyle(cfg.gem_style);
        cfg.avatar_mode = normalizeAvatarMode(cfg.avatar_mode);
      }
      engine.gravity.y = typeof cfg.gravity === "number" ? cfg.gravity : 1;
      for (const b of dynamicBodies) {
        b.restitution = cfg.restitution;
        b.friction = cfg.friction;
        b.frictionAir = cfg.air_drag;
      }
      for (const sb of staticBodies) {
        sb.restitution = Math.max(0.05, cfg.restitution * 0.55);
        sb.friction = Math.max(0.05, cfg.friction);
      }
      if (nextAssetVer !== void 0) {
        assetVersion = nextAssetVer;
      }
      if (nextCup && typeof nextCup === "object") {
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
        document.documentElement.style.setProperty("--jar-tint", cfg.glass_tint);
      }
      updateCounter();
      wakeAllBodies();
      if (prevAvatarMode !== cfg.avatar_mode) {
        render();
      }
    }
    function updateCounter() {
      if (!cfg.show_counter) {
        counterEl.classList.remove("visible");
        return;
      }
      const parts = [dynamicBodies.length + " in jar"];
      if (spilledCount > 0) parts.push(spilledCount + " spilled");
      if (totalEvents > 0) parts.push(totalEvents + " events");
      counterEl.textContent = parts.join(" \xB7 ");
      counterEl.classList.add("visible");
    }
    function showToast(text) {
      if (!cfg.show_labels || !text) return;
      toastEl.textContent = text;
      toastEl.classList.add("visible");
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(function() {
        toastEl.classList.remove("visible");
      }, 2800);
    }
    function getProceduralSprite(token, radius, suppressOverlay = false) {
      const key = [
        token.shape,
        token.color,
        token.accent,
        token.glyph,
        token.badge || "",
        suppressOverlay ? "a" : "g",
        Math.round(radius)
      ].join("|");
      const cached = spriteCache.get(key);
      if (cached) return cached;
      const entry = buildProceduralTokenSprite(token, radius, suppressOverlay);
      if (spriteCache.size > 200) spriteCache.clear();
      spriteCache.set(key, entry);
      return entry;
    }
    function getCustomGemSprite(token, cellKey, cellCanvas, radius, hasRemoteImage, suppressBadge = false) {
      const colorize = effectiveShouldColorize(cfg.gem_style, cfg.custom_gem_colorize);
      const pixelated = cfg.gem_style === "pixel";
      const palKey = colorize ? resolveTokenPalette(token).key : "orig";
      const key = [
        gemSheetURL,
        cfg.gem_style,
        cellKey,
        palKey,
        token.glyph || "",
        token.badge || "",
        colorize ? "c" : "o",
        cfg.custom_gem_icons ? "i" : "n",
        hasRemoteImage ? "r" : "g",
        suppressBadge ? "nb" : "b",
        pixelated ? "p" : "s",
        Math.round(radius)
      ].join("|");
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
        suppressBadge
      );
      if (customSpriteCache.size > 220) customSpriteCache.clear();
      customSpriteCache.set(key, entry);
      return entry;
    }
    function spawnToken(token) {
      if (!cup || !token) return;
      const baseR = typeof token.radius === "number" ? token.radius : 18;
      const radius = Math.max(10, Math.min(38, baseR * (cfg.token_scale || 1)));
      const midX = (cup.drop_x_min + cup.drop_x_max) / 2;
      const halfSpan = (cup.drop_x_max - cup.drop_x_min) / 2 * (cfg.drop_spread || 0.65);
      const x = midX + (Math.random() * 2 - 1) * halfSpan;
      const rimY = typeof cup.rim_y === "number" ? cup.rim_y : 164;
      const dropHeight = Math.max(60, Math.min(360, Number(cfg.drop_height) || 180));
      const y = rimY - dropHeight + (Math.random() * 14 - 7);
      const baseDensity = 12e-4 * (token.mass || 1);
      const boost = Math.max(1, Math.min(40, Number(cfg.drop_impact_mass) || 1));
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
      if (token.shape === "box") {
        const s = radius * 1.56;
        body = Bodies.rectangle(x, y, s, s, Object.assign({ chamfer: { radius: 4 } }, bodyOpts));
      } else if (token.shape === "hex" || token.shape === "gem") {
        body = Bodies.polygon(x, y, token.shape === "hex" ? 6 : 8, radius * 0.94, bodyOpts);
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
        enteredJar: false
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
        if (oldest) World.remove(engine.world, oldest);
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
    function activeRimY() {
      return cup && typeof cup.rim_y === "number" ? cup.rim_y : 164;
    }
    function updateEnteredRimState() {
      const rimY = activeRimY();
      for (const b of dynamicBodies) {
        const meta = b.plugin;
        if (!meta || meta.enteredJar) continue;
        if (hasEnteredCupBelowRim(b.position.y, rimY)) {
          meta.enteredJar = true;
        }
      }
    }
    function jiggleJar(intensity) {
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
      jiggleJar(Math.max(0.2, Math.min(2.5, Number(intensity) || 1)));
    }
    function sampleCupInteriorPoint(bounds) {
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
        y: bounds.floorY - Math.random() * Math.min(64, Math.max(10, bounds.floorY - bounds.rimY - 12))
      };
    }
    function spawnBubbleBurst(burst) {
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
          radius: 4 + Math.random() * 8.5,
          phase: Math.random() * Math.PI * 2,
          freq: 2 + Math.random() * 3,
          amp: 8 + Math.random() * 16,
          color: isAccent ? burst.accent : burst.color || "#ff2c55",
          rimColor: isAccent ? "#f8fafc" : burst.accent || "#fda4af",
          delay: Math.random() * 0.35,
          age: 0,
          maxAge: 4.5 + Math.random() * 2.5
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
    function stepBubbles(dtSec) {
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
    function getCustomBubbleCanvas(base, color, rimColor) {
      if (!effectiveShouldColorize(cfg.gem_style, cfg.custom_gem_colorize)) return base;
      const pal = resolveBubblePalette(color, rimColor);
      const key = gemSheetURL + "|" + pal.key;
      const cached = bubblePaletteCache.get(key);
      if (cached) return cached;
      const mapped = createPaletteMappedCanvas(base, pal);
      if (bubblePaletteCache.size > 32) bubblePaletteCache.clear();
      bubblePaletteCache.set(key, mapped);
      return mapped;
    }
    function drawHeartBubbles(c) {
      if (bubbles.length === 0) return;
      const customBubble = cfg.gem_style !== "custom_single" ? getActiveGemCell("bubble") : null;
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
          c.imageSmoothingEnabled = cfg.gem_style !== "pixel";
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
          c.fillStyle = "#ffffff";
          c.globalAlpha = 0.75 * fadeIn;
          c.fill();
        }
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
      c.strokeStyle = "#22d3ee";
      c.lineWidth = 2.5;
      c.setLineDash([8, 6]);
      c.beginPath();
      cup.walls.forEach((p, idx) => {
        if (idx === 0) c.moveTo(p.x, p.y);
        else c.lineTo(p.x, p.y);
      });
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = "#facc15";
      for (const idx of [0, cup.walls.length - 1]) {
        const p = cup.walls[idx];
        if (!p) continue;
        c.beginPath();
        c.arc(p.x, p.y, 5, 0, Math.PI * 2);
        c.fill();
      }
      const dropDebugY = Math.max(8, activeRimY() - (cfg.drop_height || 180));
      c.strokeStyle = "#a855f7";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(cup.drop_x_min, dropDebugY);
      c.lineTo(cup.drop_x_max, dropDebugY);
      c.stroke();
      c.restore();
    }
    function drawAspectImage(c, img, box) {
      const iw = img.naturalWidth || 1;
      const ih = img.naturalHeight || 1;
      const aspect = iw / ih;
      let dw = box;
      let dh = box;
      if (aspect > 1) dh = box / aspect;
      else dw = box * aspect;
      c.drawImage(img, -dw / 2, -dh / 2, dw, dh);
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
      if (backImg) {
        ctx.save();
        ctx.globalAlpha = cfg.glass_opacity;
        ctx.drawImage(backImg, 0, 0, STAGE_W, STAGE_H);
        ctx.restore();
      }
      for (const b of dynamicBodies) {
        const meta = b.plugin;
        if (!meta || !meta.token) continue;
        const tok = meta.token;
        const r = meta.radius;
        const cellKey = resolveActiveCellKey(tok, cfg.gem_style);
        const customCell = getActiveGemCell(cellKey);
        const wantAvatar = shouldUseAvatarForToken(tok, cfg.avatar_mode, cfg.custom_gem_icons);
        const avatarURL = wantAvatar ? resolveTokenAvatarURL(tok, authToken) : "";
        const avatarEntry = avatarURL ? getRemoteTokenImage(avatarURL) : null;
        const hasAvatar = !!(avatarEntry && avatarEntry.ready && !avatarEntry.failed);
        const remote = !hasAvatar && tok.image_url ? getRemoteTokenImage(tok.image_url) : null;
        const hasRemote = !!(remote && remote.ready && !remote.failed);
        ctx.save();
        ctx.translate(b.position.x, b.position.y);
        ctx.rotate(b.angle);
        if (hasAvatar && avatarEntry) {
          const sprite = customCell && cellKey ? getCustomGemSprite(tok, cellKey, customCell, r, true, true) : getProceduralSprite(tok, r, true);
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
            ctx.shadowColor = "rgba(2, 6, 23, 0.6)";
            ctx.shadowBlur = 4;
            ctx.shadowOffsetY = 1.5;
            drawAspectImage(ctx, remote.img, r * 1.44);
          }
        } else if (hasRemote && remote) {
          ctx.shadowColor = "rgba(2, 6, 23, 0.55)";
          ctx.shadowBlur = 5;
          ctx.shadowOffsetY = 2;
          drawAspectImage(ctx, remote.img, r * 2.18);
        } else {
          const sprite = getProceduralSprite(tok, r, false);
          ctx.drawImage(sprite.canvas, -sprite.size / 2, -sprite.size / 2, sprite.size, sprite.size);
        }
        ctx.restore();
      }
      drawHeartBubbles(ctx);
      drawPopRings(ctx);
      if (frontImg) {
        ctx.save();
        ctx.globalAlpha = cfg.glass_opacity;
        ctx.drawImage(frontImg, 0, 0, STAGE_W, STAGE_H);
        ctx.restore();
      }
      drawColliderDebug(ctx);
    }
    function updateImpactMass(now) {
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
      stepBubbles(dt / 1e3);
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
    document.addEventListener("visibilitychange", function() {
      setVisible(!document.hidden);
    });
    if ("contentVisibility" in document.documentElement.style) {
      stageWrap.addEventListener("contentvisibilityautostatechange", function(ev) {
        const skipped = ev.skipped;
        setVisible(!skipped && !document.hidden);
      });
    } else if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        function(entries) {
          for (const entry of entries) {
            setVisible(entry.isIntersecting && !document.hidden);
          }
        },
        { rootMargin: "120px" }
      );
      io.observe(stageWrap);
    }
    function acceptSeq(payload) {
      const res = acceptSeqState(seqState, payload);
      seqState = res.state;
      return res.accepted;
    }
    function spawnPreviewDemo() {
      const demo = [
        { kind: "sub", platform: "twitch", shape: "circle", color: "#9146ff", accent: "#ffffff", glyph: "platform_twitch", radius: 21, mass: 1.2 },
        { kind: "cheer", platform: "twitch", shape: "twitch_bit", color: "#a855f7", accent: "#f3e8ff", glyph: "twitch_bit", radius: 19, mass: 1 },
        { kind: "sub", platform: "youtube", shape: "circle", color: "#ff0033", accent: "#ffffff", glyph: "platform_youtube", radius: 21, mass: 1.2 },
        { kind: "gift", platform: "kick", shape: "kick_coin", color: "#d97706", accent: "#53fc18", glyph: "kick_coin", radius: 20, mass: 1.25 },
        { kind: "sub", platform: "tiktok", shape: "circle", color: "#0f172a", accent: "#25f4ee", glyph: "platform_tiktok", radius: 20, mass: 1.1 },
        { kind: "gift_sub", platform: "twitch", shape: "box", color: "#9146ff", accent: "#ffffff", glyph: "platform_twitch", badge: "gift", radius: 19, mass: 1.15 },
        { kind: "follow", platform: "twitch", shape: "circle", color: "#0284c7", accent: "#e0f2fe", glyph: "follow", radius: 17, mass: 0.9 }
      ];
      enqueueTokens(demo, 95);
      if (cfg.like_mode === "bubbles") {
        setTimeout(function() {
          spawnBubbleBurst({ count: 7, color: "#ff2c55", accent: "#25f4ee" });
        }, 300);
      }
    }
    if (window.TownCrierOverlay && typeof window.TownCrierOverlay.connect === "function") {
      const sdk = window.TownCrierOverlay.connect({
        widgetId: queryParams.get("widget") || "streamjar",
        events: ["state", "drop", "bubbles", "redrop", "clear", "shake", "config"],
        connectInPreview: true
      });
      if (typeof sdk.onReload === "function") {
        sdk.onReload(function() {
          seqState = { currentInstanceId: seqState.currentInstanceId, lastSeq: 0 };
          backURL = "";
          frontURL = "";
          gemSheetURL = "";
        });
      }
      sdk.onEvent("state", function(raw) {
        const payload = raw;
        if (!payload || typeof payload !== "object") return;
        if (payload.instance_id && payload.instance_id !== seqState.currentInstanceId) {
          seqState = {
            currentInstanceId: payload.instance_id,
            lastSeq: typeof payload.seq === "number" ? payload.seq : 0
          };
          backURL = "";
          frontURL = "";
          gemSheetURL = "";
        } else if (typeof payload.seq === "number" && payload.seq > seqState.lastSeq) {
          seqState = { currentInstanceId: seqState.currentInstanceId, lastSeq: payload.seq };
        }
        if (typeof payload.total_events === "number") totalEvents = payload.total_events;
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
      sdk.onEvent("config", function(raw) {
        const payload = raw;
        if (!payload || typeof payload !== "object") return;
        applyConfig(payload.config, payload.cup, payload.asset_version, payload.gems);
      });
      sdk.onEvent("drop", function(raw) {
        const payload = raw;
        if (!payload || !acceptSeq(payload)) return;
        if (typeof payload.total_events === "number") totalEvents = payload.total_events;
        enqueueTokens(payload.tokens, 55);
        if (cfg.drop_shake > 0 && dynamicBodies.length > 0) {
          const now = performance.now();
          if (now - lastDropShakeAt > 250) {
            lastDropShakeAt = now;
            const shakeStrength = cfg.drop_shake;
            setTimeout(function() {
              jiggleJar(shakeStrength);
            }, 180);
          }
        }
        if (payload.summary) showToast(payload.summary);
      });
      sdk.onEvent("bubbles", function(raw) {
        const payload = raw;
        if (!payload || !acceptSeq(payload)) return;
        spawnBubbleBurst(payload);
      });
      sdk.onEvent("redrop", function(raw) {
        const payload = raw;
        if (!payload || !acceptSeq(payload)) return;
        clearJar();
        if (typeof payload.total_events === "number") totalEvents = payload.total_events;
        const pace = Math.max(35, Math.min(400, Number(payload.pace_ms) || cfg.redrop_pace_ms || 110));
        enqueueTokens(payload.tokens, pace);
        const count = payload.tokens ? payload.tokens.length : 0;
        showToast(payload.label || "Redropping session (" + count + " items)");
      });
      sdk.onEvent("clear", function(raw) {
        const payload = raw;
        if (!payload || !acceptSeq(payload)) return;
        if (typeof payload.total_events === "number") totalEvents = payload.total_events;
        clearJar();
      });
      sdk.onEvent("shake", function(raw) {
        const payload = raw;
        if (!payload || !acceptSeq(payload)) return;
        shakeJar(payload.intensity);
      });
      sdk.onStyle(function(style) {
        if (!style || !style.values) return;
        const patch = parseStylePatch(style.values);
        if (Object.keys(patch).length > 0) {
          applyConfig(patch);
        }
      });
    }
    ensureLoopRunning();
  })();
})();
