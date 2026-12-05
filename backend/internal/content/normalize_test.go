package content

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

// contractDir is the shared contract folder at the repository root.
var contractDir = filepath.Join("..", "..", "..", "contract")

func readJSON(t *testing.T, path string, v any) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(data, v); err != nil {
		t.Fatalf("%s: %v", path, err)
	}
}

// TestNormalizeContract runs the vectors shared with the client (plan §1.8).
func TestNormalizeContract(t *testing.T) {
	var cases []struct {
		Input    string `json:"input"`
		Expected string `json:"expected"`
	}
	readJSON(t, filepath.Join(contractDir, "normalize_cases.json"), &cases)
	if len(cases) == 0 {
		t.Fatal("normalize_cases.json is empty")
	}
	for _, c := range cases {
		if got := Normalize(c.Input); got != c.Expected {
			t.Errorf("Normalize(%q) = %q, want %q", c.Input, got, c.Expected)
		}
	}
}

func TestNormalizeIsIdempotent(t *testing.T) {
	for _, in := range []string{"Cherry Pick", "C++", "Gödel", "ＧＩＴ", "O(n log n)"} {
		once := Normalize(in)
		if twice := Normalize(once); twice != once {
			t.Errorf("Normalize(Normalize(%q)) = %q, want %q", in, twice, once)
		}
	}
}

// TestFixtureAnswerIDsAreNormalized keeps contract/fixtures/question-sets.json
// honest: every answers[].id must be Normalize(text), and keys must not collide.
func TestFixtureAnswerIDsAreNormalized(t *testing.T) {
	var fixture struct {
		Sets []struct {
			ID        string `json:"id"`
			Questions []struct {
				ID      string `json:"id"`
				Answers []struct {
					ID      string   `json:"id"`
					Text    string   `json:"text"`
					Aliases []string `json:"aliases"`
				} `json:"answers"`
			} `json:"questions"`
		} `json:"sets"`
	}
	readJSON(t, filepath.Join(contractDir, "fixtures", "question-sets.json"), &fixture)

	for _, set := range fixture.Sets {
		for _, q := range set.Questions {
			seen := map[string]string{}
			for _, a := range q.Answers {
				if want := Normalize(a.Text); a.ID != want {
					t.Errorf("%s/%s: answer %q has id %q, want %q", set.ID, q.ID, a.Text, a.ID, want)
				}
				for _, s := range append([]string{a.Text}, a.Aliases...) {
					key := Normalize(s)
					if other, dup := seen[key]; dup {
						t.Errorf("%s/%s: %q and %q both normalize to %q", set.ID, q.ID, other, s, key)
					}
					seen[key] = s
				}
			}
		}
	}
}
