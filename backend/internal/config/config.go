// Package config reads the server configuration from environment variables (plan §2.3).
package config

import (
	"errors"
	"fmt"
	"log/slog"
	"strconv"
	"strings"
	"time"
)

// DefaultContentDir is relative to backend/, where the server is started.
const DefaultContentDir = "../content"

// DefaultDBDSN creates jetbrillion.db next to where the server is started.
const DefaultDBDSN = "file:jetbrillion.db?_pragma=journal_mode(WAL)"

// DefaultBlocklist is the username blocklist shared with the client.
const DefaultBlocklist = "../contract/username_blocklist.json"

type Config struct {
	Port       int
	ContentDir string
	DBDSN      string
	DeviceKeys []string
	AdminKey   string // empty = admin endpoints disabled
	Location   *time.Location
	StaticDir  string // empty = do not serve the client
	CORSOrigin string // empty = no CORS headers
	Blocklist  string // path to the username blocklist (JSON array)
	LogLevel   slog.Level
}

// Load builds a Config from getenv (pass os.Getenv in production).
func Load(getenv func(string) string) (Config, error) {
	get := func(key, def string) string {
		if v := strings.TrimSpace(getenv(key)); v != "" {
			return v
		}
		return def
	}

	var errs []error

	port, err := strconv.Atoi(get("PORT", "8080"))
	if err != nil || port < 1 || port > 65535 {
		errs = append(errs, fmt.Errorf("PORT must be a number between 1 and 65535, got %q", getenv("PORT")))
	}

	var keys []string
	for _, k := range strings.Split(getenv("DEVICE_KEYS"), ",") {
		if k = strings.TrimSpace(k); k != "" {
			keys = append(keys, k)
		}
	}
	if len(keys) == 0 {
		errs = append(errs, errors.New("DEVICE_KEYS is required (comma-separated, one per tablet)"))
	}

	tz := get("TIMEZONE", "Europe/Belgrade")
	loc, err := time.LoadLocation(tz)
	if err != nil {
		errs = append(errs, fmt.Errorf("TIMEZONE %q: %w", tz, err))
	}

	var level slog.Level
	if err := level.UnmarshalText([]byte(get("LOG_LEVEL", "info"))); err != nil {
		errs = append(errs, fmt.Errorf("LOG_LEVEL must be debug, info, warn or error, got %q", getenv("LOG_LEVEL")))
	}

	if len(errs) > 0 {
		return Config{}, errors.Join(errs...)
	}

	return Config{
		Port:       port,
		ContentDir: get("CONTENT_DIR", DefaultContentDir),
		DBDSN:      get("DB_DSN", DefaultDBDSN),
		DeviceKeys: keys,
		AdminKey:   get("ADMIN_KEY", ""),
		Location:   loc,
		StaticDir:  get("STATIC_DIR", ""),
		CORSOrigin: get("CORS_ORIGIN", ""),
		Blocklist:  get("USERNAME_BLOCKLIST", DefaultBlocklist),
		LogLevel:   level,
	}, nil
}
