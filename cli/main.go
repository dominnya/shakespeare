// Command shakespeare installs and runs Shakespeare on a server.
package main

import (
	"os"

	// Fresh minimal servers may lack CA certificates; these are used only
	// when the system has none.
	_ "golang.org/x/crypto/x509roots/fallback"

	"github.com/dominnya/shakespeare/cli/internal/commands"
)

// version is set at build time with -ldflags "-X main.version=1.2.3".
var version = "dev"

func main() { os.Exit(commands.Execute(version)) }
