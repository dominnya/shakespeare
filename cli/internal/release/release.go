// Package release finds published versions on GitHub and replaces the
// running binary with a newer one.
package release

import (
	"bufio"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"

	"github.com/dominnya/shakespeare/cli/internal/system"
)

const Repo = "dominnya/shakespeare"

var ErrNoRelease = errors.New("no published release yet")

type Release struct {
	Tag    string  `json:"tag_name"`
	Assets []Asset `json:"assets"`
}

type Asset struct {
	Name string `json:"name"`
	URL  string `json:"browser_download_url"`
	Size int64  `json:"size"`
}

func (r *Release) Version() string { return strings.TrimPrefix(r.Tag, "v") }

func (r *Release) Asset(name string) *Asset {
	for i := range r.Assets {
		if r.Assets[i].Name == name {
			return &r.Assets[i]
		}
	}
	return nil
}

// Latest returns the newest published release.
func Latest(ctx context.Context) (*Release, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "https://api.github.com/repos/"+Repo+"/releases/latest", nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode == http.StatusNotFound {
		return nil, ErrNoRelease
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("GitHub: %s", res.Status)
	}
	var r Release
	return &r, json.NewDecoder(res.Body).Decode(&r)
}

// AssetName is the release file for this platform.
func AssetName() string {
	name := fmt.Sprintf("shakespeare_%s_%s", runtime.GOOS, runtime.GOARCH)
	if runtime.GOOS == "windows" {
		name += ".exe"
	}
	return name
}

// Newer reports whether version a is newer than b. Development builds are
// never newer.
func Newer(a, b string) bool {
	pa, pb := parse(a), parse(b)
	if pa == nil {
		return false
	}
	if pb == nil {
		return true
	}
	for i := range 3 {
		if pa[i] != pb[i] {
			return pa[i] > pb[i]
		}
	}
	return false
}

func parse(v string) []int {
	v, _, _ = strings.Cut(strings.TrimPrefix(v, "v"), "-")
	parts := strings.Split(v, ".")
	if len(parts) != 3 {
		return nil
	}
	out := make([]int, 3)
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil {
			return nil
		}
		out[i] = n
	}
	return out
}

// Checksums fetches the release's checksums.txt.
func Checksums(ctx context.Context, r *Release) (map[string]string, error) {
	a := r.Asset("checksums.txt")
	if a == nil {
		return nil, errors.New("release has no checksums.txt")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, a.URL, nil)
	if err != nil {
		return nil, err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	sums := map[string]string{}
	s := bufio.NewScanner(res.Body)
	for s.Scan() {
		if f := strings.Fields(s.Text()); len(f) == 2 {
			sums[strings.TrimPrefix(f[1], "*")] = f[0]
		}
	}
	return sums, s.Err()
}

// Download fetches this platform's binary next to the running one and checks
// it against the release checksums. It returns the downloaded file's path.
func Download(ctx context.Context, r *Release, progress func(current, total int64)) (string, error) {
	name := AssetName()
	a := r.Asset(name)
	if a == nil {
		return "", fmt.Errorf("release %s has no build for %s/%s", r.Tag, runtime.GOOS, runtime.GOARCH)
	}
	sums, err := Checksums(ctx, r)
	if err != nil {
		return "", err
	}
	self, err := Self()
	if err != nil {
		return "", err
	}
	dst := filepath.Join(filepath.Dir(self), "."+filepath.Base(self)+".new")
	sum, err := system.Download(ctx, a.URL, dst, progress)
	if err != nil {
		os.Remove(dst)
		return "", err
	}
	if sums[name] != sum {
		os.Remove(dst)
		return "", fmt.Errorf("checksum mismatch for %s", name)
	}
	return dst, os.Chmod(dst, 0o755)
}

// Self is the resolved path of the running binary.
func Self() (string, error) {
	self, err := os.Executable()
	if err != nil {
		return "", err
	}
	return filepath.EvalSymlinks(self)
}

// Replace swaps the running binary for the downloaded one.
func Replace(downloaded string) (string, error) {
	self, err := Self()
	if err != nil {
		return "", err
	}
	if runtime.GOOS == "windows" {
		old := self + ".old"
		os.Remove(old)
		if err := os.Rename(self, old); err != nil {
			return "", err
		}
	}
	return self, os.Rename(downloaded, self)
}
