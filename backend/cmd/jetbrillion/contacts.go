package main

import (
	"context"
	"encoding/csv"
	"flag"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"

	"jetbrillion/internal/config"
	"jetbrillion/internal/store"
	"jetbrillion/internal/store/sqlite"
)

// exportContacts implements `jetbrillion export-contacts [--out contacts.csv]`
// (plan §2.7). --out - writes to stdout. Needs only DB_DSN.
func exportContacts(args []string) error {
	fs := flag.NewFlagSet("export-contacts", flag.ContinueOnError)
	out := fs.String("out", "contacts.csv", "output file, or - for stdout")
	if err := fs.Parse(args); err != nil {
		return err
	}

	dsn := os.Getenv("DB_DSN")
	if dsn == "" {
		dsn = config.DefaultDBDSN
	}
	ctx := context.Background()
	st, err := sqlite.Open(ctx, dsn)
	if err != nil {
		return err
	}
	defer st.Close()

	contacts, err := st.ListContacts(ctx)
	if err != nil {
		return err
	}

	var w io.Writer = os.Stdout
	if *out != "-" {
		// 0600: the file contains personal data.
		f, err := os.OpenFile(*out, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
		if err != nil {
			return err
		}
		defer f.Close()
		w = f
	}
	if err := writeContactsCSV(w, contacts); err != nil {
		return err
	}
	if *out != "-" {
		fmt.Fprintf(os.Stderr, "wrote %d contact(s) to %s\n", len(contacts), *out)
	}
	return nil
}

// writeContactsCSV writes the columns the recruiting team expects.
func writeContactsCSV(w io.Writer, contacts []store.Contact) error {
	cw := csv.NewWriter(w)
	if err := cw.Write([]string{"email", "username", "distance", "set_date", "finished_at"}); err != nil {
		return err
	}
	for _, c := range contacts {
		if err := cw.Write([]string{
			safeCell(c.Email),
			safeCell(c.Username),
			strconv.Itoa(c.Distance),
			c.SetDate,
			c.FinishedAt.UTC().Format("2006-01-02T15:04:05.000Z"),
		}); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

// safeCell stops spreadsheet formula injection: Excel and Sheets run a cell
// that starts with = + - @ (or tab/CR) as a formula, and "=cmd|..."@x.com is
// a syntactically valid email. A leading ' makes the cell plain text.
func safeCell(s string) string {
	if s != "" && strings.ContainsRune("=+-@\t\r", rune(s[0])) {
		return "'" + s
	}
	return s
}
