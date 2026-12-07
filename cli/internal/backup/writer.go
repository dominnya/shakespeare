// Package backup reads and writes Shakespeare backups. A backup is a gzipped
// tar holding, in this order:
//
//	manifest.json   what's inside and who made it
//	env             the settings, including secrets
//	database.dump   pg_dump in custom format
//	files/<key>     every stored upload
package backup

import (
	"archive/tar"
	"compress/gzip"
	"encoding/json"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/dominnya/shakespeare/cli/internal/meter"
)

// Format is bumped when the layout changes in a way older readers can't
// follow.
const Format = 1

const (
	manifestEntry = "manifest.json"
	envEntry      = "env"
	databaseEntry = "database.dump"
	filesPrefix   = "files/"
)

type Manifest struct {
	Format      int       `json:"format"`
	CreatedAt   time.Time `json:"created_at"`
	CLIVersion  string    `json:"cli_version"`
	Image       string    `json:"image"`
	Users       int64     `json:"users"`
	Uploads     int64     `json:"uploads"`
	UploadBytes int64     `json:"upload_bytes"`
}

// Writer builds a backup. Close finishes it; Discard drops a partial one.
type Writer struct {
	path   string
	file   *os.File
	zip    *gzip.Writer
	tar    *tar.Writer
	closed bool
}

// Create starts a backup at path, readable by its owner only, with the
// manifest and settings in place.
func Create(path string, m Manifest, env []byte) (*Writer, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return nil, err
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0o600)
	if err != nil {
		return nil, err
	}
	zip, _ := gzip.NewWriterLevel(f, gzip.BestSpeed)
	w := &Writer{path: path, file: f, zip: zip, tar: tar.NewWriter(zip)}

	m.Format = Format
	manifest, _ := json.MarshalIndent(m, "", "  ")
	if err := errors.Join(w.addBytes(manifestEntry, manifest), w.addBytes(envEntry, env)); err != nil {
		w.Discard()
		return nil, err
	}
	return w, nil
}

// AddDatabase stores a database dump, reporting bytes as they're written.
func (w *Writer) AddDatabase(dump *os.File, progress func(current, total int64)) (int64, error) {
	info, err := dump.Stat()
	if err != nil {
		return 0, err
	}
	if _, err := dump.Seek(0, io.SeekStart); err != nil {
		return 0, err
	}
	size := info.Size()
	return size, w.add(databaseEntry, size, meter.NewReader(dump, func(n int64) { progress(n, size) }))
}

// AddFiles stores the regular files of a tar stream under files/. started
// runs when the stream's first entry arrives; progress gets bytes stored.
func (w *Writer) AddFiles(stream io.Reader, started func(), progress func(int64)) (files int, size int64, err error) {
	in := tar.NewReader(stream)
	for first := true; ; first = false {
		hdr, err := in.Next()
		if err == io.EOF {
			return files, size, nil
		}
		if err != nil {
			return files, size, err
		}
		if first {
			started()
		}
		if hdr.Typeflag != tar.TypeReg {
			continue
		}
		base := size
		body := meter.NewReader(in, func(n int64) { progress(base + n) })
		if err := w.add(filesPrefix+strings.TrimPrefix(hdr.Name, "./"), hdr.Size, body); err != nil {
			return files, size, err
		}
		files++
		size += hdr.Size
	}
}

// Close finishes the backup and returns its size on disk.
func (w *Writer) Close() (int64, error) {
	if err := errors.Join(w.tar.Close(), w.zip.Close(), w.file.Sync()); err != nil {
		return 0, err
	}
	info, err := w.file.Stat()
	if err != nil {
		return 0, err
	}
	w.closed = true
	return info.Size(), w.file.Close()
}

// Discard removes an unfinished backup. It does nothing after Close.
func (w *Writer) Discard() {
	if w.closed {
		return
	}
	w.file.Close()
	os.Remove(w.path)
}

func (w *Writer) add(name string, size int64, body io.Reader) error {
	hdr := &tar.Header{Name: name, Size: size, Mode: 0o600, ModTime: time.Now(), Typeflag: tar.TypeReg}
	if err := w.tar.WriteHeader(hdr); err != nil {
		return err
	}
	_, err := io.Copy(w.tar, body)
	return err
}

func (w *Writer) addBytes(name string, data []byte) error {
	return w.add(name, int64(len(data)), strings.NewReader(string(data)))
}
