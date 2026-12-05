package game

// Result is the score for one question.
type Result struct {
	Tier    TierKey // "" when timed out or the answer is unknown
	Meters  int
	Unknown bool // an answerId was sent but the question does not have it
}

// Score scores one submitted answer (plan §2.6, step 3).
//
//   - answerID == nil        -> timed out: 0 m, no tier
//   - tierOf finds the id    -> that tier's meters
//   - tierOf does not find it -> 0 m, Unknown = true. The caller logs a warning
//     but must not reject the submission: the content probably changed after
//     the tablet cached it, and a rejection would leave it stuck in the outbox.
//
// tierOf looks the answer up in the question; it keeps this package free of
// the content package.
func Score(answerID *string, tierOf func(answerID string) (TierKey, bool)) Result {
	if answerID == nil {
		return Result{}
	}
	key, ok := tierOf(*answerID)
	if !ok {
		return Result{Unknown: true}
	}
	tier, ok := LookupTier(key)
	if !ok { // cannot happen with validated content; treat like an unknown answer
		return Result{Unknown: true}
	}
	return Result{Tier: tier.Key, Meters: tier.Meters}
}

// Distance is the total of all question scores.
func Distance(results []Result) int {
	total := 0
	for _, r := range results {
		total += r.Meters
	}
	return total
}
