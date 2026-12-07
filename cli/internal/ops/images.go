package ops

import (
	"context"
	"fmt"
	"strings"
	"sync"

	"github.com/dominnya/shakespeare/cli/internal/backup"
	"github.com/dominnya/shakespeare/cli/internal/docker"
	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

// engine is shared by every pull and connected on first use.
var engine = sync.OnceValues(func() (*docker.Engine, error) {
	return docker.Connect(context.Background())
})

// PullImages downloads images side by side, with a bar each.
func PullImages(refs ...string) flow.Node {
	return flow.Parallel("Images", flow.Each(refs, pull)...)
}

// Helper makes sure the backup helper image is present.
func Helper() flow.Node {
	return flow.Step("Helper image", func(ctx context.Context, p *flow.Progress) (string, error) {
		if e, err := engine(); err == nil && e.ImageExists(ctx, backup.Image) {
			return "ready", nil
		}
		return pull(backup.Image)(ctx, p)
	})
}

// pull downloads one image with byte progress across its layers. When the
// pull fails but the image is already here, the local copy is used.
func pull(ref string) flow.Func {
	return func(ctx context.Context, p *flow.Progress) (string, error) {
		e, err := engine()
		if err != nil {
			return pullWithCLI(ctx, p, ref)
		}

		var last docker.PullProgress
		err = e.Pull(ctx, ref, func(s docker.PullProgress) {
			last = s
			p.Report(s.Fraction, fmt.Sprintf("%s · %d/%d layers", ui.Ratio(s.Current, s.Total), s.LayersDone, s.Layers))
		}, func(status string) { p.Log(shortName(ref), status) })

		switch {
		case err != nil && ctx.Err() == nil && e.ImageExists(ctx, ref):
			return "", flow.Warn("using the local copy (" + err.Error() + ")")
		case err != nil:
			return "", err
		case last.Layers == 0:
			return "up to date", nil
		}
		return fmt.Sprintf("%s · %s", ui.Bytes(last.Total), ui.Count(last.Layers, "layer")), nil
	}
}

// pullWithCLI is the fallback when the Engine API isn't reachable directly,
// e.g. over SSH or TLS hosts.
func pullWithCLI(ctx context.Context, p *flow.Progress, ref string) (string, error) {
	p.Busy("docker pull")
	return "pulled", docker.Stream(docker.Command(ctx, "pull", ref), p.Logger(shortName(ref)))
}

func shortName(ref string) string {
	name, _ := docker.SplitRef(ref)
	return name[strings.LastIndex(name, "/")+1:]
}
