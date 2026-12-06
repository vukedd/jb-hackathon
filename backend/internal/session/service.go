// Package session handles submissions and the leaderboard (plan §2.6).
package session

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/mail"
	"os"
	"regexp"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/unicode/norm"

	"jetbrillion/internal/content"
	"jetbrillion/internal/game"
	"jetbrillion/internal/store"
)

// Submission is the body of POST /api/v1/sessions after JSON decoding.
type Submission struct {
	ID                 string
	Username           string
	QuestionSetID      string
	QuestionSetVersion string
	StartedAt          time.Time
	FinishedAt         time.Time
	Answers            []SubmittedAnswer
}

type SubmittedAnswer struct {
	QuestionID   string
	AnswerID     *string // nil = timed out
	WrongGuesses int
	TimeMs       int
}

// FieldError describes one invalid field; it becomes an entry in the
// "details" list of a 400 response.
type FieldError struct {
	Field   string
	Reason  string
	Message string
}

// ValidationError means the submission is invalid and must not be retried.
type ValidationError struct{ Fields []FieldError }

func (e *ValidationError) Error() string {
	msgs := make([]string, len(e.Fields))
	for i, f := range e.Fields {
		msgs[i] = f.Message
	}
	return strings.Join(msgs, "; ")
}

type Service struct {
	content   *content.Library
	store     store.Store
	now       func() time.Time
	blocklist []string // normalized
}

func NewService(lib *content.Library, st store.Store) *Service {
	return &Service{content: lib, store: st, now: time.Now}
}

var uuidRe = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// Submit validates, scores and stores a finished game. created is false when
// this id was already stored: the stored session is returned and the new body
// is ignored, so retries from the client's outbox are always safe.
func (s *Service) Submit(ctx context.Context, sub Submission, device string) (sess store.Session, created bool, err error) {
	sub.ID = strings.ToLower(strings.TrimSpace(sub.ID))
	if !uuidRe.MatchString(sub.ID) {
		return store.Session{}, false, &ValidationError{[]FieldError{{"id", "invalid_uuid", "id must be a UUID"}}}
	}

	// A retry of a stored session succeeds even if its body would no longer
	// validate (e.g. the set was removed since): otherwise it would be stuck.
	if existing, err := s.store.GetSession(ctx, sub.ID); err == nil {
		return existing, false, nil
	} else if !errors.Is(err, store.ErrNotFound) {
		return store.Session{}, false, err
	}

	set, verr := s.validate(&sub)
	if verr != nil {
		return store.Session{}, false, verr
	}

	sess = store.Session{
		ID:         sub.ID,
		Username:   sub.Username,
		SetID:      set.ID,
		SetVersion: sub.QuestionSetVersion,
		StartedAt:  sub.StartedAt,
		FinishedAt: sub.FinishedAt,
		ReceivedAt: s.now(),
		Device:     device,
		Answers:    make([]store.SessionAnswer, len(sub.Answers)),
	}
	results := make([]game.Result, len(sub.Answers))
	for i, a := range sub.Answers {
		q := &set.Questions[i]
		r := game.Score(a.AnswerID, func(id string) (game.TierKey, bool) {
			ans, ok := q.Answer(id)
			return game.TierKey(ans.Tier), ok
		})
		if r.Unknown {
			slog.Warn("unknown answer id scored as 0 m (content changed since the tablet cached it?)",
				"session", sub.ID, "set", set.ID, "setVersion", sub.QuestionSetVersion,
				"question", q.ID, "answer", *a.AnswerID)
		}
		results[i] = r

		sa := store.SessionAnswer{
			QuestionID:   q.ID,
			Position:     q.Position,
			AnswerID:     a.AnswerID,
			Meters:       r.Meters,
			WrongGuesses: a.WrongGuesses,
			TimeMs:       a.TimeMs,
		}
		if r.Tier != "" {
			tier := string(r.Tier)
			sa.Tier = &tier
		}
		sess.Answers[i] = sa
	}
	sess.Distance = game.Distance(results)

	inserted, err := s.store.InsertSession(ctx, sess)
	if err != nil {
		return store.Session{}, false, fmt.Errorf("insert session: %w", err)
	}
	if !inserted { // the same id arrived concurrently and won the race
		existing, err := s.store.GetSession(ctx, sub.ID)
		return existing, false, err
	}
	return sess, true, nil
}

