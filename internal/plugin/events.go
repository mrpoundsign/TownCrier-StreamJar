package plugin

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"

	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

const maxSessionDrops = 500

// DropToken represents a single physical rigid-body item dropped into the vessel.
type DropToken struct {
	ID       string  `json:"id"`
	Platform string  `json:"platform"`
	Kind     string  `json:"kind"`
	Shape    string  `json:"shape"` // circle, hex, star, box, heart, gem, shield, twitch_bit, kick_coin
	Color    string  `json:"color"`
	Accent   string  `json:"accent"`
	Glyph     string  `json:"glyph"` // platform_*, follow, twitch_bit, kick_coin, yt_gift, star, gift, gem, coin, heart, rose, shield, bolt, crown, flame
	ImageURL  string  `json:"image_url,omitempty"`
	AvatarURL string  `json:"avatar_url,omitempty"`
	UserName  string  `json:"user_name,omitempty"`
	Channel   string  `json:"channel,omitempty"`
	Badge     string  `json:"badge,omitempty"`
	Radius    float64 `json:"radius"`
	Mass      float64 `json:"mass"`
	Label     string  `json:"label"`
}

// RecordedDrop persists one stream event and its generated drop tokens for Redrop Current Session.
type RecordedDrop struct {
	EventID     string      `json:"event_id"`
	TimestampMs int64       `json:"timestamp_ms"`
	Platform    string      `json:"platform"`
	Kind        string      `json:"kind"`
	User        string      `json:"user"`
	UserName    string      `json:"user_name,omitempty"`
	Channel     string      `json:"channel,omitempty"`
	Summary     string      `json:"summary"`
	Tokens      []DropToken `json:"tokens"`
}

// BubbleBurst instructs the overlay to spawn fizzy rising heart bubbles inside the drink.
type BubbleBurst struct {
	InstanceID string `json:"instance_id,omitempty"`
	Seq        uint64 `json:"seq"`
	Count      int    `json:"count"`
	Platform   string `json:"platform"`
	Color      string `json:"color"`
	Accent     string `json:"accent"`
	User       string `json:"user,omitempty"`
}

type sessionStoreData struct {
	SessionID int64          `json:"session_id"`
	Drops     []RecordedDrop `json:"drops"`
}

func displayUser(ev *pluginv1.StreamEvent) string {
	if u := strings.TrimSpace(ev.GetDisplayName()); u != "" {
		return u
	}
	if u := strings.TrimSpace(ev.GetUserName()); u != "" {
		return u
	}
	return "Someone"
}

func normPlatform(raw string) string {
	p := strings.ToLower(strings.TrimSpace(raw))
	switch p {
	case "twitch", "youtube", "kick", "tiktok", "custom":
		return p
	default:
		if p == "" {
			return "custom"
		}
		return p
	}
}

func normKind(raw string) string {
	return strings.ToLower(strings.TrimSpace(raw))
}

func firstSpanImageURL(spans []*pluginv1.EmoteSpan) string {
	for _, sp := range spans {
		if sp == nil {
			continue
		}
		u := strings.TrimSpace(sp.GetUrl())
		if u == "" || strings.ContainsAny(u, " \t\r\n\x00") {
			continue
		}
		if strings.HasPrefix(u, "https://") || strings.HasPrefix(u, "http://") {
			return u
		}
	}
	return ""
}

func firstEventImageURL(ev *pluginv1.StreamEvent) string {
	if ev == nil {
		return ""
	}
	return firstSpanImageURL(ev.GetEmoteSpans())
}

func platformGlyph(plat string) string {
	switch plat {
	case "twitch":
		return "platform_twitch"
	case "youtube":
		return "platform_youtube"
	case "kick":
		return "platform_kick"
	case "tiktok":
		return "platform_tiktok"
	default:
		return "star"
	}
}

func makeTokens(baseID, plat, kind, shape, color, accent, glyph, label string, radius, mass float64, count int) []DropToken {
	count = max(1, count)
	tokens := make([]DropToken, count)
	for i := range count {
		r := radius
		if count > 4 && i%3 == 0 {
			r = max(13, radius-2)
		}
		tokens[i] = DropToken{
			ID:       fmt.Sprintf("%s_%d", baseID, i),
			Platform: plat,
			Kind:     kind,
			Shape:    shape,
			Color:    color,
			Accent:   accent,
			Glyph:    glyph,
			Radius:   r,
			Mass:     mass,
			Label:    label,
		}
	}
	return tokens
}

