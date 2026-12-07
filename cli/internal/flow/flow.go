// Package flow runs work described as a tree of steps and draws it as a live
// board: a progress bar for every step, plus the tail of whatever the work
// logs. Steps only do their work; starting, finishing and failing bars is
// handled by the flow.
//
//	flow.Run(ctx, "installing",
//		flow.Group("Docker",
//			flow.Step("Docker Engine", ensureEngine),
//			flow.Step("Docker service", ensureDaemon),
//		),
//		flow.Parallel("Images", pulls...),
//	)
package flow

import (
	"context"
	"errors"
	"sync"
)

// Func does a step's work and returns the detail shown once it's done.
// Returning Skip or Warn finishes the step without stopping the flow.
type Func func(ctx context.Context, p *Progress) (string, error)

// BarsFunc drives several bars at once, e.g. one process starting many
// services. p is the surrounding bar, for logging.
type BarsFunc func(ctx context.Context, p *Progress, bars Bars) (string, error)

// Bars are the bars of a Track, by name.
type Bars map[string]*Progress

// Node is a piece of a flow.
type Node interface {
	// mount adds the node's bars under parent and returns how to run it.
	mount(b *board, parent *task) run
}

type run func(context.Context) error

// Step is a unit of work with its own bar.
func Step(title string, fn Func) Node { return &step{title, fn} }

// Each makes a step per name, titled by the name.
func Each(names []string, fn func(name string) Func) []Node {
	nodes := make([]Node, len(names))
	for i, name := range names {
		nodes[i] = Step(name, fn(name))
	}
	return nodes
}

// Group runs its children one after another under a shared header.
func Group(title string, children ...Node) Node {
	return &group{title: title, children: children, order: sequence}
}

// Parallel runs its children side by side under a shared header.
func Parallel(title string, children ...Node) Node {
	return &group{title: title, children: children, order: together}
}

// Track shows a bar per name, all driven by one fn. Without a title the bars
// join the surrounding group instead of getting a header of their own.
func Track(title string, names []string, fn BarsFunc) Node { return &track{title, names, fn} }

// Skip finishes a step as skipped, with reason as its detail.
func Skip(reason string) error { return &outcome{Skipped, reason} }

// Warn finishes a step with a warning; the flow carries on.
func Warn(reason string) error { return &outcome{Warned, reason} }

type outcome struct {
	status Status
	detail string
}

func (o *outcome) Error() string { return o.detail }

type step struct {
	title string
	fn    Func
}

func (s *step) mount(b *board, parent *task) run {
	t := b.add(parent, s.title)
	return func(ctx context.Context) error {
		b.start(t)
		detail, err := s.fn(ctx, &Progress{b, t})
		return b.settle(t, detail, err)
	}
}

type group struct {
	title    string
	children []Node
	order    func(context.Context, []run) error
}

func (g *group) mount(b *board, parent *task) run {
	t := b.add(parent, g.title)
	runs := mountAll(b, t, g.children)
	return func(ctx context.Context) error {
		b.start(t)
		err := g.order(ctx, runs)
		b.close(t, err)
		return err
	}
}

type track struct {
	title string
	names []string
	fn    BarsFunc
}

func (tr *track) mount(b *board, parent *task) run {
	host := parent
	if tr.title != "" {
		host = b.add(parent, tr.title)
	}
	bars := make(Bars, len(tr.names))
	for _, name := range tr.names {
		bars[name] = &Progress{b, b.add(host, name)}
	}
	return func(ctx context.Context) error {
		if tr.title != "" {
			b.start(host)
		}
		detail, err := tr.fn(ctx, &Progress{b, host}, bars)
		for _, bar := range bars {
			b.settleLeftover(bar.task, err)
		}
		if tr.title == "" {
			return failure(err)
		}
		return b.settle(host, detail, err)
	}
}

func mountAll(b *board, parent *task, nodes []Node) []run {
	runs := make([]run, len(nodes))
	for i, n := range nodes {
		runs[i] = n.mount(b, parent)
	}
	return runs
}

func sequence(ctx context.Context, runs []run) error {
	for _, r := range runs {
		if err := r(ctx); err != nil {
			return err
		}
	}
	return nil
}

func together(ctx context.Context, runs []run) error {
	var wg sync.WaitGroup
	errs := make([]error, len(runs))
	for i, r := range runs {
		wg.Go(func() { errs[i] = r(ctx) })
	}
	wg.Wait()
	for _, err := range errs {
		if err != nil {
			return err
		}
	}
	return nil
}

// failure drops Skip and Warn outcomes, which don't stop a flow.
func failure(err error) error {
	var o *outcome
	if errors.As(err, &o) {
		return nil
	}
	return err
}
