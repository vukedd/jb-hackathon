package session

import "testing"

// Same cases as usernameKey() in frontend/src/app/core/config/username-rules.spec.ts.
func TestUsernameKey(t *testing.T) {
	cases := []struct{ in, want string }{
		{"Andrija 1", "andrija1"},
		{"ANDRIJA-1", "andrija1"},
		{"andrija_1", "andrija1"},
		{"José", "jose"},
		{"Đorđe", "đorđe"},
		{"Марко", "марко"},
		{"Петар", "петар"},
		{"  ana  dev ", "anadev"},
	}
	for _, tc := range cases {
		if got := UsernameKey(tc.in); got != tc.want {
			t.Errorf("UsernameKey(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}
