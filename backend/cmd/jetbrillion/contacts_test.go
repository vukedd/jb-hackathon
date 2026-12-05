package main

import (
	"bytes"
	"context"
	"encoding/csv"
	"os"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"testing"
	"time"

	"jetbrillion/internal/store"
	"jetbrillion/internal/store/sqlite"
)

func TestWriteContactsCSV(t *testing.T) {
	finished := time.Date(2026, 12, 10, 9, 16, 41, 877e6, time.UTC)
	var buf bytes.Buffer
	err := writeContactsCSV(&buf, []store.Contact{
		{Email: "ana@example.com", Username: "ana_dev", Distance: 1310, SetDate: "2026-12-10", FinishedAt: finished},
		{Email: "marko,jr@example.com", Username: "Marko \"M\"", Distance: 0, SetDate: "2026-12-11", FinishedAt: finished},
		{Email: "=HYPERLINK(\"x\")@evil.com", Username: "-dash", Distance: 10, SetDate: "2026-12-11", FinishedAt: finished},
	})
	if err != nil {
		t.Fatal(err)
	}

	rows, err := csv.NewReader(&buf).ReadAll()
	if err != nil {
		t.Fatalf("output is not valid CSV: %v", err)
	}
	want := [][]string{
		{"email", "username", "distance", "set_date", "finished_at"},
		{"ana@example.com", "ana_dev", "1310", "2026-12-10", "2026-12-10T09:16:41.877Z"},
		{"marko,jr@example.com", "Marko \"M\"", "0", "2026-12-11", "2026-12-10T09:16:41.877Z"},    // commas and quotes survive
		{"'=HYPERLINK(\"x\")@evil.com", "'-dash", "10", "2026-12-11", "2026-12-10T09:16:41.877Z"}, // formulas neutralised
	}
	if !reflect.DeepEqual(rows, want) {
		t.Errorf("rows =\n%q\nwant\n%q", rows, want)
	}
}

func TestSafeCell(t *testing.T) {
	cases := map[string]string{
		"":           "",
		"ana":        "ana",
		"=1+1":       "'=1+1",
		"+381601234": "'+381601234",
		"-2":         "'-2",
		"@SUM(A1)":   "'@SUM(A1)",
		"\tcmd":      "'\tcmd",
		"a=b":        "a=b",
		"ana@x.com":  "ana@x.com",
	}
	for in, want := range cases {
		if got := safeCell(in); got != want {
			t.Errorf("safeCell(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestExportContactsCommand(t *testing.T) {
	dir := t.TempDir()
	dsn := "file:" + filepath.Join(dir, "export.db")
	ctx := context.Background()

	st, err := sqlite.Open(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t0 := time.Date(2026, 12, 10, 9, 0, 0, 0, time.UTC)
	for i, id := range []string{"s1", "s2"} {
		if _, err := st.InsertSession(ctx, store.Session{
			ID: id, Username: "player" + id, SetID: "2026-12-10", SetVersion: "v",
			Distance: 100 * (i + 1), StartedAt: t0, FinishedAt: t0, ReceivedAt: t0, Device: "d",
		}); err != nil {
			t.Fatal(err)
		}
	}
	if err := st.UpsertContact(ctx, "s2", "two@example.com"); err != nil { // s1 has no email
		t.Fatal(err)
	}
	st.Close()

	t.Setenv("DB_DSN", dsn)
	out := filepath.Join(dir, "contacts.csv")
	if err := exportContacts([]string{"--out", out}); err != nil {
		t.Fatal(err)
	}

	f, err := os.Open(out)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 || rows[1][0] != "two@example.com" || rows[1][1] != "players2" || rows[1][2] != "200" {
		t.Errorf("rows = %q, want the header plus only the session with an email", rows)
	}

	info, _ := os.Stat(out)
	// Windows has no Unix permission bits (Go reports 0666), so only check elsewhere.
	if runtime.GOOS != "windows" && info.Mode().Perm() != 0o600 {
		t.Errorf("file mode = %v, want 0600 (personal data)", info.Mode().Perm())
	}
}

func TestHideSessionCommand(t *testing.T) {
	dsn := "file:" + filepath.Join(t.TempDir(), "hide.db")
	ctx := context.Background()
	st, err := sqlite.Open(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t0 := time.Date(2026, 12, 10, 9, 0, 0, 0, time.UTC)
	id := "7b1e4c1e-1f0b-4f7a-9a59-0f4a1a7f1c2d"
	if _, err := st.InsertSession(ctx, store.Session{
		ID: id, Username: "rude", SetID: "2026-12-10", SetVersion: "v",
		Distance: 500, StartedAt: t0, FinishedAt: t0, ReceivedAt: t0, Device: "d",
	}); err != nil {
		t.Fatal(err)
	}
	st.Close()
	t.Setenv("DB_DSN", dsn)

	if err := hideSession(nil); err == nil {
		t.Error("missing id must print usage")
	}
	if err := hideSession([]string{"00000000-0000-4000-8000-000000000000"}); err == nil || !strings.Contains(err.Error(), "no session") {
		t.Errorf("unknown id: err = %v", err)
	}
	if err := hideSession([]string{strings.ToUpper(id)}); err != nil {
		t.Fatal(err)
	}

	st, _ = sqlite.Open(ctx, dsn)
	defer st.Close()
	if entries, _ := st.Leaderboard(ctx, "2026-12-10", 5); len(entries) != 0 {
		t.Errorf("session still on the leaderboard: %+v", entries)
	}
}

func TestBackupCommand(t *testing.T) {
	dir := t.TempDir()
	dsn := "file:" + filepath.Join(dir, "live.db")
	ctx := context.Background()
	st, err := sqlite.Open(ctx, dsn)
	if err != nil {
		t.Fatal(err)
	}
	t0 := time.Date(2026, 12, 10, 9, 0, 0, 0, time.UTC)
	if _, err := st.InsertSession(ctx, store.Session{
		ID: "s1", Username: "ana", SetID: "2026-12-10", SetVersion: "v",
		Distance: 42, StartedAt: t0, FinishedAt: t0, ReceivedAt: t0, Device: "d",
	}); err != nil {
		t.Fatal(err)
	}
	defer st.Close() // the "server" keeps the database open during the backup
	t.Setenv("DB_DSN", dsn)

	out := filepath.Join(dir, "copy.db")
	if err := backup([]string{"--out", out}); err != nil {
		t.Fatal(err)
	}
	b, err := sqlite.Open(ctx, "file:"+out)
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	if got, err := b.GetSession(ctx, "s1"); err != nil || got.Distance != 42 {
		t.Errorf("backup content = %+v, %v", got, err)
	}
	if err := backup([]string{"--out", out}); err == nil {
		t.Error("second backup to the same file must fail, not overwrite")
	}
}
