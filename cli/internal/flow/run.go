package flow

import (
	"context"
	"fmt"
	"io"
	"os"
	"strings"
	"time"

	tea "charm.land/bubbletea/v2"

	"github.com/dominnya/shakespeare/cli/internal/ui"
)

// Run runs nodes in order, drawn as a live board on a terminal or as plain
// lines otherwise. It returns the first failure.
func Run(ctx context.Context, title string, nodes ...Node) error {
	b := &board{}
	runs := mountAll(b, nil, nodes)
	work := func(ctx context.Context) error {
		err := sequence(ctx, runs)
		if err != nil && ctx.Err() != nil {
			return ui.ErrCancelled
		}
		return err
	}
	if ui.Live() {
		return runLive(ctx, title, b, work)
	}
	return runPlain(ctx, title, b, work)
}

func runLive(ctx context.Context, title string, b *board, work func(context.Context) error) error {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()

	m := &model{board: b, cancel: cancel, frame: newFrame(title)}
	var options []tea.ProgramOption
	if !ui.Interactive() {
		options = append(options, tea.WithInput(nil))
	}
	program := tea.NewProgram(m, options...)

	result := make(chan error, 1)
	go func() {
		err := work(ctx)
		result <- err
		program.Send(finishedMsg{err})
	}()
	if _, err := program.Run(); err != nil {
		cancel()
		<-result
		return err
	}
	return m.err
}

type (
	tickMsg     struct{}
	finishedMsg struct{ err error }
)

// model is the Bubble Tea program showing a board until its work ends.
type model struct {
	board  *board
	frame  *frame
	cancel context.CancelFunc
	done   bool
	err    error
}

func tick() tea.Cmd {
	return tea.Tick(90*time.Millisecond, func(time.Time) tea.Msg { return tickMsg{} })
}

func (m *model) Init() tea.Cmd { return tick() }

func (m *model) Update(msg tea.Msg) (tea.Model, tea.Cmd) {
	switch msg := msg.(type) {
	case tea.WindowSizeMsg:
		m.frame.width = msg.Width
	case tea.KeyPressMsg:
		if msg.String() == "ctrl+c" && m.frame.footer == "" {
			m.frame.footer = "Cancelling, cleaning up..."
			m.cancel()
		}
	case tickMsg:
		if !m.done {
			m.frame.tick++
			return m, tick()
		}
	case finishedMsg:
		m.done, m.err = true, msg.err
		m.frame.finish(msg.err)
		return m, tea.Quit
	}
	return m, nil
}

func (m *model) View() tea.View { return tea.NewView(m.frame.render(m.board.snapshot())) }

func runPlain(ctx context.Context, title string, b *board, work func(context.Context) error) error {
	fmt.Println("Shakespeare: " + title)
	b.mu.Lock()
	b.listener = &printer{out: os.Stdout, seen: map[*task]printed{}}
	b.mu.Unlock()
	return work(ctx)
}

// printer writes one line per change, for logs and dumb terminals. Progress
// is printed in coarse steps so logs stay readable.
type printer struct {
	out  io.Writer
	seen map[*task]printed
}

type printed struct {
	progress float64
	at       time.Time
}

var plainMarks = map[Status]string{Done: " ok", Skipped: "  -", Warned: "  !", Failed: "  x"}

func (p *printer) changed(t *task) {
	indent := strings.Repeat("  ", t.depth())
	detail := ""
	if t.detail != "" {
		detail = ": " + t.detail
	}
	if mark, ok := plainMarks[t.status]; ok {
		fmt.Fprintf(p.out, "%s%s %s%s\n", indent, mark, t.title, detail)
		return
	}

	last, seen := p.seen[t]
	switch {
	case !seen:
		fmt.Fprintf(p.out, "%s... %s\n", indent, t.title)
	case t.progress < 0 || len(t.children) > 0:
		return
	case t.progress-last.progress >= 0.25, time.Since(last.at) > 10*time.Second && t.progress != last.progress:
		fmt.Fprintf(p.out, "%s    %s %3.0f%%%s\n", indent, t.title, t.progress*100, detail)
	default:
		return
	}
	p.seen[t] = printed{t.progress, time.Now()}
}

func (p *printer) logged(l LogLine) {
	fmt.Fprintf(p.out, "      %s | %s\n", l.Source, l.Text)
}
