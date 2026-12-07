package ops

import (
	"context"
	"fmt"
	"runtime"

	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/system"
	"github.com/dominnya/shakespeare/cli/internal/ui"
)

// MinFreeSpace is what an install needs on disk, for images and first data.
const MinFreeSpace = 3 << 30

func OperatingSystem(context.Context, *flow.Progress) (string, error) {
	return system.OSName() + ", " + runtime.GOARCH, nil
}

func Permissions(context.Context, *flow.Progress) (string, error) {
	if runtime.GOOS == "linux" {
		return "running as root", nil
	}
	return "running as " + system.UserName(), nil
}

func Internet(ctx context.Context, _ *flow.Progress) (string, error) {
	if err := system.Reachable(ctx, "https://registry-1.docker.io/v2/"); err != nil {
		return "", fmt.Errorf("can't reach Docker Hub: %w", err)
	}
	return "Docker Hub reachable", nil
}

// DiskSpace checks that the filesystem holding path has room to install.
func DiskSpace(path func() string) flow.Func {
	return func(context.Context, *flow.Progress) (string, error) {
		free, err := system.FreeSpace(path())
		switch {
		case err != nil:
			return "", err
		case free < MinFreeSpace:
			return "", fmt.Errorf("only %s free, at least %s is needed", ui.Bytes(free), ui.Bytes(MinFreeSpace))
		}
		return ui.Bytes(free) + " free", nil
	}
}
