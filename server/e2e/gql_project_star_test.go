package e2e

import (
	"context"
	"testing"
	"time"

	"github.com/gavv/httpexpect/v2"
	accountsRole "github.com/reearth/reearth-accounts/server/pkg/role"
	"github.com/reearth/reearth/server/internal/usecase/gateway"
	"github.com/reearth/reearth/server/internal/usecase/repo"
	"github.com/stretchr/testify/assert"
)

func writerSeeder(ctx context.Context, r *repo.Container, f gateway.File) error {
	if err := baseSeeder(ctx, r, f); err != nil {
		return err
	}
	u2, err := r.User.FindByID(ctx, uID2)
	if err != nil {
		return err
	}
	return JoinMembers(ctx, r, wID, u2, accountsRole.RoleWriter, uID)
}

func projectUpdateStamp(e *httpexpect.Expect, pID string) (string, string) {
	res := Request(e, uID.String(), GraphQLRequest{
		OperationName: "Stamp",
		Query:         `query Stamp($id: ID!) { node(id: $id, type: PROJECT) { ... on Project { updatedAt updatedById } } }`,
		Variables:     map[string]any{"id": pID},
	})
	n := res.Path("$.data.node").Object()
	return n.Value("updatedAt").String().Raw(), n.Value("updatedById").String().Raw()
}

func TestStarByAnotherMemberKeepsUpdatedStamp(t *testing.T) {
	e := Server(t, writerSeeder)

	pID := createProject(e, uID, map[string]any{
		"name":        "star-stamp",
		"description": "d",
		"workspaceId": wID.String(),
		"visualizer":  "CESIUM",
		"coreSupport": true,
	})

	time.Sleep(20 * time.Millisecond)
	updateProject(e, uID, map[string]any{"input": map[string]any{"projectId": pID, "name": "edited"}})
	editedAt, editedBy := projectUpdateStamp(e, pID)
	assert.Equal(t, uID.String(), editedBy)

	time.Sleep(20 * time.Millisecond)
	Request(e, uID2.String(), GraphQLRequest{
		OperationName: "UpdateProject",
		Query:         UpdateProjectMutation,
		Variables:     map[string]any{"input": map[string]any{"projectId": pID, "starred": true}},
	}).Path("$.data.updateProject.project.starred").Boolean().IsTrue()

	at, by := projectUpdateStamp(e, pID)
	assert.Equal(t, editedAt, at)
	assert.Equal(t, uID.String(), by)

	time.Sleep(20 * time.Millisecond)
	Request(e, uID2.String(), GraphQLRequest{
		OperationName: "UpdateProject",
		Query:         UpdateProjectMutation,
		Variables:     map[string]any{"input": map[string]any{"projectId": pID, "name": "renamed-by-user2"}},
	}).Path("$.data.updateProject.project.name").String().IsEqual("renamed-by-user2")

	at, by = projectUpdateStamp(e, pID)
	assert.NotEqual(t, editedAt, at)
	assert.Equal(t, uID2.String(), by)
}
