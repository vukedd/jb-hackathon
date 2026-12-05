package content

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"gopkg.in/yaml.v3"
)

// Report collects every problem found while loading, so one run of
// validate-content shows all of them.
type Report struct {
	Errors   []string
	Warnings []string
}

func (r Report) OK() bool { return len(r.Errors) == 0 }

// Library holds the loaded sets in memory, one per date.
type Library struct {
	byDate map[string]*QuestionSet
	dates  []string // sorted
}

// Load reads dir/sets/*.yaml. It returns a nil Library if the report has errors.
func Load(dir string, rules Rules) (*Library, Report) {
	var rep Report
	setsDir := filepath.Join(dir, "sets")

	entries, err := os.ReadDir(setsDir) // sorted by name, so by date
	if err != nil {
		rep.Errors = append(rep.Errors, fmt.Sprintf("read %s: %v", setsDir, err))
		return nil, rep
	}

	lib := &Library{byDate: map[string]*QuestionSet{}}
	for _, e := range entries {
		name := e.Name()
		if e.IsDir() || strings.HasPrefix(name, ".") {
			continue
		}
		if filepath.Ext(name) != ".yaml" {
			rep.Warnings = append(rep.Warnings, fmt.Sprintf("%s: ignored (not a .yaml file)", name))
			continue
		}

		data, err := os.ReadFile(filepath.Join(setsDir, name))
		if err != nil {
			rep.Errors = append(rep.Errors, fmt.Sprintf("%s: %v", name, err))
			continue
		}
		set, errs, warns := parseSet(name, data, rules)
		for _, m := range errs {
			rep.Errors = append(rep.Errors, name+": "+m)
		}
		for _, m := range warns {
			rep.Warnings = append(rep.Warnings, name+": "+m)
		}
		if set != nil && len(errs) == 0 {
			lib.byDate[set.Date] = set
			lib.dates = append(lib.dates, set.Date)
		}
	}

	if len(lib.dates) == 0 && rep.OK() {
		rep.Warnings = append(rep.Warnings, fmt.Sprintf("no question sets found in %s", setsDir))
	}
	if !rep.OK() {
		return nil, rep
	}
	return lib, rep
}

// parseSet decodes and validates one file. The set is nil if it could not be decoded.
func parseSet(fileName string, data []byte, rules Rules) (*QuestionSet, []string, []string) {
	var raw rawSet
	dec := yaml.NewDecoder(bytes.NewReader(data))
	dec.KnownFields(true) // a typo such as "alias:" is an error, not silently ignored
	if err := dec.Decode(&raw); err != nil {
		if errors.Is(err, io.EOF) {
			return nil, []string{"file is empty"}, nil
		}
		return nil, []string{"invalid YAML: " + err.Error()}, nil
	}

	set := build(raw)
	errs, warns := validate(set, strings.TrimSuffix(fileName, ".yaml"), rules)
	if len(errs) == 0 {
		set.Version = computeVersion(set)
	}
	return set, errs, warns
}

// build fills in the derived fields: positions, answer IDs, and empty slices
// instead of nil so the JSON shows [] rather than null.
func build(raw rawSet) *QuestionSet {
	set := &QuestionSet{ID: raw.ID, Date: raw.Date, Questions: make([]Question, len(raw.Questions))}
	for i, rq := range raw.Questions {
		q := Question{
			ID:             rq.ID,
			Position:       i + 1,
			Category:       rq.Category,
			Prompt:         rq.Prompt,
			IgnorePrefixes: nonNil(rq.IgnorePrefixes),
			Tip:            rq.Tip,
			Answers:        make([]Answer, len(rq.Answers)),
		}
		for j, ra := range rq.Answers {
			q.Answers[j] = Answer{
				ID:      Normalize(ra.Text),
				Text:    ra.Text,
				Aliases: nonNil(ra.Aliases),
				Tier:    ra.Tier,
				Fact:    ra.Fact,
			}
		}
		set.Questions[i] = q
	}
	return set
}

func nonNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

// computeVersion hashes the set's canonical JSON form (the set with an empty
// version field, encoded by encoding/json, which is deterministic for structs).
func computeVersion(s *QuestionSet) string {
	c := *s
	c.Version = ""
	b, err := json.Marshal(c)
	if err != nil {
		panic(err) // only strings, ints and slices: cannot fail
	}
	sum := sha256.Sum256(b)
	return hex.EncodeToString(sum[:])[:8]
}

// Get returns the set for a YYYY-MM-DD date.
func (l *Library) Get(date string) (*QuestionSet, bool) {
	s, ok := l.byDate[date]
	return s, ok
}

// Dates returns the dates that have a set, oldest first.
func (l *Library) Dates() []string {
	return append([]string(nil), l.dates...)
}

// Range returns the sets for from, from+1, ..., from+days-1, skipping dates
// without a set. Only the calendar date of from is used.
func (l *Library) Range(from time.Time, days int) []*QuestionSet {
	var out []*QuestionSet
	for i := range days {
		if s, ok := l.byDate[from.AddDate(0, 0, i).Format(DateLayout)]; ok {
			out = append(out, s)
		}
	}
	return out
}
