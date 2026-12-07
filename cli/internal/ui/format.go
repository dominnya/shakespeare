package ui

import (
	"fmt"
	"time"
)

// Bytes formats a size with binary units: "512 B", "12.4 MB".
func Bytes(n int64) string {
	const unit = 1024
	if n < unit {
		return fmt.Sprintf("%d B", n)
	}
	div, exp := int64(unit), 0
	for m := n / unit; m >= unit; m /= unit {
		div *= unit
		exp++
	}
	return fmt.Sprintf("%.1f %cB", float64(n)/float64(div), "KMGTPE"[exp])
}

// Ratio formats progress through a transfer: "12.4 MB / 80.0 MB".
func Ratio(current, total int64) string {
	if total <= 0 {
		return Bytes(current)
	}
	return Bytes(current) + " / " + Bytes(total)
}

// Duration formats elapsed time compactly: "850ms", "12.3s", "4m05s".
func Duration(d time.Duration) string {
	switch {
	case d < time.Second:
		return fmt.Sprintf("%dms", d.Milliseconds())
	case d < time.Minute:
		return fmt.Sprintf("%.1fs", d.Seconds())
	default:
		return fmt.Sprintf("%dm%02ds", int(d.Minutes()), int(d.Seconds())%60)
	}
}

// Count formats a number with its noun: "1 upload", "3 uploads".
func Count[N ~int | ~int64](n N, noun string) string {
	if n == 1 {
		return "1 " + noun
	}
	return fmt.Sprintf("%d %ss", n, noun)
}