func attachTokenMedia(tokens []DropToken, imageURL, badge string) {
	for i := range tokens {
		if imageURL != "" {
			tokens[i].ImageURL = imageURL
		}
		if badge != "" {
			tokens[i].Badge = badge
		}
	}
}

func attachTokenUser(tokens []DropToken, ev *pluginv1.StreamEvent) {
	if ev == nil {
		return
	}
	userName := strings.TrimSpace(ev.GetUserName())
	channel := strings.TrimSpace(ev.GetChannel())
	for i := range tokens {
		if userName != "" {
			tokens[i].UserName = userName
		}
		if channel != "" {
			tokens[i].Channel = channel
		}
	}
}

// EventToBubbles converts a like event into a fizzy heart bubble burst when LikeMode == "bubbles".
func EventToBubbles(ev *pluginv1.StreamEvent, cfg Config) (*BubbleBurst, bool) {
	if ev == nil {
		return nil, false
	}
	if normKind(ev.GetKind()) != "like" {
		return nil, false
	}
	if cfg.LikeMode != LikeModeBubbles {
		return nil, false
	}
	rawCount := max(1, int(ev.GetCount()))
	count := clampInt(1+int(math.Log2(float64(rawCount))*2.1), 2, 14)
	if rawCount == 1 {
		count = 2
	}

	plat := normPlatform(ev.GetPlatform())
	primary := "#fb7185"
	accent := "#fda4af"
	switch plat {
	case "tiktok":
		primary = "#ff2c55"
		accent = "#25f4ee"
	case "youtube":
		primary = "#ff4d6d"
		accent = "#fecdd3"
	case "kick":
		primary = "#53fc18"
		accent = "#bbf7d0"
	case "twitch":
		primary = "#c084fc"
		accent = "#f0abfc"
	}

	return &BubbleBurst{
		Count:    count,
		Platform: plat,
		Color:    primary,
		Accent:   accent,
		User:     displayUser(ev),
	}, true
}

