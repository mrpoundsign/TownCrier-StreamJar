package plugin

import (
	"encoding/base64"
	"encoding/json"
	"net"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/mrpoundsign/TownCrier/pkg/pluginsdk"
	"github.com/mrpoundsign/TownCrier/pkg/pluginv1"
)

type mockOverlayEvent struct {
	name    string
	payload map[string]any
}

type mockHostHarness struct {
	t      *testing.T
	conn   net.Conn
	done   chan struct{}
	nextID uint64

	mu        sync.Mutex
	kv        map[string][]byte
	settings  *pluginv1.SettingsMap
	broadcast []mockOverlayEvent
	uiPushes  []*pluginv1.UISnapshot
	sessions  []*pluginv1.StreamSessionInfo
	logs      []*pluginv1.EventLogEntry
	replies   map[uint64]chan *pluginv1.PluginEnvelope
}

func newMockHostHarness(t *testing.T, p pluginsdk.Plugin, seedKV map[string][]byte) *mockHostHarness {
	t.Helper()
	serverConn, clientConn := net.Pipe()
	h := &mockHostHarness{
		t:       t,
		conn:    serverConn,
		done:    make(chan struct{}),
		kv:      make(map[string][]byte),
		replies: make(map[uint64]chan *pluginv1.PluginEnvelope),
	}
	for k, v := range seedKV {
		h.kv[k] = append([]byte(nil), v...)
	}

	go func() {
		defer close(h.done)
		_ = pluginsdk.ServeConn(clientConn, p)
	}()

	go h.readLoop()
	t.Cleanup(func() {
		_ = serverConn.Close()
		<-h.done
	})
	return h
}

func (h *mockHostHarness) readLoop() {
	for {
		var env pluginv1.PluginEnvelope
		if err := pluginsdk.ReadFrame(h.conn, &env); err != nil {
			return
		}
		if resp := h.handleHostCall(&env); resp != nil {
			_ = pluginsdk.WriteFrame(h.conn, &pluginv1.HostEnvelope{
				RequestId: env.GetRequestId(),
				Payload:   &pluginv1.HostEnvelope_HostCallResponse{HostCallResponse: resp},
			})
			continue
		}
		h.mu.Lock()
		ch := h.replies[env.GetRequestId()]
		delete(h.replies, env.GetRequestId())
		h.mu.Unlock()
		if ch != nil {
			ch <- &env
		}
	}
}

func (h *mockHostHarness) handleHostCall(env *pluginv1.PluginEnvelope) *pluginv1.HostCallResponse {
	switch p := env.Payload.(type) {
	case *pluginv1.PluginEnvelope_GetGlobalSettings:
		h.mu.Lock()
		gs := h.settings
		h.mu.Unlock()
		return &pluginv1.HostCallResponse{
			Ok:     true,
			Result: &pluginv1.HostCallResponse_GlobalSettings{GlobalSettings: &pluginv1.GetGlobalSettingsResponse{Settings: gs}},
		}
	case *pluginv1.PluginEnvelope_SaveGlobalSettings:
		h.mu.Lock()
		h.settings = p.SaveGlobalSettings.GetSettings()
		h.mu.Unlock()
		return &pluginv1.HostCallResponse{Ok: true}
	case *pluginv1.PluginEnvelope_KvGet:
		h.mu.Lock()
		val, found := h.kv[p.KvGet.GetKey()]
		h.mu.Unlock()
		return &pluginv1.HostCallResponse{
			Ok:     true,
			Result: &pluginv1.HostCallResponse_KvGet{KvGet: &pluginv1.KVGetResponse{Found: found, Value: val}},
		}
	case *pluginv1.PluginEnvelope_KvSet:
		h.mu.Lock()
		h.kv[p.KvSet.GetKey()] = append([]byte(nil), p.KvSet.GetValue()...)
		h.mu.Unlock()
		return &pluginv1.HostCallResponse{Ok: true}
	case *pluginv1.PluginEnvelope_OverlayBroadcast:
		var parsed map[string]any
		_ = json.Unmarshal([]byte(p.OverlayBroadcast.GetJsonPayload()), &parsed)
		h.mu.Lock()
		h.broadcast = append(h.broadcast, mockOverlayEvent{
			name:    p.OverlayBroadcast.GetEventName(),
			payload: parsed,
		})
		h.mu.Unlock()
		return &pluginv1.HostCallResponse{Ok: true}
	case *pluginv1.PluginEnvelope_PushUiSnapshot:
		h.mu.Lock()
		h.uiPushes = append(h.uiPushes, p.PushUiSnapshot)
		h.mu.Unlock()
		return &pluginv1.HostCallResponse{Ok: true}
	case *pluginv1.PluginEnvelope_ListSessions:
		h.mu.Lock()
		ss := append([]*pluginv1.StreamSessionInfo(nil), h.sessions...)
		h.mu.Unlock()
		return &pluginv1.HostCallResponse{
			Ok:     true,
			Result: &pluginv1.HostCallResponse_ListSessions{ListSessions: &pluginv1.ListSessionsResponse{Sessions: ss}},
		}
	case *pluginv1.PluginEnvelope_QueryEventLogs:
		wantSID := p.QueryEventLogs.GetSessionId()
		h.mu.Lock()
		var entries []*pluginv1.EventLogEntry
		for _, e := range h.logs {
			if wantSID == 0 || e.GetSessionId() == wantSID {
				entries = append(entries, e)
			}
		}
		h.mu.Unlock()
		return &pluginv1.HostCallResponse{
			Ok:     true,
			Result: &pluginv1.HostCallResponse_QueryEventLogs{QueryEventLogs: &pluginv1.QueryEventLogsResponse{Entries: entries, TotalCount: int32(len(entries))}},
		}
	default:
		return nil
	}
}

func (h *mockHostHarness) send(env *pluginv1.HostEnvelope) *pluginv1.PluginEnvelope {
	h.t.Helper()
	h.mu.Lock()
	h.nextID++
	id := h.nextID
	ch := make(chan *pluginv1.PluginEnvelope, 1)
	h.replies[id] = ch
	h.mu.Unlock()

	env.RequestId = id
	require.NoError(h.t, pluginsdk.WriteFrame(h.conn, env))

	select {
	case resp := <-ch:
		return resp
	case <-time.After(5 * time.Second):
		h.t.Fatalf("timed out waiting for plugin response to request %d", id)
		return nil
	}
}

