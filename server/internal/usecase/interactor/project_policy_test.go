package interactor

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"testing"

	accountsID "github.com/reearth/reearth-accounts/server/pkg/id"
	accountsWorkspace "github.com/reearth/reearth-accounts/server/pkg/workspace"
	"github.com/reearth/reearth/server/internal/adapter"
	"github.com/reearth/reearth/server/internal/infrastructure/fs"
	"github.com/reearth/reearth/server/internal/infrastructure/memory"
	"github.com/reearth/reearth/server/internal/usecase"
	"github.com/reearth/reearth/server/internal/usecase/gateway"
	"github.com/reearth/reearth/server/internal/usecase/interfaces"
	"github.com/reearth/reearth/server/internal/usecase/repo"
	"github.com/reearth/reearth/server/pkg/project"
	"github.com/reearth/reearth/server/pkg/scene"
	"github.com/reearth/reearth/server/pkg/visualizer"
	"github.com/reearth/reearthx/usecasex"
	"github.com/samber/lo"
	"github.com/spf13/afero"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/mock"
)

// MockPolicyChecker is a mock implementation of gateway.PolicyChecker
type MockPolicyChecker struct {
	mock.Mock
}

func (m *MockPolicyChecker) CheckPolicy(ctx context.Context, req gateway.PolicyCheckRequest) (*gateway.PolicyCheckResponse, error) {
	args := m.Called(ctx, req)
	if args.Get(0) == nil {
		return nil, args.Error(1)
	}
	return args.Get(0).(*gateway.PolicyCheckResponse), args.Error(1)
}

// Test helper to create a project test environment
type projectTestEnv struct {
	ctx               context.Context
	wsID              accountsID.WorkspaceID
	projectUC         interfaces.Project
	operator          *usecase.Operator
	mockPolicyChecker *MockPolicyChecker
	db                *repo.Container
}

func setupProjectTestEnv(ctx context.Context, t *testing.T) *projectTestEnv {
	t.Helper()

	mockPolicyChecker := new(MockPolicyChecker)
	db := memory.New()
	wsID := accountsID.NewWorkspaceID()

	// Create workspace
	ws := accountsWorkspace.New().ID(wsID).MustBuild()
	_ = db.Workspace.Save(ctx, ws)

	// Create repositories
	repos := &repo.Container{
		User:            db.User,
		Workspace:       db.Workspace,
		Project:         db.Project,
		ProjectMetadata: db.ProjectMetadata,
		Scene:           db.Scene,
		Property:        db.Property,
		PropertySchema:  db.PropertySchema,
		Asset:           db.Asset,
		Plugin:          db.Plugin,
		NLSLayer:        db.NLSLayer,
		Style:           db.Style,
		Storytelling:    db.Storytelling,
		SceneLock:       db.SceneLock,
		Transaction:     &usecasex.NopTransaction{},
	}

	// Create gateways
	gateways := &gateway.Container{
		File:          lo.Must(fs.NewFile(afero.NewMemMapFs(), "https://example.com")),
		PolicyChecker: mockPolicyChecker,
	}

	// Create project interactor
	projectUC := NewProject(repos, gateways)

	// Create operator
	operator := &usecase.Operator{
		AcOperator: &accountsWorkspace.Operator{
			WritableWorkspaces: accountsID.WorkspaceIDList{wsID},
			OwningWorkspaces:   accountsID.WorkspaceIDList{wsID},
		},
	}

	return &projectTestEnv{
		ctx:               ctx,
		wsID:              wsID,
		projectUC:         projectUC,
		operator:          operator,
		mockPolicyChecker: mockPolicyChecker,
		db:                db,
	}
}