// EventToDrop converts a normalized StreamEvent into a RecordedDrop with 1..MaxTokensPerEvent physical tokens.
func EventToDrop(ev *pluginv1.StreamEvent, cfg Config) (*RecordedDrop, bool) {
	if ev == nil {
		return nil, false
	}
	cfg.Normalize()

	kind := normKind(ev.GetKind())
	plat := normPlatform(ev.GetPlatform())
	user := displayUser(ev)
	evID := strings.TrimSpace(ev.GetId())
	if evID == "" {
		evID = fmt.Sprintf("%s_%s_%d", plat, kind, ev.GetTimestampUnixMs())
	}
	tsMs := ev.GetTimestampUnixMs()
	if tsMs <= 0 {
		tsMs = time.Now().UnixMilli()
	}

	maxTok := cfg.MaxTokensPerEvent
	amount := ev.GetAmount()
	count := int(ev.GetCount())
	tier := strings.ToLower(strings.TrimSpace(ev.GetSubTier()))

	var (
		tokens  []DropToken
		summary string
	)

	switch kind {
	case "sub", "resub", "sub_upgrade":
		if !cfg.EnableSubs {
			return nil, false
		}
		tokCount := 1
		radius := 21.0
		color, accent := platformSubColors(plat)
		glyph := platformGlyph(plat)
		tierLabel := "Sub"
		switch kind {
		case "resub":
			tierLabel = "Resub"
			if ev.GetMonths() > 1 {
				tierLabel = fmt.Sprintf("%d-mo Resub", ev.GetMonths())
			}
		case "sub_upgrade":
			tierLabel = "Sub Upgrade"
		}
		switch {
		case strings.Contains(tier, "3") || strings.Contains(tier, "3000"):
			tokCount = min(3, maxTok)
			radius = 24
			accent = "#facc15"
			tierLabel = "T3 " + tierLabel
		case strings.Contains(tier, "2") || strings.Contains(tier, "2000"):
			tokCount = min(2, maxTok)
			radius = 22.5
			accent = "#e2e8f0"
			tierLabel = "T2 " + tierLabel
		}
		summary = user + " · " + tierLabel
		tokens = makeTokens(evID, plat, kind, "circle", color, accent, glyph, summary, radius, 1.25, tokCount)
		attachTokenUser(tokens, ev)

	case "gift_sub", "gift_redemption":
		if !cfg.EnableGiftSubs {
			return nil, false
		}
		n := max(1, count)
		tokCount := clampInt(n, 1, maxTok)
		color, accent := platformSubColors(plat)
		if n == 1 {
			summary = user + " · Gift Sub"
		} else {
			summary = fmt.Sprintf("%s · %d Gift Subs", user, n)
		}
		tokens = makeTokens(evID, plat, kind, "box", color, accent, platformGlyph(plat), summary, 19, 1.15, tokCount)
		attachTokenMedia(tokens, "", "gift")
		attachTokenUser(tokens, ev)

	case "cheer", "bits_badge_tier":
		if !cfg.EnableCheers {
			return nil, false
		}
		if kind == "cheer" && amount < cfg.MinAmount {
			return nil, false
		}
		bits := max(1, int(math.Round(amount)))
		color, accent := bitTierColors(bits)
		tokCount := clampInt(1+int(math.Log2(max(1.0, float64(bits)/50.0))), 1, maxTok)
		summary = fmt.Sprintf("%s · %d Bits", user, bits)
		if kind == "bits_badge_tier" {
			summary = fmt.Sprintf("%s · %d Bits Badge", user, bits)
		}
		tokens = makeTokens(evID, plat, kind, "twitch_bit", color, accent, "twitch_bit", summary, 18, 1.0, tokCount)

	case "super_chat", "super_sticker":
		if !cfg.EnableSuperChats {
			return nil, false
		}
		if amount < cfg.MinAmount {
			return nil, false
		}
		color, accent := superChatColors(amount)
		tokCount := clampInt(1+int(math.Log2(max(1.0, amount/2.0))), 1, maxTok)
		cur := strings.TrimSpace(ev.GetCurrency())
		if cur == "" {
			cur = "$"
		}
		if kind == "super_sticker" {
			summary = fmt.Sprintf("%s · Sticker %s%.2f", user, cur, amount)
		} else {
			summary = fmt.Sprintf("%s · Super Chat %s%.2f", user, cur, amount)
		}
		shape := "circle"
		glyph := "coin"
		if kind == "super_sticker" {
			shape = "hex"
			glyph = "yt_gift"
		}
		tokens = makeTokens(evID, plat, kind, shape, color, accent, glyph, summary, 21, 1.35, tokCount)
		if kind == "super_sticker" {
			attachTokenMedia(tokens, firstEventImageURL(ev), "")
		}

	case "gift":
		if !cfg.EnableGifts {
			return nil, false
		}
		if amount > 0 && amount < cfg.MinAmount {
			return nil, false
		}
		n := max(1, count)
		tokCount := n
		if strings.EqualFold(plat, "kick") && strings.EqualFold(strings.TrimSpace(ev.GetCurrency()), "kicks") && amount > 0 {
			tokCount = clampInt(1+int(math.Log2(max(1.0, amount/50.0))), 1, maxTok)
		} else if amount >= 50 {
			tokCount = max(tokCount, 1+int(math.Log2(max(1.0, amount/25.0))))
		}
		tokCount = clampInt(tokCount, 1, maxTok)
		item := strings.TrimSpace(ev.GetItemName())
		if item == "" {
			item = strings.TrimSpace(ev.GetRewardTitle())
		}
		if item == "" {
			item = "Gift"
		}
		color, accent := giftColors(plat, item)
		glyph := "gift"
		shape := "hex"
		switch plat {
		case "kick":
			shape = "kick_coin"
			glyph = "kick_coin"
			color = "#d97706"
			accent = "#53fc18"
		case "youtube":
			shape = "hex"
			glyph = "yt_gift"
		default:
			if strings.Contains(strings.ToLower(item), "rose") {
				glyph = "rose"
				shape = "circle"
			}
		}
		isKicks := plat == "kick" && strings.EqualFold(strings.TrimSpace(ev.GetCurrency()), "kicks")
		switch {
		case n > 1 && !isKicks:
			summary = fmt.Sprintf("%s · %dx %s", user, n, item)
		case isKicks && amount > 0:
			summary = fmt.Sprintf("%s · %.0f Kicks (%s)", user, amount, item)
		default:
			summary = user + " · " + item
		}
		tokens = makeTokens(evID, plat, kind, shape, color, accent, glyph, summary, 18.5, 1.0, tokCount)
		attachTokenMedia(tokens, firstEventImageURL(ev), "")

	case "charity_donation":
		if !cfg.EnableCharity {
			return nil, false
		}
		if amount < cfg.MinAmount {
			return nil, false
		}
		tokCount := clampInt(1+int(math.Log2(max(1.0, amount/5.0))), 1, maxTok)
		cur := strings.TrimSpace(ev.GetCurrency())
		if cur == "" {
			cur = "$"
		}
		summary = fmt.Sprintf("%s · Charity %s%.2f", user, cur, amount)
		tokens = makeTokens(evID, plat, kind, "heart", "#f43f5e", "#fda4af", "heart", summary, 20, 1.2, tokCount)

	case "raid":
		if !cfg.EnableRaids {
			return nil, false
		}
		viewers := max(1, count)
		tokCount := clampInt(1+int(math.Log2(float64(viewers))), 1, maxTok)
		summary = fmt.Sprintf("%s · Raid (%d)", user, viewers)
		tokens = makeTokens(evID, plat, kind, "shield", "#f59e0b", "#fef08a", "shield", summary, 20, 1.4, tokCount)

	case "redemption":
		if !cfg.EnableRedemptions {
			return nil, false
		}
		reward := strings.TrimSpace(ev.GetRewardTitle())
		if reward == "" {
			reward = "Channel Reward"
		}
		summary = user + " · " + reward
		tokens = makeTokens(evID, plat, kind, "circle", "#06b6d4", "#cffafe", "bolt", summary, 18, 1.05, 1)

	case "follow":
		if !cfg.EnableFollows {
			return nil, false
		}
		summary = user + " · Followed!"
		tokens = makeTokens(evID, plat, kind, "circle", "#0284c7", "#e0f2fe", "follow", summary, 17, 0.85, 1)
		attachTokenUser(tokens, ev)

	case "watch_streak":
		if !cfg.EnableWatchStreaks {
			return nil, false
		}
		n := max(1, count)
		summary = fmt.Sprintf("%s · %d-Stream Streak", user, n)
		tokens = makeTokens(evID, plat, kind, "circle", "#fb923c", "#fed7aa", "flame", summary, 18, 0.95, 1)

	case "share":
		if !cfg.EnableShares {
			return nil, false
		}
		summary = user + " · Shared!"
		tokens = makeTokens(evID, plat, kind, "hex", "#a78bfa", "#ddd6fe", "star", summary, 15, 0.8, 1)

	case "like":
		if cfg.LikeMode != LikeModeTokens {
			return nil, false
		}
		n := max(1, count)
		tokCount := clampInt(1+int(math.Log2(float64(n))), 1, min(6, maxTok))
		color, accent := "#ff2c55", "#25f4ee"
		if plat != "tiktok" {
			color, accent = "#fb7185", "#fecdd3"
		}
		summary = fmt.Sprintf("%s · %d Likes", user, n)
		tokens = makeTokens(evID, plat, kind, "heart", color, accent, "heart", summary, 14, 0.72, tokCount)

	default:
		return nil, false
	}

	return &RecordedDrop{
		EventID:     evID,
		TimestampMs: tsMs,
		Platform:    plat,
		Kind:        kind,
		User:        user,
		UserName:    strings.TrimSpace(ev.GetUserName()),
		Channel:     strings.TrimSpace(ev.GetChannel()),
		Summary:     summary,
		Tokens:      tokens,
	}, true
}