func (h *mockHostHarness) eventsByName(name string) []mockOverlayEvent {
	h.mu.Lock()
	defer h.mu.Unlock()
	var out []mockOverlayEvent
	for _, e := range h.broadcast {
		if e.name == name {
			out = append(out, e)
		}
	}
	return out
}

func TestManifestAndCapabilities(t *testing.T) {
	p := New()
	man := p.Manifest()
	require.Equal(t, PluginUUID, man.GetUuid())
	require.NotEmpty(t, man.GetIconSvg())
	require.Contains(t, man.GetRequiredCapabilities(), "overlay.routes.v1")
	require.Contains(t, man.GetRequiredCapabilities(), "overlay.widgets.v1")
	require.Contains(t, man.GetRequiredCapabilities(), "kv.v1")
	require.Contains(t, man.GetRequiredCapabilities(), "bot.actions.v1")
	require.NotContains(t, man.GetRequiredCapabilities(), "eventlog.v1")
	require.Contains(t, man.GetOptionalCapabilities(), "eventlog.v1")
	require.Contains(t, man.GetOptionalCapabilities(), "overlay.widgets.v2")
	require.Contains(t, man.GetOptionalCapabilities(), "capabilities.optional.v1")
	require.NotContains(t, man.GetRequiredCapabilities(), "ui.v1")
	require.False(t, man.GetPermissions().GetUiViews())
	require.Empty(t, man.GetViews())
	require.Equal(t, uint32(7), man.GetApiVersion().GetMinHostMinor())
	require.Equal(t, "0.5.0-beta2", man.GetMinTowncrierVersion())
	require.Contains(t, man.GetSubscribedEvents(), "like")
	require.Contains(t, man.GetSubscribedEvents(), "stream_online")

	require.Len(t, man.GetOverlayWidgets(), 1)
	w := man.GetOverlayWidgets()[0]
	require.Equal(t, "streamjar", w.GetId())
	styleFields := make(map[string]*pluginv1.SettingField, len(w.GetStyleSchema()))
	for _, f := range w.GetStyleSchema() {
		styleFields[f.GetKey()] = f
	}
	for _, wantKey := range []string{"btn_mixed_burst", "btn_drop_gift_sub", "btn_drop_cheer", "btn_drop_superchat", "btn_fizz_bubbles", "btn_redrop_session", "btn_shake_jar", "btn_empty_jar", "btn_reset_physics", "cup_id", "gravity", "bounciness_pct", "token_scale_pct", "drop_height", "drop_impact_mass", "drop_shake_pct", "like_mode", "overlay_url", "custom_helper_url", "custom_back_image", "custom_front_image"} {
		require.Contains(t, styleFields, wantKey, "expected StyleSchema key %q", wantKey)
	}
	require.NotContains(t, styleFields, "quick_action")
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BUTTON, styleFields["btn_redrop_session"].GetType())
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_INFO, styleFields["overlay_url"].GetType())
	require.True(t, styleFields["overlay_url"].GetDefaultValue().GetInfoVal().GetCopyable())
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_LINK, styleFields["custom_helper_url"].GetType())
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_FILE, styleFields["custom_back_image"].GetType())
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_FILE, styleFields["custom_front_image"].GetType())
	require.Equal(t, "×", styleFields["gravity"].GetUnit())
	require.InDelta(t, 0.05, styleFields["gravity"].GetStep(), 0.0001)
	require.Equal(t, "%", styleFields["bounciness_pct"].GetUnit())
	require.Equal(t, "px", styleFields["drop_height"].GetUnit())
	require.Equal(t, "ms", styleFields["redrop_pace_ms"].GetUnit())
	for _, f := range man.GetGlobalSettingsSchema() {
		require.NotEqual(t, "btn_clear_history", f.GetKey())
		require.NotEqual(t, "btn_replay_last", f.GetKey())
	}
	require.Len(t, man.GetActions(), 6)
}

func TestBuiltInCupsAndOverlayAssets(t *testing.T) {
	p := New()
	cups := BuiltInCups()
	require.Len(t, cups, 8)

	wantIDs := []string{"mason_jar", "shot_glass", "whiskey", "wine_glass", "beer_stein", "martini", "coffee_mug", "fishbowl"}
	for _, id := range wantIDs {
		found := false
		for _, c := range cups {
			if c.ID != id {
				continue
			}
			found = true
			require.GreaterOrEqual(t, len(c.Walls), 4, "cup %s must have >= 4 wall points", id)
			require.Greater(t, c.DropXMax, c.DropXMin, "cup %s drop zone", id)
			for _, pt := range c.Walls {
				require.GreaterOrEqual(t, pt.X, 0.0)
				require.LessOrEqual(t, pt.X, StageWidth)
				require.GreaterOrEqual(t, pt.Y, 0.0)
				require.LessOrEqual(t, pt.Y, StageHeight)
			}

			ctBack, bodyBack, okBack, err := p.GetOverlayAsset("cups/" + id + "-back.svg")
			require.NoError(t, err)
			require.True(t, okBack)
			require.Contains(t, ctBack, "image/svg+xml")
			require.NotContains(t, string(bodyBack), "{{TINT}}")
			require.Contains(t, string(bodyBack), "<svg")

			ctFront, bodyFront, okFront, err := p.GetOverlayAsset("cups/" + id + "-front.svg")
			require.NoError(t, err)
			require.True(t, okFront)
			require.Contains(t, ctFront, "image/svg+xml")
			require.NotContains(t, string(bodyFront), "{{TINT}}")
		}
		require.True(t, found, "missing cup %s", id)
	}

	for _, asset := range []struct {
		path string
		mime string
	}{
		{"", "text/html"},
		{"index.html", "text/html"},
		{"jar.js", "application/javascript"},
		{"vendor/matter.min.js", "application/javascript"},
		{"custom-cup-helper.html", "text/html"},
	} {
		ct, body, ok, err := p.GetOverlayAsset(asset.path)
		require.NoError(t, err)
		require.True(t, ok, "expected asset %q", asset.path)
		require.Contains(t, ct, asset.mime)
		require.NotEmpty(t, body)
	}

	_, _, ok, err := p.GetOverlayAsset("does-not-exist.svg")
	require.NoError(t, err)
	require.False(t, ok)

	_, idxBody, idxOK, idxErr := p.GetOverlayAsset("index.html")
	require.NoError(t, idxErr)
	require.True(t, idxOK)
	idxHTML := string(idxBody)
	require.NotContains(t, idxHTML, `src="vendor/matter.min.js"`)
	require.NotContains(t, idxHTML, `src="jar.js"`)
	require.Contains(t, idxHTML, "/plugins/com.github.mrpoundsign.streamjar/overlay/")
	require.Contains(t, idxHTML, "vendor/matter.min.js")
	require.Contains(t, idxHTML, "jar.js")
	require.Contains(t, idxHTML, "token=")
}

