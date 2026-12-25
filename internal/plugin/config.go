package plugin

import (
	"math"
	"strings"

	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

const (
	LikeModeBubbles = "bubbles"
	LikeModeTokens  = "tokens"
	LikeModeOff     = "off"

	CupCustom = "custom"

	GemStyleDefault      = "default"
	GemStyleCrystal      = "crystal"
	GemStylePixel        = "pixel"
	GemStyleBezel        = "bezel"
	GemStyleCustom3x3    = "custom_3x3"
	GemStyleCustomSingle = "custom_single"

	AvatarModeOff            = "off"
	AvatarModeSubs           = "subs"
	AvatarModeFollows        = "follows"
	AvatarModeSubsAndFollows = "subs_and_follows"
)

// Config stores all runtime settings for the Stream Jar plugin.
type Config struct {
	// Vessel & visuals
	CupID        string  `json:"cup_id"`
	GlassTint    string  `json:"glass_tint"`
	GlassOpacity float64 `json:"glass_opacity"`
	ShowLabels   bool    `json:"show_labels"`
	ShowCounter  bool    `json:"show_counter"`
	ShowCollider bool    `json:"show_collider"`

	// Custom cup (images stored separately in KV so config.json stays small)
	CustomBackImage     string  `json:"-"`
	CustomFrontImage    string  `json:"-"`
	CustomColliderShape string  `json:"custom_collider_shape"`
	CustomRimWidth      float64 `json:"custom_rim_width"`
	CustomWallInset     float64 `json:"custom_wall_inset"`
	CustomTopY          float64 `json:"custom_top_y"`
	CustomBottomY       float64 `json:"custom_bottom_y"`

	// Gem style & custom 3x3/single grayscale sheet (raw image/URL stored separately in KV)
	GemStyle          string `json:"gem_style"`
	CustomGemSheet    string `json:"-"`
	CustomGemColorize bool   `json:"custom_gem_colorize"`
	CustomGemIcons    bool   `json:"custom_gem_icons"`
	AvatarMode        string `json:"avatar_mode"`

	// Physics
	Gravity      float64 `json:"gravity"`
	Restitution  float64 `json:"restitution"`
	Friction     float64 `json:"friction"`
	AirDrag      float64 `json:"air_drag"`
	TokenScale     float64 `json:"token_scale"`
	DropHeight     float64 `json:"drop_height"`
	DropVelocity   float64 `json:"drop_velocity"`
	DropSpread     float64 `json:"drop_spread"`
	DropImpactMass float64 `json:"drop_impact_mass"`
	DropShake      float64 `json:"drop_shake"`
	MaxBodies      int     `json:"max_bodies"`
	AllowSpill   bool    `json:"allow_spill"`
	RedropPaceMs int     `json:"redrop_pace_ms"`

	// Session & events
	RestoreOnLoad       bool    `json:"restore_on_load"`
	AutoClearNewSession bool    `json:"auto_clear_new_session"`
	MaxTokensPerEvent   int     `json:"max_tokens_per_event"`
	MinAmount           float64 `json:"min_amount"`
	LikeMode            string  `json:"like_mode"`

	EnableSubs         bool `json:"enable_subs"`
	EnableGiftSubs     bool `json:"enable_gift_subs"`
	EnableCheers       bool `json:"enable_cheers"`
	EnableSuperChats   bool `json:"enable_super_chats"`
	EnableGifts        bool `json:"enable_gifts"`
	EnableCharity      bool `json:"enable_charity"`
	EnableRaids        bool `json:"enable_raids"`
	EnableRedemptions  bool `json:"enable_redemptions"`
	EnableFollows      bool `json:"enable_follows"`
	EnableWatchStreaks bool `json:"enable_watch_streaks"`
	EnableShares       bool `json:"enable_shares"`
}

// DefaultConfig returns the default Stream Jar configuration.
func DefaultConfig() Config {
	return Config{
		CupID:               "mason_jar",
		GlassTint:           "#38bdf8",
		GlassOpacity:        0.85,
		ShowLabels:          true,
		ShowCounter:         false,
		ShowCollider:        false,
		CustomColliderShape: "mason_jar",
		CustomRimWidth:      0.62,
		CustomWallInset:     0.16,
		CustomTopY:          0.26,
		CustomBottomY:       0.88,
		GemStyle:            GemStyleDefault,
		CustomGemColorize:   true,
		CustomGemIcons:      true,
		AvatarMode:          AvatarModeSubs,
		Gravity:             1.0,
		Restitution:         0.35,
		Friction:            0.25,
		AirDrag:             0.02,
		TokenScale:          1.0,
		DropHeight:          180.0,
		DropVelocity:        3.0,
		DropSpread:          0.65,
		DropImpactMass:      12.0,
		DropShake:           0.50,
		MaxBodies:           180,
		AllowSpill:          true,
		RedropPaceMs:        110,
		RestoreOnLoad:       true,
		AutoClearNewSession: true,
		MaxTokensPerEvent:   25,
		MinAmount:           0,
		LikeMode:            LikeModeOff,
		EnableSubs:          true,
		EnableGiftSubs:      true,
		EnableCheers:        true,
		EnableSuperChats:    true,
		EnableGifts:         true,
		EnableCharity:       true,
		EnableRaids:         true,
		EnableRedemptions:   true,
		EnableFollows:       true,
		EnableWatchStreaks:  true,
		EnableShares:        false,
	}
}

// ResetPhysicsDefaults resets only the physics sliders/toggles back to factory values.
func (c *Config) ResetPhysicsDefaults() {
	def := DefaultConfig()
	c.Gravity = def.Gravity
	c.Restitution = def.Restitution
	c.Friction = def.Friction
	c.AirDrag = def.AirDrag
	c.TokenScale = def.TokenScale
	c.DropHeight = def.DropHeight
	c.DropVelocity = def.DropVelocity
	c.DropSpread = def.DropSpread
	c.DropImpactMass = def.DropImpactMass
	c.DropShake = def.DropShake
	c.MaxBodies = def.MaxBodies
	c.AllowSpill = def.AllowSpill
	c.RedropPaceMs = def.RedropPaceMs
}

// Normalize clamps every numeric field and validates enum/color values.
func (c *Config) Normalize() {
	c.CupID = normalizeCupID(c.CupID)
	c.GlassTint = normalizeHexColor(c.GlassTint, "#38bdf8")
	c.GlassOpacity = clampFloat(c.GlassOpacity, 0.10, 1.00)

	c.CustomColliderShape = normalizeColliderShape(c.CustomColliderShape)
	c.CustomRimWidth = clampFloat(c.CustomRimWidth, 0.30, 0.95)
	c.CustomWallInset = clampFloat(c.CustomWallInset, 0.05, 0.35)
	c.CustomTopY = clampFloat(c.CustomTopY, 0.15, 0.60)
	c.CustomBottomY = clampFloat(c.CustomBottomY, 0.65, 0.95)
	if c.CustomBottomY <= c.CustomTopY+0.12 {
		c.CustomBottomY = min(0.95, c.CustomTopY+0.20)
	}

	c.GemStyle = normalizeGemStyle(c.GemStyle)
	c.AvatarMode = normalizeAvatarMode(c.AvatarMode)

	c.Gravity = clampFloat(c.Gravity, 0.2, 3.0)
	c.Restitution = clampFloat(c.Restitution, 0.0, 0.95)
	c.Friction = clampFloat(c.Friction, 0.0, 1.0)
	c.AirDrag = clampFloat(c.AirDrag, 0.0, 0.15)
	c.TokenScale = clampFloat(c.TokenScale, 0.5, 2.0)
	c.DropHeight = clampFloat(c.DropHeight, 60.0, 360.0)
	c.DropVelocity = clampFloat(c.DropVelocity, 0.0, 12.0)
	c.DropSpread = clampFloat(c.DropSpread, 0.0, 1.0)
	c.DropImpactMass = clampFloat(c.DropImpactMass, 1.0, 40.0)
	c.DropShake = clampFloat(c.DropShake, 0.0, 1.0)
	c.MaxBodies = clampInt(c.MaxBodies, 40, 350)
	c.RedropPaceMs = clampInt(c.RedropPaceMs, 40, 400)

	c.MaxTokensPerEvent = clampInt(c.MaxTokensPerEvent, 1, 50)
	c.MinAmount = clampFloat(c.MinAmount, 0, 500)
	c.LikeMode = normalizeLikeMode(c.LikeMode)
}

func normalizeCupID(raw string) string {
	id := strings.ToLower(strings.TrimSpace(raw))
	if id == CupCustom {
		return CupCustom
	}
	if _, ok := builtInCupMap[id]; ok {
		return id
	}
	return "mason_jar"
}

func normalizeColliderShape(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "mason_jar", "straight", "tapered", "v_cone", "curved_bowl":
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return "mason_jar"
	}
}

