package ui

import (
	"errors"
	"os"

	"golang.org/x/term"
)

// ErrCancelled is returned when the user backs out: ctrl+c or a "No".
var ErrCancelled = errors.New("cancelled")

var plain bool

// SetPlain turns the live view off, e.g. for CI logs.
func SetPlain(v bool) { plain = v }

// Live reports whether stdout can show the live view.
func Live() bool {
	return !plain && isTerminal(os.Stdout) && os.Getenv("TERM") != "dumb"
}

// Interactive reports whether the user can answer prompts.
func Interactive() bool { return Live() && isTerminal(os.Stdin) }

func isTerminal(f *os.File) bool { return term.IsTerminal(int(f.Fd())) }
