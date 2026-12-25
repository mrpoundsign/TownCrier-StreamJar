package plugin

import (
	"encoding/base64"
	"errors"
	"fmt"
	"math"
	"net/url"
	"regexp"
	"strings"
)

const (
	// StageWidth and StageHeight define the canonical virtual coordinate system for physics and SVG vessels.
	StageWidth  = 480.0
	StageHeight = 600.0

	maxCustomImageBytes = 512 * 1024
)

// Point is a 2D coordinate on the canonical 480×600 virtual stage.
type Point struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// CupSpec defines a vessel's physics contour, drop zone, and layered SVG artwork.
type CupSpec struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	DropXMin    float64 `json:"drop_x_min"`
	DropXMax    float64 `json:"drop_x_max"`
	DropY       float64 `json:"drop_y"`
	RimY        float64 `json:"rim_y"`
	Walls       []Point `json:"walls"`
	BackSVG     string  `json:"-"`
	FrontSVG    string  `json:"-"`
}

// BuiltInCups returns all 8 built-in layered SVG vessels in display order.
func BuiltInCups() []CupSpec {
	out := make([]CupSpec, len(builtInCupList))
	copy(out, builtInCupList)
	return out
}

var builtInCupList = []CupSpec{
	{
		ID:          "mason_jar",
		Name:        "Mason Jar",
		Description: "Classic tip jar with a pinched collar neck that packs tokens tightly before overflowing.",
		DropXMin:    165,
		DropXMax:    315,
		DropY:       60,
		RimY:        164,
		Walls: []Point{
			{X: 146, Y: 164},
			{X: 150, Y: 208},
			{X: 112, Y: 244},
			{X: 112, Y: 500},
			{X: 132, Y: 526},
			{X: 348, Y: 526},
			{X: 368, Y: 500},
			{X: 368, Y: 244},
			{X: 330, Y: 208},
			{X: 334, Y: 164},
		},
		BackSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="mj-bg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{{TINT}}" stop-opacity="0.22"/>
      <stop offset="22%" stop-color="#f8fafc" stop-opacity="0.10"/>
      <stop offset="78%" stop-color="#0f172a" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="{{TINT}}" stop-opacity="0.25"/>
    </linearGradient>
    <linearGradient id="mj-base" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{{TINT}}" stop-opacity="0.20"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.40"/>
    </linearGradient>
  </defs>
  <ellipse cx="240" cy="542" rx="128" ry="16" fill="#020617" fill-opacity="0.42"/>
  <path d="M144 164 L148 208 C148 220 108 232 108 256 L108 498 C108 524 126 534 150 534 L330 534 C354 534 372 524 372 498 L372 256 C372 232 332 220 332 208 L336 164 Z" fill="url(#mj-bg)"/>
  <ellipse cx="240" cy="164" rx="96" ry="14" fill="#0f172a" fill-opacity="0.26" stroke="{{TINT}}" stroke-opacity="0.55" stroke-width="2.5"/>
  <path d="M126 504 L354 504 L344 530 L136 530 Z" fill="url(#mj-base)"/>
  <rect x="136" y="176" width="208" height="7" rx="3.5" fill="#cbd5e1" fill-opacity="0.20"/>
  <rect x="138" y="191" width="204" height="7" rx="3.5" fill="#cbd5e1" fill-opacity="0.18"/>
</svg>`,
		FrontSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="mj-rim" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#f8fafc" stop-opacity="0.72"/>
      <stop offset="50%" stop-color="{{TINT}}" stop-opacity="0.40"/>
      <stop offset="100%" stop-color="#f8fafc" stop-opacity="0.65"/>
    </linearGradient>
  </defs>
  <path d="M144 164 L148 208 C148 220 108 232 108 256 L108 498 C108 524 126 534 150 534 L330 534 C354 534 372 524 372 498 L372 256 C372 232 332 220 332 208 L336 164" fill="none" stroke="url(#mj-rim)" stroke-width="4" stroke-linejoin="round"/>
  <path d="M144 164 A96 14 0 0 0 336 164" fill="none" stroke="#f8fafc" stroke-opacity="0.78" stroke-width="4.5"/>
  <path d="M135 178 C178 186 302 186 345 178" fill="none" stroke="#f8fafc" stroke-opacity="0.48" stroke-width="3" stroke-linecap="round"/>
  <path d="M137 194 C180 202 300 202 343 194" fill="none" stroke="{{TINT}}" stroke-opacity="0.42" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M126 266 L126 488" fill="none" stroke="#f8fafc" stroke-opacity="0.34" stroke-width="8" stroke-linecap="round"/>
  <path d="M142 260 L142 365" fill="none" stroke="#f8fafc" stroke-opacity="0.22" stroke-width="3" stroke-linecap="round"/>
  <path d="M352 276 L352 478" fill="none" stroke="{{TINT}}" stroke-opacity="0.24" stroke-width="5" stroke-linecap="round"/>
  <rect x="172" y="318" width="136" height="92" rx="14" fill="none" stroke="#f8fafc" stroke-opacity="0.14" stroke-width="2" stroke-dasharray="6 5"/>
</svg>`,
	},
	{
		ID:          "shot_glass",
		Name:        "Shot Glass",
		Description: "Compact heavy-base shot glass — fills up fast and spills dramatically on hype bursts.",
		DropXMin:    182,
		DropXMax:    298,
		DropY:       180,
		RimY:        318,
		Walls: []Point{
			{X: 162, Y: 318},
			{X: 184, Y: 486},
			{X: 296, Y: 486},
			{X: 318, Y: 318},
		},
		BackSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="sg-bg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{{TINT}}" stop-opacity="0.24"/>
      <stop offset="30%" stop-color="#f8fafc" stop-opacity="0.12"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.28"/>
    </linearGradient>
    <linearGradient id="sg-base" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f8fafc" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="{{TINT}}" stop-opacity="0.30"/>
    </linearGradient>
  </defs>
  <ellipse cx="240" cy="542" rx="76" ry="12" fill="#020617" fill-opacity="0.45"/>
  <path d="M158 318 L184 532 L296 532 L322 318 Z" fill="url(#sg-bg)"/>
  <path d="M179 486 L301 486 L296 532 L184 532 Z" fill="url(#sg-base)"/>
  <ellipse cx="240" cy="318" rx="82" ry="12" fill="#0f172a" fill-opacity="0.24" stroke="{{TINT}}" stroke-opacity="0.58" stroke-width="2.5"/>
  <ellipse cx="240" cy="486" rx="60" ry="7" fill="#f8fafc" fill-opacity="0.18"/>
</svg>`,
		FrontSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <path d="M158 318 L184 532 L296 532 L322 318" fill="none" stroke="#f8fafc" stroke-opacity="0.68" stroke-width="4" stroke-linejoin="round"/>
  <path d="M158 318 A82 12 0 0 0 322 318" fill="none" stroke="#f8fafc" stroke-opacity="0.82" stroke-width="4.5"/>
  <path d="M178 336 L195 478" fill="none" stroke="#f8fafc" stroke-opacity="0.38" stroke-width="7" stroke-linecap="round"/>
  <path d="M298 340 L284 476" fill="none" stroke="{{TINT}}" stroke-opacity="0.28" stroke-width="4" stroke-linecap="round"/>
  <path d="M188 502 L292 502" fill="none" stroke="#f8fafc" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round"/>
  <path d="M192 522 L288 522" fill="none" stroke="{{TINT}}" stroke-opacity="0.50" stroke-width="3" stroke-linecap="round"/>
</svg>`,
	},
	{
		ID:          "whiskey",
		Name:        "Whiskey Rocks Glass",
		Description: "Heavy crystal rocks glass with thick bottom and sturdy wide walls for balanced stacking.",
		DropXMin:    126,
		DropXMax:    354,
		DropY:       120,
		RimY:        248,
		Walls: []Point{
			{X: 106, Y: 248},
			{X: 120, Y: 478},
			{X: 360, Y: 478},
			{X: 374, Y: 248},
		},
		BackSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="wk-bg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{{TINT}}" stop-opacity="0.22"/>
      <stop offset="28%" stop-color="#f8fafc" stop-opacity="0.11"/>
      <stop offset="76%" stop-color="#0f172a" stop-opacity="0.22"/>
      <stop offset="100%" stop-color="{{TINT}}" stop-opacity="0.26"/>
    </linearGradient>
    <linearGradient id="wk-base" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#f8fafc" stop-opacity="0.28"/>
      <stop offset="45%" stop-color="{{TINT}}" stop-opacity="0.26"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.44"/>
    </linearGradient>
  </defs>
  <ellipse cx="240" cy="542" rx="134" ry="15" fill="#020617" fill-opacity="0.44"/>
  <path d="M102 248 L118 524 C118 532 126 538 136 538 L344 538 C354 538 362 532 362 524 L378 248 Z" fill="url(#wk-bg)"/>
  <path d="M118 478 L362 478 L360 526 C359 533 353 538 344 538 L136 538 C127 538 121 533 120 526 Z" fill="url(#wk-base)"/>
  <ellipse cx="240" cy="248" rx="138" ry="16" fill="#0f172a" fill-opacity="0.24" stroke="{{TINT}}" stroke-opacity="0.56" stroke-width="2.5"/>
  <path d="M168 478 L168 536 M240 478 L240 536 M312 478 L312 536" stroke="#f8fafc" stroke-opacity="0.18" stroke-width="2"/>
</svg>`,
		FrontSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <path d="M102 248 L118 524 C118 532 126 538 136 538 L344 538 C354 538 362 532 362 524 L378 248" fill="none" stroke="#f8fafc" stroke-opacity="0.70" stroke-width="4.5" stroke-linejoin="round"/>
  <path d="M102 248 A138 16 0 0 0 378 248" fill="none" stroke="#f8fafc" stroke-opacity="0.82" stroke-width="5"/>
  <path d="M126 270 L138 468" fill="none" stroke="#f8fafc" stroke-opacity="0.34" stroke-width="9" stroke-linecap="round"/>
  <path d="M148 274 L156 384" fill="none" stroke="#f8fafc" stroke-opacity="0.20" stroke-width="3" stroke-linecap="round"/>
  <path d="M352 272 L340 468" fill="none" stroke="{{TINT}}" stroke-opacity="0.26" stroke-width="5" stroke-linecap="round"/>
  <path d="M122 480 C180 488 300 488 358 480" fill="none" stroke="#f8fafc" stroke-opacity="0.46" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M132 522 C188 530 292 530 348 522" fill="none" stroke="{{TINT}}" stroke-opacity="0.45" stroke-width="3" stroke-linecap="round"/>
</svg>`,
	},
	{
		ID:          "wine_glass",
		Name:        "Wine Glass",
		Description: "Elegant curved bowl on a slender stem — items roll toward center and tumble over the lip.",
		DropXMin:    168,
		DropXMax:    312,
		DropY:       55,
		RimY:        142,
		Walls: []Point{
			{X: 152, Y: 142},
			{X: 128, Y: 230},
			{X: 128, Y: 300},
			{X: 158, Y: 356},
			{X: 204, Y: 386},
			{X: 276, Y: 386},
			{X: 322, Y: 356},
			{X: 352, Y: 300},
			{X: 352, Y: 230},
			{X: 328, Y: 142},
		},
		BackSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="wg-bg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{{TINT}}" stop-opacity="0.22"/>
      <stop offset="30%" stop-color="#f8fafc" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.26"/>
    </linearGradient>
    <linearGradient id="wg-stem" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#f8fafc" stop-opacity="0.55"/>
      <stop offset="50%" stop-color="{{TINT}}" stop-opacity="0.30"/>
      <stop offset="100%" stop-color="#f8fafc" stop-opacity="0.48"/>
    </linearGradient>
  </defs>
  <ellipse cx="240" cy="542" rx="96" ry="15" fill="#020617" fill-opacity="0.44"/>
  <ellipse cx="240" cy="534" rx="88" ry="14" fill="url(#wg-stem)" stroke="#f8fafc" stroke-opacity="0.52" stroke-width="2.5"/>
  <path d="M232 390 L248 390 L252 528 L228 528 Z" fill="url(#wg-stem)"/>
  <path d="M150 142 C112 224 108 378 240 392 C372 378 368 224 330 142 Z" fill="url(#wg-bg)"/>
  <ellipse cx="240" cy="142" rx="90" ry="12" fill="#0f172a" fill-opacity="0.22" stroke="{{TINT}}" stroke-opacity="0.58" stroke-width="2.5"/>
</svg>`,
		FrontSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <path d="M150 142 C112 224 108 378 240 392 C372 378 368 224 330 142" fill="none" stroke="#f8fafc" stroke-opacity="0.72" stroke-width="3.8"/>
  <path d="M150 142 A90 12 0 0 0 330 142" fill="none" stroke="#f8fafc" stroke-opacity="0.82" stroke-width="4.2"/>
  <path d="M162 172 C138 238 142 306 168 340" fill="none" stroke="#f8fafc" stroke-opacity="0.34" stroke-width="7.5" stroke-linecap="round"/>
  <path d="M318 176 C340 236 336 298 312 336" fill="none" stroke="{{TINT}}" stroke-opacity="0.24" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M235 404 L235 516" fill="none" stroke="#f8fafc" stroke-opacity="0.48" stroke-width="3" stroke-linecap="round"/>
  <path d="M168 532 C202 544 278 544 312 532" fill="none" stroke="#f8fafc" stroke-opacity="0.55" stroke-width="2.5" stroke-linecap="round"/>
</svg>`,
	},
	{
		ID:          "beer_stein",
		Name:        "Beer Stein",
		Description: "Tall dimpled tavern stein with sturdy handle and high capacity for big streams.",
		DropXMin:    130,
		DropXMax:    298,
		DropY:       48,
		RimY:        142,
		Walls: []Point{
			{X: 112, Y: 142},
			{X: 114, Y: 498},
			{X: 132, Y: 520},
			{X: 296, Y: 520},
			{X: 314, Y: 498},
			{X: 316, Y: 142},
		},
		BackSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="bs-bg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{{TINT}}" stop-opacity="0.20"/>
      <stop offset="28%" stop-color="#f8fafc" stop-opacity="0.10"/>
      <stop offset="80%" stop-color="#0f172a" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="{{TINT}}" stop-opacity="0.24"/>
    </linearGradient>
    <linearGradient id="bs-metal" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#64748b" stop-opacity="0.72"/>
      <stop offset="35%" stop-color="#e2e8f0" stop-opacity="0.78"/>
      <stop offset="100%" stop-color="#334155" stop-opacity="0.78"/>
    </linearGradient>
  </defs>
  <ellipse cx="220" cy="544" rx="118" ry="15" fill="#020617" fill-opacity="0.46"/>
  <path d="M316 206 C388 202 396 244 396 312 C396 382 384 424 316 420" fill="none" stroke="#cbd5e1" stroke-opacity="0.48" stroke-width="26" stroke-linecap="round"/>
  <path d="M316 206 C388 202 396 244 396 312 C396 382 384 424 316 420" fill="none" stroke="#0f172a" stroke-opacity="0.32" stroke-width="12" stroke-linecap="round"/>
  <path d="M108 142 L110 500 C110 520 124 532 142 532 L286 532 C304 532 318 520 318 500 L320 142 Z" fill="url(#bs-bg)"/>
  <ellipse cx="214" cy="142" rx="106" ry="14" fill="#0f172a" fill-opacity="0.25" stroke="{{TINT}}" stroke-opacity="0.55" stroke-width="2.5"/>
  <rect x="106" y="498" width="216" height="30" rx="8" fill="url(#bs-metal)"/>
</svg>`,
		FrontSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="bs-rim" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#94a3b8" stop-opacity="0.72"/>
      <stop offset="40%" stop-color="#f8fafc" stop-opacity="0.82"/>
      <stop offset="100%" stop-color="#475569" stop-opacity="0.76"/>
    </linearGradient>
  </defs>
  <path d="M108 142 L110 500 C110 520 124 532 142 532 L286 532 C304 532 318 520 318 500 L320 142" fill="none" stroke="#f8fafc" stroke-opacity="0.68" stroke-width="4" stroke-linejoin="round"/>
  <path d="M108 142 A106 14 0 0 0 320 142" fill="none" stroke="url(#bs-rim)" stroke-width="7"/>
  <path d="M326 218 C374 220 380 250 380 312 C380 374 374 402 326 408" fill="none" stroke="#f8fafc" stroke-opacity="0.34" stroke-width="4" stroke-linecap="round"/>
  <g fill="#f8fafc" fill-opacity="0.10" stroke="#f8fafc" stroke-opacity="0.16" stroke-width="1.5">
    <ellipse cx="146" cy="240" rx="18" ry="34"/>
    <ellipse cx="214" cy="240" rx="22" ry="34"/>
    <ellipse cx="282" cy="240" rx="18" ry="34"/>
    <ellipse cx="146" cy="346" rx="18" ry="34"/>
    <ellipse cx="214" cy="346" rx="22" ry="34"/>
    <ellipse cx="282" cy="346" rx="18" ry="34"/>
    <ellipse cx="146" cy="446" rx="18" ry="28"/>
    <ellipse cx="214" cy="446" rx="22" ry="28"/>
    <ellipse cx="282" cy="446" rx="18" ry="28"/>
  </g>
  <path d="M128 168 L128 486" fill="none" stroke="#f8fafc" stroke-opacity="0.32" stroke-width="8" stroke-linecap="round"/>
  <rect x="108" y="498" width="212" height="8" rx="4" fill="#f8fafc" fill-opacity="0.36"/>
</svg>`,
	},
	{
		ID:          "martini",
		Name:        "Martini Glass",
		Description: "Wide V-cone catch basin — bouncy, lively, and super satisfying to spill over the rim.",
		DropXMin:    98,
		DropXMax:    382,
		DropY:       54,
		RimY:        148,
		Walls: []Point{
			{X: 74, Y: 148},
			{X: 224, Y: 344},
			{X: 256, Y: 344},
			{X: 406, Y: 148},
		},
		BackSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="mt-bg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{{TINT}}" stop-opacity="0.24"/>
      <stop offset="32%" stop-color="#f8fafc" stop-opacity="0.11"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.24"/>
    </linearGradient>
    <linearGradient id="mt-stem" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#f8fafc" stop-opacity="0.58"/>
      <stop offset="50%" stop-color="{{TINT}}" stop-opacity="0.28"/>
      <stop offset="100%" stop-color="#f8fafc" stop-opacity="0.50"/>
    </linearGradient>
  </defs>
  <ellipse cx="240" cy="544" rx="106" ry="14" fill="#020617" fill-opacity="0.44"/>
  <ellipse cx="240" cy="536" rx="96" ry="13" fill="url(#mt-stem)" stroke="#f8fafc" stroke-opacity="0.52" stroke-width="2.5"/>
  <path d="M233 348 L247 348 L250 532 L230 532 Z" fill="url(#mt-stem)"/>
  <path d="M68 148 L240 356 L412 148 Z" fill="url(#mt-bg)"/>
  <ellipse cx="240" cy="148" rx="172" ry="18" fill="#0f172a" fill-opacity="0.20" stroke="{{TINT}}" stroke-opacity="0.56" stroke-width="2.5"/>
</svg>`,
		FrontSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <path d="M68 148 L240 356 L412 148" fill="none" stroke="#f8fafc" stroke-opacity="0.72" stroke-width="4" stroke-linejoin="round"/>
  <path d="M68 148 A172 18 0 0 0 412 148" fill="none" stroke="#f8fafc" stroke-opacity="0.82" stroke-width="4.5"/>
  <path d="M106 168 L216 300" fill="none" stroke="#f8fafc" stroke-opacity="0.34" stroke-width="7.5" stroke-linecap="round"/>
  <path d="M372 172 L268 296" fill="none" stroke="{{TINT}}" stroke-opacity="0.25" stroke-width="4.5" stroke-linecap="round"/>
  <path d="M236 368 L236 520" fill="none" stroke="#f8fafc" stroke-opacity="0.48" stroke-width="3" stroke-linecap="round"/>
</svg>`,
	},
	{
		ID:          "coffee_mug",
		Name:        "Coffee Mug",
		Description: "Cozy clear-glass diner mug with rounded handle — great for chill and morning streams.",
		DropXMin:    126,
		DropXMax:    304,
		DropY:       84,
		RimY:        206,
		Walls: []Point{
			{X: 108, Y: 206},
			{X: 112, Y: 472},
			{X: 148, Y: 514},
			{X: 282, Y: 514},
			{X: 318, Y: 472},
			{X: 322, Y: 206},
		},
		BackSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <linearGradient id="cm-bg" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="{{TINT}}" stop-opacity="0.22"/>
      <stop offset="28%" stop-color="#f8fafc" stop-opacity="0.11"/>
      <stop offset="80%" stop-color="#0f172a" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="{{TINT}}" stop-opacity="0.25"/>
    </linearGradient>
  </defs>
  <ellipse cx="218" cy="534" rx="112" ry="14" fill="#020617" fill-opacity="0.44"/>
  <path d="M322 254 C396 254 406 294 406 348 C406 404 388 446 318 440" fill="none" stroke="#f8fafc" stroke-opacity="0.48" stroke-width="24" stroke-linecap="round"/>
  <path d="M322 254 C396 254 406 294 406 348 C406 404 388 446 318 440" fill="none" stroke="#0f172a" stroke-opacity="0.28" stroke-width="11" stroke-linecap="round"/>
  <path d="M104 206 L108 468 C108 504 132 526 164 526 L266 526 C298 526 322 504 322 468 L326 206 Z" fill="url(#cm-bg)"/>
  <ellipse cx="215" cy="206" rx="111" ry="14" fill="#0f172a" fill-opacity="0.24" stroke="{{TINT}}" stroke-opacity="0.56" stroke-width="2.5"/>
  <ellipse cx="215" cy="512" rx="80" ry="9" fill="#f8fafc" fill-opacity="0.18"/>
</svg>`,
		FrontSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <path d="M104 206 L108 468 C108 504 132 526 164 526 L266 526 C298 526 322 504 322 468 L326 206" fill="none" stroke="#f8fafc" stroke-opacity="0.72" stroke-width="4.2" stroke-linejoin="round"/>
  <path d="M104 206 A111 14 0 0 0 326 206" fill="none" stroke="#f8fafc" stroke-opacity="0.82" stroke-width="4.8"/>
  <path d="M334 266 C382 268 390 298 390 348 C390 398 378 428 332 428" fill="none" stroke="#f8fafc" stroke-opacity="0.34" stroke-width="3.5" stroke-linecap="round"/>
  <path d="M126 232 L128 456" fill="none" stroke="#f8fafc" stroke-opacity="0.34" stroke-width="8" stroke-linecap="round"/>
  <path d="M144 240 L145 344" fill="none" stroke="#f8fafc" stroke-opacity="0.20" stroke-width="3" stroke-linecap="round"/>
  <path d="M304 236 L302 452" fill="none" stroke="{{TINT}}" stroke-opacity="0.24" stroke-width="4.5" stroke-linecap="round"/>
</svg>`,
	},
	{
		ID:          "fishbowl",
		Name:        "Fishbowl",
		Description: "Bulbous round bowl with a pinched lip — tokens ricochet wildly inside before spilling.",
		DropXMin:    168,
		DropXMax:    312,
		DropY:       54,
		RimY:        164,
		Walls: []Point{
			{X: 146, Y: 164},
			{X: 142, Y: 194},
			{X: 88, Y: 256},
			{X: 70, Y: 344},
			{X: 86, Y: 432},
			{X: 142, Y: 496},
			{X: 186, Y: 518},
			{X: 294, Y: 518},
			{X: 338, Y: 496},
			{X: 394, Y: 432},
			{X: 410, Y: 344},
			{X: 392, Y: 256},
			{X: 338, Y: 194},
			{X: 334, Y: 164},
		},
		BackSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <defs>
    <radialGradient id="fb-bg" cx="38%" cy="32%" r="68%">
      <stop offset="0%" stop-color="#f8fafc" stop-opacity="0.16"/>
      <stop offset="55%" stop-color="{{TINT}}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.34"/>
    </radialGradient>
  </defs>
  <ellipse cx="240" cy="534" rx="116" ry="15" fill="#020617" fill-opacity="0.46"/>
  <path d="M142 164 L138 194 C78 242 54 316 66 392 C78 468 128 518 186 526 L294 526 C352 518 402 468 414 392 C426 316 402 242 342 194 L338 164 Z" fill="url(#fb-bg)"/>
  <ellipse cx="240" cy="164" rx="98" ry="14" fill="#0f172a" fill-opacity="0.24" stroke="{{TINT}}" stroke-opacity="0.58" stroke-width="2.5"/>
  <ellipse cx="240" cy="518" rx="68" ry="9" fill="#f8fafc" fill-opacity="0.20"/>
</svg>`,
		FrontSVG: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600" width="480" height="600">
  <path d="M142 164 L138 194 C78 242 54 316 66 392 C78 468 128 518 186 526 L294 526 C352 518 402 468 414 392 C426 316 402 242 342 194 L338 164" fill="none" stroke="#f8fafc" stroke-opacity="0.70" stroke-width="4"/>
  <path d="M142 164 A98 14 0 0 0 338 164" fill="none" stroke="#f8fafc" stroke-opacity="0.82" stroke-width="4.5"/>
  <path d="M132 232 C92 276 80 342 96 406" fill="none" stroke="#f8fafc" stroke-opacity="0.34" stroke-width="9" stroke-linecap="round"/>
  <ellipse cx="144" cy="256" rx="14" ry="8" transform="rotate(-38 144 256)" fill="#f8fafc" fill-opacity="0.36"/>
  <path d="M358 242 C390 288 398 352 384 408" fill="none" stroke="{{TINT}}" stroke-opacity="0.25" stroke-width="5" stroke-linecap="round"/>
</svg>`,
	},
}

