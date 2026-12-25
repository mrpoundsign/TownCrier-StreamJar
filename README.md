# TownCrier Stream Jar

A sandboxed WebAssembly (`wasip1/wasm`) overlay plugin for [TownCrier](https://github.com/mrpoundsign/TownCrier) that drops multi-platform stream events into a customizable glass/vessel with real 2D rigid-body physics, heavy splash impacts, rim spilling, optional fizzy TikTok heart bubbles, live sliders, and **Redrop Session**.

Requires TownCrier **`v0.5.0-beta2` / nightly** (Plugin API `v1.7.0`) for `v0.2.0`+ features (older TownCrier builds can remain on Stream Jar `v0.1.4`).

## Features

- **Lives in OBS & Overlays (Zero Tab Clutter)**: All vessel, custom cup, physics slider, event toggle, and quick-action controls live directly inside TownCrier’s **Settings → OBS & Overlays** panel (and `/overlay/designer`), with repeatable buttons and copyable URLs in **Plugins → Stream Jar → Configure**.
- **8 Built-in Layered SVG Vessels**: Mason Jar, Shot Glass, Whiskey Rocks Glass, Wine Glass, Beer Stein, Martini Glass, Coffee Mug, and Fishbowl — each with matched inner physics wall contours and configurable glass tint/opacity.
- **Gem Styles & Custom `3×3` Grayscale Sheets (`v1`)**: Switch between **Default (Vector)**, **Faceted Jewels**, **Pixel Arcade 8-Bit**, and **Bezel Pins** — all powered by tiny `3×3` grayscale sheets mapped dynamically through a 5-stop black→white luminance palette across every platform, Twitch T2/T3 sub, all 5 Bit tiers, and all 7 Super Chat tiers. Upload your own `3×3` sheet or single gem image directly in **OBS & Overlays** (with optional colorization & icon toggles) and open the built-in template helper at `.../overlay/gem-helper.html`. See [docs/custom-gems.md](docs/custom-gems.md) for previews, slot map, and ChatGPT prompt templates.
- **Custom SVG / PNG Cups**: Paste raw `<svg>`, a base64 `data:image/*` URI, or an `http(s)://` URL for the back layer and optional front glass highlight overlay. Includes 5 collider shape presets, rim/inset/top/floor sliders, a **Show Physics Collider Wireframe** alignment toggle, and an offline drag-and-drop converter page at:
  - `http://127.0.0.1:8765/plugins/com.github.mrpoundsign.streamjar/overlay/custom-cup-helper.html`
- **Offline Matter.js 2D Physics & Splash Impact**: Bundled `matter.min.js` (v0.20.0, MIT) with 4× physics sub-stepping, thick outward-offset walls, speed clamping, configurable **Initial Drop Mass Boost** (so new drops plow & splash through settled items before smoothly returning to normal weight), sleeping settled bodies, and real open-top rim spilling.
- **Optional Fizzy Heart Bubbles for Likes**: Off by default — enable **Heart Bubbles (Fizzy)** under **Events & Likes** so TikTok (and other platform) `like` events rise as glossy heart bubbles inside the cup interior and pop at the rim without cluttering session drop history. Also switchable to **Solid Heart Tokens**.
- **Redrop Session**: Current-session events are persisted in plugin KV and automatically archived when a new stream starts; **Redrop Session** replays the current session when active and automatically falls back to the previous session when empty/offline (with optional Event Log backfill on TownCrier `v0.5.0-beta2`+).
- **Bot Actions**: `redrop_session`, `empty_jar`, `shake_jar`, `drop_test`, `fizz_bubbles`, and `set_cup`.

## OBS Overlay URL

- **Unified Canvas**: Enable and drag **Stream Jar** inside `/overlay/designer`.
- **Standalone Browser Source** (default port `8765`):
  - `http://127.0.0.1:8765/plugins/com.github.mrpoundsign.streamjar/overlay/index.html?widget=streamjar`

## Building Locally (WSL / Linux)

```bash
./build.sh all
```

Outputs `build/bin/towncrier-streamjar.wasm` (also type-checks, unit-tests, and bundles the TypeScript overlay under `web/` into `internal/plugin/assets/jar.js`).

To regenerate the default `v1` `3×3` grayscale template, built-in skin PNGs, and preview guides:

```bash
cd web && npm run gen:templates
```

## License

GNU Affero General Public License v3.0 (AGPL-3.0) — see [LICENSE](LICENSE). Vendored `matter.min.js` is MIT-licensed (see `internal/plugin/assets/vendor/MATTER_LICENSE.txt`).
