// Package stack is an installed Shakespeare: its directory, settings, the
// managed compose file and what's running from it.
package stack

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/dominnya/shakespeare/cli/internal/docker"
	"github.com/dominnya/shakespeare/cli/internal/system"
)

// Repository is the Docker Hub image the CLI installs.
const Repository = "dominnya/shakespeare"

// The compose file fixes these names.
const (
	Bucket   = "shakespeare"
	Database = "shakespeare"
)

const (
	envFile  = ".env"
	metaFile = "shakespeare.json"
)

var ErrNotInstalled = errors.New("Shakespeare isn't installed here, run `shakespeare install` first")

// Meta records how the stack was installed.
type Meta struct {
	Version     string    `json:"version"`
	Image       string    `json:"image"`
	CustomImage bool      `json:"custom_image,omitempty"`
	Project     string    `json:"project"`
	InstalledAt time.Time `json:"installed_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type Stack struct {
	Dir  string
	Meta Meta
	Env  *Env
}

// DefaultDir is /opt/shakespeare on Linux and ~/shakespeare elsewhere.
func DefaultDir() string {
	if runtime.GOOS == "linux" {
		return "/opt/shakespeare"
	}
	return filepath.Join(system.UserHome(), "shakespeare")
}

// ResolveDir picks the install directory: the flag, then SHAKESPEARE_DIR,
// then the default.
func ResolveDir(flag string) string {
	dir := DefaultDir()
	for _, candidate := range []string{os.Getenv("SHAKESPEARE_DIR"), flag} {
		if candidate != "" {
			dir = candidate
		}
	}
	if abs, err := filepath.Abs(dir); err == nil {
		return abs
	}
	return dir
}

// ImageFor is the app image released with a CLI version.
func ImageFor(version string) string {
	if version == "" || version == "dev" {
		return Repository + ":latest"
	}
	return Repository + ":" + version
}

// New prepares a stack in dir, keeping whatever is already there.
func New(dir string) (*Stack, error) {
	s := &Stack{Dir: dir, Meta: Meta{Project: "shakespeare"}}
	if data, err := os.ReadFile(s.path(metaFile)); err == nil {
		if err := json.Unmarshal(data, &s.Meta); err != nil {
			return nil, fmt.Errorf("%s: %w", metaFile, err)
		}
	}
	env, err := LoadEnv(s.path(envFile))
	if err != nil {
		return nil, err
	}
	s.Env = env
	return s, nil
}

// Open loads an installed stack.
func Open(dir string) (*Stack, error) {
	s, err := New(dir)
	if err == nil && !s.Installed() {
		return nil, ErrNotInstalled
	}
	return s, err
}

func (s *Stack) path(name string) string { return filepath.Join(s.Dir, name) }

func (s *Stack) Installed() bool {
	_, err := os.Stat(s.path(metaFile))
	return err == nil
}

func (s *Stack) EnvPath() string     { return s.path(envFile) }
func (s *Stack) ComposePath() string { return s.path(composeFile) }
func (s *Stack) BackupDir() string   { return s.path("backups") }
func (s *Stack) Network() string     { return s.Meta.Project + "_default" }
func (s *Stack) URL() string         { return s.Env.Get("BETTER_AUTH_URL") }

func (s *Stack) Volumes() []string {
	return []string{s.Meta.Project + "_postgres", s.Meta.Project + "_storage"}
}

func (s *Stack) Port() int {
	if port, err := strconv.Atoi(s.Env.Get("PORT")); err == nil {
		return port
	}
	return 3000
}

func (s *Stack) Compose() *docker.Compose {
	return &docker.Compose{Dir: s.Dir, File: s.ComposePath(), Project: s.Meta.Project}
}

// Apply renders the compose file for image and records it.
func (s *Stack) Apply(image string, custom bool, version string) error {
	if err := s.writeCompose(image); err != nil {
		return err
	}
	now := time.Now().UTC()
	if s.Meta.InstalledAt.IsZero() {
		s.Meta.InstalledAt = now
	}
	s.Meta.UpdatedAt = now
	s.Meta.Version, s.Meta.Image, s.Meta.CustomImage = version, image, custom
	data, err := json.MarshalIndent(s.Meta, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(s.path(metaFile), append(data, '\n'), 0o644)
}

// Running reports whether a service's container is up.
func (s *Stack) Running(ctx context.Context, service string) bool {
	ps, err := s.Compose().PS(ctx)
	return err == nil && ps[service].State == "running"
}

// RequireHealthy fails unless every service is up and healthy.
func (s *Stack) RequireHealthy(ctx context.Context, services ...string) error {
	ps, err := s.Compose().PS(ctx)
	if err != nil {
		return err
	}
	for _, name := range services {
		if !ps[name].Healthy() {
			return fmt.Errorf("%s isn't running, start it with `shakespeare start`", name)
		}
	}
	return nil
}

// Orphaned explains why fresh secrets can't be used: the database keeps the
// password it was created with, so data left by an earlier install would be
// locked out. It returns nil when there's nothing in the way.
func (s *Stack) Orphaned(ctx context.Context) error {
	if s.Env.Get("POSTGRES_PASSWORD") != "" {
		return nil
	}
	for _, v := range s.Volumes() {
		if docker.VolumeExists(ctx, v) {
			return fmt.Errorf("data from an earlier install exists but its settings are gone: put the old .env back into %s, or delete that data with: docker volume rm %s",
				s.Dir, strings.Join(s.Volumes(), " "))
		}
	}
	return nil
}
