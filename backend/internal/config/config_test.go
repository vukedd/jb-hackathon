package config

import (
	"log/slog"
	"slices"
	"strings"
	"testing"
)

func env(m map[string]string) func(string) string {
	return func(k string) string { return m[k] }
}

func TestLoadDefaults(t *testing.T) {
	cfg, err := Load(env(map[string]string{"DEVICE_KEYS": "tablet1"}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != 8080 {
		t.Errorf("Port = %d, want 8080", cfg.Port)
	}
	if cfg.ContentDir != "../content" {
		t.Errorf("ContentDir = %q", cfg.ContentDir)
	}
	if cfg.DBDSN != "file:jetbrillion.db?_pragma=journal_mode(WAL)" {
		t.Errorf("DBDSN = %q", cfg.DBDSN)
	}
	if cfg.Location.String() != "Europe/Belgrade" {
		t.Errorf("Location = %q", cfg.Location)
	}
	if cfg.Blocklist != "../contract/username_blocklist.json" || cfg.LogLevel != slog.LevelInfo {
		t.Errorf("Blocklist = %q, LogLevel = %v", cfg.Blocklist, cfg.LogLevel)
	}
	if cfg.AdminKey != "" || cfg.StaticDir != "" || cfg.CORSOrigin != "" {
		t.Errorf("optional values should default to empty: %+v", cfg)
	}
}

func TestLoadOverrides(t *testing.T) {
	cfg, err := Load(env(map[string]string{
		"PORT":               "9000",
		"CONTENT_DIR":        "/srv/content",
		"DB_DSN":             "file::memory:",
		"DEVICE_KEYS":        " a , b,,c ",
		"ADMIN_KEY":          "secret",
		"TIMEZONE":           "UTC",
		"STATIC_DIR":         "/srv/www",
		"CORS_ORIGIN":        "http://localhost:4200",
		"USERNAME_BLOCKLIST": "/etc/blocklist.json",
		"LOG_LEVEL":          "DEBUG",
	}))
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Port != 9000 || cfg.ContentDir != "/srv/content" || cfg.DBDSN != "file::memory:" ||
		cfg.AdminKey != "secret" || cfg.Location.String() != "UTC" ||
		cfg.StaticDir != "/srv/www" || cfg.CORSOrigin != "http://localhost:4200" {
		t.Errorf("unexpected config: %+v", cfg)
	}
	if cfg.Blocklist != "/etc/blocklist.json" || cfg.LogLevel != slog.LevelDebug {
		t.Errorf("Blocklist = %q, LogLevel = %v", cfg.Blocklist, cfg.LogLevel)
	}
	if !slices.Equal(cfg.DeviceKeys, []string{"a", "b", "c"}) {
		t.Errorf("DeviceKeys = %q, want [a b c] (trimmed, empty entries dropped)", cfg.DeviceKeys)
	}
}

func TestLoadErrors(t *testing.T) {
	cases := []struct {
		name    string
		env     map[string]string
		wantErr string
	}{
		{"missing device keys", map[string]string{}, "DEVICE_KEYS"},
		{"only blank device keys", map[string]string{"DEVICE_KEYS": " , ,"}, "DEVICE_KEYS"},
		{"bad port", map[string]string{"DEVICE_KEYS": "k", "PORT": "abc"}, "PORT"},
		{"port out of range", map[string]string{"DEVICE_KEYS": "k", "PORT": "70000"}, "PORT"},
		{"bad timezone", map[string]string{"DEVICE_KEYS": "k", "TIMEZONE": "Mars/Olympus"}, "TIMEZONE"},
		{"bad log level", map[string]string{"DEVICE_KEYS": "k", "LOG_LEVEL": "loud"}, "LOG_LEVEL"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := Load(env(tc.env))
			if err == nil || !strings.Contains(err.Error(), tc.wantErr) {
				t.Fatalf("err = %v, want it to mention %s", err, tc.wantErr)
			}
		})
	}
}
