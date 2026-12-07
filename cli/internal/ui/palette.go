// Package ui holds the look of the CLI: colors, text formatting, panels and
// prompts.
package ui

import "charm.land/lipgloss/v2"

var (
	ColorAccent    = lipgloss.Color("#8B7CF6")
	ColorAccentEnd = lipgloss.Color("#E879F9")
	ColorSuccess   = lipgloss.Color("#46A758")
	ColorDanger    = lipgloss.Color("#E5484D")
	ColorWarning   = lipgloss.Color("#F5A524")
	ColorMuted     = lipgloss.Color("#8A8A8A")
	ColorTrack     = lipgloss.Color("#3F3F46")
)

var (
	Bold    = lipgloss.NewStyle().Bold(true)
	Dimmed  = lipgloss.NewStyle().Foreground(ColorMuted)
	Accent  = lipgloss.NewStyle().Foreground(ColorAccent)
	Success = lipgloss.NewStyle().Foreground(ColorSuccess)
	Danger  = lipgloss.NewStyle().Foreground(ColorDanger)
	Warning = lipgloss.NewStyle().Foreground(ColorWarning)
)
