package plugin

import (
	_ "embed"
	"strings"

	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

//go:embed assets/index.html
var overlayIndexHTML []byte

//go:embed assets/jar.js
var overlayJarJS []byte

//go:embed assets/custom-cup-helper.html
var overlayCustomCupHelperHTML []byte

//go:embed assets/vendor/matter.min.js
var overlayMatterJS []byte

//go:embed assets/streamjar-gems-v1-3x3.png
var overlayDefaultGemSheet3x3PNG []byte

//go:embed assets/gem-helper.html
var overlayGemHelperHTML []byte

//go:embed assets/skins/crystal.png
var overlaySkinCrystalPNG []byte

//go:embed assets/skins/pixel.png
var overlaySkinPixelPNG []byte

//go:embed assets/skins/bezel.png
var overlaySkinBezelPNG []byte

const overlayBasePath = "/plugins/" + PluginUUID + "/overlay/"

type gemsPayload struct {
	Style    string `json:"style"`
	SheetURL string `json:"sheet_url"`
	Colorize bool   `json:"colorize"`
	Icons    bool   `json:"icons"`
}

func (p *StreamJarPlugin) buildGemsPayloadLocked() gemsPayload {
	style := normalizeGemStyle(p.cfg.GemStyle)
	out := gemsPayload{
		Style:    style,
		Colorize: p.cfg.CustomGemColorize,
		Icons:    p.cfg.CustomGemIcons,
	}
	switch {
	case isBuiltInGemStyle(style):
		out.SheetURL = overlayBasePath + "skins/" + style + ".png"
		out.Colorize = true
	case isCustomGemStyle(style):
		if p.customGemSheet.kind == "url" {
			out.SheetURL = p.customGemSheet.externalURL
		} else if len(p.customGemSheet.body) > 0 {
			out.SheetURL = overlayBasePath + "custom-gems"
		}
	}
	return out
}

type cupPayload struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	Description string  `json:"description"`
	DropXMin    float64 `json:"drop_x_min"`
	DropXMax    float64 `json:"drop_x_max"`
	DropY       float64 `json:"drop_y"`
	RimY        float64 `json:"rim_y"`
	Walls       []Point `json:"walls"`
	BackURL     string  `json:"back_url"`
	FrontURL    string  `json:"front_url"`
}

func (p *StreamJarPlugin) buildCupPayloadLocked() cupPayload {
	spec := ResolveCupSpec(p.cfg)
	out := cupPayload{
		ID:          spec.ID,
		Name:        spec.Name,
		Description: spec.Description,
		DropXMin:    spec.DropXMin,
		DropXMax:    spec.DropXMax,
		DropY:       spec.DropY,
		RimY:        spec.RimY,
		Walls:       spec.Walls,
	}
	if spec.ID == CupCustom {
		if p.customBack.kind == "url" {
			out.BackURL = p.customBack.externalURL
		} else if len(p.customBack.body) > 0 {
			out.BackURL = overlayBasePath + "custom-back"
		}
		if p.customFront.kind == "url" {
			out.FrontURL = p.customFront.externalURL
		} else if len(p.customFront.body) > 0 {
			out.FrontURL = overlayBasePath + "custom-front"
		}
		return out
	}
	out.BackURL = overlayBasePath + "cups/" + spec.ID + "-back.svg"
	out.FrontURL = overlayBasePath + "cups/" + spec.ID + "-front.svg"
	return out
}

