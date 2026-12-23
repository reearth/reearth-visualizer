package app

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/labstack/echo/v4"
	accountsGateway "github.com/reearth/reearth-accounts/server/pkg/gateway"
	accountsID "github.com/reearth/reearth-accounts/server/pkg/id"
	"github.com/reearth/reearth-accounts/server/pkg/role"
	accountsUser "github.com/reearth/reearth-accounts/server/pkg/user"
	accountsWorkspace "github.com/reearth/reearth-accounts/server/pkg/workspace"
	"github.com/reearth/reearth/server/internal/adapter"
	adpaccounts "github.com/reearth/reearth/server/internal/adapter/accounts"
	"github.com/reearth/reearth/server/internal/app/config"
	"github.com/reearth/reearth/server/internal/infrastructure/memory"
	"github.com/reearth/reearth/server/internal/usecase"
	"github.com/reearth/reearth/server/internal/usecase/gateway"
	"github.com/reearth/reearth/server/internal/usecase/interfaces"
	"github.com/reearth/reearth/server/pkg/id"
	"github.com/reearth/reearth/server/pkg/project"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func tileField(v string) map[string]any {
	return map[string]any{"type": "string", "value": v}
}

func buildImportData(t *testing.T, tiles []map[string]any) *[]byte {
	t.Helper()
	d := map[string]any{
		"scene": map[string]any{
			"property": map[string]any{
				"tiles": tiles,
			},
		},
	}
	b, err := json.Marshal(d)
	require.NoError(t, err)
	return &b
}

func getTileTypeValue(t *testing.T, data *[]byte, index int) string {
	t.Helper()
	var d map[string]any
	require.NoError(t, json.Unmarshal(*data, &d))
	raw := d["scene"].(map[string]any)["property"].(map[string]any)["tiles"].([]any)
	tile := raw[index].(map[string]any)
	return tile["tile_type"].(map[string]any)["value"].(string)
}

func getAssetIDValue(t *testing.T, data *[]byte, index int) string {
	t.Helper()
	var d map[string]any
	require.NoError(t, json.Unmarshal(*data, &d))
	raw := d["scene"].(map[string]any)["property"].(map[string]any)["tiles"].([]any)
	tile := raw[index].(map[string]any)
	return tile["cesium_ion_asset_id"].(map[string]any)["value"].(string)
}

func TestMigrateLegacyTileTypes(t *testing.T) {
	t.Run("legacy types are remapped", func(t *testing.T) {
		data := buildImportData(t, []map[string]any{
			{"tile_type": tileField("default")},
			{"tile_type": tileField("default_label")},
			{"tile_type": tileField("default_road")},
			{"tile_type": tileField("black_marble")},
		})

		require.NoError(t, migrateLegacyTileTypes(data))

		assert.Equal(t, "cesium_ion", getTileTypeValue(t, data, 0))
		assert.Equal(t, "2", getAssetIDValue(t, data, 0))

		assert.Equal(t, "cesium_ion", getTileTypeValue(t, data, 1))
		assert.Equal(t, "3", getAssetIDValue(t, data, 1))

		assert.Equal(t, "cesium_ion", getTileTypeValue(t, data, 2))
		assert.Equal(t, "4", getAssetIDValue(t, data, 2))

		assert.Equal(t, "cesium_ion", getTileTypeValue(t, data, 3))
		assert.Equal(t, "3812", getAssetIDValue(t, data, 3))
	})

	t.Run("non-legacy types are left alone", func(t *testing.T) {
		data := buildImportData(t, []map[string]any{
			{"tile_type": tileField("open_street_map")},
			{"tile_type": tileField("url"), "tile_url": "https://example.com/{z}/{x}/{y}.png"},
			{"tile_type": tileField("google_satellite")},
		})

		require.NoError(t, migrateLegacyTileTypes(data))

		assert.Equal(t, "open_street_map", getTileTypeValue(t, data, 0))
		assert.Equal(t, "url", getTileTypeValue(t, data, 1))
		assert.Equal(t, "google_satellite", getTileTypeValue(t, data, 2))
	})

	t.Run("tile with no tile_type field is untouched", func(t *testing.T) {
		data := buildImportData(t, []map[string]any{
			{"tile_opacity": 1},
		})

		require.NoError(t, migrateLegacyTileTypes(data))

		var d map[string]any
		require.NoError(t, json.Unmarshal(*data, &d))
		raw := d["scene"].(map[string]any)["property"].(map[string]any)["tiles"].([]any)
		tile := raw[0].(map[string]any)
		_, hasType := tile["tile_type"]
		assert.False(t, hasType)
	})

	t.Run("no tiles in scene returns nil", func(t *testing.T) {
		d := map[string]any{
			"scene": map[string]any{
				"property": map[string]any{},
			},
		}
		b, err := json.Marshal(d)
		require.NoError(t, err)
		assert.NoError(t, migrateLegacyTileTypes(&b))
	})

	t.Run("malformed json returns error", func(t *testing.T) {
		b := []byte(`not valid json`)
		assert.Error(t, migrateLegacyTileTypes(&b))
	})
}