// validate checks the structure (plan §2.6 step 2) and returns the set.
// It trims sub.Username in place.
func (s *Service) validate(sub *Submission) (*content.QuestionSet, *ValidationError) {
	var errs []FieldError
	add := func(field, reason, format string, a ...any) {
		errs = append(errs, FieldError{field, reason, fmt.Sprintf(format, a...)})
	}

	sub.Username = strings.TrimSpace(sub.Username)
	switch n := utf8.RuneCountInString(sub.Username); {
	case n < game.UsernameMin:
		add("username", "too_short", "username must be at least %d characters", game.UsernameMin)
	case n > game.UsernameMax:
		add("username", "too_long", "username must be at most %d characters", game.UsernameMax)
	case !validUsernameChars(sub.Username):
		add("username", "invalid_characters", "username may contain only letters, digits, spaces, _ and -")
	case !s.usernameAllowed(sub.Username):
		add("username", "username_not_allowed", "this username is not allowed")
	}

	if strings.TrimSpace(sub.QuestionSetVersion) == "" {
		add("questionSetVersion", "required", "questionSetVersion is required")
	}

	switch {
	case sub.StartedAt.IsZero():
		add("startedAt", "required", "startedAt is required")
	case sub.FinishedAt.IsZero():
		add("finishedAt", "required", "finishedAt is required")
	case sub.FinishedAt.Before(sub.StartedAt):
		add("finishedAt", "before_started_at", "finishedAt must not be before startedAt")
	}

	set, ok := s.content.Get(sub.QuestionSetID)
	if !ok {
		add("questionSetId", "unknown_question_set", "question set %q does not exist", sub.QuestionSetID)
	}

	if len(sub.Answers) != game.QuestionsPerSession {
		add("answers", "wrong_count", "answers must have exactly %d entries, got %d", game.QuestionsPerSession, len(sub.Answers))
	}
	for i, a := range sub.Answers {
		f := fmt.Sprintf("answers[%d]", i)
		if set != nil && i < len(set.Questions) && a.QuestionID != set.Questions[i].ID {
			add(f+".questionId", "unknown_question", "%s.questionId %q does not match question %d of set %s (%q)",
				f, a.QuestionID, i+1, set.ID, set.Questions[i].ID)
		}
		if a.TimeMs < 0 || a.TimeMs > game.AnswerMS {
			add(f+".timeMs", "out_of_range", "%s.timeMs must be between 0 and %d", f, game.AnswerMS)
		}
		if a.WrongGuesses < 0 {
			add(f+".wrongGuesses", "out_of_range", "%s.wrongGuesses must not be negative", f)
		}
	}

	if len(errs) > 0 {
		return nil, &ValidationError{errs}
	}
	return set, nil
}

func validUsernameChars(s string) bool {
	for _, r := range s {
		if !unicode.IsLetter(r) && !unicode.IsDigit(r) && r != ' ' && r != '_' && r != '-' {
			return false
		}
	}
	return true
}

// allRunsOfADay bounds how many runs of one day are read to build the leaderboard
// (a booth day has hundreds; this is a safety cap, not a real limit).
const allRunsOfADay = 100000

