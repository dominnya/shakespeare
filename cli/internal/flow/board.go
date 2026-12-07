package flow

import (
	"errors"
	"strings"
	"sync"
	"time"

	"github.com/charmbracelet/x/ansi"
)

// Status is where a bar is in its life.
type Status int

const (
	Pending Status = iota
	Running
	Done
	Skipped
	Warned
	Failed
)

func (s Status) finished() bool { return s >= Done }

type task struct {
	title    string
	parent   *task
	children []*task
	status   Status
	progress float64 // 0..1, negative while the total is unknown
	detail   string
	started  time.Time
	ended    time.Time
}

func (t *task) depth() int {
	d := 0
	for p := t.parent; p != nil; p = p.parent {
		d++
	}
	return d
}

// percent is what the bar shows: its own progress, or the average of its
// children's.
func (t *task) percent() float64 {
	switch {
	case t.status.finished() && t.status != Failed:
		return 1
	case len(t.children) == 0:
		return t.progress
	}
	var sum float64
	for _, c := range t.children {
		sum += max(c.percent(), 0)
	}
	return sum / float64(len(t.children))
}

func (t *task) elapsed() time.Duration {
	switch {
	case t.started.IsZero():
		return 0
	case t.ended.IsZero():
		return time.Since(t.started)
	}
	return t.ended.Sub(t.started)
}

// LogLine is one line of output from the work, labelled by its source.
type LogLine struct{ Source, Text string }

// listener hears every change; the plain printer is one.
type listener interface {
	changed(t *task)
	logged(line LogLine)
}

// board holds the bars and recent log lines. It's safe for concurrent use.
type board struct {
	mu       sync.Mutex
	roots    []*task
	logs     []LogLine
	listener listener
}

const keptLogs = 300

func (b *board) add(parent *task, title string) *task {
	b.mu.Lock()
	defer b.mu.Unlock()
	t := &task{title: title, parent: parent}
	if parent == nil {
		b.roots = append(b.roots, t)
	} else {
		parent.children = append(parent.children, t)
	}
	return t
}

// edit changes a bar under the lock and tells the listener.
func (b *board) edit(t *task, change func()) {
	b.mu.Lock()
	defer b.mu.Unlock()
	if t.status == Pending {
		t.status, t.started = Running, time.Now()
	}
	change()
	if b.listener != nil {
		b.listener.changed(t)
	}
}

func (b *board) start(t *task) { b.edit(t, func() {}) }

// finish settles a bar once; later calls, like a poll marking a healthy
// service done again, are ignored.
func (b *board) finish(t *task, s Status, detail string) {
	b.mu.Lock()
	settled := t.status.finished()
	b.mu.Unlock()
	if settled {
		return
	}
	b.edit(t, func() {
		t.status, t.ended = s, time.Now()
		if detail != "" {
			t.detail = detail
		}
	})
}

// settle finishes a bar from what its work returned.
func (b *board) settle(t *task, detail string, err error) error {
	var o *outcome
	switch {
	case err == nil:
		b.finish(t, Done, detail)
	case errors.As(err, &o):
		b.finish(t, o.status, o.detail)
	default:
		b.finish(t, Failed, err.Error())
		return err
	}
	return nil
}

// settleLeftover finishes a tracked bar its driver left running.
func (b *board) settleLeftover(t *task, err error) {
	b.mu.Lock()
	running := t.status == Running
	b.mu.Unlock()
	switch {
	case !running:
	case failure(err) == nil:
		b.finish(t, Done, "")
	default:
		b.finish(t, Failed, "")
	}
}

// close finishes a group: failed with its child, skipped when every child
// was, done otherwise.
func (b *board) close(t *task, err error) {
	switch {
	case err != nil:
		b.finish(t, Failed, "")
	case b.allSkipped(t):
		b.finish(t, Skipped, "")
	default:
		b.finish(t, Done, "")
	}
}

func (b *board) allSkipped(t *task) bool {
	b.mu.Lock()
	defer b.mu.Unlock()
	for _, c := range t.children {
		if c.status != Skipped {
			return false
		}
	}
	return len(t.children) > 0
}

func (b *board) log(source, text string) {
	text = strings.TrimRight(ansi.Strip(text), " \t")
	if strings.TrimSpace(text) == "" {
		return
	}
	b.mu.Lock()
	defer b.mu.Unlock()
	line := LogLine{source, text}
	b.logs = append(b.logs, line)
	if len(b.logs) > keptLogs {
		b.logs = b.logs[len(b.logs)-keptLogs:]
	}
	if b.listener != nil {
		b.listener.logged(line)
	}
}

// row is a bar frozen for drawing.
type row struct {
	depth   int
	title   string
	status  Status
	percent float64
	detail  string
	elapsed time.Duration
}

// snapshot is a consistent copy of the board, so drawing needs no lock.
type snapshot struct {
	rows    []row
	logs    []LogLine
	overall float64
	status  Status
}

func (b *board) snapshot() snapshot {
	b.mu.Lock()
	defer b.mu.Unlock()
	s := snapshot{logs: append([]LogLine(nil), b.logs...), status: Done}
	var walk func(tasks []*task, depth int)
	walk = func(tasks []*task, depth int) {
		for _, t := range tasks {
			s.rows = append(s.rows, row{depth, t.title, t.status, t.percent(), t.detail, t.elapsed()})
			walk(t.children, depth+1)
		}
	}
	walk(b.roots, 0)

	for _, t := range b.roots {
		s.overall += max(t.percent(), 0) / float64(len(b.roots))
		switch {
		case t.status == Failed:
			s.status = Failed
		case !t.status.finished() && s.status != Failed:
			s.status = Running
		}
	}
	return s
}
