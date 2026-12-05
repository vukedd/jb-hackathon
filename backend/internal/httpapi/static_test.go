package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
)

var builtApp = fstest.MapFS{
	"index.html":           {Data: []byte("<!doctype html><title>Jetbrillion</title>")},
	"main-AB12CD.js":       {Data: []byte("console.log('app')")},
	"styles-EF34.css":      {Data: []byte("body{}")},
	"assets/kodee.svg":     {Data: []byte("<svg/>")},
	"ngsw-worker.js":       {Data: []byte("// service worker")},
	"manifest.webmanifest": {Data: []byte(`{"display":"fullscreen"}`)},
}

func newStaticRouter(t *testing.T) http.Handler {
	t.Helper()
	return NewRouter(Deps{DeviceKeys: []string{testKey}, Static: builtApp})
}

func TestStaticFiles(t *testing.T) {
	h := newStaticRouter(t)
	cases := []struct {
		path       string
		wantStatus int
		wantBody   string
		wantType   string
		noCache    bool
	}{
		{"/", 200, "<!doctype html>", "text/html", true},
		{"/index.html", 200, "<!doctype html>", "text/html", true}, // no redirect to /
		{"/main-AB12CD.js", 200, "console.log", "javascript", false},
		{"/styles-EF34.css", 200, "body{}", "text/css", false},
		{"/assets/kodee.svg", 200, "<svg/>", "image/svg+xml", false},
		{"/ngsw-worker.js", 200, "service worker", "javascript", true},
		// client-side routes fall back to index.html
		{"/leaderboard", 200, "<!doctype html>", "text/html", true},
		{"/setup", 200, "<!doctype html>", "text/html", true},
		{"/play/", 200, "<!doctype html>", "text/html", true},
		{"/assets", 200, "<!doctype html>", "text/html", true}, // a directory: no listing
		// missing files with an extension are real 404s, never HTML
		{"/main-OLD999.js", 404, "", "", false},
		{"/assets/missing.png", 404, "", "", false},
	}
	for _, tc := range cases {
		t.Run(tc.path, func(t *testing.T) {
			rec := get(t, h, tc.path, "")
			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d", rec.Code, tc.wantStatus)
			}
			if tc.wantStatus != 200 {
				return
			}
			if !strings.Contains(rec.Body.String(), tc.wantBody) {
				t.Errorf("body = %q, want it to contain %q", rec.Body.String(), tc.wantBody)
			}
			if ct := rec.Header().Get("Content-Type"); !strings.Contains(ct, tc.wantType) {
				t.Errorf("Content-Type = %q, want %q", ct, tc.wantType)
			}
			if got := rec.Header().Get("Cache-Control") == "no-cache"; got != tc.noCache {
				t.Errorf("no-cache = %v, want %v", got, tc.noCache)
			}
		})
	}
}

func TestStaticDoesNotShadowAPI(t *testing.T) {
	h := newStaticRouter(t)

	if rec := get(t, h, "/healthz", ""); rec.Code != 200 || !strings.Contains(rec.Body.String(), `"ok"`) {
		t.Errorf("/healthz = %d %s", rec.Code, rec.Body.String())
	}
	if rec := get(t, h, "/api/v1/question-sets", ""); rec.Code != 401 {
		t.Errorf("/api/v1 without key = %d, want 401 (not the SPA)", rec.Code)
	}
	for _, p := range []string{"/api/v2/anything", "/api/"} {
		rec := get(t, h, p, "")
		if rec.Code != 404 || decodeError(t, rec).Error.Code != CodeNotFound {
			t.Errorf("%s = %d %s, want JSON 404", p, rec.Code, rec.Body.String())
		}
	}
}

func TestStaticRejectsWrites(t *testing.T) {
	req := httptest.NewRequest(http.MethodPost, "/leaderboard", nil)
	rec := httptest.NewRecorder()
	newStaticRouter(t).ServeHTTP(rec, req)
	if rec.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST to the SPA = %d, want 405", rec.Code)
	}
}

func TestNoStaticDirMeansAPIOnly(t *testing.T) {
	if rec := get(t, NewRouter(Deps{}), "/", ""); rec.Code != 404 {
		t.Fatalf("/ without STATIC_DIR = %d, want 404", rec.Code)
	}
}

func TestStaticPathTraversal(t *testing.T) {
	// Layer 1: the router cleans ".." itself and redirects before any handler runs.
	rec := get(t, newStaticRouter(t), "/../../etc/passwd", "")
	if rec.Code != http.StatusTemporaryRedirect || rec.Header().Get("Location") != "/etc/passwd" {
		t.Errorf("router: %d Location=%q, want 307 to /etc/passwd", rec.Code, rec.Header().Get("Location"))
	}

	// Layer 2: even if a raw ".." path reached the handler, it stays inside the folder.
	for _, p := range []string{"/../../etc/passwd", "/assets/../../../etc/hosts.txt", "/../index.html"} {
		req := httptest.NewRequest(http.MethodGet, "/", nil)
		req.URL.Path = p
		rec := httptest.NewRecorder()
		spaHandler(builtApp).ServeHTTP(rec, req)
		if rec.Code == http.StatusOK && !strings.Contains(rec.Body.String(), "<!doctype html>") {
			t.Errorf("%s served something outside the app: %q", p, rec.Body.String())
		}
	}
}
