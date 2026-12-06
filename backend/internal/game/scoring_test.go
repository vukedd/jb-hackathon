package game

import "testing"

func TestScore(t *testing.T) {
	question := map[string]TierKey{
		"clone":      TierStudent,
		"pull":       TierIntern,
		"rebase":     TierJunior,
		"cherrypick": TierMedior,
		"bisect":     TierSenior,
		"reflog":     TierStaff,
		"rerere":     TierJetbrillion,
		"broken":     "principal", // not a real tier
	}
	tierOf := func(id string) (TierKey, bool) { k, ok := question[id]; return k, ok }
	id := func(s string) *string { return &s }

	cases := []struct {
		name     string
		answerID *string
		want     Result
	}{
		{"timed out", nil, Result{}},
		{"student", id("clone"), Result{Tier: TierStudent, Meters: 100}},
		{"intern", id("pull"), Result{Tier: TierIntern, Meters: 200}},
		{"junior", id("rebase"), Result{Tier: TierJunior, Meters: 350}},
		{"medior", id("cherrypick"), Result{Tier: TierMedior, Meters: 500}},
		{"senior", id("bisect"), Result{Tier: TierSenior, Meters: 650}},
		{"staff", id("reflog"), Result{Tier: TierStaff, Meters: 800}},
		{"jetbrillion", id("rerere"), Result{Tier: TierJetbrillion, Meters: 1000}},
		{"unknown answer", id("push --force"), Result{Unknown: true}},
		{"empty answer id", id(""), Result{Unknown: true}},
		{"invalid tier in content", id("broken"), Result{Unknown: true}},
	}
	for _, tc := range cases {
		if got := Score(tc.answerID, tierOf); got != tc.want {
			t.Errorf("%s: Score = %+v, want %+v", tc.name, got, tc.want)
		}
	}
}

func TestDistance(t *testing.T) {
	if got := Distance(nil); got != 0 {
		t.Errorf("Distance(nil) = %d", got)
	}
	results := []Result{{Meters: 150}, {}, {Meters: 1000}, {Unknown: true}, {Meters: 10}, {Meters: 150}}
	if got := Distance(results); got != 1310 {
		t.Errorf("Distance = %d, want 1310", got)
	}
}
