package ops

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/stack"
)

// Ready checks that the app answers, from inside its container and on the
// published port. needsSetup, when set, learns whether the first account is
// still missing.
func Ready(s *stack.Stack, needsSetup *bool) flow.Node {
	r := readiness{s, needsSetup}
	return flow.Group("Ready check",
		flow.Step("App answers", r.inside),
		flow.Step(fmt.Sprintf("Port %d on this machine", s.Port()), r.outside),
	)
}

type readiness struct {
	stack      *stack.Stack
	needsSetup *bool
}

func (r readiness) inside(ctx context.Context, p *flow.Progress) (string, error) {
	var setup struct {
		NeedsSetup bool `json:"needsSetup"`
	}
	err := poll(ctx, time.Second, time.Minute, func(elapsed float64) (bool, error) {
		p.Report(elapsed, "waiting for /api/setup")
		out, err := r.stack.Compose().Output(ctx, "exec", "-T", "app", "wget", "-qO-", "http://127.0.0.1:3000/api/setup")
		return err == nil && json.Unmarshal([]byte(out), &setup) == nil, nil
	})
	if errors.Is(err, errTimeout) {
		return "", errors.New("the app doesn't answer")
	}
	if err != nil {
		return "", err
	}
	if r.needsSetup != nil {
		*r.needsSetup = setup.NeedsSetup
	}
	if setup.NeedsSetup {
		return "waiting for the first account", nil
	}
	return "ready", nil
}

// outside only warns: a firewall or a remote Docker host can hide the port
// from here while it's open to everyone else.
func (r readiness) outside(context.Context, *flow.Progress) (string, error) {
	address := fmt.Sprintf("http://127.0.0.1:%d", r.stack.Port())
	client := http.Client{Timeout: 5 * time.Second}
	res, err := client.Get(address + "/api/health")
	if err != nil {
		return "", flow.Warn("not reachable from here, check the firewall")
	}
	res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", flow.Warn("answers with " + res.Status)
	}
	return address, nil
}