var builtInCupMap = func() map[string]CupSpec {
	m := make(map[string]CupSpec, len(builtInCupList))
	for _, c := range builtInCupList {
		m[c.ID] = c
	}
	return m
}()

// ResolveCupSpec returns the active cup spec (built-in or parameterized custom collider).
func ResolveCupSpec(cfg Config) CupSpec {
	cfg.Normalize()
	if cfg.CupID == CupCustom {
		return BuildCustomCupCollider(cfg)
	}
	if c, ok := builtInCupMap[cfg.CupID]; ok {
		return c
	}
	return builtInCupList[0]
}

// RenderBuiltInCupSVG returns the tinted back or front SVG for a built-in cup ID.
func RenderBuiltInCupSVG(cupID, layer, tint string) (string, bool) {
	c, ok := builtInCupMap[strings.ToLower(strings.TrimSpace(cupID))]
	if !ok {
		return "", false
	}
	safeTint := normalizeHexColor(tint, "#38bdf8")
	var raw string
	switch layer {
	case "back":
		raw = c.BackSVG
	case "front":
		raw = c.FrontSVG
	default:
		return "", false
	}
	return strings.ReplaceAll(raw, "{{TINT}}", safeTint), true
}

// BuildCustomCupCollider constructs an open-top inner wall polyline for a custom cup image.
func BuildCustomCupCollider(cfg Config) CupSpec {
	cfg.Normalize()
	cx := StageWidth / 2
	topY := cfg.CustomTopY * StageHeight
	botY := cfg.CustomBottomY * StageHeight
	rimHalf := (cfg.CustomRimWidth * StageWidth) / 2
	insetX := cfg.CustomWallInset * StageWidth
	leftWall := max(24.0, insetX)
	rightWall := min(StageWidth-24.0, StageWidth-insetX)
	if rightWall-leftWall < 80 {
		leftWall = cx - 40
		rightWall = cx + 40
	}

	leftRim := max(24.0, cx-rimHalf)
	rightRim := min(StageWidth-24.0, cx+rimHalf)

	var walls []Point
	switch cfg.CustomColliderShape {
	case "straight":
		walls = []Point{
			{X: leftRim, Y: topY},
			{X: leftRim, Y: botY},
			{X: rightRim, Y: botY},
			{X: rightRim, Y: topY},
		}
	case "tapered":
		botInset := (rightRim - leftRim) * 0.14
		walls = []Point{
			{X: leftRim, Y: topY},
			{X: leftRim + botInset, Y: botY},
			{X: rightRim - botInset, Y: botY},
			{X: rightRim, Y: topY},
		}
	case "v_cone":
		walls = []Point{
			{X: leftRim, Y: topY},
			{X: cx - 16, Y: botY},
			{X: cx + 16, Y: botY},
			{X: rightRim, Y: topY},
		}
	case "curved_bowl":
		h := botY - topY
		bellyHalf := max(rimHalf, (rightWall-leftWall)/2)
		const steps = 6
		walls = make([]Point, 0, steps*2+2)
		for i := range steps + 1 {
			t := float64(i) / float64(steps)
			ang := t * (math.Pi / 2)
			x := cx - (rimHalf + (bellyHalf-rimHalf)*math.Sin(t*math.Pi))*math.Cos(ang)
			if i == 0 {
				x = leftRim
			}
			y := topY + h*math.Sin(ang)
			walls = append(walls, Point{X: x, Y: y})
		}
		for i := steps; i >= 0; i-- {
			t := float64(i) / float64(steps)
			ang := t * (math.Pi / 2)
			x := cx + (rimHalf + (bellyHalf-rimHalf)*math.Sin(t*math.Pi))*math.Cos(ang)
			if i == 0 {
				x = rightRim
			}
			y := topY + h*math.Sin(ang)
			walls = append(walls, Point{X: x, Y: y})
		}
	default: // mason_jar
		neckY := topY + (botY-topY)*0.14
		shoulderY := topY + (botY-topY)*0.24
		walls = []Point{
			{X: leftRim, Y: topY},
			{X: leftRim + 4, Y: neckY},
			{X: min(leftRim, leftWall), Y: shoulderY},
			{X: min(leftRim, leftWall), Y: botY - 22},
			{X: min(leftRim, leftWall) + 18, Y: botY},
			{X: max(rightRim, rightWall) - 18, Y: botY},
			{X: max(rightRim, rightWall), Y: botY - 22},
			{X: max(rightRim, rightWall), Y: shoulderY},
			{X: rightRim - 4, Y: neckY},
			{X: rightRim, Y: topY},
		}
	}

	dropPad := min(26.0, (rightRim-leftRim)*0.18)
	return CupSpec{
		ID:          CupCustom,
		Name:        "Custom Cup",
		Description: "User-supplied SVG/PNG vessel with tunable physics collider.",
		DropXMin:    leftRim + dropPad,
		DropXMax:    rightRim - dropPad,
		DropY:       max(36.0, topY-90),
		RimY:        topY,
		Walls:       walls,
	}
}

