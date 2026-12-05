package httpapi

import (
	"errors"
	"net/http"

	"jetbrillion/internal/session"
	"jetbrillion/internal/store"
)

type contactRequest struct {
	Email string `json:"email"`
}

// handleContact serves POST /api/v1/sessions/{id}/contact (§1.6).
// Sending it again overwrites the email, so retries are safe.
func handleContact(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req contactRequest
		if !decodeBody(w, r, &req) {
			return
		}

		err := d.Sessions.AttachContact(r.Context(), r.PathValue("id"), req.Email)
		var verr *session.ValidationError
		switch {
		case err == nil:
			w.WriteHeader(http.StatusNoContent)
		case errors.As(err, &verr):
			details := make([]ErrorDetail, len(verr.Fields))
			for i, f := range verr.Fields {
				details[i] = ErrorDetail{Field: f.Field, Reason: f.Reason}
			}
			writeError(w, http.StatusBadRequest, CodeValidationFailed, verr.Error(), details...)
		case errors.Is(err, store.ErrNotFound):
			writeError(w, http.StatusNotFound, CodeNotFound, "session is not stored yet; send the session first")
		default:
			internalError(w, r, err)
		}
	}
}
