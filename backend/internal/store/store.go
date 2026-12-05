// Package store defines how sessions, answers and contacts are persisted
// (plan §2.4). The implementation lives in a sub-package (sqlite/).
package store

import (
	"context"
	"errors"
	"time"
)

// ErrNotFound is returned when a session does not exist.
var ErrNotFound = errors.New("not found")

// Session is one finished game, as stored.
type Session struct {
	ID         string // client UUID, the idempotency key
	Username   string
	SetID      string // = set date
	SetVersion string
	Distance   int // computed by the server
	StartedAt  time.Time
	FinishedAt time.Time
	ReceivedAt time.Time
	Device     string // unused since device keys were removed; always ""
	Hidden     bool
	Answers    []SessionAnswer // in question order
}

type SessionAnswer struct {
	QuestionID   string
	Position     int     // 1-based
	AnswerID     *string // nil = timed out
	Tier         *string // nil = timed out or unknown answer
	Meters       int
	WrongGuesses int
	TimeMs       int
}

type LeaderboardEntry struct {
	ID         string
	Username   string
	Distance   int
	FinishedAt time.Time
}

// Contact is one email with the session it belongs to (for export-contacts).
type Contact struct {
	SessionID  string
	Email      string
	Username   string
	Distance   int
	SetDate    string
	FinishedAt time.Time
}

type Store interface {
	// InsertSession stores the session and its answers in one transaction.
	// If the id already exists it stores nothing and returns inserted=false.
	InsertSession(ctx context.Context, s Session) (inserted bool, err error)
	GetSession(ctx context.Context, id string) (Session, error)       // ErrNotFound
	UpsertContact(ctx context.Context, sessionID, email string) error // ErrNotFound if no session
	// Leaderboard returns visible sessions of a set, ordered by
	// distance DESC, finished_at ASC.
	Leaderboard(ctx context.Context, setID string, limit int) ([]LeaderboardEntry, error)
	HideSession(ctx context.Context, id string) error // ErrNotFound
	ListContacts(ctx context.Context) ([]Contact, error)
	Close() error
}
