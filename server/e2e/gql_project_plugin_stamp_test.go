package e2e

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestPluginUploadAndUninstallUpdateProjectStamp(t *testing.T) {
	e := Server(t, writerSeeder)

	pID := createProject(e, uID, map[string]any{
		"name":        "plugin-stamp",
		"description": "d",
		"workspaceId": wID.String(),
		"visualizer":  "CESIUM",
		"coreSupport": true,
	})
	sceneID := createScene(e, pID)

	editAsUser1 := func(name string) (string, string) {
		time.Sleep(20 * time.Millisecond)
		updateProject(e, uID, map[string]any{"input": map[string]any{"projectId": pID, "name": name}})
		at, by := projectUpdateStamp(e, pID)
		assert.Equal(t, uID.String(), by)
		return at, by
	}

	beforeAt, _ := editAsUser1("before-upload")
	time.Sleep(20 * time.Millisecond)
	res := RequestWithMultipart(e, uID2.String(), map[string]any{
		"operationName": "UploadPlugin",
		"variables":     map[string]any{"sceneId": sceneID, "file": nil},
		"query":         UploadPluginMutation,
	}, buildTestPluginZip(t, "stampplugin", "1.0.0"))
	pluginID := res.Path("$.data.uploadPlugin.plugin.id").String().Raw()
	assert.NotEmpty(t, pluginID)

	afterAt, afterBy := projectUpdateStamp(e, pID)
	assert.NotEqual(t, beforeAt, afterAt)
	assert.Equal(t, uID2.String(), afterBy)

	beforeAt, _ = editAsUser1("before-uninstall")
	time.Sleep(20 * time.Millisecond)
	Request(e, uID2.String(), GraphQLRequest{
		OperationName: "UninstallPlugin",
		Query:         UninstallPluginMutation,
		Variables:     map[string]any{"sceneId": sceneID, "pluginId": pluginID},
	}).Path("$.data.uninstallPlugin.scene.id").String().IsEqual(sceneID)

	afterAt, afterBy = projectUpdateStamp(e, pID)
	assert.NotEqual(t, beforeAt, afterAt)
	assert.Equal(t, uID2.String(), afterBy)
}
