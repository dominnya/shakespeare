package commands

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"os"
	"strconv"

	"github.com/spf13/cobra"

	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/ops"
	"github.com/dominnya/shakespeare/cli/internal/stack"
	"github.com/dominnya/shakespeare/cli/internal/system"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

func installCmd() *cobra.Command {
	in := &installer{}
	cmd := &cobra.Command{
		Use:   "install",
		Short: "Install Docker and Shakespeare on this machine",
		Long: "Installs Docker when it's missing, generates the settings and starts Shakespeare.\n" +
			"Running it again keeps your settings and data and finishes any step that didn't complete.",
		RunE: func(cmd *cobra.Command, _ []string) error { return in.run(cmd.Context()) },
	}
	flags := cmd.Flags()
	flags.StringVar(&in.address, "url", "", "address people use to open Shakespeare, e.g. https://share.example.com")
	flags.IntVar(&in.port, "port", 0, "port Shakespeare listens on (default 3000)")
	flags.BoolVarP(&in.yes, "yes", "y", false, "accept the defaults without asking")
	flags.StringVar(&in.image, "image", "", "app image to run instead of the release image")
	flags.StringVar(&in.project, "project", "", "Docker Compose project name")
	hide(flags, "image", "project")
	return cmd
}

type installer struct {
	address, image, project string
	port                    int
	yes                     bool

	stack      *stack.Stack
	reinstall  bool
	custom     bool
	needsSetup bool
}

func (in *installer) run(ctx context.Context) error {
	if err := in.load(); err != nil {
		return err
	}
	in.greet()
	if err := in.ask(); err != nil {
		return err
	}
	in.stack.Env.Set("BETTER_AUTH_URL", in.address)
	in.stack.Env.Set("PORT", strconv.Itoa(in.port))
	ui.Println(ui.Indent(ui.Table(
		ui.Row{"Address", in.address},
		ui.Row{"Port", strconv.Itoa(in.port)},
		ui.Row{"Directory", in.stack.Dir},
	), 2))

	if err := flow.Run(ctx, "installing", in.plan()...); err != nil {
		if !errors.Is(err, ui.ErrCancelled) {
			ui.Println("\n" + ui.Dimmed.Render("  Fix the problem above and run `shakespeare install` again, it continues where it stopped."))
		}
		return err
	}
	in.farewell()
	return nil
}

func (in *installer) plan() []flow.Node {
	images, services := stack.Plan(in.image)
	return []flow.Node{
		flow.Group("System check",
			flow.Step("Operating system", ops.OperatingSystem),
			flow.Step("Permissions", ops.Permissions),
			flow.Step("Disk space", ops.DiskSpace(func() string { return in.stack.Dir })),
			flow.Step("Internet connection", ops.Internet),
			flow.Step(fmt.Sprintf("Port %d", in.port), in.checkPort),
		),
		ops.Docker(),
		flow.Group("Configuration",
			flow.Step("Install directory", in.makeDir),
			flow.Step("Secrets", in.ensureSecrets),
			flow.Step("Settings file", in.writeSettings),
			flow.Step("Compose file", in.writeCompose),
			flow.Step("shakespeare command", ops.InstallSelf),
		),
		ops.PullImages(images...),
		ops.Services("Services", in.stack.Compose(), services),
		ops.Ready(in.stack, &in.needsSetup),
	}
}

// load reads what's already installed and fills in defaults.
func (in *installer) load() error {
	s, err := stack.New(stack.ResolveDir(globals.dir))
	if err != nil {
		return err
	}
	in.stack, in.reinstall = s, s.Installed()
	if in.project != "" {
		s.Meta.Project = in.project
	}
	in.image, in.custom = resolveImage(s, in.image)
	if in.port == 0 {
		in.port = system.FirstFreePort(3000)
		if in.reinstall {
			in.port = s.Port()
		}
	}
	if in.address == "" && in.reinstall {
		in.address = s.URL()
	}
	return nil
}

func (in *installer) greet() {
	note := "Sets up Docker and Shakespeare on this machine."
	if in.reinstall {
		note = "Found an existing install in " + in.stack.Dir + ", its settings and data are kept."
	}
	ui.Println(ui.Lines(
		"",
		"  "+ui.Bold.Render("Shakespeare")+ui.Dimmed.Render(" installer · "+version),
		ui.Dimmed.Render("  "+note),
		"",
	))
}

// ask lets the user adjust the port and address, unless told not to.
func (in *installer) ask() error {
	if !in.yes && ui.Interactive() {
		if err := in.prompt(); err != nil {
			return err
		}
	}
	in.address = cmp.Or(in.address, in.suggestedAddress())
	return validateURL(in.address)
}

func (in *installer) prompt() error {
	port := strconv.Itoa(in.port)
	if err := ui.Ask("Port", "Shakespeare listens on this port.", &port, validatePort); err != nil {
		return err
	}
	in.port, _ = strconv.Atoi(port)
	in.address = cmp.Or(in.address, in.suggestedAddress())
	if err := ui.Ask("Address", "What people type to open Shakespeare. Use your domain if a reverse proxy will serve it.",
		&in.address, validateURL); err != nil {
		return err
	}
	return ui.Confirm("Install Shakespeare to "+in.stack.Dir+"?", "", true)
}

func (in *installer) suggestedAddress() string {
	return fmt.Sprintf("http://%s:%d", system.LocalIP(), in.port)
}

func (in *installer) checkPort(ctx context.Context, _ *flow.Progress) (string, error) {
	switch {
	case system.PortFree(in.port):
		return "free", nil
	case in.reinstall && in.stack.Running(ctx, "app"):
		return "used by Shakespeare", nil
	}
	return "", fmt.Errorf("port %d is taken, pick another with --port", in.port)
}

func (in *installer) makeDir(context.Context, *flow.Progress) (string, error) {
	if err := os.MkdirAll(in.stack.Dir, 0o755); err != nil {
		return "", err
	}
	return in.stack.Dir, os.MkdirAll(in.stack.BackupDir(), 0o700)
}

func (in *installer) ensureSecrets(ctx context.Context, _ *flow.Progress) (string, error) {
	if err := in.stack.Orphaned(ctx); err != nil {
		return "", err
	}
	if in.stack.EnsureSecrets() {
		return "generated", nil
	}
	return "kept the existing ones", nil
}

func (in *installer) writeSettings(context.Context, *flow.Progress) (string, error) {
	return in.stack.EnvPath(), in.stack.Env.Save()
}

func (in *installer) writeCompose(context.Context, *flow.Progress) (string, error) {
	return in.stack.ComposePath(), in.stack.Apply(in.image, in.custom, version)
}

func (in *installer) farewell() {
	next := "sign in with your account"
	if in.needsSetup {
		next = "create the administrator account"
	}
	ui.Println(ui.Lines("", ui.Box("Shakespeare is running",
		ui.Table(
			ui.Row{"Open", ui.Accent.Render(in.address)},
			ui.Row{"Next", next},
			ui.Row{"Settings", in.stack.EnvPath()},
		),
		ui.Table(
			ui.Row{"shakespeare status", "see how it's doing"},
			ui.Row{"shakespeare backup", "save uploads and accounts"},
			ui.Row{"shakespeare update", "get the newest version"},
		),
	), ""))
}
