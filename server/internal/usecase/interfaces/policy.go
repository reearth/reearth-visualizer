package interfaces

import (
	"context"

	accountsWorkspace "github.com/reearth/reearth-accounts/server/pkg/workspace"
	"github.com/reearth/reearth/server/internal/usecase"
	"github.com/reearth/reearth/server/pkg/policy"
)

type Policy interface {
	GetWorkspacePolicy(ctx context.Context, workspaceID accountsWorkspace.ID, operator *usecase.Operator) (*policy.WorkspacePolicy, error)
}
