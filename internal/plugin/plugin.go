package plugin

import (
	"cmp"
	"encoding/json"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

const (
	// PluginUUID uniquely identifies the Stream Jar plugin across TownCrier.
	PluginUUID = "com.github.mrpoundsign.streamjar"

	sessionKVKey     = "session_drops_v1"
	lastSessionKVKey = "last_session_drops_v1"
	customCupKVKey   = "custom_cup_v1"
	customGemsKVKey  = "custom_gems_v1"

	standaloneOverlayURL = "http://127.0.0.1:8765" + overlayBasePath + "index.html?widget=streamjar"
	customCupHelperURL   = "http://127.0.0.1:8765" + overlayBasePath + "custom-cup-helper.html"
	gemHelperURL         = "http://127.0.0.1:8765" + overlayBasePath + "gem-helper.html"
)

// Version is stamped at build time via -ldflags in build.sh.
var Version = "0.1.0"

const pluginIconSVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <rect width="64" height="64" rx="14" fill="#0F172A"/>
  <path d="M22 14 L22 20 C22 23 15 25 15 30 L15 49 C15 53 18 55 22 55 L42 55 C46 55 49 53 49 49 L49 30 C49 25 42 23 42 20 L42 14 Z" fill="#38BDF8" fill-opacity="0.22" stroke="#F8FAFC" stroke-width="2.6" stroke-linejoin="round"/>
  <line x1="20" y1="14" x2="44" y2="14" stroke="#38BDF8" stroke-width="3.2" stroke-linecap="round"/>
  <circle cx="26" cy="46" r="5" fill="#9146FF"/>
  <circle cx="37" cy="45" r="5.5" fill="#F97316"/>
  <circle cx="32" cy="36" r="4.5" fill="#53FC18"/>
  <path d="M25 27 C23.2 24.8 20.5 26 21.5 28.5 L25 31.8 L28.5 28.5 C29.5 26 26.8 24.8 25 27 Z" fill="#FF2C55"/>
  <line x1="19" y1="31" x2="19" y2="48" stroke="#F8FAFC" stroke-opacity="0.45" stroke-width="2.2" stroke-linecap="round"/>
</svg>`

type customCupAsset struct {
	kind        string
	contentType string
	body        []byte
	externalURL string
}

type customCupKV struct {
	BackRaw  string `json:"back_raw"`
	FrontRaw string `json:"front_raw"`
}

type customGemsKV struct {
	SheetRaw string `json:"sheet_raw"`
}

// StreamJarPlugin implements the TownCrier Stream Jar WASM overlay plugin.
type StreamJarPlugin struct {
	pluginsdk.BasePlugin

	mu              sync.Mutex
	host            *pluginsdk.Host
	cfg             Config
	customBack      customCupAsset
	customFront     customCupAsset
	customGemSheet  customCupAsset
	assetVersion    uint64

	sessionID     int64
	drops         []RecordedDrop
	seenIDs       map[string]struct{}
	lastSessionID int64
	lastDrops     []RecordedDrop
	instanceID    string
	seq           uint64
}

// New constructs a StreamJarPlugin initialized with safe defaults and a monotonic instance/sequence epoch.
func New() *StreamJarPlugin {
	now := time.Now()
	return &StreamJarPlugin{
		cfg:          DefaultConfig(),
		assetVersion: 1,
		seenIDs:      make(map[string]struct{}),
		instanceID:   strconv.FormatInt(now.UnixNano(), 36),
		seq:          uint64(now.UnixMicro()),
	}
}

func (p *StreamJarPlugin) nextSeqLocked() uint64 {
	now := uint64(time.Now().UnixMicro())
	if now > p.seq {
		p.seq = now
	} else {
		p.seq++
	}
	return p.seq
}

func cupSelectOptions() []*pluginv1.SelectOption {
	cups := BuiltInCups()
	opts := make([]*pluginv1.SelectOption, 0, len(cups)+1)
	for _, c := range cups {
		opts = append(opts, &pluginv1.SelectOption{Label: c.Name, Value: c.ID})
	}
	opts = append(opts, &pluginv1.SelectOption{Label: "Custom Cup (SVG / PNG)", Value: CupCustom})
	return opts
}

func colliderShapeSelectOptions() []*pluginv1.SelectOption {
	return []*pluginv1.SelectOption{
		{Label: "Mason Jar (Neck + Shoulders)", Value: "mason_jar"},
		{Label: "Straight Cylinder", Value: "straight"},
		{Label: "Tapered Glass (Shot / Rocks)", Value: "tapered"},
		{Label: "V-Cone (Martini)", Value: "v_cone"},
		{Label: "Curved Bowl (Wine / Fishbowl)", Value: "curved_bowl"},
	}
}

func likeModeSelectOptions() []*pluginv1.SelectOption {
	return []*pluginv1.SelectOption{
		{Label: "Off", Value: LikeModeOff},
		{Label: "Heart Bubbles (Fizzy)", Value: LikeModeBubbles},
		{Label: "Solid Heart Tokens", Value: LikeModeTokens},
	}
}

func gemStyleSelectOptions() []*pluginv1.SelectOption {
	return []*pluginv1.SelectOption{
		{Label: "Default (Built-in Vector)", Value: GemStyleDefault},
		{Label: "Faceted Jewels (Built-in)", Value: GemStyleCrystal},
		{Label: "Pixel Arcade 8-Bit (Built-in)", Value: GemStylePixel},
		{Label: "Bezel Pins (Built-in)", Value: GemStyleBezel},
		{Label: "Custom — 3×3 Shape Sheet", Value: GemStyleCustom3x3},
		{Label: "Custom — Single Gem", Value: GemStyleCustomSingle},
	}
}

func avatarModeSelectOptions() []*pluginv1.SelectOption {
	return []*pluginv1.SelectOption{
		{Label: "Off (Icons Only)", Value: AvatarModeOff},
		{Label: "Subs & Gift Subs", Value: AvatarModeSubs},
		{Label: "Follows Only", Value: AvatarModeFollows},
		{Label: "Subs & Follows", Value: AvatarModeSubsAndFollows},
	}
}

func linkVal(urlStr, label string) *pluginv1.SettingValue {
	return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_LinkVal{LinkVal: &pluginv1.LinkValue{Url: urlStr, Label: label}}}
}

func numVal(v float64) *pluginv1.SettingValue {
	return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_NumberVal{NumberVal: v}}
}

func strVal(v string) *pluginv1.SettingValue {
	return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_StringVal{StringVal: v}}
}

func boolVal(v bool) *pluginv1.SettingValue {
	return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_BoolVal{BoolVal: v}}
}

func infoVal(text string, copyable bool) *pluginv1.SettingValue {
	return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_InfoVal{InfoVal: &pluginv1.InfoValue{Text: text, Copyable: copyable}}}
}

func btnVal(label string) *pluginv1.SettingValue {
	return &pluginv1.SettingValue{Kind: &pluginv1.SettingValue_ButtonVal{ButtonVal: &pluginv1.ButtonValue{Label: label}}}
}

// Manifest declares Stream Jar's metadata, capabilities, overlay widget style controls, config actions, and bot actions.
func (p *StreamJarPlugin) Manifest() *pluginv1.Manifest {
	def := DefaultConfig()
	return &pluginv1.Manifest{
		Uuid:                 PluginUUID,
		Name:                 "Stream Jar",
		Version:              Version,
		Author:               "mrpoundsign",
		Description:          "Multi-platform physics tip jar overlay with 8 glass/vessel styles, custom SVG/PNG cups, spilling, optional fizzy heart bubbles for likes, live physics sliders, and Redrop Session. Configure everything inside OBS & Overlays.",
		IconSvg:              pluginIconSVG,
		MinTowncrierVersion:  "0.5.0-beta2",
		ApiVersion:           &pluginv1.ProtocolVersion{Major: 1, Minor: 7, Patch: 0, MinHostMinor: 7},
		MaxMemoryMb:          64,
		RequiredCapabilities: []string{"core.v1", "events.v1", "overlay.v1", "overlay.routes.v1", "overlay.widgets.v1", "kv.v1", "bot.actions.v1"},
		OptionalCapabilities: []string{"eventlog.v1", "overlay.widgets.v2", "capabilities.optional.v1"},
		SubscribedEvents: []string{
			"stream_online",
			"sub", "resub", "gift_sub", "gift_redemption", "sub_upgrade",
			"cheer", "bits_badge_tier",
			"super_chat", "super_sticker",
			"gift", "charity_donation",
			"raid", "redemption", "follow", "watch_streak", "share", "like",
		},
		Permissions: &pluginv1.Permissions{
			ReadEvents:       true,
			KvStorage:        true,
			OverlayBroadcast: true,
		},
		OverlayWidgets: []*pluginv1.OverlayWidgetDescriptor{
			{
				Id:                "streamjar",
				Name:              "Stream Jar",
				Description:       "Multi-platform 2D physics jar with 8 vessels, custom SVG/PNG art, spilling & optional fizzy heart bubbles",
				IconName:          "overlay",
				EntryAsset:        "index.html",
				DefaultX:          74,
				DefaultY:          34,
				DefaultW:          24,
				DefaultH:          60,
				MinW:              10,
				MinH:              14,
				SupportsHostTheme: false,
				StyleSchema: []*pluginv1.SettingField{
					// Actions & Testing
					{Key: "btn_mixed_burst", Label: "Drop Mixed Burst (12 Events)", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Drop Mixed Burst (12 Events)")},
					{Key: "btn_drop_gift_sub", Label: "Drop Test 5 Gift Subs", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Drop Test 5 Gift Subs")},
					{Key: "btn_drop_cheer", Label: "Drop Test 500 Bits", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Drop Test 500 Bits")},
					{Key: "btn_drop_superchat", Label: "Drop Test $20 Super Chat", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Drop Test $20 Super Chat")},
					{Key: "btn_fizz_bubbles", Label: "Fizz Heart Bubbles", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Fizz Heart Bubbles")},
					{Key: "btn_redrop_session", Label: "Redrop Session", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Redrop Session")},
					{Key: "btn_shake_jar", Label: "Shake Jar", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Shake Jar")},
					{Key: "btn_empty_jar", Label: "Empty Jar", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Empty Jar")},
					{Key: "btn_reset_physics", Label: "Reset Physics Defaults", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Actions & Testing", DefaultValue: btnVal("Reset Physics Defaults")},

					// Vessel
					{Key: "cup_id", Label: "Vessel", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT, Section: "Vessel", DefaultValue: strVal(def.CupID), Options: cupSelectOptions()},
					{Key: "glass_tint", Label: "Glass Tint", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_COLOR, Section: "Vessel", DefaultValue: strVal(def.GlassTint)},
					{Key: "glass_opacity_pct", Label: "Glass Opacity", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Vessel", DefaultValue: numVal(85), MinValue: 10, MaxValue: 100, Step: 5, Unit: "%"},
					{Key: "show_labels", Label: "Show Drop Toast Labels", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Vessel", DefaultValue: boolVal(def.ShowLabels)},
					{Key: "show_counter", Label: "Show Session Counter", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Vessel", DefaultValue: boolVal(def.ShowCounter)},
					{Key: "show_collider", Label: "Show Physics Collider Wireframe", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Vessel", DefaultValue: boolVal(def.ShowCollider)},

					// Physics
					{Key: "gravity", Label: "Gravity", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(1.0), MinValue: 0.2, MaxValue: 3.0, Step: 0.05, Unit: "×"},
					{Key: "bounciness_pct", Label: "Bounciness", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(35), MinValue: 0, MaxValue: 95, Step: 5, Unit: "%"},
					{Key: "friction_pct", Label: "Friction", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(25), MinValue: 0, MaxValue: 100, Step: 5, Unit: "%"},
					{Key: "air_drag_pct", Label: "Air Drag", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(2), MinValue: 0, MaxValue: 15, Step: 1, Unit: "%"},
					{Key: "token_scale_pct", Label: "Token Size", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(100), MinValue: 50, MaxValue: 200, Step: 5, Unit: "%"},
					{Key: "drop_height", Label: "Drop Height Above Rim", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(180), MinValue: 60, MaxValue: 360, Step: 10, Unit: "px", Help: "Higher drops accelerate longer before impact for deeper splashes."},
					{Key: "drop_velocity", Label: "Drop Downward Velocity", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(3), MinValue: 0, MaxValue: 12, Step: 1},
					{Key: "drop_spread_pct", Label: "Drop Horizontal Spread", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(65), MinValue: 0, MaxValue: 100, Step: 5, Unit: "%"},
					{Key: "drop_impact_mass", Label: "Initial Drop Mass Boost", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(12), MinValue: 1, MaxValue: 40, Step: 1, Unit: "×", Help: "Heavy mass multiplier on initial drop so new items plow & splash through settled tokens before returning to normal weight."},
					{Key: "drop_shake_pct", Label: "Drop Shake", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(50), MinValue: 0, MaxValue: 100, Step: 5, Unit: "%", Help: "Jostles settled items on each incoming drop (heart bubbles apply a subtle 0.5% fizz jiggle)."},
					{Key: "max_bodies", Label: "Max Active Bodies", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(float64(def.MaxBodies)), MinValue: 40, MaxValue: 350, Step: 10},
					{Key: "redrop_pace_ms", Label: "Redrop Pace", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Physics", DefaultValue: numVal(float64(def.RedropPaceMs)), MinValue: 40, MaxValue: 400, Step: 10, Unit: "ms"},
					{Key: "allow_spill", Label: "Allow Rim Spilling", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Physics", DefaultValue: boolVal(def.AllowSpill)},

					// Events & Likes
					{Key: "like_mode", Label: "TikTok / Stream Likes Mode", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT, Section: "Events & Likes", DefaultValue: strVal(def.LikeMode), Options: likeModeSelectOptions(), Help: "Optional (off by default): enable Heart Bubbles (Fizzy) so likes rise inside the drink without cluttering session drops."},
					{Key: "enable_subs", Label: "Subs / Resubs / Upgrades", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableSubs)},
					{Key: "enable_gift_subs", Label: "Gift Subs", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableGiftSubs)},
					{Key: "enable_cheers", Label: "Twitch Bits / Cheers", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableCheers)},
					{Key: "enable_super_chats", Label: "YouTube Super Chats & Stickers", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableSuperChats)},
					{Key: "enable_gifts", Label: "TikTok / Kick Gifts", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableGifts)},
					{Key: "enable_charity", Label: "Charity Donations", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableCharity)},
					{Key: "enable_raids", Label: "Raids", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableRaids)},
					{Key: "enable_redemptions", Label: "Channel Point Redemptions", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableRedemptions)},
					{Key: "enable_follows", Label: "Follows", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableFollows)},
					{Key: "enable_watch_streaks", Label: "Watch Streaks", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableWatchStreaks)},
					{Key: "enable_shares", Label: "Shares", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.EnableShares)},
					{Key: "max_tokens_per_event", Label: "Max Tokens Per Event", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Events & Likes", DefaultValue: numVal(float64(def.MaxTokensPerEvent)), MinValue: 1, MaxValue: 50, Step: 1},
					{Key: "min_amount", Label: "Min Amount Threshold ($/bits)", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Events & Likes", DefaultValue: numVal(def.MinAmount), MinValue: 0, MaxValue: 500, Step: 1},
					{Key: "restore_on_load", Label: "Restore Session on OBS Load", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.RestoreOnLoad)},
					{Key: "auto_clear_new_session", Label: "Auto-Clear on New Stream", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Events & Likes", DefaultValue: boolVal(def.AutoClearNewSession)},

					// Custom Cup (SVG / PNG)
					{Key: "overlay_url", Label: "Overlay URL", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_INFO, Section: "Custom Cup (SVG / PNG)", DefaultValue: infoVal(standaloneOverlayURL, true), Help: "Copy into an OBS Browser Source (Individual mode) or use the Unified Canvas."},
					{Key: "custom_helper_url", Label: "Image Helper Page", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_LINK, Section: "Custom Cup (SVG / PNG)", DefaultValue: linkVal(customCupHelperURL, "Open Custom Cup Helper"), Help: "Optional helper page for previewing or converting local PNG/SVG/WebP art."},
					{Key: "custom_back_image", Label: "Custom Back Image", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_FILE, Section: "Custom Cup (SVG / PNG)", FileExtensions: []string{".svg", ".png", ".webp", ".jpg", ".jpeg", ".gif"}, Placeholder: "Choose an image or paste a URL / <svg>...", Help: "Rendered behind tokens & bubbles. Set Vessel to Custom Cup."},
					{Key: "custom_front_image", Label: "Custom Front Glass Overlay", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_FILE, Section: "Custom Cup (SVG / PNG)", FileExtensions: []string{".svg", ".png", ".webp", ".jpg", ".jpeg", ".gif"}, Placeholder: "Optional translucent front glass highlight layer"},
					{Key: "custom_collider_shape", Label: "Custom Collider Shape", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT, Section: "Custom Cup (SVG / PNG)", DefaultValue: strVal(def.CustomColliderShape), Options: colliderShapeSelectOptions()},
					{Key: "custom_rim_width_pct", Label: "Custom Rim Width", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Custom Cup (SVG / PNG)", DefaultValue: numVal(62), MinValue: 30, MaxValue: 95, Step: 2, Unit: "%"},
					{Key: "custom_wall_inset_pct", Label: "Custom Wall Inset", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Custom Cup (SVG / PNG)", DefaultValue: numVal(16), MinValue: 5, MaxValue: 35, Step: 1, Unit: "%"},
					{Key: "custom_top_y_pct", Label: "Custom Rim Top Y", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Custom Cup (SVG / PNG)", DefaultValue: numVal(26), MinValue: 15, MaxValue: 60, Step: 1, Unit: "%"},
					{Key: "custom_bottom_y_pct", Label: "Custom Floor Y", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, Section: "Custom Cup (SVG / PNG)", DefaultValue: numVal(88), MinValue: 65, MaxValue: 95, Step: 1, Unit: "%"},

					// Gem Style & Custom Sheet
					{Key: "gem_style", Label: "Gem Style", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT, Section: "Gem Style & Custom Sheet", DefaultValue: strVal(def.GemStyle), Options: gemStyleSelectOptions(), Help: "Built-in styles are 3×3 grayscale sheets dynamically colored via each event's black→white palette. Pick Custom to use your uploaded image below."},
					{Key: "custom_gem_sheet", Label: "Custom Gem Image", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_FILE, Section: "Gem Style & Custom Sheet", FileExtensions: []string{".png", ".webp", ".svg", ".jpg", ".jpeg", ".gif"}, Placeholder: "Choose streamjar-gems-v1-3x3.png or a single gem PNG/SVG...", Help: "Used when Gem Style is Custom — 3×3 Shape Sheet or Custom — Single Gem."},
					{Key: "custom_gem_colorize", Label: "Colorize Custom Gem (Black→White Palette)", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Gem Style & Custom Sheet", DefaultValue: boolVal(def.CustomGemColorize), Help: "ON for grayscale sheets (maps black→white into every platform, Bit & Super Chat palette). OFF to keep your upload's original colors."},
					{Key: "custom_gem_icons", Label: "Show Icons & Gifts on Gems", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, Section: "Gem Style & Custom Sheet", DefaultValue: boolVal(def.CustomGemIcons), Help: "Layers platform logos, gift bows, glyphs, and TikTok/YouTube gift images on top of your gems."},
					{Key: "avatar_mode", Label: "User Avatars on Gems", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT, Section: "Gem Style & Custom Sheet", DefaultValue: strVal(def.AvatarMode), Options: avatarModeSelectOptions(), Help: "Show circular user avatars inside sub and/or follow gems (Twitch & Kick via TownCrier avatar lookup, plus direct avatar URLs when provided). Automatically falls back to icons on miss."},
					{Key: "gem_helper_url", Label: "Template & ChatGPT Helper", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_LINK, Section: "Gem Style & Custom Sheet", DefaultValue: linkVal(gemHelperURL, "Open Gem Template & Helper"), Help: "Download the 3×3 grayscale PNG template, view the 9-cell map, and copy the ChatGPT prompt."},
				},
			},
		},
		Actions: []*pluginv1.ActionDescriptor{
			{Id: "redrop_session", Name: "Redrop Session", Category: "Stream Jar", Description: "Clear the jar and cascade the current (or last) stream session's events back into the vessel."},
			{Id: "empty_jar", Name: "Empty Jar", Category: "Stream Jar", Description: "Visually clear items from the jar without deleting session history."},
			{Id: "shake_jar", Name: "Shake Jar", Category: "Stream Jar", Description: "Apply a playful upward impulse to jostle settled items or trigger a spill.", ParamsSchema: []*pluginv1.SettingField{
				{Key: "intensity", Label: "Intensity", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, DefaultValue: numVal(1.0), MinValue: 0.2, MaxValue: 2.5, Step: 0.1},
			}},
			{Id: "drop_test", Name: "Drop Test Event", Category: "Stream Jar", Description: "Drop a synthetic event token into the jar.", ParamsSchema: []*pluginv1.SettingField{
				{Key: "platform", Label: "Platform", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT, DefaultValue: strVal("twitch")},
				{Key: "kind", Label: "Event Kind", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT, DefaultValue: strVal("gift_sub")},
				{Key: "amount", Label: "Amount / Count", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, DefaultValue: numVal(5)},
			}},
			{Id: "fizz_bubbles", Name: "Fizz Heart Bubbles", Category: "Stream Jar", Description: "Spawn a burst of fizzy rising heart bubbles inside the drink.", ParamsSchema: []*pluginv1.SettingField{
				{Key: "count", Label: "Bubble Count", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_NUMBER, DefaultValue: numVal(10), MinValue: 1, MaxValue: 20, Step: 1},
				{Key: "platform", Label: "Platform Palette", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_TEXT, DefaultValue: strVal("tiktok")},
			}},
			{Id: "set_cup", Name: "Switch Vessel", Category: "Stream Jar", Description: "Change the active jar/glass preset.", ParamsSchema: []*pluginv1.SettingField{
				{Key: "cup_id", Label: "Vessel ID", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT, DefaultValue: strVal(def.CupID), Options: cupSelectOptions()},
			}},
		},
		GlobalSettingsSchema: []*pluginv1.SettingField{
			{Key: "overlay_url", Label: "Standalone OBS Overlay URL", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_INFO, Section: "Overlay Links", DefaultValue: infoVal(standaloneOverlayURL, true), Help: "All visual, vessel, physics, event, and custom cup controls live in Settings → OBS & Overlays."},
			{Key: "custom_helper_url", Label: "Custom Cup Image Helper URL", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_INFO, Section: "Overlay Links", DefaultValue: infoVal(customCupHelperURL, true), Help: "Drag & drop any PNG, SVG, or WebP locally to copy a compact Data URI."},
			{Key: "btn_redrop_session", Label: "Redrop Session", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Quick Controls", DefaultValue: btnVal("Redrop Session")},
			{Key: "btn_mixed_burst", Label: "Drop Mixed Burst (12 Events)", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Quick Controls", DefaultValue: btnVal("Drop Mixed Burst")},
			{Key: "btn_fizz_bubbles", Label: "Fizz Heart Bubbles", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Quick Controls", DefaultValue: btnVal("Fizz Heart Bubbles")},
			{Key: "btn_shake_jar", Label: "Shake Jar", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Quick Controls", DefaultValue: btnVal("Shake Jar")},
			{Key: "btn_empty_jar", Label: "Empty Jar", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Quick Controls", DefaultValue: btnVal("Empty Jar")},
			{Key: "btn_reset_physics", Label: "Reset Physics Defaults", Type: pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, Section: "Quick Controls", DefaultValue: btnVal("Reset Physics Defaults")},
		},
	}
}

// Init hydrates settings, custom cup assets, and session drop history from the host.
func (p *StreamJarPlugin) Init(h *pluginsdk.Host) error {
	p.mu.Lock()
	p.host = h
	if p.seenIDs == nil {
		p.seenIDs = make(map[string]struct{})
	}
	p.mu.Unlock()

	if h == nil {
		return nil
	}

	if settings, err := h.GetGlobalSettings(); err == nil && settings != nil {
		p.mu.Lock()
		p.cfg.ApplySettingsMap(settings)
		p.mu.Unlock()
	}

	p.loadCustomCupFromKV()
	p.loadCustomGemsFromKV()
	p.loadSessionFromKV()
	p.loadLastSessionFromKV()
	p.upgradeAndEnrichSessionDrops(h)

	p.broadcastState()
	return nil
}

func (p *StreamJarPlugin) upgradeAndEnrichSessionDrops(host *pluginsdk.Host) {
	p.mu.Lock()
	cfg := p.cfg
	curChanged := upgradeRecordedDrops(p.drops, nil)
	lastChanged := upgradeRecordedDrops(p.lastDrops, nil)
	curSID := p.sessionID
	lastSID := p.lastSessionID
	p.mu.Unlock()

	if host != nil {
		if activeID, backfilled := backfillActiveSessionFromEventLog(host, cfg); activeID > 0 && len(backfilled) > 0 {
			p.mu.Lock()
			if p.sessionID == 0 || p.sessionID == activeID {
				p.sessionID = activeID
				curSID = activeID
				merged := false
				for _, d := range backfilled {
					if p.recordDropLocked(d) {
						merged = true
					}
				}
				if merged {
					slices.SortFunc(p.drops, func(a, b RecordedDrop) int {
						return cmp.Compare(a.TimestampMs, b.TimestampMs)
					})
					if len(p.drops) > maxSessionDrops {
						p.drops = p.drops[len(p.drops)-maxSessionDrops:]
					}
					curChanged = true
				}
			}
			p.mu.Unlock()
		}

		p.mu.Lock()
		needCurImg := curSID > 0 && dropsNeedMediaEnrichment(p.drops)
		needLastImg := lastSID > 0 && dropsNeedMediaEnrichment(p.lastDrops)
		p.mu.Unlock()

		if needCurImg {
			if imgMap := fetchEventLogImageMap(host, curSID); len(imgMap) > 0 {
				p.mu.Lock()
				if upgradeRecordedDrops(p.drops, imgMap) {
					curChanged = true
				}
				p.mu.Unlock()
			}
		}
		if needLastImg {
			if imgMap := fetchEventLogImageMap(host, lastSID); len(imgMap) > 0 {
				p.mu.Lock()
				if upgradeRecordedDrops(p.lastDrops, imgMap) {
					lastChanged = true
				}
				p.mu.Unlock()
			}
		}
	}

	if curChanged {
		p.saveSessionToKV()
	}
	if lastChanged {
		p.saveLastSessionToKV()
	}
}

// OnGlobalSettings applies updated settings pushed from TownCrier.
func (p *StreamJarPlugin) OnGlobalSettings(settings *pluginv1.SettingsMap) error {
	if settings == nil {
		return nil
	}
	p.mu.Lock()
	prevTint := p.cfg.GlassTint
	p.cfg.ApplySettingsMap(settings)
	if p.cfg.GlassTint != prevTint {
		p.assetVersion++
	}
	p.mu.Unlock()

	p.broadcastConfig()
	p.broadcastState()
	return nil
}

// OnConfigAction handles repeatable button clicks inside OBS & Overlays and Plugins → Stream Jar → Configure.
func (p *StreamJarPlugin) OnConfigAction(actionKey string, _ *pluginv1.SettingsMap) error {
	switch strings.TrimSpace(actionKey) {
	case "btn_redrop_session":
		p.TriggerRedrop()
	case "btn_mixed_burst":
		p.TriggerMixedBurst()
	case "btn_drop_gift_sub":
		p.TriggerTestDrop("twitch", "gift_sub", 5)
	case "btn_drop_cheer":
		p.TriggerTestDrop("twitch", "cheer", 500)
	case "btn_drop_superchat":
		p.TriggerTestDrop("youtube", "super_chat", 20)
	case "btn_fizz_bubbles":
		p.TriggerBubbles("tiktok", 10)
	case "btn_shake_jar":
		p.TriggerShake(1.15)
	case "btn_empty_jar":
		p.TriggerEmptyJar()
	case "btn_reset_physics":
		p.mu.Lock()
		p.cfg.ResetPhysicsDefaults()
		cfg := p.cfg
		p.mu.Unlock()
		p.persistSettings(cfg)
		p.broadcastConfig()
		p.broadcastState()
	}
	return nil
}

// OnEvent processes live TownCrier stream events, optional fizzy like bubbles, and session transitions.
func (p *StreamJarPlugin) OnEvent(ev *pluginv1.StreamEvent) error {
	if ev == nil {
		return nil
	}
	kind := normKind(ev.GetKind())

	if kind == "stream_online" {
		sid := ev.GetStreamSessionId()
		p.mu.Lock()
		autoClear := p.cfg.AutoClearNewSession
		shouldClear := autoClear && sid > 0 && p.sessionID != 0 && sid != p.sessionID
		if sid > 0 && p.sessionID == 0 {
			p.sessionID = sid
		}
		if shouldClear {
			archived := false
			if len(p.drops) > 0 {
				p.lastSessionID = p.sessionID
				p.lastDrops = append([]RecordedDrop(nil), p.drops...)
				archived = true
			}
			p.sessionID = sid
			p.drops = nil
			p.seenIDs = make(map[string]struct{})
			clearSeq := p.nextSeqLocked()
			instID := p.instanceID
			p.mu.Unlock()

			if archived {
				p.saveLastSessionToKV()
			}
			p.saveSessionToKV()
			p.broadcastJSON("clear", map[string]any{"instance_id": instID, "seq": clearSeq, "total_events": 0})
			p.broadcastState()
			return nil
		}
		p.mu.Unlock()
		return nil
	}

	p.mu.Lock()
	cfg := p.cfg
	p.mu.Unlock()

	// Optional fizzy heart bubbles mode for TikTok / stream likes (never pollutes session drop history).
	if burst, ok := EventToBubbles(ev, cfg); ok {
		p.mu.Lock()
		burst.InstanceID = p.instanceID
		burst.Seq = p.nextSeqLocked()
		p.mu.Unlock()
		p.broadcastJSON("bubbles", burst)
		return nil
	}

	drop, ok := EventToDrop(ev, cfg)
	if !ok || drop == nil {
		return nil
	}

	p.mu.Lock()
	if sid := ev.GetStreamSessionId(); sid > 0 && p.sessionID == 0 {
		p.sessionID = sid
	}
	if !p.recordDropLocked(*drop) {
		p.mu.Unlock()
		return nil
	}
	dropSeq := p.nextSeqLocked()
	instID := p.instanceID
	total := len(p.drops)
	p.mu.Unlock()

	p.saveSessionToKV()
	p.broadcastJSON("drop", map[string]any{
		"instance_id":  instID,
		"seq":          dropSeq,
		"event_id":     drop.EventID,
		"summary":      drop.Summary,
		"tokens":       drop.Tokens,
		"total_events": total,
	})
	p.broadcastState()
	return nil
}

// RunAction handles TownCrier bot actions and external Stream Deck / PoundControl triggers.
func (p *StreamJarPlugin) RunAction(req *pluginv1.RunActionRequest) (*pluginv1.RunActionResponse, error) {
	if req == nil {
		return &pluginv1.RunActionResponse{ContinueChain: true}, nil
	}
	args := req.GetArgs()
	switch strings.TrimSpace(req.GetActionId()) {
	case "redrop_session":
		p.TriggerRedrop()
	case "empty_jar":
		p.TriggerEmptyJar()
	case "shake_jar":
		intensity := getArgFloat(args, "intensity", 1.0)
		p.TriggerShake(intensity)
	case "drop_test":
		plat := pluginsdk.GetArgString(args, "platform", "twitch")
		kind := pluginsdk.GetArgString(args, "kind", "gift_sub")
		amount := getArgFloat(args, "amount", 5)
		p.TriggerTestDrop(plat, kind, amount)
	case "fizz_bubbles":
		count := int(getArgFloat(args, "count", 10))
		plat := pluginsdk.GetArgString(args, "platform", "tiktok")
		p.TriggerBubbles(plat, count)
	case "set_cup":
		cupID := pluginsdk.GetArgString(args, "cup_id", "")
		if cupID != "" {
			p.mu.Lock()
			p.cfg.CupID = normalizeCupID(cupID)
			cfg := p.cfg
			p.mu.Unlock()
			p.persistSettings(cfg)
			p.broadcastConfig()
			p.broadcastState()
		}
	default:
		return &pluginv1.RunActionResponse{
			ContinueChain: true,
			Error: &pluginv1.APIError{
				Code:    pluginv1.ErrorCode_ERROR_CODE_NOT_FOUND,
				Message: fmt.Sprintf("unknown Stream Jar action %q", req.GetActionId()),
			},
		}, nil
	}
	return &pluginv1.RunActionResponse{ContinueChain: true}, nil
}

// TriggerRedrop clears the overlay visually and cascades the current session back into the vessel
// (automatically falling back to the last session when current is empty or offline).
func (p *StreamJarPlugin) TriggerRedrop() int {
	p.mu.Lock()
	host := p.host
	cfg := p.cfg
	p.mu.Unlock()

	p.upgradeAndEnrichSessionDrops(host)

	p.mu.Lock()
	tokens := p.collectSessionTokensLocked()
	total := len(p.drops)
	pace := p.cfg.RedropPaceMs
	source := "current"
	activeID := p.sessionID
	lastDrops := append([]RecordedDrop(nil), p.lastDrops...)
	p.mu.Unlock()

	if len(tokens) == 0 {
		source = "last"
		if len(lastDrops) == 0 && host != nil {
			if lastID, fetched := fetchLastStreamFromEventLog(host, activeID, cfg); len(fetched) > 0 {
				lastDrops = fetched
				p.mu.Lock()
				p.lastSessionID = lastID
				p.lastDrops = append([]RecordedDrop(nil), fetched...)
				p.mu.Unlock()
				p.saveLastSessionToKV()
			}
		}
		totalToks := 0
		for _, d := range lastDrops {
			totalToks += len(d.Tokens)
		}
		tokens = make([]DropToken, 0, totalToks)
		for _, d := range lastDrops {
			tokens = append(tokens, d.Tokens...)
		}
		total = len(lastDrops)
	}

	if len(tokens) == 0 {
		return 0
	}

	p.mu.Lock()
	seq := p.nextSeqLocked()
	instID := p.instanceID
	p.mu.Unlock()

	p.broadcastJSON("redrop", map[string]any{
		"instance_id":  instID,
		"seq":          seq,
		"source":       source,
		"pace_ms":      pace,
		"tokens":       tokens,
		"total_events": total,
		"label":        fmt.Sprintf("Redropping session (%d items)", len(tokens)),
	})
	return len(tokens)
}

// TriggerEmptyJar clears active overlay bodies without erasing persisted session history.
func (p *StreamJarPlugin) TriggerEmptyJar() {
	p.mu.Lock()
	seq := p.nextSeqLocked()
	instID := p.instanceID
	total := len(p.drops)
	p.mu.Unlock()
	p.broadcastJSON("clear", map[string]any{"instance_id": instID, "seq": seq, "total_events": total})
}

// TriggerShake applies a playful impulse to all active bodies and bubbles inside the cup.
func (p *StreamJarPlugin) TriggerShake(intensity float64) {
	p.mu.Lock()
	seq := p.nextSeqLocked()
	instID := p.instanceID
	p.mu.Unlock()
	p.broadcastJSON("shake", map[string]any{
		"instance_id": instID,
		"seq":         seq,
		"intensity":   clampFloat(intensity, 0.2, 2.5),
	})
}

// TriggerBubbles spawns a burst of fizzy heart bubbles inside the vessel.
func (p *StreamJarPlugin) TriggerBubbles(platform string, count int) {
	plat := normPlatform(platform)
	count = clampInt(count, 1, 20)
	primary, accent := "#ff2c55", "#25f4ee"
	switch plat {
	case "youtube":
		primary, accent = "#ff4d6d", "#fecdd3"
	case "kick":
		primary, accent = "#53fc18", "#bbf7d0"
	case "twitch":
		primary, accent = "#c084fc", "#f0abfc"
	}
	p.mu.Lock()
	seq := p.nextSeqLocked()
	instID := p.instanceID
	p.mu.Unlock()
	p.broadcastJSON("bubbles", BubbleBurst{
		InstanceID: instID,
		Seq:        seq,
		Count:      count,
		Platform:   plat,
		Color:      primary,
		Accent:     accent,
		User:       "TestViewer",
	})
}

// TriggerTestDrop broadcasts a synthetic drop (without polluting persisted session history).
func (p *StreamJarPlugin) TriggerTestDrop(platform, kind string, amount float64) bool {
	if normKind(kind) == "like" {
		p.TriggerBubbles(platform, max(4, int(amount)))
		return true
	}
	p.mu.Lock()
	seq := p.nextSeqLocked()
	instID := p.instanceID
	cfg := p.cfg
	total := len(p.drops)
	p.mu.Unlock()

	drop := BuildTestDrop(platform, kind, amount, seq, cfg)
	if drop == nil {
		return false
	}
	p.broadcastJSON("drop", map[string]any{
		"instance_id":  instID,
		"seq":          seq,
		"event_id":     drop.EventID,
		"summary":      drop.Summary,
		"tokens":       drop.Tokens,
		"total_events": total,
	})
	return true
}

// TriggerMixedBurst broadcasts a diverse 12-event burst for testing physics and spilling.
func (p *StreamJarPlugin) TriggerMixedBurst() int {
	p.mu.Lock()
	seq := p.nextSeqLocked()
	instID := p.instanceID
	cfg := p.cfg
	total := len(p.drops)
	p.mu.Unlock()

	burst := BuildMixedBurst(seq, cfg)
	var tokens []DropToken
	for _, d := range burst {
		tokens = append(tokens, d.Tokens...)
	}
	p.broadcastJSON("drop", map[string]any{
		"instance_id":  instID,
		"seq":          seq,
		"event_id":     fmt.Sprintf("burst_%d", seq),
		"summary":      fmt.Sprintf("Mixed Burst! (%d items)", len(tokens)),
		"tokens":       tokens,
		"total_events": total,
	})
	return len(tokens)
}

func (p *StreamJarPlugin) recordDropLocked(d RecordedDrop) bool {
	if p.seenIDs == nil {
		p.seenIDs = make(map[string]struct{})
	}
	if d.EventID != "" {
		if _, dup := p.seenIDs[d.EventID]; dup {
			return false
		}
		p.seenIDs[d.EventID] = struct{}{}
	}
	p.drops = append(p.drops, d)
	if len(p.drops) > maxSessionDrops {
		trim := len(p.drops) - maxSessionDrops
		for _, old := range p.drops[:trim] {
			delete(p.seenIDs, old.EventID)
		}
		p.drops = append([]RecordedDrop(nil), p.drops[trim:]...)
	}
	return true
}

func (p *StreamJarPlugin) collectSessionTokensLocked() []DropToken {
	total := 0
	for _, d := range p.drops {
		total += len(d.Tokens)
	}
	out := make([]DropToken, 0, total)
	for _, d := range p.drops {
		out = append(out, d.Tokens...)
	}
	return out
}

func (p *StreamJarPlugin) broadcastState() {
	p.mu.Lock()
	payload := map[string]any{
		"instance_id":    p.instanceID,
		"seq":            p.seq,
		"asset_version":  fmt.Sprintf("%s-%d", p.instanceID, p.assetVersion),
		"config":         p.cfg,
		"cup":            p.buildCupPayloadLocked(),
		"gems":           p.buildGemsPayloadLocked(),
		"total_events":   len(p.drops),
		"session_tokens": p.collectSessionTokensLocked(),
	}
	p.mu.Unlock()
	p.broadcastJSON("state", payload)
}

func (p *StreamJarPlugin) broadcastConfig() {
	p.mu.Lock()
	payload := map[string]any{
		"instance_id":   p.instanceID,
		"asset_version": fmt.Sprintf("%s-%d", p.instanceID, p.assetVersion),
		"config":        p.cfg,
		"cup":           p.buildCupPayloadLocked(),
		"gems":          p.buildGemsPayloadLocked(),
	}
	p.mu.Unlock()
	p.broadcastJSON("config", payload)
}

func (p *StreamJarPlugin) broadcastJSON(eventName string, payload any) {
	p.mu.Lock()
	host := p.host
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, err := json.Marshal(payload)
	if err != nil {
		return
	}
	_ = host.OverlayBroadcast(eventName, string(raw))
}

func (p *StreamJarPlugin) persistSettings(cfg Config) {
	p.mu.Lock()
	host := p.host
	p.mu.Unlock()
	if host == nil {
		return
	}
	_ = host.SaveGlobalSettings(cfg.ToSettingsMap())
}

func (p *StreamJarPlugin) loadSessionFromKV() {
	p.mu.Lock()
	host := p.host
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, found, err := host.KVGet(sessionKVKey)
	if err != nil || !found || len(raw) == 0 {
		return
	}
	var data sessionStoreData
	if json.Unmarshal(raw, &data) != nil {
		return
	}
	p.mu.Lock()
	p.sessionID = data.SessionID
	p.drops = nil
	p.seenIDs = make(map[string]struct{}, len(data.Drops))
	for _, d := range data.Drops {
		p.recordDropLocked(d)
	}
	p.mu.Unlock()
}

func (p *StreamJarPlugin) saveSessionToKV() {
	p.mu.Lock()
	host := p.host
	data := sessionStoreData{
		SessionID: p.sessionID,
		Drops:     append([]RecordedDrop(nil), p.drops...),
	}
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, err := json.Marshal(data)
	if err != nil {
		return
	}
	_ = host.KVSet(sessionKVKey, raw)
}

func (p *StreamJarPlugin) loadLastSessionFromKV() {
	p.mu.Lock()
	host := p.host
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, found, err := host.KVGet(lastSessionKVKey)
	if err != nil || !found || len(raw) == 0 {
		return
	}
	var data sessionStoreData
	if json.Unmarshal(raw, &data) != nil {
		return
	}
	p.mu.Lock()
	p.lastSessionID = data.SessionID
	p.lastDrops = data.Drops
	p.mu.Unlock()
}

func (p *StreamJarPlugin) saveLastSessionToKV() {
	p.mu.Lock()
	host := p.host
	data := sessionStoreData{
		SessionID: p.lastSessionID,
		Drops:     append([]RecordedDrop(nil), p.lastDrops...),
	}
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, err := json.Marshal(data)
	if err != nil {
		return
	}
	_ = host.KVSet(lastSessionKVKey, raw)
}

func (p *StreamJarPlugin) loadCustomCupFromKV() {
	p.mu.Lock()
	host := p.host
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, found, err := host.KVGet(customCupKVKey)
	if err != nil || !found || len(raw) == 0 {
		return
	}
	var kv customCupKV
	if json.Unmarshal(raw, &kv) != nil {
		return
	}
	_ = p.applyCustomCupRaw(kv.BackRaw, kv.FrontRaw, false)
}

func (p *StreamJarPlugin) saveCustomCupToKV(backRaw, frontRaw string) {
	p.mu.Lock()
	host := p.host
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, err := json.Marshal(customCupKV{BackRaw: backRaw, FrontRaw: frontRaw})
	if err != nil {
		return
	}
	_ = host.KVSet(customCupKVKey, raw)
}

func (p *StreamJarPlugin) loadCustomGemsFromKV() {
	p.mu.Lock()
	host := p.host
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, found, err := host.KVGet(customGemsKVKey)
	if err != nil || !found || len(raw) == 0 {
		return
	}
	var kv customGemsKV
	if json.Unmarshal(raw, &kv) != nil {
		return
	}
	_ = p.applyCustomGemsRaw(kv.SheetRaw, false)
}

func (p *StreamJarPlugin) saveCustomGemsToKV(sheetRaw string) {
	p.mu.Lock()
	host := p.host
	p.mu.Unlock()
	if host == nil {
		return
	}
	raw, err := json.Marshal(customGemsKV{SheetRaw: sheetRaw})
	if err != nil {
		return
	}
	_ = host.KVSet(customGemsKVKey, raw)
}

func (p *StreamJarPlugin) applyCustomGemsRaw(sheetRaw string, persist bool) error {
	trimmed := strings.TrimSpace(sheetRaw)
	kind, ct, body, extURL, err := SanitizeCustomImage(trimmed)
	if err != nil {
		return fmt.Errorf("custom gem sheet: %w", err)
	}

	p.mu.Lock()
	p.cfg.CustomGemSheet = trimmed
	p.customGemSheet = customCupAsset{kind: kind, contentType: ct, body: body, externalURL: extURL}
	p.assetVersion++
	p.mu.Unlock()

	if persist {
		p.saveCustomGemsToKV(trimmed)
	}
	return nil
}

func getArgFloat(a *pluginv1.ActionArgs, key string, fallback float64) float64 {
	if a == nil || a.Args == nil {
		return fallback
	}
	av := a.Args[key]
	if av == nil {
		return fallback
	}
	switch v := av.Kind.(type) {
	case *pluginv1.ActionValue_DoubleVal:
		return v.DoubleVal
	case *pluginv1.ActionValue_IntVal:
		return float64(v.IntVal)
	case *pluginv1.ActionValue_StringVal:
		if f, err := strconv.ParseFloat(strings.TrimSpace(v.StringVal), 64); err == nil {
			return f
		}
	}
	return fallback
}

func (p *StreamJarPlugin) applyCustomCupRaw(backRaw, frontRaw string, persist bool) error {
	bk, bct, bbody, burl, bErr := SanitizeCustomImage(backRaw)
	if bErr != nil {
		return fmt.Errorf("custom back image: %w", bErr)
	}
	fk, fct, fbody, furl, fErr := SanitizeCustomImage(frontRaw)
	if fErr != nil {
		return fmt.Errorf("custom front image: %w", fErr)
	}

	p.mu.Lock()
	p.cfg.CustomBackImage = strings.TrimSpace(backRaw)
	p.cfg.CustomFrontImage = strings.TrimSpace(frontRaw)
	p.customBack = customCupAsset{kind: bk, contentType: bct, body: bbody, externalURL: burl}
	p.customFront = customCupAsset{kind: fk, contentType: fct, body: fbody, externalURL: furl}
	p.assetVersion++
	p.mu.Unlock()

	if persist {
		p.saveCustomCupToKV(backRaw, frontRaw)
	}
	return nil
}
