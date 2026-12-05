// Command jetbrillion runs the Jetbrillion server and its operator tools.
//
//	jetbrillion [serve]                              start the HTTP server (default)
//	jetbrillion validate-content [dir]               check <dir>/sets/*.yaml (default: CONTENT_DIR)
//	jetbrillion export-contacts [--out contacts.csv] emails for the recruiting team
//	jetbrillion hide-session <id>                    hide a session from the leaderboard
//	jetbrillion backup [--out file.db]               consistent copy of the database, safe while serving
//	jetbrillion healthcheck                          exit 0 if the local server answers /healthz (for Docker)
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"syscall"
	"time"
	_ "time/tzdata" // Europe/Belgrade works even on images without zoneinfo

	"jetbrillion/internal/config"
	"jetbrillion/internal/content"
	"jetbrillion/internal/game"
	"jetbrillion/internal/httpapi"
	"jetbrillion/internal/session"
	"jetbrillion/internal/store"
	"jetbrillion/internal/store/sqlite"
)

func main() {
	cmd := "serve"
	if len(os.Args) > 1 {
		cmd = os.Args[1]
	}

	if err := config.LoadDotEnv(".env"); err != nil {
		slog.Error(err.Error())
		os.Exit(1)
	}

	var err error
	switch cmd {
	case "serve":
		err = serve()
	case "validate-content":
		err = validateContent(os.Args[2:])
	case "export-contacts":
		err = exportContacts(os.Args[2:])
	case "hide-session":
		err = hideSession(os.Args[2:])
	case "backup":
		err = backup(os.Args[2:])
	case "healthcheck":
		err = healthcheck()
	default:
		err = fmt.Errorf("unknown command %q (want serve | validate-content | export-contacts | hide-session | backup | healthcheck)", cmd)
	}
	if err != nil {
		slog.Error(err.Error())
		os.Exit(1)
	}
}

func contentRules() content.Rules {
	return content.Rules{
		QuestionsPerSession: game.QuestionsPerSession,
		Tiers:               game.TierKeys(),
		MinAnswers:          30,
	}
}

// envOr reads one variable for the operator commands, which must work
// without the full server config (no DEVICE_KEYS needed).
func envOr(key, def string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return def
}

// validateContent prints every problem and fails if any of them is an error.
func validateContent(args []string) error {
	dir := envOr("CONTENT_DIR", config.DefaultContentDir)
	if len(args) > 0 {
		dir = args[0]
	}

	lib, rep := content.Load(dir, contentRules())
	for _, w := range rep.Warnings {
		fmt.Println("WARN ", w)
	}
	for _, e := range rep.Errors {
		fmt.Println("ERROR", e)
	}
	if !rep.OK() {
		return fmt.Errorf("content in %s is invalid: %d error(s)", dir, len(rep.Errors))
	}
	fmt.Printf("OK: %d set(s) in %s, %d warning(s)\n", len(lib.Dates()), dir, len(rep.Warnings))
	for _, d := range lib.Dates() {
		s, _ := lib.Get(d)
		fmt.Printf("  %s  version %s\n", d, s.Version)
	}
	return nil
}

// hideSession implements `jetbrillion hide-session <id>`, the same as the
// admin endpoint, for operators with shell access.
func hideSession(args []string) error {
	if len(args) != 1 {
		return errors.New("usage: jetbrillion hide-session <session-id>")
	}
	ctx := context.Background()
	st, err := sqlite.Open(ctx, envOr("DB_DSN", config.DefaultDBDSN))
	if err != nil {
		return err
	}
	defer st.Close()

	// The session service only needs the store for hiding.
	err = session.NewService(nil, st).HideSession(ctx, args[0])
	if errors.Is(err, store.ErrNotFound) {
		return fmt.Errorf("no session with id %s", args[0])
	}
	if err != nil {
		return err
	}
	fmt.Printf("session %s is hidden from the leaderboard\n", args[0])
	return nil
}

