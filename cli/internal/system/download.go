package system

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"

	"github.com/dominnya/shakespeare/cli/internal/meter"
)

// Download saves url to dst, reporting bytes as they arrive, and returns
// the SHA-256 of what it saved.
func Download(ctx context.Context, url, dst string, progress func(current, total int64)) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return "", err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download %s: %s", url, res.Status)
	}

	if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
		return "", err
	}
	f, err := os.Create(dst)
	if err != nil {
		return "", err
	}
	defer f.Close()

	hash := sha256.New()
	body := meter.NewReader(res.Body, func(n int64) { progress(n, res.ContentLength) })
	if _, err := io.Copy(io.MultiWriter(f, hash), body); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), f.Close()
}
