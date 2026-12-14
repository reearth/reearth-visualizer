package gql

import (
	"context"
	"testing"

	"github.com/reearth/reearth-accounts/server/pkg/gqlclient"
	workspaceMock "github.com/reearth/reearth-accounts/server/pkg/gqlclient/workspace/mockrepo"
	accountsID "github.com/reearth/reearth-accounts/server/pkg/id"
	accountsWorkspace "github.com/reearth/reearth-accounts/server/pkg/workspace"
	"github.com/reearth/reearth/server/internal/adapter"
	"github.com/reearth/reearth/server/internal/adapter/gql/gqlmodel"
	"github.com/reearth/reearth/server/internal/usecase"
	"go.uber.org/mock/gomock"
)

func contextWithAcOperator(op *accountsWorkspace.Operator) context.Context {
	return adapter.AttachOperator(context.Background(), &usecase.Operator{AcOperator: op})
}

func contextWithReadableWorkspaces(ids ...accountsID.WorkspaceID) context.Context {
	return contextWithAcOperator(&accountsWorkspace.Operator{ReadableWorkspaces: ids})
}

// TestWorkspaceLoader_Fetch_BatchesWithClient verifies that Fetch makes a single
// FindByIDs call and returns results aligned to the input ID order.
func TestWorkspaceLoader_Fetch_BatchesWithClient(t *testing.T) {
	ctrl := gomock.NewController(t)
	defer ctrl.Finish()

	wid1 := accountsID.NewWorkspaceID()
	wid2 := accountsID.NewWorkspaceID()

	w1, err := accountsWorkspace.New().ID(wid1).Name("WS1").Build()
	if err != nil {
		t.Fatalf("failed to build workspace fixture w1: %v", err)
	}
	w2, err := accountsWorkspace.New().ID(wid2).Name("WS2").Build()
	if err != nil {
		t.Fatalf("failed to build workspace fixture w2: %v", err)
	}

	mockWorkspaceRepo := workspaceMock.NewMockWorkspaceRepo(ctrl)

	// FindByIDs must be called exactly once — never FindByID.
	// Repo returns workspaces in reverse order to verify the caller reorders correctly.
	mockWorkspaceRepo.EXPECT().
		FindByIDs(gomock.Any(), gomock.InAnyOrder([]string{wid1.String(), wid2.String()})).
		Return(accountsWorkspace.List{w2, w1}, nil).
		Times(1)

	client := &gqlclient.Client{WorkspaceRepo: mockWorkspaceRepo}
	loader := NewWorkspaceLoader(client, nil)

	ids := []gqlmodel.ID{
		gqlmodel.ID(wid1.String()),
		gqlmodel.ID(wid2.String()),
	}

	workspaces, errs := loader.Fetch(contextWithReadableWorkspaces(wid1, wid2), ids)
	if len(errs) > 0 {
		t.Fatalf("unexpected errors: %v", errs)
	}
	if len(workspaces) != len(ids) {
		t.Fatalf("expected %d workspaces, got %d", len(ids), len(workspaces))
	}
	// Results must be aligned to input ID order regardless of repo return order.
	for i, id := range ids {
		if workspaces[i] == nil {
			t.Fatalf("expected workspace at index %d for id %s, got nil", i, id)
		}
		if workspaces[i].ID != id {
			t.Errorf("expected workspace at index %d to have ID %s, got %s", i, id, workspaces[i].ID)
		}
	}
}

func TestWorkspaceLoader_Fetch_ReturnsOnlyReadableWorkspacesWithClient(t *testing.T) {
	ctrl := gomock.NewController(t)

	memberWID := accountsID.NewWorkspaceID()
	otherWID := accountsID.NewWorkspaceID()

	member, err := accountsWorkspace.New().ID(memberWID).Name("member").Build()
	if err != nil {
		t.Fatalf("failed to build workspace fixture: %v", err)
	}
	other, err := accountsWorkspace.New().ID(otherWID).Name("other").Build()
	if err != nil {
		t.Fatalf("failed to build workspace fixture: %v", err)
	}

	mockWorkspaceRepo := workspaceMock.NewMockWorkspaceRepo(ctrl)
	mockWorkspaceRepo.EXPECT().
		FindByIDs(gomock.Any(), gomock.Any()).
		Return(accountsWorkspace.List{member, other}, nil).
		AnyTimes()

	loader := NewWorkspaceLoader(&gqlclient.Client{WorkspaceRepo: mockWorkspaceRepo}, nil)
	ids := []gqlmodel.ID{gqlmodel.ID(otherWID.String()), gqlmodel.ID(memberWID.String())}

	t.Run("member gets their workspace and nil for another workspace", func(t *testing.T) {
		workspaces, errs := loader.Fetch(contextWithReadableWorkspaces(memberWID), ids)
		if len(errs) > 0 {
			t.Fatalf("unexpected errors: %v", errs)
		}
		if len(workspaces) != len(ids) {
			t.Fatalf("expected %d results, got %d", len(ids), len(workspaces))
		}
		if workspaces[0] != nil {
			t.Errorf("expected nil for a workspace the caller is not a member of, got %s", workspaces[0].ID)
		}
		if workspaces[1] == nil || workspaces[1].ID != ids[1] {
			t.Errorf("expected the caller's workspace %s at index 1, got %v", ids[1], workspaces[1])
		}
	})

	roles := []struct {
		name     string
		operator *accountsWorkspace.Operator
	}{
		{"reader", &accountsWorkspace.Operator{ReadableWorkspaces: accountsID.WorkspaceIDList{memberWID}}},
		{"writer", &accountsWorkspace.Operator{WritableWorkspaces: accountsID.WorkspaceIDList{memberWID}}},
		{"maintainer", &accountsWorkspace.Operator{MaintainableWorkspaces: accountsID.WorkspaceIDList{memberWID}}},
		{"owner", &accountsWorkspace.Operator{OwningWorkspaces: accountsID.WorkspaceIDList{memberWID}}},
	}
	for _, tc := range roles {
		t.Run(tc.name+" gets their workspace", func(t *testing.T) {
			workspaces, errs := loader.Fetch(contextWithAcOperator(tc.operator), ids)
			if len(errs) > 0 {
				t.Fatalf("unexpected errors: %v", errs)
			}
			if workspaces[0] != nil {
				t.Errorf("expected nil for a workspace the caller is not a member of, got %s", workspaces[0].ID)
			}
			if workspaces[1] == nil || workspaces[1].ID != ids[1] {
				t.Errorf("expected the %s's workspace %s at index 1, got %v", tc.name, ids[1], workspaces[1])
			}
		})
	}

	t.Run("no operator gets no workspaces", func(t *testing.T) {
		workspaces, errs := loader.Fetch(context.Background(), ids)
		if len(errs) > 0 {
			t.Fatalf("unexpected errors: %v", errs)
		}
		for i, w := range workspaces {
			if w != nil {
				t.Errorf("expected no workspace without an operator, got %s at index %d", w.ID, i)
			}
		}
	})
}
