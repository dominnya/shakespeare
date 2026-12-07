package ops

import (
	"context"
	"io"
	"os"
	"path/filepath"
	"runtime"

	"github.com/dominnya/shakespeare/cli/internal/flow"
	"github.com/dominnya/shakespeare/cli/internal/release"
)

// CommandPath is where the shakespeare command is installed.
const CommandPath = "/usr/local/bin/shakespeare"

// InstallSelf copies the running binary to CommandPath so `shakespeare`
// works from anywhere afterwards.
func InstallSelf(_ context.Context, p *flow.Progress) (string, error) {
	if runtime.GOOS == "windows" {
		return "", flow.Skip("add this program to your PATH to use it anywhere")
	}
	self, err := release.Self()
	if err != nil {
		return "", flow.Warn(err.Error())
	}
	if installed, err := filepath.EvalSymlinks(CommandPath); err == nil && installed == self {
		return CommandPath, nil
	}
	if err := copyExecutable(self, CommandPath, p); err != nil {
		return "", flow.Warn("couldn't copy to " + CommandPath + ", run it from where it is")
	}
	return CommandPath, nil
}

func copyExecutable(src, dst string, p *flow.Progress) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	info, err := in.Stat()
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return err
	}

	tmp := dst + ".new"
	out, err := os.OpenFile(tmp, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o755)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, p.Reader(in, info.Size())); err != nil {
		out.Close()
		return err
	}
	if err := out.Close(); err != nil {
		return err
	}
	return os.Rename(tmp, dst)
}

// RemoveSelf deletes the installed command, if this is it.
func RemoveSelf(context.Context, *flow.Progress) (string, error) {
	self, _ := release.Self()
	if runtime.GOOS == "windows" || self != CommandPath {
		return "", flow.Skip("not installed system-wide")
	}
	return "removed " + CommandPath, os.Remove(CommandPath)
}
