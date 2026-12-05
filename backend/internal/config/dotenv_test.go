package config

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestParseDotEnv(t *testing.T) {
	input := `
# full-line comment

PORT=9000
  SPACED  =  trimmed value
export ADMIN_KEY=secret
DB_DSN=file:jetbrillion.db?_pragma=journal_mode(WAL)
QUOTED="has # hash and  spaces"
SINGLE='single # quoted'
TRAILING=value # trailing comment
HASH_NO_SPACE=abc#def
EMPTY=
EMPTY_QUOTED=""
WITH_EQUALS=a=b=c
`
	got, err := parseDotEnv(strings.NewReader(input))
	if err != nil {
		t.Fatal(err)
	}
	want := [][2]string{
		{"PORT", "9000"},
		{"SPACED", "trimmed value"},
		{"ADMIN_KEY", "secret"},
		{"DB_DSN", "file:jetbrillion.db?_pragma=journal_mode(WAL)"},
		{"QUOTED", "has # hash and  spaces"},
		{"SINGLE", "single # quoted"},
		{"TRAILING", "value"},
		{"HASH_NO_SPACE", "abc#def"},
		{"EMPTY", ""},
		{"EMPTY_QUOTED", ""},
		{"WITH_EQUALS", "a=b=c"},
	}
	if !slices.Equal(got, want) {
		t.Errorf("got  %q\nwant %q", got, want)
	}
}

func TestParseDotEnvErrors(t *testing.T) {
	cases := map[string]string{
		"no equals":         "JUST_A_WORD",
		"empty key":         "=value",
		"space in key":      "MY KEY=value",
		"unterminated":      `KEY="oops`,
		"lone quote":        `KEY="`,
		"error has line no": "OK=1\nbroken",
	}
	for name, input := range cases {
		t.Run(name, func(t *testing.T) {
			_, err := parseDotEnv(strings.NewReader(input))
			if err == nil {
				t.Fatal("expected an error")
			}
			if name == "error has line no" && !strings.Contains(err.Error(), "line 2") {
				t.Errorf("err = %v, want it to mention line 2", err)
			}
		})
	}
}

func TestLoadDotEnvShellWins(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".env")
	if err := os.WriteFile(path, []byte("JB_TEST_FROM_FILE=file\nJB_TEST_SHELL=file\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("JB_TEST_SHELL", "shell") // already set: must not be overridden
	t.Setenv("JB_TEST_FROM_FILE", "")  // registers cleanup with t.Setenv...
	os.Unsetenv("JB_TEST_FROM_FILE")   // ...then make it truly unset

	if err := LoadDotEnv(path); err != nil {
		t.Fatal(err)
	}
	if got := os.Getenv("JB_TEST_FROM_FILE"); got != "file" {
		t.Errorf("JB_TEST_FROM_FILE = %q, want %q", got, "file")
	}
	if got := os.Getenv("JB_TEST_SHELL"); got != "shell" {
		t.Errorf("JB_TEST_SHELL = %q, want shell value to win", got)
	}
}

func TestLoadDotEnvMissingFileIsFine(t *testing.T) {
	if err := LoadDotEnv(filepath.Join(t.TempDir(), "does-not-exist")); err != nil {
		t.Fatalf("missing .env should be ignored, got %v", err)
	}
}

func TestLoadDotEnvReportsPath(t *testing.T) {
	path := filepath.Join(t.TempDir(), ".env")
	if err := os.WriteFile(path, []byte("broken\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	err := LoadDotEnv(path)
	if err == nil || !strings.Contains(err.Error(), path) {
		t.Fatalf("err = %v, want it to name the file", err)
	}
}

// TestExampleFileLoads makes sure the committed .env.example stays valid
// and produces a working config.
func TestExampleFileLoads(t *testing.T) {
	f, err := os.Open(filepath.Join("..", "..", ".env.example"))
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	vars, err := parseDotEnv(f)
	if err != nil {
		t.Fatal(err)
	}
	m := map[string]string{}
	for _, kv := range vars {
		m[kv[0]] = kv[1]
	}
	if _, err := Load(func(k string) string { return m[k] }); err != nil {
		t.Fatalf(".env.example does not produce a valid config: %v", err)
	}
}