func TestProject_PolicyChecker(t *testing.T) {
	ctx := context.Background()

	t.Run("Create", func(t *testing.T) {
		t.Run("should create project when policy allows", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Act
			input := interfaces.CreateProjectParam{
				WorkspaceID: env.wsID,
				Visualizer:  visualizer.VisualizerCesium,
				Name:        lo.ToPtr("Test Project"),
				Description: lo.ToPtr("Test Description"),
			}
			result, err := env.projectUC.Create(ctx, input, env.operator)

			// Assert
			assert.NoError(t, err)
			assert.NotNil(t, result)
			assert.Equal(t, "Test Project", result.Name())
			assert.Equal(t, "Test Description", result.Description())
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should return error when seats are overused", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: false}, nil).
				Once()

			// Act
			input := interfaces.CreateProjectParam{
				WorkspaceID: env.wsID,
				Visualizer:  visualizer.VisualizerCesium,
				Name:        lo.ToPtr("Test Project"),
			}
			result, err := env.projectUC.Create(ctx, input, env.operator)

			// Assert
			assert.Error(t, err)
			assert.Contains(t, err.Error(), "operation is disabled by over")
			assert.Nil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should return error when policy check fails", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(nil, errors.New("policy service unavailable")).
				Once()

			// Act
			input := interfaces.CreateProjectParam{
				WorkspaceID: env.wsID,
				Visualizer:  visualizer.VisualizerCesium,
				Name:        lo.ToPtr("Test Project"),
			}
			result, err := env.projectUC.Create(ctx, input, env.operator)

			// Assert
			assert.Error(t, err)
			assert.Contains(t, err.Error(), "policy service unavailable")
			assert.Nil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})
	})

	t.Run("Update", func(t *testing.T) {
		t.Run("should update project when policy allows", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Create a project to update
			prj := project.New().NewID().Workspace(env.wsID).Name("Original").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			newName := "Updated Project"
			ctx := adapter.AttachInternal(ctx, true)
			result, err := env.projectUC.Update(ctx, interfaces.UpdateProjectParam{
				ID:   prj.ID(),
				Name: &newName,
			}, env.operator)

			// Assert
			assert.NoError(t, err)
			assert.NotNil(t, result)
			assert.Equal(t, newName, result.Name())
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should return error when seats are overused", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: false}, nil).
				Once()

			// Create a project to update
			prj := project.New().NewID().Workspace(env.wsID).Name("Original").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			newName := "Updated Project"
			ctx := adapter.AttachInternal(ctx, true)
			result, err := env.projectUC.Update(ctx, interfaces.UpdateProjectParam{
				ID:   prj.ID(),
				Name: &newName,
			}, env.operator)

			// Assert
			assert.Error(t, err)
			assert.Contains(t, err.Error(), "operation is disabled by over")
			assert.Nil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})
	})

	t.Run("Delete", func(t *testing.T) {
		t.Run("should delete project when policy allows", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Create a project to delete
			prj := project.New().NewID().Workspace(env.wsID).Name("To Delete").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			err := env.projectUC.Delete(ctx, prj.ID(), env.operator)

			// Assert
			assert.NoError(t, err)
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should return error when seats are overused", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: false}, nil).
				Once()

			// Create a project to delete
			prj := project.New().NewID().Workspace(env.wsID).Name("To Delete").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			err := env.projectUC.Delete(ctx, prj.ID(), env.operator)

			// Assert
			assert.Error(t, err)
			assert.Contains(t, err.Error(), "operation is disabled by over")
			env.mockPolicyChecker.AssertExpectations(t)
		})
	})

	t.Run("Publish", func(t *testing.T) {
		t.Run("should publish project when policy allows", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Create a project to publish
			prj := project.New().NewID().Workspace(env.wsID).Name("To Publish").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			status := project.PublishmentStatusPublic
			result, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
				ID:     prj.ID(),
				Status: status,
			}, env.operator)

			// Assert
			assert.NoError(t, err)
			assert.NotNil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should return error when seats are overused", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: false}, nil).
				Once()

			// Create a project to publish
			prj := project.New().NewID().Workspace(env.wsID).Name("To Publish").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			status := project.PublishmentStatusPublic
			result, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
				ID:     prj.ID(),
				Status: status,
			}, env.operator)

			// Assert
			assert.Error(t, err)
			assert.Contains(t, err.Error(), "operation is disabled by over")
			assert.Nil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should set publicNoIndex to false when publishing as PUBLIC", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Create a project with publicNoIndex set to true
			prj := project.New().NewID().Workspace(env.wsID).Name("Test Project").PublicNoIndex(true).MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			result, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
				ID:     prj.ID(),
				Status: project.PublishmentStatusPublic,
			}, env.operator)

			// Assert
			assert.NoError(t, err)
			assert.NotNil(t, result)
			assert.Equal(t, project.PublishmentStatusPublic, result.PublishmentStatus())
			assert.False(t, result.PublicNoIndex(), "publicNoIndex should be false for PUBLIC status")
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should set publicNoIndex to true when publishing as LIMITED", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Create a project with publicNoIndex set to false
			prj := project.New().NewID().Workspace(env.wsID).Name("Test Project").PublicNoIndex(false).MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			result, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
				ID:     prj.ID(),
				Status: project.PublishmentStatusLimited,
			}, env.operator)

			// Assert
			assert.NoError(t, err)
			assert.NotNil(t, result)
			assert.Equal(t, project.PublishmentStatusLimited, result.PublishmentStatus())
			assert.True(t, result.PublicNoIndex(), "publicNoIndex should be true for LIMITED status")
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should toggle publicNoIndex when changing from PUBLIC to LIMITED", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Create a project and publish as PUBLIC
			prj := project.New().NewID().Workspace(env.wsID).Name("Test Project").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// First publish as PUBLIC
			result1, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
				ID:     prj.ID(),
				Status: project.PublishmentStatusPublic,
			}, env.operator)
			assert.NoError(t, err)
			assert.False(t, result1.PublicNoIndex())

			// Act - Re-publish as LIMITED
			result2, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
				ID:     prj.ID(),
				Status: project.PublishmentStatusLimited,
			}, env.operator)

			// Assert
			assert.NoError(t, err)
			assert.NotNil(t, result2)
			assert.Equal(t, project.PublishmentStatusLimited, result2.PublishmentStatus())
			assert.True(t, result2.PublicNoIndex(), "publicNoIndex should be true after changing to LIMITED")
			env.mockPolicyChecker.AssertExpectations(t)
		})
	})

	t.Run("UpdateVisibility", func(t *testing.T) {
		t.Run("should update visibility when policy allows", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Create a project
			prj := project.New().NewID().Workspace(env.wsID).Name("Test").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			visibility := project.VisibilityPublic
			result, err := env.projectUC.UpdateVisibility(ctx, prj.ID(), string(visibility), env.operator)

			// Assert
			assert.NoError(t, err)
			assert.NotNil(t, result)
			assert.Equal(t, string(project.VisibilityPublic), result.Visibility())
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should return error when seats are overused", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: false}, nil).
				Once()

			// Create a project
			prj := project.New().NewID().Workspace(env.wsID).Name("Test").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)

			// Act
			visibility := project.VisibilityPublic
			result, err := env.projectUC.UpdateVisibility(ctx, prj.ID(), string(visibility), env.operator)

			// Assert
			assert.Error(t, err)
			assert.Contains(t, err.Error(), "operation is disabled by over")
			assert.Nil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})
	})

	t.Run("ExportProjectData", func(t *testing.T) {
		t.Run("should export data when policy allows", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).
				Maybe()

			// Create a project
			prj := project.New().NewID().Workspace(env.wsID).Name("Test").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)
			// Create project metadata
			metadata, _ := project.NewProjectMetadata().NewID().Project(prj.ID()).Build()
			_ = env.db.ProjectMetadata.Save(ctx, metadata)

			// Act
			buf := new(bytes.Buffer)
			zipWriter := zip.NewWriter(buf)
			defer zipWriter.Close()
			result, err := env.projectUC.ExportProjectData(ctx, prj.ID(), zipWriter, env.operator)

			// Assert
			assert.NoError(t, err)
			assert.NotNil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should return error when seats are overused", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(&gateway.PolicyCheckResponse{Allowed: false}, nil).
				Once()

			// Create a project
			prj := project.New().NewID().Workspace(env.wsID).Name("Test").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)
			// Create project metadata
			metadata, _ := project.NewProjectMetadata().NewID().Project(prj.ID()).Build()
			_ = env.db.ProjectMetadata.Save(ctx, metadata)

			// Act
			buf := new(bytes.Buffer)
			zipWriter := zip.NewWriter(buf)
			defer zipWriter.Close()
			result, err := env.projectUC.ExportProjectData(ctx, prj.ID(), zipWriter, env.operator)

			// Assert
			assert.Error(t, err)
			assert.Contains(t, err.Error(), "operation is disabled by over")
			assert.Nil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})

		t.Run("should return error when policy service fails", func(t *testing.T) {
			// Arrange
			env := setupProjectTestEnv(ctx, t)
			env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
				Return(nil, errors.New("policy service error")).
				Once()

			// Create a project
			prj := project.New().NewID().Workspace(env.wsID).Name("Test").MustBuild()
			_ = env.db.Project.Save(ctx, prj)
			scene := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
			_ = env.db.Scene.Save(ctx, scene)
			// Create project metadata
			metadata, _ := project.NewProjectMetadata().NewID().Project(prj.ID()).Build()
			_ = env.db.ProjectMetadata.Save(ctx, metadata)

			// Act
			buf := new(bytes.Buffer)
			zipWriter := zip.NewWriter(buf)
			defer zipWriter.Close()
			result, err := env.projectUC.ExportProjectData(ctx, prj.ID(), zipWriter, env.operator)

			// Assert
			assert.Error(t, err)
			assert.Contains(t, err.Error(), "policy service error")
			assert.Nil(t, result)
			env.mockPolicyChecker.AssertExpectations(t)
		})
	})
}