func TestSanitizeCustomImage(t *testing.T) {
	dirty := `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><foreignObject>bad</foreignObject><rect onclick="evil()" width="10" height="10"/><a href="javascript:alert(1)">x</a></svg>`
	kind, ct, body, _, err := SanitizeCustomImage(dirty)
	require.NoError(t, err)
	require.Equal(t, "svg", kind)
	require.Contains(t, ct, "image/svg+xml")
	out := string(body)
	require.NotContains(t, strings.ToLower(out), "<script")
	require.NotContains(t, strings.ToLower(out), "foreignobject")
	require.NotContains(t, strings.ToLower(out), "onclick")
	require.NotContains(t, strings.ToLower(out), "javascript:")

	// Valid tiny PNG data URI
	pngBytes := []byte{0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a}
	dataURI := "data:image/png;base64," + base64.StdEncoding.EncodeToString(pngBytes)
	kind, ct, body, _, err = SanitizeCustomImage(dataURI)
	require.NoError(t, err)
	require.Equal(t, "data", kind)
	require.Equal(t, "image/png", ct)
	require.Equal(t, pngBytes, body)

	// Valid HTTPS URL
	kind, _, _, extURL, err := SanitizeCustomImage("https://example.com/cup.png")
	require.NoError(t, err)
	require.Equal(t, "url", kind)
	require.Equal(t, "https://example.com/cup.png", extURL)

	// Valid host-managed plugin media URL
	hostMediaURL := "/plugins/" + PluginUUID + "/media/streamjar/custom_back_image?v=abcd1234"
	kind, _, _, extURL, err = SanitizeCustomImage(hostMediaURL)
	require.NoError(t, err)
	require.Equal(t, "url", kind)
	require.Equal(t, hostMediaURL, extURL)

	// Reject traversal or wrong-plugin media URL
	_, _, _, _, err = SanitizeCustomImage("/plugins/" + PluginUUID + "/media/../secret")
	require.Error(t, err)
	_, _, _, _, err = SanitizeCustomImage("/plugins/com.example.other/media/jar/cup")
	require.Error(t, err)

	// Reject bad schemes and oversized input
	_, _, _, _, err = SanitizeCustomImage("file:///etc/passwd")
	require.Error(t, err)
	_, _, _, _, err = SanitizeCustomImage("javascript:alert(1)")
	require.Error(t, err)
	_, _, _, _, err = SanitizeCustomImage("data:text/html;base64,PGgxPkhpPC9oMT4=")
	require.Error(t, err)
	_, _, _, _, err = SanitizeCustomImage("<svg>" + strings.Repeat("a", maxCustomImageBytes) + "</svg>")
	require.Error(t, err)
}

