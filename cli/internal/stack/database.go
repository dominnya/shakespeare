package stack

import (
	"context"
	"fmt"
	"io"
	"strconv"
	"strings"
)

// Stats are counts read from the database.
type Stats struct {
	Users, Uploads, UploadBytes, DatabaseBytes int64
}

const statsQuery = `select
	(select count(*) from "user"),
	(select count(*) from upload),
	(select coalesce(sum(size), 0) from upload),
	pg_database_size(current_database())`

func (s *Stack) Stats(ctx context.Context) (Stats, error) {
	out, err := s.query(ctx, statsQuery)
	if err != nil {
		return Stats{}, err
	}
	fields := strings.Fields(out)
	if len(fields) != 4 {
		return Stats{}, fmt.Errorf("unexpected answer from the database: %q", out)
	}
	var n [4]int64
	for i, f := range fields {
		n[i], _ = strconv.ParseInt(f, 10, 64)
	}
	return Stats{n[0], n[1], n[2], n[3]}, nil
}

// Tables counts the app's tables, to measure dump progress.
func (s *Stack) Tables(ctx context.Context) (int, error) {
	out, err := s.query(ctx, "select count(*) from pg_tables where schemaname = 'public'")
	if err != nil {
		return 0, err
	}
	return strconv.Atoi(out)
}

// Dump writes the database in pg_dump's custom format to dst. Verbose
// progress lines go to log.
func (s *Stack) Dump(ctx context.Context, dst, log io.Writer) error {
	return s.postgres(ctx, nil, dst, log, "pg_dump", "-U", "shakespeare", "-d", Database, "--format", "custom", "--verbose")
}

// ResetDatabase drops the database and creates it empty.
func (s *Stack) ResetDatabase(ctx context.Context, log io.Writer) error {
	return s.postgres(ctx, nil, log, log, "psql", "-U", "shakespeare", "-d", "postgres", "-v", "ON_ERROR_STOP=1",
		"-c", "DROP DATABASE IF EXISTS "+Database+" WITH (FORCE)",
		"-c", "CREATE DATABASE "+Database)
}

const dumpInContainer = "/tmp/restore.dump"

// StageDump copies a dump into the database container and returns how many
// entries it holds, so the import can report progress.
func (s *Stack) StageDump(ctx context.Context, dump io.Reader, log io.Writer) (int, error) {
	if err := s.postgres(ctx, dump, log, log, "sh", "-c", "cat > "+dumpInContainer); err != nil {
		return 0, err
	}
	list, err := s.Compose().Output(ctx, "exec", "-T", "postgres", "pg_restore", "--list", dumpInContainer)
	if err != nil {
		return 0, err
	}
	entries := 0
	for line := range strings.Lines(list) {
		if line = strings.TrimSpace(line); line != "" && !strings.HasPrefix(line, ";") {
			entries++
		}
	}
	return entries, nil
}

// RestoreDump imports the staged dump in one transaction and removes it.
// Verbose progress lines go to log.
func (s *Stack) RestoreDump(ctx context.Context, log io.Writer) error {
	script := "pg_restore -U shakespeare -d " + Database +
		" --no-owner --no-privileges --exit-on-error --single-transaction --verbose " + dumpInContainer +
		"; status=$?; rm -f " + dumpInContainer + "; exit $status"
	return s.postgres(ctx, nil, log, log, "sh", "-c", script)
}

func (s *Stack) query(ctx context.Context, sql string) (string, error) {
	return s.Compose().Output(ctx, "exec", "-T", "postgres", "psql", "-U", "shakespeare", "-d", Database, "-tA", "-F", " ", "-c", sql)
}

func (s *Stack) postgres(ctx context.Context, stdin io.Reader, stdout, stderr io.Writer, args ...string) error {
	return s.Compose().Exec(ctx, "postgres", stdin, stdout, stderr, args...)
}
