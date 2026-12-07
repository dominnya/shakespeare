package docker

import "testing"

func TestSplitRef(t *testing.T) {
	cases := map[string][2]string{
		"postgres:18-alpine":         {"postgres", "18-alpine"},
		"rustfs/rustfs":              {"rustfs/rustfs", "latest"},
		"localhost:5000/app:dev":     {"localhost:5000/app", "dev"},
		"localhost:5000/app":         {"localhost:5000/app", "latest"},
		"dominnya/shakespeare:1.0.0": {"dominnya/shakespeare", "1.0.0"},
	}
	for ref, want := range cases {
		if name, tag := SplitRef(ref); name != want[0] || tag != want[1] {
			t.Errorf("SplitRef(%q) = %q, %q, want %q, %q", ref, name, tag, want[0], want[1])
		}
	}
}

func message(status, id string, current, total int64) pullMessage {
	m := pullMessage{Status: status, ID: id}
	m.Progress.Current, m.Progress.Total = current, total
	return m
}

func TestLayersWeighBySize(t *testing.T) {
	ls := newLayers()
	for _, m := range []pullMessage{
		message("Pulling from library/postgres", "18-alpine", 0, 0),
		message("Downloading", "big", 50, 100),
		message("Already exists", "small", 0, 0),
	} {
		ls.apply(m)
	}
	p := ls.summary()
	// big is halfway through downloading (0.375 of its bar) and weighs 100;
	// small is done and, with no size known, weighs the average of 100.
	if want := (0.375*100 + 1*100) / 200; p.Fraction != want {
		t.Errorf("fraction = %v, want %v", p.Fraction, want)
	}
	if p.Layers != 2 || p.LayersDone != 1 || p.Total != 100 {
		t.Errorf("summary = %+v", p)
	}
}
