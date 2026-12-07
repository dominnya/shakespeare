package docker

// Container is one entry of `docker compose ps`.
type Container struct {
	ID         string `json:"ID"`
	Service    string `json:"Service"`
	State      string `json:"State"`
	Health     string `json:"Health"`
	Status     string `json:"Status"`
	Image      string `json:"Image"`
	RunningFor string `json:"RunningFor"`
}

// Stage is how far a container is on its way to healthy.
type Stage struct {
	Fraction float64
	Label    string
}

func (s Stage) Ready() bool { return s.Fraction >= 1 }

// Stage maps the container's lifecycle onto a progress bar.
func (c Container) Stage() Stage {
	switch {
	case c.Healthy():
		return Stage{1, "healthy"}
	case c.State == "running" && c.Health == "starting":
		return Stage{0.75, "checking health"}
	case c.State == "running":
		return Stage{0.6, c.Health}
	case c.State == "restarting":
		return Stage{0.4, "restarting"}
	case c.State == "created":
		return Stage{0.25, "created"}
	case c.Stopped():
		return Stage{0, c.Status}
	}
	return Stage{0.1, c.State}
}

// Healthy means running and passing its health check, if it has one.
func (c Container) Healthy() bool {
	return c.State == "running" && (c.Health == "healthy" || c.Health == "")
}

func (c Container) Stopped() bool { return c.State == "exited" || c.State == "dead" }
