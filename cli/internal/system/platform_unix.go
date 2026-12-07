//go:build !windows

package system

import (
	"os"
	"os/exec"
	"runtime"
	"syscall"

	"golang.org/x/sys/unix"
)

func freeSpace(path string) (int64, error) {
	var st unix.Statfs_t
	if err := unix.Statfs(path, &st); err != nil {
		return 0, err
	}
	return int64(uint64(st.Bavail) * uint64(st.Bsize)), nil
}

// NeedsElevation reports whether the CLI must restart through sudo: on
// Linux it installs packages and manages Docker as root.
func NeedsElevation() bool { return runtime.GOOS == "linux" && os.Geteuid() != 0 }

// Elevate replaces the process with the same command run through sudo.
func Elevate() error {
	sudo, err := exec.LookPath("sudo")
	if err != nil {
		return err
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	args := append([]string{"sudo", "--preserve-env=SHAKESPEARE_DIR,DOCKER_HOST,TERM,COLORTERM,NO_COLOR", self}, os.Args[1:]...)
	return syscall.Exec(sudo, args, os.Environ())
}

// Exec replaces the process with another program.
func Exec(path string, args ...string) error {
	return syscall.Exec(path, append([]string{path}, args...), os.Environ())
}
