// Package httpapi exposes the API from plan Part 1 over net/http.
package httpapi

import (
	"io/fs"
	"net/http"
	"time"

	"jetbrillion/internal/content"
	"jetbrillion/internal/session"
)

// Deps is everything the handlers need.
type Deps struct {
	Content    *content.Library
	Sessions   *session.Service
	AdminKey   string           // empty = admin endpoints disabled
	Location   *time.Location   // defines "today"; nil = UTC
	Now        func() time.Time // nil = time.Now (tests inject a fixed clock)
	Static     fs.FS            // built Angular app; nil = API only
	CORSOrigin string           // extra allowed origin; empty = no CORS
}

// NewRouter returns the HTTP handler for the whole API.
func NewRouter(d Deps) http.Handler {
	if d.Now == nil {
		d.Now = time.Now
	}
	if d.Location == nil {
		d.Location = time.UTC
	}

	// /api/v1 is open: players join from their own phones via a QR code, so
	// there is no shared secret to send (see JETBRILLION_PLAN.md §1.1).
	api := http.NewServeMux()
	api.HandleFunc("GET /api/v1/question-sets", handleQuestionSets(d))
	api.HandleFunc("POST /api/v1/sessions", handleSubmitSession(d))
	api.HandleFunc("POST /api/v1/sessions/{id}/contact", handleContact(d))
	api.HandleFunc("GET /api/v1/leaderboard", handleLeaderboard(d))
	api.HandleFunc("GET /api/v1/usernames/available", handleUsernameAvailable(d))
	api.HandleFunc("/api/v1/", handleNotFound)

	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", handleHealthz)
	mux.Handle("/api/v1/", api)
	// Admin needs X-Admin-Key; this pattern is more specific than /api/v1/.
	mux.Handle("POST /api/v1/admin/sessions/{id}/hide", requireAdminKey(d.AdminKey, handleHideSession(d)))
	mux.HandleFunc("/api/", handleNotFound) // e.g. /api/v2: JSON 404, never the SPA
	if d.Static != nil {
		mux.Handle("/", spaHandler(d.Static))
	}
	return logRequests(recoverPanics(cors(d.CORSOrigin, mux)))
}

func handleHealthz(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

func handleNotFound(w http.ResponseWriter, r *http.Request) {
	writeError(w, http.StatusNotFound, CodeNotFound, "no endpoint "+r.Method+" "+r.URL.Path)
}
