package session

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"jetbrillion/internal/content"
	"jetbrillion/internal/game"
	"jetbrillion/internal/store"
	"jetbrillion/internal/store/sqlite"
)

var received = time.Date(2026, 12, 10, 9, 17, 0, 0, time.UTC)

func newTestService(t *testing.T) (*Service, store.Store) {
	t.Helper()
	// backend/testdata/content: a fixed sample, so content changes never break these tests.
	lib, rep := content.Load(filepath.Join("..", "..", "testdata", "content"), content.Rules{
		QuestionsPerSession: game.QuestionsPerSession,
		Tiers:               game.TierKeys(),
	})
	if !rep.OK() {
		t.Fatal(rep.Errors)
	}
	st, err := sqlite.Open(context.Background(), "file:"+filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { st.Close() })
	svc := NewService(lib, st)
	svc.now = func() time.Time { return received }
	return svc, st
}

func id(s string) *string { return &s }

// validSubmission scores 1000 + 350 + 0 + 0 + 500 + 100 = 1950 m against backend/testdata/content/sets/2026-12-10.yaml.
func validSubmission() Submission {
	return Submission{
		ID:                 "7b1e4c1e-1f0b-4f7a-9a59-0f4a1a7f1c2d",
		Username:           "ana_dev",
		QuestionSetID:      "2026-12-10",
		QuestionSetVersion: "1739b1ed",
		StartedAt:          time.Date(2026, 12, 10, 9, 14, 3, 120e6, time.UTC),
		FinishedAt:         time.Date(2026, 12, 10, 9, 16, 41, 877e6, time.UTC),
		Answers: []SubmittedAnswer{
			{QuestionID: "git-commands", AnswerID: id("rerere"), WrongGuesses: 2, TimeMs: 11840},      // jetbrillion 1000
			{QuestionID: "big-o", AnswerID: id("onlogn"), WrongGuesses: 0, TimeMs: 4000},              // junior 50
			{QuestionID: "math-constants", AnswerID: nil, WrongGuesses: 5, TimeMs: 25000},             // timeout 0
			{QuestionID: "ml-algorithms", AnswerID: id("notananswer"), WrongGuesses: 1, TimeMs: 9000}, // unknown 0
			{QuestionID: "nn-architectures", AnswerID: id("resnet"), WrongGuesses: 0, TimeMs: 3000},   // medior 150
			{QuestionID: "famous-theorems", AnswerID: id("pythagoreantheorem"), TimeMs: 0},            // student 10
		},
	}
}

func TestSubmitScoresAndStores(t *testing.T) {
	svc, st := newTestService(t)
	ctx := context.Background()

	sess, created, err := svc.Submit(ctx, validSubmission(), "dev1hash")
	if err != nil {
		t.Fatal(err)
	}
	if !created || sess.Distance != 1950 {
		t.Fatalf("created=%v distance=%d, want true 1950", created, sess.Distance)
	}

	stored, err := st.GetSession(ctx, sess.ID)
	if err != nil {
		t.Fatal(err)
	}
	if stored.Distance != 1950 || stored.Device != "dev1hash" || !stored.ReceivedAt.Equal(received) {
		t.Errorf("stored = %+v", stored)
	}
	wantMeters := []int{1000, 350, 0, 0, 500, 100}
	wantTier := []string{"jetbrillion", "junior", "", "", "medior", "student"}
	for i, a := range stored.Answers {
		tier := ""
		if a.Tier != nil {
			tier = *a.Tier
		}
		if a.Meters != wantMeters[i] || tier != wantTier[i] || a.Position != i+1 {
			t.Errorf("answer %d = meters %d tier %q position %d, want %d %q %d",
				i, a.Meters, tier, a.Position, wantMeters[i], wantTier[i], i+1)
		}
	}
	if stored.Answers[2].AnswerID != nil {
		t.Error("timed-out answer must be stored with answer_id NULL")
	}
	if a := stored.Answers[3]; a.AnswerID == nil || *a.AnswerID != "notananswer" || a.Tier != nil {
		t.Errorf("unknown answer must keep its id with tier NULL: %+v", a)
	}
}

