package commands

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net/url"
	"strconv"

	"github.com/spf13/pflag"

	"github.com/dominnya/shakespeare/cli/internal/backup"
	"github.com/dominnya/shakespeare/cli/internal/docker"
	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/stack"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

// open loads the installed stack and checks that Docker can manage it.
func open(ctx context.Context) (*stack.Stack, error) {
	s, err := stack.Open(stack.ResolveDir(globals.dir))
	if err != nil {
		return nil, err
	}
	return s, dockerReady(ctx)
}

func dockerReady(ctx context.Context) error {
	if !docker.Installed() {
		return errors.New("Docker isn't installed, run `shakespeare install`")
	}
	if _, err := docker.ServerVersion(ctx); err != nil {
		return fmt.Errorf("Docker isn't running: %w", err)
	}
	return nil
}

// resolveImage picks the app image: an explicit flag, then a custom image
// chosen at install, then the image released with this CLI.
func resolveImage(s *stack.Stack, flag string) (image string, custom bool) {
	switch {
	case flag != "":
		return flag, true
	case s.Meta.CustomImage && s.Meta.Image != "":
		return s.Meta.Image, true
	}
	return stack.ImageFor(version), false
}

func helper(s *stack.Stack) backup.Helper {
	return backup.Helper{Network: s.Network(), Secret: s.Env.Get("S3_SECRET_ACCESS_KEY"), Bucket: stack.Bucket}
}

// rcloneLog turns the helper's JSON log into progress on bar, keeps the
// latest stats and logs anything else.
func rcloneLog(p *flow.Progress, bar *flow.Progress, stats *backup.Stats) io.Writer {
	return flow.LineWriter(func(line string) {
		update, message := backup.ParseLog(line)
		switch {
		case update != nil:
			*stats = *update
			bar.Report(update.Fraction(), fmt.Sprintf("%d/%d files · %s", update.Transfers, update.TotalTransfers, ui.Ratio(update.Bytes, update.TotalBytes)))
		case message != "":
			p.Log("rclone", message)
		}
	})
}

func hide(flags *pflag.FlagSet, names ...string) {
	for _, name := range names {
		flags.MarkHidden(name)
	}
}

func validatePort(v string) error {
	if p, err := strconv.Atoi(v); err != nil || p < 1 || p > 65535 {
		return errors.New("enter a port between 1 and 65535")
	}
	return nil
}

func validateURL(v string) error {
	if u, err := url.Parse(v); err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return errors.New("enter a full address starting with http:// or https://")
	}
	return nil
}
