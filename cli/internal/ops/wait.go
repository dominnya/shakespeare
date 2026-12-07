// Package ops holds the steps commands are built from: checking the
// machine, installing Docker, pulling images, starting services and seeing
// that the app answers.
package ops

import (
	"context"
	"errors"
	"time"
)

var errTimeout = errors.New("timed out")

// poll calls check every interval until it reports done, fails, or timeout
// passes. elapsed is the share of the timeout used so far.
func poll(ctx context.Context, interval, timeout time.Duration, check func(elapsed float64) (bool, error)) error {
	start := time.Now()
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		done, err := check(time.Since(start).Seconds() / timeout.Seconds())
		switch {
		case err != nil:
			return err
		case done:
			return nil
		case time.Since(start) > timeout:
			return errTimeout
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-ticker.C:
		}
	}
}
