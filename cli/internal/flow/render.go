package flow

import (
	"cmp"
	"fmt"
	"image/color"
	"math"
	"strings"
	"time"

	"charm.land/lipgloss/v2"
	"github.com/charmbracelet/x/ansi"

	"github.com/dominnya/shakespeare/cli/internal/ui"
)

// frame draws snapshots of a board for the live view.
type frame struct {
	title     string
	started   time.Time
	width     int
	tick      int
	logRows   int
	footer    string
	gradients map[int][]color.Color
}

func newFrame(title string) *frame {
	return &frame{title: title, started: time.Now(), logRows: 7, gradients: map[int][]color.Color{}}
}

// finish freezes the frame for the final draw: no log pane after success,
// a longer one after a failure.
func (f *frame) finish(err error) {
	f.footer = ""
	f.logRows = 0
	if err != nil {
		f.logRows = 12
	}
}

func (f *frame) render(s snapshot) string {
	l := newLayout(f.width, s.rows)
	lines := []string{"", f.header(s, l), ""}
	for _, r := range s.rows {
		lines = append(lines, f.line(r, l))
	}
	if pane := logPane(s.logs, l.width, f.logRows); pane != "" {
		lines = append(lines, "", pane)
	}
	if f.footer != "" {
		lines = append(lines, "", ui.Dimmed.Render("  "+f.footer))
	}
	return strings.Join(lines, "\n") + "\n"
}

// layout sizes the columns to the terminal and the longest title.
type layout struct {
	width int // whole line
	title int // title column, including indentation
	bar   int
}

func newLayout(width int, rows []row) layout {
	l := layout{width: cmp.Or(width, 100), bar: 24}
	switch {
	case l.width < 70:
		l.bar = 10
	case l.width < 100:
		l.bar = 16
	}
	for _, r := range rows {
		l.title = max(l.title, indentWidth*r.depth+lipgloss.Width(r.title))
	}
	l.title = min(l.title, 34)
	return l
}

const indentWidth = 3

// header is the title line with the overall bar and the running time.
func (f *frame) header(s snapshot, l layout) string {
	title := "  " + ui.Bold.Render("Shakespeare") + ui.Dimmed.Render(" · ") + f.title
	overall := f.bar(l.bar+8, s.overall, s.status) + " " + percent(s.overall)
	return spread(title, overall+"   "+ui.Dimmed.Render(ui.Duration(time.Since(f.started))), l.width)
}

// line draws one bar: icon, title, bar, percentage, detail and elapsed time.
func (f *frame) line(r row, l layout) string {
	indent := strings.Repeat(" ", indentWidth*r.depth)
	titleWidth := l.title - len(indent)
	title := pad(ansi.Truncate(r.title, titleWidth, "…"), titleWidth)
	switch {
	case r.status == Pending:
		title = ui.Dimmed.Render(title)
	case r.depth == 0:
		title = ui.Bold.Render(title)
	}

	shown := "    "
	if r.status != Pending && r.percent >= 0 {
		shown = percent(r.percent)
	}
	left := "  " + indent + f.icon(r.status) + " " + title + "  " + f.bar(l.bar, r.percent, r.status) + " " + ui.Dimmed.Render(shown)

	var elapsed string
	if r.status != Pending && r.elapsed > 500*time.Millisecond {
		elapsed = ui.Duration(r.elapsed)
	}
	room := l.width - lipgloss.Width(left) - len(elapsed) - 4
	detail := ""
	if room > 4 {
		detail = looks[r.status].detail.Render(ansi.Truncate(r.detail, room, "…"))
	}
	return spread(left+"  "+detail, ui.Dimmed.Render(elapsed), l.width)
}

// look is how a status is drawn.
type look struct {
	icon   string
	color  color.Color
	detail lipgloss.Style
}

var looks = map[Status]look{
	Pending: {"○", ui.ColorMuted, ui.Dimmed},
	Running: {"", ui.ColorAccent, ui.Dimmed},
	Done:    {"✓", ui.ColorSuccess, ui.Dimmed},
	Skipped: {"–", ui.ColorMuted, ui.Dimmed},
	Warned:  {"!", ui.ColorWarning, ui.Warning},
	Failed:  {"✗", ui.ColorDanger, ui.Danger},
}