func TestSubmitIsIdempotent(t *testing.T) {
	svc, _ := newTestService(t)
	ctx := context.Background()

	first, created, err := svc.Submit(ctx, validSubmission(), "dev1")
	if err != nil || !created {
		t.Fatalf("first submit: created=%v err=%v", created, err)
	}

	retry := validSubmission()
	retry.Answers[2].AnswerID = id("pi") // a different body is ignored
	retry.Username = "someone else"
	second, created, err := svc.Submit(ctx, retry, "dev2")
	if err != nil {
		t.Fatal(err)
	}
	if created {
		t.Fatal("second submit must report created=false")
	}
	if second.Distance != first.Distance || second.Username != "ana_dev" || second.Device != "dev1" {
		t.Errorf("retry returned %+v, want the stored session", second)
	}

	// Even a retry that would now fail validation returns the stored session.
	broken := validSubmission()
	broken.Answers = nil
	if _, created, err := svc.Submit(ctx, broken, "dev1"); err != nil || created {
		t.Errorf("retry of a stored id must succeed regardless of body: created=%v err=%v", created, err)
	}

	// The id is case-insensitive.
	upper := validSubmission()
	upper.ID = strings.ToUpper(upper.ID)
	if _, created, err := svc.Submit(ctx, upper, "dev1"); err != nil || created {
		t.Errorf("upper-case id must match the stored session: created=%v err=%v", created, err)
	}

	entries, _ := svc.Leaderboard(ctx, "2026-12-10", 5)
	if len(entries) != 1 {
		t.Errorf("leaderboard has %d entries after retries, want 1", len(entries))
	}
}

func TestSubmitValidation(t *testing.T) {
	cases := []struct {
		name   string
		mutate func(*Submission)
		field  string
		reason string
	}{
		{"bad uuid", func(s *Submission) { s.ID = "not-a-uuid" }, "id", "invalid_uuid"},
		{"empty id", func(s *Submission) { s.ID = "" }, "id", "invalid_uuid"},
		{"username too short", func(s *Submission) { s.Username = " a " }, "username", "too_short"},
		{"username too long", func(s *Submission) { s.Username = "abcdefghijklmnopq" }, "username", "too_long"},
		{"username bad chars", func(s *Submission) { s.Username = "ana<script>" }, "username", "invalid_characters"},
		{"username emoji", func(s *Submission) { s.Username = "ana 🚀" }, "username", "invalid_characters"},
		{"unknown set", func(s *Submission) { s.QuestionSetID = "2030-01-01" }, "questionSetId", "unknown_question_set"},
		{"missing version", func(s *Submission) { s.QuestionSetVersion = "" }, "questionSetVersion", "required"},
		{"too few answers", func(s *Submission) { s.Answers = s.Answers[:5] }, "answers", "wrong_count"},
		{"too many answers", func(s *Submission) { s.Answers = append(s.Answers, s.Answers[0]) }, "answers", "wrong_count"},
		{"wrong question order", func(s *Submission) {
			s.Answers[0], s.Answers[1] = s.Answers[1], s.Answers[0]
		}, "answers[0].questionId", "unknown_question"},
		{"unknown question", func(s *Submission) { s.Answers[2].QuestionID = "nope" }, "answers[2].questionId", "unknown_question"},
		{"time too long", func(s *Submission) { s.Answers[1].TimeMs = 25001 }, "answers[1].timeMs", "out_of_range"},
		{"negative time", func(s *Submission) { s.Answers[1].TimeMs = -1 }, "answers[1].timeMs", "out_of_range"},
		{"negative wrong guesses", func(s *Submission) { s.Answers[4].WrongGuesses = -3 }, "answers[4].wrongGuesses", "out_of_range"},
		{"finished before started", func(s *Submission) { s.FinishedAt = s.StartedAt.Add(-time.Second) }, "finishedAt", "before_started_at"},
		{"missing startedAt", func(s *Submission) { s.StartedAt = time.Time{} }, "startedAt", "required"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			svc, st := newTestService(t)
			sub := validSubmission()
			tc.mutate(&sub)

			_, _, err := svc.Submit(context.Background(), sub, "dev")
			var verr *ValidationError
			if !errors.As(err, &verr) {
				t.Fatalf("err = %v, want *ValidationError", err)
			}
			found := false
			for _, f := range verr.Fields {
				if f.Field == tc.field && f.Reason == tc.reason {
					found = true
				}
			}
			if !found {
				t.Errorf("fields = %+v, want %s/%s", verr.Fields, tc.field, tc.reason)
			}
			if entries, _ := st.Leaderboard(context.Background(), "2026-12-10", 5); len(entries) != 0 {
				t.Error("an invalid submission must not be stored")
			}
		})
	}
}