func platformSubColors(plat string) (color, accent string) {
	switch plat {
	case "twitch":
		return "#9146ff", "#ffffff"
	case "youtube":
		return "#ff0033", "#ffffff"
	case "kick":
		return "#53fc18", "#052e16"
	case "tiktok":
		return "#0f172a", "#25f4ee"
	default:
		return "#38bdf8", "#e0f2fe"
	}
}

func bitTierColors(bits int) (color, accent string) {
	switch {
	case bits >= 10000:
		return "#ef4444", "#fecaca"
	case bits >= 5000:
		return "#3b82f6", "#bfdbfe"
	case bits >= 1000:
		return "#14b8a6", "#99f6e4"
	case bits >= 100:
		return "#a855f7", "#e9d5ff"
	default:
		return "#94a3b8", "#f1f5f9"
	}
}

func superChatColors(amount float64) (color, accent string) {
	switch {
	case amount >= 100:
		return "#ef4444", "#fecaca"
	case amount >= 50:
		return "#ec4899", "#fbcfe8"
	case amount >= 20:
		return "#f97316", "#fed7aa"
	case amount >= 10:
		return "#eab308", "#fef08a"
	case amount >= 5:
		return "#10b981", "#a7f3d0"
	case amount >= 2:
		return "#06b6d4", "#a5f3fc"
	default:
		return "#3b82f6", "#bfdbfe"
	}
}

