package httpapi

import (
	"time"

	"jetbrillion/internal/content"
	"jetbrillion/internal/game"
	"jetbrillion/internal/session"
)

// Request and response bodies. These must match plan Part 1 exactly.

// GET /api/v1/question-sets (§1.4)
type questionSetsResponse struct {
	Tiers []tierDTO        `json:"tiers"`
	Sets  []questionSetDTO `json:"sets"`
}

type tierDTO struct {
	Key    string `json:"key"`
	Label  string `json:"label"`
	Meters int    `json:"meters"`
}

type questionSetDTO struct {
	ID        string        `json:"id"`
	Date      string        `json:"date"`
	Version   string        `json:"version"`
	Questions []questionDTO `json:"questions"`
}

type questionDTO struct {
	ID             string      `json:"id"`
	Position       int         `json:"position"`
	Category       string      `json:"category"`
	Prompt         string      `json:"prompt"`
	IgnorePrefixes []string    `json:"ignorePrefixes"`
	Tip            string      `json:"tip,omitempty"`
	Answers        []answerDTO `json:"answers"`
}

type answerDTO struct {
	ID      string   `json:"id"`
	Text    string   `json:"text"`
	Aliases []string `json:"aliases"`
	Tier    string   `json:"tier"`
	Fact    string   `json:"fact,omitempty"`
}

func toTierDTOs(tiers []game.Tier) []tierDTO {
	out := make([]tierDTO, len(tiers))
	for i, t := range tiers {
		out[i] = tierDTO{Key: string(t.Key), Label: t.Label, Meters: t.Meters}
	}
	return out
}

func toQuestionSetDTO(s *content.QuestionSet) questionSetDTO {
	qs := make([]questionDTO, len(s.Questions))
	for i, q := range s.Questions {
		as := make([]answerDTO, len(q.Answers))
		for j, a := range q.Answers {
			as[j] = answerDTO{ID: a.ID, Text: a.Text, Aliases: emptyIfNil(a.Aliases), Tier: a.Tier, Fact: a.Fact}
		}
		qs[i] = questionDTO{
			ID:             q.ID,
			Position:       q.Position,
			Category:       q.Category,
			Prompt:         q.Prompt,
			IgnorePrefixes: emptyIfNil(q.IgnorePrefixes),
			Tip:            q.Tip,
			Answers:        as,
		}
	}
	return questionSetDTO{ID: s.ID, Date: s.Date, Version: s.Version, Questions: qs}
}

func emptyIfNil(s []string) []string {
	if s == nil {
		return []string{}
	}
	return s
}

// POST /api/v1/sessions (§1.5)
type submitSessionRequest struct {
	ID                 string            `json:"id"`
	Username           string            `json:"username"`
	QuestionSetID      string            `json:"questionSetId"`
	QuestionSetVersion string            `json:"questionSetVersion"`
	StartedAt          time.Time         `json:"startedAt"`
	FinishedAt         time.Time         `json:"finishedAt"`
	Answers            []submitAnswerDTO `json:"answers"`
}

type submitAnswerDTO struct {
	QuestionID   string  `json:"questionId"`
	AnswerID     *string `json:"answerId"` // null = timed out
	WrongGuesses int     `json:"wrongGuesses"`
	TimeMs       int     `json:"timeMs"`
}

type submitSessionResponse struct {
	ID       string `json:"id"`
	Distance int    `json:"distance"`
}

func (r submitSessionRequest) toSubmission() session.Submission {
	answers := make([]session.SubmittedAnswer, len(r.Answers))
	for i, a := range r.Answers {
		answers[i] = session.SubmittedAnswer{
			QuestionID:   a.QuestionID,
			AnswerID:     a.AnswerID,
			WrongGuesses: a.WrongGuesses,
			TimeMs:       a.TimeMs,
		}
	}
	return session.Submission{
		ID:                 r.ID,
		Username:           r.Username,
		QuestionSetID:      r.QuestionSetID,
		QuestionSetVersion: r.QuestionSetVersion,
		StartedAt:          r.StartedAt,
		FinishedAt:         r.FinishedAt,
		Answers:            answers,
	}
}

// GET /api/v1/leaderboard (§1.7). Emails are never part of any public response.
type leaderboardResponse struct {
	Date    string                `json:"date"`
	Entries []leaderboardEntryDTO `json:"entries"`
}

type leaderboardEntryDTO struct {
	ID         string `json:"id"`
	Username   string `json:"username"`
	Distance   int    `json:"distance"`
	FinishedAt string `json:"finishedAt"`
}
