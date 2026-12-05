package content

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"
)

// writeSets creates dir/sets/<name> files and returns dir.
func writeSets(t *testing.T, files map[string]string) string {
	t.Helper()
	dir := t.TempDir()
	if err := os.Mkdir(filepath.Join(dir, "sets"), 0o755); err != nil {
		t.Fatal(err)
	}
	for name, body := range files {
		if err := os.WriteFile(filepath.Join(dir, "sets", name), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return dir
}

func setFor(date string) string {
	return strings.ReplaceAll(validSet, "2026-12-10", date)
}

func TestLoadAndRange(t *testing.T) {
	dir := writeSets(t, map[string]string{
		"2026-12-10.yaml": setFor("2026-12-10"),
		"2026-12-11.yaml": setFor("2026-12-11"),
		"2026-12-13.yaml": setFor("2026-12-13"),
		"README.md":       "notes",
		".DS_Store":       "junk",
	})
	lib, rep := Load(dir, testRules)
	if !rep.OK() {
		t.Fatal(rep.Errors)
	}
	if !containsMsg(rep.Warnings, "README.md: ignored") {
		t.Errorf("warnings = %q, want one about README.md", rep.Warnings)
	}
	if got := lib.Dates(); !slices.Equal(got, []string{"2026-12-10", "2026-12-11", "2026-12-13"}) {
		t.Errorf("Dates() = %v", got)
	}
	if s, ok := lib.Get("2026-12-11"); !ok || s.ID != "2026-12-11" {
		t.Errorf("Get(2026-12-11) = %v, %v", s, ok)
	}
	if _, ok := lib.Get("2026-12-12"); ok {
		t.Error("Get(2026-12-12) should not exist")
	}

	day := func(s string) time.Time { d, _ := time.Parse(DateLayout, s); return d }
	cases := []struct {
		from string
		days int
		want []string
	}{
		{"2026-12-10", 3, []string{"2026-12-10", "2026-12-11"}}, // 12th missing: omitted
		{"2026-12-11", 3, []string{"2026-12-11", "2026-12-13"}},
		{"2026-12-10", 1, []string{"2026-12-10"}},
		{"2026-12-09", 1, nil},
		{"2026-12-12", 7, []string{"2026-12-13"}},
		{"2026-12-31", 7, nil}, // crosses into the next year without problems
	}
	for _, tc := range cases {
		var got []string
		for _, s := range lib.Range(day(tc.from), tc.days) {
			got = append(got, s.Date)
		}
		if !slices.Equal(got, tc.want) {
			t.Errorf("Range(%s, %d) = %v, want %v", tc.from, tc.days, got, tc.want)
		}
	}
}

func TestLoadCollectsAllErrors(t *testing.T) {
	dir := writeSets(t, map[string]string{
		"2026-12-10.yaml": setFor("2026-12-10"),
		"2026-12-11.yaml": strings.Replace(setFor("2026-12-11"), `tier: "medior"`, `tier: "boss"`, 1),
		"2026-12-12.yaml": setFor("2026-12-13"), // date does not match file name
	})
	lib, rep := Load(dir, testRules)
	if lib != nil {
		t.Error("Library must be nil when content is invalid")
	}
	if len(rep.Errors) != 2 {
		t.Fatalf("want 2 errors (one per bad file), got %q", rep.Errors)
	}
	if !strings.HasPrefix(rep.Errors[0], "2026-12-11.yaml: ") || !strings.HasPrefix(rep.Errors[1], "2026-12-12.yaml: ") {
		t.Errorf("errors must start with the file name: %q", rep.Errors)
	}
}

func TestLoadMissingDir(t *testing.T) {
	lib, rep := Load(filepath.Join(t.TempDir(), "nope"), testRules)
	if lib != nil || rep.OK() {
		t.Fatal("a missing content folder must be an error")
	}
}

func TestLoadEmptyDirWarns(t *testing.T) {
	lib, rep := Load(writeSets(t, nil), testRules)
	if lib == nil || !rep.OK() {
		t.Fatalf("an empty folder is valid: %v", rep.Errors)
	}
	if !containsMsg(rep.Warnings, "no question sets found") {
		t.Errorf("warnings = %q", rep.Warnings)
	}
}

// TestRealContentIsValid checks the repository's content/ folder with the real rules.
func TestRealContentIsValid(t *testing.T) {
	rules := testRules
	rules.QuestionsPerSession = 6
	lib, rep := Load(filepath.Join("..", "..", "..", "content"), rules)
	if !rep.OK() {
		t.Fatalf("content/ is invalid:\n%s", strings.Join(rep.Errors, "\n"))
	}
	if len(lib.Dates()) == 0 {
		t.Fatal("content/ has no sets")
	}
}
