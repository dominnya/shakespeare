package flow

import (
	"context"
	"errors"
	"sync/atomic"
	"testing"
	"time"
)

// execute runs nodes on a fresh board and returns it with the result.
func execute(nodes ...Node) (*board, error) {
	b := &board{}
	return b, sequence(context.Background(), mountAll(b, nil, nodes))
}

func statuses(b *board) map[string]Status {
	out := map[string]Status{}
	for _, r := range b.snapshot().rows {
		out[r.title] = r.status
	}
	return out
}

func returns(detail string, err error) Func {
	return func(context.Context, *Progress) (string, error) { return detail, err }
}

func TestOutcomes(t *testing.T) {
	boom := errors.New("boom")
	b, err := execute(
		Group("checks",
			Step("fine", returns("ok", nil)),
			Step("skipped", returns("", Skip("not needed"))),
			Step("warned", returns("", Warn("careful"))),
		),
		Group("work",
			Step("fails", returns("", boom)),
			Step("never runs", returns("", nil)),
		),
		Step("after", returns("", nil)),
	)
	if !errors.Is(err, boom) {
		t.Fatalf("err = %v, want boom", err)
	}
	want := map[string]Status{
		"checks": Done, "fine": Done, "skipped": Skipped, "warned": Warned,
		"work": Failed, "fails": Failed, "never runs": Pending, "after": Pending,
	}
	for title, status := range statuses(b) {
		if want[title] != status {
			t.Errorf("%s = %v, want %v", title, status, want[title])
		}
	}
}

func TestGroupOfSkipsIsSkipped(t *testing.T) {
	b, _ := execute(Group("data", Step("a", returns("", Skip("kept"))), Step("b", returns("", Skip("kept")))))
	if s := statuses(b)["data"]; s != Skipped {
		t.Errorf("group = %v, want Skipped", s)
	}
}

func TestTrackSettlesLeftoverBars(t *testing.T) {
	b, err := execute(Track("services", []string{"db", "app", "idle"}, func(_ context.Context, _ *Progress, bars Bars) (string, error) {
		bars["db"].Done("healthy")
		bars["app"].Report(0.5, "starting")
		return "", nil
	}))
	if err != nil {
		t.Fatal(err)
	}
	s := statuses(b)
	if s["db"] != Done || s["app"] != Done || s["idle"] != Pending || s["services"] != Done {
		t.Errorf("statuses = %v", s)
	}
}

func TestHeaderlessTrackJoinsParent(t *testing.T) {
	b, _ := execute(Group("files", Track("", []string{"copy", "pack"}, func(context.Context, *Progress, Bars) (string, error) {
		return "", nil
	})))
	rows := b.snapshot().rows
	if len(rows) != 3 || rows[1].depth != 1 || rows[2].title != "pack" {
		t.Errorf("rows = %+v", rows)
	}
}

func TestParallelRunsTogether(t *testing.T) {
	var running, peak atomic.Int32
	work := func(context.Context, *Progress) (string, error) {
		peak.Store(max(peak.Load(), running.Add(1)))
		time.Sleep(50 * time.Millisecond)
		running.Add(-1)
		return "", nil
	}
	if _, err := execute(Parallel("images", Step("a", work), Step("b", work), Step("c", work))); err != nil {
		t.Fatal(err)
	}
	if peak.Load() < 2 {
		t.Errorf("peak concurrency = %d, want at least 2", peak.Load())
	}
}

func TestNestedRun(t *testing.T) {
	b, err := execute(Step("engine", func(ctx context.Context, p *Progress) (string, error) {
		return "installed", p.Run(ctx, Step("download", returns("", nil)), Step("install", returns("", nil)))
	}))
	if err != nil {
		t.Fatal(err)
	}
	rows := b.snapshot().rows
	if len(rows) != 3 || rows[2].depth != 1 || rows[0].detail != "installed" {
		t.Errorf("rows = %+v", rows)
	}
}

func TestLineWriter(t *testing.T) {
	var lines []string
	w := LineWriter(func(l string) { lines = append(lines, l) })
	w.Write([]byte("one\ntw"))
	w.Write([]byte("o\r50%\rthree\n"))
	if want := []string{"one", "two", "50%", "three"}; len(lines) != len(want) || lines[1] != "two" || lines[3] != "three" {
		t.Errorf("lines = %q, want %q", lines, want)
	}
}

func TestFinishIsFinal(t *testing.T) {
	b, _ := execute(Track("services", []string{"db"}, func(_ context.Context, _ *Progress, bars Bars) (string, error) {
		bars["db"].Done("healthy")
		bars["db"].Done("again")
		bars["db"].Fail(errors.New("late"))
		return "", nil
	}))
	if r := b.snapshot().rows[1]; r.status != Done || r.detail != "healthy" {
		t.Errorf("db = %v %q, want Done \"healthy\"", r.status, r.detail)
	}
}