// UsernameKey is how two usernames are compared for uniqueness: NFKD, accents
// dropped, lowercase, only letters (any script) and digits kept. So "Andrija 1",
// "andrija1" and "ANDRIJA-1" are the same player, while Cyrillic names stay
// distinct (unlike the answer normalization, which keeps only a-z).
// The client's usernameKey() in username-rules.ts uses the same rule.
func UsernameKey(username string) string {
	var b strings.Builder
	for _, r := range norm.NFKD.String(username) {
		if unicode.Is(unicode.Mn, r) {
			continue
		}
		r = unicode.ToLower(r)
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// Leaderboard returns the top entries for a set date: one entry per username
// (its best run; ties go to the earlier run), ordered by distance DESC, finished_at ASC.
func (s *Service) Leaderboard(ctx context.Context, date string, limit int) ([]store.LeaderboardEntry, error) {
	runs, err := s.store.Leaderboard(ctx, date, allRunsOfADay)
	if err != nil {
		return nil, err
	}
	seen := make(map[string]bool, len(runs))
	out := make([]store.LeaderboardEntry, 0, min(limit, len(runs)))
	for _, r := range runs { // already best-first, so the first run per name is its best
		key := UsernameKey(r.Username)
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, r)
		if len(out) == limit {
			break
		}
	}
	return out, nil
}

// UsernameAvailable reports whether nobody has played under this username
// (by UsernameKey) on that set date yet.
func (s *Service) UsernameAvailable(ctx context.Context, date, username string) (bool, error) {
	runs, err := s.store.Leaderboard(ctx, date, allRunsOfADay)
	if err != nil {
		return false, err
	}
	key := UsernameKey(username)
	for _, r := range runs {
		if UsernameKey(r.Username) == key {
			return false, nil
		}
	}
	return true, nil
}

// AttachContact stores (or overwrites) the optional email for a session
// (plan §1.6). It returns store.ErrNotFound if the session is not stored yet:
// the client keeps the contact queued and retries after the session is sent.
// Never log the email.
func (s *Service) AttachContact(ctx context.Context, sessionID, email string) error {
	sessionID = strings.ToLower(strings.TrimSpace(sessionID))
	if !uuidRe.MatchString(sessionID) {
		return &ValidationError{[]FieldError{{"id", "invalid_uuid", "session id must be a UUID"}}}
	}
	email = strings.TrimSpace(email)
	if !validEmail(email) {
		return &ValidationError{[]FieldError{{"email", "invalid_email", "email is not a valid address"}}}
	}
	return s.store.UpsertContact(ctx, sessionID, email)
}

// validEmail accepts a bare address (no display name) with a dotted domain.
func validEmail(e string) bool {
	if e == "" || len(e) > 254 {
		return false
	}
	addr, err := mail.ParseAddress(e)
	if err != nil || addr.Address != e {
		return false
	}
	domain := e[strings.LastIndexByte(e, '@')+1:]
	return strings.Contains(domain, ".") && !strings.HasPrefix(domain, ".") && !strings.HasSuffix(domain, ".")
}

// WithBlocklist sets the usernames that are not allowed (plan §2.6, optional).
// A username is rejected if its normalized form contains the normalized form
// of any entry, so "F.u.c.k", "FUCK" and "fück" all match "fuck".
func (s *Service) WithBlocklist(words []string) *Service {
	s.blocklist = nil
	for _, w := range words {
		if n := content.Normalize(w); n != "" {
			s.blocklist = append(s.blocklist, n)
		}
	}
	return s
}

func (s *Service) usernameAllowed(username string) bool {
	n := content.Normalize(username)
	for _, w := range s.blocklist {
		if strings.Contains(n, w) {
			return false
		}
	}
	return true
}

// LoadBlocklist reads a JSON array of strings (contract/username_blocklist.json).
func LoadBlocklist(path string) ([]string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var words []string
	if err := json.Unmarshal(data, &words); err != nil {
		return nil, fmt.Errorf("%s: want a JSON array of strings: %w", path, err)
	}
	return words, nil
}

// HideSession hides a session from the leaderboard (offensive usernames).
// It returns store.ErrNotFound for an unknown id.
func (s *Service) HideSession(ctx context.Context, id string) error {
	id = strings.ToLower(strings.TrimSpace(id))
	if !uuidRe.MatchString(id) {
		return &ValidationError{[]FieldError{{"id", "invalid_uuid", "session id must be a UUID"}}}
	}
	return s.store.HideSession(ctx, id)
}
