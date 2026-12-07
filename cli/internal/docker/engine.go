// Package docker wraps the docker CLI, the Compose plugin and the parts of
// the Engine API that stream progress.
package docker

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"time"
)

// Engine talks to the Docker Engine API directly. The CLI covers most needs;
// the API is used where its streaming progress is wanted.
type Engine struct {
	client *http.Client
}

var errUnsupportedHost = errors.New("unsupported docker host")

// Connect reaches the daemon the docker CLI would use: DOCKER_HOST, then the
// current context, then the platform's default socket.
func Connect(ctx context.Context) (*Engine, error) {
	dial, err := dialer(host(ctx))
	if err != nil {
		return nil, err
	}
	e := &Engine{client: &http.Client{Transport: &http.Transport{
		DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) { return dial(ctx) },
	}}}

	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	res, err := e.request(ctx, http.MethodGet, "/_ping", nil)
	if err != nil {
		return nil, err
	}
	return e, res.Body.Close()
}

func host(ctx context.Context) string {
	if h := os.Getenv("DOCKER_HOST"); h != "" {
		return h
	}
	out, err := exec.CommandContext(ctx, "docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}").Output()
	if h := strings.TrimSpace(string(out)); err == nil && h != "" {
		return h
	}
	return defaultHost
}

type dialFunc func(context.Context) (net.Conn, error)

func dialer(host string) (dialFunc, error) {
	scheme, addr, _ := strings.Cut(host, "://")
	switch {
	case scheme == "unix":
		return netDial("unix", addr), nil
	case scheme == "npipe":
		return dialPipe(strings.ReplaceAll(addr, "/", `\`)), nil
	case scheme == "tcp" && os.Getenv("DOCKER_TLS_VERIFY") == "":
		return netDial("tcp", addr), nil
	}
	return nil, errUnsupportedHost
}

func netDial(network, addr string) dialFunc {
	return func(ctx context.Context) (net.Conn, error) {
		var d net.Dialer
		return d.DialContext(ctx, network, addr)
	}
}

func (e *Engine) request(ctx context.Context, method, path string, query url.Values) (*http.Response, error) {
	u := url.URL{Scheme: "http", Host: "docker", Path: path, RawQuery: query.Encode()}
	req, err := http.NewRequestWithContext(ctx, method, u.String(), nil)
	if err != nil {
		return nil, err
	}
	return e.client.Do(req)
}

// ImageExists reports whether an image is available locally.
func (e *Engine) ImageExists(ctx context.Context, ref string) bool {
	res, err := e.request(ctx, http.MethodGet, "/images/"+ref+"/json", nil)
	if err != nil {
		return false
	}
	res.Body.Close()
	return res.StatusCode == http.StatusOK
}
