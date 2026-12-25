export interface Point {
  x: number;
  y: number;
}

export type GemStyle =
  | 'default'
  | 'crystal'
  | 'pixel'
  | 'bezel'
  | 'custom_3x3'
  | 'custom_single';

export type AvatarMode = 'off' | 'subs' | 'follows' | 'subs_and_follows';

export type GemShapeSlotKey =
  | 'circle'
  | 'box'
  | 'twitch_bit'
  | 'kick_coin'
  | 'hex'
  | 'heart'
  | 'shield'
  | 'bubble'
  | 'gem';

export type GemCellKey = GemShapeSlotKey | 'single';

export interface PaletteRamp {
  key: string;
  outline: string;
  dark: string;
  base: string;
  light: string;
  specular: string;
}

export interface GemSlotDef<K extends string = GemShapeSlotKey> {
  key: K;
  label: string;
  col: number;
  row: number;
  overlayNote: string;
}

export interface AlphaBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SlicedGemCell {
  canvas: HTMLCanvasElement | null;
  empty: boolean;
  bounds: AlphaBounds | null;
}

export interface GemSheetPayload {
  style?: GemStyle | string;
  sheet_url?: string;
  colorize?: boolean;
  icons?: boolean;
}

export interface JarConfig {
  cup_id: string;
  glass_tint: string;
  glass_opacity: number;
  show_labels: boolean;
  show_counter: boolean;
  show_collider: boolean;
  gravity: number;
  restitution: number;
  friction: number;
  air_drag: number;
  token_scale: number;
  drop_height: number;
  drop_velocity: number;
  drop_spread: number;
  drop_impact_mass: number;
  drop_shake: number;
  max_bodies: number;
  allow_spill: boolean;
  redrop_pace_ms: number;
  restore_on_load: boolean;
  like_mode: 'off' | 'bubbles' | 'tokens' | string;
  gem_style: GemStyle;
  custom_gem_colorize: boolean;
  custom_gem_icons: boolean;
  avatar_mode: AvatarMode;
}

export interface CupPayload {
  id: string;
  name?: string;
  description?: string;
  drop_x_min: number;
  drop_x_max: number;
  drop_y?: number;
  rim_y?: number;
  walls: Point[];
  back_url?: string;
  front_url?: string;
}

export interface DropToken {
  id?: string;
  platform?: string;
  kind?: string;
  shape: string;
  color?: string;
  accent?: string;
  glyph?: string;
  image_url?: string;
  avatar_url?: string;
  user_name?: string;
  channel?: string;
  badge?: string;
  radius?: number;
  mass?: number;
  label?: string;
}

export interface BubbleBurst {
  instance_id?: string;
  seq?: number;
  count?: number;
  platform?: string;
  color?: string;
  accent?: string;
  user?: string;
}

export interface StateEventPayload {
  instance_id?: string;
  seq?: number;
  asset_version?: string | number;
  config?: Partial<JarConfig>;
  cup?: CupPayload;
  gems?: GemSheetPayload;
  total_events?: number;
  session_tokens?: DropToken[];
}

export interface ConfigEventPayload {
  instance_id?: string;
  asset_version?: string | number;
  config?: Partial<JarConfig>;
  cup?: CupPayload;
  gems?: GemSheetPayload;
}

export interface DropEventPayload {
  instance_id?: string;
  seq?: number;
  event_id?: string;
  summary?: string;
  tokens?: DropToken[];
  total_events?: number;
}

export interface RedropEventPayload {
  instance_id?: string;
  seq?: number;
  label?: string;
  pace_ms?: number;
  tokens?: DropToken[];
  total_events?: number;
}

export interface ClearEventPayload {
  instance_id?: string;
  seq?: number;
  total_events?: number;
}

export interface ShakeEventPayload {
  instance_id?: string;
  seq?: number;
  intensity?: number;
}

export interface MatterVector {
  x: number;
  y: number;
}

export interface TokenBodyMeta {
  token: DropToken;
  radius: number;
  bornAt: number;
  baseDensity: number;
  impactBoost: number;
  settledMass: boolean;
  enteredJar: boolean;
}

export interface MatterBody {
  position: MatterVector;
  velocity: MatterVector;
  angle: number;
  angularVelocity: number;
  restitution: number;
  friction: number;
  frictionAir: number;
  plugin?: TokenBodyMeta;
}

export interface MatterEngine {
  world: unknown;
  gravity: { x: number; y: number };
}

export interface MatterStatic {
  Engine: {
    create(opts: Record<string, unknown>): MatterEngine;
    update(engine: MatterEngine, delta?: number): void;
  };
  World: {
    remove(world: unknown, body: MatterBody): void;
  };
  Bodies: {
    rectangle(x: number, y: number, w: number, h: number, opts?: Record<string, unknown>): MatterBody;
    circle(x: number, y: number, r: number, opts?: Record<string, unknown>): MatterBody;
    polygon(x: number, y: number, sides: number, r: number, opts?: Record<string, unknown>): MatterBody;
  };
  Body: {
    setVelocity(body: MatterBody, velocity: MatterVector): void;
    setAngularVelocity(body: MatterBody, velocity: number): void;
    setDensity(body: MatterBody, density: number): void;
  };
  Composite: {
    add(world: unknown, objects: MatterBody | MatterBody[]): void;
  };
  Sleeping: {
    set(body: MatterBody, isSleeping: boolean): void;
  };
}

export interface OverlayStyleEvent {
  values?: Record<string, unknown>;
}

export interface OverlaySDKClient {
  preview?: boolean;
  onReload?(cb: () => void): void;
  onEvent(event: string, cb: (payload: unknown) => void): void;
  onStyle(cb: (style: OverlayStyleEvent) => void): void;
}

declare global {
  interface Window {
    Matter: MatterStatic;
    TownCrierOverlay?: {
      connect(opts: {
        widgetId: string;
        events: string[];
        connectInPreview?: boolean;
      }): OverlaySDKClient;
    };
  }
}