var spinner = []string{"⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"}

func (f *frame) icon(s Status) string {
	icon := looks[s].icon
	if s == Running {
		icon = spinner[f.tick%len(spinner)]
	}
	return lipgloss.NewStyle().Foreground(looks[s].color).Render(icon)
}

const cell = "━"

// bar draws a progress bar: a gradient while running, the status color once
// finished, and a sweeping highlight while the total is unknown.
func (f *frame) bar(width int, fraction float64, s Status) string {
	switch {
	case s == Pending, fraction < 0 && s != Running:
		return paint(ui.ColorTrack, width)
	case fraction < 0:
		return f.sweep(width)
	}
	filled := int(math.Round(fraction * float64(width)))
	head := paint(looks[s].color, filled)
	if s == Running {
		head = f.blend(f.gradient(width)[:filled])
	}
	return head + paint(ui.ColorTrack, width-filled)
}

// sweep moves a short gradient across the track, one cell per tick.
func (f *frame) sweep(width int) string {
	size := max(3, width/4)
	start := f.tick%(width+size) - size
	var b strings.Builder
	grad := f.gradient(size)
	for i := range width {
		if j := i - start; j >= 0 && j < size {
			b.WriteString(f.blend(grad[j : j+1]))
		} else {
			b.WriteString(paint(ui.ColorTrack, 1))
		}
	}
	return b.String()
}

func (f *frame) gradient(width int) []color.Color {
	if g, ok := f.gradients[width]; ok {
		return g
	}
	g := lipgloss.Blend1D(max(width, 2), ui.ColorAccent, ui.ColorAccentEnd)
	f.gradients[width] = g
	return g
}

func (f *frame) blend(colors []color.Color) string {
	var b strings.Builder
	for _, c := range colors {
		b.WriteString(paint(c, 1))
	}
	return b.String()
}

func paint(c color.Color, cells int) string {
	if cells <= 0 {
		return ""
	}
	return lipgloss.NewStyle().Foreground(c).Render(strings.Repeat(cell, cells))
}

// logPane shows the newest log lines in a rounded box, wrapping long ones.
func logPane(logs []LogLine, width, rows int) string {
	inner := min(width, 140) - 8
	if rows == 0 || len(logs) == 0 || inner < 20 {
		return ""
	}
	recent := logs[max(0, len(logs)-rows):]
	labelWidth := 0
	for _, l := range recent {
		labelWidth = min(max(labelWidth, len(l.Source)), 12)
	}

	var lines []string
	for i := len(logs) - 1; i >= 0 && len(lines) < rows; i-- {
		lines = append(wrapLog(logs[i], labelWidth, inner), lines...)
	}
	lines = lines[max(0, len(lines)-rows):]

	return lipgloss.NewStyle().
		Border(lipgloss.RoundedBorder()).
		BorderForeground(ui.ColorTrack).
		Padding(0, 1).
		MarginLeft(2).
		Width(inner + 4).
		Render(strings.Join(lines, "\n"))
}

// wrapLog breaks a log line to the pane width; continuation lines are
// indented past the source label.
func wrapLog(l LogLine, labelWidth, width int) []string {
	label := pad(ansi.Truncate(l.Source, labelWidth, ""), labelWidth)
	wrapped := strings.Split(ansi.Hardwrap(l.Text, width-labelWidth-3, true), "\n")
	out := make([]string, len(wrapped))
	for i, text := range wrapped {
		prefix := label
		if i > 0 {
			prefix = strings.Repeat(" ", labelWidth)
		}
		out[i] = ui.Accent.Render(prefix) + ui.Dimmed.Render(" │ ") + text
	}
	return out
}

func percent(p float64) string { return fmt.Sprintf("%3.0f%%", p*100) }

// pad fills s with spaces up to width cells.
func pad(s string, width int) string {
	return s + strings.Repeat(" ", max(0, width-lipgloss.Width(s)))
}

// spread puts left and right at the two ends of a line of width cells.
func spread(left, right string, width int) string {
	if right == "" {
		return left
	}
	gap := width - lipgloss.Width(left) - lipgloss.Width(right) - 1
	return left + strings.Repeat(" ", max(1, gap)) + right
}
