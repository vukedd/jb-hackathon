package content

import (
	"fmt"
	"slices"
	"strings"
	"time"
)

// Rules are the game rules the validator needs. The caller fills them from
// the game package, so content stays free of project dependencies.
type Rules struct {
	QuestionsPerSession int
	Tiers               []string // valid tier keys
	MinAnswers          int      // warn when a question has fewer answers (0 = no warning)
}

// validate applies the rules from plan §2.5 to one set. fileStem is the
// file name without ".yaml".
func validate(s *QuestionSet, fileStem string, rules Rules) (errs, warns []string) {
	errf := func(format string, a ...any) { errs = append(errs, fmt.Sprintf(format, a...)) }

	switch {
	case s.ID == "":
		errf("id is required")
	case s.ID != s.Date:
		errf("id %q must equal date %q", s.ID, s.Date)
	}
	if s.Date != fileStem {
		errf("date %q must equal the file name %q", s.Date, fileStem+".yaml")
	}
	if _, err := time.Parse(DateLayout, s.Date); err != nil {
		errf("date %q is not a valid YYYY-MM-DD date", s.Date)
	}

	if len(s.Questions) != rules.QuestionsPerSession {
		errf("has %d questions, want exactly %d", len(s.Questions), rules.QuestionsPerSession)
	}

	seenQ := map[string]bool{}
	for i, q := range s.Questions {
		where := fmt.Sprintf("questions[%d]", i)
		if q.ID != "" {
			where += fmt.Sprintf(" (%s)", q.ID)
		}

		switch {
		case strings.TrimSpace(q.ID) == "":
			errf("%s: id is required", where)
		case seenQ[q.ID]:
			errf("%s: duplicate question id", where)
		}
		seenQ[q.ID] = true

		if strings.TrimSpace(q.Prompt) == "" {
			errf("%s: prompt is required", where)
		}
		if strings.TrimSpace(q.Category) == "" {
			errf("%s: category is required", where)
		}
		for _, p := range q.IgnorePrefixes {
			if Normalize(p) == "" {
				errf("%s: ignorePrefix %q is empty after normalization", where, p)
			}
		}

		if len(q.Answers) == 0 {
			errf("%s: has no answers", where)
		} else if rules.MinAnswers > 0 && len(q.Answers) < rules.MinAnswers {
			warns = append(warns, fmt.Sprintf("%s: only %d answers (recommended at least %d)", where, len(q.Answers), rules.MinAnswers))
		}

		// Every text and alias must normalize to a distinct, non-empty key.
		keys := map[string]string{} // normalized key -> original string
		for j, a := range q.Answers {
			aw := fmt.Sprintf("%s.answers[%d] %q", where, j, a.Text)
			if !slices.Contains(rules.Tiers, a.Tier) {
				errf("%s: unknown tier %q (want one of %s)", aw, a.Tier, strings.Join(rules.Tiers, ", "))
			}
			for _, s := range append([]string{a.Text}, a.Aliases...) {
				key := Normalize(s)
				if key == "" {
					errf("%s: %q is empty after normalization", aw, s)
					continue
				}
				if other, dup := keys[key]; dup {
					errf("%s: %q and %q both normalize to %q", where, other, s, key)
					continue
				}
				keys[key] = s
			}
		}
	}
	return errs, warns
}
