package httpapi

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

func post(t *testing.T, h http.Handler, url, key, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, url, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	if key != "" {
		req.Header.Set("X-Device-Key", key)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

// submission builds a request body (§1.5) that scores 1950 m against the
// sample set. Change fields with the mutate callback.
func submission(id, finishedAt string, mutate ...func(map[string]any)) string {
	body := map[string]any{
		"id":                 id,
		"username":           "ana_dev",
		"questionSetId":      "2026-12-10",
		"questionSetVersion": "1739b1ed",
		"startedAt":          "2026-12-10T09:14:03.120Z",
		"finishedAt":         finishedAt,
		"answers": []map[string]any{
			{"questionId": "git-commands", "answerId": "rerere", "wrongGuesses": 2, "timeMs": 11840},
			{"questionId": "big-o", "answerId": "onlogn", "wrongGuesses": 0, "timeMs": 4000},
			{"questionId": "math-constants", "answerId": nil, "wrongGuesses": 5, "timeMs": 25000},
			{"questionId": "ml-algorithms", "answerId": "notananswer", "wrongGuesses": 1, "timeMs": 9000},
			{"questionId": "nn-architectures", "answerId": "resnet", "wrongGuesses": 0, "timeMs": 3000},
			{"questionId": "famous-theorems", "answerId": "pythagoreantheorem", "wrongGuesses": 0, "timeMs": 0},
		},
	}
	for _, m := range mutate {
		m(body)
	}
	b, err := json.Marshal(body)
	if err != nil {
		panic(err)
	}
	return string(b)
}

const (
	id1 = "7b1e4c1e-1f0b-4f7a-9a59-0f4a1a7f1c2d"
	id2 = "2c9f6a10-8d3e-4b1a-9f7e-3a5b6c7d8e9f"
	id3 = "d4e5f6a7-b8c9-4d0e-8f1a-2b3c4d5e6f70"
	id4 = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
)

// TestSubmitTwiceAppearsOnce is the "done when" check of milestone S2.
func TestSubmitTwiceAppearsOnce(t *testing.T) {
	h, st := newTestRouterWithStore(t, sampleDay)
	body := submission(id1, "2026-12-10T09:16:41.877Z")

	first := post(t, h, "/api/v1/sessions", testKey, body)
	if first.Code != http.StatusCreated {
		t.Fatalf("first submit: status %d, body %s", first.Code, first.Body.String())
	}
	want := fmt.Sprintf(`{"id":%q,"distance":1950}`, id1)
	if got := strings.TrimSpace(first.Body.String()); got != want {
		t.Errorf("first body = %s, want %s", got, want)
	}

	second := post(t, h, "/api/v1/sessions", testKey, body)
	if second.Code != http.StatusOK {
		t.Fatalf("retry: status %d, want 200", second.Code)
	}
	if got := strings.TrimSpace(second.Body.String()); got != want {
		t.Errorf("retry body = %s, want %s", got, want)
	}

	lb := get(t, h, "/api/v1/leaderboard?date=2026-12-10", testKey)
	if lb.Code != http.StatusOK {
		t.Fatalf("leaderboard: %d %s", lb.Code, lb.Body.String())
	}
	wantLB := fmt.Sprintf(`{"date":"2026-12-10","entries":[{"id":%q,"username":"ana_dev","distance":1950,"finishedAt":"2026-12-10T09:16:41.877Z"}]}`, id1)
	if got := strings.TrimSpace(lb.Body.String()); got != wantLB {
		t.Errorf("leaderboard =\n%s\nwant\n%s", got, wantLB)
	}

	// The device is stored as a short hash, never as the key itself.
	stored, err := st.GetSession(context.Background(), id1)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Device != deviceID(testKey) || len(stored.Device) != 8 || strings.Contains(stored.Device, testKey) {
		t.Errorf("device = %q, want the 8-char hash %q", stored.Device, deviceID(testKey))
	}
}

func TestSubmitErrors(t *testing.T) {
	valid := submission(id1, "2026-12-10T09:16:41.877Z")
	cases := []struct {
		name       string
		key, body  string
		wantStatus int
		wantCode   string
		wantDetail *ErrorDetail
	}{
		{"no key", "", valid, 401, CodeUnauthorized, nil},
		{"empty body", testKey, "", 400, CodeValidationFailed, nil},
		{"malformed JSON", testKey, `{"id": `, 400, CodeValidationFailed, nil},
		{"array instead of object", testKey, `[]`, 400, CodeValidationFailed, nil},
		{"client sends a distance", testKey,
			submission(id1, "2026-12-10T09:16:41.877Z", func(m map[string]any) { m["distance"] = 99999 }),
			400, CodeValidationFailed, nil},
		{"wrong type", testKey,
			submission(id1, "2026-12-10T09:16:41.877Z", func(m map[string]any) { m["username"] = 42 }),
			400, CodeValidationFailed, nil},
		{"bad timestamp", testKey, submission(id1, "10.12.2026 09:16"), 400, CodeValidationFailed, nil},
		{"two JSON objects", testKey, valid + valid, 400, CodeValidationFailed, nil},
		{"too large", testKey,
			submission(id1, "2026-12-10T09:16:41.877Z", func(m map[string]any) { m["username"] = strings.Repeat("a", 70_000) }),
			413, CodePayloadTooLarge, nil},
		{"validation error has details", testKey,
			submission(id1, "2026-12-10T09:16:41.877Z", func(m map[string]any) {
				m["answers"] = m["answers"].([]map[string]any)[:3]
			}),
			400, CodeValidationFailed, &ErrorDetail{Field: "answers", Reason: "wrong_count"}},
		{"unknown set", testKey,
			submission(id1, "2026-12-10T09:16:41.877Z", func(m map[string]any) { m["questionSetId"] = "2030-01-01" }),
			400, CodeValidationFailed, &ErrorDetail{Field: "questionSetId", Reason: "unknown_question_set"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			h, st := newTestRouterWithStore(t, sampleDay)
			rec := post(t, h, "/api/v1/sessions", tc.key, tc.body)
			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d (body %s)", rec.Code, tc.wantStatus, rec.Body.String())
			}
			body := decodeError(t, rec)
			if body.Error.Code != tc.wantCode {
				t.Errorf("code = %q, want %q", body.Error.Code, tc.wantCode)
			}
			if tc.wantDetail != nil && !reflect.DeepEqual(body.Error.Details, []ErrorDetail{*tc.wantDetail}) {
				t.Errorf("details = %+v, want [%+v]", body.Error.Details, *tc.wantDetail)
			}
			if _, err := st.GetSession(context.Background(), id1); err == nil {
				t.Error("a rejected submission must not be stored")
			}
		})
	}
}

func TestLeaderboardEndpoint(t *testing.T) {
	h, st := newTestRouterWithStore(t, sampleDay)
	timeout := func(i int) func(map[string]any) { // lowers the score by making question i time out
		return func(m map[string]any) {
			a := m["answers"].([]map[string]any)
			a[i]["answerId"] = nil
		}
	}
	for _, body := range []string{
		submission(id1, "2026-12-10T10:00:00.000Z"),             // 1950
		submission(id2, "2026-12-10T09:30:00.000Z"),             // 1950, earlier: ranks first
		submission(id3, "2026-12-10T09:20:00.000Z", timeout(0)), // 950
		submission(id4, "2026-12-10T09:20:00.000Z", timeout(4)), // 1450
	} {
		if rec := post(t, h, "/api/v1/sessions", testKey, body); rec.Code != http.StatusCreated {
			t.Fatalf("submit: %d %s", rec.Code, rec.Body.String())
		}
	}

	type entry struct {
		ID       string
		Distance int
	}
	entries := func(query string) []entry {
		rec := get(t, h, "/api/v1/leaderboard"+query, testKey)
		if rec.Code != http.StatusOK {
			t.Fatalf("%q: status %d %s", query, rec.Code, rec.Body.String())
		}
		var resp leaderboardResponse
		if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
			t.Fatal(err)
		}
		var out []entry
		for _, e := range resp.Entries {
			out = append(out, entry{e.ID, e.Distance})
		}
		return out
	}

	want := []entry{{id2, 1950}, {id1, 1950}, {id4, 1450}, {id3, 950}}
	if got := entries(""); !reflect.DeepEqual(got, want) { // date defaults to today = 2026-12-10
		t.Errorf("order = %v\nwant    %v", got, want)
	}
	if got := entries("?limit=2"); !reflect.DeepEqual(got, want[:2]) {
		t.Errorf("limit=2: %v", got)
	}

	if err := st.HideSession(context.Background(), id2); err != nil {
		t.Fatal(err)
	}
	if got := entries("?date=2026-12-10"); !reflect.DeepEqual(got, []entry{{id1, 1950}, {id4, 1450}, {id3, 950}}) {
		t.Errorf("after hiding %s: %v", id2, got)
	}

	if rec := get(t, h, "/api/v1/leaderboard?date=2026-12-11", testKey); !strings.Contains(rec.Body.String(), `"entries":[]`) {
		t.Errorf("empty day must return \"entries\":[], got %s", rec.Body.String())
	}
}