func TestEventMappingAndTikTokLikeModes(t *testing.T) {
	cfg := DefaultConfig()
	cfg.MaxTokensPerEvent = 10

	// Twitch T3 resub uses Twitch platform icon
	d, ok := EventToDrop(&pluginv1.StreamEvent{Id: "e1", Platform: "twitch", Kind: "resub", DisplayName: "Alice", SubTier: "3000", Months: 14}, cfg)
	require.True(t, ok)
	require.Len(t, d.Tokens, 3)
	require.Equal(t, "platform_twitch", d.Tokens[0].Glyph)
	require.Equal(t, "circle", d.Tokens[0].Shape)
	require.Equal(t, "#facc15", d.Tokens[0].Accent)

	// Other platform subs use their respective platform icons
	for plat, wantGlyph := range map[string]string{
		"youtube": "platform_youtube",
		"kick":    "platform_kick",
		"tiktok":  "platform_tiktok",
	} {
		ds, subOK := EventToDrop(&pluginv1.StreamEvent{Id: "sub-" + plat, Platform: plat, Kind: "sub", DisplayName: "Fan"}, cfg)
		require.True(t, subOK)
		require.Equal(t, wantGlyph, ds.Tokens[0].Glyph)
	}

	// Gift sub bomb capped at MaxTokensPerEvent, keeps platform icon + gift badge
	d, ok = EventToDrop(&pluginv1.StreamEvent{Id: "e2", Platform: "twitch", Kind: "gift_sub", DisplayName: "Bob", Count: 50}, cfg)
	require.True(t, ok)
	require.Len(t, d.Tokens, 10)
	require.Equal(t, "platform_twitch", d.Tokens[0].Glyph)
	require.Equal(t, "gift", d.Tokens[0].Badge)

	// Follow uses generic follow icon
	d, ok = EventToDrop(&pluginv1.StreamEvent{Id: "fl1", Platform: "twitch", Kind: "follow", DisplayName: "NewPal"}, cfg)
	require.True(t, ok)
	require.Equal(t, "follow", d.Tokens[0].Glyph)
	require.Equal(t, "circle", d.Tokens[0].Shape)

	// Cheer below MinAmount is filtered; valid cheer uses Twitch Bit crystal
	cfgMin := cfg
	cfgMin.MinAmount = 100
	_, ok = EventToDrop(&pluginv1.StreamEvent{Id: "e3", Platform: "twitch", Kind: "cheer", Amount: 50}, cfgMin)
	require.False(t, ok)
	d, ok = EventToDrop(&pluginv1.StreamEvent{Id: "e4", Platform: "twitch", Kind: "cheer", Amount: 500}, cfgMin)
	require.True(t, ok)
	require.Equal(t, "twitch_bit", d.Tokens[0].Shape)
	require.Equal(t, "twitch_bit", d.Tokens[0].Glyph)

	// YouTube Super Chat & Super Sticker (with remote sticker image URL from EmoteSpans)
	d, ok = EventToDrop(&pluginv1.StreamEvent{Id: "e5", Platform: "youtube", Kind: "super_chat", Amount: 20, Currency: "$"}, cfg)
	require.True(t, ok)
	require.Equal(t, "coin", d.Tokens[0].Glyph)

	d, ok = EventToDrop(&pluginv1.StreamEvent{
		Id: "stk1", Platform: "youtube", Kind: "super_sticker", Amount: 5, Currency: "$",
		EmoteSpans: []*pluginv1.EmoteSpan{{Name: "Sticker", Url: "https://lh3.googleusercontent.com/sticker.png"}},
	}, cfg)
	require.True(t, ok)
	require.Equal(t, "yt_gift", d.Tokens[0].Glyph)
	require.Equal(t, "https://lh3.googleusercontent.com/sticker.png", d.Tokens[0].ImageURL)

	// TikTok gift preserves remote gift symbol URL from EmoteSpans; YouTube gift uses yt_gift fallback
	d, ok = EventToDrop(&pluginv1.StreamEvent{
		Id: "e6", Platform: "tiktok", Kind: "gift", ItemName: "Rose", Count: 3,
		EmoteSpans: []*pluginv1.EmoteSpan{{Name: "Rose", Url: "https://p16-webcast.tiktokcdn.com/rose.png"}},
	}, cfg)
	require.True(t, ok)
	require.Equal(t, "rose", d.Tokens[0].Glyph)
	require.Equal(t, "https://p16-webcast.tiktokcdn.com/rose.png", d.Tokens[0].ImageURL)

	d, ok = EventToDrop(&pluginv1.StreamEvent{
		Id: "ytg1", Platform: "youtube", Kind: "gift", ItemName: "Crown", Amount: 100, Currency: "jewels",
		EmoteSpans: []*pluginv1.EmoteSpan{{Name: "Crown", Url: "https://lh3.googleusercontent.com/crown.png"}},
	}, cfg)
	require.True(t, ok)
	require.Equal(t, "yt_gift", d.Tokens[0].Glyph)
	require.Equal(t, "https://lh3.googleusercontent.com/crown.png", d.Tokens[0].ImageURL)

	// Kick KicksGifted uses Kick penny/coin, RewardTitle fallback, and logarithmic token scaling
	d, ok = EventToDrop(&pluginv1.StreamEvent{
		Id: "kg1", Platform: "kick", Kind: "gift", RewardTitle: "Sub Bomb", Amount: 250, Count: 250, Currency: "kicks",
	}, cfg)
	require.True(t, ok)
	require.Equal(t, "kick_coin", d.Tokens[0].Shape)
	require.Equal(t, "kick_coin", d.Tokens[0].Glyph)
	require.Contains(t, d.Summary, "Sub Bomb")
	require.LessOrEqual(t, len(d.Tokens), 5, "Kick currency amount must scale logarithmically, not drop 250 tokens")

	d, ok = EventToDrop(&pluginv1.StreamEvent{Id: "e7", Platform: "youtube", Kind: "charity_donation", Amount: 25}, cfg)
	require.True(t, ok)
	require.Equal(t, "heart", d.Tokens[0].Shape)

	d, ok = EventToDrop(&pluginv1.StreamEvent{Id: "e8", Platform: "twitch", Kind: "raid", Count: 32}, cfg)
	require.True(t, ok)
	require.Equal(t, "shield", d.Tokens[0].Shape)

	// Disabled toggle
	cfgNoSubs := cfg
	cfgNoSubs.EnableSubs = false
	_, ok = EventToDrop(&pluginv1.StreamEvent{Id: "e9", Platform: "twitch", Kind: "sub"}, cfgNoSubs)
	require.False(t, ok)

	// TikTok likes default to "off" (opt-in) -> neither DropToken nor BubbleBurst
	likeEv := &pluginv1.StreamEvent{Id: "lk1", Platform: "tiktok", Kind: "like", DisplayName: "Fan", Count: 15}
	require.Equal(t, LikeModeOff, cfg.LikeMode)
	_, dropOK := EventToDrop(likeEv, cfg)
	require.False(t, dropOK)
	_, bubOK := EventToBubbles(likeEv, cfg)
	require.False(t, bubOK)

	// "bubbles" mode -> BubbleBurst, NOT DropToken
	cfgBub := cfg
	cfgBub.LikeMode = LikeModeBubbles
	_, dropOK = EventToDrop(likeEv, cfgBub)
	require.False(t, dropOK)
	burst, bubOK := EventToBubbles(likeEv, cfgBub)
	require.True(t, bubOK)
	require.Equal(t, "#ff2c55", burst.Color)
	require.Equal(t, "#25f4ee", burst.Accent)
	require.GreaterOrEqual(t, burst.Count, 2)
	require.LessOrEqual(t, burst.Count, 14)

	// "tokens" mode -> DropToken, NOT BubbleBurst
	cfgTok := cfg
	cfgTok.LikeMode = LikeModeTokens
	_, bubOK = EventToBubbles(likeEv, cfgTok)
	require.False(t, bubOK)
	d, dropOK = EventToDrop(likeEv, cfgTok)
	require.True(t, dropOK)
	require.Equal(t, "heart", d.Tokens[0].Shape)
}

