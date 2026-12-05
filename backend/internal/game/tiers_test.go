package game

import "testing"

func TestTiersMatchPlan(t *testing.T) {
	want := []Tier{
		{"student", "Student", 10},
		{"intern", "Intern", 25},
		{"junior", "Junior", 50},
		{"medior", "Medior", 150},
		{"senior", "Senior", 250},
		{"staff", "Staff", 500},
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
	if Tiers()[0].Meters != 10 {
		t.Fatal("Tiers() exposed the internal table")
	}
}

func TestLookupTier(t *testing.T) {
	if tier, ok := LookupTier(TierMedior); !ok || tier.Meters != 150 {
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