func normalizeLikeMode(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case LikeModeBubbles, LikeModeTokens, LikeModeOff:
		return strings.ToLower(strings.TrimSpace(raw))
	default:
		return LikeModeOff
	}
}

func normalizeGemStyle(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case GemStyleCrystal:
		return GemStyleCrystal
	case GemStylePixel:
		return GemStylePixel
	case GemStyleBezel:
		return GemStyleBezel
	case GemStyleCustom3x3:
		return GemStyleCustom3x3
	case GemStyleCustomSingle:
		return GemStyleCustomSingle
	default:
		return GemStyleDefault
	}
}

func isBuiltInGemStyle(style string) bool {
	return style == GemStyleCrystal || style == GemStylePixel || style == GemStyleBezel
}

func isCustomGemStyle(style string) bool {
	return style == GemStyleCustom3x3 || style == GemStyleCustomSingle
}

func normalizeAvatarMode(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case AvatarModeOff:
		return AvatarModeOff
	case AvatarModeSubs:
		return AvatarModeSubs
	case AvatarModeFollows:
		return AvatarModeFollows
	case AvatarModeSubsAndFollows:
		return AvatarModeSubsAndFollows
	default:
		return AvatarModeSubs
	}
}

func normalizeHexColor(raw, fallback string) string {
	s := strings.TrimSpace(raw)
	if !strings.HasPrefix(s, "#") && len(s) == 6 {
		s = "#" + s
	}
	if len(s) != 7 || s[0] != '#' {
		return fallback
	}
	for i := 1; i < 7; i++ {
		ch := s[i]
		isHex := (ch >= '0' && ch <= '9') || (ch >= 'a' && ch <= 'f') || (ch >= 'A' && ch <= 'F')
		if !isHex {
			return fallback
		}
	}
	return strings.ToLower(s)
}

