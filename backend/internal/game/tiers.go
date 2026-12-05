package game

// TierKey identifies a step on the career ladder.
type TierKey string

const (
	TierStudent     TierKey = "student"
	TierIntern      TierKey = "intern"
	TierJunior      TierKey = "junior"
	TierMedior      TierKey = "medior"
	TierSenior      TierKey = "senior"
	TierStaff       TierKey = "staff"
	TierJetbrillion TierKey = "jetbrillion"
)

// Tier is one row of the tier table, sent to the client in GET /question-sets.
type Tier struct {
	Key    TierKey `json:"key"`
	Label  string  `json:"label"`
	Meters int     `json:"meters"`
}

var tiers = []Tier{
	{TierStudent, "Student", 100},
	{TierIntern, "Intern", 200},
	{TierJunior, "Junior", 350},
	{TierMedior, "Medior", 500},
	{TierSenior, "Senior", 650},
	{TierStaff, "Staff", 800},
	{TierJetbrillion, "One in a JetBrillion", 1000},
}

var tiersByKey = func() map[TierKey]Tier {
	m := make(map[TierKey]Tier, len(tiers))
	for _, t := range tiers {
		m[t.Key] = t
	}
	return m
}()

// Tiers returns the tier table from lowest to highest. The slice is a copy.
func Tiers() []Tier {
	out := make([]Tier, len(tiers))
	copy(out, tiers)
	return out
}

// LookupTier returns the tier for key and whether it exists.
func LookupTier(key TierKey) (Tier, bool) {
	t, ok := tiersByKey[key]
	return t, ok
}

// TierKeys returns the tier keys from lowest to highest, as plain strings
// (used to configure the content validator).
func TierKeys() []string {
	out := make([]string, len(tiers))
	for i, t := range tiers {
		out[i] = string(t.Key)
	}
	return out
}
