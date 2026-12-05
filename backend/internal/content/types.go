// Package content loads the read-only question sets from YAML (plan §2.5).
// It depends on nothing else in the project: the tier keys and question count
// are passed in through Rules.
package content

// DateLayout is the format of set IDs, dates and file names.
const DateLayout = "2006-01-02"

type Answer struct {
	ID      string   `json:"id"` // Normalize(Text); what the client sends back
	Text    string   `json:"text"`
	Aliases []string `json:"aliases"`
	Tier    string   `json:"tier"`
	Fact    string   `json:"fact,omitempty"` // display only ("JetBrains Air suggests"); never scored
}

type Question struct {
	ID             string   `json:"id"`
	Position       int      `json:"position"` // 1-based
	Category       string   `json:"category"`
	Prompt         string   `json:"prompt"`
	IgnorePrefixes []string `json:"ignorePrefixes"`
	Tip            string   `json:"tip,omitempty"` // display only, shown when the answer has no fact or on timeout
	Answers        []Answer `json:"answers"`
}

// QuestionSet is shared by all requests once loaded: treat it as read-only.
type QuestionSet struct {
	ID        string     `json:"id"`
	Date      string     `json:"date"`
	Version   string     `json:"version"` // first 8 hex chars of SHA-256 over the canonical JSON
	Questions []Question `json:"questions"`
}

// Answer returns the answer with the given id, if the question has it.
func (q *Question) Answer(id string) (Answer, bool) {
	for _, a := range q.Answers {
		if a.ID == id {
			return a, true
		}
	}
	return Answer{}, false
}

// The YAML file format. Kept separate from the types above so a file cannot
// set derived fields (version, position, answer id).
type rawSet struct {
	ID        string        `yaml:"id"`
	Date      string        `yaml:"date"`
	Questions []rawQuestion `yaml:"questions"`
}

type rawQuestion struct {
	ID             string      `yaml:"id"`
	Category       string      `yaml:"category"`
	Prompt         string      `yaml:"prompt"`
	IgnorePrefixes []string    `yaml:"ignorePrefixes"`
	Tip            string      `yaml:"tip"`
	Answers        []rawAnswer `yaml:"answers"`
}

type rawAnswer struct {
	Text    string   `yaml:"text"`
	Tier    string   `yaml:"tier"`
	Aliases []string `yaml:"aliases"`
	Fact    string   `yaml:"fact"`
}