func TestSessionPersistenceBubblesRedropAndAutoClear(t *testing.T) {
	p1 := New()
	h1 := newMockHostHarness(t, p1, nil)

	resp := h1.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{}}})
	require.True(t, resp.GetAck().GetOk())

	// Session 10 starts
	h1.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnEvent{OnEvent: &pluginv1.OnEventRequest{
		Event: &pluginv1.OnEventRequest_StreamEvent{StreamEvent: &pluginv1.StreamEvent{Kind: "stream_online", StreamSessionId: 10}},
	}}})

	// Drop a sub and a gift sub
	h1.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnEvent{OnEvent: &pluginv1.OnEventRequest{
		Event: &pluginv1.OnEventRequest_StreamEvent{StreamEvent: &pluginv1.StreamEvent{Id: "ev1", Platform: "twitch", Kind: "sub", DisplayName: "Alice", StreamSessionId: 10}},
	}}})
	// Duplicate ID ignored
	h1.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnEvent{OnEvent: &pluginv1.OnEventRequest{
		Event: &pluginv1.OnEventRequest_StreamEvent{StreamEvent: &pluginv1.StreamEvent{Id: "ev1", Platform: "twitch", Kind: "sub", DisplayName: "Alice", StreamSessionId: 10}},
	}}})
	h1.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnEvent{OnEvent: &pluginv1.OnEventRequest{
		Event: &pluginv1.OnEventRequest_StreamEvent{StreamEvent: &pluginv1.StreamEvent{Id: "ev2", Platform: "youtube", Kind: "super_chat", DisplayName: "Bob", Amount: 10, StreamSessionId: 10}},
	}}})
	// Opt in to Heart Bubbles (Fizzy) mode before sending TikTok like
	h1.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnGlobalSettings{
		OnGlobalSettings: &pluginv1.OnGlobalSettingsRequest{
			Settings: pluginsdk.SetSettingString(nil, "like_mode", LikeModeBubbles),
		},
	}})

	// TikTok like in bubbles mode emits "bubbles" and does NOT pollute session drops
	h1.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnEvent{OnEvent: &pluginv1.OnEventRequest{
		Event: &pluginv1.OnEventRequest_StreamEvent{StreamEvent: &pluginv1.StreamEvent{Id: "ev3", Platform: "tiktok", Kind: "like", Count: 12, StreamSessionId: 10}},
	}}})

	require.Len(t, h1.eventsByName("drop"), 2)
	require.Len(t, h1.eventsByName("bubbles"), 1)

	h1.mu.Lock()
	savedKV := map[string][]byte{sessionKVKey: append([]byte(nil), h1.kv[sessionKVKey]...)}
	h1.mu.Unlock()
	require.NotEmpty(t, savedKV[sessionKVKey])

	// Re-instantiate plugin with persisted KV and verify Redrop Current Session replays both events!
	p2 := New()
	h2 := newMockHostHarness(t, p2, savedKV)
	h2.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{}}})

	redropResp := h2.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_RunAction{RunAction: &pluginv1.RunActionRequest{ActionId: "redrop_session"}}})
	require.Nil(t, redropResp.GetRunActionResponse().GetError())
	redrops := h2.eventsByName("redrop")
	require.Len(t, redrops, 1)
	require.Equal(t, float64(2), redrops[0].payload["total_events"])
	require.NotEmpty(t, redrops[0].payload["tokens"])

	// Other bot actions
	for _, act := range []*pluginv1.RunActionRequest{
		{ActionId: "empty_jar"},
		{ActionId: "shake_jar", Args: pluginsdk.ActionArgsFromMap(map[string]any{"intensity": 1.4})},
		{ActionId: "drop_test", Args: pluginsdk.ActionArgsFromMap(map[string]any{"platform": "kick", "kind": "gift", "amount": 2})},
		{ActionId: "fizz_bubbles", Args: pluginsdk.ActionArgsFromMap(map[string]any{"platform": "tiktok", "count": 8})},
		{ActionId: "set_cup", Args: pluginsdk.ActionArgsFromMap(map[string]any{"cup_id": "beer_stein"})},
	} {
		ar := h2.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_RunAction{RunAction: act}})
		require.Nil(t, ar.GetRunActionResponse().GetError(), "action %s failed", act.GetActionId())
	}

	// New session auto-clears history AND archives session 10 as last stream
	h2.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnEvent{OnEvent: &pluginv1.OnEventRequest{
		Event: &pluginv1.OnEventRequest_StreamEvent{StreamEvent: &pluginv1.StreamEvent{Kind: "stream_online", StreamSessionId: 11}},
	}}})
	p2.mu.Lock()
	require.Empty(t, p2.drops)
	require.Equal(t, int64(11), p2.sessionID)
	require.Equal(t, int64(10), p2.lastSessionID)
	require.Len(t, p2.lastDrops, 2)
	require.Equal(t, "beer_stein", p2.cfg.CupID)
	p2.mu.Unlock()

	// Redrop Session automatically falls back to archived session 10 when current session 11 is empty
	lastResp := h2.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_RunAction{RunAction: &pluginv1.RunActionRequest{ActionId: "redrop_session"}}})
	require.Nil(t, lastResp.GetRunActionResponse().GetError())
	redrops = h2.eventsByName("redrop")
	require.Len(t, redrops, 2)
	require.Equal(t, "last", redrops[1].payload["source"])
	require.Equal(t, float64(2), redrops[1].payload["total_events"])

	// EventLog fallback for Redrop Session when no KV archive exists
	p3 := New()
	h3 := newMockHostHarness(t, p3, nil)
	h3.sessions = []*pluginv1.StreamSessionInfo{
		{Id: 22, StartedAtUnixMs: 2000, EndedAtUnixMs: 0},
		{Id: 21, StartedAtUnixMs: 1000, EndedAtUnixMs: 1500},
	}
	h3.logs = []*pluginv1.EventLogEntry{
		{Id: "hist1", SessionId: 21, Platform: "twitch", Kind: "sub", DisplayName: "OldSub", IsPaidOrEvent: true},
	}
	h3.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{
		SupportedCapabilities: []string{"core.v1", "eventlog.v1"},
	}}})
	p3.mu.Lock()
	p3.lastDrops = nil
	p3.sessionID = 22
	p3.mu.Unlock()
	replayed := p3.TriggerRedrop()
	require.Greater(t, replayed, 0)
	histRedrops := h3.eventsByName("redrop")
	require.NotEmpty(t, histRedrops)
	require.Equal(t, "last", histRedrops[len(histRedrops)-1].payload["source"])

	// Without eventlog.v1 capability, Event Log fallback is cleanly skipped.
	p4 := New()
	h4 := newMockHostHarness(t, p4, nil)
	h4.sessions = h3.sessions
	h4.logs = h3.logs
	h4.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{
		SupportedCapabilities: []string{"core.v1"},
	}}})
	require.Equal(t, 0, p4.TriggerRedrop())
}

