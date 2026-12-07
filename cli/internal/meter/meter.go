// Package meter counts bytes as they stream through a reader.
package meter

import "io"

// Reader reports the running total of bytes read through it.
type Reader struct {
	source io.Reader
	total  int64
	report func(total int64)
}

// NewReader wraps r; report, when set, receives the total after every read.
func NewReader(r io.Reader, report func(total int64)) *Reader {
	return &Reader{source: r, report: report}
}

func (m *Reader) Read(p []byte) (int, error) {
	n, err := m.source.Read(p)
	if n > 0 {
		m.total += int64(n)
		if m.report != nil {
			m.report(m.total)
		}
	}
	return n, err
}

// Total is the number of bytes read so far.
func (m *Reader) Total() int64 { return m.total }
