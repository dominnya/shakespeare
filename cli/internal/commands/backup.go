package commands

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/dominnya/shakespeare/cli/internal/backup"
	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/ops"
	"github.com/dominnya/shakespeare/cli/internal/stack"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

func backupCmd() *cobra.Command {
	b := &backupJob{}
	cmd := &cobra.Command{
		Use:   "backup",
		Short: "Save accounts, settings and uploads into one file",
		RunE:  func(cmd *cobra.Command, _ []string) error { return b.run(cmd.Context()) },
	}
	cmd.Flags().StringVarP(&b.path, "output", "o", "", "where to write the backup (default: backups/ in the install directory)")
	return cmd
}

// Bars of the files stage, driven by one helper container.
const (
	fetchBar = "Copy from storage"
	packBar  = "Add to backup"
)

type backupJob struct {
	path string

	stack    *stack.Stack
	manifest backup.Manifest
	archive  *backup.Writer
	dump     *os.File
	size     int64
}

func (j *backupJob) run(ctx context.Context) error {
	s, err := open(ctx)
	if err != nil {
		return err
	}
	j.stack = s
	if j.path == "" {
		j.path = filepath.Join(s.BackupDir(), "shakespeare-backup-"+time.Now().Format("2006-01-02-150405")+".tar.gz")
	}
	j.path, _ = filepath.Abs(j.path)
	defer j.cleanup()

	if err := flow.Run(ctx, "backing up", j.plan()...); err != nil {
		return err
	}
	j.summary()
	return nil
}

func (j *backupJob) plan() []flow.Node {
	return []flow.Node{
		flow.Group("Preparation",
			flow.Step("Database and storage", j.checkServices),
			flow.Step("Backup file", j.create),
		),
		flow.Group("Database",
			flow.Step("Export", j.export),
			flow.Step("Add to backup", j.addDatabase),
		),
		flow.Group("Files",
			ops.Helper(),
			flow.Track("", []string{fetchBar, packBar}, j.copyFiles),
		),
		flow.Group("Finish",
			flow.Step("Write backup", j.seal),
		),
	}
}

func (j *backupJob) checkServices(ctx context.Context, _ *flow.Progress) (string, error) {
	if err := j.stack.RequireHealthy(ctx, "postgres", "storage"); err != nil {
		return "", err
	}
	stats, err := j.stack.Stats(ctx)
	if err != nil {
		return "", err
	}
	j.manifest = backup.Manifest{
		CreatedAt:   time.Now().UTC(),
		CLIVersion:  version,
		Image:       j.stack.Meta.Image,
		Users:       stats.Users,
		Uploads:     stats.Uploads,
		UploadBytes: stats.UploadBytes,
	}
	return contents(j.manifest), nil
}

func (j *backupJob) create(context.Context, *flow.Progress) (string, error) {
	w, err := backup.Create(j.path, j.manifest, j.stack.Env.Bytes())
	j.archive = w
	return j.path, err
}

// export dumps the database, counting the tables pg_dump reports.
func (j *backupJob) export(ctx context.Context, p *flow.Progress) (string, error) {
	tables, err := j.stack.Tables(ctx)
	if err != nil {
		return "", err
	}
	if j.dump, err = os.CreateTemp("", "shakespeare-db-*.dump"); err != nil {
		return "", err
	}
	dumped := 0
	log := p.Lines("postgres", func(line string) {
		if _, table, ok := strings.Cut(line, "dumping contents of table "); ok {
			dumped++
			p.Report(float64(dumped)/float64(max(tables, 1)), strings.Trim(table, `"`))
		}
	})
	if err := j.stack.Dump(ctx, j.dump, log); err != nil {
		return "", err
	}
	info, err := j.dump.Stat()
	if err != nil {
		return "", err
	}
	return ui.Count(tables, "table") + ", " + ui.Bytes(info.Size()), nil
}

func (j *backupJob) addDatabase(_ context.Context, p *flow.Progress) (string, error) {
	size, err := j.archive.AddDatabase(j.dump, p.Transfer)
	return ui.Bytes(size), err
}

// copyFiles has the helper copy the bucket, then streams it into the backup.
func (j *backupJob) copyFiles(ctx context.Context, p *flow.Progress, bars flow.Bars) (string, error) {
	fetch, pack := bars[fetchBar], bars[packBar]
	fetch.Busy("")

	var stats backup.Stats
	cmd := helper(j.stack).Export(ctx)
	cmd.Stderr = rcloneLog(p, fetch, &stats)
	stream, err := cmd.StdoutPipe()
	if err != nil {
		return "", err
	}
	if err := cmd.Start(); err != nil {
		return "", err
	}
	files, size, err := j.archive.AddFiles(stream,
		func() { fetch.Done(ui.Count(stats.TotalTransfers, "file") + ", " + ui.Bytes(stats.TotalBytes)) },
		func(n int64) { pack.Transfer(n, stats.TotalBytes) },
	)
	if err := errors.Join(err, cmd.Wait()); err != nil {
		return "", fmt.Errorf("copying files from storage failed: %w", err)
	}
	pack.Done(ui.Count(files, "file") + ", " + ui.Bytes(size))
	return "", nil
}

func (j *backupJob) seal(context.Context, *flow.Progress) (string, error) {
	size, err := j.archive.Close()
	j.size = size
	return ui.Bytes(size), err
}

// cleanup drops the temporary dump and any unfinished backup.
func (j *backupJob) cleanup() {
	if j.dump != nil {
		j.dump.Close()
		os.Remove(j.dump.Name())
	}
	if j.archive != nil {
		j.archive.Discard()
	}
}

func (j *backupJob) summary() {
	ui.Println(ui.Lines("", ui.Box("Backup saved",
		ui.Table(
			ui.Row{"File", j.path},
			ui.Row{"Size", ui.Bytes(j.size)},
			ui.Row{"Contains", contents(j.manifest) + ", settings"},
		),
		ui.Lines(
			ui.Dimmed.Render("It includes your secrets, keep it somewhere private."),
			ui.Dimmed.Render("Restore it with: shakespeare restore "+j.path),
		),
	), ""))
}

func contents(m backup.Manifest) string {
	return ui.Count(m.Users, "account") + ", " + ui.Count(m.Uploads, "upload")
}
