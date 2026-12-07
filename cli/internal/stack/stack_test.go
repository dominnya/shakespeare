package stack

import (
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

func TestPlan(t *testing.T) {
	images, services := Plan("example/app:1.2.3")
	if want := []string{"postgres:18-alpine", "rustfs/rustfs:1.0.7", "example/app:1.2.3"}; !slices.Equal(images, want) {
		t.Errorf("images = %v, want %v", images, want)
	}
	if want := []string{"postgres", "storage", "app"}; !slices.Equal(services, want) {
		t.Errorf("services = %v, want %v", services, want)
	}
}

func TestImageFor(t *testing.T) {
	for version, want := range map[string]string{"dev": Repository + ":latest", "1.4.0": Repository + ":1.4.0"} {
		if got := ImageFor(version); got != want {
			t.Errorf("ImageFor(%q) = %s, want %s", version, got, want)
		}
	}
}

func TestEnvKeepsCommentsAndOrder(t *testing.T) {
	e := ParseEnv([]byte("# comment\nA=1\n\nB=\"two\"\n"))
	if e.Get("B") != "two" {
		t.Errorf("B = %q", e.Get("B"))
	}
	e.Set("A", "3")
	e.Set("C", "4")
	if got, want := string(e.Bytes()), "# comment\nA=3\n\nB=\"two\"\nC=4\n"; got != want {
		t.Errorf("env = %q, want %q", got, want)
	}
}

func TestSecretsAreKept(t *testing.T) {
	s, err := New(filepath.Join(t.TempDir(), "stack"))
	if err != nil {
		t.Fatal(err)
	}
	if !s.EnsureSecrets() {
		t.Fatal("expected new secrets")
	}
	first := s.Env.Get("POSTGRES_PASSWORD")
	if len(first) != 48 || len(s.Env.Get("BETTER_AUTH_SECRET")) != 43 || s.Env.Get("S3_SECRET_ACCESS_KEY") == "" {
		t.Fatalf("secrets not filled: %q", s.Env.Bytes())
	}
	if s.EnsureSecrets() || s.Env.Get("POSTGRES_PASSWORD") != first {
		t.Fatal("existing secrets must not change")
	}
}

func TestApplyRendersComposeAndMeta(t *testing.T) {
	s, err := New(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Apply("example/app:9", true, "1.0.0"); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(s.ComposePath())
	if !strings.Contains(string(data), `image: "example/app:9"`) || strings.Contains(string(data), imagePlaceholder) {
		t.Errorf("compose not rendered:\n%s", data)
	}
	reopened, err := Open(s.Dir)
	if err != nil || reopened.Meta.Image != "example/app:9" || !reopened.Meta.CustomImage {
		t.Errorf("meta not saved: %+v, %v", reopened, err)
	}
}