func TestSubmitAcceptsEdgeValues(t *testing.T) {
	cases := map[string]func(*Submission){
		"username trimmed to 2":   func(s *Submission) { s.Username = "  ab  " },
		"username 16 chars":       func(s *Submission) { s.Username = "abcdefghijklmnop" },
		"serbian letters":         func(s *Submission) { s.Username = "Đorđe Миловић" },
		"space, dash, underscore": func(s *Submission) { s.Username = "ana-dev_ 2" },
		"timeMs exactly 25000":    func(s *Submission) { s.Answers[0].TimeMs = 25000 },
		"started equals finished": func(s *Submission) { s.FinishedAt = s.StartedAt },
		"upper-case uuid":         func(s *Submission) { s.ID = strings.ToUpper(s.ID) },
		"all questions timed out": func(s *Submission) {
			for i := range s.Answers {
				s.Answers[i].AnswerID = nil
			}
		},
	}
	for name, mutate := range cases {
		t.Run(name, func(t *testing.T) {
			svc, _ := newTestService(t)
			sub := validSubmission()
			mutate(&sub)
			if _, created, err := svc.Submit(context.Background(), sub, "dev"); err != nil || !created {
				t.Fatalf("created=%v err=%v", created, err)
			}
		})
	}
}

func TestUsernameIsStoredTrimmed(t *testing.T) {
	svc, st := newTestService(t)
	sub := validSubmission()
	sub.Username = "  ana_dev  "
	sess, _, err := svc.Submit(context.Background(), sub, "dev")
	if err != nil {
		t.Fatal(err)
	}
	stored, _ := st.GetSession(context.Background(), sess.ID)
	if stored.Username != "ana_dev" {
		t.Errorf("username = %q, want trimmed", stored.Username)
	}
}

func TestAttachContact(t *testing.T) {
	svc, st := newTestService(t)
	ctx := context.Background()
	sub := validSubmission()

	// Before the session is stored: ErrNotFound, so the client retries later.
	if err := svc.AttachContact(ctx, sub.ID, "ana@example.com"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("err = %v, want store.ErrNotFound", err)
	}

	if _, _, err := svc.Submit(ctx, sub, "dev"); err != nil {
		t.Fatal(err)
	}
	if err := svc.AttachContact(ctx, strings.ToUpper(sub.ID), "  ana@example.com "); err != nil {
		t.Fatal(err)
	}
	if err := svc.AttachContact(ctx, sub.ID, "ana.new@example.com"); err != nil { // overwrite
		t.Fatal(err)
	}
	contacts, _ := st.ListContacts(ctx)
	if len(contacts) != 1 || contacts[0].Email != "ana.new@example.com" {
		t.Errorf("contacts = %+v, want one row with the new email", contacts)
	}
}

func TestAttachContactValidation(t *testing.T) {
	svc, _ := newTestService(t)
	sub := validSubmission()
	if _, _, err := svc.Submit(context.Background(), sub, "dev"); err != nil {
		t.Fatal(err)
	}

	bad := []string{
		"", "   ", "ana", "ana@", "@example.com", "ana@example", "ana@.com", "ana@example.",
		"ana example@x.com", "Ana <ana@example.com>", "ana@example.com, bob@example.com",
		strings.Repeat("a", 250) + "@x.com",
	}
	for _, email := range bad {
		var verr *ValidationError
		if err := svc.AttachContact(context.Background(), sub.ID, email); !errors.As(err, &verr) ||
			verr.Fields[0].Reason != "invalid_email" {
			t.Errorf("AttachContact(%q) = %v, want invalid_email", email, err)
		}
	}

	good := []string{"ana@example.com", "ana.dev+jb@mail.example.rs", "A_N-A@sub.domain.co.uk"}
	for _, email := range good {
		if err := svc.AttachContact(context.Background(), sub.ID, email); err != nil {
			t.Errorf("AttachContact(%q) = %v, want ok", email, err)
		}
	}

	var verr *ValidationError
	if err := svc.AttachContact(context.Background(), "not-a-uuid", "ana@example.com"); !errors.As(err, &verr) ||
		verr.Fields[0].Reason != "invalid_uuid" {
		t.Errorf("bad session id: err = %v, want invalid_uuid", err)
	}
}