func giftColors(plat, item string) (color, accent string) {
	if strings.Contains(strings.ToLower(item), "rose") {
		return "#f43f5e", "#fda4af"
	}
	switch plat {
	case "tiktok":
		return "#ff2c55", "#25f4ee"
	case "kick":
		return "#53fc18", "#dcfce7"
	default:
		return "#f59e0b", "#fef08a"
	}
}

// BuildTestDrop constructs a synthetic drop for the UI test bench or bot actions.
func BuildTestDrop(platform, kind string, amount float64, seq uint64, cfg Config) *RecordedDrop {
	plat := normPlatform(platform)
	k := normKind(kind)
	if k == "" {
		k = "sub"
	}
	ev := &pluginv1.StreamEvent{
		Id:              fmt.Sprintf("test_%d_%s_%s", seq, plat, k),
		Platform:        plat,
		Kind:            k,
		TimestampUnixMs: time.Now().UnixMilli(),
		DisplayName:     "TestViewer",
		Amount:          amount,
		Currency:        "$",
		Count:           1,
	}
	switch k {
	case "gift_sub":
		ev.Count = int32(max(1, int(math.Round(amount))))
		if amount <= 0 {
			ev.Count = 5
		}
	case "cheer":
		if ev.Amount <= 0 {
			ev.Amount = 500
		}
	case "super_chat", "super_sticker", "charity_donation":
		if ev.Amount <= 0 {
			ev.Amount = 10
		}
	case "gift":
		ev.ItemName = "Rose"
		if plat == "tiktok" && ev.Amount >= 10 {
			ev.ItemName = "Galaxy"
		}
		ev.Count = int32(max(1, int(math.Round(max(1, amount)))))
		if amount > 5 {
			ev.Count = 3
		}
	case "raid":
		ev.Count = int32(max(1, int(math.Round(amount))))
		if amount <= 0 {
			ev.Count = 42
		}
	case "redemption":
		ev.RewardTitle = "Hydrate!"
	case "resub":
		ev.Months = 12
	case "watch_streak":
		ev.Count = 7
	case "like":
		ev.Count = int32(max(1, int(math.Round(amount))))
		if amount <= 0 {
			ev.Count = 15
		}
	}

	// For explicit test drops, temporarily enable the selected event kind so users can always preview it.
	testCfg := cfg
	testCfg.MinAmount = 0
	testCfg.EnableSubs = true
	testCfg.EnableGiftSubs = true
	testCfg.EnableCheers = true
	testCfg.EnableSuperChats = true
	testCfg.EnableGifts = true
	testCfg.EnableCharity = true
	testCfg.EnableRaids = true
	testCfg.EnableRedemptions = true
	testCfg.EnableFollows = true
	testCfg.EnableWatchStreaks = true
	testCfg.EnableShares = true
	if k == "like" {
		testCfg.LikeMode = LikeModeTokens
	}
	drop, ok := EventToDrop(ev, testCfg)
	if !ok {
		return nil
	}
	return drop
}

