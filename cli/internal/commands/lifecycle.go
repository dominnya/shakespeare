package commands

import (
	"context"
	"os"
	"slices"
	"strconv"

	"github.com/spf13/cobra"

	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/ops"
	"github.com/dominnya/shakespeare/cli/internal/stack"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

func startCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "start",
		Short: "Start Shakespeare",
		RunE: func(cmd *cobra.Command, _ []string) error {
			return bringUp(cmd.Context(), "starting", "Shakespeare is running")
		},
	}
}

func restartCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "restart",
		Short: "Restart Shakespeare, applying changes made to .env",
		RunE: func(cmd *cobra.Command, _ []string) error {
			return bringUp(cmd.Context(), "restarting", "Shakespeare restarted", "--force-recreate")
		},
	}
}

// bringUp starts every service and waits until the app answers. args go
// to `docker compose up`.
func bringUp(ctx context.Context, title, done string, args ...string) error {
	s, err := open(ctx)
	if err != nil {
		return err
	}
	_, services := stack.Plan(s.Meta.Image)
	if err := flow.Run(ctx, title,
		ops.Services("Services", s.Compose(), services, args...),
		ops.Ready(s, nil),
	); err != nil {
		return err
	}
	ui.Println(ui.Lines("", ui.Box(done, ui.Table(ui.Row{"Open", ui.Accent.Render(s.URL())})), ""))
	return nil
}

func stopCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "stop",
		Short: "Stop Shakespeare, keeping all data",
		RunE: func(cmd *cobra.Command, _ []string) error {
			s, err := open(cmd.Context())
			if err != nil {
				return err
			}
			_, services := stack.Plan(s.Meta.Image)
			slices.Reverse(services)
			if err := flow.Run(cmd.Context(), "stopping", ops.Stop(s.Compose(), services)); err != nil {
				return err
			}
			ui.Println(ui.Lines("", ui.Dimmed.Render("  Stopped. Start it again with: shakespeare start"), ""))
			return nil
		},
	}
}

func logsCmd() *cobra.Command {
	var noFollow bool
	var tail int
	cmd := &cobra.Command{
		Use:   "logs [service]",
		Short: "Show container logs (app, postgres or storage)",
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, services []string) error {
			s, err := stack.Open(stack.ResolveDir(globals.dir))
			if err != nil {
				return err
			}
			args := []string{"logs", "--tail", strconv.Itoa(tail)}
			if !noFollow {
				args = append(args, "--follow")
			}
			logs := s.Compose().Command(cmd.Context(), append(args, services...)...)
			logs.Stdin, logs.Stdout, logs.Stderr = os.Stdin, os.Stdout, os.Stderr
			if err := logs.Run(); err != nil && cmd.Context().Err() == nil {
				return err
			}
			return nil
		},
	}
	cmd.Flags().BoolVar(&noFollow, "no-follow", false, "print the logs and exit")
	cmd.Flags().IntVarP(&tail, "tail", "n", 100, "lines to show from the end")
	return cmd
}
