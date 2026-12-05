package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"flag"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"time"

	"jetbrillion/internal/content"
	"jetbrillion/internal/game"
	"jetbrillion/internal/session"
	"jetbrillion/internal/store"
	"jetbrillion/internal/store/sqlite"
)

var update = flag.Bool("update", false, "rewrite contract/fixtures/question-sets.json from content/")

var repoRoot = filepath.Join("..", "..", "..")

const testKey = "test-key"

// newTestRouter serves the fixed sample in backend/testdata/content (not the
// real content/, which changes) with a fixed clock and a fresh SQLite database.
func newTestRouter(t *testing.T, now time.Time) http.Handler {
	h, _ := newTestRouterWithStore(t, now)
	return h
}

func newTestRouterWithStore(t *testing.T, now time.Time, opts ...func(*Deps)) (http.Handler, store.Store) {
	t.Helper()
	lib := loadContent(t, filepath.Join(repoRoot, "backend", "testdata", "content"))
	belgrade, err := time.LoadLocation("Europe/Belgrade")
	if err != nil {
		t.Fatal(err)
	}
	st, err := sqlite.Open(context.Background(), "file:"+filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })

	d := Deps{
		Content:    lib,
		Sessions:   session.NewService(lib, st),
		DeviceKeys: []string{"other-tablet", testKey},
		Location:   belgrade,
		Now:        func() time.Time { return now },
	}
	for _, o := range opts {
		o(&d)
	}
	return NewRouter(d), st
}

func loadContent(t *testing.T, dir string) *content.Library {
	t.Helper()
	lib, rep := content.Load(dir, content.Rules{
		QuestionsPerSession: game.QuestionsPerSession,
		Tiers:               game.TierKeys(),
	})
	if !rep.OK() {
		t.Fatalf("%s is invalid: %v", dir, rep.Errors)
	}
	return lib
}

// noon on the day of the sample set
var sampleDay = time.Date(2026, 12, 10, 11, 0, 0, 0, time.UTC)

func get(t *testing.T, h http.Handler, url, key string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, url, nil)
	if key != "" {
		req.Header.Set("X-Device-Key", key)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func decodeError(t *testing.T, rec *httptest.ResponseRecorder) errorBody {
	t.Helper()
	var body errorBody
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("error body is not JSON: %s", rec.Body.String())
	}
	return body
}

func decodeSets(t *testing.T, rec *httptest.ResponseRecorder) questionSetsResponse {
	t.Helper()
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, body = %s", rec.Code, rec.Body.String())
	}
	var resp questionSetsResponse
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatal(err)
	}
	return resp
}

func setDates(resp questionSetsResponse) []string {
	var out []string
	for _, s := range resp.Sets {
		out = append(out, s.Date)
	}
	return out
}

func TestDeviceKey(t *testing.T) {
	h := newTestRouter(t, sampleDay)
	cases := []struct {
		name     string
		url, key string
		want     int
		wantMsg  string
	}{
		{"missing key", "/api/v1/question-sets", "", 401, "missing X-Device-Key"},
		{"wrong key", "/api/v1/question-sets", "nope", 401, "invalid device key"},
		{"prefix of a key", "/api/v1/question-sets", "test", 401, "invalid device key"},
		{"valid key", "/api/v1/question-sets", testKey, 200, ""},
		{"other valid key", "/api/v1/question-sets", "other-tablet", 200, ""},
		{"unknown endpoint, no key", "/api/v1/secrets", "", 401, "missing X-Device-Key"},
		{"unknown endpoint, valid key", "/api/v1/secrets", testKey, 404, "no endpoint"},
		{"healthz needs no key", "/healthz", "", 200, ""},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := get(t, h, tc.url, tc.key)
			if rec.Code != tc.want {
				t.Fatalf("status = %d, want %d (body %s)", rec.Code, tc.want, rec.Body.String())
			}
			if tc.wantMsg == "" {
				return
			}
			body := decodeError(t, rec)
			wantCode := map[int]string{401: CodeUnauthorized, 404: CodeNotFound}[tc.want]
			if body.Error.Code != wantCode || !strings.Contains(body.Error.Message, tc.wantMsg) {
				t.Errorf("error = %+v, want code %s and message containing %q", body.Error, wantCode, tc.wantMsg)
			}
		})
	}
}

func TestQuestionSetsParams(t *testing.T) {
	h := newTestRouter(t, sampleDay)
	cases := []struct {
		query string
		want  []string
	}{
		{"", []string{"2026-12-10"}}, // from = today, days = 3
		{"?from=2026-12-10&days=1", []string{"2026-12-10"}},
		{"?from=2026-12-04&days=7", []string{"2026-12-10"}}, // max window reaches the 10th
		{"?from=2026-12-04&days=6", nil},                    // ...one day short does not
		{"?from=2026-12-11", nil},                           // no sets: empty list, not an error
		{"?from=2026-12-08", []string{"2026-12-10"}},
	}
	for _, tc := range cases {
		resp := decodeSets(t, get(t, h, "/api/v1/question-sets"+tc.query, testKey))
		if got := setDates(resp); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("%q: sets = %v, want %v", tc.query, got, tc.want)
		}
	}
}