func TestOverlayStyleAndConfigActions(t *testing.T) {
	p := New()
	h := newMockHostHarness(t, p, nil)
	h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{
		SupportedCapabilities: []string{"core.v1", "eventlog.v1"},
	}}})

	// Overlay Designer / OBS & Overlays sync including drop_impact_mass and custom SVG
	cleanSVG := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 600"><rect x="100" y="150" width="280" height="350" rx="20" fill="#38bdf8" fill-opacity="0.3"/></svg>`
	vals := pluginsdk.SetSettingString(nil, "cup_id", CupCustom)
	vals = pluginsdk.SetSettingString(vals, "glass_tint", "#f97316")
	vals = pluginsdk.SetSettingNumber(vals, "gravity_pct", 180)
	vals = pluginsdk.SetSettingNumber(vals, "bounciness_pct", 50)
	vals = pluginsdk.SetSettingNumber(vals, "token_scale_pct", 70)
	vals = pluginsdk.SetSettingNumber(vals, "drop_height", 260)
	vals = pluginsdk.SetSettingNumber(vals, "drop_impact_mass", 18)
	vals = pluginsdk.SetSettingNumber(vals, "drop_shake_pct", 50)
	vals = pluginsdk.SetSettingBool(vals, "show_collider", true)
	vals = pluginsdk.SetSettingString(vals, "custom_back_image", cleanSVG)
	styleResp := h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnOverlayStyleChanged{
		OnOverlayStyleChanged: &pluginv1.OnOverlayStyleChangedRequest{WidgetId: "streamjar", Values: vals},
	}})
	require.True(t, styleResp.GetAck().GetOk())

	p.mu.Lock()
	require.Equal(t, CupCustom, p.cfg.CupID)
	require.Equal(t, "#f97316", p.cfg.GlassTint)
	require.InDelta(t, 1.8, p.cfg.Gravity, 0.001)
	require.InDelta(t, 0.5, p.cfg.Restitution, 0.001)
	require.InDelta(t, 0.7, p.cfg.TokenScale, 0.001)
	require.InDelta(t, 260.0, p.cfg.DropHeight, 0.001)
	require.InDelta(t, 18.0, p.cfg.DropImpactMass, 0.001)
	require.InDelta(t, 0.50, p.cfg.DropShake, 0.001)
	require.True(t, p.cfg.ShowCollider)
	p.mu.Unlock()

	// Custom cup asset served cleanly
	ct, body, found, err := p.GetOverlayAsset("custom-back")
	require.NoError(t, err)
	require.True(t, found)
	require.Contains(t, ct, "image/svg+xml")
	require.Contains(t, string(body), "rect")
	spec := BuildCustomCupCollider(p.cfg)
	require.Equal(t, CupCustom, spec.ID)
	require.GreaterOrEqual(t, len(spec.Walls), 4)

	// Record one session event and test all repeatable OnConfigAction buttons
	h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnEvent{OnEvent: &pluginv1.OnEventRequest{
		Event: &pluginv1.OnEventRequest_StreamEvent{StreamEvent: &pluginv1.StreamEvent{Id: "cfg-ev1", Platform: "twitch", Kind: "sub", DisplayName: "Tester", StreamSessionId: 1}},
	}}})
	for _, key := range []string{"btn_mixed_burst", "btn_drop_gift_sub", "btn_drop_cheer", "btn_drop_superchat", "btn_fizz_bubbles", "btn_shake_jar", "btn_empty_jar", "btn_redrop_session", "btn_reset_physics"} {
		resp := h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnConfigAction{
			OnConfigAction: &pluginv1.OnConfigActionRequest{ActionKey: key},
		}})
		require.True(t, resp.GetAck().GetOk(), "config action %s failed", key)
	}
	require.NotEmpty(t, h.eventsByName("drop"))
	require.NotEmpty(t, h.eventsByName("shake"))
	require.NotEmpty(t, h.eventsByName("bubbles"))
	require.NotEmpty(t, h.eventsByName("clear"))
	require.NotEmpty(t, h.eventsByName("redrop"))
	p.mu.Lock()
	require.InDelta(t, DefaultConfig().DropImpactMass, p.cfg.DropImpactMass, 0.001)
	require.Len(t, p.drops, 1, "Empty Jar must keep persisted session history")
	p.mu.Unlock()
}

func TestReloadInstanceIDAndMonotonicSeq(t *testing.T) {
	p1 := New()
	h1 := newMockHostHarness(t, p1, nil)
	h1.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{}}})
	p1.TriggerTestDrop("twitch", "sub", 1)
	p1.TriggerBubbles("tiktok", 5)

	st1 := h1.eventsByName("state")
	dr1 := h1.eventsByName("drop")
	bb1 := h1.eventsByName("bubbles")
	require.NotEmpty(t, st1)
	require.NotEmpty(t, dr1)
	require.NotEmpty(t, bb1)

	inst1, _ := st1[0].payload["instance_id"].(string)
	require.NotEmpty(t, inst1)
	require.Equal(t, inst1, dr1[0].payload["instance_id"])
	require.Equal(t, inst1, bb1[0].payload["instance_id"])
	seq1, _ := bb1[0].payload["seq"].(float64)

	// Simulate hot reload: brand new WASM instance starting slightly later
	time.Sleep(2 * time.Millisecond)
	p2 := New()
	h2 := newMockHostHarness(t, p2, nil)
	h2.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{}}})
	p2.TriggerTestDrop("youtube", "super_chat", 10)

	st2 := h2.eventsByName("state")
	dr2 := h2.eventsByName("drop")
	require.NotEmpty(t, st2)
	require.NotEmpty(t, dr2)

	inst2, _ := st2[0].payload["instance_id"].(string)
	require.NotEmpty(t, inst2)
	require.NotEqual(t, inst1, inst2, "reloaded instance must emit a distinct instance_id")
	seq2, _ := dr2[0].payload["seq"].(float64)
	require.Greater(t, seq2, seq1, "reloaded instance seq must exceed previous instance seq")
}

