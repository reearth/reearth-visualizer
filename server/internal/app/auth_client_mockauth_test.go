package app

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/labstack/echo/v4"
	accountsInfra "github.com/reearth/reearth-accounts/server/pkg/infrastructure"
	accountsUser "github.com/reearth/reearth-accounts/server/pkg/user"
	"github.com/reearth/reearth/server/internal/app/config"
	"github.com/stretchr/testify/assert"
	"go.uber.org/mock/gomock"
)

func runMockAuthMiddleware(t *testing.T, path string, userRepo accountsUser.Repo) (called bool, err error) {
	t.Helper()
	cfg := &ServerConfig{
		Config:       &config.Config{Dev: true, MockAuth: true},
		AccountRepos: &accountsInfra.Container{User: userRepo},
	}
	mw := attachOpMiddlewareMockUser(cfg)
	h := mw(func(c echo.Context) error {
		called = true
		return nil
	})

	e := echo.New()
	req := httptest.NewRequest(http.MethodPost, path, nil)
	rec := httptest.NewRecorder()
	c := e.NewContext(req, rec)

	err = h(c)
	return called, err
}

func TestAttachOpMiddlewareMockUserSkipsSignup(t *testing.T) {
	ctrl := gomock.NewController(t)
	mockUserRepo := accountsUser.NewMockRepo(ctrl)
	mockUserRepo.EXPECT().FindByNameOrEmail(gomock.Any(), gomock.Any()).Times(0)

	called, err := runMockAuthMiddleware(t, "/api/signup", mockUserRepo)
	assert.NoError(t, err)
	assert.True(t, called, "next must run for /api/signup without touching AccountRepos")
}

func TestAttachOpMiddlewareMockUserTouchesReposForOtherPaths(t *testing.T) {
	ctrl := gomock.NewController(t)
	mockUserRepo := accountsUser.NewMockRepo(ctrl)
	mockUserRepo.EXPECT().FindByNameOrEmail(gomock.Any(), "Demo User").Times(1)

	_, _ = runMockAuthMiddleware(t, "/api/graphql", mockUserRepo)
}
