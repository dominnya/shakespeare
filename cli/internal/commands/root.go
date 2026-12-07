// Package commands is the shakespeare command line: one file per command,
// each a small struct with a plan of steps.
package commands

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/signal"
	"runtime"
	"syscall"

	"github.com/spf13/cobra"

	"github.com/dominnya/shakespeare/cli/internal/system"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

var (
	version = "dev"
	globals struct {
		dir   string
		plain bool
	}
)

// unprivileged marks commands that never need root.
var unprivileged = map[string]string{"unprivileged": "true"}

// Execute runs the command line and returns the exit code.
func Execute(v string) int {
	version = v
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	switch err := root().ExecuteContext(ctx); {
	case err == nil:
		return 0
	case errors.Is(err, ui.ErrCancelled), errors.Is(err, context.Canceled):
		ui.Eprintln("\n" + ui.Dimmed.Render("  Cancelled."))
		return 130
	default:
		ui.Eprintln("\n  " + ui.Danger.Render("✗ ") + err.Error())
		return 1
	}
}

func root() *cobra.Command {
	cmd := &cobra.Command{
		Use:               "shakespeare",
		Short:             "Install and run Shakespeare, self-hosted file sharing",
		SilenceUsage:      true,
		SilenceErrors:     true,
		PersistentPreRunE: prepare,
	}
	cmd.CompletionOptions.HiddenDefaultCmd = true
	flags := cmd.PersistentFlags()
	flags.StringVar(&globals.dir, "dir", "", "install directory (default /opt/shakespeare on Linux, ~/shakespeare elsewhere)")
	flags.BoolVar(&globals.plain, "plain", false, "print plain lines instead of the live view")

	cmd.AddCommand(
		installCmd(),
		updateCmd(),
		statusCmd(),
		backupCmd(),
		restoreCmd(),
		startCmd(),
		stopCmd(),
		restartCmd(),
		logsCmd(),
		uninstallCmd(),
		versionCmd(),
	)
	return cmd
}

// prepare applies global flags and restarts through sudo where root is
// needed to manage Docker and system files.
func prepare(cmd *cobra.Command, _ []string) error {
	ui.SetPlain(globals.plain)
	if cmd.Annotations["unprivileged"] != "" || !system.NeedsElevation() {
		return nil
	}
	ui.Eprintln(ui.Dimmed.Render("  Shakespeare manages Docker and system files, asking for sudo..."))
	if err := system.Elevate(); err != nil {
		return fmt.Errorf("run this as root: %w", err)
	}
	return nil
}

func versionCmd() *cobra.Command {
	return &cobra.Command{
		Use:         "version",
		Short:       "Print the version",
		Annotations: unprivileged,
		Run: func(*cobra.Command, []string) {
			fmt.Printf("shakespeare %s (%s/%s)\n", version, runtime.GOOS, runtime.GOARCH)
		},
	}
}
