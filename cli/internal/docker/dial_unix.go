//go:build !windows

package docker

import (
	"context"
	"net"
)

const defaultHost = "unix:///var/run/docker.sock"

func dialPipe(string) func(context.Context) (net.Conn, error) {
	return func(context.Context) (net.Conn, error) { return nil, errUnsupportedHost }
}