func clampFloat(v, lo, hi float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return lo
	}
	return min(hi, max(lo, v))
}

func clampInt(v, lo, hi int) int {
	return min(hi, max(lo, v))
}

func hasSetting(m *pluginv1.SettingsMap, key string) bool {
	if m == nil || m.GetValues() == nil {
		return false
	}
	_, ok := m.GetValues()[key]
	return ok
}

// ApplySettingsMap merges persisted plugin settings into c (preserving custom images in KV).
func (c *Config) ApplySettingsMap(m *pluginv1.SettingsMap) {
	if m == nil || len(m.GetValues()) == 0 {
		return
	}
	if hasSetting(m, "cup_id") {
		c.CupID = pluginsdk.GetSettingString(m, "cup_id", c.CupID)
	}
	if hasSetting(m, "glass_tint") {
		c.GlassTint = pluginsdk.GetSettingString(m, "glass_tint", c.GlassTint)
	}
	if hasSetting(m, "glass_opacity_pct") {
		c.GlassOpacity = pluginsdk.GetSettingNumber(m, "glass_opacity_pct", c.GlassOpacity*100) / 100.0
	} else if hasSetting(m, "glass_opacity") {
		c.GlassOpacity = pluginsdk.GetSettingNumber(m, "glass_opacity", c.GlassOpacity)
	}
	if hasSetting(m, "show_labels") {
		c.ShowLabels = pluginsdk.GetSettingBool(m, "show_labels", c.ShowLabels)
	}
	if hasSetting(m, "show_counter") {
		c.ShowCounter = pluginsdk.GetSettingBool(m, "show_counter", c.ShowCounter)
	}
	if hasSetting(m, "show_collider") {
		c.ShowCollider = pluginsdk.GetSettingBool(m, "show_collider", c.ShowCollider)
	}

	if hasSetting(m, "custom_collider_shape") {
		c.CustomColliderShape = pluginsdk.GetSettingString(m, "custom_collider_shape", c.CustomColliderShape)
	}
	if hasSetting(m, "custom_rim_width_pct") {
		c.CustomRimWidth = pluginsdk.GetSettingNumber(m, "custom_rim_width_pct", c.CustomRimWidth*100) / 100.0
	} else if hasSetting(m, "custom_rim_width") {
		c.CustomRimWidth = pluginsdk.GetSettingNumber(m, "custom_rim_width", c.CustomRimWidth)
	}
	if hasSetting(m, "custom_wall_inset_pct") {
		c.CustomWallInset = pluginsdk.GetSettingNumber(m, "custom_wall_inset_pct", c.CustomWallInset*100) / 100.0
	} else if hasSetting(m, "custom_wall_inset") {
		c.CustomWallInset = pluginsdk.GetSettingNumber(m, "custom_wall_inset", c.CustomWallInset)
	}
	if hasSetting(m, "custom_top_y_pct") {
		c.CustomTopY = pluginsdk.GetSettingNumber(m, "custom_top_y_pct", c.CustomTopY*100) / 100.0
	} else if hasSetting(m, "custom_top_y") {
		c.CustomTopY = pluginsdk.GetSettingNumber(m, "custom_top_y", c.CustomTopY)
	}
	if hasSetting(m, "custom_bottom_y_pct") {
		c.CustomBottomY = pluginsdk.GetSettingNumber(m, "custom_bottom_y_pct", c.CustomBottomY*100) / 100.0
	} else if hasSetting(m, "custom_bottom_y") {
		c.CustomBottomY = pluginsdk.GetSettingNumber(m, "custom_bottom_y", c.CustomBottomY)
	}

	if hasSetting(m, "gem_style") {
		c.GemStyle = pluginsdk.GetSettingString(m, "gem_style", c.GemStyle)
	}
	if hasSetting(m, "custom_gem_colorize") {
		c.CustomGemColorize = pluginsdk.GetSettingBool(m, "custom_gem_colorize", c.CustomGemColorize)
	}
	if hasSetting(m, "custom_gem_icons") {
		c.CustomGemIcons = pluginsdk.GetSettingBool(m, "custom_gem_icons", c.CustomGemIcons)
	}
	if hasSetting(m, "avatar_mode") {
		c.AvatarMode = pluginsdk.GetSettingString(m, "avatar_mode", c.AvatarMode)
	}

	if hasSetting(m, "gravity_pct") {
		c.Gravity = pluginsdk.GetSettingNumber(m, "gravity_pct", c.Gravity*100) / 100.0
	} else if hasSetting(m, "gravity") {
		c.Gravity = pluginsdk.GetSettingNumber(m, "gravity", c.Gravity)
	}
	if hasSetting(m, "bounciness_pct") {
		c.Restitution = pluginsdk.GetSettingNumber(m, "bounciness_pct", c.Restitution*100) / 100.0
	} else if hasSetting(m, "restitution") {
		c.Restitution = pluginsdk.GetSettingNumber(m, "restitution", c.Restitution)
	}
	if hasSetting(m, "friction_pct") {
		c.Friction = pluginsdk.GetSettingNumber(m, "friction_pct", c.Friction*100) / 100.0
	} else if hasSetting(m, "friction") {
		c.Friction = pluginsdk.GetSettingNumber(m, "friction", c.Friction)
	}
	if hasSetting(m, "air_drag_pct") {
		c.AirDrag = pluginsdk.GetSettingNumber(m, "air_drag_pct", c.AirDrag*100) / 100.0
	} else if hasSetting(m, "air_drag") {
		c.AirDrag = pluginsdk.GetSettingNumber(m, "air_drag", c.AirDrag)
	}
	if hasSetting(m, "token_scale_pct") {
		c.TokenScale = pluginsdk.GetSettingNumber(m, "token_scale_pct", c.TokenScale*100) / 100.0
	} else if hasSetting(m, "token_scale") {
		c.TokenScale = pluginsdk.GetSettingNumber(m, "token_scale", c.TokenScale)
	}
	if hasSetting(m, "drop_height") {
		c.DropHeight = pluginsdk.GetSettingNumber(m, "drop_height", c.DropHeight)
	}
	if hasSetting(m, "drop_velocity") {
		c.DropVelocity = pluginsdk.GetSettingNumber(m, "drop_velocity", c.DropVelocity)
	}
	if hasSetting(m, "drop_spread_pct") {
		c.DropSpread = pluginsdk.GetSettingNumber(m, "drop_spread_pct", c.DropSpread*100) / 100.0
	} else if hasSetting(m, "drop_spread") {
		c.DropSpread = pluginsdk.GetSettingNumber(m, "drop_spread", c.DropSpread)
	}
	if hasSetting(m, "drop_impact_mass") {
		c.DropImpactMass = pluginsdk.GetSettingNumber(m, "drop_impact_mass", c.DropImpactMass)
	}
	if hasSetting(m, "drop_shake_pct") {
		c.DropShake = pluginsdk.GetSettingNumber(m, "drop_shake_pct", c.DropShake*100) / 100.0
	} else if hasSetting(m, "drop_shake") {
		c.DropShake = pluginsdk.GetSettingNumber(m, "drop_shake", c.DropShake)
	}
	if hasSetting(m, "max_bodies") {
		c.MaxBodies = int(math.Round(pluginsdk.GetSettingNumber(m, "max_bodies", float64(c.MaxBodies))))
	}
	if hasSetting(m, "allow_spill") {
		c.AllowSpill = pluginsdk.GetSettingBool(m, "allow_spill", c.AllowSpill)
	}
	if hasSetting(m, "redrop_pace_ms") {
		c.RedropPaceMs = int(math.Round(pluginsdk.GetSettingNumber(m, "redrop_pace_ms", float64(c.RedropPaceMs))))
	}

	if hasSetting(m, "restore_on_load") {
		c.RestoreOnLoad = pluginsdk.GetSettingBool(m, "restore_on_load", c.RestoreOnLoad)
	}
	if hasSetting(m, "auto_clear_new_session") {
		c.AutoClearNewSession = pluginsdk.GetSettingBool(m, "auto_clear_new_session", c.AutoClearNewSession)
	}
	if hasSetting(m, "max_tokens_per_event") {
		c.MaxTokensPerEvent = int(math.Round(pluginsdk.GetSettingNumber(m, "max_tokens_per_event", float64(c.MaxTokensPerEvent))))
	}
	if hasSetting(m, "min_amount") {
		c.MinAmount = pluginsdk.GetSettingNumber(m, "min_amount", c.MinAmount)
	}
	if hasSetting(m, "like_mode") {
		c.LikeMode = pluginsdk.GetSettingString(m, "like_mode", c.LikeMode)
	}

	if hasSetting(m, "enable_subs") {
		c.EnableSubs = pluginsdk.GetSettingBool(m, "enable_subs", c.EnableSubs)
	}
	if hasSetting(m, "enable_gift_subs") {
		c.EnableGiftSubs = pluginsdk.GetSettingBool(m, "enable_gift_subs", c.EnableGiftSubs)
	}
	if hasSetting(m, "enable_cheers") {
		c.EnableCheers = pluginsdk.GetSettingBool(m, "enable_cheers", c.EnableCheers)
	}
	if hasSetting(m, "enable_super_chats") {
		c.EnableSuperChats = pluginsdk.GetSettingBool(m, "enable_super_chats", c.EnableSuperChats)
	}
	if hasSetting(m, "enable_gifts") {
		c.EnableGifts = pluginsdk.GetSettingBool(m, "enable_gifts", c.EnableGifts)
	}
	if hasSetting(m, "enable_charity") {
		c.EnableCharity = pluginsdk.GetSettingBool(m, "enable_charity", c.EnableCharity)
	}
	if hasSetting(m, "enable_raids") {
		c.EnableRaids = pluginsdk.GetSettingBool(m, "enable_raids", c.EnableRaids)
	}
	if hasSetting(m, "enable_redemptions") {
		c.EnableRedemptions = pluginsdk.GetSettingBool(m, "enable_redemptions", c.EnableRedemptions)
	}
	if hasSetting(m, "enable_follows") {
		c.EnableFollows = pluginsdk.GetSettingBool(m, "enable_follows", c.EnableFollows)
	}
	if hasSetting(m, "enable_watch_streaks") {
		c.EnableWatchStreaks = pluginsdk.GetSettingBool(m, "enable_watch_streaks", c.EnableWatchStreaks)
	}
	if hasSetting(m, "enable_shares") {
		c.EnableShares = pluginsdk.GetSettingBool(m, "enable_shares", c.EnableShares)
	}
	c.Normalize()
}