func TestLeaderboardBadParams(t *testing.T) {
	h := newTestRouter(t, sampleDay)
	cases := []struct{ query, field, reason string }{
		{"?date=yesterday", "date", "invalid_date"},
		{"?date=2026-12-32", "date", "invalid_date"},
		{"?limit=0", "limit", "out_of_range"},
		{"?limit=101", "limit", "out_of_range"},
		{"?limit=five", "limit", "out_of_range"},
	}
	for _, tc := range cases {
		rec := get(t, h, "/api/v1/leaderboard"+tc.query, testKey)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("%q: status = %d, want 400", tc.query, rec.Code)
			continue
		}
		body := decodeError(t, rec)
		if len(body.Error.Details) != 1 || body.Error.Details[0] != (ErrorDetail{tc.field, tc.reason}) {
			t.Errorf("%q: details = %+v", tc.query, body.Error.Details)
		}
	}
	if rec := get(t, h, "/api/v1/leaderboard?limit=100", testKey); rec.Code != http.StatusOK {
		t.Errorf("limit=100 must be allowed, got %d", rec.Code)
	}
}

func TestLeaderboardNeedsKey(t *testing.T) {
	if rec := get(t, newTestRouter(t, sampleDay), "/api/v1/leaderboard", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("status = %d, want 401", rec.Code)
	}
}

func TestDeviceID(t *testing.T) {
	a, b := deviceID("tablet-1"), deviceID("tablet-2")
	if a == b || len(a) != 8 || deviceID("tablet-1") != a {
		t.Errorf("deviceID must be a stable 8-char hash that differs per key: %q %q", a, b)
	}
}
