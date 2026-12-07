package docker

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
)

// PullProgress sums up a pull across all of an image's layers.
type PullProgress struct {
	Fraction   float64
	Current    int64
	Total      int64
	Layers     int
	LayersDone int
}

// Pull downloads an image, calling progress on every update. Status messages
// that aren't layer progress, like the final digest, go to log.
func (e *Engine) Pull(ctx context.Context, ref string, progress func(PullProgress), log func(string)) error {
	name, tag := SplitRef(ref)
	res, err := e.request(ctx, http.MethodPost, "/images/create", url.Values{"fromImage": {name}, "tag": {tag}})
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return apiError(res)
	}

	layers := newLayers()
	dec := json.NewDecoder(res.Body)
	for {
		var m pullMessage
		switch err := dec.Decode(&m); {
		case err == io.EOF:
			return nil
		case err != nil:
			return err
		case m.Error != "":
			return errors.New(m.Error)
		}
		if layers.apply(m) {
			progress(layers.summary())
		} else if m.Status != "" {
			log(m.Status)
		}
	}
}

func apiError(res *http.Response) error {
	var body struct{ Message, Error string }
	data, _ := io.ReadAll(io.LimitReader(res.Body, 4096))
	if json.Unmarshal(data, &body) == nil && body.Message+body.Error != "" {
		return errors.New(body.Message + body.Error)
	}
	return fmt.Errorf("pull failed: %s", res.Status)
}

type pullMessage struct {
	Status   string `json:"status"`
	ID       string `json:"id"`
	Progress struct {
		Current int64 `json:"current"`
		Total   int64 `json:"total"`
	} `json:"progressDetail"`
	Error string `json:"error"`
}

// A layer moves through these phases; downloading counts for 75% of its
// bar and extracting for the rest.
type phase int

const (
	waiting phase = iota
	downloading
	downloaded
	extracting
	complete
)

var phases = map[string]phase{
	"Pulling fs layer":   waiting,
	"Waiting":            waiting,
	"Downloading":        downloading,
	"Verifying Checksum": downloaded,
	"Download complete":  downloaded,
	"Extracting":         extracting,
	"Pull complete":      complete,
	"Already exists":     complete,
}

type layer struct {
	phase                phase
	current, size        int64 // downloaded bytes
	unpacked, unpackSize int64 // extracted bytes
}

func (l *layer) fraction() float64 {
	switch l.phase {
	case downloading:
		return 0.75 * ratio(l.current, l.size)
	case downloaded:
		return 0.75
	case extracting:
		return 0.75 + 0.25*ratio(l.unpacked, l.unpackSize)
	case complete:
		return 1
	}
	return 0
}

type layers struct {
	byID  map[string]*layer
	order []string
}

func newLayers() *layers { return &layers{byID: map[string]*layer{}} }

// apply folds a message in and reports whether it was layer progress.
func (ls *layers) apply(m pullMessage) bool {
	p, ok := phases[m.Status]
	if !ok || m.ID == "" {
		return false
	}
	l := ls.byID[m.ID]
	if l == nil {
		l = &layer{}
		ls.byID[m.ID] = l
		ls.order = append(ls.order, m.ID)
	}
	l.phase = max(l.phase, p)
	switch p {
	case downloading:
		l.current, l.size = m.Progress.Current, max(l.size, m.Progress.Total)
	case downloaded, complete:
		l.current = l.size
	case extracting:
		l.unpacked, l.unpackSize = m.Progress.Current, m.Progress.Total
	}
	return true
}

// summary weights layers by size; layers whose size isn't known yet count
// as average ones.
func (ls *layers) summary() PullProgress {
	var known, sized int64
	for _, l := range ls.byID {
		if l.size > 0 {
			known += l.size
			sized++
		}
	}
	average := max(1, known/max(sized, 1))

	p := PullProgress{Layers: len(ls.order)}
	var weighted, weights float64
	for _, id := range ls.order {
		l := ls.byID[id]
		weight := float64(cmpOr(l.size, average))
		weighted += l.fraction() * weight
		weights += weight
		p.Current += l.current
		p.Total += l.size
		if l.phase == complete {
			p.LayersDone++
		}
	}
	if weights > 0 {
		p.Fraction = weighted / weights
	}
	return p
}

// SplitRef separates an image reference into name and tag.
func SplitRef(ref string) (name, tag string) {
	if i := strings.LastIndex(ref, ":"); i > strings.LastIndex(ref, "/") {
		return ref[:i], ref[i+1:]
	}
	return ref, "latest"
}

func ratio(current, total int64) float64 {
	if total <= 0 {
		return 0
	}
	return float64(current) / float64(total)
}

func cmpOr(v, fallback int64) int64 {
	if v > 0 {
		return v
	}
	return fallback
}
