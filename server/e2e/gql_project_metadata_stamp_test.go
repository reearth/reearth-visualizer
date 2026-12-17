package e2e

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

func TestReadmeAndLicenseChangesUpdateProjectStamp(t *testing.T) {
	e := Server(t, writerSeeder)

	pID := createProject(e, uID, map[string]any{
		"name":        "metadata-stamp",
		"description": "d",
		"workspaceId": wID.String(),
		"visualizer":  "CESIUM",
		"coreSupport": true,
	})

	cases := []struct {
		field string
		value any
	}{
		{"readme", "by user2"},
		{"license", "by user2"},
		{"topics", []string{"gis"}},
	}

	for _, c := range cases {
		field, value := c.field, c.value
		t.Run(field, func(t *testing.T) {
			time.Sleep(20 * time.Millisecond)
			updateProject(e, uID, map[string]any{"input": map[string]any{"projectId": pID, "name": "by-user1-" + field}})
			beforeAt, beforeBy := projectUpdateStamp(e, pID)
			assert.Equal(t, uID.String(), beforeBy)

			time.Sleep(20 * time.Millisecond)
			updateProjectMetadata(e, uID2, map[string]any{"input": map[string]any{"project": pID, field: value}})

			afterAt, afterBy := projectUpdateStamp(e, pID)
			assert.NotEqual(t, beforeAt, afterAt)
			assert.Equal(t, uID2.String(), afterBy)
		})
	}
}
