import type { CupPayload, JarConfig, Point } from './types';
import { normalizeAvatarMode, normalizeGemStyle } from './gems';

export interface FloorBounds {
  minX: number;
  maxX: number;
  floorY: number;
  rimY: number;
}

export interface SeqState {
  currentInstanceId: string;
  lastSeq: number;
}

export interface SeqResult {
  accepted: boolean;
  state: SeqState;
}

export function withToken(url: string, authToken: string, bust?: string | number): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || /^data:/i.test(url)) {
    return url;
  }
  const q: string[] = [];
  if (authToken) q.push('token=' + encodeURIComponent(authToken));
  if (bust !== undefined && bust !== '' && bust !== 0) {
    q.push('v=' + encodeURIComponent(String(bust)));
  }
  return url + (q.length ? (url.includes('?') ? '&' : '?') + q.join('&') : '');
}

export function computeCupSig(c: CupPayload | null, allowSpill: boolean): string {
  if (!c) return '';
  const w = Array.isArray(c.walls)
    ? c.walls.map((p) => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(';')
    : '';
  return c.id + '|' + w + '|' + (allowSpill ? 'spill' : 'contain');
}

export function acceptSeqState(
  prev: SeqState,
  payload: { instance_id?: string; seq?: number } | null | undefined,
): SeqResult {
  if (!payload || typeof payload !== 'object') {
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
  if (typeof payload.seq !== 'number') {
    return { accepted: true, state: { currentInstanceId, lastSeq } };
  }
  if (payload.seq <= lastSeq) {
    return { accepted: false, state: { currentInstanceId, lastSeq } };
  }
  lastSeq = payload.seq;
  return { accepted: true, state: { currentInstanceId, lastSeq } };
}

export function computeFloorBounds(cup: CupPayload | null): FloorBounds {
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
    rimY: (typeof cup.rim_y === 'number' ? cup.rim_y : 164) + 14,
  };
}

export function pointInCupInterior(pts: readonly Point[] | null | undefined, x: number, y: number): boolean {
  if (!pts || pts.length < 3) return false;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi || 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function hasEnteredCupBelowRim(bodyY: number, rimY: number): boolean {
  return bodyY > rimY;
}

export function shouldBodyReceiveShake(bodyY: number, rimY: number, alreadyEntered: boolean): boolean {
  return alreadyEntered || hasEnteredCupBelowRim(bodyY, rimY);
}

export function parseStylePatch(values: Record<string, unknown> | null | undefined): Partial<JarConfig> {
  const patch: Partial<JarConfig> = {};
  if (!values || typeof values !== 'object') return patch;
  const v = values;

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

  if (typeof v.gem_style === 'string' && v.gem_style) {
    patch.gem_style = normalizeGemStyle(v.gem_style);
  }
  if (typeof v.custom_gem_colorize === 'boolean') {
    patch.custom_gem_colorize = v.custom_gem_colorize;
  }
  if (typeof v.custom_gem_icons === 'boolean') {
    patch.custom_gem_icons = v.custom_gem_icons;
  }
  if (typeof v.avatar_mode === 'string' && v.avatar_mode) {
    patch.avatar_mode = normalizeAvatarMode(v.avatar_mode);
  }

  return patch;
}
