package docker

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strconv"
	"time"
)

// Installed reports whether the docker command exists.
func Installed() bool {
	_, err := exec.LookPath("docker")
	return err == nil
}

// ServerVersion is the daemon's version; it fails while the daemon is down.
func ServerVersion(ctx context.Context) (string, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	return Output(Command(ctx, "version", "--format", "{{.Server.Version}}"))
}

// ComposeVersion is the Compose plugin's version.
func ComposeVersion(ctx context.Context) (string, error) {
	return Output(Command(ctx, "compose", "version", "--short"))
}

// RootDir is where the daemon keeps images and volumes.
func RootDir(ctx context.Context) string {
	dir, _ := Output(Command(ctx, "info", "--format", "{{.DockerRootDir}}"))
	return dir
}

// ImageID is the ID behind an image reference.
func ImageID(ctx context.Context, ref string) (string, error) {
	return Output(Command(ctx, "image", "inspect", "--format", "{{.Id}}", ref))
}

// RemoveImage deletes an image and returns the space it took.
func RemoveImage(ctx context.Context, ref string) (int64, error) {
	size, _ := Output(Command(ctx, "image", "inspect", "--format", "{{.Size}}", ref))
	if _, err := Output(Command(ctx, "image", "rm", ref)); err != nil {
		return 0, err
	}
	n, _ := strconv.ParseInt(size, 10, 64)
	return n, nil
}

// ImageUsed reports whether any container, running or not, was made from
// an image.
func ImageUsed(ctx context.Context, ref string) bool {
	out, err := Output(Command(ctx, "ps", "--all", "--quiet", "--filter", "ancestor="+ref))
	return err == nil && out != ""
}

// VolumeExists reports whether a named volume exists.
func VolumeExists(ctx context.Context, name string) bool {
	_, err := Output(Command(ctx, "volume", "inspect", name))
	return err == nil
}

// RemoveVolume deletes a named volume.
func RemoveVolume(ctx context.Context, name string) error {
	_, err := Output(Command(ctx, "volume", "rm", name))
	return err
}

// AddPluginDir registers an extra directory for CLI plugins, as Homebrew's
// Compose needs.
func AddPluginDir(dir string) error {
	home, err := os.UserHomeDir()
	if err != nil {
		return err
	}
	path := filepath.Join(home, ".docker", "config.json")
	config := map[string]any{}
	if data, err := os.ReadFile(path); err == nil {
		if err := json.Unmarshal(data, &config); err != nil {
			return fmt.Errorf("%s: %w", path, err)
		}
	}
	dirs, _ := config["cliPluginsExtraDirs"].([]any)
	if slices.Contains(dirs, any(dir)) {
		return nil
	}
	config["cliPluginsExtraDirs"] = append(dirs, dir)
	data, err := json.MarshalIndent(config, "", "  ")
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, data, 0o644)
}