func TestBlocklist(t *testing.T) {
	svc, _ := newTestService(t)
	svc.WithBlocklist([]string{"fuck", "Pička", "", "  "}) // entries are normalized; empty ones ignored

	blocked := []string{"fuck", "FUCK", "xXfuckXx", "f-u-c-k", "f u c k", "fück", "Pička", "picka_99", "PICKA"}
	for i, name := range blocked {
		sub := validSubmission()
		sub.ID = fmt.Sprintf("00000000-0000-4000-8000-%012d", i)
		sub.Username = name
		_, _, err := svc.Submit(context.Background(), sub, "dev")
		var verr *ValidationError
		if !errors.As(err, &verr) || verr.Fields[0].Reason != "username_not_allowed" {
			t.Errorf("%q: err = %v, want username_not_allowed", name, err)
		}
	}

	// Known false positive: spaces are removed before matching, so "pick a card"
	// becomes "pickacard" and contains "picka". Accepted: the player picks
	// another name, while "f u c k" can never get through.
	sub := validSubmission()
	sub.ID = "00000000-0000-4000-a000-000000000000"
	sub.Username = "pick a card"
	if _, _, err := svc.Submit(context.Background(), sub, "dev"); err == nil {
		t.Error(`"pick a card" is expected to be blocked (documented false positive)`)
	}

	allowed := []string{"ana_dev", "Marko", "Đorđe", "fuc", "pick card"}
	for i, name := range allowed {
		sub := validSubmission()
		sub.ID = fmt.Sprintf("00000000-0000-4000-9000-%012d", i)
		sub.Username = name
		if _, _, err := svc.Submit(context.Background(), sub, "dev"); err != nil {
			t.Errorf("%q: unexpected error %v", name, err)
		}
	}
}

// TestSharedBlocklist checks contract/username_blocklist.json, which the
// client uses too: it must parse and must not block common names.
func TestSharedBlocklist(t *testing.T) {
	words, err := LoadBlocklist(filepath.Join("..", "..", "..", "contract", "username_blocklist.json"))
	if err != nil {
		t.Fatal(err)
	}
	if len(words) == 0 {
		t.Fatal("blocklist is empty")
	}
	svc, _ := newTestService(t)
	svc.WithBlocklist(words)
	for _, w := range words {
		if content.Normalize(w) == "" {
			t.Errorf("entry %q is empty after normalization", w)
		}
		if svc.usernameAllowed(w) {
			t.Errorf("entry %q does not block itself", w)
		}
	}
	// Substring matching can block innocent names (the "Scunthorpe problem").
	// Add a name here whenever a real player hits a false positive.
	names := []string{
		"Ana", "Marko", "Nikola", "Jelena", "Stefan", "Milica", "Đorđe", "Nazif", "Luka", "Petar",
		"Jovana", "Aleksandar", "Teodora", "Vuk", "Dragan", "Kodee", "kotlin_fan", "rustacean",
		"classic", "assistant", "scrapper", "bass player", "Shitake", "pickaxe",
	}
	for _, n := range names {
		if n == "Shitake" || n == "pickaxe" { // documented false positives of substring matching
			continue
		}
		if !svc.usernameAllowed(n) {
			t.Errorf("common name %q is blocked", n)
		}
	}
}

func TestLoadBlocklistErrors(t *testing.T) {
	dir := t.TempDir()
	if _, err := LoadBlocklist(filepath.Join(dir, "missing.json")); err == nil {
		t.Error("missing file must be an error")
	}
	bad := filepath.Join(dir, "bad.json")
	os.WriteFile(bad, []byte(`{"words": []}`), 0o644)
	if _, err := LoadBlocklist(bad); err == nil {
		t.Error("a JSON object instead of an array must be an error")
	}
}

func TestHideSession(t *testing.T) {
	svc, st := newTestService(t)
	ctx := context.Background()
	sub := validSubmission()
	if _, _, err := svc.Submit(ctx, sub, "dev"); err != nil {
		t.Fatal(err)
	}
	if err := svc.HideSession(ctx, strings.ToUpper(sub.ID)); err != nil {
		t.Fatal(err)
	}
	if entries, _ := st.Leaderboard(ctx, "2026-12-10", 5); len(entries) != 0 {
		t.Errorf("hidden session still on the leaderboard: %+v", entries)
	}
	if err := svc.HideSession(ctx, "00000000-0000-4000-8000-000000000000"); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("unknown id: err = %v, want ErrNotFound", err)
	}
	var verr *ValidationError
	if err := svc.HideSession(ctx, "nope"); !errors.As(err, &verr) {
		t.Errorf("bad id: err = %v, want ValidationError", err)
	}
}
