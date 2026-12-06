package game

import "testing"

func TestTiersMatchPlan(t *testing.T) {
	want := []Tier{
		{"student", "Student", 100},
		{"intern", "Intern", 200},
		{"junior", "Junior", 350},
		{"medior", "Medior", 500},
		{"senior", "Senior", 650},
		{"staff", "Staff", 800},
		{"jetbrillion", "One in a JetBrillion", 1000},
	}
	got := Tiers()
	if len(got) != len(want) {
		t.Fatalf("got %d tiers, want %d", len(got), len(want))
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("tier %d: got %+v, want %+v", i, got[i], want[i])
		}
	}
}

func TestTiersReturnsCopy(t *testing.T) {
	Tiers()[0].Meters = 9999
	if Tiers()[0].Meters != 100 {
		t.Fatal("Tiers() exposed the internal table")
	}
}

func TestLookupTier(t *testing.T) {
	if tier, ok := LookupTier(TierMedior); !ok || tier.Meters != 500 {
		t.Errorf("LookupTier(medior) = %+v, %v", tier, ok)
	}
	if _, ok := LookupTier("principal"); ok {
		t.Error("LookupTier accepted an unknown key")
	}
}

func TestTierKeys(t *testing.T) {
	got := TierKeys()
	want := []string{"student", "intern", "junior", "medior", "senior", "staff", "jetbrillion"}
	if len(got) != len(want) {
		t.Fatalf("TierKeys() = %v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("TierKeys()[%d] = %q, want %q", i, got[i], want[i])
		}
	}
}
