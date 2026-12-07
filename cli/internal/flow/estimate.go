package flow

import (
	"math"
	"sync"
	"time"
)

// Estimate moves a bar through output it can't measure, like an install
// script: each marker line is a step forward, and time spent within a step
// creeps the bar toward the next one so it never looks stuck.
type Estimate struct {
	progress *Progress
	steps    float64

	mu    sync.Mutex
	seen  float64
	since time.Time
	stop  chan struct{}
}

// Estimate starts estimating progress over about steps marker lines. Call
// Stop when the work ends.
func (p *Progress) Estimate(steps int) *Estimate {
	e := &Estimate{progress: p, steps: float64(steps), since: time.Now(), stop: make(chan struct{})}
	go e.tick()
	return e
}

// Step records a marker line, shown as the bar's detail.
func (e *Estimate) Step(detail string) {
	e.mu.Lock()
	e.seen++
	e.since = time.Now()
	e.mu.Unlock()
	e.progress.Report(e.fraction(), detail)
}

func (e *Estimate) Stop() { close(e.stop) }

func (e *Estimate) tick() {
	ticker := time.NewTicker(200 * time.Millisecond)
	defer ticker.Stop()
	for {
		select {
		case <-e.stop:
			return
		case <-ticker.C:
			e.progress.Set(e.fraction())
		}
	}
}

func (e *Estimate) fraction() float64 {
	e.mu.Lock()
	defer e.mu.Unlock()
	done := min(e.seen, e.steps-1) / e.steps
	creep := (1 - math.Exp(-time.Since(e.since).Seconds()/40)) / e.steps
	return min(0.97, done+creep)
}
