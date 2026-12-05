package sqlite

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"testing"
	"time"

	"jetbrillion/internal/store"
)

func openTest(t *testing.T) *Store {
	t.Helper()
	s, err := Open(context.Background(), "file:"+filepath.Join(t.TempDir(), "test.db")+"?_pragma=journal_mode(WAL)")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

func ptr(s string) *string { return &s }

var t0 = time.Date(2026, 12, 10, 9, 14, 3, 120_000_000, time.UTC)

func session(id string, distance int, finished time.Time) store.Session {
	return store.Session{
		ID:         id,
		Username:   "ana_dev",
		SetID:      "2026-12-10",
		SetVersion: "1739b1ed",
		Distance:   distance,
		StartedAt:  finished.Add(-2 * time.Minute),
		FinishedAt: finished,
		ReceivedAt: finished.Add(time.Second),
		Device:     "a1b2c3d4",
		Answers: []store.SessionAnswer{
			{QuestionID: "git-commands", Position: 1, AnswerID: ptr("cherrypick"), Tier: ptr("medior"), Meters: 150, WrongGuesses: 2, TimeMs: 11840},
			{QuestionID: "big-o", Position: 2, AnswerID: nil, Tier: nil, Meters: 0, WrongGuesses: 5, TimeMs: 25000},
		},
	}
}

func TestInsertAndGet(t *testing.T) {
	s, ctx := openTest(t), context.Background()
	want := session("s1", 150, t0)

	inserted, err := s.InsertSession(ctx, want)
	if err != nil || !inserted {
		t.Fatalf("InsertSession = %v, %v", inserted, err)
	}
	got, err := s.GetSession(ctx, "s1")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("round trip mismatch\ngot  %+v\nwant %+v", got, want)
	}
	if got.Answers[1].AnswerID != nil || got.Answers[1].Tier != nil {
		t.Error("timed-out answer must come back with nil answerId and tier")
	}
}

func TestInsertIsIdempotent(t *testing.T) {
	s, ctx := openTest(t), context.Background()
	if _, err := s.InsertSession(ctx, session("s1", 150, t0)); err != nil {
		t.Fatal(err)
	}

	retry := session("s1", 9999, t0) // same id, different body
	retry.Username = "cheater"
	inserted, err := s.InsertSession(ctx, retry)
	if err != nil {
		t.Fatal(err)
	}
	if inserted {
		t.Fatal("second insert with the same id must return inserted=false")
	}
	got, _ := s.GetSession(ctx, "s1")
	if got.Distance != 150 || got.Username != "ana_dev" || len(got.Answers) != 2 {
		t.Errorf("stored session changed by the retry: %+v", got)
	}
}

func TestInsertIsAtomic(t *testing.T) {
	s, ctx := openTest(t), context.Background()
	bad := session("s1", 150, t0)
	bad.Answers[1].QuestionID = bad.Answers[0].QuestionID // violates the primary key

	if _, err := s.InsertSession(ctx, bad); err == nil {
		t.Fatal("expected an error for duplicate answers")
	}
	if _, err := s.GetSession(ctx, "s1"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("session must not be stored when an answer fails, got err=%v", err)
	}
}

