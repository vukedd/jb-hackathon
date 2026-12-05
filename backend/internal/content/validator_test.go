package content

import (
	"strings"
	"testing"
)

// testRules uses 2 questions per set to keep the YAML in tests short.
var testRules = Rules{
	QuestionsPerSession: 2,
	Tiers:               []string{"student", "intern", "junior", "medior", "senior", "staff", "jetbrillion"},
	MinAnswers:          3,
}

const validSet = `
id: "2026-12-10"
date: "2026-12-10"
questions:
  - id: "git-commands"
    category: "CS"
    prompt: "Name a Git command"
    ignorePrefixes: ["git"]
    answers:
      - { text: "clone",       tier: "student" }
      - { text: "cherry-pick", tier: "medior" }
      - { text: "rerere",      tier: "jetbrillion", aliases: ["reuse recorded resolution"] }
  - id: "languages"
    category: "CS"
    prompt: "Name a programming language"
    answers:
      - { text: "C",   tier: "student" }
      - { text: "C++", tier: "intern" }
      - { text: "C#",  tier: "junior" }
`

func TestParseValidSet(t *testing.T) {
	set, errs, warns := parseSet("2026-12-10.yaml", []byte(validSet), testRules)
	if len(errs) > 0 || len(warns) > 0 {
		t.Fatalf("errs=%v warns=%v", errs, warns)
	}
	if set.ID != "2026-12-10" || set.Date != "2026-12-10" {
		t.Errorf("id/date = %q/%q", set.ID, set.Date)
	}
	if len(set.Version) != 8 {
		t.Errorf("version = %q, want 8 hex chars", set.Version)
	}

	q := set.Questions[0]
	if q.Position != 1 || set.Questions[1].Position != 2 {
		t.Errorf("positions = %d, %d", q.Position, set.Questions[1].Position)
	}
	if got := q.Answers[1].ID; got != "cherrypick" {
		t.Errorf("answer id = %q, want cherrypick (normalized text)", got)
	}
	if q.Answers[0].Aliases == nil || set.Questions[1].IgnorePrefixes == nil {
		t.Error("missing lists must become empty slices, not nil (JSON [] instead of null)")
	}
	ids := []string{set.Questions[1].Answers[0].ID, set.Questions[1].Answers[1].ID, set.Questions[1].Answers[2].ID}
	if strings.Join(ids, " ") != "c c++ c#" {
		t.Errorf("C/C++/C# ids = %v", ids)
	}
	if a, ok := q.Answer("rerere"); !ok || a.Tier != "jetbrillion" {
		t.Errorf("Answer(rerere) = %+v, %v", a, ok)
	}
	if _, ok := q.Answer("push"); ok {
		t.Error("Answer(push) should not be found")
	}
}

func TestValidatorErrors(t *testing.T) {
	cases := []struct {
		name    string
		file    string
		mutate  func(string) string
		wantErr string
	}{
		{"id differs from date", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `id: "2026-12-10"`, `id: "2026-12-11"`, 1) },
			`must equal date`},
		{"date differs from file name", "2026-12-11.yaml",
			func(s string) string { return s },
			`must equal the file name`},
		{"invalid date", "2026-13-40.yaml",
			func(s string) string { return strings.ReplaceAll(s, "2026-12-10", "2026-13-40") },
			`not a valid YYYY-MM-DD date`},
		{"missing id", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `id: "2026-12-10"`, ``, 1) },
			`id is required`},
		{"wrong question count", "2026-12-10.yaml",
			func(s string) string { return s[:strings.Index(s, `  - id: "languages"`)] },
			`has 1 questions, want exactly 2`},
		{"duplicate question id", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `id: "languages"`, `id: "git-commands"`, 1) },
			`duplicate question id`},
		{"empty prompt", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `"Name a Git command"`, `"  "`, 1) },
			`prompt is required`},
		{"empty category", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `category: "CS"`, `category: ""`, 1) },
			`category is required`},
		{"unknown tier", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `tier: "medior"`, `tier: "principal"`, 1) },
			`unknown tier "principal"`},
		{"two answers collide", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `text: "rerere"`, `text: "Cherry Pick"`, 1) },
			`"cherry-pick" and "Cherry Pick" both normalize to "cherrypick"`},
		{"alias collides with other answer", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `"reuse recorded resolution"`, `"clone"`, 1) },
			`both normalize to "clone"`},
		{"text empty after normalization", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `text: "clone"`, `text: "αβγ"`, 1) },
			`"αβγ" is empty after normalization`},
		{"no answers", "2026-12-10.yaml",
			func(s string) string {
				i := strings.Index(s, "      - { text: \"C\"")
				return s[:i]
			},
			`has no answers`},
		{"empty ignorePrefix", "2026-12-10.yaml",
			func(s string) string { return strings.Replace(s, `["git"]`, `["--"]`, 1) },
			`ignorePrefix "--" is empty`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, errs, _ := parseSet(tc.file, []byte(tc.mutate(validSet)), testRules)
			if !containsMsg(errs, tc.wantErr) {
				t.Fatalf("errors %q do not mention %q", errs, tc.wantErr)
			}
		})
	}
}

