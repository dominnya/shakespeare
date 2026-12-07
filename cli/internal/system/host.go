// Package system answers questions about the machine the CLI runs on.
package system

import (
	"bufio"
	"context"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"runtime"
	"strings"
	"time"
)

// OSName is a readable name for the operating system, e.g. "Ubuntu 24.04.1 LTS".
func OSName() string {
	switch runtime.GOOS {
	case "linux":
		return linuxName()
	case "darwin":
		if out, err := exec.Command("sw_vers", "-productVersion").Output(); err == nil {
			return "macOS " + strings.TrimSpace(string(out))
		}
		return "macOS"
	case "windows":
		return "Windows"
	}
	return runtime.GOOS
}

func linuxName() string {
	f, err := os.Open("/etc/os-release")
	if err != nil {
		return "Linux"
	}
	defer f.Close()
	for s := bufio.NewScanner(f); s.Scan(); {
		if name, ok := strings.CutPrefix(s.Text(), "PRETTY_NAME="); ok {
			return strings.Trim(name, `"`)
		}
	}
	return "Linux"
}

// UserName is who the CLI runs as.
func UserName() string {
	if u, err := user.Current(); err == nil {
		return u.Username
	}
	return "unknown"
}

// HasSystemd reports whether systemd manages services here.
func HasSystemd() bool {
	_, err := os.Stat("/run/systemd/system")
	return err == nil
}

// LocalIP is the address of the interface used for outgoing traffic, which
// on most servers is the public one.
func LocalIP() string {
	conn, err := net.DialTimeout("udp", "1.1.1.1:80", 2*time.Second)
	if err != nil {
		return "localhost"
	}
	defer conn.Close()
	return conn.LocalAddr().(*net.UDPAddr).IP.String()
}

// Reachable checks that an HTTPS endpoint answers at all.
func Reachable(ctx context.Context, url string) error {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	return res.Body.Close()
}

// UserHome is the home of the user who started the CLI, also through sudo.
func UserHome() string {
	if name := os.Getenv("SUDO_USER"); name != "" {
		if u, err := user.Lookup(name); err == nil {
			return u.HomeDir
		}
	}
	home, _ := os.UserHomeDir()
	return home
}

// FreeSpace is the space available to the filesystem holding path, or its
// closest existing parent.
func FreeSpace(path string) (int64, error) {
	for {
		if _, err := os.Stat(path); err == nil {
			return freeSpace(path)
		}
		parent := filepath.Dir(path)
		if parent == path {
			return freeSpace(path)
		}
		path = parent
	}
}