func TestGetUnknown(t *testing.T) {
	if _, err := openTest(t).GetSession(context.Background(), "nope"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

func TestLeaderboard(t *testing.T) {
	s, ctx := openTest(t), context.Background()
	min := func(m int) time.Time { return t0.Add(time.Duration(m) * time.Minute) }

	for _, sess := range []store.Session{
		session("low", 60, min(1)),
		session("tie-later", 1310, min(30)),
		session("tie-earlier", 1310, min(5)), // same distance, finished first: ranks higher
		session("mid", 760, min(2)),
		session("tie-ms-later", 760, min(2).Add(time.Millisecond)),
		session("hidden", 5000, min(3)),
	} {
		if _, err := s.InsertSession(ctx, sess); err != nil {
			t.Fatal(err)
		}
	}
	other := session("other-day", 9000, min(4))
	other.SetID = "2026-12-11"
	if _, err := s.InsertSession(ctx, other); err != nil {
		t.Fatal(err)
	}
	if err := s.HideSession(ctx, "hidden"); err != nil {
		t.Fatal(err)
	}

	ids := func(limit int) []string {
		entries, err := s.Leaderboard(ctx, "2026-12-10", limit)
		if err != nil {
			t.Fatal(err)
		}
		var out []string
		for _, e := range entries {
			out = append(out, e.ID)
		}
		return out
	}

	want := []string{"tie-earlier", "tie-later", "mid", "tie-ms-later", "low"}
	if got := ids(20); !reflect.DeepEqual(got, want) {
		t.Errorf("order = %v\nwant    %v", got, want)
	}
	if got := ids(2); !reflect.DeepEqual(got, want[:2]) {
		t.Errorf("limit 2 = %v", got)
	}

	entries, _ := s.Leaderboard(ctx, "2026-12-10", 1)
	if e := entries[0]; e.Username != "ana_dev" || e.Distance != 1310 || !e.FinishedAt.Equal(min(5)) {
		t.Errorf("entry = %+v", e)
	}

	empty, err := s.Leaderboard(ctx, "2030-01-01", 5)
	if err != nil || empty == nil || len(empty) != 0 {
		t.Errorf("no sessions: got %v, %v; want an empty (non-nil) slice", empty, err)
	}
}

func TestHideUnknown(t *testing.T) {
	if err := openTest(t).HideSession(context.Background(), "nope"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("err = %v, want ErrNotFound", err)
	}
}

func TestContacts(t *testing.T) {
	s, ctx := openTest(t), context.Background()

	if err := s.UpsertContact(ctx, "nope", "a@example.com"); !errors.Is(err, store.ErrNotFound) {
		t.Fatalf("contact for unknown session: err = %v, want ErrNotFound", err)
	}

	if _, err := s.InsertSession(ctx, session("s1", 150, t0)); err != nil {
		t.Fatal(err)
	}
	clock := t0
	s.now = func() time.Time { return clock }
	if err := s.UpsertContact(ctx, "s1", "first@example.com"); err != nil {
		t.Fatal(err)
	}
	clock = t0.Add(time.Hour)
	if err := s.UpsertContact(ctx, "s1", "second@example.com"); err != nil {
		t.Fatal(err)
	}

	contacts, err := s.ListContacts(ctx)
	if err != nil {
		t.Fatal(err)
	}
	want := []store.Contact{{
		SessionID: "s1", Email: "second@example.com", Username: "ana_dev",
		Distance: 150, SetDate: "2026-12-10", FinishedAt: t0,
	}}
	if !reflect.DeepEqual(contacts, want) {
		t.Errorf("contacts = %+v\nwant %+v", contacts, want)
	}

	var created, updated string // CAST: read the raw stored text, not the driver's conversion
	if err := s.db.QueryRow(`SELECT CAST(created_at AS TEXT), CAST(updated_at AS TEXT) FROM contacts WHERE session_id = 's1'`).Scan(&created, &updated); err != nil {
		t.Fatal(err)
	}
	if created != formatTime(t0) || updated != formatTime(t0.Add(time.Hour)) {
		t.Errorf("created_at=%s updated_at=%s: overwrite must keep created_at and bump updated_at", created, updated)
	}
}

func TestMigrationsRunOnce(t *testing.T) {
	dsn := "file:" + filepath.Join(t.TempDir(), "m.db")
	for range 2 { // reopening must not re-apply migrations
		s, err := Open(context.Background(), dsn)
		if err != nil {
			t.Fatal(err)
		}
		var n int
		if err := s.db.QueryRow(`SELECT COUNT(*) FROM schema_migrations`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		if n != 1 {
			t.Fatalf("schema_migrations has %d rows, want 1", n)
		}
		s.Close()
	}
}

func TestForeignKeysEnforced(t *testing.T) {
	s := openTest(t)
	_, err := s.db.Exec(`INSERT INTO session_answers (session_id, question_id, position, meters, wrong_guesses, time_ms)
		VALUES ('ghost', 'q', 1, 0, 0, 0)`)
	if err == nil {
		t.Fatal("an answer for a missing session must be rejected (foreign_keys pragma)")
	}
}

func TestTimeFormatSortsAsText(t *testing.T) {
	// The leaderboard tie-break relies on text order matching time order.
	a := formatTime(time.Date(2026, 12, 10, 9, 16, 41, 0, time.UTC))
	b := formatTime(time.Date(2026, 12, 10, 9, 16, 41, 800_000_000, time.UTC))
	c := formatTime(time.Date(2026, 12, 10, 9, 16, 41, 877_000_000, time.UTC))
	if !(a < b && b < c) || len(a) != len(c) {
		t.Errorf("not fixed-width/ordered: %s %s %s", a, b, c)
	}
	if a != "2026-12-10T09:16:41.000Z" {
		t.Errorf("format = %s", a)
	}
}

func TestTimesAreStoredFixedWidth(t *testing.T) {
	s, ctx := openTest(t), context.Background()
	if _, err := s.InsertSession(ctx, session("s1", 150, t0)); err != nil { // t0 has .120 seconds
		t.Fatal(err)
	}
	var raw string
	if err := s.db.QueryRow(`SELECT CAST(finished_at AS TEXT) FROM sessions WHERE id = 's1'`).Scan(&raw); err != nil {
		t.Fatal(err)
	}
	if raw != "2026-12-10T09:14:03.120Z" {
		t.Errorf("stored finished_at = %q, want 2026-12-10T09:14:03.120Z (fixed width)", raw)
	}
}

func TestBackup(t *testing.T) {
	s, ctx := openTest(t), context.Background()
	if _, err := s.InsertSession(ctx, session("s1", 150, t0)); err != nil {
		t.Fatal(err)
	}
	if err := s.UpsertContact(ctx, "s1", "ana@example.com"); err != nil {
		t.Fatal(err)
	}

	path := filepath.Join(t.TempDir(), "backup.db")
	if err := s.Backup(ctx, path); err != nil {
		t.Fatal(err)
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	// Windows has no Unix permission bits (Go reports 0666), so only check elsewhere.
	if runtime.GOOS != "windows" && info.Mode().Perm() != 0o600 {
		t.Errorf("backup mode = %v, want 0600 (it holds emails)", info.Mode().Perm())
	}

	// The backup is a complete, working database: open it like the server would.
	b, err := Open(ctx, "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	got, err := b.GetSession(ctx, "s1")
	if err != nil || got.Distance != 150 || len(got.Answers) != 2 {
		t.Errorf("session in backup = %+v, %v", got, err)
	}
	if contacts, _ := b.ListContacts(ctx); len(contacts) != 1 || contacts[0].Email != "ana@example.com" {
		t.Errorf("contacts in backup = %+v", contacts)
	}

	// Never overwrite an existing file.
	if err := s.Backup(ctx, path); err == nil {
		t.Error("backup over an existing file must fail")
	}
}

func TestBackupWhileWriting(t *testing.T) {
	s, ctx := openTest(t), context.Background()
	for i := range 50 { // already stored before the backup starts
		if _, err := s.InsertSession(ctx, session(fmt.Sprintf("a%03d", i), i, t0)); err != nil {
			t.Fatal(err)
		}
	}
	started := make(chan struct{})
	done := make(chan struct{})
	go func() { // the server keeps receiving games during the backup
		defer close(done)
		for i := range 200 {
			s.InsertSession(ctx, session(fmt.Sprintf("w%03d", i), i, t0))
			if i == 0 {
				close(started)
			}
		}
	}()
	<-started
	path := filepath.Join(t.TempDir(), "live.db")
	if err := s.Backup(ctx, path); err != nil {
		t.Fatal(err)
	}
	<-done

	b, err := Open(ctx, "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	var sessions, orphans int
	b.db.QueryRow(`SELECT COUNT(*) FROM sessions`).Scan(&sessions)
	b.db.QueryRow(`SELECT COUNT(*) FROM session_answers a LEFT JOIN sessions s ON s.id = a.session_id WHERE s.id IS NULL`).Scan(&orphans)
	if orphans != 0 {
		t.Errorf("backup has %d answers without a session: not a consistent snapshot", orphans)
	}
	if sessions < 51 || sessions > 250 {
		t.Errorf("backup has %d sessions, want the 50 stored before plus those written so far (51..250)", sessions)
	}
	var answers int
	b.db.QueryRow(`SELECT COUNT(*) FROM session_answers`).Scan(&answers)
	if answers != 2*sessions {
		t.Errorf("backup has %d answers for %d sessions, want exactly 2 each (no half-written session)", answers, sessions)
	}
	t.Logf("backup taken mid-write contains %d of 250 sessions", sessions)
}