func TestProject_Publish_StampsUpdatedByOnPublishAndUnpublish(t *testing.T) {
	ctx := context.Background()
	env := setupProjectTestEnv(ctx, t)
	env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
		Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).Maybe()

	prj := project.New().NewID().Workspace(env.wsID).Name("Publishable").MustBuild()
	_ = env.db.Project.Save(ctx, prj)
	sc := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
	_ = env.db.Scene.Save(ctx, sc)

	ctx = adapter.AttachInternal(ctx, true)

	// Publishing stamps the acting user as updatedBy and records publishedAt.
	publisher := accountsID.NewUserID()
	env.operator.AcOperator.User = &publisher
	published, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
		ID:     prj.ID(),
		Status: project.PublishmentStatusPublic,
	}, env.operator)
	assert.NoError(t, err)
	assert.Equal(t, publisher.String(), published.UpdatedBy())
	assert.False(t, published.UpdatedAt().IsZero())
	assert.False(t, published.PublishedAt().IsZero())
	assert.Equal(t, publisher.String(), published.FirstPublishedBy())

	// Unpublishing is also an update: a different actor is stamped as updatedBy.
	unpublisher := accountsID.NewUserID()
	env.operator.AcOperator.User = &unpublisher
	unpublished, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
		ID:     prj.ID(),
		Status: project.PublishmentStatusPrivate,
	}, env.operator)
	assert.NoError(t, err)
	assert.Equal(t, project.PublishmentStatusPrivate, unpublished.PublishmentStatus())
	assert.Equal(t, unpublisher.String(), unpublished.UpdatedBy())
	assert.Equal(t, publisher.String(), unpublished.FirstPublishedBy())
}

