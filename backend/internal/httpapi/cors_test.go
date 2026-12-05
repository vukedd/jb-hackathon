package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

const devOrigin = "http://localhost:4200"

func corsRequest(t *testing.T, h http.Handler, method, origin string, preflight bool) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, "/api/v1/leaderboard", nil)
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	if preflight {
		req.Header.Set("Access-Control-Request-Method", "GET")
		req.Header.Set("Access-Control-Request-Headers", "content-type")
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestCORS(t *testing.T) {
	h := NewRouter(Deps{CORSOrigin: devOrigin, Content: nil})

	// Preflight from the allowed origin: 204.
	rec := corsRequest(t, h, http.MethodOptions, devOrigin, true)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("preflight = %d, want 204", rec.Code)
	}
	if rec.Header().Get("Access-Control-Allow-Origin") != devOrigin ||
		rec.Header().Get("Access-Control-Allow-Headers") != "Content-Type" {
		t.Errorf("preflight headers = %v", rec.Header())
	}

	// Preflight from another origin gets no CORS headers (the browser blocks it).
	rec = corsRequest(t, h, http.MethodOptions, "https://evil.example", true)
	if rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Errorf("other origin got Allow-Origin %q", rec.Header().Get("Access-Control-Allow-Origin"))
	}
}

func TestCORSOnRealRequest(t *testing.T) {
	h := newTestRouterWithCORS(t)
	rec := corsRequest(t, h, http.MethodGet, devOrigin, false)
	if rec.Code != http.StatusOK || rec.Header().Get("Access-Control-Allow-Origin") != devOrigin {
		t.Errorf("GET = %d, Allow-Origin %q", rec.Code, rec.Header().Get("Access-Control-Allow-Origin"))
	}
}

func TestNoCORSByDefault(t *testing.T) {
	rec := corsRequest(t, newTestRouter(t, sampleDay), http.MethodGet, devOrigin, false)
	if rec.Header().Get("Access-Control-Allow-Origin") != "" {
		t.Error("CORS headers sent although CORS_ORIGIN is empty")
	}
}

func newTestRouterWithCORS(t *testing.T) http.Handler {
	t.Helper()
	h, _ := newTestRouterWithStore(t, sampleDay)
	return cors(devOrigin, h)
}