// backup implements `jetbrillion backup [--out file.db]`. The default name has
// a timestamp, so running it twice never overwrites a previous backup.
func backup(args []string) error {
	fs := flag.NewFlagSet("backup", flag.ContinueOnError)
	out := fs.String("out", "jetbrillion-backup-"+time.Now().Format("20060102-150405")+".db", "backup file (must not exist)")
	if err := fs.Parse(args); err != nil {
		return err
	}
	ctx := context.Background()
	st, err := sqlite.Open(ctx, envOr("DB_DSN", config.DefaultDBDSN))
	if err != nil {
		return err
	}
	defer st.Close()
	if err := st.Backup(ctx, *out); err != nil {
		return err
	}
	fmt.Printf("backup written to %s\n", *out)
	return nil
}

// healthcheck is used by Docker's HEALTHCHECK (the image has no curl).
func healthcheck() error {
	client := &http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get("http://127.0.0.1:" + envOr("PORT", "8080") + "/healthz")
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("healthz returned %s", resp.Status)
	}
	return nil
}

func serve() error {
	cfg, err := config.Load(os.Getenv)
	if err != nil {
		return err
	}
	slog.SetDefault(slog.New(slog.NewTextHandler(os.Stderr, &slog.HandlerOptions{Level: cfg.LogLevel})))

	lib, rep := content.Load(cfg.ContentDir, contentRules())
	for _, w := range rep.Warnings {
		slog.Warn("content", "warning", w)
	}
	if !rep.OK() {
		for _, e := range rep.Errors {
			slog.Error("content", "error", e)
		}
		return fmt.Errorf("refusing to start: content in %s has %d error(s); run `jetbrillion validate-content`", cfg.ContentDir, len(rep.Errors))
	}
	slog.Info("content loaded", "dir", cfg.ContentDir, "sets", strings.Join(lib.Dates(), ","))

	blocklist, err := session.LoadBlocklist(cfg.Blocklist)
	if err != nil {
		return fmt.Errorf("username blocklist: %w (set USERNAME_BLOCKLIST)", err)
	}
	slog.Info("username blocklist loaded", "file", cfg.Blocklist, "entries", len(blocklist))

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	st, err := sqlite.Open(ctx, cfg.DBDSN)
	if err != nil {
		return err
	}
	defer st.Close()
	slog.Info("database ready", "dsn", cfg.DBDSN)

	var static fs.FS
	if cfg.StaticDir != "" {
		if _, err := os.Stat(filepath.Join(cfg.StaticDir, "index.html")); err != nil {
			return fmt.Errorf("STATIC_DIR %s has no index.html (build the client first): %w", cfg.StaticDir, err)
		}
		static = os.DirFS(cfg.StaticDir)
		slog.Info("serving client", "dir", cfg.StaticDir)
	}
	if cfg.CORSOrigin != "" {
		slog.Info("CORS enabled", "origin", cfg.CORSOrigin)
	}
	if cfg.AdminKey == "" {
		slog.Info("admin endpoints disabled (ADMIN_KEY is empty)")
	}

	srv := &http.Server{
		Addr: fmt.Sprintf(":%d", cfg.Port),
		Handler: httpapi.NewRouter(httpapi.Deps{
			Content:    lib,
			Sessions:   session.NewService(lib, st).WithBlocklist(blocklist),
			DeviceKeys: cfg.DeviceKeys,
			AdminKey:   cfg.AdminKey,
			Location:   cfg.Location,
			Static:     static,
			CORSOrigin: cfg.CORSOrigin,
		}),
		ReadHeaderTimeout: 10 * time.Second,
		ReadTimeout:       30 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	errCh := make(chan error, 1)
	go func() {
		slog.Info("listening", "addr", srv.Addr)
		errCh <- srv.ListenAndServe()
	}()

	select {
	case err := <-errCh:
		return err
	case <-ctx.Done():
		// Graceful shutdown: stop accepting, let in-flight requests finish.
		slog.Info("shutting down")
		shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		if err := srv.Shutdown(shutdownCtx); err != nil && !errors.Is(err, http.ErrServerClosed) {
			return err
		}
		slog.Info("stopped")
		return nil
	}
}
