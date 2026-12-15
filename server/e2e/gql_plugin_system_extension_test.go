package e2e

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

// export REEARTH_DB=mongodb://localhost
// go test -v -run TestPluginUploadSystemFlagCannotInstallSystemExtensions ./e2e/...

// A personal plugin must not be able to install the system-only extension types
// (visualizer, infobox) by setting `system: true` in reearth.yml.
func TestPluginUploadSystemFlagCannotInstallSystemExtensions(t *testing.T) {
	e := Server(t, baseSeeder)
	_, sceneId, _ := createProjectSet(e)

	tests := []struct {
		name     string
		manifest string
		files    map[string]string
	}{
		{
			name: "visualizer",
			manifest: `id: personalplugin
name: Personal Plugin
system: true
version: 1.0.0
extensions:
  - id: cesium
    type: visualizer
    visualizer: cesium
    name: Cesium
`,
			files: map[string]string{"cesium.js": `reearth.ui.show("<p>visualizer</p>");`},
		},
		{
			name: "infobox",
			manifest: `id: personalplugin
name: Personal Plugin
system: true
version: 1.0.0
extensions:
  - id: infobox
    type: infobox
    name: Infobox
`,
			files: map[string]string{"infobox.js": `reearth.ui.show("<p>infobox</p>");`},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			zipPath := buildPluginZipWithFiles(t, tt.manifest, tt.files)
			res := uploadPluginMutation(e, sceneId, zipPath)
			res.Path("$.errors[0].message").String().NotEmpty()
		})
	}

	// The same plugin without the system extensions still installs.
	zipPath := buildTestPluginZip(t, "controlplugin", "1.0.0")
	res := uploadPluginMutation(e, sceneId, zipPath)
	pluginId := res.Path("$.data.uploadPlugin.plugin.id").String().Raw()
	assert.NotEmpty(t, pluginId)
}