// ToSettingsMap serializes Config (excluding large custom image strings stored in KV).
func (c Config) ToSettingsMap() *pluginv1.SettingsMap {
	c.Normalize()
	str := func(v string) *pluginv1.SettingValue {
		return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_StringVal{StringVal: v}}
	}
	num := func(v float64) *pluginv1.SettingValue {
		return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_NumberVal{NumberVal: v}}
	}
	bl := func(v bool) *pluginv1.SettingValue {
		return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_BoolVal{BoolVal: v}}
	}
	return &pluginv1.SettingsMap{
		Values: map[string]*pluginv1.SettingValue{
			"cup_id":                 str(c.CupID),
			"glass_tint":             str(c.GlassTint),
			"glass_opacity_pct":      num(math.Round(c.GlassOpacity * 100)),
			"show_labels":            bl(c.ShowLabels),
			"show_counter":           bl(c.ShowCounter),
			"show_collider":          bl(c.ShowCollider),
			"custom_collider_shape":  str(c.CustomColliderShape),
			"custom_rim_width_pct":   num(math.Round(c.CustomRimWidth * 100)),
			"custom_wall_inset_pct":  num(math.Round(c.CustomWallInset * 100)),
			"custom_top_y_pct":       num(math.Round(c.CustomTopY * 100)),
			"custom_bottom_y_pct":    num(math.Round(c.CustomBottomY * 100)),
			"gem_style":              str(c.GemStyle),
			"custom_gem_colorize":    bl(c.CustomGemColorize),
			"custom_gem_icons":       bl(c.CustomGemIcons),
			"avatar_mode":            str(c.AvatarMode),
			"gravity_pct":            num(math.Round(c.Gravity * 100)),
			"bounciness_pct":         num(math.Round(c.Restitution * 100)),
			"friction_pct":           num(math.Round(c.Friction * 100)),
			"air_drag_pct":           num(math.Round(c.AirDrag * 100)),
			"token_scale_pct":        num(math.Round(c.TokenScale * 100)),
			"drop_height":            num(math.Round(c.DropHeight)),
			"drop_velocity":          num(math.Round(c.DropVelocity)),
			"drop_spread_pct":        num(math.Round(c.DropSpread * 100)),
			"drop_impact_mass":       num(math.Round(c.DropImpactMass)),
			"drop_shake_pct":         num(math.Round(c.DropShake * 100)),
			"max_bodies":             num(float64(c.MaxBodies)),
			"allow_spill":            bl(c.AllowSpill),
			"redrop_pace_ms":         num(float64(c.RedropPaceMs)),
			"restore_on_load":        bl(c.RestoreOnLoad),
			"auto_clear_new_session": bl(c.AutoClearNewSession),
			"max_tokens_per_event":   num(float64(c.MaxTokensPerEvent)),
			"min_amount":             num(c.MinAmount),
			"like_mode":              str(c.LikeMode),
			"enable_subs":            bl(c.EnableSubs),
			"enable_gift_subs":       bl(c.EnableGiftSubs),
			"enable_cheers":          bl(c.EnableCheers),
			"enable_super_chats":     bl(c.EnableSuperChats),
			"enable_gifts":           bl(c.EnableGifts),
			"enable_charity":         bl(c.EnableCharity),
			"enable_raids":           bl(c.EnableRaids),
			"enable_redemptions":     bl(c.EnableRedemptions),
			"enable_follows":         bl(c.EnableFollows),
			"enable_watch_streaks":   bl(c.EnableWatchStreaks),
			"enable_shares":          bl(c.EnableShares),
		},
	}
}

// ApplyOverlayStyle merges TownCrier Overlay Designer updates into c.
func (c *Config) ApplyOverlayStyle(vals *pluginv1.SettingsMap) {
	if vals == nil || len(vals.GetValues()) == 0 {
		return
	}
	c.ApplySettingsMap(vals)
}