func TestValidatorWarnsOnFewAnswers(t *testing.T) {
	rules := testRules
	rules.MinAnswers = 30
	_, errs, warns := parseSet("2026-12-10.yaml", []byte(validSet), rules)
	if len(errs) > 0 {
		t.Fatalf("few answers must be a warning, not an error: %v", errs)
	}
	if len(warns) != 2 || !containsMsg(warns, "only 3 answers (recommended at least 30)") {
		t.Errorf("warns = %q", warns)
	}
}

func TestParseRejectsBadYAML(t *testing.T) {
	cases := map[string]struct{ yaml, want string }{
		"unknown field (typo)": {strings.Replace(validSet, "aliases:", "alias:", 1), `field alias not found`},
		"derived field set":    {strings.Replace(validSet, `date: "2026-12-10"`, "date: \"2026-12-10\"\nversion: \"x\"", 1), `field version not found`},
		"syntax error":         {"id: [unclosed", "invalid YAML"},
		"empty file":           {"", "file is empty"},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			set, errs, _ := parseSet("2026-12-10.yaml", []byte(tc.yaml), testRules)
			if !containsMsg(errs, tc.want) {
				t.Fatalf("errors %q do not mention %q", errs, tc.want)
			}
			if set != nil && len(errs) == 0 {
				t.Fatal("expected no valid set")
			}
		})
	}
}

func TestVersionTracksContent(t *testing.T) {
	a, _, _ := parseSet("2026-12-10.yaml", []byte(validSet), testRules)
	b, _, _ := parseSet("2026-12-10.yaml", []byte(validSet), testRules)
	if a.Version != b.Version {
		t.Fatalf("same content, different versions: %s vs %s", a.Version, b.Version)
	}

	changes := map[string]string{
		"tier":   strings.Replace(validSet, `tier: "medior"`, `tier: "senior"`, 1),
		"alias":  strings.Replace(validSet, `"reuse recorded resolution"`, `"reuse recorded resolutions"`, 1),
		"prompt": strings.Replace(validSet, `"Name a Git command"`, `"Name a git command"`, 1),
		"answer": strings.Replace(validSet, `      - { text: "C",`, "      - { text: \"Go\", tier: \"student\" }\n      - { text: \"C\",", 1),
	}
	for what, y := range changes {
		c, errs, _ := parseSet("2026-12-10.yaml", []byte(y), testRules)
		if len(errs) > 0 {
			t.Fatalf("%s: %v", what, errs)
		}
		if c.Version == a.Version {
			t.Errorf("changing the %s did not change the version", what)
		}
	}

	// Formatting-only changes (comments, spacing) must not change the version.
	reformatted := "# a comment\n" + strings.ReplaceAll(validSet, `"clone",       tier`, `"clone", tier`)
	d, _, _ := parseSet("2026-12-10.yaml", []byte(reformatted), testRules)
	if d.Version != a.Version {
		t.Error("a formatting-only change changed the version")
	}
}

func containsMsg(msgs []string, sub string) bool {
	for _, m := range msgs {
		if strings.Contains(m, sub) {
			return true
		}
	}
	return false
}