func TestUpgradeLegacyKVDropsAndEventLogEmoteSpans(t *testing.T) {
	legacyStore := sessionStoreData{
		SessionID: 42,
		Drops: []RecordedDrop{
			{
				EventID: "ev-sub", TimestampMs: 2000, Platform: "twitch", Kind: "sub",
				Tokens: []DropToken{{ID: "ev-sub_0", Platform: "twitch", Kind: "sub", Shape: "star", Glyph: "star", Color: "#9146ff", Accent: "#e9d5ff"}},
			},
			{
				EventID: "ev-giftsub", TimestampMs: 2100, Platform: "twitch", Kind: "gift_sub",
				Tokens: []DropToken{{ID: "ev-giftsub_0", Platform: "twitch", Kind: "gift_sub", Shape: "box", Glyph: "gift"}},
			},
			{
				EventID: "ev-follow", TimestampMs: 2200, Platform: "tiktok", Kind: "follow",
				Tokens: []DropToken{{ID: "ev-follow_0", Platform: "tiktok", Kind: "follow", Shape: "heart", Glyph: "heart"}},
			},
			{
				EventID: "ev-cheer", TimestampMs: 2300, Platform: "twitch", Kind: "cheer",
				Tokens: []DropToken{{ID: "ev-cheer_0", Platform: "twitch", Kind: "cheer", Shape: "gem", Glyph: "gem"}},
			},
			{
				EventID: "ev-kick", TimestampMs: 2400, Platform: "kick", Kind: "gift",
				Tokens: []DropToken{{ID: "ev-kick_0", Platform: "kick", Kind: "gift", Shape: "hex", Glyph: "gift"}},
			},
			{
				EventID: "ev-tt-gift", TimestampMs: 2500, Platform: "tiktok", Kind: "gift",
				Tokens: []DropToken{{ID: "ev-tt-gift_0", Platform: "tiktok", Kind: "gift", Shape: "circle", Glyph: "rose"}},
			},
		},
	}
	rawKV, err := json.Marshal(legacyStore)
	require.NoError(t, err)

	p := New()
	h := newMockHostHarness(t, p, map[string][]byte{sessionKVKey: rawKV})
	h.sessions = []*pluginv1.StreamSessionInfo{
		{Id: 42, StartedAtUnixMs: 1000, EndedAtUnixMs: 0},
	}
	h.logs = []*pluginv1.EventLogEntry{
		{
			Id: "ev-earlier-gift", SessionId: 42, CreatedAtUnixMs: 1500, Platform: "tiktok", Kind: "gift",
			DisplayName: "EarlyFan", RawText: "Galaxy", IsPaidOrEvent: true,
			EmoteSpans: []*pluginv1.EmoteSpan{{Name: "Galaxy", Url: "https://p16-webcast.tiktokcdn.com/galaxy.png"}},
		},
		{
			Id: "ev-tt-gift", SessionId: 42, CreatedAtUnixMs: 2500, Platform: "tiktok", Kind: "gift",
			DisplayName: "LaterFan", RawText: "Rose", IsPaidOrEvent: true,
			EmoteSpans: []*pluginv1.EmoteSpan{{Name: "Rose", Url: "https://p16-webcast.tiktokcdn.com/rose.png"}},
		},
	}

	h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{
		SupportedCapabilities: []string{"core.v1", "eventlog.v1"},
	}}})

	p.mu.Lock()
	defer p.mu.Unlock()
	require.Len(t, p.drops, 7)
	require.Equal(t, "ev-earlier-gift", p.drops[0].EventID)
	require.Contains(t, p.drops[0].Summary, "Galaxy")
	require.Equal(t, "https://p16-webcast.tiktokcdn.com/galaxy.png", p.drops[0].Tokens[0].ImageURL)

	byID := make(map[string]DropToken, len(p.drops))
	for _, d := range p.drops {
		byID[d.EventID] = d.Tokens[0]
	}
	require.Equal(t, "platform_twitch", byID["ev-sub"].Glyph)
	require.Equal(t, "circle", byID["ev-sub"].Shape)
	require.Equal(t, "platform_twitch", byID["ev-giftsub"].Glyph)
	require.Equal(t, "gift", byID["ev-giftsub"].Badge)
	require.Equal(t, "follow", byID["ev-follow"].Glyph)
	require.Equal(t, "twitch_bit", byID["ev-cheer"].Shape)
	require.Equal(t, "kick_coin", byID["ev-kick"].Shape)
	require.Equal(t, "https://p16-webcast.tiktokcdn.com/rose.png", byID["ev-tt-gift"].ImageURL)
}

func TestCustomGemSheetSchemaAssetsPersistenceAndClear(t *testing.T) {
	p := New()
	m := p.Manifest()
	require.Len(t, m.GetOverlayWidgets(), 1)
	fields := make(map[string]*pluginv1.SettingField, len(m.GetOverlayWidgets()[0].GetStyleSchema()))
	for _, f := range m.GetOverlayWidgets()[0].GetStyleSchema() {
		fields[f.GetKey()] = f
	}
	for _, key := range []string{
		"gem_style",
		"custom_gem_sheet",
		"custom_gem_colorize",
		"custom_gem_icons",
		"gem_helper_url",
	} {
		require.Contains(t, fields, key, "expected StyleSchema key %q", key)
	}
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT, fields["gem_style"].GetType())
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_FILE, fields["custom_gem_sheet"].GetType())
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, fields["custom_gem_colorize"].GetType())
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_BOOL, fields["custom_gem_icons"].GetType())
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_LINK, fields["gem_helper_url"].GetType())

	// Embedded 3x3 template PNG and all 3 built-in grayscale skin PNGs served cleanly
	for _, assetName := range []string{
		"streamjar-gems-v1-3x3.png",
		"skins/crystal.png",
		"skins/pixel.png",
		"skins/bezel.png",
	} {
		ct, body, found, err := p.GetOverlayAsset(assetName)
		require.NoError(t, err, assetName)
		require.True(t, found, assetName)
		require.Equal(t, "image/png", ct, assetName)
		require.Greater(t, len(body), 1024, assetName)
		require.Equal(t, []byte{0x89, 'P', 'N', 'G'}, body[:4], assetName)
	}

	hct, hbody, hfound, herr := p.GetOverlayAsset("gem-helper.html")
	require.NoError(t, herr)
	require.True(t, hfound)
	require.Contains(t, hct, "text/html")
	require.Contains(t, string(hbody), "streamjar-gems-v1-3x3.png")

	// Init with mock host and select built-in Pixel style
	kv := make(map[string][]byte)
	h := newMockHostHarness(t, p, kv)
	h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{
		SupportedCapabilities: []string{"core.v1", "overlay.widgets.v2"},
	}}})

	skinVals := pluginsdk.SetSettingString(nil, "gem_style", GemStylePixel)
	skinResp := h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnOverlayStyleChanged{
		OnOverlayStyleChanged: &pluginv1.OnOverlayStyleChangedRequest{WidgetId: "streamjar", Values: skinVals},
	}})
	require.True(t, skinResp.GetAck().GetOk())
	skinCfgs := h.eventsByName("config")
	require.NotEmpty(t, skinCfgs)
	skinGems, ok := skinCfgs[len(skinCfgs)-1].payload["gems"].(map[string]any)
	require.True(t, ok)
	require.Equal(t, GemStylePixel, skinGems["style"])
	require.Equal(t, overlayBasePath+"skins/pixel.png", skinGems["sheet_url"])
	require.Equal(t, true, skinGems["colorize"])
	require.Equal(t, true, skinGems["icons"])

	// Apply custom_3x3 with host media URL
	hostMediaURL := "/plugins/" + PluginUUID + "/media/streamjar/custom_gem_sheet?v=feed1234"
	vals := pluginsdk.SetSettingString(nil, "gem_style", GemStyleCustom3x3)
	vals = pluginsdk.SetSettingString(vals, "custom_gem_sheet", hostMediaURL)
	vals = pluginsdk.SetSettingBool(vals, "custom_gem_colorize", false)
	vals = pluginsdk.SetSettingBool(vals, "custom_gem_icons", false)
	resp := h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnOverlayStyleChanged{
		OnOverlayStyleChanged: &pluginv1.OnOverlayStyleChangedRequest{WidgetId: "streamjar", Values: vals},
	}})
	require.True(t, resp.GetAck().GetOk())

	cfgs := h.eventsByName("config")
	require.NotEmpty(t, cfgs)
	gemsObj, ok := cfgs[len(cfgs)-1].payload["gems"].(map[string]any)
	require.True(t, ok)
	require.Equal(t, GemStyleCustom3x3, gemsObj["style"])
	require.Equal(t, hostMediaURL, gemsObj["sheet_url"])
	require.Equal(t, false, gemsObj["colorize"])
	require.Equal(t, false, gemsObj["icons"])
	require.NotEmpty(t, h.kv[customGemsKVKey])

	// Switch to custom_single + inline SVG served at /overlay/custom-gems and restored on reload
	inlineSVG := `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="#38bdf8"/></svg>`
	vals2 := pluginsdk.SetSettingString(nil, "gem_style", GemStyleCustomSingle)
	vals2 = pluginsdk.SetSettingString(vals2, "custom_gem_sheet", inlineSVG)
	vals2 = pluginsdk.SetSettingBool(vals2, "custom_gem_colorize", true)
	resp2 := h.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnOverlayStyleChanged{
		OnOverlayStyleChanged: &pluginv1.OnOverlayStyleChangedRequest{WidgetId: "streamjar", Values: vals2},
	}})
	require.True(t, resp2.GetAck().GetOk())

	act, abody, afound, aerr := p.GetOverlayAsset("custom-gems")
	require.NoError(t, aerr)
	require.True(t, afound)
	require.Contains(t, act, "image/svg+xml")
	require.Contains(t, string(abody), "<circle")

	// Reload new instance with same KV + settings
	p2 := New()
	h2 := newMockHostHarness(t, p2, h.kv)
	h2.settings = h.settings
	h2.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_Init{Init: &pluginv1.InitRequest{
		SupportedCapabilities: []string{"core.v1", "overlay.widgets.v2"},
	}}})
	states := h2.eventsByName("state")
	require.NotEmpty(t, states)
	reloadedGems, ok := states[0].payload["gems"].(map[string]any)
	require.True(t, ok)
	require.Equal(t, GemStyleCustomSingle, reloadedGems["style"])
	require.Equal(t, overlayBasePath+"custom-gems", reloadedGems["sheet_url"])
	require.Equal(t, true, reloadedGems["colorize"])
	require.Equal(t, false, reloadedGems["icons"])

	// Clearing custom_gem_sheet resets served asset and sheet_url
	clearVals := pluginsdk.SetSettingString(nil, "custom_gem_sheet", "")
	resp3 := h2.send(&pluginv1.HostEnvelope{Payload: &pluginv1.HostEnvelope_OnOverlayStyleChanged{
		OnOverlayStyleChanged: &pluginv1.OnOverlayStyleChangedRequest{WidgetId: "streamjar", Values: clearVals},
	}})
	require.True(t, resp3.GetAck().GetOk())
	cfgs2 := h2.eventsByName("config")
	require.NotEmpty(t, cfgs2)
	clearedGems, ok := cfgs2[len(cfgs2)-1].payload["gems"].(map[string]any)
	require.True(t, ok)
	require.Equal(t, "", clearedGems["sheet_url"])
	_, _, stillFound, _ := p2.GetOverlayAsset("custom-gems")
	require.False(t, stillFound)
}