func TestProject_Publish_PreservesUpdatedByWhenOperatorHasNoUser(t *testing.T) {
	ctx := context.Background()
	env := setupProjectTestEnv(ctx, t)
	env.mockPolicyChecker.On("CheckPolicy", mock.Anything, mock.Anything).
		Return(&gateway.PolicyCheckResponse{Allowed: true}, nil).Maybe()

	prj := project.New().NewID().Workspace(env.wsID).Name("Publishable").MustBuild()
	_ = env.db.Project.Save(ctx, prj)
	sc := lo.Must(scene.New().NewID().Workspace(env.wsID).Project(prj.ID()).Build())
	_ = env.db.Scene.Save(ctx, sc)

	ctx = adapter.AttachInternal(ctx, true)

	publisher := accountsID.NewUserID()
	env.operator.AcOperator.User = &publisher
	published, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
		ID:     prj.ID(),
		Status: project.PublishmentStatusPublic,
	}, env.operator)
	assert.NoError(t, err)
	assert.Equal(t, publisher.String(), published.UpdatedBy())

	// An internal call with no user on the operator must not wipe the
	// previously recorded updatedBy to empty.
	env.operator.AcOperator.User = nil
	unpublished, err := env.projectUC.Publish(ctx, interfaces.PublishProjectParam{
		ID:     prj.ID(),
		Status: project.PublishmentStatusPrivate,
	}, env.operator)
	assert.NoError(t, err)
	assert.Equal(t, project.PublishmentStatusPrivate, unpublished.PublishmentStatus())
	assert.Equal(t, publisher.String(), unpublished.UpdatedBy())
}
