package app

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/labstack/echo/v4"
	"github.com/reearth/reearth/server/internal/app/config"
	"github.com/stretchr/testify/assert"
)

func runMockAuthMiddleware(t *testing.T, path string) (called bool, err error) {
	t.Helper()
	cfg := &ServerConfig{Config: &config.Config{Dev: true, MockAuth: true}}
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
	// AccountRepos is left nil: reaching the demo-user lookup would panic on a
	// nil pointer, so a clean pass-through here proves the skip actually runs,
	// not just that it happens not to error this time.
	called, err := runMockAuthMiddleware(t, "/api/signup")
	assert.NoError(t, err)
	assert.True(t, called, "next must run for /api/signup without touching AccountRepos")
}

func TestAttachOpMiddlewareMockUserTouchesReposForOtherPaths(t *testing.T) {
	assert.Panics(t, func() {
		_, _ = runMockAuthMiddleware(t, "/api/graphql")
	})
}