func TestQuestionSetsBadParams(t *testing.T) {
	h := newTestRouter(t, sampleDay)
	cases := []struct{ query, field, reason string }{
		{"?from=10.12.2026", "from", "invalid_date"},
		{"?from=2026-02-30", "from", "invalid_date"},
		{"?from=today", "from", "invalid_date"},
		{"?days=0", "days", "out_of_range"},
		{"?days=8", "days", "out_of_range"},
		{"?days=-1", "days", "out_of_range"},
		{"?days=three", "days", "out_of_range"},
	}
	for _, tc := range cases {
		rec := get(t, h, "/api/v1/question-sets"+tc.query, testKey)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("%q: status = %d, want 400", tc.query, rec.Code)
			continue
		}
		body := decodeError(t, rec)
		if body.Error.Code != CodeValidationFailed || len(body.Error.Details) != 1 ||
			body.Error.Details[0] != (ErrorDetail{Field: tc.field, Reason: tc.reason}) {
			t.Errorf("%q: error = %+v", tc.query, body.Error)
		}
	}
}

// "Today" follows Europe/Belgrade (UTC+1 in December), not UTC.
func TestQuestionSetsTodayIsBelgrade(t *testing.T) {
	cases := []struct {
		now  time.Time
		want []string
	}{
		{time.Date(2026, 12, 9, 22, 59, 0, 0, time.UTC), nil},                     // 23:59 on the 9th in Belgrade
		{time.Date(2026, 12, 9, 23, 0, 0, 0, time.UTC), []string{"2026-12-10"}},   // 00:00 on the 10th in Belgrade
		{time.Date(2026, 12, 10, 22, 59, 0, 0, time.UTC), []string{"2026-12-10"}}, // 23:59 on the 10th
		{time.Date(2026, 12, 10, 23, 0, 0, 0, time.UTC), nil},                     // already the 11th
	}
	for _, tc := range cases {
		h := newTestRouter(t, tc.now)
		resp := decodeSets(t, get(t, h, "/api/v1/question-sets?days=1", testKey))
		if got := setDates(resp); !reflect.DeepEqual(got, tc.want) {
			t.Errorf("now=%s: sets = %v, want %v", tc.now.Format(time.RFC3339), got, tc.want)
		}
	}
}

func TestQuestionSetsShape(t *testing.T) {
	h := newTestRouter(t, sampleDay)

	// No sets: "sets" must be [] (not null) and tiers are still sent.
	rec := get(t, h, "/api/v1/question-sets?from=2030-01-01", testKey)
	if body := rec.Body.String(); !strings.Contains(body, `"sets":[]`) {
		t.Errorf("empty result should contain \"sets\":[], got %s", body)
	}
	resp := decodeSets(t, rec)
	if len(resp.Tiers) != 7 || resp.Tiers[6] != (tierDTO{"jetbrillion", "One in a JetBrillion", 1000}) {
		t.Errorf("tiers = %+v", resp.Tiers)
	}

	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "application/json") {
		t.Errorf("Content-Type = %q", ct)
	}
}

// TestQuestionSetsGolden compares the real response with the fixture the
// client team develops against. Both are generated by
// contract/tools/build-fixtures.mjs (node contract/tools/build-fixtures.mjs .),
// so a failure here means the generator and the server disagree on the JSON.
// To take the server's output as the new fixture instead:
//
//	go test ./internal/httpapi -run Golden -update
func TestQuestionSetsGolden(t *testing.T) {
	// The real content/ folder: the fixture is what the client develops against.
	real := loadContent(t, filepath.Join(repoRoot, "content"))
	h, _ := newTestRouterWithStore(t, sampleDay, func(d *Deps) { d.Content = real })
	rec := get(t, h, "/api/v1/question-sets?from=2026-12-10&days=1", testKey)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d", rec.Code)
	}
	fixture := filepath.Join(repoRoot, "contract", "fixtures", "question-sets.json")

	if *update {
		var pretty bytes.Buffer
		if err := json.Indent(&pretty, rec.Body.Bytes(), "", "  "); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(fixture, pretty.Bytes(), 0o644); err != nil {
			t.Fatal(err)
		}
		t.Log("rewrote", fixture)
	}

	want, err := os.ReadFile(fixture)
	if err != nil {
		t.Fatal(err)
	}
	var gotV, wantV any
	if err := json.Unmarshal(rec.Body.Bytes(), &gotV); err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(want, &wantV); err != nil {
		t.Fatalf("fixture is not valid JSON: %v", err)
	}
	if !reflect.DeepEqual(gotV, wantV) {
		t.Errorf("response differs from %s.\nIf the content change was intended, run: go test ./internal/httpapi -run Golden -update\ngot:\n%s", fixture, rec.Body.String())
	}
}
