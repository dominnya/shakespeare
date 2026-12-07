package ops

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/dominnya/shakespeare/cli/internal/docker"
	"github.com/dominnya/shakespeare/cli/internal/flow"
)

// Services runs `docker compose up` with a bar per service, following each
// from created to healthy while container logs stream into the pane. args
// go to `up`, e.g. service names to start only those.
func Services(title string, c *docker.Compose, services []string, args ...string) flow.Node {
	return flow.Track(title, services, func(ctx context.Context, p *flow.Progress, bars flow.Bars) (string, error) {
		return "", startup{c, services, bars}.run(ctx, p, args)
	})
}

type startup struct {
	compose  *docker.Compose
	services []string
	bars     flow.Bars
}

func (s startup) run(ctx context.Context, p *flow.Progress, args []string) error {
	logs, stopLogs := context.WithCancel(ctx)
	defer stopLogs()
	go followLogs(logs, p, s.compose)

	up := make(chan error, 1)
	go func() {
		up <- s.compose.Run(ctx, p.Logger("compose"), append([]string{"up", "--detach", "--remove-orphans"}, args...)...)
	}()

	upDone := false
	err := poll(ctx, 500*time.Millisecond, 5*time.Minute, func(float64) (bool, error) {
		select {
		case err := <-up:
			if err != nil {
				return false, err
			}
			upDone = true
		default:
		}
		healthy, err := s.observe(ctx, upDone)
		return healthy && upDone, err
	})
	if errors.Is(err, errTimeout) {
		return errors.New("services didn't become healthy within 5 minutes")
	}
	return err
}

// observe moves each service's bar to where its container is, and reports
// whether all of them are healthy.
func (s startup) observe(ctx context.Context, upDone bool) (bool, error) {
	containers, _ := s.compose.PS(ctx)
	healthy := true
	for _, name := range s.services {
		bar := s.bars[name]
		container, created := containers[name]
		stage := container.Stage()
		switch {
		case !created:
			bar.Report(0.05, "waiting")
		case stage.Ready():
			bar.Done(stage.Label)
			continue
		case upDone && container.Stopped():
			err := fmt.Errorf("%s stopped: %s", name, container.Status)
			bar.Fail(err)
			return false, err
		default:
			bar.Report(stage.Fraction, stage.Label)
		}
		healthy = false
	}
	return healthy, nil
}

// followLogs keeps container logs flowing into the pane, reattaching as
// containers are created or replaced.
func followLogs(ctx context.Context, p *flow.Progress, c *docker.Compose) {
	for since := time.Now(); ctx.Err() == nil; since = time.Now() {
		c.FollowLogs(ctx, since, p.Log)
		select {
		case <-ctx.Done():
		case <-time.After(time.Second):
		}
	}
}

// Stop stops each service, keeping its container and data.
func Stop(c *docker.Compose, services []string) flow.Node {
	return flow.Group("Services", flow.Each(services, func(service string) flow.Func {
		return func(ctx context.Context, p *flow.Progress) (string, error) {
			p.Busy("stopping")
			return "stopped", c.Run(ctx, p.Logger("compose"), "stop", service)
		}
	})...)
}

// Remove stops and deletes each service's container, then the network.
func Remove(c *docker.Compose, services []string) flow.Node {
	steps := flow.Each(services, func(service string) flow.Func {
		return func(ctx context.Context, p *flow.Progress) (string, error) {
			p.Report(0.2, "stopping")
			if err := c.Run(ctx, p.Logger("compose"), "stop", service); err != nil {
				return "", err
			}
			p.Report(0.7, "removing")
			return "removed", c.Run(ctx, p.Logger("compose"), "rm", "--force", service)
		}
	})
	network := flow.Step("Network", func(ctx context.Context, p *flow.Progress) (string, error) {
		return "removed", c.Run(ctx, p.Logger("compose"), "down", "--remove-orphans")
	})
	return flow.Group("Services", append(steps, network)...)
}
