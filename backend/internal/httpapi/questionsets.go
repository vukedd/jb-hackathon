package httpapi

import (
	"net/http"
	"strconv"
	"time"

	"jetbrillion/internal/content"
	"jetbrillion/internal/game"
)

const (
	defaultDays = 3
	maxDays     = 7
)

// handleQuestionSets serves GET /api/v1/question-sets?from=YYYY-MM-DD&days=N (§1.4).
func handleQuestionSets(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()

		from := today(d)
		if s := q.Get("from"); s != "" {
			t, err := time.Parse(content.DateLayout, s)
			if err != nil {
				writeError(w, http.StatusBadRequest, CodeValidationFailed,
					"from must be a date in YYYY-MM-DD format",
					ErrorDetail{Field: "from", Reason: "invalid_date"})
				return
			}
			from = t
		}

		days := defaultDays
		if s := q.Get("days"); s != "" {
			n, err := strconv.Atoi(s)
			if err != nil || n < 1 || n > maxDays {
				writeError(w, http.StatusBadRequest, CodeValidationFailed,
					"days must be a whole number from 1 to "+strconv.Itoa(maxDays),
					ErrorDetail{Field: "days", Reason: "out_of_range"})
				return
			}
			days = n
		}

		resp := questionSetsResponse{
			Tiers: toTierDTOs(game.Tiers()),
			Sets:  []questionSetDTO{}, // [] rather than null when no date has a set
		}
		for _, s := range d.Content.Range(from, days) {
			resp.Sets = append(resp.Sets, toQuestionSetDTO(s))
		}
		writeJSON(w, http.StatusOK, resp)
	}
}

// today returns the current calendar date in the configured time zone
// (Europe/Belgrade), not the server's local zone.
func today(d Deps) time.Time {
	y, m, day := d.Now().In(d.Location).Date()
	return time.Date(y, m, day, 0, 0, 0, 0, time.UTC)
}
