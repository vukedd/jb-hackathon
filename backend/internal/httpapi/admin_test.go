package httpapi

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

const adminKey = "admin-secret"

func withAdmin(key string) func(*Deps) { return func(d *Deps) { d.AdminKey = key } }

func hide(t *testing.T, h http.Handler, id, key string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/sessions/"+id+"/hide", nil)
	if key != "" {
		req.Header.Set("X-Admin-Key", key)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestAdminHide(t *testing.T) {
	h, _ := newTestRouterWithStore(t, sampleDay, withAdmin(adminKey))
	if rec := post(t, h, "/api/v1/sessions", testKey, submission(id1, "2026-12-10T09:16:41.877Z")); rec.Code != http.StatusCreated {
		t.Fatal(rec.Body.String())
	}
	if !strings.Contains(get(t, h, "/api/v1/leaderboard", testKey).Body.String(), id1) {
		t.Fatal("session should be on the leaderboard before hiding")
	}

	for range 2 { // hiding twice is fine
		if rec := hide(t, h, id1, adminKey); rec.Code != http.StatusNoContent {
			t.Fatalf("hide = %d %s, want 204", rec.Code, rec.Body.String())
		}
	}
	if body := get(t, h, "/api/v1/leaderboard", testKey).Body.String(); strings.Contains(body, id1) {
		t.Errorf("hidden session still on the leaderboard: %s", body)
	}

	// A retry of the hidden session from a tablet still gets 200, not a new entry.
	if rec := post(t, h, "/api/v1/sessions", testKey, submission(id1, "2026-12-10T09:16:41.877Z")); rec.Code != http.StatusOK {
		t.Errorf("retry of a hidden session = %d, want 200", rec.Code)
	}
}

func TestAdminErrors(t *testing.T) {
	h, _ := newTestRouterWithStore(t, sampleDay, withAdmin(adminKey))
	cases := []struct {
		name, id, key string
		want          int
		wantDetail    *ErrorDetail
	}{
		{"no admin key", id1, "", 401, nil},
		{"wrong admin key", id1, "guess", 401, nil},
		{"device key is not an admin key", id1, testKey, 401, nil},
		{"unknown session", id2, adminKey, 404, nil},
		{"bad id", "123", adminKey, 400, &ErrorDetail{"id", "invalid_uuid"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := hide(t, h, tc.id, tc.key)
			if rec.Code != tc.want {
				t.Fatalf("status = %d, want %d (%s)", rec.Code, tc.want, rec.Body.String())
			}
			if tc.wantDetail != nil && !reflect.DeepEqual(decodeError(t, rec).Error.Details, []ErrorDetail{*tc.wantDetail}) {
				t.Errorf("details = %s", rec.Body.String())
			}
		})
	}

	// The device key on the X-Device-Key header does not open admin either.
	req := httptest.NewRequest(http.MethodPost, "/api/v1/admin/sessions/"+id1+"/hide", nil)
	req.Header.Set("X-Device-Key", testKey)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Errorf("device key on admin endpoint = %d, want 401", rec.Code)
	}
}

func TestAdminDisabledWithoutKey(t *testing.T) {
	h, _ := newTestRouterWithStore(t, sampleDay) // no ADMIN_KEY
	for _, key := range []string{"", "anything"} {
		if rec := hide(t, h, id1, key); rec.Code != http.StatusNotFound {
			t.Errorf("key %q: status = %d, want 404 (admin disabled)", key, rec.Code)
		}
	}
}