// BuildMixedBurst generates 12 multi-platform test drops to stress-test physics and rim spilling.
func BuildMixedBurst(seq uint64, cfg Config) []RecordedDrop {
	specs := []struct {
		plat     string
		kind     string
		user     string
		amount   float64
		count    int
		currency string
		item     string
		tier     string
		reward   string
	}{
		{"twitch", "sub", "PixelFox", 0, 1, "$", "", "1", ""},
		{"twitch", "cheer", "ByteWizard", 500, 1, "$", "", "", ""},
		{"twitch", "gift_sub", "LunaLive", 0, 3, "$", "", "1", ""},
		{"youtube", "sub", "ChordLab", 0, 1, "$", "", "1", ""},
		{"youtube", "super_chat", "SynthWave", 20, 1, "$", "", "", ""},
		{"youtube", "gift", "CoffeeDev", 50, 1, "jewels", "Jewel Crown", "", ""},
		{"kick", "sub", "TurboKai", 0, 1, "$", "", "1", ""},
		{"kick", "gift", "NeonRush", 250, 250, "kicks", "Sub Bomb", "", "Sub Bomb"},
		{"tiktok", "sub", "SparkJoy", 0, 1, "$", "", "1", ""},
		{"tiktok", "gift", "MochiChan", 10, 3, "$", "Rose", "", ""},
		{"twitch", "raid", "RetroAce", 0, 28, "$", "", "", ""},
		{"tiktok", "follow", "StarDust", 0, 1, "$", "", "", ""},
	}

	testCfg := cfg
	testCfg.MinAmount = 0
	testCfg.EnableSubs = true
	testCfg.EnableGiftSubs = true
	testCfg.EnableCheers = true
	testCfg.EnableSuperChats = true
	testCfg.EnableGifts = true
	testCfg.EnableCharity = true
	testCfg.EnableRaids = true
	testCfg.EnableRedemptions = true
	testCfg.EnableFollows = true
	testCfg.EnableWatchStreaks = true
	testCfg.EnableShares = true

	now := time.Now().UnixMilli()
	out := make([]RecordedDrop, 0, len(specs))
	for i, sp := range specs {
		ev := &pluginv1.StreamEvent{
			Id:              fmt.Sprintf("burst_%d_%d", seq, i),
			Platform:        sp.plat,
			Kind:            sp.kind,
			TimestampUnixMs: now + int64(i),
			DisplayName:     sp.user,
			Amount:          sp.amount,
			Count:           int32(sp.count),
			Currency:        sp.currency,
			ItemName:        sp.item,
			SubTier:         sp.tier,
			RewardTitle:     sp.reward,
		}
		if d, ok := EventToDrop(ev, testCfg); ok {
			out = append(out, *d)
		}
	}
	return out
}

// backfillActiveSessionFromEventLog queries TownCrier's event log for paid/stream events in the active session.
// Fails gracefully returning (0, nil) on older TownCrier hosts without eventlog.v1.
func backfillActiveSessionFromEventLog(host *pluginsdk.Host, cfg Config) (int64, []RecordedDrop) {
	if host == nil || !host.HasCapability("eventlog.v1") {
		return 0, nil
	}
	sessResp, err := host.ListSessions(10)
	if err != nil || sessResp == nil {
		return 0, nil
	}
	var activeID int64
	for _, s := range sessResp.GetSessions() {
		if s != nil && s.GetId() > 0 && s.GetEndedAtUnixMs() == 0 {
			activeID = s.GetId()
			break
		}
	}
	if activeID == 0 {
		return 0, nil
	}
	return activeID, querySessionDropsFromEventLog(host, activeID, cfg)
}

// fetchLastStreamFromEventLog finds the most recent previous stream session in TownCrier's event log
// that contains at least one matching drop event. Fails gracefully returning (0, nil) without eventlog.v1.
func fetchLastStreamFromEventLog(host *pluginsdk.Host, activeSessionID int64, cfg Config) (int64, []RecordedDrop) {
	if host == nil || !host.HasCapability("eventlog.v1") {
		return 0, nil
	}
	sessResp, err := host.ListSessions(15)
	if err != nil || sessResp == nil {
		return 0, nil
	}
	sessions := sessResp.GetSessions()
	// First pass: prefer the newest ended session that differs from activeSessionID and has drops.
	for _, s := range sessions {
		if s == nil || s.GetId() <= 0 || s.GetId() == activeSessionID || s.GetEndedAtUnixMs() <= 0 {
			continue
		}
		if drops := querySessionDropsFromEventLog(host, s.GetId(), cfg); len(drops) > 0 {
			return s.GetId(), drops
		}
	}
	// Fallback pass: any other session ID with drops.
	for _, s := range sessions {
		if s == nil || s.GetId() <= 0 || s.GetId() == activeSessionID {
			continue
		}
		if drops := querySessionDropsFromEventLog(host, s.GetId(), cfg); len(drops) > 0 {
			return s.GetId(), drops
		}
	}
	return 0, nil
}