var (
	reDangerousBlocks = regexp.MustCompile(`(?is)<(script|foreignObject|iframe|object|embed|link|meta)\b[^>]*>.*?</\s*(script|foreignObject|iframe|object|embed|link|meta)\s*>`)
	reDangerousSelf   = regexp.MustCompile(`(?is)<(script|foreignObject|iframe|object|embed|link|meta)\b[^>]*/?>`)
	reEventAttrs      = regexp.MustCompile(`(?is)\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)`)
	reBadURIAttrs     = regexp.MustCompile(`(?is)\s+(?:xlink:)?href\s*=\s*(?:"\s*(?:javascript:|data:text/html)[^"]*"|'\s*(?:javascript:|data:text/html)[^']*'|\s*(?:javascript:|data:text/html)[^\s>]+)`)
	reJSURL           = regexp.MustCompile(`(?i)javascript\s*:`)
)

// SanitizeSVG strips active scripting constructs from user-supplied SVG markup.
func SanitizeSVG(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if len(trimmed) > maxCustomImageBytes {
		return "", errors.New("SVG exceeds 512 KB limit")
	}
	lower := strings.ToLower(trimmed)
	if !strings.Contains(lower, "<svg") || !strings.Contains(lower, "</svg>") {
		return "", errors.New("custom SVG must contain <svg>...</svg> markup")
	}
	s := reDangerousBlocks.ReplaceAllString(trimmed, "")
	s = reDangerousSelf.ReplaceAllString(s, "")
	s = reEventAttrs.ReplaceAllString(s, "")
	s = reBadURIAttrs.ReplaceAllString(s, "")
	s = reJSURL.ReplaceAllString(s, "")
	return s, nil
}

