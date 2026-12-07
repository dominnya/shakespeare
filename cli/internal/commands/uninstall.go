package commands

import (
	"context"
	"errors"
	"os"
	"slices"
	"strings"

	"github.com/spf13/cobra"

	"github.com/dominnya/shakespeare/cli/internal/backup"
	"github.com/dominnya/shakespeare/cli/internal/docker"
	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/ops"
	"github.com/dominnya/shakespeare/cli/internal/stack"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

func uninstallCmd() *cobra.Command {
	u := &uninstaller{}
	cmd := &cobra.Command{
		Use:   "uninstall",
		Short: "Remove Shakespeare from this machine",
		Long:  "Removes the Shakespeare containers and images. Uploads, accounts and backups are kept unless you choose to delete them. Docker stays installed.",
		RunE:  func(cmd *cobra.Command, _ []string) error { return u.run(cmd.Context()) },
	}
	cmd.Flags().BoolVar(&u.purge, "purge", false, "also delete all uploads, accounts, settings and backups")
	cmd.Flags().BoolVarP(&u.yes, "yes", "y", false, "don't ask for confirmation")
	return cmd
}

type uninstaller struct {
	purge, yes bool
	stack      *stack.Stack
}

func (u *uninstaller) run(ctx context.Context) error {
	s, err := open(ctx)
	if err != nil {
		return err
	}
	u.stack = s
	if err := u.confirm(); err != nil {
		return err
	}
	if err := flow.Run(ctx, "uninstalling", u.plan()...); err != nil {
		return err
	}
	u.farewell()
	return nil
}

func (u *uninstaller) plan() []flow.Node {
	images, services := stack.Plan(u.stack.Meta.Image)
	slices.Reverse(services)
	return []flow.Node{
		ops.Remove(u.stack.Compose(), services),
		flow.Group("Data", flow.Each(u.stack.Volumes(), u.removeVolume)...),
		flow.Group("Images", flow.Each(append(images, backup.Image), removeImage)...),
		flow.Group("Files",
			flow.Step("Install directory", u.removeDir),
			flow.Step("shakespeare command", u.removeSelf),
		),
	}
}

func (u *uninstaller) confirm() error {
	switch {
	case u.yes:
		return nil
	case !ui.Interactive():
		return errors.New("pass --yes to uninstall without a terminal")
	}
	ui.Println()
	if err := ui.Confirm("Remove Shakespeare from this machine?", "Docker stays installed.", false); err != nil {
		return err
	}
	if !u.purge {
		err := ui.Confirm("Also delete all uploads, accounts and backups?",
			"This can't be undone. Without it, `shakespeare install` brings everything back.", false)
		u.purge = err == nil
		if err != nil && !errors.Is(err, ui.ErrCancelled) {
			return err
		}
	}
	ui.Println()
	return nil
}

func (u *uninstaller) removeVolume(name string) flow.Func {
	return func(ctx context.Context, _ *flow.Progress) (string, error) {
		if !u.purge {
			return "", flow.Skip("kept")
		}
		if err := docker.RemoveVolume(ctx, name); err != nil && !strings.Contains(strings.ToLower(err.Error()), "no such volume") {
			return "", err
		}
		return "deleted", nil
	}
}

// removeImage deletes an image unless something else still uses it, which
// on a shared machine is likely for images like postgres.
func removeImage(ref string) flow.Func {
	return func(ctx context.Context, _ *flow.Progress) (string, error) {
		if docker.ImageUsed(ctx, ref) {
			return "", flow.Skip("kept, other containers use it")
		}
		if _, err := docker.RemoveImage(ctx, ref); err != nil {
			if strings.Contains(strings.ToLower(err.Error()), "no such image") {
				return "", flow.Skip("not present")
			}
			return "", flow.Warn(err.Error())
		}
		return "removed", nil
	}
}

func (u *uninstaller) removeDir(context.Context, *flow.Progress) (string, error) {
	if !u.purge {
		return "", flow.Skip("kept " + u.stack.Dir)
	}
	return "deleted " + u.stack.Dir, os.RemoveAll(u.stack.Dir)
}

func (u *uninstaller) removeSelf(ctx context.Context, p *flow.Progress) (string, error) {
	if !u.purge {
		return "", flow.Skip("kept")
	}
	return ops.RemoveSelf(ctx, p)
}

func (u *uninstaller) farewell() {
	box := ui.Box("Shakespeare is removed", ui.Dimmed.Render("Everything is deleted. Docker is still installed."))
	if !u.purge {
		box = ui.Box("Shakespeare is removed",
			ui.Table(ui.Row{"Kept", "uploads, accounts and settings in " + u.stack.Dir}),
			ui.Lines(
				ui.Dimmed.Render("Bring it back with: shakespeare install"),
				ui.Dimmed.Render("Delete everything with: shakespeare uninstall --purge"),
			),
		)
	}
	ui.Println(ui.Lines("", box, ""))
}
