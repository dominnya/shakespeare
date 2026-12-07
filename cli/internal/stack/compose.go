package stack

import (
	_ "embed"
	"os"
	"strings"
)

const composeFile = "compose.yml"

//go:embed compose.yml
var composeTemplate string

// imagePlaceholder in compose.yml stands for the app image.
const imagePlaceholder = "{{IMAGE}}"

// Plan lists the compose file's images and services in file order, so a flow
// can show every step before it starts.
func Plan(image string) (images, services []string) {
	inServices := false
	for line := range strings.Lines(composeTemplate) {
		line = strings.TrimRight(line, "\r\n")
		trimmed := strings.TrimSpace(line)
		switch {
		case line == "services:":
			inServices = true
		case line != "" && !strings.HasPrefix(line, " ") && !strings.HasPrefix(line, "#"):
			inServices = false
		case inServices && isServiceKey(line):
			services = append(services, strings.TrimSuffix(trimmed, ":"))
		}
		if ref, ok := strings.CutPrefix(trimmed, "image: "); ok {
			images = append(images, strings.ReplaceAll(strings.Trim(ref, `"`), imagePlaceholder, image))
		}
	}
	return images, services
}

// isServiceKey matches "  name:", a key directly under services.
func isServiceKey(line string) bool {
	return strings.HasPrefix(line, "  ") && !strings.HasPrefix(line, "   ") && strings.HasSuffix(line, ":")
}

func (s *Stack) writeCompose(image string) error {
	content := strings.ReplaceAll(composeTemplate, imagePlaceholder, image)
	return os.WriteFile(s.ComposePath(), []byte(content), 0o644)
}
