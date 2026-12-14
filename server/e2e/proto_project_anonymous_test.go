package e2e

import (
	"context"
	"testing"

	pb "github.com/reearth/reearth-proto/gen/go/visualizer/v1"
	"github.com/samber/lo"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"
)

func TestInternalAPI_GetProjectList_RequiresUserWithoutWorkspace(t *testing.T) {
	_, r, _ := GRPCServer(t, baseSeeder)
	testWorkspace := wID.String()

	runTestWithUser(t, uID.String(), func(client pb.ReEarthVisualizerClient, ctx context.Context) {
		pid := createProjectInternal(t, ctx, r, client, "public", &pb.CreateProjectRequest{
			WorkspaceId: testWorkspace,
			Visualizer:  pb.Visualizer_VISUALIZER_CESIUM,
			Name:        lo.ToPtr("Public Project"),
			CoreSupport: lo.ToPtr(true),
			Visibility:  lo.ToPtr("public"),
		})

		res, err := client.GetProjectList(ctx, &pb.GetProjectListRequest{Authenticated: true})
		require.NoError(t, err)
		ids := lo.Map(res.Projects, func(p *pb.Project, _ int) string { return p.Id })
		assert.Contains(t, ids, pid.String())
	})

	runTestVisitor(t, func(client pb.ReEarthVisualizerClient, ctx context.Context) {
		_, err := client.GetProjectList(ctx, &pb.GetProjectListRequest{Authenticated: false})
		assert.Equal(t, codes.Unauthenticated, status.Code(err))

		res, err := client.GetProjectList(ctx, &pb.GetProjectListRequest{
			Authenticated: false,
			WorkspaceId:   &testWorkspace,
		})
		require.NoError(t, err)
		assert.Len(t, res.Projects, 1)
	})
}
