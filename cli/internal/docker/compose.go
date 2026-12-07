package docker

import (
	"bufio"
	"context"
	"encoding/json"
	"io"
	"os/exec"
	"strings"
	"time"
)

// Compose runs docker compose for one project.
type Compose struct {
	Dir     string
	File    string
	Project string
}

// Command builds a docker compose command for the project.
func (c *Compose) Command(ctx context.Context, args ...string) *exec.Cmd {
	global := []string{
		"compose",
		"--project-name", c.Project,
		"--project-directory", c.Dir,
		"--file", c.File,
		"--ansi", "never",
		"--progress", "plain",
	}
	return exec.CommandContext(ctx, "docker", append(global, args...)...)
}

// Run runs a compose command, streaming its output to log.
func (c *Compose) Run(ctx context.Context, log io.Writer, args ...string) error {
	return Stream(c.Command(ctx, args...), log)
}

// Output runs a compose command and returns its stdout.
func (c *Compose) Output(ctx context.Context, args ...string) (string, error) {
	return Output(c.Command(ctx, args...))
}

// Exec runs a command in a running service's container.
func (c *Compose) Exec(ctx context.Context, service string, stdin io.Reader, stdout, stderr io.Writer, args ...string) error {
	cmd := c.Command(ctx, append([]string{"exec", "-T", service}, args...)...)
	cmd.Stdin, cmd.Stdout = stdin, stdout
	return run(cmd, stderr)
}

// PS returns the project's containers by service.
func (c *Compose) PS(ctx context.Context) (map[string]Container, error) {
	out, err := c.Output(ctx, "ps", "--all", "--format", "json")
	if err != nil {
		return nil, err
	}
	list, err := parseContainers(out)
	if err != nil {
		return nil, err
	}
	byService := make(map[string]Container, len(list))
	for _, ct := range list {
		byService[ct.Service] = ct
	}
	return byService, nil
}

// Older Compose prints a JSON array, newer one object per line.
func parseContainers(out string) ([]Container, error) {
	out = strings.TrimSpace(out)
	var list []Container
	if strings.HasPrefix(out, "[") {
		return list, json.Unmarshal([]byte(out), &list)
	}
	for line := range strings.Lines(out) {
		var ct Container
		if strings.TrimSpace(line) == "" {
			continue
		}
		if err := json.Unmarshal([]byte(line), &ct); err != nil {
			return nil, err
		}
		list = append(list, ct)
	}
	return list, nil
}

// FollowLogs streams lines logged after since until ctx ends or the
// containers go away. Lines arrive as "app-1  | text".
func (c *Compose) FollowLogs(ctx context.Context, since time.Time, fn func(service, line string)) {
	cmd := c.Command(ctx, "logs", "--follow", "--no-color", "--since", since.UTC().Format(time.RFC3339))
	out, err := cmd.StdoutPipe()
	if err != nil {
		return
	}
	cmd.Stderr = cmd.Stdout
	if cmd.Start() != nil {
		return
	}
	defer cmd.Wait()

	s := bufio.NewScanner(out)
	s.Buffer(make([]byte, 64*1024), 1024*1024)
	for s.Scan() {
		prefix, text, ok := strings.Cut(s.Text(), " | ")
		if !ok {
			fn("docker", s.Text())
			continue
		}
		service := strings.TrimSpace(prefix)
		if i := strings.LastIndex(service, "-"); i > 0 {
			service = service[:i]
		}
		fn(service, text)
	}
}
