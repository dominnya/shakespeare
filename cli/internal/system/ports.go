package system

import (
	"fmt"
	"net"
	"time"
)

// PortFree reports whether nothing listens on a TCP port. Binding alone
// isn't proof: Windows lets a second socket bind a port that's in use.
func PortFree(port int) bool {
	if conn, err := net.DialTimeout("tcp", fmt.Sprintf("127.0.0.1:%d", port), 500*time.Millisecond); err == nil {
		conn.Close()
		return false
	}
	l, err := net.Listen("tcp", fmt.Sprintf(":%d", port))
	if err != nil {
		return false
	}
	l.Close()
	return true
}

// FirstFreePort returns the first free port from start on, or start when
// none of the next hundred are free.
func FirstFreePort(start int) int {
	for port := start; port < start+100; port++ {
		if PortFree(port) {
			return port
		}
	}
	return start
}