func querySessionDropsFromEventLog(host *pluginsdk.Host, sessionID int64, cfg Config) []RecordedDrop {
	var drops []RecordedDrop
	seen := make(map[string]struct{})
	const pageSize uint32 = 500
	var offset uint32
	for {
		resp, qErr := host.QueryEventLogs(&pluginv1.QueryEventLogsRequest{
			SessionId: sessionID,
			Limit:     pageSize,
			Offset:    offset,
		})
		if qErr != nil || resp == nil {
			break
		}
		entries := resp.GetEntries()
		for _, e := range entries {
			if e == nil || !e.GetIsPaidOrEvent() {
				continue
			}
			id := strings.TrimSpace(e.GetId())
			if id == "" {
				continue
			}
			if _, dup := seen[id]; dup {
				continue
			}
			kind := normKind(e.GetKind())
			if kind == "message" || kind == "like" || kind == "" {
				continue
			}
			spans := e.GetEmoteSpans()
			itemName := ""
			if kind == "gift" {
				for _, sp := range spans {
					if sp != nil && strings.TrimSpace(sp.GetName()) != "" {
						itemName = strings.TrimSpace(sp.GetName())
						break
					}
				}
			}
			currency := ""
			if strings.EqualFold(e.GetPlatform(), "kick") && kind == "gift" && strings.Contains(strings.ToLower(e.GetRawText()), "kick") {
				currency = "kicks"
			}
			ev := &pluginv1.StreamEvent{
				Id:              id,
				Platform:        e.GetPlatform(),
				Channel:         e.GetChannel(),
				Kind:            kind,
				TimestampUnixMs: e.GetCreatedAtUnixMs(),
				UserId:          e.GetUserId(),
				UserName:        e.GetUserName(),
				DisplayName:     e.GetDisplayName(),
				Text:            e.GetRawText(),
				EmoteSpans:      spans,
				ItemName:        itemName,
				Currency:        currency,
				StreamSessionId: sessionID,
				Amount:          parseAmountHint(e.GetRawText()),
				Count:           1,
			}
			if d, ok := EventToDrop(ev, cfg); ok {
				seen[id] = struct{}{}
				drops = append(drops, *d)
				if len(drops) >= maxSessionDrops {
					return drops
				}
			}
		}
		if !resp.GetHasMore() || len(entries) == 0 {
			break
		}
		next := resp.GetNextOffset()
		if next <= offset {
			break
		}
		offset = next
	}
	return drops
}

func fetchEventLogImageMap(host *pluginsdk.Host, sessionID int64) map[string]string {
	if host == nil || sessionID <= 0 || !host.HasCapability("eventlog.v1") {
		return nil
	}
	var out map[string]string
	const pageSize uint32 = 500
	var offset uint32
	for {
		resp, qErr := host.QueryEventLogs(&pluginv1.QueryEventLogsRequest{
			SessionId: sessionID,
			Limit:     pageSize,
			Offset:    offset,
		})
		if qErr != nil || resp == nil {
			break
		}
		entries := resp.GetEntries()
		for _, e := range entries {
			if e == nil || !e.GetIsPaidOrEvent() {
				continue
			}
			id := strings.TrimSpace(e.GetId())
			if id == "" {
				continue
			}
			if imgURL := firstSpanImageURL(e.GetEmoteSpans()); imgURL != "" {
				if out == nil {
					out = make(map[string]string)
				}
				out[id] = imgURL
			}
		}
		if !resp.GetHasMore() || len(entries) == 0 {
			break
		}
		next := resp.GetNextOffset()
		if next <= offset {
			break
		}
		offset = next
	}
	return out
}

func dropsNeedMediaEnrichment(drops []RecordedDrop) bool {
	for _, d := range drops {
		k := normKind(d.Kind)
		if k != "gift" && k != "super_sticker" {
			continue
		}
		for _, tok := range d.Tokens {
			if strings.TrimSpace(tok.ImageURL) == "" {
				return true
			}
		}
	}
	return false
}

