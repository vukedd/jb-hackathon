package httpapi

import (
	"net/http"
	"strconv"
	"time"

	"jetbrillion/internal/content"
	"jetbrillion/internal/game"
)

// handleLeaderboard serves GET /api/v1/leaderboard?date=YYYY-MM-DD&limit=N (§1.7).
func handleLeaderboard(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()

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

		limit := game.LeaderboardSize
		if s := q.Get("limit"); s != "" {
			n, err := strconv.Atoi(s)
			if err != nil || n < 1 || n > game.LeaderboardMaxLimit {
				writeError(w, http.StatusBadRequest, CodeValidationFailed,
					"limit must be a whole number from 1 to "+strconv.Itoa(game.LeaderboardMaxLimit),
					ErrorDetail{Field: "limit", Reason: "out_of_range"})
				return
			}
			limit = n
		}

		entries, err := d.Sessions.Leaderboard(r.Context(), date, limit)
		if err != nil {
			internalError(w, r, err)
			return
		}

		resp := leaderboardResponse{Date: date, Entries: make([]leaderboardEntryDTO, len(entries))}
		for i, e := range entries {
			resp.Entries[i] = leaderboardEntryDTO{
				ID:         e.ID,
				Username:   e.Username,
				Distance:   e.Distance,
				FinishedAt: formatTimestamp(e.FinishedAt),
			}
		}
		writeJSON(w, http.StatusOK, resp)
	}
}

// formatTimestamp renders RFC 3339 UTC with milliseconds, e.g. 2026-12-10T09:16:41.877Z.
func formatTimestamp(t time.Time) string {
	return t.UTC().Format("2006-01-02T15:04:05.000Z07:00")
}
