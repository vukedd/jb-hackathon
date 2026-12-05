package httpapi

import (
	"crypto/subtle"
	"errors"
	"net/http"

	"jetbrillion/internal/session"
	"jetbrillion/internal/store"
)

// requireAdminKey guards admin endpoints with X-Admin-Key (plan §1.1, §1.9).
// With no ADMIN_KEY configured, admin endpoints do not exist (404).
// The compare is constant-time so response time does not leak the key.
func requireAdminKey(adminKey string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if adminKey == "" {
			handleNotFound(w, r)
			return
		}
		got := r.Header.Get("X-Admin-Key")
		if got == "" || subtle.ConstantTimeCompare([]byte(adminKey), []byte(got)) != 1 {
			writeError(w, http.StatusUnauthorized, CodeUnauthorized, "missing or invalid X-Admin-Key header")
			return
		}
		next.ServeHTTP(w, r)
	})
}

// handleHideSession serves POST /api/v1/admin/sessions/{id}/hide (§1.9).
// Hiding twice is fine (204 both times).
func handleHideSession(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		err := d.Sessions.HideSession(r.Context(), r.PathValue("id"))
		var verr *session.ValidationError
		switch {
		case err == nil:
			w.WriteHeader(http.StatusNoContent)
		case errors.As(err, &verr):
			writeError(w, http.StatusBadRequest, CodeValidationFailed, verr.Error(),
				ErrorDetail{Field: verr.Fields[0].Field, Reason: verr.Fields[0].Reason})
		case errors.Is(err, store.ErrNotFound):
			writeError(w, http.StatusNotFound, CodeNotFound, "session not found")
		default:
			internalError(w, r, err)
		}
	}
}