// upgradeRecordedDrops migrates legacy pre-v0.1.3 KV tokens in-place to the new platform/bit/penny/follow
// artwork and fills missing gift/super_sticker ImageURLs from Event Log EmoteSpans.
func upgradeRecordedDrops(drops []RecordedDrop, imgByID map[string]string) bool {
	changed := false
	for i := range drops {
		d := &drops[i]
		kind := normKind(d.Kind)
		plat := normPlatform(d.Platform)
		imgURL := ""
		if imgByID != nil && (kind == "gift" || kind == "super_sticker") {
			imgURL = imgByID[strings.TrimSpace(d.EventID)]
		}
		for j := range d.Tokens {
			tok := &d.Tokens[j]
			tKind := normKind(tok.Kind)
			if tKind == "" {
				tKind = kind
			}
			tPlat := normPlatform(tok.Platform)
			if tPlat == "custom" && plat != "custom" {
				tPlat = plat
			}
			if imgURL != "" && strings.TrimSpace(tok.ImageURL) == "" {
				tok.ImageURL = imgURL
				changed = true
			}
			switch tKind {
			case "sub", "resub", "sub_upgrade", "gift_sub", "gift_redemption", "follow":
				if strings.TrimSpace(tok.UserName) == "" && strings.TrimSpace(d.UserName) != "" {
					tok.UserName = strings.TrimSpace(d.UserName)
					changed = true
				}
				if strings.TrimSpace(tok.Channel) == "" && strings.TrimSpace(d.Channel) != "" {
					tok.Channel = strings.TrimSpace(d.Channel)
					changed = true
				}
			}
			switch tKind {
			case "sub", "resub", "sub_upgrade":
				wantGlyph := platformGlyph(tPlat)
				wantColor, wantAccent := platformSubColors(tPlat)
				if tok.Glyph == "" || tok.Glyph == "star" || tok.Glyph == "crown" || tok.Shape == "star" {
					tok.Shape = "circle"
					tok.Glyph = wantGlyph
					tok.Color = wantColor
					if tok.Accent != "#facc15" && tok.Accent != "#e2e8f0" {
						tok.Accent = wantAccent
					}
					changed = true
				}
			case "gift_sub", "gift_redemption":
				wantGlyph := platformGlyph(tPlat)
				wantColor, wantAccent := platformSubColors(tPlat)
				if tok.Glyph == "" || tok.Glyph == "gift" || tok.Badge == "" {
					tok.Shape = "box"
					tok.Glyph = wantGlyph
					tok.Color = wantColor
					tok.Accent = wantAccent
					tok.Badge = "gift"
					changed = true
				}
			case "follow":
				if tok.Glyph != "follow" || tok.Shape != "circle" {
					tok.Shape = "circle"
					tok.Glyph = "follow"
					tok.Color = "#0284c7"
					tok.Accent = "#e0f2fe"
					changed = true
				}
			case "cheer", "bits_badge_tier":
				if tok.Shape != "twitch_bit" || tok.Glyph != "twitch_bit" {
					tok.Shape = "twitch_bit"
					tok.Glyph = "twitch_bit"
					changed = true
				}
			case "super_sticker":
				if tok.Glyph == "" || tok.Glyph == "star" {
					tok.Shape = "hex"
					tok.Glyph = "yt_gift"
					changed = true
				}
			case "gift":
				switch tPlat {
				case "kick":
					if tok.Shape != "kick_coin" || tok.Glyph != "kick_coin" {
						tok.Shape = "kick_coin"
						tok.Glyph = "kick_coin"
						tok.Color = "#d97706"
						tok.Accent = "#53fc18"
						changed = true
					}
				case "youtube":
					if tok.Glyph == "" || tok.Glyph == "gift" {
						tok.Shape = "hex"
						tok.Glyph = "yt_gift"
						changed = true
					}
				}
			}
		}
	}
	return changed
}

func parseAmountHint(text string) float64 {
	// Best-effort numeric extraction for V1 backfill (no EventLogEntry.amount field yet).
	for field := range strings.FieldsSeq(text) {
		trimmed := strings.Trim(field, "$€£,!?.()")
		if trimmed == "" {
			continue
		}
		if v, err := strconv.ParseFloat(trimmed, 64); err == nil && v > 0 {
			return v
		}
	}
	return 0
}