func TestImportProject_RecoversFromPanic(t *testing.T) {
	prj, err := project.New().NewID().Build()
	require.NoError(t, err)

	done := make(chan struct{})
	var gotStatus project.ProjectImportStatus
	var gotMessage string
	fake := &fakeProjectUsecase{
		importProjectData: func(ctx context.Context, wsID string, sceneID *string, data *[]byte, op *usecase.Operator) (*project.Project, error) {
			panic("simulated parse panic on malformed import data")
		},
		updateImportStatus: func(ctx context.Context, pid id.ProjectID, status project.ProjectImportStatus, msg *map[string]any, op *usecase.Operator) (*project.ProjectMetadata, error) {
			gotStatus = status
			gotMessage, _ = (*msg)["message"].(string)
			close(done)
			return nil, nil
		},
	}

	usecases := &interfaces.Container{Project: fake}
	data := []byte(`{"project": {}}`)

	var ok bool
	func() {
		defer func() {
			if r := recover(); r != nil {
				t.Fatalf("ImportProject should recover its own panic, not let it propagate: %v", r)
			}
		}()
		ok = ImportProject(context.Background(), usecases, nil, accountsID.WorkspaceID{}, prj.ID(), &data, nil, nil, map[string]any{}, nil)
	}()

	assert.False(t, ok, "ImportProject should report failure when it recovers a panic")

	select {
	case <-done:
	default:
		t.Fatal("UpdateImportStatus was never called")
	}
	assert.Equal(t, project.ProjectImportStatusFailed, gotStatus)
	assert.True(t, strings.Contains(gotMessage, "panic during import"), "message = %q, want it to mention the panic", gotMessage)
}

type fakeImportIdentity struct {
	identity *adpaccounts.Identity
	err      error
	calls    []accountsID.UserID
}

func (f *fakeImportIdentity) Resolve(_ context.Context, uid accountsID.UserID) (*adpaccounts.Identity, error) {
	f.calls = append(f.calls, uid)
	return f.identity, f.err
}

type importResult struct {
	called bool
	op     *usecase.Operator
	user   *accountsUser.User
	err    error
}

func serveImportPush(t *testing.T, cfg *ServerConfig, uid accountsID.UserID) importResult {
	t.Helper()
	name := GenFileName(accountsID.NewWorkspaceID(), id.NewProjectID(), uid)
	body := `{"cloud_event_data":{"name":"import/` + name + `","bucket":"b","contentType":"application/zip"}}`
	req := httptest.NewRequest(http.MethodPost, "/api/import-project", strings.NewReader(body))
	req.Header.Set(echo.HeaderContentType, echo.MIMEApplicationJSON)
	req = req.WithContext(adapter.AttachUsecases(req.Context(), &interfaces.Container{}))
	c := echo.New().NewContext(req, httptest.NewRecorder())

	var res importResult
	res.err = SecurityHandler(cfg, false)(func(_ echo.Context, ctx context.Context, _ *interfaces.Container, op *usecase.Operator) (interface{}, error) {
		res.called = true
		res.op = op
		res.user = adapter.User(ctx)
		return nil, nil
	})(c)
	return res
}

func newImportServerConfig() *ServerConfig {
	r := memory.New()
	return &ServerConfig{
		Config:          &config.Config{DisablePubSubPushAuth: true},
		Repos:           r,
		Gateways:        &gateway.Container{},
		AccountRepos:    r.AccountRepos(),
		AccountGateways: &accountsGateway.Container{},
	}
}

func TestSecurityHandler_ImportOperator(t *testing.T) {
	uid := accountsID.NewUserID()
	wid := accountsID.NewWorkspaceID()
	u := accountsUser.New().ID(uid).Name("u").Email("u@example.com").Workspace(wid).MustBuild()
	ws := accountsWorkspace.New().ID(wid).Name("ws").
		Members(map[accountsID.UserID]accountsWorkspace.Member{uid: {Role: role.RoleOwner}}).
		MustBuild()

	t.Run("reads the user and workspaces from ImportIdentity when set", func(t *testing.T) {
		cfg := newImportServerConfig()
		fake := &fakeImportIdentity{identity: &adpaccounts.Identity{User: u, Workspaces: accountsWorkspace.List{ws}}}
		cfg.ImportIdentity = fake

		res := serveImportPush(t, cfg, uid)

		require.NoError(t, res.err)
		require.True(t, res.called)
		assert.Equal(t, []accountsID.UserID{uid}, fake.calls)
		assert.Equal(t, uid, res.user.ID())
		require.NotNil(t, res.op)
		assert.Equal(t, uid, *res.op.AcOperator.User)
		assert.Equal(t, accountsID.WorkspaceIDList{wid}, res.op.AcOperator.OwningWorkspaces)
	})

	t.Run("a Resolve error stops the import with a retryable 503 that hides the cause", func(t *testing.T) {
		cfg := newImportServerConfig()
		upstream := "SENTINEL upstream detail"
		cfg.ImportIdentity = &fakeImportIdentity{err: errors.New(upstream)}

		res := serveImportPush(t, cfg, uid)

		assert.False(t, res.called)
		var he *echo.HTTPError
		require.ErrorAs(t, res.err, &he)
		assert.Equal(t, http.StatusServiceUnavailable, he.Code)
		code, msg := errorMessage(res.err, func(string, ...interface{}) {})
		assert.Equal(t, http.StatusServiceUnavailable, code)
		assert.NotContains(t, msg, upstream)
	})

	t.Run("reads the accounts database when ImportIdentity is nil", func(t *testing.T) {
		cfg := newImportServerConfig()
		ctx := context.Background()
		require.NoError(t, cfg.AccountRepos.User.Save(ctx, u))
		require.NoError(t, cfg.Repos.Workspace.Save(ctx, ws))

		res := serveImportPush(t, cfg, uid)

		require.NoError(t, res.err)
		require.True(t, res.called)
		assert.Equal(t, uid, res.user.ID())
		require.NotNil(t, res.op)
		assert.Equal(t, accountsID.WorkspaceIDList{wid}, res.op.AcOperator.OwningWorkspaces)
	})
}

func TestNewImportIdentity_OffIsNilInterface(t *testing.T) {
	assert.True(t, newImportIdentity(config.AccountsAPIConfig{}) == nil)
}
