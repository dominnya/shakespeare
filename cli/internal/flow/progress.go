package flow

import (
	"context"
	"io"
	"strings"
	"sync"

	"github.com/dominnya/shakespeare/cli/internal/meter"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

// Progress is a step's handle on its bar.
type Progress struct {
	board *board
	task  *task
}

// Report moves the bar to fraction (0..1) and sets its detail. A negative
// fraction shows the bar as busy without a known total.
func (p *Progress) Report(fraction float64, detail string) {
	p.board.edit(p.task, func() {
		p.task.progress = min(fraction, 1)
		p.task.detail = detail
	})
}

// Set moves the bar without changing its detail.
func (p *Progress) Set(fraction float64) {
	p.board.edit(p.task, func() { p.task.progress = min(fraction, 1) })
}

// Note changes the detail only.
func (p *Progress) Note(detail string) {
	p.board.edit(p.task, func() { p.task.detail = detail })
}

// Busy marks the bar as working without a known total.
func (p *Progress) Busy(detail string) { p.Report(-1, detail) }

// Transfer reports bytes moved so far; it fits download callbacks.
func (p *Progress) Transfer(current, total int64) {
	fraction := -1.0
	if total > 0 {
		fraction = float64(current) / float64(total)
	}
	p.Report(fraction, ui.Ratio(current, total))
}

// Reader reports progress as r is read, out of total bytes.
func (p *Progress) Reader(r io.Reader, total int64) io.Reader {
	return meter.NewReader(r, func(n int64) { p.Transfer(n, total) })
}

// Log adds a line to the log pane.
func (p *Progress) Log(source, text string) { p.board.log(source, text) }

// Logger returns a writer whose lines go to the log pane.
func (p *Progress) Logger(source string) io.Writer {
	return p.Lines(source, func(string) {})
}

// Lines returns a writer whose lines go to the log pane and to fn, e.g. to
// pick progress out of a tool's output.
func (p *Progress) Lines(source string, fn func(line string)) io.Writer {
	return LineWriter(func(line string) {
		p.Log(source, line)
		fn(line)
	})
}

// Run runs nodes as nested steps under this bar, for work that only turns
// out to have parts once it starts.
func (p *Progress) Run(ctx context.Context, nodes ...Node) error {
	return sequence(ctx, mountAll(p.board, p.task, nodes))
}

// Done, Warn and Fail finish a bar by hand; Track drivers use them.
func (p *Progress) Done(detail string) { p.board.finish(p.task, Done, detail) }
func (p *Progress) Warn(detail string) { p.board.finish(p.task, Warned, detail) }
func (p *Progress) Fail(err error)     { p.board.finish(p.task, Failed, err.Error()) }

// LineWriter returns a writer that calls fn for every line written to it.
// Carriage returns count as line breaks, so progress lines that other tools
// redraw in place don't pile up.
func LineWriter(fn func(line string)) io.Writer { return &lineWriter{emit: fn} }

type lineWriter struct {
	mu   sync.Mutex
	rest string
	emit func(string)
}

func (w *lineWriter) Write(b []byte) (int, error) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.rest += string(b)
	for {
		i := strings.IndexAny(w.rest, "\r\n")
		if i < 0 {
			return len(b), nil
		}
		w.emit(w.rest[:i])
		w.rest = w.rest[i+1:]
	}
}
