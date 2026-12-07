package ops

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"github.com/dominnya/shakespeare/cli/internal/docker"
	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/system"
)

var errDockerDesktop = errors.New("install Docker Desktop from https://docs.docker.com/desktop/, start it and run this again")

// Docker makes sure Docker Engine, Compose and the daemon are ready,
// installing what's missing: the official script on Linux, Homebrew and
// Colima on macOS.
func Docker() flow.Node {
	return flow.Group("Docker",
		flow.Step("Docker Engine", ensureEngine),
		flow.Step("Docker Compose", ensureCompose),
		flow.Step("Docker service", ensureDaemon),
		flow.Step("Docker storage", DiskSpace(func() string { return docker.RootDir(context.Background()) })),
	)
}

func ensureEngine(ctx context.Context, p *flow.Progress) (string, error) {
	if docker.Installed() {
		return "already installed", nil
	}
	switch runtime.GOOS {
	case "linux":
		return "installed", p.Run(ctx, getDocker{}.steps()...)
	case "darwin":
		return "installed", p.Run(ctx, homebrew{}.steps()...)
	}
	return "", errDockerDesktop
}

// getDocker installs Docker with the official convenience script.
type getDocker struct{}

var getDockerScript = filepath.Join(os.TempDir(), "shakespeare-get-docker.sh")

func (g getDocker) steps() []flow.Node {
	return []flow.Node{
		flow.Step("Download install script", g.download),
		flow.Step("Run install script", g.run),
	}
}

func (getDocker) download(ctx context.Context, p *flow.Progress) (string, error) {
	_, err := system.Download(ctx, "https://get.docker.com", getDockerScript, p.Transfer)
	return "get.docker.com", err
}

// run follows the script's "+ sh -c ..." trace lines to estimate progress.
func (getDocker) run(ctx context.Context, p *flow.Progress) (string, error) {
	defer os.Remove(getDockerScript)
	estimate := p.Estimate(8)
	defer estimate.Stop()
	out := p.Lines("docker", func(line string) {
		if command, ok := strings.CutPrefix(line, "+ "); ok {
			estimate.Step(strings.TrimPrefix(command, "sh -c "))
		}
	})
	if err := docker.Stream(exec.CommandContext(ctx, "sh", getDockerScript), out); err != nil {
		return "", fmt.Errorf("docker install script failed: %w", err)
	}
	return docker.Output(docker.Command(ctx, "--version"))
}

// homebrew installs Colima, Docker and Compose for headless macOS.
type homebrew struct{}

func (h homebrew) steps() []flow.Node {
	return []flow.Node{
		flow.Step("Install Colima, Docker and Compose", h.install),
		flow.Step("Register Compose plugin", h.registerPlugin),
	}
}

func (homebrew) install(ctx context.Context, p *flow.Progress) (string, error) {
	brew, err := brewPath()
	if err != nil {
		return "", err
	}
	estimate := p.Estimate(18)
	defer estimate.Stop()
	cmd := exec.CommandContext(ctx, brew, "install", "colima", "docker", "docker-compose")
	cmd.Env = append(os.Environ(), "NONINTERACTIVE=1", "HOMEBREW_NO_ENV_HINTS=1")
	out := p.Lines("brew", func(line string) {
		if step, ok := strings.CutPrefix(line, "==> "); ok {
			estimate.Step(step)
		}
	})
	return "colima, docker, docker-compose", docker.Stream(cmd, out)
}

// registerPlugin points Docker at Homebrew's Compose, which lives outside
// the default plugin path.
func (homebrew) registerPlugin(ctx context.Context, _ *flow.Progress) (string, error) {
	brew, err := brewPath()
	if err != nil {
		return "", err
	}
	prefix, err := docker.Output(exec.CommandContext(ctx, brew, "--prefix"))
	if err != nil {
		return "", err
	}
	dir := filepath.Join(prefix, "lib", "docker", "cli-plugins")
	return dir, docker.AddPluginDir(dir)
}

func brewPath() (string, error) {
	if path, err := exec.LookPath("brew"); err == nil {
		return path, nil
	}
	for _, path := range []string{"/opt/homebrew/bin/brew", "/usr/local/bin/brew"} {
		if _, err := os.Stat(path); err == nil {
			return path, nil
		}
	}
	return "", errors.New("Homebrew is needed to install Docker on macOS, see https://brew.sh")
}

// ensureCompose makes sure the Compose plugin exists, downloading it on Linux
// systems whose Docker package came without it.
func ensureCompose(ctx context.Context, p *flow.Progress) (string, error) {
	if v, err := docker.ComposeVersion(ctx); err == nil {
		return "version " + v, nil
	}
	arch, ok := map[string]string{"amd64": "x86_64", "arm64": "aarch64", "arm": "armv7"}[runtime.GOARCH]
	if runtime.GOOS != "linux" || !ok {
		return "", errors.New("Docker Compose is missing, reinstall Docker")
	}
	const plugin = "/usr/local/lib/docker/cli-plugins/docker-compose"
	url := "https://github.com/docker/compose/releases/latest/download/docker-compose-linux-" + arch
	if _, err := system.Download(ctx, url, plugin, p.Transfer); err != nil {
		return "", err
	}
	if err := os.Chmod(plugin, 0o755); err != nil {
		return "", err
	}
	v, err := docker.ComposeVersion(ctx)
	return "version " + v, err
}

// ensureDaemon starts the Docker service when it's down and waits until it
// answers.
func ensureDaemon(ctx context.Context, p *flow.Progress) (string, error) {
	if v, err := docker.ServerVersion(ctx); err == nil {
		return "running, version " + v, nil
	}
	start, err := startCommand(ctx)
	if err != nil {
		return "", err
	}
	p.Note(strings.Join(start.Args, " "))
	if err := docker.Stream(start, p.Logger("docker")); err != nil {
		return "", fmt.Errorf("couldn't start Docker (%w), start it yourself and run this again", err)
	}

	var version string
	err = poll(ctx, time.Second, 90*time.Second, func(elapsed float64) (bool, error) {
		p.Report(elapsed, "waiting for the Docker daemon")
		v, err := docker.ServerVersion(ctx)
		version = v
		return err == nil, nil
	})
	if errors.Is(err, errTimeout) {
		return "", errors.New("Docker didn't start within 90 seconds")
	}
	return "running, version " + version, err
}

func startCommand(ctx context.Context) (*exec.Cmd, error) {
	switch {
	case runtime.GOOS == "linux" && system.HasSystemd():
		return exec.CommandContext(ctx, "systemctl", "enable", "--now", "docker"), nil
	case runtime.GOOS == "linux":
		return exec.CommandContext(ctx, "service", "docker", "start"), nil
	case runtime.GOOS == "darwin":
		if _, err := exec.LookPath("colima"); err == nil {
			return exec.CommandContext(ctx, "colima", "start"), nil
		}
	}
	return nil, errors.New("start Docker Desktop and run this again")
}
