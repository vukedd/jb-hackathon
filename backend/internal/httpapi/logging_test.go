package httpapi

import (
	"bytes"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// captureLogs redirects slog to a buffer for the duration of the test.
func captureLogs(t *testing.T, level slog.Level) *bytes.Buffer {
	t.Helper()
	var buf bytes.Buffer
	old := slog.Default()
	slog.SetDefault(slog.New(slog.NewTextHandler(&buf, &slog.HandlerOptions{Level: level})))
	t.Cleanup(func() { slog.SetDefault(old) })
	return &buf
}

func TestRequestLogging(t *testing.T) {
	logs := captureLogs(t, slog.LevelInfo)
	h := newTestRouter(t, sampleDay)

	get(t, h, "/api/v1/leaderboard", testKey)
	get(t, h, "/api/v1/leaderboard", "")
	get(t, h, "/healthz", "") // debug level: not shown at info

	out := logs.String()
	for _, want := range []string{
		"method=GET path=/api/v1/leaderboard status=200",
		"method=GET path=/api/v1/leaderboard status=401",
	} {
		if !strings.Contains(out, want) {
			t.Errorf("logs do not contain %q:\n%s", want, out)
		}
	}
	if strings.Contains(out, "/healthz") {
		t.Errorf("/healthz must be logged at debug level only:\n%s", out)
	}
}

func TestLogsContainNoPersonalData(t *testing.T) {
	logs := captureLogs(t, slog.LevelDebug)
	h := newTestRouter(t, sampleDay)

	post(t, h, "/api/v1/sessions", testKey, submission(id1, "2026-12-10T09:16:41.877Z"))
	post(t, h, "/api/v1/sessions/"+id1+"/contact", testKey, `{"email":"secret.person@example.com"}`)
	post(t, h, "/api/v1/sessions/"+id1+"/contact", testKey, `{"email":"broken"}`)

	out := logs.String()
	for _, secret := range []string{"secret.person", "example.com", testKey, "ana_dev"} {
		if strings.Contains(out, secret) {
			t.Errorf("logs contain %q:\n%s", secret, out)
		}
	}
}

func TestRecoverPanics(t *testing.T) {
	logs := captureLogs(t, slog.LevelInfo)
	h := logRequests(recoverPanics(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		panic("boom")
	})))

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/x", nil))
	if rec.Code != http.StatusInternalServerError || decodeError(t, rec).Error.Code != CodeInternal {
		t.Fatalf("status = %d body = %s, want 500 internal", rec.Code, rec.Body.String())
	}
	if out := logs.String(); !strings.Contains(out, "panic=boom") || !strings.Contains(out, "status=500") {
		t.Errorf("panic not logged:\n%s", out)
	}
}
