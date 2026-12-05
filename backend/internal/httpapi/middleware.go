package httpapi

import (
	"context"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/hex"
	"net/http"
)

type ctxKey int

const deviceCtxKey ctxKey = iota

// requireDeviceKey rejects requests without a valid X-Device-Key (plan §1.1).
// On success it stores the device's ID (see deviceID) in the request context.
func requireDeviceKey(keys []string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := r.Header.Get("X-Device-Key")
		if got == "" {
			writeError(w, http.StatusUnauthorized, CodeUnauthorized, "missing X-Device-Key header")
			return
		}
		if !validKey(keys, got) {
			writeError(w, http.StatusUnauthorized, CodeUnauthorized, "invalid device key")
			return
		}
		ctx := context.WithValue(r.Context(), deviceCtxKey, deviceID(got))
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// validKey compares in constant time so the response time does not leak
// how much of a key was right.
func validKey(keys []string, got string) bool {
	ok := false
	for _, k := range keys {
		if subtle.ConstantTimeCompare([]byte(k), []byte(got)) == 1 {
			ok = true
		}
	}
	return ok
}

// deviceID is what gets stored in sessions.device: the first 8 hex characters
// of SHA-256 of the key. Tablets stay distinguishable, but a copy of the
// database does not reveal working keys.
func deviceID(key string) string {
	sum := sha256.Sum256([]byte(key))
	return hex.EncodeToString(sum[:4])
}

func deviceFrom(ctx context.Context) string {
	d, _ := ctx.Value(deviceCtxKey).(string)
	return d
}
