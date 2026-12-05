package httpapi

import (
	"context"
	"net/http"
	"reflect"
	"strings"
	"testing"
)

func TestContactFlow(t *testing.T) {
	h, st := newTestRouterWithStore(t, sampleDay)
	url := "/api/v1/sessions/" + id1 + "/contact"

	// Contact before the session: 404, the client keeps it queued.
	rec := post(t, h, url, testKey, `{"email":"ana@example.com"}`)
	if rec.Code != http.StatusNotFound || decodeError(t, rec).Error.Code != CodeNotFound {
		t.Fatalf("before session: %d %s, want 404 not_found", rec.Code, rec.Body.String())
	}

	if rec := post(t, h, "/api/v1/sessions", testKey, submission(id1, "2026-12-10T09:16:41.877Z")); rec.Code != http.StatusCreated {
		t.Fatalf("submit: %d %s", rec.Code, rec.Body.String())
	}

	for _, email := range []string{"ana@example.com", "ana@example.com", "ana.new@example.com"} { // retry, then overwrite
		rec := post(t, h, url, testKey, `{"email":"`+email+`"}`)
		if rec.Code != http.StatusNoContent || rec.Body.Len() != 0 {
			t.Fatalf("contact %s: %d %q, want 204 with empty body", email, rec.Code, rec.Body.String())
		}
	}

	contacts, err := st.ListContacts(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(contacts) != 1 || contacts[0].Email != "ana.new@example.com" {
		t.Errorf("contacts = %+v", contacts)
	}

	// Emails are never returned by any public endpoint.
	lb := get(t, h, "/api/v1/leaderboard?date=2026-12-10", testKey)
	if strings.Contains(lb.Body.String(), "example.com") || strings.Contains(lb.Body.String(), "email") {
		t.Errorf("leaderboard leaks the email: %s", lb.Body.String())
	}
}

func TestContactErrors(t *testing.T) {
	h := newTestRouter(t, sampleDay)
	if rec := post(t, h, "/api/v1/sessions", testKey, submission(id1, "2026-12-10T09:16:41.877Z")); rec.Code != http.StatusCreated {
		t.Fatal(rec.Body.String())
	}
	url := "/api/v1/sessions/" + id1 + "/contact"

	cases := []struct {
		name, url, key, body string
		wantStatus           int
		wantDetail           *ErrorDetail
	}{
		{"no key", url, "", `{"email":"ana@example.com"}`, 401, nil},
		{"invalid email", url, testKey, `{"email":"not-an-email"}`, 400, &ErrorDetail{"email", "invalid_email"}},
		{"missing email", url, testKey, `{}`, 400, &ErrorDetail{"email", "invalid_email"}},
		{"display name", url, testKey, `{"email":"Ana <ana@example.com>"}`, 400, &ErrorDetail{"email", "invalid_email"}},
		{"unknown field", url, testKey, `{"email":"ana@example.com","consent":true}`, 400, nil},
		{"bad session id", "/api/v1/sessions/123/contact", testKey, `{"email":"ana@example.com"}`, 400, &ErrorDetail{"id", "invalid_uuid"}},
		{"too large", url, testKey, `{"email":"` + strings.Repeat("a", 70_000) + `@x.com"}`, 413, nil},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			rec := post(t, h, tc.url, tc.key, tc.body)
			if rec.Code != tc.wantStatus {
				t.Fatalf("status = %d, want %d (body %s)", rec.Code, tc.wantStatus, rec.Body.String())
			}
			if tc.wantDetail != nil {
				if got := decodeError(t, rec).Error.Details; !reflect.DeepEqual(got, []ErrorDetail{*tc.wantDetail}) {
					t.Errorf("details = %+v, want [%+v]", got, *tc.wantDetail)
				}
			}
			if strings.Contains(rec.Body.String(), "example.com") {
				t.Errorf("error response echoes the email: %s", rec.Body.String())
			}
		})
	}
}
