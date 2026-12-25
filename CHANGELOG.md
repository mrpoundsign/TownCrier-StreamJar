# Changelog

All notable changes to TownCrier Stream Jar will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.3.1] - 2026-12-25

### Added
- **User Avatars on Gems**: Added a **User Avatars on Gems** selector under **OBS & Overlays → Gem Style & Custom Sheet** (`Off (Icons Only)`, `Subs & Gift Subs` *(default)*, `Follows Only`, and `Subs & Follows`).
  - Renders circular-clipped viewer avatars with a crisp ring directly inside platform-colored sub gems, gift sub squares (keeping the gold bow badge), and follow gems (adding a sky-blue **`+` corner badge** so follows stay distinct from subs).
  - Resolves Twitch and Kick avatars via TownCrier's `/api/overlay/avatar` endpoint (plus direct `avatar_url` values when present) and automatically falls back to icons on miss or load failure.

## [0.3.0] - 2026-12-25

### Added
- **Streamlined Gem Styles & 5-Stop Luminance Palette Map (`v1`)**:
  - Replaced separate skin/layout/tint/icon dropdowns with 5 simple controls under **OBS & Overlays → Gem Style & Custom Sheet**: **Gem Style** (`Default`, `Faceted Jewels`, `Pixel Arcade 8-Bit`, `Bezel Pins`, `Custom — 3×3 Shape Sheet`, `Custom — Single Gem`), **Custom Gem Image**, **Colorize Custom Gem**, **Show Icons & Gifts on Gems**, and **Template & ChatGPT Helper**.
  - Added a 5-stop black → white luminance palette ramp engine (`outline → dark → base → light → specular`) mapping grayscale `3×3` sprite sheets into every platform's colors (including Twitch T2/T3 gold highlights and TikTok cyan highlights), all 5 Twitch Bit tiers, all 7 YouTube Super Chat tiers, Kick Coin, gifts, community events, and fizzy bubbles.
  - Bundled 3 lightweight built-in grayscale `3×3` skins (`crystal.png`, `pixel.png`, `bezel.png`), the `1024×1024` grayscale template (`streamjar-gems-v1-3x3.png`), an interactive local helper page (`gem-helper.html`), and updated `docs/custom-gems.md` with copy-paste ChatGPT prompts.
- **TypeScript overlay migration**: Ported `internal/plugin/assets/jar.js` to modular strict TypeScript under `web/src/` bundled via `esbuild`, with automated Vitest unit tests wired into `build.sh`, CI, and release workflows.

### Fixed
- New drops now ignore jar shake impulses until they fall below the vessel's rim (`rim_y`), preventing incoming tokens from being knocked sideways in mid-air before entering the jar.

## [0.2.0] - 2026-12-24

### Added
- TownCrier Plugin API `v1.7.0` (`v0.5.0-beta2`+) upgrades:
  - Declared `optional_capabilities` (`eventlog.v1`, `overlay.widgets.v2`, `capabilities.optional.v1`) and gated Event Log calls on `host.HasCapability("eventlog.v1")`.
  - Replaced legacy `quick_action` dropdown with native `SETTING_FIELD_TYPE_BUTTON` action buttons across **OBS & Overlays** and **Plugins → Configure**.
  - Added decimal `gravity` slider with `unit: "×"` and `%`/`px`/`ms` unit suffixes, copyable overlay URL info fields, and clickable Custom Cup Helper link.
  - Added native `SETTING_FIELD_TYPE_FILE` custom cup image pickers backed by `/plugins/<uuid>/media/...`.
  - Added live plugin reload handling via `sdk.onReload(...)` in `jar.js`.

## [0.1.4] - 2026-12-24

### Fixed
- Fixed Event Log backfill dropping `EmoteSpans` gift/sticker image URLs, gift item names, and Kick currency hints when reconstructing drops from TownCrier history.
- Automatically upgraded legacy pre-`v0.1.3` cached KV session drops in-place (on `Init` and `Redrop Session`) to the new platform, follow, Twitch Bit, and Kick penny artwork, enriched missing gift/sticker `image_url` values from TownCrier's Event Log DB, and merged any earlier active-session drops missed before plugin install.

