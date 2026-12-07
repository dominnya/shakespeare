package docker

import (
	"bytes"
	"context"
	"errors"
	"io"
	"os/exec"
	"strings"
	"sync"
)

// Command builds a plain docker command.
func Command(ctx context.Context, args ...string) *exec.Cmd {
	return exec.CommandContext(ctx, "docker", args...)
}

// Stream runs cmd with stdout and stderr going to log. A failure carries the
// last line the command printed.
func Stream(cmd *exec.Cmd, log io.Writer) error {
	tail := &tailWriter{to: log}
	cmd.Stdout, cmd.Stderr = tail, tail
	return run(cmd, log)
}

// Output runs cmd and returns its trimmed stdout. A failure carries the last
// line of stderr.
func Output(cmd *exec.Cmd) (string, error) {
	var stdout bytes.Buffer
	cmd.Stdout = &stdout
	if err := run(cmd, io.Discard); err != nil {
		return "", err
	}
	return strings.TrimSpace(stdout.String()), nil
}

// run runs cmd with stderr going to log, and on failure reports the last
// line of stderr instead of a bare exit status.
func run(cmd *exec.Cmd, log io.Writer) error {
	tail, ok := cmd.Stderr.(*tailWriter)
	if !ok {
		tail = &tailWriter{to: log}
		cmd.Stderr = tail
	}
	if err := cmd.Run(); err != nil {
		if _, exited := errors.AsType[*exec.ExitError](err); exited && tail.last() != "" {
			return errors.New(tail.last())
		}
		return err
	}
	return nil
}

// tailWriter forwards writes and remembers the last non-empty line.
type tailWriter struct {
	mu      sync.Mutex
	to      io.Writer
	pending string
	line    string
}

func (t *tailWriter) Write(p []byte) (int, error) {
	t.mu.Lock()
	t.pending += string(p)
	if i := strings.LastIndexAny(t.pending, "\r\n"); i >= 0 {
		if l := lastLine(t.pending[:i]); l != "" {
			t.line = l
		}
		t.pending = t.pending[i+1:]
	}
	t.mu.Unlock()
	if t.to == nil {
		return len(p), nil
	}
	return t.to.Write(p)
}

func (t *tailWriter) last() string {
	t.mu.Lock()
	defer t.mu.Unlock()
	if l := strings.TrimSpace(t.pending); l != "" {
		return l
	}
	return t.line
}

func lastLine(s string) string {
	lines := strings.FieldsFunc(s, func(r rune) bool { return r == '\n' || r == '\r' })
	for i := len(lines) - 1; i >= 0; i-- {
		if l := strings.TrimSpace(lines[i]); l != "" {
			return l
		}
	}
	return ""
}
