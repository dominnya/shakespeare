package commands

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"

	"github.com/dominnya/shakespeare/cli/internal/backup"
	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/ops"
	"github.com/dominnya/shakespeare/cli/internal/stack"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

func restoreCmd() *cobra.Command {
	r := &restoreJob{}
	cmd := &cobra.Command{
		Use:   "restore <backup file>",
		Short: "Replace everything in Shakespeare with a backup",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			r.path = args[0]
			return r.run(cmd.Context())
		},
	}
	cmd.Flags().BoolVarP(&r.yes, "yes", "y", false, "don't ask for confirmation")
	return cmd
}

// Bars of the files stage, driven by one helper container.
const (
	unpackBar = "Unpack"
	syncBar   = "Copy to storage"
)

// storageServices hold the data and must run while it's restored.
var storageServices = []string{"postgres", "storage"}

type restoreJob struct {
	path string
	yes  bool

	stack   *stack.Stack
	archive *backup.Reader
	dump    *os.File
}

func (r *restoreJob) run(ctx context.Context) error {
	s, err := open(ctx)
	if err != nil {
		return err
	}
	r.stack = s
	if r.archive, err = backup.Open(r.path); err != nil {
		return err
	}
	defer r.cleanup()

	r.describe()
	if err := r.confirm(); err != nil {
		return err
	}
	if err := flow.Run(ctx, "restoring", r.plan()...); err != nil {
		return err
	}
	ui.Println(ui.Lines("", ui.Box("Backup restored", ui.Table(
		ui.Row{"From", r.archive.Manifest.CreatedAt.Local().Format("2006-01-02 15:04")},
		ui.Row{"Open", ui.Accent.Render(s.URL())},
	)), ""))
	return nil
}

func (r *restoreJob) plan() []flow.Node {
	_, services := stack.Plan(r.stack.Meta.Image)
	c := r.stack.Compose()
	return []flow.Node{
		flow.Group("Backup file",
			flow.Step("Check backup", r.check),
			flow.Step("Settings", r.restoreSecret),
		),
		flow.Group("Services",
			flow.Step("Stop app", r.stopApp),
			ops.Services("Database and storage", c, storageServices, storageServices...),
		),
		flow.Group("Database",
			flow.Step("Unpack", r.unpackDatabase),
			flow.Step("Clear current data", r.resetDatabase),
			flow.Step("Import", r.importDatabase),
		),
		flow.Group("Files",
			ops.Helper(),
			flow.Track("", []string{unpackBar, syncBar}, r.pushFiles),
		),
		ops.Services("Start", c, services),
		ops.Ready(r.stack, nil),
	}
}

func (r *restoreJob) describe() {
	m := r.archive.Manifest
	ui.Println(ui.Lines(
		"",
		"  "+ui.Bold.Render("Restore ")+filepath.Base(r.path),
		ui.Indent(ui.Table(
			ui.Row{"Made", m.CreatedAt.Local().Format("2006-01-02 15:04") + " with " + m.CLIVersion},
			ui.Row{"Contains", fmt.Sprintf("%s (%s)", contents(m), ui.Bytes(m.UploadBytes))},
		), 2),
		"",
	))
}

func (r *restoreJob) confirm() error {
	switch {
	case r.yes:
		return nil
	case !ui.Interactive():
		return errors.New("restoring replaces all current data, pass --yes to confirm")
	}
	return ui.Confirm("Replace everything currently in Shakespeare with this backup?",
		"Accounts and uploads made since then are lost.", false)
}

func (r *restoreJob) check(context.Context, *flow.Progress) (string, error) {
	return contents(r.archive.Manifest), nil
}

// restoreSecret brings back the sign-in secret, so existing sessions stay
// valid. Database and storage passwords stay as they are: the running
// containers were set up with them.
func (r *restoreJob) restoreSecret(context.Context, *flow.Progress) (string, error) {
	env, err := r.archive.Env()
	if err != nil {
		return "", err
	}
	const key = "BETTER_AUTH_SECRET"
	secret := stack.ParseEnv(env).Get(key)
	if secret == "" || secret == r.stack.Env.Get(key) {
		return "unchanged", nil
	}
	r.stack.Env.Set(key, secret)
	return "restored the sign-in secret", r.stack.Env.Save()
}

func (r *restoreJob) stopApp(ctx context.Context, p *flow.Progress) (string, error) {
	return "stopped", r.stack.Compose().Run(ctx, p.Logger("compose"), "stop", "app")
}

func (r *restoreJob) unpackDatabase(_ context.Context, p *flow.Progress) (string, error) {
	var err error
	if r.dump, err = os.CreateTemp("", "shakespeare-db-*.dump"); err != nil {
		return "", err
	}
	size, err := r.archive.Database(r.dump, p.Transfer)
	return ui.Bytes(size), err
}

func (r *restoreJob) resetDatabase(ctx context.Context, p *flow.Progress) (string, error) {
	return "dropped and recreated", r.stack.ResetDatabase(ctx, p.Logger("postgres"))
}

// importDatabase restores the dump, counting the entries pg_restore reports.
func (r *restoreJob) importDatabase(ctx context.Context, p *flow.Progress) (string, error) {
	if _, err := r.dump.Seek(0, 0); err != nil {
		return "", err
	}
	entries, err := r.stack.StageDump(ctx, r.dump, p.Logger("postgres"))
	if err != nil {
		return "", err
	}
	restored := 0
	log := p.Lines("postgres", func(line string) {
		if step, ok := strings.CutPrefix(line, "pg_restore: "); ok {
			restored++
			p.Report(min(0.99, float64(restored)/float64(max(entries, 1))), step)
		}
	})
	return fmt.Sprintf("%d entries", entries), r.stack.RestoreDump(ctx, log)
}

// pushFiles streams the stored uploads into the helper, which mirrors them
// into the bucket so it matches the backup exactly.
func (r *restoreJob) pushFiles(ctx context.Context, p *flow.Progress, bars flow.Bars) (string, error) {
	unpack, sync := bars[unpackBar], bars[syncBar]

	var stats backup.Stats
	cmd := helper(r.stack).Import(ctx)
	cmd.Stderr = rcloneLog(p, sync, &stats)
	stdin, err := cmd.StdinPipe()
	if err != nil {
		return "", err
	}
	if err := cmd.Start(); err != nil {
		return "", err
	}
	files, err := r.archive.Files(stdin, func(fraction float64, files int) {
		unpack.Report(fraction, ui.Count(files, "file"))
	})
	stdin.Close()
	if err != nil {
		cmd.Wait()
		return "", err
	}
	unpack.Done(ui.Count(files, "file"))

	sync.Busy("")
	if err := cmd.Wait(); err != nil {
		return "", err
	}
	sync.Done(fmt.Sprintf("%d copied (%s), %d already there, %d removed",
		stats.Transfers, ui.Bytes(stats.Bytes), stats.Checks, stats.Deletes))
	return "", nil
}

func (r *restoreJob) cleanup() {
	r.archive.Close()
	if r.dump != nil {
		r.dump.Close()
		os.Remove(r.dump.Name())
	}
}
