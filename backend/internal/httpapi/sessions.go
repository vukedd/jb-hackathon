package httpapi

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"

	"jetbrillion/internal/session"
)

const maxBodyBytes = 64 << 10 // 64 KB (plan §1.2)

// handleSubmitSession serves POST /api/v1/sessions (§1.5).
func handleSubmitSession(d Deps) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req submitSessionRequest
		if !decodeBody(w, r, &req) {
			return
		}

		sess, created, err := d.Sessions.Submit(r.Context(), req.toSubmission(), deviceFrom(r.Context()))
		var verr *session.ValidationError
		switch {
		case errors.As(err, &verr):
			details := make([]ErrorDetail, len(verr.Fields))
			for i, f := range verr.Fields {
				details[i] = ErrorDetail{Field: f.Field, Reason: f.Reason}
			}
			writeError(w, http.StatusBadRequest, CodeValidationFailed, verr.Error(), details...)
			return
		case err != nil:
			internalError(w, r, err)
			return
		}

		status := http.StatusOK // already stored: idempotent retry
		if created {
			status = http.StatusCreated
		}
		writeJSON(w, status, submitSessionResponse{ID: sess.ID, Distance: sess.Distance})
	}
}

// decodeBody reads a JSON body of at most maxBodyBytes, rejecting unknown
// fields. It writes the error response and returns false on failure.
func decodeBody(w http.ResponseWriter, r *http.Request, v any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBodyBytes))
	dec.DisallowUnknownFields()

	err := dec.Decode(v)
	if err == nil && dec.More() {
		err = errors.New("unexpected data after the JSON object")
	}
	if err == nil {
		return true
	}

	var tooLarge *http.MaxBytesError
	switch {
	case errors.As(err, &tooLarge):
		writeError(w, http.StatusRequestEntityTooLarge, CodePayloadTooLarge,
			fmt.Sprintf("request body is larger than %d bytes", maxBodyBytes))
	case errors.Is(err, io.EOF):
		writeError(w, http.StatusBadRequest, CodeValidationFailed, "request body is empty")
	default:
		writeError(w, http.StatusBadRequest, CodeValidationFailed, "invalid JSON body: "+err.Error())
	}
	return false
}

func internalError(w http.ResponseWriter, r *http.Request, err error) {
	slog.Error("request failed", "method", r.Method, "path", r.URL.Path, "err", err)
	writeError(w, http.StatusInternalServerError, CodeInternal, "internal server error")
}
