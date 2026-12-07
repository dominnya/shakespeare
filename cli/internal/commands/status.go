package commands

import (
	"context"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/spf13/cobra"

	"github.com/dominnya/shakespeare/cli/internal/docker"
	"github.com/dominnya/shakespeare/cli/internal/release"
	"github.com/dominnya/shakespeare/cli/internal/stack"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

func statusCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "status",
		Short: "Show whether Shakespeare is running and how much it stores",
		RunE: func(cmd *cobra.Command, _ []string) error {
			r, err := gatherStatus(cmd.Context())
			if err != nil {
				return err
			}
			ui.Println(r.render())
			return nil
		},
	}
}

// statusReport is everything status shows, gathered up front.
type statusReport struct {
	stack      *stack.Stack
	services   []string
	containers map[string]docker.Container
	dockerErr  error
	stats      *stack.Stats
	latest     *release.Release
	backup     os.FileInfo
}

func gatherStatus(ctx context.Context) (*statusReport, error) {
	s, err := stack.Open(stack.ResolveDir(globals.dir))
	if err != nil {
		return nil, err
	}
	latest := make(chan *release.Release, 1)
	go func() {
		ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
		defer cancel()
		r, _ := release.Latest(ctx)
		latest <- r
	}()

	_, services := stack.Plan(s.Meta.Image)
	r := &statusReport{stack: s, services: services, dockerErr: dockerReady(ctx), backup: latestBackup(s)}
	if r.dockerErr == nil {
		if r.containers, err = s.Compose().PS(ctx); err != nil {
			return nil, err
		}
		if stats, err := s.Stats(ctx); err == nil {
			r.stats = &stats
		}
	}
	r.latest = <-latest
	return r, nil
}

func (r *statusReport) render() string {
	blocks := []string{"", "  " + ui.Bold.Render("Shakespeare") + "  " + r.state(), "", ui.Indent(r.overview(), 2)}
	if r.dockerErr == nil {
		blocks = append(blocks, "", ui.Section("Services", r.serviceList()))
	}
	return ui.Lines(append(blocks, "", ui.Section("Data", r.data()), "")...)
}

func (r *statusReport) state() string {
	if r.dockerErr != nil {
		return ui.Danger.Render("● Docker isn't running")
	}
	running := 0
	for _, name := range r.services {
		if r.containers[name].State == "running" {
			running++
		}
	}
	switch running {
	case len(r.services):
		return ui.Success.Render("● running")
	case 0:
		return ui.Danger.Render("● stopped")
	}
	return ui.Warning.Render("● partly running")
}

func (r *statusReport) overview() string {
	image := r.stack.Meta.Image
	if r.latest != nil && release.Newer(r.latest.Version(), r.stack.Meta.Version) {
		image += ui.Warning.Render("  " + r.latest.Tag + " available, run shakespeare update")
	}
	return ui.Table(
		ui.Row{"Address", ui.Accent.Render(r.stack.URL())},
		ui.Row{"Version", image},
		ui.Row{"Command", version},
		ui.Row{"Directory", r.stack.Dir},
	)
}

func (r *statusReport) serviceList() string {
	lines := make([]string, len(r.services))
	for i, name := range r.services {
		lines[i] = fmt.Sprintf("%s %-9s %s", serviceDot(r.containers[name]), name, serviceState(r.containers[name]))
	}
	return ui.Lines(lines...)
}

func serviceDot(c docker.Container) string {
	switch {
	case c.Healthy():
		return ui.Success.Render("●")
	case c.State == "running":
		return ui.Warning.Render("●")
	}
	return ui.Danger.Render("●")
}

func serviceState(c docker.Container) string {
	switch {
	case c.State == "":
		return "not created"
	case c.State != "running":
		return c.State
	}
	state := "healthy"
	if !c.Healthy() {
		state = c.Health
	}
	return state + ui.Dimmed.Render(" · up "+strings.TrimSuffix(c.RunningFor, " ago"))
}

func (r *statusReport) data() string {
	var rows []ui.Row
	if r.stats != nil {
		rows = append(rows,
			ui.Row{"Accounts", strconv.FormatInt(r.stats.Users, 10)},
			ui.Row{"Uploads", fmt.Sprintf("%d · %s", r.stats.Uploads, ui.Bytes(r.stats.UploadBytes))},
			ui.Row{"Database", ui.Bytes(r.stats.DatabaseBytes)},
		)
	}
	backup := ui.Dimmed.Render("none yet, run shakespeare backup")
	if r.backup != nil {
		backup = fmt.Sprintf("%s · %s · %s", r.backup.ModTime().Format("2006-01-02 15:04"), ui.Bytes(r.backup.Size()), r.backup.Name())
	}
	return ui.Table(append(rows, ui.Row{"Last backup", backup})...)
}

// latestBackup finds the newest backup in the default location; names sort
// by date.
func latestBackup(s *stack.Stack) os.FileInfo {
	paths, _ := filepath.Glob(filepath.Join(s.BackupDir(), "shakespeare-backup-*.tar.gz"))
	slices.Sort(paths)
	for _, path := range slices.Backward(paths) {
		if info, err := os.Stat(path); err == nil {
			return info
		}
	}
	return nil
}
