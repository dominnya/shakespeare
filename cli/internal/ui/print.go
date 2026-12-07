package ui

import (
	"os"
	"strings"

	"charm.land/lipgloss/v2"
)

// Println prints to stdout, dropping colors when it isn't a terminal.
func Println(a ...any) { lipgloss.Println(a...) }

// Eprintln prints to stderr, dropping colors when it isn't a terminal.
func Eprintln(a ...any) { lipgloss.Fprintln(os.Stderr, a...) }

// Row is a label and its value in a Table.
type Row [2]string

// Table aligns rows of dimmed labels and their values.
func Table(rows ...Row) string {
	width := 0
	for _, r := range rows {
		width = max(width, lipgloss.Width(r[0]))
	}
	lines := make([]string, len(rows))
	for i, r := range rows {
		label, value := r[0], r[1]
		lines[i] = Dimmed.Render(label) + strings.Repeat(" ", width-lipgloss.Width(label)) + "   " + value
	}
	return strings.Join(lines, "\n")
}

// Box draws a rounded panel with a bold title above its sections, which are
// separated by blank lines.
func Box(title string, sections ...string) string {
	body := strings.Join(append([]string{Bold.Render(title)}, sections...), "\n\n")
	return lipgloss.NewStyle().
		Border(lipgloss.RoundedBorder()).
		BorderForeground(ColorAccent).
		Padding(1, 3).
		MarginLeft(2).
		Render(body)
}

// Section is a bold heading over indented content.
func Section(title, content string) string {
	return "  " + Bold.Render(title) + "\n" + Indent(content, 4)
}

// Indent shifts every line of s right by n spaces.
func Indent(s string, n int) string {
	pad := strings.Repeat(" ", n)
	return pad + strings.ReplaceAll(s, "\n", "\n"+pad)
}

// Lines joins blocks of output with newlines.
func Lines(blocks ...string) string { return strings.Join(blocks, "\n") }
