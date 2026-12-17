package e2e

import (
	"testing"
	"time"

	"github.com/gavv/httpexpect/v2"
	"github.com/stretchr/testify/assert"
)

func TestPropertyValueChangesUpdateProjectStamp(t *testing.T) {
	e := Server(t, writerSeeder)

	pID := createProject(e, uID, map[string]any{
		"name":        "property-stamp",
		"description": "d",
		"workspaceId": wID.String(),
		"visualizer":  "CESIUM",
		"coreSupport": true,
	})
	sceneID := createScene(e, pID)
	storyID := createStory(e, map[string]any{"sceneId": sceneID, "title": "st", "index": 0})
	_, _, pageID := createPage(e, sceneID, storyID, "pg", false)

	scenePropID := Request(e, uID.String(), GraphQLRequest{
		OperationName: "P",
		Query:         `query P($id: ID!) { node(id: $id, type: SCENE) { ... on Scene { property { id } } } }`,
		Variables:     map[string]any{"id": sceneID},
	}).Path("$.data.node.property.id").String().Raw()

	widgets, widget := addWidgetMutation(e, uID, map[string]any{
		"type": "DESKTOP", "sceneId": sceneID, "pluginId": "reearth", "extensionId": "button",
	})
	widgetPropID := ""
	for _, w := range widgets {
		if getString(&w, "id") == getString(widget, "id") {
			widgetPropID = getString(&w, "propertyId")
		}
	}
	assert.NotEmpty(t, widgetPropID)

	_, _, _, blockPropID := createBlock(e, sceneID, storyID, pageID, "reearth", "textStoryBlock", nil)

	cases := []struct {
		name string
		do   func()
	}{
		{"scene setting", func() {
			updatePropertyValueAs(e, uID2.String(), scenePropID, "terrain", "terrain", true, "BOOL")
		}},
		{"widget setting", func() {
			updatePropertyValueAs(e, uID2.String(), widgetPropID, "default", "buttonTitle", "hi", "STRING")
		}},
		{"block setting", func() {
			updatePropertyValueAs(e, uID2.String(), blockPropID, "default", "text", "x", "STRING")
		}},
	}

	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			time.Sleep(20 * time.Millisecond)
			updatePropertyValue(e, scenePropID, "terrain", "", "terrainWaterMask", false, "BOOL")
			beforeAt, beforeBy := projectUpdateStamp(e, pID)
			assert.Equal(t, uID.String(), beforeBy)

			time.Sleep(20 * time.Millisecond)
			c.do()

			afterAt, afterBy := projectUpdateStamp(e, pID)
			assert.NotEqual(t, beforeAt, afterAt)
			assert.Equal(t, uID2.String(), afterBy)
		})
	}
}

func updatePropertyValueAs(e *httpexpect.Expect, user, propertyID, groupID, fieldID string, value any, valueType string) {
	Request(e, user, GraphQLRequest{
		OperationName: "UpdatePropertyValue",
		Query: `mutation UpdatePropertyValue($propertyId: ID!, $schemaGroupId: ID, $fieldId: ID!, $value: Any, $type: ValueType!) {
			updatePropertyValue(input: {propertyId: $propertyId, schemaGroupId: $schemaGroupId, fieldId: $fieldId, value: $value, type: $type}) {
				property { id }
			}
		}`,
		Variables: map[string]any{
			"propertyId":    propertyID,
			"schemaGroupId": groupID,
			"fieldId":       fieldID,
			"value":         value,
			"type":          valueType,
		},
	}).Path("$.data.updatePropertyValue.property.id").String().IsEqual(propertyID)
}
