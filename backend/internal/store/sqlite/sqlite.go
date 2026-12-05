// Package sqlite implements store.Store on SQLite (modernc.org/sqlite, no cgo).
package sqlite

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"os"
	"strings"
	"time"

	_ "modernc.org/sqlite" // registers the "sqlite" driver

	"jetbrillion/internal/store"
)

// timeLayout is fixed-width (always 3 fractional digits, always Z), so
// comparing the stored text gives the same order as comparing the times.
const timeLayout = "2006-01-02T15:04:05.000Z"

func formatTime(t time.Time) string { return t.UTC().Format(timeLayout) }

// parseTime accepts any RFC 3339 form: the driver hands TIMESTAMP columns back
// in its own format (trailing zeros dropped), even though we store timeLayout.
func parseTime(s string) (time.Time, error) { return time.Parse(time.RFC3339Nano, s) }

type Store struct {
	db  *sql.DB
	now func() time.Time
}

var _ store.Store = (*Store)(nil)

// Open opens (or creates) the database and runs pending migrations.
// Foreign keys and a busy timeout are always enabled.
func Open(ctx context.Context, dsn string) (*Store, error) {
	sep := "?"
	if strings.Contains(dsn, "?") {
		sep = "&"
	}
	dsn += sep + "_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)"

	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, err
	}
	if err := db.PingContext(ctx); err != nil {
		db.Close()
		return nil, fmt.Errorf("open database: %w", err)
	}
	if err := migrate(ctx, db); err != nil {
		db.Close()
		return nil, err
	}
	return &Store{db: db, now: time.Now}, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) InsertSession(ctx context.Context, sess store.Session) (bool, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return false, err
	}
	defer tx.Rollback()

	res, err := tx.ExecContext(ctx, `
		INSERT INTO sessions (id, username, set_id, set_version, distance,
		                      started_at, finished_at, received_at, device, hidden)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		ON CONFLICT (id) DO NOTHING`,
		sess.ID, sess.Username, sess.SetID, sess.SetVersion, sess.Distance,
		formatTime(sess.StartedAt), formatTime(sess.FinishedAt), formatTime(sess.ReceivedAt),
		sess.Device, sess.Hidden)
	if err != nil {
		return false, err
	}
	if n, err := res.RowsAffected(); err != nil {
		return false, err
	} else if n == 0 {
		return false, nil // already stored: idempotent retry
	}

	for _, a := range sess.Answers {
		if _, err := tx.ExecContext(ctx, `
			INSERT INTO session_answers (session_id, question_id, position, answer_id,
			                             tier, meters, wrong_guesses, time_ms)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
			sess.ID, a.QuestionID, a.Position, a.AnswerID, a.Tier, a.Meters, a.WrongGuesses, a.TimeMs); err != nil {
			return false, fmt.Errorf("insert answer %s: %w", a.QuestionID, err)
		}
	}
	return true, tx.Commit()
}

func (s *Store) GetSession(ctx context.Context, id string) (store.Session, error) {
	var (
		sess                        store.Session
		started, finished, received string
	)
	err := s.db.QueryRowContext(ctx, `
		SELECT id, username, set_id, set_version, distance,
		       started_at, finished_at, received_at, device, hidden
		FROM sessions WHERE id = ?`, id).Scan(
		&sess.ID, &sess.Username, &sess.SetID, &sess.SetVersion, &sess.Distance,
		&started, &finished, &received, &sess.Device, &sess.Hidden)
	if errors.Is(err, sql.ErrNoRows) {
		return store.Session{}, store.ErrNotFound
	}
	if err != nil {
		return store.Session{}, err
	}
	if sess.StartedAt, err = parseTime(started); err != nil {
		return store.Session{}, err
	}
	if sess.FinishedAt, err = parseTime(finished); err != nil {
		return store.Session{}, err
	}
	if sess.ReceivedAt, err = parseTime(received); err != nil {
		return store.Session{}, err
	}

	rows, err := s.db.QueryContext(ctx, `
		SELECT question_id, position, answer_id, tier, meters, wrong_guesses, time_ms
		FROM session_answers WHERE session_id = ? ORDER BY position`, id)
	if err != nil {
		return store.Session{}, err
	}
	defer rows.Close()
	for rows.Next() {
		var a store.SessionAnswer
		if err := rows.Scan(&a.QuestionID, &a.Position, &a.AnswerID, &a.Tier,
			&a.Meters, &a.WrongGuesses, &a.TimeMs); err != nil {
			return store.Session{}, err
		}
		sess.Answers = append(sess.Answers, a)
	}
	return sess, rows.Err()
}

func (s *Store) Leaderboard(ctx context.Context, setID string, limit int) ([]store.LeaderboardEntry, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT id, username, distance, finished_at
		FROM sessions
		WHERE set_id = ? AND hidden = FALSE
		ORDER BY distance DESC, finished_at ASC
		LIMIT ?`, setID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []store.LeaderboardEntry{}
	for rows.Next() {
		var (
			e        store.LeaderboardEntry
			finished string
		)
		if err := rows.Scan(&e.ID, &e.Username, &e.Distance, &finished); err != nil {
			return nil, err
		}
		if e.FinishedAt, err = parseTime(finished); err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, rows.Err()
}

func (s *Store) HideSession(ctx context.Context, id string) error {
	res, err := s.db.ExecContext(ctx, `UPDATE sessions SET hidden = TRUE WHERE id = ?`, id)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil {
		return err
	} else if n == 0 {
		return store.ErrNotFound
	}
	return nil
}

func (s *Store) UpsertContact(ctx context.Context, sessionID, email string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var exists int
	if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM sessions WHERE id = ?`, sessionID).Scan(&exists); err != nil {
		return err
	}
	if exists == 0 {
		return store.ErrNotFound
	}

	now := formatTime(s.now())
	if _, err := tx.ExecContext(ctx, `
		INSERT INTO contacts (session_id, email, created_at, updated_at)
		VALUES (?, ?, ?, ?)
		ON CONFLICT (session_id) DO UPDATE SET email = excluded.email, updated_at = excluded.updated_at`,
		sessionID, email, now, now); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) ListContacts(ctx context.Context) ([]store.Contact, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT c.session_id, c.email, s.username, s.distance, s.set_id, s.finished_at
		FROM contacts c JOIN sessions s ON s.id = c.session_id
		ORDER BY c.created_at, c.session_id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := []store.Contact{}
	for rows.Next() {
		var (
			c        store.Contact
			finished string
		)
		if err := rows.Scan(&c.SessionID, &c.Email, &c.Username, &c.Distance, &c.SetDate, &finished); err != nil {
			return nil, err
		}
		if c.FinishedAt, err = parseTime(finished); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// Backup writes a consistent copy of the whole database to path with
// VACUUM INTO. It is safe while the server is running: copying the .db file
// by hand is not, because recent writes may still be in the -wal file.
// The file must not exist yet. It is created with mode 0600 (it holds emails).
func (s *Store) Backup(ctx context.Context, path string) error {
	if _, err := os.Stat(path); err == nil {
		return fmt.Errorf("%s already exists", path)
	}
	if _, err := s.db.ExecContext(ctx, `VACUUM INTO ?`, path); err != nil {
		return fmt.Errorf("backup to %s: %w", path, err)
	}
	return os.Chmod(path, 0o600)
}
