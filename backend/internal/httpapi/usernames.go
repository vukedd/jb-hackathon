package httpapi

import (
	"net/http"
	"strings"
	"time"

	"jetbrillion/internal/content"
)

type usernameAvailableResponse struct {
	Available bool `json:"available"`
}

// handleUsernameAvailable serves GET /api/v1/usernames/available?name=X&date=YYYY-MM-DD:
// {"available": false} when someone already played under that name (same UsernameKey) that day.
// The client asks before a game; offline it skips the check (the leaderboard then keeps
// one entry per name).
func handleUsernameAvailable(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		name := strings.TrimSpace(q.Get("name"))
		if name == "" {
			writeError(w, http.StatusBadRequest, CodeValidationFailed, "name is required",
				ErrorDetail{Field: "name", Reason: "required"})
			return
		}
		date := today(d).Format(content.DateLayout)
		if s := q.Get("date"); s != "" {
			if _, err := time.Parse(content.DateLayout, s); err != nil {
				writeError(w, http.StatusBadRequest, CodeValidationFailed,
					"date must be a date in YYYY-MM-DD format",
					ErrorDetail{Field: "date", Reason: "invalid_date"})
				return
			}
			date = s
		}
		ok, err := d.Sessions.UsernameAvailable(r.Context(), date, name)
		if err != nil {
			internalError(w, r, err)
			return
		}
		writeJSON(w, http.StatusOK, usernameAvailableResponse{Available: ok})
	}
}
