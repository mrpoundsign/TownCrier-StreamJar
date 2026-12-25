# Gem Styles & Custom `3×3` Grayscale Sheets (`v1` Guide)

Stream Jar uses **one simple `3×3` grayscale shape sheet** paired with a **5-stop black → white luminance palette map** to automatically colorize every Twitch, YouTube, Kick, and TikTok event, all 5 Twitch Bit tiers, and all 7 YouTube Super Chat tiers.

Everything lives under **Settings → OBS & Overlays → Stream Jar → Gem Style & Custom Sheet** with just 5 controls (zero conflicting dropdowns):

| Control | What it does |
| :--- | :--- |
| **Gem Style** | Pick **Default**, **Faceted Jewels**, **Pixel Arcade 8-Bit**, **Bezel Pins**, **Custom — 3×3 Shape Sheet**, or **Custom — Single Gem**. |
| **Custom Gem Image** | File picker (`.png`, `.webp`, `.svg`, `.jpg`, `.jpeg`, `.gif`) used when **Gem Style** is a **Custom** option. |
| **Colorize Custom Gem** | **ON** (default) maps your grayscale sheet's black→white brightness into every event's palette. **OFF** keeps your uploaded image's exact colors. |
| **Show Icons & Gifts on Gems** | **ON** (default) layers platform logos, gift bows, glyphs, and remote TikTok/YouTube gift images on top of your gems. |
| **Template & ChatGPT Helper** | Opens the local built-in helper page (`gem-helper.html`) with 1-click template download, 9-cell visual map, and a Copy Prompt button. |

---

## Built-In Gem Styles (Zero Uploads Required)

Every built-in style below is literally a tiny `384×384` grayscale `3×3` PNG colorized dynamically by each event's 5-stop palette:

![Stream Jar 3x3 Grayscale Skins + Luminance Palette Map](assets/streamjar-skins-preview.png)

- **Default (Vector)** (`default`) — smooth built-in vector tokens.
- **Faceted Jewels** (`crystal`, `25 KB`) — multi-faceted cut gemstones with crown tables & star sparkles.
- **Pixel Arcade 8-Bit** (`pixel`, `13 KB`) — crisp 16×16 nearest-neighbor pixel art.
- **Bezel Pins** (`bezel`, `29 KB`) — raised metallic rims framing glossy enamel fills.

---

## How Black → White Maps to Event Colors

Instead of muddy plain tinting, each pixel's brightness (`0–255`) maps smoothly across 5 color stops:

| Brightness | Role | Examples |
| :--- | :--- | :--- |
| **Black (`0%`)** | Deep outline / crevice | Near-black tinted to match the platform |
| **Dark gray (`28%`)** | Rich shadow | Deep indigo (Twitch), crimson (10k Bits), bronze (Kick Coin) |
| **Mid gray (`56%`)** | Main event color | Twitch purple, YouTube red, all 5 Bit tiers, all 7 Super Chat tiers |
| **Light gray (`82%`)** | Bright highlight / rim | Lavender (Twitch), **Gold (Twitch T2/T3)**, **Cyan (TikTok)**, pale gold (Kick) |
| **White (`100%`)** | Crisp specular glint | Stays crisp white so sparkles never get muddied |

---

## Download the `3×3` Grayscale Template (`v1`)

- **Clean transparent template**: [`docs/assets/streamjar-gems-v1-3x3.png`](assets/streamjar-gems-v1-3x3.png) (`1024×1024` `graya`, `105 KB`)
- **Built-in helper page (when TownCrier is running)**: `http://127.0.0.1:8765/plugins/com.github.mrpoundsign.streamjar/overlay/gem-helper.html`

![Stream Jar 3x3 Grayscale Gem Sheet v1 Guide](assets/streamjar-gems-v1-3x3-guide.png)

Any cell left **completely transparent** automatically falls back to the built-in shape. Any resolution works (`384×384`, `768×768`, `1024×1024`, etc.) — Stream Jar slices by `width / 3 × height / 3` and auto-centers each cell around its visible pixels.

| Row | Col 0 | Col 1 | Col 2 |
| :--- | :--- | :--- | :--- |
| **Row 0** | **`(0, 0)` Circle Coin**<br/>*Subs, Super Chats, Follow, Channel Points, Watch Streak* | **`(1, 0)` Gift Sub Square**<br/>*All 4 platforms' Gift Subs (+ gold bow)* | **`(2, 0)` Bit Crystal**<br/>*All 5 Twitch Bit tiers* |
| **Row 1** | **`(0, 1)` Kick Coin**<br/>*Kick Kicks / Gifts (+ green `K`)* | **`(1, 1)` Hex Gem**<br/>*YT Stickers/Gifts, TikTok Gifts, Share* | **`(2, 1)` Heart**<br/>*Charity & Like Tokens* |
| **Row 2** | **`(0, 2)` Shield**<br/>*Raids* | **`(1, 2)` Fizzy Bubble**<br/>*Rising drink bubbles* | **`(2, 2)` Octagon Gem**<br/>*Default fallback* |

---

## Copy-Paste ChatGPT Prompt

Attach [`streamjar-gems-v1-3x3.png`](assets/streamjar-gems-v1-3x3.png) in ChatGPT and replace `[YOUR STYLE]`:

```text
Redraw each of the 9 shapes in this exact 3x3 grid (1024x1024) in a pure grayscale [YOUR STYLE, e.g. faceted crystal / cute enamel pin / frosted glass / cozy potion / arcade pixel] style.

Use the full black-to-white shading range so Stream Jar can automatically colorize every platform and tier:
- Near-black for crisp outlines and deep crevices
- Dark gray for shadow facets
- Mid gray for the main body
- Light gray for bright highlights and rims
- Pure white for small specular sparkles

Requirements:
- Transparent PNG background (no checkerboard, no solid backdrop).
- Exact 3x3 layout with NO grid lines, NO borders, and NO text or labels.
- Keep each shape centered inside its cell with generous transparent padding.
- Keep centers relatively uncluttered so platform logos and gift icons read clearly on top.
```

### Regenerating Templates & Built-In Skins (Contributors)
```bash
cd web && npm run gen:templates
```
