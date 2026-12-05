// Package game holds the rules shared with the client: constants, tiers and scoring.
// It depends on nothing else in the project.
package game

// Shared constants (plan Part 0). Keep in sync with the client's game.config.ts.
const (
	QuestionsPerSession = 6
	AnswerMS            = 25000 // server validates timeMs <= AnswerMS
	LeaderboardSize     = 5
	LeaderboardMaxLimit = 20
	UsernameMin         = 2
	UsernameMax         = 16
	Timezone            = "Europe/Belgrade"
)
