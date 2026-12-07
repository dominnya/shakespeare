package backup

import (
	"archive/tar"
	"bytes"
	"io"
	"maps"
	"os"
	"path/filepath"
	"testing"
)

// tarOf builds a tar stream like `tar -c -C /work .` makes.
func tarOf(t *testing.T, files map[string]string) io.Reader {
	t.Helper()
	var buf bytes.Buffer
	w := tar.NewWriter(&buf)
	w.WriteHeader(&tar.Header{Name: "./", Typeflag: tar.TypeDir, Mode: 0o755})
	for name, body := range files {
		w.WriteHeader(&tar.Header{Name: "./" + name, Size: int64(len(body)), Mode: 0o644, Typeflag: tar.TypeReg})
		w.Write([]byte(body))
	}
	w.Close()
	return &buf
}

func untar(t *testing.T, r io.Reader) map[string]string {
	t.Helper()
	files := map[string]string{}
	in := tar.NewReader(r)
	for {
		hdr, err := in.Next()
		if err == io.EOF {
			return files
		}
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(in)
		files[hdr.Name] = string(body)
	}
}

func TestRoundTrip(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "backups", "test.tar.gz")
	dump := filepath.Join(dir, "db.dump")
	os.WriteFile(dump, []byte("PGDMP database"), 0o600)
	files := map[string]string{"abcd.png": "picture", "efgh.txt": "hello"}

	w, err := Create(path, Manifest{Users: 2, Uploads: 2}, []byte("SECRET=x\n"))
	if err != nil {
		t.Fatal(err)
	}
	f, _ := os.Open(dump)
	defer f.Close()
	if _, err := w.AddDatabase(f, func(int64, int64) {}); err != nil {
		t.Fatal(err)
	}
	started := false
	count, _, err := w.AddFiles(tarOf(t, files), func() { started = true }, func(int64) {})
	if err != nil || count != 2 || !started {
		t.Fatalf("AddFiles = %d, %v, started %v", count, err, started)
	}
	if _, err := w.Close(); err != nil {
		t.Fatal(err)
	}
	w.Discard() // must not remove a finished backup

	r, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	if r.Manifest.Format != Format || r.Manifest.Users != 2 {
		t.Errorf("manifest = %+v", r.Manifest)
	}
	if env, err := r.Env(); err != nil || string(env) != "SECRET=x\n" {
		t.Errorf("env = %q, %v", env, err)
	}
	var db bytes.Buffer
	if _, err := r.Database(&db, func(int64, int64) {}); err != nil || db.String() != "PGDMP database" {
		t.Errorf("database = %q, %v", db.String(), err)
	}
	var stream bytes.Buffer
	if n, err := r.Files(&stream, func(float64, int) {}); err != nil || n != 2 {
		t.Fatalf("Files = %d, %v", n, err)
	}
	if got := untar(t, &stream); !maps.Equal(got, files) {
		t.Errorf("files = %v, want %v", got, files)
	}
}

func TestOpenRejectsOtherFiles(t *testing.T) {
	path := filepath.Join(t.TempDir(), "not-a-backup.tar.gz")
	os.WriteFile(path, []byte("hello"), 0o600)
	if _, err := Open(path); err == nil {
		t.Fatal("expected an error")
	}
}

func TestParseLog(t *testing.T) {
	stats, msg := ParseLog(`{"level":"notice","msg":"","stats":{"bytes":50,"totalBytes":100,"transfers":1,"totalTransfers":2}}`)
	if stats == nil || stats.Fraction() != 0.5 || msg != "" {
		t.Errorf("stats = %+v, msg = %q", stats, msg)
	}
	if stats, msg := ParseLog(`{"level":"notice","msg":"Config file \"/config/rclone/rclone.conf\" not found - using defaults"}`); stats != nil || msg != "" {
		t.Errorf("noise not dropped: %+v %q", stats, msg)
	}
	if _, msg := ParseLog("plain text"); msg != "plain text" {
		t.Errorf("msg = %q", msg)
	}
}