## [0.1.3] - 2026-12-24

### Added
- Multi-platform token artwork compatible with TownCrier `v0.3.0+` (Plugin API `v1.1.0`):
  - **Subs & Gift Subs**: Platform logo badges (Twitch Glitch, YouTube play button, Kick `K`, TikTok chromatic note), with a gold bow badge on gift subs.
  - **Follows**: Generic person + `+` follow icon.
  - **Twitch Bits**: Custom faceted crystal/diamond Bit cheermote shape.
  - **Kick Gifts / Kicks**: Metallic penny/coin emblem with neon-green Kick `K`, `RewardTitle` fallback, and logarithmic `kicks` token scaling.
  - **TikTok Gifts & YouTube Gifts / Super Stickers**: Renders real remote gift/sticker artwork directly from `StreamEvent.EmoteSpans` image URLs (with procedural fallbacks).

## [0.1.2] - 2026-12-24

### Fixed
- Fixed Stream Jar failing to load in TownCrier **Individual Browser Sources** mode (`/plugins/com.github.mrpoundsign.streamjar/overlay?widget=streamjar` without a trailing slash) by switching `index.html` script loading to absolute `/plugins/com.github.mrpoundsign.streamjar/overlay/...` URLs with `?token=` forwarding and defaulting `widgetId` to `'streamjar'` in `jar.js`.

## [0.1.1] - 2026-12-24

### Added
- Configurable **Drop Shake (%)** slider (default `50%`, `0–100%`) that jostles settled items on each incoming drop (debounced for back-to-back drops).
- Subtle **0.5%-energy fizzy heart bubble micro-jiggle** when heart bubbles spawn inside the drink.

### Changed
- Fizzy heart bubbles now render above dropped tokens (still beneath the front glass highlight) and spawn randomly distributed throughout the vessel interior.
- Consolidated session replay into a single **Redrop Session** action (automatically falls back to the previous stream when current session is empty/offline) and removed the **Clear Session History** option.

### Fixed
- Fixed live plugin reload and disable/enable breaking overlay events by seeding monotonic microsecond sequence numbers and tracking per-instance IDs.

## [0.1.0] - 2026-12-24

### Added
- Initial release of TownCrier Stream Jar (`com.github.mrpoundsign.streamjar`), compatible with TownCrier `v0.3.0`+ (Plugin API `v1.1.0`).
- All vessel, physics, event, custom cup, and quick-action controls integrated directly inside TownCrier’s **OBS & Overlays** panel and `/overlay/designer` (no extra top-level plugin tab), plus repeatable buttons and copyable URLs in **Plugins → Stream Jar → Configure**.
- 8 layered SVG glass/vessel presets: Mason Jar, Shot Glass, Whiskey Rocks Glass, Wine Glass, Beer Stein, Martini Glass, Coffee Mug, and Fishbowl.
- Custom SVG/PNG/Data-URI cup support with sanitized SVG ingestion, offline drag-and-drop converter helper (`custom-cup-helper.html`), 5 collider presets, and collider wireframe debug overlay.
- Vendored Matter.js v0.20.0 2D rigid-body physics with 4× sub-stepping, thick outward-offset walls, speed clamping, configurable **Initial Drop Mass Boost** (splash physics), sleeping settled bodies, live sliders, and open-top rim spilling.
- Optional TikTok/stream likes mode (**Off** by default): **Heart Bubbles (Fizzy)** rising inside the drink and popping at the rim, or **Solid Heart Tokens**.
- KV-backed session persistence with **Redrop Current Session** and **Replay Last Stream** (archiving previous sessions on `stream_online` with optional Event Log fallback on TownCrier `v0.5.0-beta2`+).
- 7 exported bot actions (`redrop_session`, `replay_last_stream`, `empty_jar`, `shake_jar`, `drop_test`, `fizz_bubbles`, `set_cup`).
