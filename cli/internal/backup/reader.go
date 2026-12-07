package backup

import (
	"archive/tar"
	"compress/gzip"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"strings"

	"github.com/dominnya/shakespeare/cli/internal/meter"
)

// Reader reads a backup front to back: Env, then Database, then Files.
type Reader struct {
	Manifest Manifest

	file *os.File
	size int64
	read *meter.Reader // compressed bytes consumed, for progress
	tar  *tar.Reader
}

// Open opens a backup and reads its manifest.
func Open(path string) (*Reader, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	r, err := open(f)
	if err != nil {
		f.Close()
		return nil, fmt.Errorf("%s isn't a Shakespeare backup: %w", path, err)
	}
	return r, nil
}

func open(f *os.File) (*Reader, error) {
	info, err := f.Stat()
	if err != nil {
		return nil, err
	}
	read := meter.NewReader(f, nil)
	zip, err := gzip.NewReader(read)
	if err != nil {
		return nil, err
	}
	r := &Reader{file: f, size: info.Size(), read: read, tar: tar.NewReader(zip)}

	body, _, err := r.next(manifestEntry)
	if err != nil {
		return nil, err
	}
	if err := json.NewDecoder(body).Decode(&r.Manifest); err != nil {
		return nil, err
	}
	if r.Manifest.Format != Format {
		return nil, fmt.Errorf("format %d isn't supported by this version", r.Manifest.Format)
	}
	return r, nil
}

// Env returns the settings saved with the backup.
func (r *Reader) Env() ([]byte, error) {
	body, _, err := r.next(envEntry)
	if err != nil {
		return nil, err
	}
	return io.ReadAll(body)
}

// Database copies the dump to dst, reporting bytes as they're copied.
func (r *Reader) Database(dst io.Writer, progress func(current, total int64)) (int64, error) {
	body, size, err := r.next(databaseEntry)
	if err != nil {
		return 0, err
	}
	_, err = io.Copy(dst, meter.NewReader(body, func(n int64) { progress(n, size) }))
	return size, err
}

// Files writes the stored uploads to dst as a tar stream named by object
// key. progress gets the share of the backup read so far and the file count.
func (r *Reader) Files(dst io.Writer, progress func(fraction float64, files int)) (int, error) {
	out := tar.NewWriter(dst)
	start := r.read.Total()
	files := 0
	for {
		hdr, err := r.tar.Next()
		if err == io.EOF {
			return files, out.Close()
		}
		if err != nil {
			return files, err
		}
		key, ok := strings.CutPrefix(hdr.Name, filesPrefix)
		if !ok || hdr.Typeflag != tar.TypeReg {
			continue
		}
		if err := out.WriteHeader(&tar.Header{Name: key, Size: hdr.Size, Mode: 0o644, ModTime: hdr.ModTime, Typeflag: tar.TypeReg}); err != nil {
			return files, err
		}
		if _, err := io.Copy(out, r.tar); err != nil {
			return files, err
		}
		files++
		progress(float64(r.read.Total()-start)/float64(max(r.size-start, 1)), files)
	}
}

func (r *Reader) Close() error { return r.file.Close() }

// next moves to the entry that must come next.
func (r *Reader) next(name string) (io.Reader, int64, error) {
	hdr, err := r.tar.Next()
	if err != nil || hdr.Name != name {
		return nil, 0, fmt.Errorf("expected %s in the backup", name)
	}
	return r.tar, hdr.Size, nil
}
