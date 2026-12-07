package stack

import (
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"os"
	"path/filepath"
	"strings"
)

// Env is a .env file that keeps its comments and order when edited.
type Env struct {
	path  string
	lines []string
}

const envTemplate = `# Shakespeare settings. Apply changes with: shakespeare restart

# Address people use to open Shakespeare, e.g. https://share.example.com
BETTER_AUTH_URL=
# Port Shakespeare listens on
PORT=3000
# Largest allowed upload in bytes (request bodies are capped at 128 MiB)
MAX_UPLOAD_SIZE=104857600
# Reverse proxies allowed to report the client address (IPs or CIDRs, comma-separated)
TRUSTED_PROXIES=

# Generated secrets. Keep them private and don't change them once installed.
BETTER_AUTH_SECRET=
POSTGRES_PASSWORD=
S3_SECRET_ACCESS_KEY=
`

// LoadEnv reads a .env file, or starts from the template when there's none.
func LoadEnv(path string) (*Env, error) {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		data = []byte(envTemplate)
	} else if err != nil {
		return nil, err
	}
	e := ParseEnv(data)
	e.path = path
	return e, nil
}

// ParseEnv reads env content from memory, e.g. from a backup.
func ParseEnv(data []byte) *Env {
	return &Env{lines: strings.Split(strings.TrimRight(string(data), "\n"), "\n")}
}

func (e *Env) Get(key string) string {
	if i := e.find(key); i >= 0 {
		_, value, _ := strings.Cut(e.lines[i], "=")
		return strings.Trim(strings.TrimSpace(value), `"'`)
	}
	return ""
}

func (e *Env) Set(key, value string) {
	if i := e.find(key); i >= 0 {
		e.lines[i] = key + "=" + value
		return
	}
	e.lines = append(e.lines, key+"="+value)
}

func (e *Env) find(key string) int {
	for i, line := range e.lines {
		if k, _, ok := strings.Cut(line, "="); ok && strings.TrimSpace(k) == key {
			return i
		}
	}
	return -1
}

func (e *Env) Bytes() []byte { return []byte(strings.Join(e.lines, "\n") + "\n") }

// Save writes the file readable by its owner only, as it holds secrets.
func (e *Env) Save() error {
	if err := os.MkdirAll(filepath.Dir(e.path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(e.path, e.Bytes(), 0o600)
}

// secrets are generated once and never replaced: the database and storage
// are set up with them.
var secrets = map[string]func() string{
	"BETTER_AUTH_SECRET":   func() string { return token(32, base64.RawURLEncoding.EncodeToString) },
	"POSTGRES_PASSWORD":    func() string { return token(24, hex.EncodeToString) },
	"S3_SECRET_ACCESS_KEY": func() string { return token(24, hex.EncodeToString) },
}

// EnsureSecrets fills in missing secrets and reports whether it made any.
func (s *Stack) EnsureSecrets() bool {
	created := false
	for key, generate := range secrets {
		if s.Env.Get(key) == "" {
			s.Env.Set(key, generate())
			created = true
		}
	}
	return created
}

func token(size int, encode func([]byte) string) string {
	b := make([]byte, size)
	rand.Read(b) // never fails since Go 1.24
	return encode(b)
}
