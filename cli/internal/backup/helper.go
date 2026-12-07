package backup

import (
	"context"
	"encoding/json"
	"os"
	"os/exec"
	"strings"

	"github.com/dominnya/shakespeare/cli/internal/docker"
)

// Image runs rclone next to the stack to move objects in and out of storage,
// so storage needs no published port.
const Image = "rclone/rclone:1.76.0"

const rcloneFlags = "--use-json-log --stats 500ms --stats-log-level NOTICE --log-level NOTICE"

// Helper runs throwaway rclone containers on a stack's network.
type Helper struct {
	Network string
	Secret  string // storage secret, passed through the environment
	Bucket  string
}

// Export copies the bucket inside the container and streams it out as a tar
// on stdout. rclone's JSON log comes on stderr.
func (h Helper) Export(ctx context.Context) *exec.Cmd {
	return h.command(ctx,
		"mkdir -p /work",
		"rclone copy store:"+h.Bucket+" /work "+rcloneFlags+" >&2",
		"tar -c -C /work .",
	)
}

// Import reads a tar of objects on stdin and mirrors it into the bucket,
// deleting objects the tar doesn't have.
func (h Helper) Import(ctx context.Context) *exec.Cmd {
	return h.command(ctx,
		"mkdir -p /work",
		"tar -x -C /work",
		"rclone mkdir store:"+h.Bucket+" "+rcloneFlags,
		"rclone sync /work store:"+h.Bucket+" "+rcloneFlags,
	)
}

func (h Helper) command(ctx context.Context, script ...string) *exec.Cmd {
	cmd := docker.Command(ctx, "run", "--rm", "-i", "--network", h.Network,
		"-e", "RCLONE_CONFIG_STORE_TYPE=s3",
		"-e", "RCLONE_CONFIG_STORE_PROVIDER=Other",
		"-e", "RCLONE_CONFIG_STORE_ENDPOINT=http://storage:9000",
		"-e", "RCLONE_CONFIG_STORE_ACCESS_KEY_ID=shakespeare",
		"-e", "RCLONE_CONFIG_STORE_SECRET_ACCESS_KEY",
		"-e", "RCLONE_CONFIG_STORE_FORCE_PATH_STYLE=true",
		"--entrypoint", "sh", Image, "-c", strings.Join(script, " && "))
	cmd.Env = append(os.Environ(), "RCLONE_CONFIG_STORE_SECRET_ACCESS_KEY="+h.Secret)
	return cmd
}

// Stats is rclone's running tally of a transfer.
type Stats struct {
	Bytes          int64 `json:"bytes"`
	TotalBytes     int64 `json:"totalBytes"`
	Transfers      int64 `json:"transfers"`
	TotalTransfers int64 `json:"totalTransfers"`
	Checks         int64 `json:"checks"`
	Deletes        int64 `json:"deletes"`
}

// Fraction is how much of the transfer is done, or -1 before rclone knows.
func (s Stats) Fraction() float64 {
	if s.TotalBytes <= 0 {
		return -1
	}
	return float64(s.Bytes) / float64(s.TotalBytes)
}

// ParseLog reads one line of rclone's JSON log: either a stats update or a
// message worth showing. Both are empty for noise.
func ParseLog(line string) (stats *Stats, message string) {
	var entry struct {
		Msg   string `json:"msg"`
		Stats *Stats `json:"stats"`
	}
	if json.Unmarshal([]byte(line), &entry) != nil {
		return nil, line
	}
	if entry.Stats != nil || strings.Contains(entry.Msg, "not found - using defaults") {
		return entry.Stats, ""
	}
	return nil, strings.TrimSpace(entry.Msg)
}