// GetOverlayAsset serves Stream Jar's OBS Browser Source assets, vendored Matter.js,
// built-in tinted SVG cups, sanitized custom cup layers, and the offline custom cup helper.
func (p *StreamJarPlugin) GetOverlayAsset(assetPath string) (string, []byte, bool, error) {
	clean := strings.TrimSpace(strings.TrimPrefix(assetPath, "/"))
	switch clean {
	case "", "index.html":
		return "text/html; charset=utf-8", overlayIndexHTML, true, nil
	case "jar.js":
		return "application/javascript; charset=utf-8", overlayJarJS, true, nil
	case "vendor/matter.min.js":
		return "application/javascript; charset=utf-8", overlayMatterJS, true, nil
	case "custom-cup-helper.html":
		return "text/html; charset=utf-8", overlayCustomCupHelperHTML, true, nil
	case "custom-back", "custom-back.svg", "custom-back.png":
		p.mu.Lock()
		ct, body := p.customBack.contentType, p.customBack.body
		p.mu.Unlock()
		if len(body) == 0 {
			return "", nil, false, nil
		}
		return ct, body, true, nil
	case "custom-front", "custom-front.svg", "custom-front.png":
		p.mu.Lock()
		ct, body := p.customFront.contentType, p.customFront.body
		p.mu.Unlock()
		if len(body) == 0 {
			return "", nil, false, nil
		}
		return ct, body, true, nil
	case "streamjar-gems-v1-3x3.png":
		return "image/png", overlayDefaultGemSheet3x3PNG, true, nil
	case "gem-helper.html":
		return "text/html; charset=utf-8", overlayGemHelperHTML, true, nil
	case "skins/crystal.png":
		return "image/png", overlaySkinCrystalPNG, true, nil
	case "skins/pixel.png":
		return "image/png", overlaySkinPixelPNG, true, nil
	case "skins/bezel.png":
		return "image/png", overlaySkinBezelPNG, true, nil
	case "custom-gems", "custom-gems.png", "custom-gems.svg", "custom-gems.webp":
		p.mu.Lock()
		ct, body := p.customGemSheet.contentType, p.customGemSheet.body
		p.mu.Unlock()
		if len(body) == 0 {
			return "", nil, false, nil
		}
		return ct, body, true, nil
	}

	if strings.HasPrefix(clean, "cups/") && strings.HasSuffix(clean, ".svg") {
		name := strings.TrimSuffix(strings.TrimPrefix(clean, "cups/"), ".svg")
		var cupID, layer string
		switch {
		case strings.HasSuffix(name, "-back"):
			cupID = strings.TrimSuffix(name, "-back")
			layer = "back"
		case strings.HasSuffix(name, "-front"):
			cupID = strings.TrimSuffix(name, "-front")
			layer = "front"
		default:
			return "", nil, false, nil
		}
		p.mu.Lock()
		tint := p.cfg.GlassTint
		p.mu.Unlock()
		svg, ok := RenderBuiltInCupSVG(cupID, layer, tint)
		if !ok {
			return "", nil, false, nil
		}
		return "image/svg+xml; charset=utf-8", []byte(svg), true, nil
	}

	return "", nil, false, nil
}

// OnOverlayStyleChanged syncs updates made inside TownCrier's OBS & Overlays panel and /overlay/designer.
func (p *StreamJarPlugin) OnOverlayStyleChanged(req *pluginv1.OnOverlayStyleChangedRequest) error {
	if req == nil || req.GetValues() == nil {
		return nil
	}
	vals := req.GetValues()

	p.mu.Lock()
	prevTint := p.cfg.GlassTint
	prevBack := p.cfg.CustomBackImage
	prevFront := p.cfg.CustomFrontImage
	prevGems := p.cfg.CustomGemSheet
	p.cfg.ApplyOverlayStyle(vals)
	if p.cfg.GlassTint != prevTint {
		p.assetVersion++
	}
	host := p.host
	cfg := p.cfg

	nextBack := prevBack
	nextFront := prevFront
	customChanged := false
	if hasSetting(vals, "custom_back_image") {
		cand := strings.TrimSpace(pluginsdk.GetSettingString(vals, "custom_back_image", ""))
		if cand != prevBack {
			nextBack = cand
			customChanged = true
		}
	}
	if hasSetting(vals, "custom_front_image") {
		cand := strings.TrimSpace(pluginsdk.GetSettingString(vals, "custom_front_image", ""))
		if cand != prevFront {
			nextFront = cand
			customChanged = true
		}
	}

	nextGems := prevGems
	gemsChanged := false
	if hasSetting(vals, "custom_gem_sheet") {
		cand := strings.TrimSpace(pluginsdk.GetSettingString(vals, "custom_gem_sheet", ""))
		if cand != prevGems {
			nextGems = cand
			gemsChanged = true
		}
	}

	p.mu.Unlock()

	if customChanged {
		if err := p.applyCustomCupRaw(nextBack, nextFront, true); err != nil && host != nil {
			host.Log(pluginv1.LogLevel_LOG_LEVEL_WARN, "Stream Jar custom cup rejected: "+err.Error())
		}
	}
	if gemsChanged {
		if err := p.applyCustomGemsRaw(nextGems, true); err != nil && host != nil {
			host.Log(pluginv1.LogLevel_LOG_LEVEL_WARN, "Stream Jar custom gem sheet rejected: "+err.Error())
		}
	}

	p.persistSettings(cfg)
	p.broadcastConfig()
	p.broadcastState()
	return nil
}