func TestAvatarModeSchemaConfigAndTokenUserMetadata(t *testing.T) {
	p := New()
	m := p.Manifest()
	require.Len(t, m.GetOverlayWidgets(), 1)

	var avatarField *pluginv1.SettingField
	for _, f := range m.GetOverlayWidgets()[0].GetStyleSchema() {
		if f.GetKey() == "avatar_mode" {
			avatarField = f
			break
		}
	}
	require.NotNil(t, avatarField, "expected avatar_mode in StyleSchema")
	require.Equal(t, pluginv1.SettingFieldType_SETTING_FIELD_TYPE_SELECT, avatarField.GetType())
	require.Equal(t, AvatarModeSubs, avatarField.GetDefaultValue().GetStringVal())
	require.Len(t, avatarField.GetOptions(), 4)

	cfg := DefaultConfig()
	require.Equal(t, AvatarModeSubs, cfg.AvatarMode)

	cfg.ApplyOverlayStyle(&pluginv1.SettingsMap{
		Values: map[string]*pluginv1.SettingValue{
			"avatar_mode": strVal(AvatarModeSubsAndFollows),
		},
	})
	require.Equal(t, AvatarModeSubsAndFollows, cfg.AvatarMode)
	require.Equal(t, AvatarModeSubsAndFollows, cfg.ToSettingsMap().GetValues()["avatar_mode"].GetStringVal())

	cfg.ApplyOverlayStyle(&pluginv1.SettingsMap{
		Values: map[string]*pluginv1.SettingValue{
			"avatar_mode": strVal("bogus"),
		},
	})
	require.Equal(t, AvatarModeSubs, cfg.AvatarMode)

	for _, kind := range []string{"sub", "gift_sub", "follow"} {
		ev := &pluginv1.StreamEvent{
			Id:              "ev_" + kind,
			Platform:        "twitch",
			Channel:         "mrpoundsign",
			Kind:            kind,
			UserName:        "loyalviewer",
			DisplayName:     "LoyalViewer",
			Count:           1,
			TimestampUnixMs: 1700000000000,
		}
		drop, ok := EventToDrop(ev, cfg)
		require.True(t, ok, "expected drop for %s", kind)
		require.Equal(t, "loyalviewer", drop.UserName)
		require.Equal(t, "mrpoundsign", drop.Channel)
		require.NotEmpty(t, drop.Tokens)
		require.Equal(t, "loyalviewer", drop.Tokens[0].UserName)
		require.Equal(t, "mrpoundsign", drop.Tokens[0].Channel)
	}

	// Synthetic test drops leave UserName empty so overlays don't spam external avatar lookups.
	testDrop := BuildTestDrop("twitch", "sub", 1, 99, cfg)
	require.NotNil(t, testDrop)
	require.Empty(t, testDrop.UserName)
	require.Empty(t, testDrop.Tokens[0].UserName)

	// Legacy RecordedDrop upgrade copies UserName/Channel onto sub/follow tokens when missing.
	legacy := []RecordedDrop{
		{
			EventID:  "legacy_follow",
			Platform: "kick",
			Kind:     "follow",
			User:     "KickFan",
			UserName: "kickfan",
			Channel:  "mrpoundsign",
			Tokens: []DropToken{
				{ID: "legacy_follow_0", Platform: "kick", Kind: "follow", Shape: "circle", Glyph: "follow"},
			},
		},
	}
	require.True(t, upgradeRecordedDrops(legacy, nil))
	require.Equal(t, "kickfan", legacy[0].Tokens[0].UserName)
	require.Equal(t, "mrpoundsign", legacy[0].Tokens[0].Channel)
}