var allowedDataMIMEs = map[string]string{
	"image/png":     "image/png",
	"image/jpeg":    "image/jpeg",
	"image/jpg":     "image/jpeg",
	"image/webp":    "image/webp",
	"image/gif":     "image/gif",
	"image/svg+xml": "image/svg+xml; charset=utf-8",
}

// SanitizeCustomImage validates and classifies a custom cup image supplied as raw SVG,
// base64 data URI, or http/https URL.
func SanitizeCustomImage(raw string) (kind, contentType string, body []byte, externalURL string, err error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return "", "", nil, "", nil
	}
	if len(trimmed) > maxCustomImageBytes {
		return "", "", nil, "", fmt.Errorf("custom cup image exceeds %d KB limit", maxCustomImageBytes/1024)
	}

	lower := strings.ToLower(trimmed)
	switch {
	case strings.HasPrefix(lower, "<svg") || strings.HasPrefix(lower, "<?xml"):
		clean, sErr := SanitizeSVG(trimmed)
		if sErr != nil {
			return "", "", nil, "", sErr
		}
		return "svg", "image/svg+xml; charset=utf-8", []byte(clean), "", nil

	case strings.HasPrefix(lower, "data:"):
		header, dataPart, ok := strings.Cut(trimmed, ",")
		if !ok {
			return "", "", nil, "", errors.New("invalid data URI format")
		}
		hLower := strings.ToLower(strings.TrimPrefix(header, "data:"))
		if !strings.HasSuffix(hLower, ";base64") {
			return "", "", nil, "", errors.New("only base64 data URIs are supported")
		}
		rawMIME := strings.TrimSuffix(hLower, ";base64")
		ct, allowed := allowedDataMIMEs[rawMIME]
		if !allowed {
			return "", "", nil, "", fmt.Errorf("unsupported image MIME type %q", rawMIME)
		}
		decoded, dErr := base64.StdEncoding.DecodeString(strings.TrimSpace(dataPart))
		if dErr != nil {
			return "", "", nil, "", fmt.Errorf("invalid base64 image data: %w", dErr)
		}
		if len(decoded) == 0 {
			return "", "", nil, "", errors.New("empty image data URI")
		}
		if rawMIME == "image/svg+xml" {
			clean, sErr := SanitizeSVG(string(decoded))
			if sErr != nil {
				return "", "", nil, "", sErr
			}
			decoded = []byte(clean)
		}
		return "data", ct, decoded, "", nil

	case strings.HasPrefix(trimmed, "/plugins/"+PluginUUID+"/media/"):
		if strings.Contains(trimmed, "..") || strings.ContainsAny(trimmed, " \t\r\n\x00\\") {
			return "", "", nil, "", errors.New("invalid host media URL")
		}
		return "url", "", nil, trimmed, nil

	case strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://"):
		u, uErr := url.Parse(trimmed)
		if uErr != nil || u.Host == "" || u.User != nil {
			return "", "", nil, "", errors.New("invalid http/https image URL")
		}
		return "url", "", nil, u.String(), nil

	default:
		return "", "", nil, "", errors.New("custom cup image must be raw <svg>, data:image/*;base64,..., or http(s):// URL")
	}
}
