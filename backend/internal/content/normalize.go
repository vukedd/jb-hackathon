package content

import (
	"strings"
	"unicode"

	"golang.org/x/text/unicode/norm"
)

// Normalize implements plan §1.8. The client's normalize.ts must produce exactly
// the same output; both are checked against contract/normalize_cases.json.
//
//  1. Unicode NFKD, then drop combining marks ("é" -> "e").
//  2. Lowercase.
//  3. Keep only a-z, 0-9, '+' and '#'.
//
// An empty result means "no input".
func Normalize(s string) string {
	var b strings.Builder
	for _, r := range norm.NFKD.String(s) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		r = unicode.ToLower(r)
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') || r == '+' || r == '#' {
			b.WriteRune(r)
		}
	}
	return b.String()
}
