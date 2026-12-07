package commands

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	"github.com/spf13/cobra"

	"github.com/dominnya/shakespeare/cli/internal/docker"
	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/ops"
	"github.com/dominnya/shakespeare/cli/internal/release"
	"github.com/dominnya/shakespeare/cli/internal/stack"
	"github.com/dominnya/shakespeare/cli/internal/system"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

func updateCmd() *cobra.Command {
	u := &updater{}
	cmd := &cobra.Command{
		Use:   "update",
		Short: "Update Shakespeare and this command to the newest version",
		RunE:  func(cmd *cobra.Command, _ []string) error { return u.run(cmd.Context()) },
	}
	flags := cmd.Flags()
	flags.StringVar(&u.image, "image", "", "app image to run instead of the release image")
	flags.BoolVar(&u.skipSelf, "skip-self", false, "don't update the shakespeare command itself")
	hide(flags, "image")
	return cmd
}

type updater struct {
	image    string
	skipSelf bool

	stack       *stack.Stack
	custom      bool
	release     *release.Release
	replacement string            // new binary to continue with
	previous    map[string]string // image IDs before the pull
}

func (u *updater) run(ctx context.Context) error {
	s, err := open(ctx)
	if err != nil {
		return err
	}
	u.stack = s

	if !u.skipSelf {
		if err := flow.Run(ctx, "checking for updates", u.selfPlan()...); err != nil {
			return err
		}
		if u.replacement != "" {
			// The new binary carries the new compose file, so it finishes the job.
			return system.Exec(u.replacement, u.continuation()...)
		}
	}

	u.image, u.custom = resolveImage(s, u.image)
	images, _ := stack.Plan(u.image)
	u.previous = imageIDs(ctx, images)
	if err := flow.Run(ctx, "updating", u.plan()...); err != nil {
		return err
	}
	ui.Println(ui.Lines("", ui.Box("Shakespeare is up to date", ui.Table(
		ui.Row{"Version", strings.TrimPrefix(u.image, stack.Repository+":")},
		ui.Row{"Open", ui.Accent.Render(s.URL())},
	)), ""))
	return nil
}

func (u *updater) selfPlan() []flow.Node {
	return []flow.Node{
		flow.Step("Latest release", u.findRelease),
		flow.Step("shakespeare command", u.replaceSelf),
	}
}

func (u *updater) plan() []flow.Node {
	images, services := stack.Plan(u.image)
	return []flow.Node{
		flow.Group("Configuration",
			flow.Step("Secrets", u.ensureSecrets),
			flow.Step("Compose file", u.writeCompose),
		),
		ops.PullImages(images...),
		ops.Services("Services", u.stack.Compose(), services),
		ops.Ready(u.stack, nil),
		flow.Group("Cleanup",
			flow.Step("Replaced images", u.removeReplaced),
		),
	}
}

func (u *updater) findRelease(ctx context.Context, _ *flow.Progress) (string, error) {
	latest, err := release.Latest(ctx)
	switch {
	case errors.Is(err, release.ErrNoRelease):
		return "", flow.Skip("no release published yet")
	case err != nil:
		return "", flow.Warn("couldn't reach GitHub: " + err.Error())
	}
	u.release = latest
	return latest.Tag, nil
}

func (u *updater) replaceSelf(ctx context.Context, p *flow.Progress) (string, error) {
	switch {
	case u.release == nil:
		return "", flow.Skip("keeping " + version)
	case version == "dev":
		return "", flow.Skip("development build, not replaced")
	case !release.Newer(u.release.Version(), version):
		return "up to date, " + version, nil
	}
	downloaded, err := release.Download(ctx, u.release, p.Transfer)
	if err != nil {
		return "", err
	}
	if u.replacement, err = release.Replace(downloaded); err != nil {
		return "", err
	}
	return version + " → " + u.release.Version(), nil
}

func (u *updater) continuation() []string {
	args := []string{"update", "--skip-self", "--dir", u.stack.Dir}
	if u.image != "" {
		args = append(args, "--image", u.image)
	}
	if globals.plain {
		args = append(args, "--plain")
	}
	return args
}

func (u *updater) ensureSecrets(context.Context, *flow.Progress) (string, error) {
	if !u.stack.EnsureSecrets() {
		return "unchanged", nil
	}
	return "added missing ones", u.stack.Env.Save()
}

func (u *updater) writeCompose(context.Context, *flow.Progress) (string, error) {
	return u.image, u.stack.Apply(u.image, u.custom, version)
}

// removeReplaced deletes the images the pull superseded.
func (u *updater) removeReplaced(ctx context.Context, p *flow.Progress) (string, error) {
	var stale []string
	for ref, id := range imageIDs(ctx, slices.Collect(maps.Keys(u.previous))) {
		if old := u.previous[ref]; old != id {
			stale = append(stale, old)
		}
	}
	var removed int
	var freed int64
	for i, id := range stale {
		if size, err := docker.RemoveImage(ctx, id); err == nil {
			removed++
			freed += size
		}
		p.Set(float64(i+1) / float64(len(stale)))
	}
	if removed == 0 {
		return "nothing to remove", nil
	}
	return fmt.Sprintf("removed %d, freed %s", removed, ui.Bytes(freed)), nil
}

// imageIDs maps image references to the IDs they point at now.
func imageIDs(ctx context.Context, refs []string) map[string]string {
	ids := map[string]string{}
	for _, ref := range refs {
		if id, err := docker.ImageID(ctx, ref); err == nil {
			ids[ref] = id
		}
	}
	return ids
}
